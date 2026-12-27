import type { Request, Response } from 'express';
import type { PoolClient } from 'pg';
import pino from 'pino';
import { z } from 'zod';
import pool from '@src/db/db';
import {
  getTeacherAssignedSubjectIds,
  getTeacherEffectiveAllocations,
} from '@src/utils/staffTeacherScopeHelper';
import { createStudyMaterialSchema } from '@src/schemas/teacherPortalSchema';
import type {
  TeacherActor,
  TeacherPortalMutationResult,
} from '@src/interfaces/teacherPortalInterface';
import { isFullAdminRole, type TenantPermissionMatrix } from '@src/services/permissionHelper';
import { getUserScope } from '@src/utils/userScope';

const logger = pino();
const uuidSchema = z.string().uuid();

const getTeacherActor = (req: Request): TeacherActor | null => {
  const user = req.user as {
    id?: unknown;
    institute_id?: unknown;
    name?: unknown;
    email?: unknown;
    role_name?: unknown;
    user_type?: unknown;
    is_full_admin?: boolean;
  } | undefined;
  if (user?.user_type === 'student' || String(user?.role_name || '').toLowerCase() === 'student') {
    return null;
  }
  const instituteId = typeof user?.institute_id === 'string' && uuidSchema.safeParse(user.institute_id).success
    ? user.institute_id
    : null;
  const userId = typeof user?.id === 'string' && uuidSchema.safeParse(user.id).success ? user.id : undefined;
  if (!instituteId || !userId) return null;

  const isFullAdmin = user?.is_full_admin === true || isFullAdminRole(user?.role_name, userId, instituteId);
  return {
    instituteId,
    userId,
    name: typeof user?.name === 'string' && user.name.trim() ? user.name : typeof user?.email === 'string' ? user.email : 'Faculty',
    roleName: typeof user?.role_name === 'string' ? user.role_name : 'Teacher',
    isFullAdmin,
  };
};

const requireTeacherActor = async (
  req: Request,
  res: Response,
  requiredAction: 'can_view' | 'can_add' | 'can_edit' | 'can_delete' = 'can_view',
  fallbackModule?: string | string[],
): Promise<TeacherActor | null> => {
  const actor = getTeacherActor(req);
  if (!actor) {
    res.status(401).json({ success: false, message: 'Teacher or staff session is required' });
    return null;
  }
  const user = req.user as { permissions?: TenantPermissionMatrix } | undefined;
  const hasTeacherPortalPerm =
    actor.isFullAdmin || Boolean(user?.permissions?.teacher_portal?.[requiredAction]);
  const isTeachingUser =
    (user as { staff_type?: string } | undefined)?.staff_type === 'teaching'
    || /(teacher|faculty|lecturer|instructor|professor|tutor)/i.test(actor.roleName);
  const fallbackModules = Array.isArray(fallbackModule) ? fallbackModule : fallbackModule ? [fallbackModule] : [];
  const hasFallbackPermission =
    fallbackModules.some((moduleKey) => Boolean(user?.permissions?.[moduleKey]?.[requiredAction]));
  if (!hasTeacherPortalPerm && !(isTeachingUser && hasFallbackPermission)) {
    res.status(403).json({
      success: false,
      message: `Permission denied: teacher_portal (${requiredAction}) is required.`,
    });
    return null;
  }
  return actor;
};

const dayNameMap: Record<number, string> = {
  1: 'Monday',
  2: 'Tuesday',
  3: 'Wednesday',
  4: 'Thursday',
  5: 'Friday',
  6: 'Saturday',
  7: 'Sunday',
};

const dayIndexByName: Record<string, number> = {
  monday: 1,
  mon: 1,
  tuesday: 2,
  tue: 2,
  wednesday: 3,
  wed: 3,
  thursday: 4,
  thu: 4,
  friday: 5,
  fri: 5,
  saturday: 6,
  sat: 6,
  sunday: 7,
  sun: 7,
};

const parseMinutes = (hhmm: string): number => {
  const m = /^(\d{1,2}):(\d{2})$/.exec((hhmm || '').trim());
  if (!m) return 0;
  return Number(m[1]) * 60 + Number(m[2]);
};

const computeHours = (start: string, end: string): number => {
  const diff = parseMinutes(end) - parseMinutes(start);
  return diff > 0 ? Math.round((diff / 60) * 100) / 100 : 0;
};

const getTodayIsoWeekday = (): number => {
  const jsDay = new Date().getDay();
  return jsDay === 0 ? 7 : jsDay;
};

const getTodayIsoDate = (): string => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

const isSlotScheduledOnDate = (
  slot: {
    class_date?: unknown;
    effective_from?: unknown;
    effective_to?: unknown;
    day_of_week: unknown;
  },
  date: string,
): boolean => {
  const effectiveFrom = typeof slot.effective_from === 'string' ? slot.effective_from.slice(0, 10) : '';
  const effectiveTo = typeof slot.effective_to === 'string' ? slot.effective_to.slice(0, 10) : '';
  if ((effectiveFrom && date < effectiveFrom) || (effectiveTo && date > effectiveTo)) return false;
  if (typeof slot.class_date === 'string' && slot.class_date) {
    return slot.class_date.slice(0, 10) === date;
  }
  const jsDay = new Date(`${date}T00:00:00.000Z`).getUTCDay();
  const isoWeekday = jsDay === 0 ? 7 : jsDay;
  return Number(slot.day_of_week) === isoWeekday;
};

export const teacherPortalService = {
  getDashboard: async (req: Request, res: Response): Promise<void> => {
    const actor = await requireTeacherActor(req, res);
    if (!actor) return;

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const alloc = await getTeacherEffectiveAllocations(client, actor.instituteId, actor.userId, {
        isFullAdmin: false,
      });
      const todayDay = getTodayIsoWeekday();
      const todayDate = getTodayIsoDate();

      const dashRes = await client.query<{
        fn_tp_get_dashboard: {
          profile: Record<string, unknown> | null;
          batches: Array<Record<string, unknown>>;
          courses: Array<Record<string, unknown>>;
          total_students: number;
          slots: Array<Record<string, unknown>>;
          substitute_slots: Array<Record<string, unknown>>;
          pending_evaluations: number;
          recent_announcements: Array<Record<string, unknown>>;
          study_materials_count: number;
        };
      }>(
        `SELECT public.fn_tp_get_dashboard(
          $1::uuid, $2::uuid, $3::boolean, $4::uuid, $5::uuid[], $6::uuid[], $7::date
        ) AS fn_tp_get_dashboard`,
        [
          actor.instituteId,
          actor.userId,
          alloc.isUnscopedAdmin,
          alloc.staffId,
          alloc.courseIds,
          alloc.batchIds,
          todayDate,
        ],
      );

      const payload = dashRes.rows[0]?.fn_tp_get_dashboard;
      const profile = payload?.profile || null;
      const slots = payload?.slots || [];
      const substituteSlots = payload?.substitute_slots || [];

      const weeklyHours = slots
        .filter((sl) => !sl.class_date && (!sl.effective_from || String(sl.effective_from).slice(0, 10) <= todayDate))
        .reduce((sum, sl) => sum + computeHours(String(sl.start_time), String(sl.end_time)), 0);

      const todaySlots = [
        ...slots.filter((sl) => isSlotScheduledOnDate(sl as { class_date?: unknown; effective_from?: unknown; effective_to?: unknown; day_of_week: unknown }, todayDate)),
        ...substituteSlots,
      ].sort((a, b) => String(a.start_time).localeCompare(String(b.start_time)));

      res.json({
        success: true,
        data: {
          profile: {
            user_id: actor.userId,
            staff_id: alloc.staffId,
            employee_id: profile?.employee_id || null,
            full_name: profile?.full_name || actor.name,
            designation: profile?.designation || actor.roleName,
            department: profile?.department || null,
            photo_url: profile?.photo_url || null,
            max_weekly_hours: Number(profile?.max_weekly_hours || 24),
          },
          stats: {
            assigned_courses: payload?.courses?.length || 0,
            assigned_batches: payload?.batches?.length || 0,
            total_students: payload?.total_students || 0,
            today_classes: todaySlots.length,
            weekly_hours: Math.round(weeklyHours * 100) / 100,
            max_weekly_hours: Number(profile?.max_weekly_hours || 24),
            pending_evaluations: payload?.pending_evaluations || 0,
            study_materials_count: payload?.study_materials_count || 0,
          },
          today_weekday: todayDay,
          today_weekday_name: dayNameMap[todayDay],
          today_schedule: todaySlots,
          batches: payload?.batches || [],
          courses: payload?.courses || [],
          recent_announcements: payload?.recent_announcements || [],
        },
      });
    } catch (err) {
      logger.error({ err }, 'Error loading teacher dashboard');
      res.status(500).json({ success: false, message: 'Failed to load teacher dashboard' });
    } finally {
      client?.release();
    }
  },

  getCoursesAndBatches: async (req: Request, res: Response): Promise<void> => {
    const actor = await requireTeacherActor(req, res, 'can_view', ['courses', 'batches']);
    if (!actor) return;

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const alloc = await getTeacherEffectiveAllocations(client, actor.instituteId, actor.userId, {
        isFullAdmin: false,
      });
      const includeStudents = req.query?.include_students === 'true';

      const result = await client.query<{
        fn_tp_get_courses_and_batches: {
          batches: Array<Record<string, unknown>>;
          students: Array<Record<string, unknown>>;
          courses: Array<Record<string, unknown>>;
          subjects: Array<Record<string, unknown>>;
        };
      }>(
        `SELECT public.fn_tp_get_courses_and_batches(
          $1::uuid, $2::boolean, $3::uuid[], $4::uuid[], $5::uuid[], $6::boolean
        ) AS fn_tp_get_courses_and_batches`,
        [
          actor.instituteId,
          alloc.isUnscopedAdmin,
          alloc.courseIds,
          alloc.batchIds,
          alloc.subjectIds,
          includeStudents,
        ],
      );

      const data = result.rows[0]?.fn_tp_get_courses_and_batches ?? {
        batches: [],
        students: [],
        courses: [],
        subjects: [],
      };

      const assignedSubjectIds = await getTeacherAssignedSubjectIds(
        client,
        actor.instituteId,
        actor.userId,
        alloc.subjectIds,
      );
      const batchIds = data.batches
        .map((batch) => String(batch.id))
        .filter((id) => uuidSchema.safeParse(id).success);
      const batchSubjects = batchIds.length > 0 && assignedSubjectIds.length > 0
        ? await client.query<{ batch_id: string; subject_ids: string[] }>(
          `SELECT batch.id AS batch_id,
             CASE
               WHEN cardinality(COALESCE(batch.subject_ids, '{}'::uuid[])) > 0 THEN
                 ARRAY(
                   SELECT DISTINCT assigned_subject.subject_id
                   FROM UNNEST(batch.subject_ids) AS assigned_subject(subject_id)
                   WHERE assigned_subject.subject_id = ANY($2::uuid[])
                 )
               ELSE
                 ARRAY(
                   SELECT DISTINCT course_subject.subject_id
                   FROM public.course_subjects AS course_subject
                   WHERE course_subject.institute_id = batch.institute_id
                     AND course_subject.course_id = batch.course_id
                     AND course_subject.subject_id = ANY($2::uuid[])
                 )
             END AS subject_ids
           FROM public.batches AS batch
           WHERE batch.institute_id = $1::uuid
             AND batch.id = ANY($3::uuid[])`,
          [actor.instituteId, assignedSubjectIds, batchIds],
        )
        : { rows: [] };
      const subjectIdsByBatch = new Map(
        batchSubjects.rows.map((batch) => [batch.batch_id, batch.subject_ids]),
      );
      const availableSubjectIds = Array.from(new Set(
        batchSubjects.rows.flatMap((batch) => batch.subject_ids),
      ));
      const subjects = availableSubjectIds.length > 0
        ? (await client.query(
          `SELECT id, name, code
           FROM public.subjects
           WHERE institute_id = $1::uuid
             AND id = ANY($2::uuid[])
           ORDER BY name`,
          [actor.instituteId, availableSubjectIds],
        )).rows
        : [];

      const studentsByBatch = new Map<string, Array<Record<string, unknown>>>();
      for (const student of data.students) {
        const batchKey = String(student.batch_id);
        const list = studentsByBatch.get(batchKey) || [];
        list.push(student);
        studentsByBatch.set(batchKey, list);
      }

      const batches = data.batches.map((batch) => {
        const students = studentsByBatch.get(String(batch.id)) || [];
        const batchWithSubjects = {
          ...batch,
          subject_ids: subjectIdsByBatch.get(String(batch.id)) || [],
        };
        return includeStudents
          ? { ...batchWithSubjects, enrolled_students: students.length, students }
          : batchWithSubjects;
      });

      res.json({
        success: true,
        data: {
          courses: data.courses,
          batches,
          subjects,
        },
      });
    } catch (err) {
      logger.error({ err }, 'Error loading teacher courses & batches');
      res.status(500).json({ success: false, message: 'Failed to fetch assigned courses and batches' });
    } finally {
      client?.release();
    }
  },

  getTimetable: async (req: Request, res: Response): Promise<void> => {
    const actor = await requireTeacherActor(req, res);
    if (!actor) return;

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const alloc = await getTeacherEffectiveAllocations(client, actor.instituteId, actor.userId, {
        isFullAdmin: false,
      });

      const todayDate = getTodayIsoDate();
      const throughDate = new Date(`${todayDate}T00:00:00.000Z`);
      throughDate.setUTCDate(throughDate.getUTCDate() + 89);

      const ttRes = await client.query<{
        fn_tp_get_timetable: {
          slots: Array<Record<string, unknown>>;
          substitute_slots: Array<Record<string, unknown>>;
          batches: Array<{
            id: string;
            name: string;
            code: string | null;
            course_id: string | null;
            course_name: string | null;
            start_time: string | null;
            end_time: string | null;
            days_of_week: unknown;
            classroom: string | null;
          }>;
        };
      }>(
        `SELECT public.fn_tp_get_timetable(
          $1::uuid, $2::uuid, $3::boolean, $4::uuid, $5::uuid[], $6::uuid[], $7::date, $8::date
        ) AS fn_tp_get_timetable`,
        [
          actor.instituteId,
          actor.userId,
          alloc.isUnscopedAdmin,
          alloc.staffId,
          alloc.courseIds,
          alloc.batchIds,
          todayDate,
          throughDate.toISOString().slice(0, 10),
        ],
      );

      const ttData = ttRes.rows[0]?.fn_tp_get_timetable ?? { slots: [], substitute_slots: [], batches: [] };
      const explicitBatchIds = new Set(ttData.slots.map((r) => String(r.batch_id)));
      const fallbackSlots: Array<Record<string, unknown>> = [];

      for (const b of ttData.batches) {
        if (explicitBatchIds.has(b.id)) continue;
        if (!alloc.isUnscopedAdmin && alloc.courseIds.length > 0 && b.course_id && !alloc.courseIds.includes(b.course_id)) {
          continue;
        }
        const daysList = Array.isArray(b.days_of_week) ? b.days_of_week : [];
        for (const d of daysList) {
          const idx = dayIndexByName[String(d).trim().toLowerCase()];
          if (!idx) continue;
          fallbackSlots.push({
            id: `batch-${b.id}-${idx}`,
            batch_id: b.id,
            batch_name: b.name,
            batch_code: b.code,
            course_id: b.course_id,
            course_name: b.course_name,
            subject_name: 'Batch Session',
            day_of_week: idx,
            start_time: b.start_time || '09:00',
            end_time: b.end_time || '10:00',
            room_no: b.classroom || '',
            slot_type: 'lecture',
            is_batch_fallback: true,
          });
        }
      }

      const combined = [...ttData.slots, ...fallbackSlots, ...ttData.substitute_slots].sort((a, b) => {
        const aDate = typeof a.class_date === 'string' ? a.class_date.slice(0, 10) : '';
        const bDate = typeof b.class_date === 'string' ? b.class_date.slice(0, 10) : '';
        if (aDate && bDate && aDate !== bDate) return aDate.localeCompare(bDate);
        if (aDate !== bDate) return aDate ? 1 : -1;
        if (Number(a.day_of_week) !== Number(b.day_of_week)) {
          return Number(a.day_of_week) - Number(b.day_of_week);
        }
        return String(a.start_time).localeCompare(String(b.start_time));
      });

      const todayWeekday = getTodayIsoWeekday();
      res.json({
        success: true,
        data: {
          today_weekday: todayWeekday,
          today_weekday_name: dayNameMap[todayWeekday],
          slots: combined,
          today_slots: combined.filter((s) =>
            isSlotScheduledOnDate(s as { class_date?: unknown; effective_from?: unknown; effective_to?: unknown; day_of_week: unknown }, todayDate),
          ),
        },
      });
    } catch (err) {
      logger.error({ err }, 'Error loading teacher timetable');
      res.status(500).json({ success: false, message: 'Failed to load teacher timetable' });
    } finally {
      client?.release();
    }
  },

  getMyStudents: async (req: Request, res: Response): Promise<void> => {
    const actor = await requireTeacherActor(req, res);
    if (!actor) return;

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const alloc = await getTeacherEffectiveAllocations(client, actor.instituteId, actor.userId, {
        isFullAdmin: false,
      });
      const assignedSubjectIds = alloc.isUnscopedAdmin
        ? []
        : await getTeacherAssignedSubjectIds(client, actor.instituteId, actor.userId, alloc.subjectIds);

      const batchFilter =
        typeof req.query.batch_id === 'string' && uuidSchema.safeParse(req.query.batch_id).success
          ? req.query.batch_id
          : null;
      const courseFilter =
        typeof req.query.course_id === 'string' && uuidSchema.safeParse(req.query.course_id).success
          ? req.query.course_id
          : null;
      const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

      const result = await client.query<{
        fn_tp_get_my_students: {
          students: Array<Record<string, unknown>>;
          memberships: Array<Record<string, unknown>>;
        };
      }>(
        `SELECT public.fn_tp_get_my_students(
          $1::uuid, $2::boolean, $3::uuid[], $4::uuid[], $5::text[], $6::uuid, $7::uuid, $8::text
        ) AS fn_tp_get_my_students`,
        [
          actor.instituteId,
          alloc.isUnscopedAdmin,
          alloc.courseIds,
          alloc.batchIds,
          assignedSubjectIds,
          batchFilter,
          courseFilter,
          search,
        ],
      );

      const payload = result.rows[0]?.fn_tp_get_my_students ?? { students: [], memberships: [] };
      const rosterRows = [...payload.students];
      const existingStudentIds = new Set(rosterRows.map((row) => String(row.id)));
      for (const membership of payload.memberships) {
        if (!existingStudentIds.has(String(membership.id))) {
          rosterRows.push(membership);
          existingStudentIds.add(String(membership.id));
        }
      }

      const rows = rosterRows
        .map((r) => {
          const total = Number(r.attendance_total || 0);
          const present = Number(r.attendance_present || 0);
          const attendancePct = total > 0 ? Math.round((present / total) * 1000) / 10 : 0;
          return {
            ...r,
            profile_student_id: r.profile_student_id ? String(r.profile_student_id) : null,
            attendance_pct: attendancePct,
            avg_exam_pct: Number(r.avg_exam_pct || 0),
          };
        })
        .sort((a, b) => String((a as { name?: string }).name || '').localeCompare(String((b as { name?: string }).name || '')));

      res.json({ success: true, data: rows });
    } catch (err) {
      logger.error({ err }, 'Error loading teacher student roster');
      res.status(500).json({ success: false, message: 'Failed to load student list' });
    } finally {
      client?.release();
    }
  },

  getPerformanceTracking: async (req: Request, res: Response): Promise<void> => {
    const actor = await requireTeacherActor(req, res);
    if (!actor) return;

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const alloc = await getTeacherEffectiveAllocations(client, actor.instituteId, actor.userId, {
        isFullAdmin: false,
      });

      const batchFilter =
        typeof req.query.batch_id === 'string' && uuidSchema.safeParse(req.query.batch_id).success
          ? req.query.batch_id
          : null;

      const perfRes = await client.query<{ fn_tp_get_performance_tracking: Array<Record<string, unknown>> }>(
        `SELECT public.fn_tp_get_performance_tracking(
          $1::uuid, $2::boolean, $3::uuid[], $4::uuid[], $5::uuid[], $6::uuid
        ) AS fn_tp_get_performance_tracking`,
        [
          actor.instituteId,
          alloc.isUnscopedAdmin,
          alloc.courseIds,
          alloc.batchIds,
          alloc.subjectIds,
          batchFilter,
        ],
      );

      const students = (perfRes.rows[0]?.fn_tp_get_performance_tracking || []).map((r) => {
        const attTotal = Number(r.attendance_total || 0);
        const attPresent = Number(r.attendance_present || 0);
        const attendancePct = attTotal > 0 ? Math.round((attPresent / attTotal) * 1000) / 10 : 0;
        const avgExamPct = Number(r.avg_exam_pct || 0);
        const avgAssignPct = Number(r.avg_assignment_pct || 0);

        const signals = [
          attTotal > 0 ? attendancePct : null,
          Number(r.exams_attempted) > 0 ? avgExamPct : null,
          Number(r.assignments_submitted) > 0 ? avgAssignPct : null,
        ].filter((v): v is number => v !== null);
        const compositeScore =
          signals.length > 0 ? Math.round((signals.reduce((a, b) => a + b, 0) / signals.length) * 10) / 10 : 0;

        const performanceBand =
          signals.length === 0
            ? 'No Data'
            : compositeScore >= 75
              ? 'Excellent'
              : compositeScore >= 50
                ? 'On Track'
                : 'Needs Attention';

        return {
          ...r,
          attendance_pct: attendancePct,
          avg_exam_pct: avgExamPct,
          avg_assignment_pct: avgAssignPct,
          composite_score: compositeScore,
          performance_band: performanceBand,
        };
      });

      res.json({ success: true, data: students });
    } catch (err) {
      logger.error({ err }, 'Error loading student performance');
      res.status(500).json({ success: false, message: 'Failed to load student performance analytics' });
    } finally {
      client?.release();
    }
  },

  listStudyMaterials: async (req: Request, res: Response): Promise<void> => {
    const actor = await requireTeacherActor(req, res);
    if (!actor) return;

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const scope = getUserScope(req);
      const alloc = await getTeacherEffectiveAllocations(client, actor.instituteId, actor.userId, {
        isFullAdmin: actor.isFullAdmin,
      });

      const courseFilter =
        typeof req.query.course_id === 'string' && uuidSchema.safeParse(req.query.course_id).success
          ? req.query.course_id
          : null;
      const batchFilter =
        typeof req.query.batch_id === 'string' && uuidSchema.safeParse(req.query.batch_id).success
          ? req.query.batch_id
          : null;

      const matsRes = await client.query<{ fn_tp_list_study_materials: unknown[] }>(
        `SELECT public.fn_tp_list_study_materials(
          $1::uuid, $2::boolean, $3::uuid[], $4::boolean, $5::uuid[], $6::uuid[], $7::uuid[], $8::uuid, $9::uuid
        ) AS fn_tp_list_study_materials`,
        [
          actor.instituteId,
          scope.isBranchRestricted,
          scope.branchIds,
          alloc.isUnscopedAdmin,
          alloc.courseIds,
          alloc.batchIds,
          alloc.subjectIds,
          courseFilter,
          batchFilter,
        ],
      );

      res.json({ success: true, data: matsRes.rows[0]?.fn_tp_list_study_materials ?? [] });
    } catch (err) {
      logger.error({ err }, 'Error listing study materials');
      res.status(500).json({ success: false, message: 'Failed to load study materials' });
    } finally {
      client?.release();
    }
  },

  createStudyMaterial: async (req: Request, res: Response): Promise<void> => {
    const actor = await requireTeacherActor(req, res, 'can_add');
    if (!actor) return;

    const parsed = createStudyMaterialSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, message: parsed.error.issues[0]?.message || 'Title and valid Course are required.' });
      return;
    }

    const { title, course_id: courseId, batch_id, subject_id, material_type: materialType, description, external_url } = parsed.data;
    const batchId = batch_id || null;
    const subjectId = subject_id || null;
    const externalUrl = external_url || null;

    if (!req.file && !externalUrl) {
      res.status(400).json({ success: false, message: 'Please upload a study material file or provide an external URL.' });
      return;
    }

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const scope = getUserScope(req);
      const alloc = await getTeacherEffectiveAllocations(client, actor.instituteId, actor.userId, {
        isFullAdmin: actor.isFullAdmin,
      });

      const fileUrl = req.file ? `/uploads/study_materials/${req.file.filename}` : null;
      const result = await client.query<{ fn_tp_create_study_material: TeacherPortalMutationResult }>(
        `SELECT public.fn_tp_create_study_material(
          $1::uuid, $2::uuid, $3::text, $4::boolean, $5::uuid[], $6::boolean,
          $7::uuid[], $8::uuid[], $9::uuid[], $10::uuid, $11::uuid, $12::uuid,
          $13::text, $14::text, $15::text, $16::text, $17::text, $18::text, $19::text, $20::bigint
        ) AS fn_tp_create_study_material`,
        [
          actor.instituteId,
          actor.userId,
          actor.name,
          scope.isBranchRestricted,
          scope.branchIds,
          alloc.isUnscopedAdmin,
          alloc.courseIds,
          alloc.batchIds,
          alloc.subjectIds,
          courseId,
          batchId,
          subjectId,
          title,
          description || null,
          materialType,
          fileUrl,
          req.file?.originalname || null,
          externalUrl,
          req.file?.mimetype || null,
          req.file?.size || null,
        ],
      );

      const out = result.rows[0]?.fn_tp_create_study_material;
      if (!out?.ok) {
        res.status(out?.status || 400).json({ success: false, message: out?.message || 'Failed to upload study material' });
        return;
      }
      res.status(out.status || 201).json({ success: true, data: out.data, message: out.message });
    } catch (err) {
      logger.error({ err }, 'Error creating study material');
      res.status(500).json({ success: false, message: 'Failed to upload study material' });
    } finally {
      client?.release();
    }
  },

  deleteStudyMaterial: async (req: Request, res: Response): Promise<void> => {
    const actor = await requireTeacherActor(req, res, 'can_delete');
    if (!actor) return;
    const id = String(req.params.id || '');
    if (!uuidSchema.safeParse(id).success) {
      res.status(400).json({ success: false, message: 'Invalid study material ID' });
      return;
    }

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const del = await client.query<{ fn_tp_delete_study_material: TeacherPortalMutationResult }>(
        `SELECT public.fn_tp_delete_study_material($1::uuid, $2::uuid, $3::uuid) AS fn_tp_delete_study_material`,
        [actor.instituteId, actor.userId, id],
      );
      const out = del.rows[0]?.fn_tp_delete_study_material;
      if (!out?.ok) {
        res.status(out?.status || 404).json({ success: false, message: out?.message || 'Study material not found or permission denied' });
        return;
      }
      res.json({ success: true, message: out.message });
    } catch (err) {
      logger.error({ err }, 'Error deleting study material');
      res.status(500).json({ success: false, message: 'Failed to delete study material' });
    } finally {
      client?.release();
    }
  },
};

export default teacherPortalService;
