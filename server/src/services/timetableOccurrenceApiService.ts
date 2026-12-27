import type { Request, Response } from 'express';
import type { PoolClient } from 'pg';
import pino from 'pino';
import { z } from 'zod';
import pool from '@src/db/db';
import { occurrenceQuerySchema } from '@src/schemas/timetableSchema';
import type { TimetableRuleScope } from '@src/interfaces/timetableInterface';
import { canAccessScopedRecord, getUserScope } from '@src/utils/userScope';

const logger = pino();
const uuidSchema = z.string().uuid();

const getInstituteId = (req: Request): string | null => {
  const user = req.user as { institute_id?: unknown } | undefined;
  return typeof user?.institute_id === 'string' && uuidSchema.safeParse(user.institute_id).success
    ? user.institute_id
    : null;
};

const timetableOccurrenceApiService = {
  listOccurrences: async (req: Request, res: Response): Promise<void> => {
    const instituteId = getInstituteId(req);
    if (!instituteId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const parsed = occurrenceQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      res.status(400).json({
        success: false,
        message: issue ? `${issue.path.join('.')}: ${issue.message}` : 'Invalid occurrence filters',
      });
      return;
    }

    const { rule_id: ruleId, from_date: fromDate, through_date: throughDate, status } = parsed.data;
    if (fromDate > throughDate) {
      res.status(400).json({ success: false, message: 'From date must be on or before through date.' });
      return;
    }
    const rangeDays = (Date.parse(`${throughDate}T00:00:00Z`) - Date.parse(`${fromDate}T00:00:00Z`)) / 86_400_000;
    if (rangeDays > 365) {
      res.status(400).json({ success: false, message: 'Occurrence date range cannot exceed 366 days.' });
      return;
    }

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const ruleResult = await client.query<{ fn_get_timetable_rule_scope: TimetableRuleScope | null }>(
        `SELECT public.fn_get_timetable_rule_scope($1::uuid, $2::uuid) AS fn_get_timetable_rule_scope`,
        [instituteId, ruleId],
      );
      const rule = ruleResult.rows[0]?.fn_get_timetable_rule_scope;
      if (!rule) {
        res.status(404).json({ success: false, message: 'Timetable rule not found.' });
        return;
      }

      const scope = getUserScope(req);
      if (!(await canAccessScopedRecord(client, instituteId, scope, rule.branch_id, rule.batch_id, {
        recordCourseId: rule.course_id,
      }))) {
        res.status(403).json({ success: false, message: 'Permission denied: timetable rule is outside your assigned scope.' });
        return;
      }

      const result = await client.query<{ fn_list_timetable_occurrences: unknown[] }>(
        `SELECT public.fn_list_timetable_occurrences($1::uuid, $2::uuid, $3::date, $4::date, $5::text) AS fn_list_timetable_occurrences`,
        [instituteId, ruleId, fromDate, throughDate, status],
      );

      res.json({ success: true, data: result.rows[0]?.fn_list_timetable_occurrences ?? [] });
    } catch (error) {
      logger.error({ error, ruleId }, 'Timetable occurrence list failed');
      res.status(500).json({ success: false, message: 'Unable to load timetable dates.' });
    } finally {
      client?.release();
    }
  },
};

export default timetableOccurrenceApiService;
