import type { Request, Response } from 'express';
import type { PoolClient } from 'pg';
import pino from 'pino';
import { z } from 'zod';
import pool from '@src/db/db';
import { assignSubstitutionSchema, respondSubstitutionSchema } from '@src/schemas/timetableSchema';
import type { AvailableTeacherRow, OccurrenceContext } from '@src/interfaces/timetableInterface';
import { canAccessScopedRecord, getUserScope } from '@src/utils/userScope';

const logger = pino();
const uuidSchema = z.string().uuid();

const getIdentity = (req: Request): { instituteId: string | null; userId: string | null } => {
  const user = req.user as { institute_id?: unknown; id?: unknown } | undefined;
  return {
    instituteId: typeof user?.institute_id === 'string' ? user.institute_id : null,
    userId: typeof user?.id === 'string' ? user.id : null,
  };
};

const formatCandidates = (rows: AvailableTeacherRow[]) =>
  rows.map((teacher) => {
    const conflictReasons: string[] = [];
    const warningReasons: string[] = [];
    if (teacher.has_approved_leave) conflictReasons.push('Approved leave on this date');
    if (teacher.has_timetable_conflict) conflictReasons.push('Overlapping class or substitution');
    if (teacher.has_pending_leave) warningReasons.push('Leave request is pending');
    return {
      ...teacher,
      available: conflictReasons.length === 0,
      conflict_reasons: conflictReasons,
      warning_reasons: warningReasons,
    };
  });

const timetableSubstitutionService = {
  listAvailableTeachers: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getIdentity(req);
    const occurrenceId = Array.isArray(req.params.occurrenceId) ? req.params.occurrenceId[0] : req.params.occurrenceId;
    if (!instituteId || !occurrenceId || !uuidSchema.safeParse(occurrenceId).success) {
      res.status(400).json({ success: false, message: 'A valid timetable occurrence is required.' });
      return;
    }

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const occRes = await client.query<{ fn_get_occurrence_context: OccurrenceContext | null }>(
        `SELECT public.fn_get_occurrence_context($1::uuid, $2::uuid, FALSE) AS fn_get_occurrence_context`,
        [instituteId, occurrenceId],
      );
      const occurrence = occRes.rows[0]?.fn_get_occurrence_context;
      const scope = getUserScope(req);
      if (
        !occurrence ||
        !(await canAccessScopedRecord(client, instituteId, scope, occurrence.branch_id, occurrence.batch_id, {
          recordCourseId: occurrence.course_id,
        }))
      ) {
        res.status(404).json({ success: false, message: 'Timetable occurrence not found or outside your access scope.' });
        return;
      }
      if (!['scheduled', 'needs_action', 'substitution_pending'].includes(occurrence.status)) {
        res.status(409).json({ success: false, message: 'This lecture cannot be assigned a substitute in its current status.' });
        return;
      }

      const candRes = await client.query<{ fn_get_available_substitute_teachers: AvailableTeacherRow[] }>(
        `SELECT public.fn_get_available_substitute_teachers(
          $1::uuid, $2::uuid, $3::date, $4::timestamptz, $5::timestamptz,
          $6::time, $7::time, $8::uuid, $9::uuid, $10::uuid, $11::boolean, $12::text[]
        ) AS fn_get_available_substitute_teachers`,
        [
          instituteId,
          occurrence.id,
          occurrence.date,
          occurrence.starts_at,
          occurrence.ends_at,
          occurrence.start_time,
          occurrence.end_time,
          occurrence.subject_id,
          occurrence.actual_teacher_id,
          occurrence.original_teacher_id,
          scope.isBranchRestricted,
          scope.branchIds,
        ],
      );
      res.json({ success: true, data: formatCandidates(candRes.rows[0]?.fn_get_available_substitute_teachers ?? []) });
    } catch (error) {
      logger.error({ error, occurrenceId }, 'Available substitute lookup failed');
      res.status(500).json({ success: false, message: 'Unable to load available teachers.' });
    } finally {
      client?.release();
    }
  },

  assignSubstitute: async (req: Request, res: Response): Promise<void> => {
    const { instituteId, userId } = getIdentity(req);
    const occurrenceId = Array.isArray(req.params.occurrenceId) ? req.params.occurrenceId[0] : req.params.occurrenceId;
    const parsed = assignSubstitutionSchema.safeParse(req.body);
    if (!instituteId || !userId || !occurrenceId || !uuidSchema.safeParse(occurrenceId).success || !parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.success ? 'A valid timetable occurrence is required.' : parsed.error.issues[0]?.message || 'Invalid request.',
      });
      return;
    }

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const occRes = await client.query<{ fn_get_occurrence_context: OccurrenceContext | null }>(
        `SELECT public.fn_get_occurrence_context($1::uuid, $2::uuid, TRUE) AS fn_get_occurrence_context`,
        [instituteId, occurrenceId],
      );
      const occurrence = occRes.rows[0]?.fn_get_occurrence_context;
      const scope = getUserScope(req);
      if (
        !occurrence ||
        !(await canAccessScopedRecord(client, instituteId, scope, occurrence.branch_id, occurrence.batch_id, {
          recordCourseId: occurrence.course_id,
        }))
      ) {
        await client.query('ROLLBACK');
        res.status(404).json({ success: false, message: 'Timetable occurrence not found or outside your access scope.' });
        return;
      }

      const assignRes = await client.query<{
        fn_assign_timetable_substitute: { ok: boolean; status: number; message?: string; data?: unknown };
      }>(
        `SELECT public.fn_assign_timetable_substitute($1::uuid, $2::uuid, $3::uuid, $4, $5::uuid, $6::boolean, $7::text[]) AS fn_assign_timetable_substitute`,
        [
          instituteId,
          occurrenceId,
          parsed.data.substitute_teacher_id,
          parsed.data.reason,
          userId,
          scope.isBranchRestricted,
          scope.branchIds,
        ],
      );
      const outcome = assignRes.rows[0]?.fn_assign_timetable_substitute;
      if (!outcome?.ok) {
        await client.query('ROLLBACK');
        res.status(outcome?.status || 400).json({ success: false, message: outcome?.message || 'Unable to assign substitute.' });
        return;
      }
      await client.query('COMMIT');
      res.status(201).json({
        success: true,
        data: outcome.data,
        message: 'Substitute assigned and timetable updated.',
      });
    } catch (error) {
      await client?.query('ROLLBACK').catch(() => undefined);
      logger.error({ error, occurrenceId }, 'Could not assign substitute to timetable occurrence');
      res.status(500).json({ success: false, message: 'Unable to assign substitute.' });
    } finally {
      client?.release();
    }
  },

  listMyAssignmentNotifications: async (req: Request, res: Response): Promise<void> => {
    const { instituteId, userId } = getIdentity(req);
    if (!instituteId || !userId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const result = await client.query<{ fn_list_staff_notifications: unknown[] }>(
        `SELECT public.fn_list_staff_notifications($1::uuid, $2::uuid) AS fn_list_staff_notifications`,
        [instituteId, userId],
      );
      res.json({ success: true, data: result.rows[0]?.fn_list_staff_notifications ?? [] });
    } catch (error) {
      logger.error({ error, userId }, 'Could not load staff timetable notifications');
      res.status(500).json({ success: false, message: 'Unable to load notifications.' });
    } finally {
      client?.release();
    }
  },

  markAssignmentNotificationRead: async (req: Request, res: Response): Promise<void> => {
    const { instituteId, userId } = getIdentity(req);
    const notificationId = Array.isArray(req.params.notificationId)
      ? req.params.notificationId[0]
      : req.params.notificationId;
    if (!instituteId || !userId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }
    if (!notificationId || !uuidSchema.safeParse(notificationId).success) {
      res.status(400).json({ success: false, message: 'A valid notification ID is required.' });
      return;
    }
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const result = await client.query<{ fn_mark_staff_notification_read: boolean }>(
        `SELECT public.fn_mark_staff_notification_read($1::uuid, $2::uuid, $3::uuid) AS fn_mark_staff_notification_read`,
        [instituteId, userId, notificationId],
      );
      if (!result.rows[0]?.fn_mark_staff_notification_read) {
        res.status(404).json({ success: false, message: 'Notification not found.' });
        return;
      }
      res.json({ success: true, data: { id: notificationId } });
    } catch (error) {
      logger.error({ error, notificationId, userId }, 'Could not mark staff timetable notification as read');
      res.status(500).json({ success: false, message: 'Unable to update notification.' });
    } finally {
      client?.release();
    }
  },

  listMyRequests: async (req: Request, res: Response): Promise<void> => {
    const { instituteId, userId } = getIdentity(req);
    if (!instituteId || !userId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const result = await client.query<{ fn_list_my_substitution_requests: unknown[] }>(
        `SELECT public.fn_list_my_substitution_requests($1::uuid, $2::uuid) AS fn_list_my_substitution_requests`,
        [instituteId, userId],
      );
      res.json({ success: true, data: result.rows[0]?.fn_list_my_substitution_requests ?? [] });
    } catch (error) {
      logger.error({ error, userId }, 'Could not load substitute teacher requests');
      res.status(500).json({ success: false, message: 'Unable to load substitution requests.' });
    } finally {
      client?.release();
    }
  },

  respondToRequest: async (req: Request, res: Response): Promise<void> => {
    const { instituteId, userId } = getIdentity(req);
    const substitutionId = req.params.substitutionId;
    const parsed = respondSubstitutionSchema.safeParse(req.body);
    if (!instituteId || !userId || !uuidSchema.safeParse(substitutionId).success || !parsed.success) {
      res.status(400).json({ success: false, message: 'Invalid substitution response.' });
      return;
    }

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const scope = getUserScope(req);
      const result = await client.query<{
        fn_respond_substitution_request: { ok: boolean; status: number; message: string };
      }>(
        `SELECT public.fn_respond_substitution_request($1::uuid, $2::uuid, $3::uuid, $4, $5::boolean, $6::text[]) AS fn_respond_substitution_request`,
        [instituteId, substitutionId, userId, parsed.data.response, scope.isBranchRestricted, scope.branchIds],
      );
      const outcome = result.rows[0]?.fn_respond_substitution_request;
      if (!outcome?.ok) {
        await client.query('ROLLBACK');
        res.status(outcome?.status || 400).json({ success: false, message: outcome?.message || 'Unable to respond to substitution request.' });
        return;
      }
      await client.query('COMMIT');
      res.json({ success: true, message: outcome.message });
    } catch (error) {
      await client?.query('ROLLBACK').catch(() => undefined);
      logger.error({ error, substitutionId }, 'Could not respond to substitution request');
      res.status(500).json({ success: false, message: 'Unable to respond to substitution request.' });
    } finally {
      client?.release();
    }
  },
};

export default timetableSubstitutionService;
