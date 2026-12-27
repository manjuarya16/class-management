import type { Request, Response } from 'express';
import type { PoolClient } from 'pg';
import pino from 'pino';
import { z } from 'zod';
import pool from '@src/db/db';
import {
  canAccessScopedRecord,
  getUserScope,
} from '@src/utils/userScope';
import {
  createAssignmentSchema,
  createSubstitutionSchema,
  transferReassignSchema,
  updateAssignmentSchema,
  updateSubstitutionStatusSchema,
  workloadLimitsSchema,
} from '@src/schemas/staffAssignmentWorkloadSchema';
import type {
  StaffActor,
  StaffAssignmentMutationResult,
} from '@src/interfaces/staffAssignmentWorkloadInterface';

const logger = pino();
const uuidSchema = z.string().uuid();

const getInstituteId = (req: Request): string | null => {
  const user = req.user as { institute_id?: unknown } | undefined;
  return typeof user?.institute_id === 'string' ? user.institute_id : null;
};

const getActor = (req: Request): StaffActor => {
  const user = req.user as { id?: string; name?: string } | undefined;
  return {
    id: typeof user?.id === 'string' ? user.id : null,
    name: typeof user?.name === 'string' ? user.name : 'Administrator',
  };
};

const parseMinutes = (t?: string | null): number => {
  if (!t || !/^\d{2}:\d{2}$/.test(t)) return 0;
  const [h, m] = t.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};

const computeSlotHours = (startTime?: string | null, endTime?: string | null): number => {
  const diff = parseMinutes(endTime) - parseMinutes(startTime);
  return diff > 0 ? Math.round((diff / 60) * 100) / 100 : 0;
};

const parseUuidList = (val: unknown): string[] => {
  let arr: unknown[] = [];
  if (Array.isArray(val)) arr = val;
  else if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      if (Array.isArray(parsed)) arr = parsed;
    } catch {
      arr = [];
    }
  }
  return Array.from(new Set(arr.map((v) => String(v).trim()).filter((v) => uuidSchema.safeParse(v).success)));
};

export const staffAssignmentWorkloadService = {
  listStaffAssignments: async (req: Request, res: Response): Promise<void> => {
    const instituteId = getInstituteId(req);
    if (!instituteId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    let client: PoolClient | undefined;
    try {
      const scope = getUserScope(req);
      const { staff_id, academic_year, status, branch_id, course_id, batch_id, subject_id } = req.query as Record<
        string,
        string | undefined
      >;

      client = await pool.connect();
      const result = await client.query<{ fn_saw_list_staff_assignments: unknown[] }>(
        `SELECT public.fn_saw_list_staff_assignments(
          $1::uuid, $2::uuid, $3::text, $4::text, $5::uuid, $6::uuid, $7::uuid, $8::uuid, $9::boolean, $10::uuid[], $11::boolean
        ) AS fn_saw_list_staff_assignments`,
        [
          instituteId,
          staff_id && uuidSchema.safeParse(staff_id).success ? staff_id : null,
          academic_year || null,
          status || null,
          branch_id && uuidSchema.safeParse(branch_id).success ? branch_id : null,
          course_id && uuidSchema.safeParse(course_id).success ? course_id : null,
          batch_id && uuidSchema.safeParse(batch_id).success ? batch_id : null,
          subject_id && uuidSchema.safeParse(subject_id).success ? subject_id : null,
          scope.isBranchRestricted,
          scope.branchIds,
          true,
        ],
      );
      res.json({ success: true, data: result.rows[0]?.fn_saw_list_staff_assignments ?? [] });
    } catch (err) {
      logger.error({ err }, 'Error listing staff assignments');
      res.status(500).json({ success: false, message: 'Failed to load staff assignments' });
    } finally {
      client?.release();
    }
  },

  createStaffAssignment: async (req: Request, res: Response): Promise<void> => {
    const instituteId = getInstituteId(req);
    if (!instituteId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const parse = createAssignmentSchema.safeParse(req.body);
    if (!parse.success) {
      const issue = parse.error.issues[0];
      res.status(400).json({
        success: false,
        message: issue ? `${issue.path.join('.') || 'field'}: ${issue.message}` : 'Validation error',
      });
      return;
    }

    const d = parse.data;
    let client: PoolClient | undefined;
    try {
      const scope = getUserScope(req);
      const actor = getActor(req);

      client = await pool.connect();
      if (!(await canAccessScopedRecord(client, instituteId, scope, d.branch_id || null, d.batch_id || null, { recordCourseId: d.course_id || null }))) {
        res.status(403).json({ success: false, message: 'Permission denied: target branch/course/batch is outside your scope.' });
        return;
      }

      const result = await client.query<{ fn_saw_create_staff_assignment: StaffAssignmentMutationResult }>(
        `SELECT public.fn_saw_create_staff_assignment(
          $1::uuid, $2::uuid, $3::text, $4::uuid, $5::text, $6::uuid, $7::uuid, $8::uuid,
          $9::text, $10::int, $11::date, $12::date, $13::text, $14::uuid, $15::text
        ) AS fn_saw_create_staff_assignment`,
        [
          instituteId,
          d.staff_id,
          d.academic_year,
          d.branch_id || null,
          d.section_label || null,
          d.course_id || null,
          d.batch_id || null,
          d.subject_id || null,
          d.role_type,
          d.periods_per_week,
          d.start_date || null,
          d.end_date || null,
          d.notes || null,
          actor.id,
          actor.name,
        ],
      );

      const out = result.rows[0]?.fn_saw_create_staff_assignment;
      if (!out?.ok) {
        res.status(out?.status || 400).json({ success: false, message: out?.message || 'Failed to create staff assignment' });
        return;
      }
      res.status(out.status || 201).json({ success: true, data: out.data, message: out.message });
    } catch (err) {
      logger.error({ err }, 'Error creating staff assignment');
      res.status(500).json({ success: false, message: 'Failed to create staff assignment' });
    } finally {
      client?.release();
    }
  },

  updateStaffAssignment: async (req: Request, res: Response): Promise<void> => {
    const instituteId = getInstituteId(req);
    const assignmentId = String(req.params.assignmentId || '');
    if (!instituteId || !uuidSchema.safeParse(assignmentId).success) {
      res.status(400).json({ success: false, message: 'Invalid assignment ID' });
      return;
    }

    const parse = updateAssignmentSchema.safeParse(req.body);
    if (!parse.success) {
      const issue = parse.error.issues[0];
      res.status(400).json({
        success: false,
        message: issue ? `${issue.path.join('.') || 'field'}: ${issue.message}` : 'Validation error',
      });
      return;
    }

    const d = parse.data;
    let client: PoolClient | undefined;
    try {
      const actor = getActor(req);
      client = await pool.connect();
      const result = await client.query<{ fn_saw_update_staff_assignment: StaffAssignmentMutationResult }>(
        `SELECT public.fn_saw_update_staff_assignment(
          $1::uuid, $2::uuid, $3::text, $4::boolean, $5::uuid, $6::boolean, $7::text,
          $8::boolean, $9::uuid, $10::boolean, $11::uuid, $12::boolean, $13::uuid,
          $14::text, $15::int, $16::date, $17::boolean, $18::date, $19::text,
          $20::boolean, $21::text, $22::uuid, $23::text
        ) AS fn_saw_update_staff_assignment`,
        [
          instituteId,
          assignmentId,
          d.academic_year ?? null,
          d.branch_id !== undefined,
          d.branch_id ?? null,
          d.section_label !== undefined,
          d.section_label ?? null,
          d.course_id !== undefined,
          d.course_id ?? null,
          d.batch_id !== undefined,
          d.batch_id ?? null,
          d.subject_id !== undefined,
          d.subject_id ?? null,
          d.role_type ?? null,
          d.periods_per_week ?? null,
          d.start_date ?? null,
          d.end_date !== undefined,
          d.end_date ?? null,
          d.status ?? null,
          d.notes !== undefined,
          d.notes ?? null,
          actor.id,
          actor.name,
        ],
      );

      const out = result.rows[0]?.fn_saw_update_staff_assignment;
      if (!out?.ok) {
        res.status(out?.status || 404).json({ success: false, message: out?.message || 'Failed to update assignment' });
        return;
      }
      res.json({ success: true, data: out.data, message: out.message });
    } catch (err) {
      logger.error({ err }, 'Error updating staff assignment');
      res.status(500).json({ success: false, message: 'Failed to update assignment' });
    } finally {
      client?.release();
    }
  },

  transferOrReassignStaff: async (req: Request, res: Response): Promise<void> => {
    const instituteId = getInstituteId(req);
    const assignmentId = String(req.params.assignmentId || '');
    if (!instituteId || !uuidSchema.safeParse(assignmentId).success) {
      res.status(400).json({ success: false, message: 'Invalid assignment ID' });
      return;
    }

    const parse = transferReassignSchema.safeParse(req.body);
    if (!parse.success) {
      const issue = parse.error.issues[0];
      res.status(400).json({
        success: false,
        message: issue ? `${issue.path.join('.') || 'field'}: ${issue.message}` : 'Validation error',
      });
      return;
    }

    const d = parse.data;
    if (d.action_type === 'reassign' && !d.to_staff_id) {
      res.status(400).json({ success: false, message: 'Target teacher (to_staff_id) is required for reassignment.' });
      return;
    }

    let client: PoolClient | undefined;
    try {
      const actor = getActor(req);
      client = await pool.connect();
      const result = await client.query<{ fn_saw_transfer_or_reassign: StaffAssignmentMutationResult }>(
        `SELECT public.fn_saw_transfer_or_reassign(
          $1::uuid, $2::uuid, $3::text, $4::date, $5::text, $6::uuid, $7::text,
          $8::boolean, $9::uuid, $10::boolean, $11::text, $12::boolean, $13::uuid,
          $14::boolean, $15::uuid, $16::boolean, $17::uuid, $18::text, $19::int,
          $20::text, $21::uuid, $22::text
        ) AS fn_saw_transfer_or_reassign`,
        [
          instituteId,
          assignmentId,
          d.action_type,
          d.effective_date || null,
          d.reason,
          d.to_staff_id ?? null,
          d.new_academic_year ?? null,
          d.new_branch_id !== undefined,
          d.new_branch_id ?? null,
          d.new_section_label !== undefined,
          d.new_section_label ?? null,
          d.new_course_id !== undefined,
          d.new_course_id ?? null,
          d.new_batch_id !== undefined,
          d.new_batch_id ?? null,
          d.new_subject_id !== undefined,
          d.new_subject_id ?? null,
          d.new_role_type ?? null,
          d.new_periods_per_week ?? null,
          d.notes ?? null,
          actor.id,
          actor.name,
        ],
      );

      const out = result.rows[0]?.fn_saw_transfer_or_reassign;
      if (!out?.ok) {
        res.status(out?.status || 400).json({ success: false, message: out?.message || 'Failed to process transfer/reassignment' });
        return;
      }
      res.json({ success: true, data: out.data, message: out.message });
    } catch (err) {
      logger.error({ err }, 'Error transferring/reassigning staff');
      res.status(500).json({ success: false, message: 'Failed to process transfer/reassignment' });
    } finally {
      client?.release();
    }
  },

  deleteStaffAssignment: async (req: Request, res: Response): Promise<void> => {
    const instituteId = getInstituteId(req);
    const assignmentId = String(req.params.assignmentId || '');
    if (!instituteId || !uuidSchema.safeParse(assignmentId).success) {
      res.status(400).json({ success: false, message: 'Invalid assignment ID' });
      return;
    }

    let client: PoolClient | undefined;
    try {
      const actor = getActor(req);
      client = await pool.connect();
      const result = await client.query<{ fn_saw_delete_staff_assignment: StaffAssignmentMutationResult }>(
        `SELECT public.fn_saw_delete_staff_assignment($1::uuid, $2::uuid, $3::uuid, $4::text) AS fn_saw_delete_staff_assignment`,
        [instituteId, assignmentId, actor.id, actor.name],
      );
      const out = result.rows[0]?.fn_saw_delete_staff_assignment;
      if (!out?.ok) {
        res.status(out?.status || 404).json({ success: false, message: out?.message || 'Assignment record not found' });
        return;
      }
      res.json({ success: true, message: out.message });
    } catch (err) {
      logger.error({ err }, 'Error deleting staff assignment');
      res.status(500).json({ success: false, message: 'Failed to delete assignment record' });
    } finally {
      client?.release();
    }
  },

  listStaffHistory: async (req: Request, res: Response): Promise<void> => {
    const instituteId = getInstituteId(req);
    if (!instituteId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    let client: PoolClient | undefined;
    try {
      const scope = getUserScope(req);
      const { staff_id, event_type, search } = req.query as Record<string, string | undefined>;
      client = await pool.connect();
      const result = await client.query<{ fn_saw_list_staff_history: unknown[] }>(
        `SELECT public.fn_saw_list_staff_history($1::uuid, $2::uuid, $3::text, $4::text, $5::boolean, $6::text[]) AS fn_saw_list_staff_history`,
        [
          instituteId,
          staff_id && uuidSchema.safeParse(staff_id).success ? staff_id : null,
          event_type || null,
          search || null,
          scope.isBranchRestricted,
          scope.branchIds,
        ],
      );
      res.json({ success: true, data: result.rows[0]?.fn_saw_list_staff_history ?? [] });
    } catch (err) {
      logger.error({ err }, 'Error listing staff history');
      res.status(500).json({ success: false, message: 'Failed to load staff history' });
    } finally {
      client?.release();
    }
  },

  getWorkloadOverview: async (req: Request, res: Response): Promise<void> => {
    const instituteId = getInstituteId(req);
    if (!instituteId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    let client: PoolClient | undefined;
    try {
      const scope = getUserScope(req);
      const { academic_year, branch_id, department, status } = req.query as Record<string, string | undefined>;

      client = await pool.connect();
      const result = await client.query<{
        fn_saw_get_workload_data: {
          teachers: Array<{
            id: string;
            user_id: string | null;
            employee_id: string;
            full_name: string;
            department: string | null;
            designation: string | null;
            employment_status: string;
            max_weekly_hours: string | number;
            max_weekly_periods: number | null;
            min_weekly_periods: number | null;
            course_ids: unknown;
            subject_ids: unknown;
            batch_ids: unknown;
          }>;
          slots: Array<{
            id: string;
            staff_id: string | null;
            teacher_user_id: string | null;
            subject_id: string | null;
            batch_id: string;
            course_id: string | null;
            day_of_week: number;
            start_time: string;
            end_time: string;
            periods_count: number | null;
          }>;
          assignments: Array<{
            staff_id: string;
            periods_per_week: number;
            subject_id: string | null;
            batch_id: string | null;
            course_id: string | null;
          }>;
        };
      }>(
        `SELECT public.fn_saw_get_workload_data($1::uuid, $2::text, $3::text, $4::text, $5::boolean, $6::text[]) AS fn_saw_get_workload_data`,
        [
          instituteId,
          academic_year || null,
          branch_id && uuidSchema.safeParse(branch_id).success ? branch_id : null,
          department || null,
          scope.isBranchRestricted,
          scope.branchIds,
        ],
      );

      const data = result.rows[0]?.fn_saw_get_workload_data ?? { teachers: [], slots: [], assignments: [] };
      const teachers = data.teachers
        .map((t) => {
          const mySlots = data.slots.filter(
            (sl) => sl.staff_id === t.id || (t.user_id && sl.teacher_user_id === t.user_id),
          );
          const myAssigns = data.assignments.filter((a) => a.staff_id === t.id);

          const slotPeriods = mySlots.reduce((acc, sl) => acc + Math.max(1, Number(sl.periods_count ?? 1)), 0);
          const assignmentPeriods = myAssigns.reduce((acc, a) => acc + Number(a.periods_per_week || 0), 0);
          const allocatedPeriods = slotPeriods > 0 ? slotPeriods : assignmentPeriods;

          const weeklyHours = Math.round(mySlots.reduce((acc, sl) => acc + computeSlotHours(sl.start_time, sl.end_time), 0) * 100) / 100;
          const totalPeriods = Number(t.max_weekly_periods ?? 24);
          const minPeriods = Number(t.min_weekly_periods ?? 12);
          const remainingPeriods = Math.max(0, totalPeriods - allocatedPeriods);
          const overloadPeriods = Math.max(0, allocatedPeriods - totalPeriods);
          const utilizationPct = totalPeriods > 0 ? Math.round((allocatedPeriods / totalPeriods) * 100) : 0;

          const workloadStatus: 'overloaded' | 'underloaded' | 'optimal' =
            allocatedPeriods > totalPeriods
              ? 'overloaded'
              : allocatedPeriods < minPeriods
                ? 'underloaded'
                : 'optimal';

          const subjectSet = new Set(parseUuidList(t.subject_ids));
          const batchSet = new Set(parseUuidList(t.batch_ids));
          const courseSet = new Set(parseUuidList(t.course_ids));
          for (const sl of mySlots) {
            if (sl.subject_id) subjectSet.add(sl.subject_id);
            if (sl.batch_id) batchSet.add(sl.batch_id);
            if (sl.course_id) courseSet.add(sl.course_id);
          }
          for (const a of myAssigns) {
            if (a.subject_id) subjectSet.add(a.subject_id);
            if (a.batch_id) batchSet.add(a.batch_id);
            if (a.course_id) courseSet.add(a.course_id);
          }

          return {
            staff_id: t.id,
            user_id: t.user_id,
            employee_id: t.employee_id,
            full_name: t.full_name,
            department: t.department,
            designation: t.designation,
            employment_status: t.employment_status,
            total_periods: totalPeriods,
            min_weekly_periods: minPeriods,
            allocated_periods: allocatedPeriods,
            slot_periods: slotPeriods,
            assignment_periods: assignmentPeriods,
            remaining_periods: remainingPeriods,
            overload_periods: overloadPeriods,
            weekly_hours: weeklyHours,
            max_weekly_hours: Number(t.max_weekly_hours || 24),
            weekly_slots: mySlots.length,
            utilization_pct: utilizationPct,
            workload_status: workloadStatus,
            subjects_count: subjectSet.size,
            batches_count: batchSet.size,
            courses_count: courseSet.size,
          };
        })
        .filter((item) => (!status || status === 'all' ? true : item.workload_status === status));

      const summary = {
        total_teachers: teachers.length,
        overloaded_count: teachers.filter((t) => t.workload_status === 'overloaded').length,
        underloaded_count: teachers.filter((t) => t.workload_status === 'underloaded').length,
        optimal_count: teachers.filter((t) => t.workload_status === 'optimal').length,
        total_allocated_periods: teachers.reduce((acc, t) => acc + t.allocated_periods, 0),
        total_capacity_periods: teachers.reduce((acc, t) => acc + t.total_periods, 0),
        avg_utilization_pct: teachers.length
          ? Math.round(teachers.reduce((acc, t) => acc + t.utilization_pct, 0) / teachers.length)
          : 0,
      };

      res.json({ success: true, data: { summary, teachers } });
    } catch (err) {
      logger.error({ err }, 'Error computing teacher workload overview');
      res.status(500).json({ success: false, message: 'Failed to load workload overview' });
    } finally {
      client?.release();
    }
  },

  updateTeacherWorkloadLimits: async (req: Request, res: Response): Promise<void> => {
    const instituteId = getInstituteId(req);
    const staffId = String(req.params.staffId || '');
    if (!instituteId || !uuidSchema.safeParse(staffId).success) {
      res.status(400).json({ success: false, message: 'Invalid staff ID' });
      return;
    }

    const parse = workloadLimitsSchema.safeParse(req.body);
    if (!parse.success) {
      const issue = parse.error.issues[0];
      res.status(400).json({
        success: false,
        message: issue ? `${issue.path.join('.') || 'field'}: ${issue.message}` : 'Validation error',
      });
      return;
    }

    const d = parse.data;
    if (d.min_weekly_periods > d.max_weekly_periods) {
      res.status(400).json({ success: false, message: 'Minimum weekly periods cannot exceed maximum weekly periods.' });
      return;
    }

    let client: PoolClient | undefined;
    try {
      const actor = getActor(req);
      client = await pool.connect();
      const result = await client.query<{ fn_saw_update_workload_limits: StaffAssignmentMutationResult }>(
        `SELECT public.fn_saw_update_workload_limits(
          $1::uuid, $2::uuid, $3::int, $4::int, $5::numeric, $6::uuid, $7::text
        ) AS fn_saw_update_workload_limits`,
        [
          instituteId,
          staffId,
          d.max_weekly_periods,
          d.min_weekly_periods,
          d.max_weekly_hours ?? null,
          actor.id,
          actor.name,
        ],
      );
      const out = result.rows[0]?.fn_saw_update_workload_limits;
      if (!out?.ok) {
        res.status(out?.status || 404).json({ success: false, message: out?.message || 'Teacher profile not found' });
        return;
      }
      res.json({ success: true, data: out.data, message: out.message });
    } catch (err) {
      logger.error({ err }, 'Error updating teacher workload limits');
      res.status(500).json({ success: false, message: 'Failed to update workload limits' });
    } finally {
      client?.release();
    }
  },

  listSubstitutions: async (req: Request, res: Response): Promise<void> => {
    const instituteId = getInstituteId(req);
    if (!instituteId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    let client: PoolClient | undefined;
    try {
      const { date, staff_id, status } = req.query as Record<string, string | undefined>;
      client = await pool.connect();
      const result = await client.query<{ fn_saw_list_substitutions: unknown[] }>(
        `SELECT public.fn_saw_list_substitutions($1::uuid, $2::date, $3::uuid, $4::text) AS fn_saw_list_substitutions`,
        [
          instituteId,
          date || null,
          staff_id && uuidSchema.safeParse(staff_id).success ? staff_id : null,
          status || null,
        ],
      );
      res.json({ success: true, data: result.rows[0]?.fn_saw_list_substitutions ?? [] });
    } catch (err) {
      logger.error({ err }, 'Error listing teacher substitutions');
      res.status(500).json({ success: false, message: 'Failed to load substitute assignments' });
    } finally {
      client?.release();
    }
  },

  createSubstitution: async (req: Request, res: Response): Promise<void> => {
    const instituteId = getInstituteId(req);
    if (!instituteId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const parse = createSubstitutionSchema.safeParse(req.body);
    if (!parse.success) {
      const issue = parse.error.issues[0];
      res.status(400).json({
        success: false,
        message: issue ? `${issue.path.join('.') || 'field'}: ${issue.message}` : 'Validation error',
      });
      return;
    }

    const d = parse.data;
    if (d.original_staff_id === d.substitute_staff_id) {
      res.status(400).json({ success: false, message: 'Substitute teacher must be different from the original teacher.' });
      return;
    }

    let client: PoolClient | undefined;
    try {
      const actor = getActor(req);
      client = await pool.connect();
      const result = await client.query<{ fn_saw_create_substitution: StaffAssignmentMutationResult }>(
        `SELECT public.fn_saw_create_substitution(
          $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::date, $6::text, $7::text,
          $8::int, $9::uuid, $10::uuid, $11::text, $12::text, $13::uuid, $14::text
        ) AS fn_saw_create_substitution`,
        [
          instituteId,
          d.timetable_slot_id || null,
          d.original_staff_id,
          d.substitute_staff_id,
          d.substitution_date,
          d.start_time || null,
          d.end_time || null,
          d.period_number ?? null,
          d.batch_id || null,
          d.subject_id || null,
          d.room_no || null,
          d.reason || null,
          actor.id,
          actor.name,
        ],
      );
      const out = result.rows[0]?.fn_saw_create_substitution;
      if (!out?.ok) {
        res.status(out?.status || 400).json({ success: false, message: out?.message || 'Failed to assign substitute teacher' });
        return;
      }
      res.status(out.status || 201).json({ success: true, data: out.data, message: out.message });
    } catch (err) {
      logger.error({ err }, 'Error creating substitution');
      res.status(500).json({ success: false, message: 'Failed to assign substitute teacher' });
    } finally {
      client?.release();
    }
  },

  updateSubstitutionStatus: async (req: Request, res: Response): Promise<void> => {
    const instituteId = getInstituteId(req);
    const subId = String(req.params.subId || '');
    const parsed = updateSubstitutionStatusSchema.safeParse(req.body);
    if (!instituteId || !uuidSchema.safeParse(subId).success || !parsed.success) {
      res.status(400).json({ success: false, message: 'Invalid substitution ID or status' });
      return;
    }

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const result = await client.query<{ fn_saw_update_substitution_status: StaffAssignmentMutationResult }>(
        `SELECT public.fn_saw_update_substitution_status($1::uuid, $2::uuid, $3::text) AS fn_saw_update_substitution_status`,
        [instituteId, subId, parsed.data.status],
      );
      const out = result.rows[0]?.fn_saw_update_substitution_status;
      if (!out?.ok) {
        res.status(out?.status || 404).json({ success: false, message: out?.message || 'Substitute assignment not found' });
        return;
      }
      res.json({ success: true, data: out.data, message: out.message });
    } catch (err) {
      logger.error({ err }, 'Error updating substitution status');
      res.status(500).json({ success: false, message: 'Failed to update status' });
    } finally {
      client?.release();
    }
  },

  deleteSubstitution: async (req: Request, res: Response): Promise<void> => {
    const instituteId = getInstituteId(req);
    const subId = String(req.params.subId || '');
    if (!instituteId || !uuidSchema.safeParse(subId).success) {
      res.status(400).json({ success: false, message: 'Invalid substitution ID' });
      return;
    }

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const result = await client.query<{ fn_saw_delete_substitution: StaffAssignmentMutationResult }>(
        `SELECT public.fn_saw_delete_substitution($1::uuid, $2::uuid) AS fn_saw_delete_substitution`,
        [instituteId, subId],
      );
      const out = result.rows[0]?.fn_saw_delete_substitution;
      if (!out?.ok) {
        res.status(out?.status || 404).json({ success: false, message: out?.message || 'Substitute assignment not found' });
        return;
      }
      res.json({ success: true, message: out.message });
    } catch (err) {
      logger.error({ err }, 'Error deleting substitution');
      res.status(500).json({ success: false, message: 'Failed to delete substitute assignment' });
    } finally {
      client?.release();
    }
  },

  getWorkloadReports: async (req: Request, res: Response): Promise<void> => {
    const instituteId = getInstituteId(req);
    if (!instituteId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    let client: PoolClient | undefined;
    try {
      const scope = getUserScope(req);
      const { academic_year, branch_id, department } = req.query as Record<string, string | undefined>;
      client = await pool.connect();
      const result = await client.query<{
        fn_saw_get_workload_data: {
          teachers: Array<{
            id: string;
            user_id: string | null;
            employee_id: string;
            full_name: string;
            department: string | null;
            designation: string | null;
            max_weekly_periods: number | null;
            min_weekly_periods: number | null;
          }>;
          slots: Array<{
            id: string;
            staff_id: string | null;
            teacher_user_id: string | null;
            subject_id: string | null;
            subject_name: string | null;
            subject_code: string | null;
            course_name: string | null;
            batch_id: string;
            start_time: string;
            end_time: string;
            periods_count: number | null;
          }>;
          substitutions: Array<{
            original_staff_id: string;
            substitute_staff_id: string;
            status: string;
          }>;
        };
      }>(
        `SELECT public.fn_saw_get_workload_data($1::uuid, $2::text, $3::text, $4::text, $5::boolean, $6::text[]) AS fn_saw_get_workload_data`,
        [
          instituteId,
          academic_year || null,
          branch_id && uuidSchema.safeParse(branch_id).success ? branch_id : null,
          department || null,
          scope.isBranchRestricted,
          scope.branchIds,
        ],
      );

      const data = result.rows[0]?.fn_saw_get_workload_data ?? { teachers: [], slots: [], substitutions: [] };
      const teacherWise = data.teachers.map((t) => {
        const mySlots = data.slots.filter(
          (sl) => sl.staff_id === t.id || (t.user_id && sl.teacher_user_id === t.user_id),
        );
        const allocatedPeriods = mySlots.reduce((acc, sl) => acc + Math.max(1, Number(sl.periods_count ?? 1)), 0);
        const totalPeriods = Number(t.max_weekly_periods ?? 24);
        const minPeriods = Number(t.min_weekly_periods ?? 12);
        const weeklyHours = Math.round(mySlots.reduce((acc, sl) => acc + computeSlotHours(sl.start_time, sl.end_time), 0) * 100) / 100;
        const utilizationPct = totalPeriods > 0 ? Math.round((allocatedPeriods / totalPeriods) * 100) : 0;

        return {
          staff_id: t.id,
          employee_id: t.employee_id,
          full_name: t.full_name,
          department: t.department || '—',
          designation: t.designation || 'Teacher',
          total_periods: totalPeriods,
          min_weekly_periods: minPeriods,
          allocated_periods: allocatedPeriods,
          remaining_periods: Math.max(0, totalPeriods - allocatedPeriods),
          weekly_hours: weeklyHours,
          utilization_pct: utilizationPct,
          workload_status:
            allocatedPeriods > totalPeriods
              ? 'overloaded'
              : allocatedPeriods < minPeriods
                ? 'underloaded'
                : 'optimal',
          subjects_count: new Set(mySlots.map((s) => s.subject_id).filter(Boolean)).size,
          batches_count: new Set(mySlots.map((s) => s.batch_id).filter(Boolean)).size,
          substitutions_taken: data.substitutions.filter((s) => s.substitute_staff_id === t.id).length,
          substitutions_given: data.substitutions.filter((s) => s.original_staff_id === t.id).length,
        };
      });

      const teacherNameMap = new Map(data.teachers.map((t) => [t.id, t.full_name]));
      const teacherUserMap = new Map(
        data.teachers.filter((t) => t.user_id).map((t) => [String(t.user_id), t.full_name]),
      );

      const subjectAcc = new Map<
        string,
        {
          subject_id: string;
          subject_name: string;
          subject_code: string;
          course_name: string;
          teacherNames: Set<string>;
          batches: Set<string>;
          total_slots: number;
          total_periods: number;
          total_weekly_hours: number;
        }
      >();

      for (const sl of data.slots) {
        if (!sl.subject_id) continue;
        const key = sl.subject_id;
        if (!subjectAcc.has(key)) {
          subjectAcc.set(key, {
            subject_id: sl.subject_id,
            subject_name: sl.subject_name || 'Subject',
            subject_code: sl.subject_code || '—',
            course_name: sl.course_name || '—',
            teacherNames: new Set(),
            batches: new Set(),
            total_slots: 0,
            total_periods: 0,
            total_weekly_hours: 0,
          });
        }
        const entry = subjectAcc.get(key)!;
        entry.total_slots += 1;
        entry.total_periods += Math.max(1, Number(sl.periods_count ?? 1));
        entry.total_weekly_hours += computeSlotHours(sl.start_time, sl.end_time);
        if (sl.batch_id) entry.batches.add(sl.batch_id);
        const tName =
          (sl.staff_id && teacherNameMap.get(sl.staff_id)) ||
          (sl.teacher_user_id && teacherUserMap.get(sl.teacher_user_id));
        if (tName) entry.teacherNames.add(tName);
      }

      const subjectWise = Array.from(subjectAcc.values())
        .map((s) => ({
          subject_id: s.subject_id,
          subject_name: s.subject_name,
          subject_code: s.subject_code,
          course_name: s.course_name,
          teachers_count: s.teacherNames.size,
          teacher_names: Array.from(s.teacherNames),
          batches_count: s.batches.size,
          total_slots: s.total_slots,
          total_periods: s.total_periods,
          total_weekly_hours: Math.round(s.total_weekly_hours * 100) / 100,
        }))
        .sort((a, b) => b.total_periods - a.total_periods);

      res.json({ success: true, data: { teacher_wise: teacherWise, subject_wise: subjectWise } });
    } catch (err) {
      logger.error({ err }, 'Error generating workload reports');
      res.status(500).json({ success: false, message: 'Failed to generate workload reports' });
    } finally {
      client?.release();
    }
  },
};

export default staffAssignmentWorkloadService;
