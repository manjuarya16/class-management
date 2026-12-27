import type { Request, Response } from 'express';
import { randomBytes, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import pino from 'pino';
import bcrypt from 'bcryptjs';
import pool from '@src/db/db';
import {
  canAccessScopedRecord,
  getUserScope,
  isUserScopeRestricted,
  type UserScope,
} from '@src/utils/userScope';
import { getTeacherEffectiveAllocations } from '@src/utils/staffTeacherScopeHelper';
import { getAttendanceAccess } from '@src/utils/attendanceAccess';
import { createStudentPassword } from '@src/services/studentCredentials';
import { ensureDefaultExamFormats } from '@src/services/examFormatService';
import { deleteExamConfigurationsForExam } from '@src/services/examConfigurationService';
import { createStudentAttendanceCardQrToken } from '@src/utils/studentAttendanceCardQr';
import {
  getInstituteConfig,
  generateNextAdmissionNumber,
  generateNextRollNumber,
  getDefaultEnrollmentSubjectIds,
  normalizeCodePrefix,
} from '@src/services/instituteConfigHelper';
import { getActiveGradeRules } from '@src/services/gradeService';
import { getExamGroupKey, type ExamIdentity } from '@src/services/admitCardAllocationService';
import {
  createPaymentRecord,
  generateNextReceiptNumber,
  getApplicationFeeSummary,
  recalculateApplicationPaymentStatus,
  roundMoney,
  upsertStudentFeePlanAndInstallments,
} from '@src/services/feeLedgerHelper';
import type {
  ExamResultReviewSummary,
  ExamScopeAccessResult,
  ExamSubjectMark,
  ResolvedStudentRecord,
  StudentIdentityContext,
  TeacherExamRestriction,
} from '@src/interfaces/studentInterface';
import {
  addEnrollmentSchema,
  attendanceEntrySchema,
  bulkAttendanceSchema,
  bulkExamResultsSchema,
  bulkImportSchema,
  calculateExamResultsSchema,
  createExamSchedulesSchema,
  createExamSchema,
  examAdmitCardRollNumberSchema,
  examAttendanceManualSchema,
  examAttendanceScanSchema,
  examDraftSchema,
  examEnrollmentSchema,
  examEnrollmentStatusSchema,
  publishExamResultsSchema,
  saveExamSubjectVerificationSchema,
  scheduleExamStatusSchema,
  singleExamResultSchema,
  studentProfileUpdateSchema,
  studentStatusSchema,
  transferBatchSchema,
  updateEnrollmentSchema,
  uuidSchema,
} from '@src/schemas/studentSchema';

const logger = pino();

const admitCardVerifyRateBuckets = new Map<string, { count: number; resetAt: number }>();

const checkAdmitCardVerifyRateLimit = (ip: string): boolean => {
  const now = Date.now();
  const key = ip || 'unknown';
  const bucket = admitCardVerifyRateBuckets.get(key);
  if (!bucket || now > bucket.resetAt) {
    admitCardVerifyRateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (bucket.count >= 20) return false;
  bucket.count += 1;
  return true;
};

const getExamEnrollmentProgress = async (
  dbClient: PoolClient | typeof pool,
  instituteId: string,
  examIds: string[],
  courseId: string,
  batchId: string | null,
  branchIds: string[] | null = null,
): Promise<{ eligible_count: number; addressed_count: number; enrolled_count: number }> => {
  const result = await dbClient.query<{
    eligible_count: number;
    addressed_count: number;
    enrolled_count: number;
  }>(
    `SELECT * FROM public.fn_stu_exam_enrollment_progress($1::uuid, $2::uuid[], $3::uuid, $4::uuid, $5::uuid[])`,
    [instituteId, examIds, courseId, batchId, branchIds],
  );
  const progress = result.rows[0];
  return {
    eligible_count: Number(progress?.eligible_count || 0),
    addressed_count: Number(progress?.addressed_count || 0),
    enrolled_count: Number(progress?.enrolled_count || 0),
  };
};

const resolveExamBranchIds = (
  req: Request,
  requestedBranchIds: string[] | undefined,
  legacyBranchId?: string | null,
): { branchIds: string[]; error: string | null } => {
  const requested = requestedBranchIds?.length
    ? requestedBranchIds
    : legacyBranchId
      ? [legacyBranchId]
      : [];
  const scope = getUserScope(req);
  if (!scope.isBranchRestricted) return { branchIds: requested, error: null };
  if (scope.branchIds.length === 0) {
    return { branchIds: [], error: 'Permission denied: no branch assigned.' };
  }
  const branchIds = requested.length ? requested : scope.branchIds;
  if (branchIds.some((branchId) => !scope.branchIds.includes(branchId))) {
    return { branchIds: [], error: 'Permission denied: cannot create an exam for another branch.' };
  }
  return { branchIds, error: null };
};

const isPastAttendanceEditBlocked = (attendanceDate: string, allowPastEditDays: number): boolean => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(attendanceDate.trim());
  if (!match) return false;
  const targetUtc = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const now = new Date();
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const diffDays = Math.floor((todayUtc - targetUtc) / 86400000);
  return diffDays > Math.max(0, allowPastEditDays);
};

const getEndTimeFromDuration = (startTime: string, durationMinutes: number): string => {
  const [hours = 0, minutes = 0] = startTime.split(':').map(Number);
  const endMinutes = (hours * 60 + minutes + durationMinutes) % (24 * 60);
  return `${String(Math.floor(endMinutes / 60)).padStart(2, '0')}:${String(endMinutes % 60).padStart(2, '0')}`;
};

const matchesExamDuration = (startTime: string, endTime: string, durationMinutes: number): boolean => {
  const [startHours = 0, startMinutes = 0] = startTime.split(':').map(Number);
  const [endHours = 0, endMinutes = 0] = endTime.split(':').map(Number);
  return endHours * 60 + endMinutes - (startHours * 60 + startMinutes) === durationMinutes;
};

const computeGrade = (
  obtained: number,
  maxMarks: number,
  passingMarks?: number,
  gradeRules?: Array<{ grade: string; marks_from: number; marks_upto: number }>,
): { grade: string; status: 'pass' | 'fail' } => {
  const pct = maxMarks > 0 ? (obtained / maxMarks) * 100 : 0;
  const passed = passingMarks !== undefined ? obtained >= passingMarks : pct >= 35;
  if (!passed) {
    const failGrade = gradeRules?.find((rule) => rule.grade.trim().toUpperCase() === 'F')?.grade;
    return { grade: failGrade || 'F', status: 'fail' };
  }
  if (gradeRules) {
    const percentage = Number(pct.toFixed(2));
    const matchingGrade = gradeRules.find(
      (rule) => percentage >= rule.marks_from && percentage <= rule.marks_upto,
    );
    return { grade: matchingGrade?.grade || 'N/A', status: 'pass' };
  }
  if (pct >= 90) return { grade: 'A+', status: 'pass' };
  if (pct >= 80) return { grade: 'A', status: 'pass' };
  if (pct >= 70) return { grade: 'B+', status: 'pass' };
  if (pct >= 60) return { grade: 'B', status: 'pass' };
  if (pct >= 50) return { grade: 'C', status: 'pass' };
  return { grade: 'D', status: 'pass' };
};

const getSessionAuth = (req: Request): { instituteId: string | null; staffId: string | null } => {
  const user = req.user as { id?: unknown; institute_id?: unknown } | undefined;
  const instituteId =
    typeof user?.institute_id === 'string' && uuidSchema.safeParse(user.institute_id).success
      ? user.institute_id
      : null;
  const staffId =
    typeof user?.id === 'string' && uuidSchema.safeParse(user.id).success ? user.id : null;
  return { instituteId, staffId };
};

const getStudentPortalIdentity = (req: Request): StudentIdentityContext | null => {
  const user = req.user as
    | {
        id?: unknown;
        applicant_id?: unknown;
        application_id?: unknown;
        institute_id?: unknown;
        user_type?: unknown;
        role_name?: unknown;
      }
    | undefined;
  const applicantId = typeof user?.applicant_id === 'string' ? user.applicant_id : user?.id;
  if (
    (user?.user_type !== 'student' && user?.role_name !== 'student') ||
    typeof applicantId !== 'string' ||
    !uuidSchema.safeParse(applicantId).success ||
    typeof user?.institute_id !== 'string' ||
    !uuidSchema.safeParse(user.institute_id).success
  ) {
    return null;
  }
  const applicationId =
    typeof user.application_id === 'string' && uuidSchema.safeParse(user.application_id).success
      ? user.application_id
      : null;
  return { applicantId, applicationId, instituteId: user.institute_id };
};

const loadExamGroupSubjectMarks = async (
  dbClient: PoolClient | typeof pool,
  instituteId: string,
  examIds: string[],
  studentIds: string[],
): Promise<Map<string, ExamSubjectMark[]>> => {
  const result = await dbClient.query<{
    rows: Array<{
      student_id: string;
      exam_id: string;
      subject_name: string;
      obtained_marks: number | string | null;
      max_marks: number | string;
      grade: string | null;
      result_status: 'pass' | 'fail' | 'absent' | null;
    }>;
  }>(`SELECT public.fn_stu_exam_group_subject_marks($1::uuid, $2::uuid[], $3::uuid[]) AS rows`, [
    instituteId,
    examIds,
    studentIds,
  ]);
  const subjectMarks = new Map<string, ExamSubjectMark[]>();
  const rawRows = result.rows[0]?.rows || [];
  for (const row of rawRows) {
    const marks = subjectMarks.get(row.student_id) || [];
    marks.push({
      exam_id: row.exam_id,
      subject_name: row.subject_name,
      obtained_marks: row.obtained_marks === null ? null : Number(row.obtained_marks),
      max_marks: Number(row.max_marks),
      grade: row.grade,
      result_status: row.result_status,
    });
    subjectMarks.set(row.student_id, marks);
  }
  return subjectMarks;
};

const loadExamResultReview = async (
  dbClient: PoolClient | typeof pool,
  examId: string,
  instituteId: string,
): Promise<ExamResultReviewSummary | null> => {
  const result = await dbClient.query<{ review: ExamResultReviewSummary | null }>(
    `SELECT public.fn_stu_exam_load_result_review($1::uuid, $2::uuid) AS review`,
    [examId, instituteId],
  );
  return result.rows[0]?.review || null;
};

const updateExamGroupRanks = async (
  dbClient: PoolClient | typeof pool,
  instituteId: string,
  review: ExamResultReviewSummary,
  markGenerated: boolean,
): Promise<string | null> => {
  if (!review.anchor_exam_id) {
    throw new Error('No subject schedules are available for ranking.');
  }
  const rowsRes = await dbClient.query<{
    rows: Array<{
      student_id: string;
      student_code: string | null;
      name: string;
      roll_number: string | null;
      total_marks: number | string;
      percentage: number | string;
    }>;
  }>(`SELECT public.fn_stu_exam_get_ranking_rows($1::uuid, $2::uuid, $3::uuid[]) AS rows`, [
    instituteId,
    review.anchor_exam_id,
    review.student_ids,
  ]);
  const rankingRows = rowsRes.rows[0]?.rows || [];
  const rankingScore = (row: (typeof rankingRows)[number]) =>
    Number(review.exam.calculate_percentage ? row.percentage : row.total_marks);
  rankingRows.sort(
    (left, right) =>
      rankingScore(right) - rankingScore(left) ||
      String(left.roll_number || left.student_code || left.name).localeCompare(
        String(right.roll_number || right.student_code || right.name),
      ),
  );
  let currentRank = 0;
  let previousScore: number | null = null;
  const rankUpdates = rankingRows.map((row, index) => {
    const score = rankingScore(row);
    if (review.exam.enable_student_ranking && score !== previousScore) {
      currentRank = index + 1;
    }
    const rank = review.exam.enable_student_ranking ? currentRank : 0;
    previousScore = score;
    return { student_id: row.student_id, rank };
  });
  const updated = await dbClient.query<{ ranking_generated_at: string | null }>(
    `SELECT public.fn_stu_exam_apply_group_ranks($1::uuid, $2::uuid, $3::uuid[], $4::int[], $5::boolean) AS ranking_generated_at`,
    [
      instituteId,
      review.anchor_exam_id,
      rankUpdates.map((row) => row.student_id),
      rankUpdates.map((row) => row.rank),
      markGenerated,
    ],
  );
  return updated.rows[0]?.ranking_generated_at || null;
};

const resolveStudentRecord = async (
  dbClient: PoolClient | typeof pool,
  instituteId: string,
  idOrApplicationId: string,
  materializeIfApplicationOnly = false,
): Promise<ResolvedStudentRecord | null> => {
  const res = await dbClient.query<{ student: ResolvedStudentRecord | null }>(
    `SELECT public.fn_stu_resolve_student_record($1::uuid, $2::uuid, $3::boolean) AS student`,
    [instituteId, idOrApplicationId, materializeIfApplicationOnly],
  );
  return res.rows[0]?.student || null;
};

const canAccessStudentRecord = async (
  dbClient: Pool | PoolClient,
  instituteId: string,
  scope: ReturnType<typeof getUserScope>,
  student: {
    id: string;
    branch_id?: string | null;
    batch_id?: string | null;
    course_id?: string | null;
  },
): Promise<boolean> => {
  const res = await dbClient.query<{ ok: boolean }>(
    `SELECT public.fn_stu_can_access_student_record(
       $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid,
       $6::boolean, $7::uuid[], $8::boolean, $9::uuid[], $10::boolean, $11::uuid[]
     ) AS ok`,
    [
      instituteId,
      student.id,
      student.branch_id || null,
      student.course_id || null,
      student.batch_id || null,
      scope.isBranchRestricted,
      scope.branchIds,
      scope.isCourseRestricted,
      scope.courseIds,
      scope.isBatchRestricted,
      scope.batchIds,
    ],
  );
  return Boolean(res.rows[0]?.ok);
};

const getTeacherExamRestriction = async (
  dbClient: Pool | PoolClient,
  instituteId: string,
  req: Request,
): Promise<TeacherExamRestriction> => {
  const user = req.user as
    | {
        id?: unknown;
        user_type?: unknown;
        role_name?: unknown;
        roles?: unknown;
        staff_type?: unknown;
        is_full_admin?: unknown;
      }
    | undefined;
  if (!user || user.is_full_admin) {
    return { isTeacher: false, batchIds: [], subjectIds: [], courseIds: [] };
  }
  const userId = typeof user.id === 'string' && uuidSchema.safeParse(user.id).success ? user.id : null;
  if (!userId) {
    return { isTeacher: false, batchIds: [], subjectIds: [], courseIds: [] };
  }
  const roleNames: string[] = [];
  if (typeof user.role_name === 'string') roleNames.push(user.role_name.toLowerCase());
  if (Array.isArray(user.roles)) {
    for (const r of user.roles) {
      if (typeof r === 'string') roleNames.push(r.toLowerCase());
    }
  }
  const isTeacherRole =
    user?.staff_type === 'teaching' ||
    roleNames.some((r) => r === 'teacher' || r === 'faculty' || r === 'instructor');
  let isTeachingStaff = isTeacherRole;
  if (!isTeachingStaff) {
    const staffRes = await dbClient.query<{ role_name: string | null }>(
      `SELECT public.fn_stu_get_staff_role_name($1::uuid, $2::uuid) AS role_name`,
      [instituteId, userId],
    );
    const dbRole = String(staffRes.rows[0]?.role_name || '').trim().toLowerCase();
    isTeachingStaff = dbRole === 'teacher' || dbRole === 'faculty' || dbRole === 'instructor';
  }
  if (!isTeachingStaff) {
    return { isTeacher: false, batchIds: [], subjectIds: [], courseIds: [] };
  }
  const alloc = await getTeacherEffectiveAllocations(dbClient, instituteId, userId, { isFullAdmin: false });
  if (alloc.isUnscopedAdmin) {
    return { isTeacher: false, batchIds: [], subjectIds: [], courseIds: [] };
  }
  return {
    isTeacher: true,
    batchIds: alloc.batchIds,
    subjectIds: alloc.subjectIds,
    courseIds: alloc.courseIds,
  };
};

const hasOutOfScopeBatchesForCourse = async (
  dbClient: Pool | PoolClient,
  instituteId: string,
  courseId: string,
  scope: UserScope,
): Promise<boolean> => {
  const res = await dbClient.query<{ has_other: boolean }>(
    `SELECT public.fn_stu_has_out_of_scope_batches(
       $1::uuid, $2::uuid, $3::boolean, $4::uuid[], $5::boolean, $6::uuid[]
     ) AS has_other`,
    [
      instituteId,
      courseId,
      scope.isBranchRestricted,
      scope.branchIds,
      scope.isBatchRestricted,
      scope.batchIds,
    ],
  );
  return Boolean(res.rows[0]?.has_other);
};

const assertExamScopeAccess = async (
  dbClient: Pool | PoolClient,
  instituteId: string,
  req: Request,
  exam: {
    id?: string;
    branch_id?: string | null;
    batch_branch_id?: string | null;
    course_id?: string | null;
    batch_id?: string | null;
    subject_id?: string | null;
  },
  options?: {
    checkTeacherSubject?: boolean;
    requireUnsharedBatch?: boolean;
  },
): Promise<ExamScopeAccessResult> => {
  const scope = getUserScope(req);
  let branchId = exam.branch_id ?? exam.batch_branch_id ?? null;
  let courseId = exam.course_id ?? null;
  let batchId = exam.batch_id ?? null;
  let subjectId = exam.subject_id ?? null;

  if (exam.id && (branchId === null || subjectId === undefined)) {
    const rowRes = await dbClient.query<{
      fields: {
        branch_id: string | null;
        batch_branch_id: string | null;
        course_id: string | null;
        batch_id: string | null;
        subject_id: string | null;
      } | null;
    }>(`SELECT public.fn_stu_get_exam_scope_fields($1::uuid, $2::uuid) AS fields`, [
      instituteId,
      exam.id,
    ]);
    const row = rowRes.rows[0]?.fields;
    if (row) {
      branchId = row.branch_id ?? row.batch_branch_id;
      courseId = courseId ?? row.course_id;
      batchId = batchId ?? row.batch_id;
      subjectId = subjectId ?? row.subject_id;
    }
  }

  const allowed = await canAccessScopedRecord(dbClient, instituteId, scope, branchId, batchId, {
    recordCourseId: courseId,
  });
  if (!allowed) {
    return { ok: false, status: 403, message: 'Permission denied for this exam.' };
  }

  if (options?.requireUnsharedBatch && !batchId && courseId && isUserScopeRestricted(req)) {
    const shared = await hasOutOfScopeBatchesForCourse(dbClient, instituteId, courseId, scope);
    if (shared) {
      return {
        ok: false,
        status: 403,
        message: 'Permission denied: cannot modify a course-wide exam shared outside your scope.',
      };
    }
  }

  const teacher = await getTeacherExamRestriction(dbClient, instituteId, req);
  if (teacher.isTeacher) {
    if (!batchId || !teacher.batchIds.includes(batchId)) {
      return { ok: false, status: 403, message: 'Permission denied: exam is outside your allocated batches.' };
    }
    if (options?.checkTeacherSubject && (!subjectId || !teacher.subjectIds.includes(subjectId))) {
      return { ok: false, status: 403, message: 'Permission denied: exam is outside your allocated subjects.' };
    }
  }

  return { ok: true };
};

const studentService = {
  listAll: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({
        success: false,
        message: 'A valid institution session is required',
      });
      return;
    }

    try {
      const scope = getUserScope(req);
      const requestedBranchId =
        typeof req.query.branch_id === 'string' && uuidSchema.safeParse(req.query.branch_id).success
          ? req.query.branch_id
          : null;
      const rawStatus =
        typeof req.query.status === 'string' ? req.query.status.trim().toLowerCase() : '';
      const validStatuses = ['active', 'inactive', 'completed', 'discontinued', 'all'];
      const statusFilter = validStatuses.includes(rawStatus) ? rawStatus : 'active';

      if (requestedBranchId && scope.isBranchRestricted && !scope.branchIds.includes(requestedBranchId)) {
        res.status(403).json({ success: false, message: 'Permission denied for selected branch.' });
        return;
      }

      const result = await pool.query<{ rows: Array<Record<string, unknown>> }>(
        `SELECT public.fn_stu_list_all(
           $1::uuid, $2::text, $3::uuid,
           $4::boolean, $5::uuid[], $6::boolean, $7::uuid[], $8::boolean, $9::uuid[]
         ) AS rows`,
        [
          instituteId,
          statusFilter,
          requestedBranchId,
          scope.isBranchRestricted,
          scope.branchIds,
          scope.isCourseRestricted,
          scope.courseIds,
          scope.isBatchRestricted,
          scope.batchIds,
        ],
      );
      const students = result.rows[0]?.rows || [];

      let fullPaidCount = 0;
      let installmentCount = 0;
      let totalCollected = 0;

      for (const s of students) {
        const hasLedger = Number(s.payments_count || 0) > 0 || Number(s.total_refunded || 0) > 0;
        const paid = hasLedger
          ? Number(s.total_paid_payments || 0)
          : Number(s.total_paid_payments || s.portal_paid_amount || 0);
        totalCollected += paid;
        if (paid > 0) {
          if (s.fee_plan === 'installment') {
            installmentCount++;
          } else {
            fullPaidCount++;
          }
        }
      }

      res.status(200).json({
        success: true,
        data: students,
        stats: {
          total_students: students.length,
          full_paid_count: fullPaidCount,
          installment_count: installmentCount,
          total_collected: totalCollected,
        },
      });
    } catch (error: unknown) {
      logger.error({ error, instituteId }, 'Could not list students');
      res.status(500).json({ success: false, message: 'Unable to retrieve students' });
    }
  },

  getById: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({
        success: false,
        message: 'A valid institution session is required',
      });
      return;
    }
    if (getAttendanceAccess(req).isStudent) {
      res.status(403).json({ success: false, message: 'Use the student portal to view your own records.' });
      return;
    }
    const parsedId = uuidSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      res.status(400).json({ success: false, message: 'Invalid student ID' });
      return;
    }

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const student = await resolveStudentRecord(client, instituteId, parsedId.data, true);
      if (!student) {
        await client.query('ROLLBACK');
        res.status(404).json({ success: false, message: 'Student not found' });
        return;
      }
      const scope = getUserScope(req);
      if (!(await canAccessStudentRecord(client, instituteId, scope, student))) {
        await client.query('ROLLBACK');
        res.status(403).json({
          success: false,
          message: 'Permission denied: student is outside your assigned branch, course, or batch scope.',
        });
        return;
      }
      await client.query('COMMIT');

      const attendanceAccess = getAttendanceAccess(req);
      let attendanceMode = 'admin';
      const { staffId } = getSessionAuth(req);
      if (!attendanceAccess.isInstitutionAdmin && !attendanceAccess.isTeacher) {
        attendanceMode = 'none';
      } else if (attendanceAccess.isTeacher) {
        if (!staffId) {
          res.status(401).json({ success: false, message: 'A valid staff session is required' });
          return;
        }
        attendanceMode = 'teacher';
      }

      const payloadRes = await pool.query<{
        payload: {
          institute: Record<string, unknown> | null;
          course: { id: string; name: string; code: string } | null;
          branch: { id: string; name: string } | null;
          batch: { id: string; name: string; code: string } | null;
          application: Record<string, unknown> | null;
          enrollments: Array<Record<string, unknown>>;
          batch_history: Array<Record<string, unknown>>;
          documents: Array<Record<string, unknown>>;
          payments: Array<Record<string, unknown>>;
          refunds: Array<Record<string, unknown>>;
          fee_components: Array<Record<string, unknown>>;
          attendance: Array<{ status: string } & Record<string, unknown>>;
          exam_results: Array<
            { obtained_marks: number | null; max_marks: number; result_status: string } & Record<
              string,
              unknown
            >
          >;
          linked_app_ids: string[];
        };
      }>(
        `SELECT public.fn_stu_get_by_id_payload(
           $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::text,
           $6::uuid, $7::uuid, $8::uuid,
           $9::boolean, $10::uuid[], $11::boolean, $12::uuid[], $13::boolean, $14::uuid[],
           $15::text, $16::uuid
         ) AS payload`,
        [
          instituteId,
          student.id,
          student.application_id || null,
          student.applicant_id || null,
          student.name || '',
          student.course_id || null,
          student.branch_id || null,
          student.batch_id || null,
          scope.isBranchRestricted,
          scope.branchIds,
          scope.isCourseRestricted,
          scope.courseIds,
          scope.isBatchRestricted,
          scope.batchIds,
          attendanceMode,
          staffId,
        ],
      );

      const details = payloadRes.rows[0]!.payload;
      const attendanceRows = details.attendance || [];
      const attendanceSummary = {
        total: attendanceRows.length,
        present: attendanceRows.filter((r) => r.status === 'present').length,
        absent: attendanceRows.filter((r) => r.status === 'absent').length,
        late: attendanceRows.filter((r) => r.status === 'late').length,
        excused: attendanceRows.filter((r) => r.status === 'excused').length,
        percentage:
          attendanceRows.length > 0
            ? Number(
                (
                  (attendanceRows.filter((r) => r.status === 'present' || r.status === 'late').length /
                    attendanceRows.length) *
                  100
                ).toFixed(1),
              )
            : 0,
      };

      const examRows = details.exam_results || [];
      const numericExams = examRows.filter((e) => e.obtained_marks !== null && Number(e.max_marks) > 0);
      const examSummary = {
        total_exams: examRows.length,
        passed: examRows.filter((e) => e.result_status === 'pass').length,
        failed: examRows.filter((e) => e.result_status === 'fail').length,
        absent: examRows.filter((e) => e.result_status === 'absent').length,
        average_percentage:
          numericExams.length > 0
            ? Number(
                (
                  numericExams.reduce(
                    (sum, item) => sum + (Number(item.obtained_marks) / Number(item.max_marks)) * 100,
                    0,
                  ) / numericExams.length
                ).toFixed(1),
              )
            : 0,
      };

      const instituteConfig = await getInstituteConfig(client, instituteId);
      const linkedAppIds = details.linked_app_ids || [];
      const appSummariesRaw = await Promise.all(
        linkedAppIds.map((aid) => getApplicationFeeSummary(pool, instituteId, aid)),
      );
      const feeSummaries = appSummariesRaw.filter((s): s is NonNullable<typeof s> => Boolean(s));
      const aggregatedFeeSummary = {
        base_fee: roundMoney(feeSummaries.reduce((acc, s) => acc + s.base_fee, 0)),
        discount_total: roundMoney(feeSummaries.reduce((acc, s) => acc + s.discount_total, 0)),
        waiver_total: roundMoney(feeSummaries.reduce((acc, s) => acc + s.waiver_total, 0)),
        late_fee_total: roundMoney(feeSummaries.reduce((acc, s) => acc + s.late_fee_total, 0)),
        net_payable: roundMoney(feeSummaries.reduce((acc, s) => acc + s.net_payable, 0)),
        net_paid: roundMoney(feeSummaries.reduce((acc, s) => acc + s.net_paid, 0)),
        balance_due: roundMoney(feeSummaries.reduce((acc, s) => acc + s.balance_due, 0)),
        advance_credit: roundMoney(feeSummaries.reduce((acc, s) => acc + s.advance_credit, 0)),
        overdue_amount: roundMoney(feeSummaries.reduce((acc, s) => acc + s.overdue_amount, 0)),
      };
      const allInstallments = feeSummaries.flatMap((s) =>
        s.installments.map((inst) => ({
          ...inst,
          application_id: s.application_id,
          course_id: s.course_id,
          course_name: s.course_name,
        })),
      );
      const allAdjustments = feeSummaries.flatMap((s) =>
        s.adjustments.map((adj) => ({
          ...adj,
          course_name: s.course_name,
        })),
      );

      res.status(200).json({
        success: true,
        data: {
          student: {
            ...student,
            course_name: details.course?.name ?? null,
            course_code: details.course?.code ?? null,
            branch_name: details.branch?.name ?? null,
            batch_name: details.batch?.name ?? null,
            batch_code: details.batch?.code ?? null,
          },
          institute: details.institute ?? null,
          application: details.application ?? null,
          enrollments: details.enrollments,
          batch_history: details.batch_history,
          documents: details.documents,
          payments: details.payments,
          refunds: details.refunds,
          fee_components: details.fee_components,
          fee_summaries: feeSummaries,
          fee_summary: aggregatedFeeSummary,
          installments: allInstallments,
          adjustments: allAdjustments,
          attendance: attendanceRows,
          attendance_summary: attendanceSummary,
          exam_results: examRows,
          exam_summary: examSummary,
          system_settings: instituteConfig,
        },
      });
    } catch (error: unknown) {
      if (client) await client.query('ROLLBACK').catch(() => undefined);
      logger.error({ error, instituteId }, 'Could not retrieve student profile');
      res.status(500).json({
        success: false,
        message: 'Unable to retrieve student details',
      });
    } finally {
      client?.release();
    }
  },

  getAttendanceCardQrToken: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({ success: false, message: 'A valid institution session is required' });
      return;
    }
    if (getAttendanceAccess(req).isStudent) {
      res.status(403).json({ success: false, message: 'Use the student portal to view your attendance QR code.' });
      return;
    }
    const parsedId = uuidSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      res.status(400).json({ success: false, message: 'Invalid student ID' });
      return;
    }
    try {
      const studentRes = await pool.query<{ id: string | null }>(
        `SELECT public.fn_stu_get_active_student_id($1::uuid, $2::uuid) AS id`,
        [instituteId, parsedId.data],
      );
      const studentId = studentRes.rows[0]?.id;
      if (!studentId) {
        res.status(404).json({ success: false, message: 'Active student was not found' });
        return;
      }
      const token = await createStudentAttendanceCardQrToken(instituteId, studentId);
      res.status(200).json({
        success: true,
        data: { token },
      });
    } catch (error: unknown) {
      logger.error({ error, instituteId, studentId: parsedId.data }, 'Could not create student attendance ID card QR code');
      res.status(500).json({ success: false, message: 'Unable to create the student attendance QR code' });
    }
  },

  updateProfile: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({
        success: false,
        message: 'A valid institution session is required',
      });
      return;
    }
    const parsedId = uuidSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      res.status(400).json({ success: false, message: 'Invalid student ID' });
      return;
    }
    const parsedBody = studentProfileUpdateSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({
        success: false,
        message: parsedBody.error.issues[0]?.message || 'Invalid profile fields',
      });
      return;
    }
    const data = parsedBody.data;
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const student = await resolveStudentRecord(client, instituteId, parsedId.data, true);
      if (!student) {
        await client.query('ROLLBACK');
        res.status(404).json({ success: false, message: 'Student not found' });
        return;
      }
      const scope = getUserScope(req);
      if (!(await canAccessStudentRecord(client, instituteId, scope, student))) {
        await client.query('ROLLBACK');
        res.status(403).json({
          success: false,
          message: 'Permission denied: student is outside your assigned branch, course, or batch scope.',
        });
        return;
      }

      const fullName = data.name ?? student.name;
      const parts = fullName.trim().split(/\s+/);
      const firstName = parts[0] || fullName;
      const lastName = parts.slice(1).join(' ') || '';

      await client.query(
        `SELECT public.fn_stu_update_profile($1::uuid, $2::uuid, $3::text, $4::text, $5::text, $6::jsonb)`,
        [
          student.id,
          student.application_id || null,
          fullName,
          firstName,
          lastName,
          JSON.stringify(data),
        ],
      );

      await client.query('COMMIT');
      res.status(200).json({
        success: true,
        message: 'Student profile updated successfully.',
      });
    } catch (error: unknown) {
      if (client) await client.query('ROLLBACK').catch(() => undefined);
      logger.error({ error, instituteId }, 'Could not update student profile');
      res.status(500).json({ success: false, message: 'Unable to update student profile' });
    } finally {
      client?.release();
    }
  },

  updateStatus: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({
        success: false,
        message: 'A valid institution session is required',
      });
      return;
    }
    const parsedId = uuidSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      res.status(400).json({ success: false, message: 'Invalid student ID' });
      return;
    }
    const parsedBody = studentStatusSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({
        success: false,
        message: parsedBody.error.issues[0]?.message || 'Invalid student status',
      });
      return;
    }
    const { status, reason } = parsedBody.data;
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const student = await resolveStudentRecord(client, instituteId, parsedId.data, true);
      if (!student) {
        await client.query('ROLLBACK');
        res.status(404).json({ success: false, message: 'Student not found' });
        return;
      }
      const scope = getUserScope(req);
      if (!(await canAccessStudentRecord(client, instituteId, scope, student))) {
        await client.query('ROLLBACK');
        res.status(403).json({
          success: false,
          message: 'Permission denied: student is outside your assigned branch, course, or batch scope.',
        });
        return;
      }

      const outcomeRes = await client.query<{
        result: {
          ok: boolean;
          status_code: number;
          message: string;
          data?: { id: string; status: string };
        };
      }>(
        `SELECT public.fn_stu_update_status(
           $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6::text, $7::text,
           $8::boolean, $9::uuid[], $10::boolean, $11::uuid[], $12::boolean, $13::uuid[]
         ) AS result`,
        [
          instituteId,
          student.id,
          student.application_id || null,
          student.course_id || null,
          student.branch_id || null,
          status,
          reason,
          scope.isBranchRestricted,
          scope.branchIds,
          scope.isCourseRestricted,
          scope.courseIds,
          scope.isBatchRestricted,
          scope.batchIds,
        ],
      );
      const outcome = outcomeRes.rows[0]!.result;
      if (!outcome.ok) {
        await client.query('ROLLBACK');
        res.status(outcome.status_code).json({ success: false, message: outcome.message });
        return;
      }

      await client.query('COMMIT');
      res.status(outcome.status_code).json({
        success: true,
        message: outcome.message,
        data: outcome.data,
      });
    } catch (error: unknown) {
      if (client) await client.query('ROLLBACK').catch(() => undefined);
      logger.error({ error, instituteId }, 'Could not update student status');
      res.status(500).json({ success: false, message: 'Unable to update student status' });
    } finally {
      client?.release();
    }
  },

  addEnrollment: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({
        success: false,
        message: 'A valid institution session is required',
      });
      return;
    }
    const parsedId = uuidSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      res.status(400).json({ success: false, message: 'Invalid student ID' });
      return;
    }
    const parsedBody = addEnrollmentSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({
        success: false,
        message: parsedBody.error.issues[0]?.message || 'Invalid enrollment data',
      });
      return;
    }
    const { course_id, branch_id, batch_id, roll_number, subject_ids, notes } = parsedBody.data;
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const student = await resolveStudentRecord(client, instituteId, parsedId.data, true);
      if (!student) {
        await client.query('ROLLBACK');
        res.status(404).json({ success: false, message: 'Student not found' });
        return;
      }
      const scope = getUserScope(req);
      if (!(await canAccessStudentRecord(client, instituteId, scope, student))) {
        await client.query('ROLLBACK');
        res.status(403).json({
          success: false,
          message: 'Permission denied: student is outside your assigned branch, course, or batch scope.',
        });
        return;
      }
      if (
        !(await canAccessScopedRecord(client, instituteId, scope, branch_id || student.branch_id, batch_id || null, {
          recordCourseId: course_id,
        }))
      ) {
        await client.query('ROLLBACK');
        res.status(403).json({
          success: false,
          message: 'Permission denied: target course, branch, or batch is outside your assigned scope.',
        });
        return;
      }

      const instituteConfig = await getInstituteConfig(client, instituteId);
      const allowMultiCourse = Boolean(instituteConfig.class_course_settings?.enable_multi_course_enrollment);
      const resolvedSubjectIds =
        Array.isArray(subject_ids) && subject_ids.length > 0
          ? subject_ids
          : await getDefaultEnrollmentSubjectIds(client, instituteId, course_id, batch_id || null);

      const outcomeRes = await client.query<{
        result: {
          ok: boolean;
          status_code: number;
          message: string;
          data?: Record<string, unknown>;
        };
      }>(
        `SELECT public.fn_stu_add_enrollment(
           $1::uuid, $2::uuid, $3::text, $4::text, $5::text, $6::uuid, $7::text,
           $8::uuid, $9::uuid, $10::uuid, $11::text, $12::jsonb, $13::text, $14::boolean
         ) AS result`,
        [
          instituteId,
          student.id,
          student.name,
          student.email || null,
          student.phone || null,
          student.application_id || null,
          student.roll_number || null,
          course_id,
          branch_id || null,
          batch_id || null,
          roll_number || null,
          JSON.stringify(resolvedSubjectIds),
          notes,
          allowMultiCourse,
        ],
      );
      const outcome = outcomeRes.rows[0]!.result;
      if (!outcome.ok) {
        await client.query('ROLLBACK');
        res.status(outcome.status_code).json({ success: false, message: outcome.message });
        return;
      }

      await client.query('COMMIT');
      res.status(outcome.status_code).json({
        success: true,
        data: outcome.data,
        message: outcome.message,
      });
    } catch (error: unknown) {
      if (client) await client.query('ROLLBACK').catch(() => undefined);
      logger.error({ error, instituteId }, 'Could not add enrollment');
      res.status(500).json({
        success: false,
        message: 'Unable to add course/batch enrollment',
      });
    } finally {
      client?.release();
    }
  },

  updateEnrollment: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({
        success: false,
        message: 'A valid institution session is required',
      });
      return;
    }
    const parsedStudentId = uuidSchema.safeParse(req.params.id);
    const parsedEnrollId = uuidSchema.safeParse(req.params.enrollmentId);
    if (!parsedStudentId.success || !parsedEnrollId.success) {
      res.status(400).json({ success: false, message: 'Invalid student or enrollment ID' });
      return;
    }
    const parsedBody = updateEnrollmentSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({
        success: false,
        message: parsedBody.error.issues[0]?.message || 'Invalid enrollment update payload',
      });
      return;
    }
    const { subject_ids, status, notes } = parsedBody.data;
    try {
      const student = await resolveStudentRecord(pool, instituteId, parsedStudentId.data, true);
      if (!student) {
        res.status(404).json({ success: false, message: 'Student not found' });
        return;
      }
      const scope = getUserScope(req);
      if (!(await canAccessStudentRecord(pool, instituteId, scope, student))) {
        res.status(403).json({
          success: false,
          message: 'Permission denied: student is outside your assigned branch, course, or batch scope.',
        });
        return;
      }
      const outcomeRes = await pool.query<{
        result: {
          ok: boolean;
          status_code: number;
          message: string;
          data?: Record<string, unknown>;
        };
      }>(
        `SELECT public.fn_stu_update_enrollment(
           $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6::jsonb, $7::text, $8::text,
           $9::boolean, $10::uuid[], $11::boolean, $12::uuid[], $13::boolean, $14::uuid[]
         ) AS result`,
        [
          instituteId,
          student.id,
          student.course_id || null,
          student.branch_id || null,
          parsedEnrollId.data,
          subject_ids !== undefined ? JSON.stringify(subject_ids) : null,
          status ?? null,
          notes ?? null,
          scope.isBranchRestricted,
          scope.branchIds,
          scope.isCourseRestricted,
          scope.courseIds,
          scope.isBatchRestricted,
          scope.batchIds,
        ],
      );
      const outcome = outcomeRes.rows[0]!.result;
      if (!outcome.ok) {
        res.status(outcome.status_code).json({ success: false, message: outcome.message });
        return;
      }
      res.status(200).json({
        success: true,
        data: outcome.data,
        message: outcome.message,
      });
    } catch (error: unknown) {
      logger.error({ error, instituteId }, 'Could not update enrollment');
      res.status(500).json({ success: false, message: 'Unable to update enrollment' });
    }
  },

  transferBatch: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({
        success: false,
        message: 'A valid institution session is required',
      });
      return;
    }
    const parsedId = uuidSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      res.status(400).json({ success: false, message: 'Invalid student ID' });
      return;
    }
    const parsedBody = transferBatchSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({
        success: false,
        message: parsedBody.error.issues[0]?.message || 'Invalid transfer request',
      });
      return;
    }
    const { target_batch_id, enrollment_id, transfer_reason } = parsedBody.data;
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const student = await resolveStudentRecord(client, instituteId, parsedId.data, true);
      if (!student) {
        await client.query('ROLLBACK');
        res.status(404).json({ success: false, message: 'Student not found' });
        return;
      }
      const scope = getUserScope(req);
      if (!(await canAccessStudentRecord(client, instituteId, scope, student))) {
        await client.query('ROLLBACK');
        res.status(403).json({
          success: false,
          message: 'Permission denied: student is outside your assigned branch, course, or batch scope.',
        });
        return;
      }
      if (scope.isBatchRestricted && !scope.batchIds.includes(target_batch_id)) {
        await client.query('ROLLBACK');
        res.status(403).json({ success: false, message: 'Permission denied for target batch.' });
        return;
      }
      if ((student.status || 'active').toLowerCase() !== 'active') {
        await client.query('ROLLBACK');
        res.status(400).json({
          success: false,
          message: `Only Active students can be transferred between batches (current status: ${student.status}).`,
        });
        return;
      }

      const outcomeRes = await client.query<{
        result: { ok: boolean; status_code: number; message: string };
      }>(
        `SELECT public.fn_stu_transfer_batch(
           $1::uuid, $2::uuid, $3::text, $4::text, $5::text, $6::uuid, $7::text, $8::uuid,
           $9::uuid, $10::uuid, $11::text,
           $12::boolean, $13::uuid[], $14::boolean, $15::uuid[], $16::boolean, $17::uuid[]
         ) AS result`,
        [
          instituteId,
          student.id,
          student.name,
          student.email || null,
          student.phone || null,
          student.application_id || null,
          student.roll_number || null,
          student.batch_id || null,
          target_batch_id,
          enrollment_id || null,
          transfer_reason,
          scope.isBranchRestricted,
          scope.branchIds,
          scope.isCourseRestricted,
          scope.courseIds,
          scope.isBatchRestricted,
          scope.batchIds,
        ],
      );
      const outcome = outcomeRes.rows[0]!.result;
      if (!outcome.ok) {
        await client.query('ROLLBACK');
        res.status(outcome.status_code).json({ success: false, message: outcome.message });
        return;
      }

      await client.query('COMMIT');
      res.status(200).json({
        success: true,
        message: outcome.message,
      });
    } catch (error: unknown) {
      if (client) await client.query('ROLLBACK').catch(() => undefined);
      logger.error({ error, instituteId }, 'Could not transfer student batch');
      res.status(500).json({
        success: false,
        message: 'Unable to transfer student to target batch',
      });
    } finally {
      client?.release();
    }
  },

  recordStudentAttendance: async (req: Request, res: Response): Promise<void> => {
    const { instituteId, staffId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({
        success: false,
        message: 'A valid institution session is required',
      });
      return;
    }
    const attendanceAccess = getAttendanceAccess(req);
    if (!attendanceAccess.canManageStudentAttendance) {
      res.status(403).json({ success: false, message: 'Use the role-specific attendance register to mark student attendance.' });
      return;
    }
    const parsedId = uuidSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      res.status(400).json({ success: false, message: 'Invalid student ID' });
      return;
    }
    const parsedBody = attendanceEntrySchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({
        success: false,
        message: parsedBody.error.issues[0]?.message || 'Invalid attendance input',
      });
      return;
    }
    const { attendance_date, status, course_id, batch_id, remarks } = parsedBody.data;
    try {
      const instituteConfig = await getInstituteConfig(pool, instituteId);
      const allowPastDays = Number(instituteConfig.attendance_settings.allow_past_edit_days ?? 7);
      if (isPastAttendanceEditBlocked(attendance_date, allowPastDays)) {
        res.status(400).json({
          success: false,
          message: `Attendance can only be edited up to ${allowPastDays} days in the past (configured in System Settings).`,
        });
        return;
      }
      const student = await resolveStudentRecord(pool, instituteId, parsedId.data, true);
      if (!student) {
        res.status(404).json({ success: false, message: 'Student not found' });
        return;
      }
      const scope = getUserScope(req);
      const canAccess = await canAccessStudentRecord(pool, instituteId, scope, student);
      if (!canAccess) {
        res.status(403).json({ success: false, message: 'Permission denied for this student.' });
        return;
      }
      if ((student.status || 'active').toLowerCase() !== 'active') {
        res.status(400).json({
          success: false,
          message: `Attendance can only be marked for Active students (current status: ${student.status}).`,
        });
        return;
      }
      const targetCourse = course_id || student.course_id || null;
      const targetBatch = batch_id || student.batch_id || null;

      const outcomeRes = await pool.query<{
        result: { ok: boolean; status_code: number; message: string };
      }>(
        `SELECT public.fn_stu_record_attendance(
           $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::date, $6::text, $7::text, $8::uuid,
           $9::boolean, $10::boolean, $11::uuid[], $12::boolean, $13::uuid[]
         ) AS result`,
        [
          instituteId,
          student.id,
          targetCourse,
          targetBatch,
          attendance_date,
          status,
          remarks,
          staffId,
          attendanceAccess.isTeacher,
          scope.isBranchRestricted,
          scope.branchIds,
          scope.isBatchRestricted,
          scope.batchIds,
        ],
      );
      const outcome = outcomeRes.rows[0]!.result;
      if (!outcome.ok) {
        res.status(outcome.status_code).json({ success: false, message: outcome.message });
        return;
      }
      res.status(201).json({ success: true, message: outcome.message });
    } catch (error: unknown) {
      logger.error({ error, instituteId }, 'Could not record student attendance');
      res.status(500).json({ success: false, message: 'Unable to record attendance' });
    }
  },

  recordStudentExamResult: async (req: Request, res: Response): Promise<void> => {
    const { instituteId, staffId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({
        success: false,
        message: 'A valid institution session is required',
      });
      return;
    }
    const parsedId = uuidSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      res.status(400).json({ success: false, message: 'Invalid student ID' });
      return;
    }
    const parsedBody = singleExamResultSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({
        success: false,
        message: parsedBody.error.issues[0]?.message || 'Invalid exam result input',
      });
      return;
    }
    const { exam_name, subject_name, exam_date, max_marks, obtained_marks, result_status, remarks } = parsedBody.data;
    try {
      const student = await resolveStudentRecord(pool, instituteId, parsedId.data, true);
      if (!student) {
        res.status(404).json({ success: false, message: 'Student not found' });
        return;
      }
      const scope = getUserScope(req);
      const canAccess = await canAccessStudentRecord(pool, instituteId, scope, student);
      if (!canAccess) {
        res.status(403).json({ success: false, message: 'Permission denied for this student.' });
        return;
      }
      const matchingRes = await pool.query<{
        rows: Array<{
          id: string;
          branch_id: string | null;
          batch_branch_id: string | null;
          course_id: string | null;
          batch_id: string | null;
          subject_id: string | null;
          is_enrolled: boolean;
        }>;
      }>(
        `SELECT public.fn_stu_find_matching_scheduled_exams(
           $1::uuid, $2::text, $3::date, $4::uuid, $5::uuid, $6::uuid, $7::text
         ) AS rows`,
        [
          instituteId,
          exam_name,
          exam_date,
          student.id,
          student.course_id || null,
          student.batch_id || null,
          subject_name || '',
        ],
      );
      const matchingExams = matchingRes.rows[0]?.rows || [];
      if (matchingExams.length > 0) {
        const enrolledExam = matchingExams.find((row) => row.is_enrolled);
        if (!enrolledExam) {
          res.status(403).json({
            success: false,
            message: 'Student is not enrolled in this exam course and batch.',
          });
          return;
        }
        const examAccess = await assertExamScopeAccess(pool, instituteId, req, enrolledExam, {
          checkTeacherSubject: true,
          requireUnsharedBatch: true,
        });
        if (!examAccess.ok) {
          res.status(examAccess.status || 403).json({
            success: false,
            message: examAccess.message || 'Permission denied for this exam.',
          });
          return;
        }
      } else {
        const teacher = await getTeacherExamRestriction(pool, instituteId, req);
        if (teacher.isTeacher) {
          const batchOkRes = await pool.query<{ ok: boolean }>(
            `SELECT public.fn_stu_check_teacher_student_batch($1::uuid, $2::uuid, $3::uuid, $4::uuid[]) AS ok`,
            [instituteId, student.id, student.batch_id || null, teacher.batchIds],
          );
          if (!batchOkRes.rows[0]?.ok) {
            res.status(403).json({
              success: false,
              message: 'Permission denied: student is outside your allocated batches.',
            });
            return;
          }
          if (subject_name && subject_name.trim()) {
            const subRes = await pool.query<{ id: string | null }>(
              `SELECT public.fn_stu_find_teacher_subject($1::uuid, $2::text, $3::uuid[]) AS id`,
              [instituteId, subject_name, teacher.subjectIds],
            );
            if (!subRes.rows[0]?.id) {
              res.status(403).json({
                success: false,
                message: 'Permission denied: subject is outside your allocated subjects.',
              });
              return;
            }
          } else {
            res.status(403).json({
              success: false,
              message: 'Permission denied: subject is required and must be within your allocated subjects.',
            });
            return;
          }
        }
      }
      const isAbsent = result_status === 'absent' || obtained_marks === null || obtained_marks === undefined;
      const gradeRules = await getActiveGradeRules(instituteId);
      const computed = isAbsent
        ? { grade: 'AB', status: 'absent' as const }
        : computeGrade(Math.min(Number(obtained_marks), max_marks), max_marks, undefined, gradeRules);

      await pool.query(
        `SELECT public.fn_stu_insert_exam_result(
           $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::text, $6::text,
           $7::date, $8::numeric, $9::numeric, $10::text, $11::text, $12::text, $13::uuid
         )`,
        [
          instituteId,
          student.id,
          student.course_id || null,
          student.batch_id || null,
          exam_name,
          subject_name,
          exam_date,
          max_marks,
          isAbsent ? null : obtained_marks,
          computed.grade,
          result_status || computed.status,
          remarks,
          staffId,
        ],
      );
      res.status(201).json({ success: true, message: 'Exam result recorded.' });
    } catch (error: unknown) {
      logger.error({ error, instituteId }, 'Could not record student exam result');
      res.status(500).json({ success: false, message: 'Unable to record exam result' });
    }
  },

  listAttendance: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({
        success: false,
        message: 'A valid institution session is required',
      });
      return;
    }
    if (!getAttendanceAccess(req).isInstitutionAdmin) {
      res.status(403).json({ success: false, message: 'Use the role-specific attendance register to view student attendance.' });
      return;
    }
    const batchId =
      typeof req.query.batch_id === 'string' && uuidSchema.safeParse(req.query.batch_id).success
        ? req.query.batch_id
        : null;
    const courseId =
      typeof req.query.course_id === 'string' && uuidSchema.safeParse(req.query.course_id).success
        ? req.query.course_id
        : null;
    const branchId =
      typeof req.query.branch_id === 'string' && uuidSchema.safeParse(req.query.branch_id).success
        ? req.query.branch_id
        : null;
    const attendanceDate =
      typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
        ? req.query.date
        : new Date().toISOString().slice(0, 10);

    try {
      const scope = getUserScope(req);
      if (scope.isBranchRestricted && branchId && !scope.branchIds.includes(branchId)) {
        res.status(403).json({ success: false, message: 'Permission denied for selected branch.' });
        return;
      }

      const payloadRes = await pool.query<{ data: Record<string, unknown> }>(
        `SELECT public.fn_stu_list_attendance(
           $1::uuid, $2::date, $3::uuid, $4::uuid, $5::uuid,
           $6::boolean, $7::uuid[], $8::boolean, $9::uuid[]
         ) AS data`,
        [
          instituteId,
          attendanceDate,
          batchId,
          courseId,
          branchId,
          scope.isBranchRestricted,
          scope.branchIds,
          scope.isBatchRestricted,
          scope.batchIds,
        ],
      );

      res.status(200).json({
        success: true,
        data: payloadRes.rows[0]?.data,
      });
    } catch (error: unknown) {
      logger.error({ error, instituteId }, 'Could not list attendance');
      res.status(500).json({
        success: false,
        message: 'Unable to retrieve attendance roster',
      });
    }
  },

  markBulkAttendance: async (req: Request, res: Response): Promise<void> => {
    const { instituteId, staffId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({
        success: false,
        message: 'A valid institution session is required',
      });
      return;
    }
    if (!getAttendanceAccess(req).isInstitutionAdmin) {
      res.status(403).json({ success: false, message: 'Use the role-specific attendance register to mark student attendance.' });
      return;
    }
    const parsedBody = bulkAttendanceSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({
        success: false,
        message: parsedBody.error.issues[0]?.message || 'Invalid attendance payload',
      });
      return;
    }

    const { attendance_date, batch_id, course_id, entries } = parsedBody.data;
    let client: PoolClient | undefined;
    try {
      const instituteConfig = await getInstituteConfig(pool, instituteId);
      const allowPastDays = Number(instituteConfig.attendance_settings.allow_past_edit_days ?? 7);
      if (isPastAttendanceEditBlocked(attendance_date, allowPastDays)) {
        res.status(400).json({
          success: false,
          message: `Attendance can only be edited up to ${allowPastDays} days in the past (configured in System Settings).`,
        });
        return;
      }

      const scope = getUserScope(req);
      client = await pool.connect();
      await client.query('BEGIN');
      const outcomeRes = await client.query<{
        result: { ok: boolean; status_code: number; message?: string };
      }>(
        `SELECT public.fn_stu_mark_bulk_attendance(
           $1::uuid, $2::date, $3::uuid, $4::uuid, $5::jsonb, $6::uuid,
           $7::boolean, $8::uuid[], $9::boolean, $10::uuid[], $11::boolean, $12::uuid[]
         ) AS result`,
        [
          instituteId,
          attendance_date,
          batch_id || null,
          course_id || null,
          JSON.stringify(entries),
          staffId,
          scope.isBranchRestricted,
          scope.branchIds,
          scope.isCourseRestricted,
          scope.courseIds,
          scope.isBatchRestricted,
          scope.batchIds,
        ],
      );
      const outcome = outcomeRes.rows[0]!.result;
      if (!outcome.ok) {
        await client.query('ROLLBACK');
        res.status(outcome.status_code).json({
          success: false,
          message: outcome.message || 'Permission denied for attendance.',
        });
        return;
      }
      await client.query('COMMIT');
      res.status(200).json({
        success: true,
        message: `Attendance saved for ${entries.length} students.`,
      });
    } catch (error: unknown) {
      if (client) await client.query('ROLLBACK').catch(() => undefined);
      logger.error({ error, instituteId }, 'Could not save bulk attendance');
      res.status(500).json({ success: false, message: 'Unable to save attendance' });
    } finally {
      client?.release();
    }
  },

  createExamDraft: async (req: Request, res: Response): Promise<void> => {
    const { instituteId, staffId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({
        success: false,
        message: 'A valid institution session is required',
      });
      return;
    }
    const parsedBody = examDraftSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({
        success: false,
        message: parsedBody.error.issues[0]?.message || 'Invalid exam details',
      });
      return;
    }

    try {
      await ensureDefaultExamFormats(instituteId);
      const { title, course_id, branch_ids: requestedBranchIds, exam_type_id, exam_format_id, settings } =
        parsedBody.data;
      const scope = getUserScope(req);
      if (isUserScopeRestricted(req)) {
        if (scope.isCourseRestricted && !scope.courseIds.includes(course_id)) {
          res.status(403).json({ success: false, message: 'Permission denied for this course.' });
          return;
        }
        const shared = await hasOutOfScopeBatchesForCourse(pool, instituteId, course_id, scope);
        if (shared) {
          res.status(403).json({
            success: false,
            message: 'Permission denied: cannot create a course-wide exam draft shared outside your scope.',
          });
          return;
        }
      }
      const resolvedBranches = resolveExamBranchIds(req, requestedBranchIds);
      if (resolvedBranches.error) {
        res.status(403).json({ success: false, message: resolvedBranches.error });
        return;
      }
      const branch_ids = resolvedBranches.branchIds;

      const outcomeRes = await pool.query<{
        result: { ok: boolean; status_code: number; message?: string; data?: Record<string, unknown> };
      }>(
        `SELECT public.fn_stu_exam_create_draft(
           $1::uuid, $2::uuid, $3::text, $4::uuid, $5::uuid[], $6::uuid, $7::uuid, $8::jsonb
         ) AS result`,
        [
          instituteId,
          staffId || null,
          title,
          course_id,
          branch_ids,
          exam_type_id,
          exam_format_id,
          JSON.stringify(settings),
        ],
      );
      const outcome = outcomeRes.rows[0]!.result;
      if (!outcome.ok) {
        res.status(outcome.status_code).json({ success: false, message: outcome.message });
        return;
      }
      res.status(201).json({
        success: true,
        data: outcome.data,
        message: 'Exam created. Schedule its subjects when you are ready.',
      });
    } catch (error: unknown) {
      logger.error({ error, instituteId }, 'Could not create exam draft');
      res.status(500).json({ success: false, message: 'Unable to create exam' });
    }
  },

  getExamDraft: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({
        success: false,
        message: 'A valid institution session is required',
      });
      return;
    }
    const parsedDraftId = uuidSchema.safeParse(req.params.draftId);
    if (!parsedDraftId.success) {
      res.status(400).json({ success: false, message: 'Invalid exam ID' });
      return;
    }
    try {
      const scope = getUserScope(req);
      const outcomeRes = await pool.query<{
        result: { ok: boolean; status_code: number; message?: string; data?: Record<string, unknown> };
      }>(
        `SELECT public.fn_stu_exam_get_draft(
           $1::uuid, $2::uuid, $3::boolean, $4::uuid[], $5::boolean, $6::uuid[], $7::boolean
         ) AS result`,
        [
          instituteId,
          parsedDraftId.data,
          scope.isCourseRestricted,
          scope.courseIds,
          scope.isBatchRestricted,
          scope.batchIds,
          scope.isBranchRestricted,
        ],
      );
      const outcome = outcomeRes.rows[0]!.result;
      if (!outcome.ok) {
        res.status(outcome.status_code).json({ success: false, message: outcome.message });
        return;
      }
      res.json({ success: true, data: outcome.data });
    } catch (error: unknown) {
      logger.error({ error, instituteId, draftId: parsedDraftId.data }, 'Could not load exam draft');
      res.status(500).json({ success: false, message: 'Unable to load exam' });
    }
  },

  updateExamDraft: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({
        success: false,
        message: 'A valid institution session is required',
      });
      return;
    }
    const parsedDraftId = uuidSchema.safeParse(req.params.draftId);
    const parsedBody = examDraftSchema.safeParse(req.body);
    if (!parsedDraftId.success) {
      res.status(400).json({ success: false, message: 'Invalid exam ID' });
      return;
    }
    if (!parsedBody.success) {
      res.status(400).json({
        success: false,
        message: parsedBody.error.issues[0]?.message || 'Invalid exam details',
      });
      return;
    }

    try {
      await ensureDefaultExamFormats(instituteId);
      const { title, course_id, branch_ids: requestedBranchIds, exam_type_id, exam_format_id, settings } =
        parsedBody.data;
      const scope = getUserScope(req);
      if (isUserScopeRestricted(req)) {
        if (scope.isCourseRestricted && !scope.courseIds.includes(course_id)) {
          res.status(403).json({ success: false, message: 'Permission denied for this course.' });
          return;
        }
        const shared = await hasOutOfScopeBatchesForCourse(pool, instituteId, course_id, scope);
        if (shared) {
          res.status(403).json({
            success: false,
            message: 'Permission denied: cannot create a course-wide exam draft shared outside your scope.',
          });
          return;
        }
      }
      const resolvedBranches = resolveExamBranchIds(req, requestedBranchIds);
      if (resolvedBranches.error) {
        res.status(403).json({ success: false, message: resolvedBranches.error });
        return;
      }
      const branch_ids = resolvedBranches.branchIds;

      const outcomeRes = await pool.query<{
        result: { ok: boolean; status_code: number; message?: string; data?: Record<string, unknown> };
      }>(
        `SELECT public.fn_stu_exam_update_draft(
           $1::uuid, $2::uuid, $3::text, $4::uuid, $5::uuid[], $6::uuid, $7::uuid, $8::jsonb
         ) AS result`,
        [
          instituteId,
          parsedDraftId.data,
          title,
          course_id,
          branch_ids,
          exam_type_id,
          exam_format_id,
          JSON.stringify(settings),
        ],
      );
      const outcome = outcomeRes.rows[0]!.result;
      if (!outcome.ok) {
        res.status(outcome.status_code).json({ success: false, message: outcome.message });
        return;
      }
      res.json({
        success: true,
        data: outcome.data,
        message: 'Exam updated.',
      });
    } catch (error: unknown) {
      logger.error({ error, instituteId, draftId: parsedDraftId.data }, 'Could not update exam draft');
      res.status(500).json({ success: false, message: 'Unable to update exam' });
    }
  },

  updateExamDetails: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({
        success: false,
        message: 'A valid institution session is required',
      });
      return;
    }

    const parsedExamId = uuidSchema.safeParse(req.params.examId);
    const parsedBody = examDraftSchema.safeParse(req.body);
    if (!parsedExamId.success) {
      res.status(400).json({ success: false, message: 'Invalid exam ID' });
      return;
    }
    if (!parsedBody.success) {
      res.status(400).json({
        success: false,
        message: parsedBody.error.issues[0]?.message || 'Invalid exam details',
      });
      return;
    }

    try {
      await ensureDefaultExamFormats(instituteId);
    } catch (error: unknown) {
      logger.error(
        { error, instituteId, examId: parsedExamId.data },
        'Could not prepare scheduled exam details update',
      );
      res.status(500).json({ success: false, message: 'Unable to update exam' });
      return;
    }

    const {
      title,
      course_id,
      branch_ids: requestedBranchIds,
      exam_type_id,
      exam_format_id,
      settings,
    } = parsedBody.data;
    const resolvedBranches = resolveExamBranchIds(req, requestedBranchIds);
    if (resolvedBranches.error) {
      res.status(403).json({ success: false, message: resolvedBranches.error });
      return;
    }
    const branchIds = resolvedBranches.branchIds;
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const currRes = await client.query<{
        exam: {
          title: string;
          course_id: string | null;
          branch_id: string | null;
          branch_ids: string[];
          batch_id: string | null;
          exam_type_id: string | null;
          grading_system: string;
        } | null;
      }>(`SELECT public.fn_stu_exam_get_for_details_update($1::uuid, $2::uuid) AS exam`, [
        instituteId,
        parsedExamId.data,
      ]);
      const currentExam = currRes.rows[0]?.exam;
      if (!currentExam) {
        await client.query('ROLLBACK');
        res.status(404).json({ success: false, message: 'Exam not found' });
        return;
      }
      const currentAccess = await assertExamScopeAccess(
        client,
        instituteId,
        req,
        { id: parsedExamId.data, course_id: currentExam.course_id, batch_id: currentExam.batch_id },
        { requireUnsharedBatch: true },
      );
      if (!currentAccess.ok) {
        await client.query('ROLLBACK');
        res.status(currentAccess.status || 403).json({
          success: false,
          message: currentAccess.message || 'Permission denied.',
        });
        return;
      }
      if (course_id && course_id !== currentExam.course_id) {
        const targetAccess = await assertExamScopeAccess(
          client,
          instituteId,
          req,
          { course_id, batch_id: currentExam.batch_id },
          { requireUnsharedBatch: true },
        );
        if (!targetAccess.ok) {
          await client.query('ROLLBACK');
          res.status(targetAccess.status || 403).json({
            success: false,
            message: targetAccess.message || 'Permission denied.',
          });
          return;
        }
      }

      const outcomeRes = await client.query<{
        result: {
          ok: boolean;
          status_code: number;
          message?: string;
          data?: Record<string, unknown>;
        };
      }>(
        `SELECT public.fn_stu_exam_apply_details_update(
           $1::uuid, $2::uuid, $3::jsonb, $4::text, $5::uuid, $6::uuid[], $7::uuid, $8::uuid, $9::jsonb
         ) AS result`,
        [
          instituteId,
          parsedExamId.data,
          JSON.stringify(currentExam),
          title,
          course_id,
          branchIds,
          exam_type_id,
          exam_format_id,
          JSON.stringify(settings),
        ],
      );
      const outcome = outcomeRes.rows[0]!.result;
      if (!outcome.ok) {
        await client.query('ROLLBACK');
        res.status(outcome.status_code).json({ success: false, message: outcome.message });
        return;
      }

      await client.query('COMMIT');
      res.json({
        success: true,
        data: outcome.data,
        message: outcome.message,
      });
    } catch (error: unknown) {
      if (client) await client.query('ROLLBACK').catch(() => undefined);
      logger.error(
        { error, instituteId, examId: parsedExamId.data },
        'Could not update scheduled exam details',
      );
      res.status(500).json({ success: false, message: 'Unable to update exam' });
    } finally {
      client?.release();
    }
  },

  deleteExamDraft: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({
        success: false,
        message: 'A valid institution session is required',
      });
      return;
    }
    const parsedDraftId = uuidSchema.safeParse(req.params.draftId);
    if (!parsedDraftId.success) {
      res.status(400).json({ success: false, message: 'Invalid exam ID' });
      return;
    }
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const draftRes = await client.query<{
        draft: {
          id: string;
          title: string;
          course_id: string;
          exam_type_id: string;
          academic_year: string;
        } | null;
      }>(`SELECT public.fn_stu_exam_get_draft_for_delete($1::uuid, $2::uuid) AS draft`, [
        instituteId,
        parsedDraftId.data,
      ]);
      const draft = draftRes.rows[0]?.draft;
      if (!draft) {
        await client.query('ROLLBACK');
        res.status(404).json({ success: false, message: 'Exam draft not found' });
        return;
      }
      const scope = getUserScope(req);
      if (isUserScopeRestricted(req)) {
        if (
          (scope.isCourseRestricted && !scope.courseIds.includes(draft.course_id)) ||
          (await hasOutOfScopeBatchesForCourse(client, instituteId, draft.course_id, scope))
        ) {
          await client.query('ROLLBACK');
          res.status(403).json({
            success: false,
            message: 'Permission denied: cannot delete a course-wide exam draft shared outside your scope.',
          });
          return;
        }
      }
      await client.query(`SELECT public.fn_stu_exam_delete_draft($1::uuid, $2::uuid)`, [
        instituteId,
        parsedDraftId.data,
      ]);
      await deleteExamConfigurationsForExam(client, {
        institute_id: instituteId,
        exam_title: draft.title,
        academic_year: draft.academic_year,
        course_id: draft.course_id,
        exam_type_id: draft.exam_type_id,
      });
      await client.query('COMMIT');
      res.json({
        success: true,
        data: { id: parsedDraftId.data },
        message: 'Exam draft deleted.',
      });
    } catch (error: unknown) {
      if (client) await client.query('ROLLBACK').catch(() => undefined);
      logger.error({ error, instituteId, draftId: parsedDraftId.data }, 'Could not delete exam draft');
      res.status(500).json({ success: false, message: 'Unable to delete exam' });
    } finally {
      client?.release();
    }
  },

  studentExaminationSchedules: async (req: Request, res: Response): Promise<void> => {
    const identity = getStudentPortalIdentity(req);
    if (!identity) {
      res.status(403).json({ success: false, message: 'A student session is required' });
      return;
    }
    try {
      const result = await pool.query<{ rows: Array<Record<string, unknown>> }>(
        `SELECT public.fn_stu_exam_student_schedules($1::uuid, $2::uuid, $3::uuid) AS rows`,
        [identity.instituteId, identity.applicantId, identity.applicationId],
      );
      res.status(200).json({ success: true, data: result.rows[0]?.rows || [] });
    } catch (error: unknown) {
      logger.error(
        { error, applicantId: identity.applicantId },
        'Could not load student examination schedules',
      );
      res.status(500).json({ success: false, message: 'Unable to load examination schedules' });
    }
  },

  studentAdmitCards: async (req: Request, res: Response): Promise<void> => {
    const identity = getStudentPortalIdentity(req);
    if (!identity) {
      res.status(403).json({ success: false, message: 'A student session is required' });
      return;
    }
    try {
      const examResult = await pool.query<{
        rows: Array<
          ExamIdentity & {
            exam_id: string;
            student_id: string;
            exam_date: string | null;
            start_time: string | null;
            end_time: string | null;
            course_name: string | null;
            batch_name: string | null;
            exam_category_name: string | null;
          }
        >;
      }>(`SELECT public.fn_stu_exam_student_admit_card_candidates($1::uuid, $2::uuid, $3::uuid) AS rows`, [
        identity.instituteId,
        identity.applicantId,
        identity.applicationId,
      ]);
      const candidates = examResult.rows[0]?.rows || [];
      const groups = new Map<string, (typeof candidates)[number]>();
      for (const exam of candidates) {
        const key = getExamGroupKey(exam);
        if (!groups.has(key)) groups.set(key, exam);
      }

      const groupKeys = [...groups.keys()];
      if (groupKeys.length === 0) {
        res.status(200).json({ success: true, data: [] });
        return;
      }

      const availabilityResult = await pool.query<{
        rows: Array<{ exam_group_key: string; allow_redownload: boolean }>;
      }>(`SELECT public.fn_stu_exam_admit_card_availability($1::uuid, $2::text[]) AS rows`, [
        identity.instituteId,
        groupKeys,
      ]);
      const availableSettings = new Map(
        (availabilityResult.rows[0]?.rows || []).map((settings) => [settings.exam_group_key, settings]),
      );
      const availableGroups = groupKeys.filter((key) => availableSettings.has(key));

      for (const key of availableGroups) {
        const exam = groups.get(key);
        if (!exam) throw new Error('Unable to find an eligible exam group.');
        const token = randomBytes(32).toString('base64url');
        await pool.query(
          `SELECT public.fn_stu_exam_ensure_admit_card_qr_token($1::uuid, $2::uuid, $3::text, $4::uuid, $5::text, $6::text)`,
          [
            identity.instituteId,
            exam.exam_id,
            key,
            exam.student_id,
            token,
            `/exam-admit-card/${token}`,
          ],
        );
      }

      let tokenRows: Array<{
        exam_group_key: string;
        token: string;
        downloaded_at: Date | string | null;
      }> = [];
      if (availableGroups.length > 0) {
        const firstGroupKey = availableGroups[0];
        const firstGroup = firstGroupKey ? groups.get(firstGroupKey) : undefined;
        if (!firstGroup) throw new Error('Unable to find an eligible exam group.');
        const tokenResult = await pool.query<{ rows: typeof tokenRows }>(
          `SELECT public.fn_stu_exam_get_admit_card_qr_tokens($1::uuid, $2::uuid, $3::text[]) AS rows`,
          [identity.instituteId, firstGroup.student_id, availableGroups],
        );
        tokenRows = tokenResult.rows[0]?.rows || [];
      }

      const tokens = new Map(tokenRows.map((row) => [row.exam_group_key, row]));
      const cards = [];
      for (const key of availableGroups) {
        const exam = groups.get(key);
        const settings = availableSettings.get(key);
        const token = tokens.get(key);
        if (!exam || !settings || !token) {
          throw new Error('Unable to prepare the available admit card.');
        }
        if (!settings.allow_redownload && token.downloaded_at) continue;
        cards.push({
          exam_id: exam.exam_id,
          exam_group_key: key,
          token: token.token,
          title: exam.title,
          exam_date: exam.exam_date,
          start_time: exam.start_time,
          end_time: exam.end_time,
          course_name: exam.course_name,
          batch_name: exam.batch_name,
          exam_category_name: exam.exam_category_name,
          academic_year: exam.academic_year,
        });
      }
      res.status(200).json({ success: true, data: cards });
    } catch (error: unknown) {
      logger.error(
        { error, applicantId: identity.applicantId },
        'Could not load student admit cards',
      );
      res.status(500).json({ success: false, message: 'Unable to load admit cards' });
    }
  },

  studentPublishedResults: async (req: Request, res: Response): Promise<void> => {
    const identity = getStudentPortalIdentity(req);
    if (!identity) {
      res.status(403).json({ success: false, message: 'A student session is required' });
      return;
    }
    try {
      const result = await pool.query<{ rows: Array<Record<string, unknown>> }>(
        `SELECT public.fn_stu_exam_student_published_results($1::uuid, $2::uuid, $3::uuid) AS rows`,
        [identity.instituteId, identity.applicantId, identity.applicationId],
      );
      res.status(200).json({ success: true, data: result.rows[0]?.rows || [] });
    } catch (error: unknown) {
      logger.error(
        { error, applicantId: identity.applicantId },
        'Could not load student published exam results',
      );
      res.status(500).json({ success: false, message: 'Unable to load published marks and results' });
    }
  },

  listExams: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({
        success: false,
        message: 'A valid institution session is required',
      });
      return;
    }
    try {
      const scope = getUserScope(req);
      const branchId =
        typeof req.query.branch_id === 'string' && uuidSchema.safeParse(req.query.branch_id).success
          ? req.query.branch_id
          : null;
      const teacher = await getTeacherExamRestriction(pool, instituteId, req);

      const listRes = await pool.query<{
        data: {
          scheduled: Array<
            {
              id: string;
              title: string;
              course_id: string | null;
              branch_id: string | null;
              branch_ids: string[] | null;
              batch_id: string | null;
              exam_type_id: string | null;
              academic_year: string | null;
            } & Record<string, unknown>
          >;
          drafts: Array<Record<string, unknown>>;
        };
      }>(
        `SELECT public.fn_stu_exam_list_exams_data(
           $1::uuid, $2::uuid, $3::boolean, $4::uuid[], $5::boolean, $6::uuid[],
           $7::boolean, $8::uuid[], $9::boolean, $10::uuid[], $11::uuid[], $12::uuid[]
         ) AS data`,
        [
          instituteId,
          branchId,
          scope.isBranchRestricted,
          scope.branchIds,
          scope.isCourseRestricted,
          scope.courseIds,
          scope.isBatchRestricted,
          scope.batchIds,
          teacher.isTeacher,
          teacher.batchIds,
          teacher.subjectIds,
          teacher.courseIds,
        ],
      );

      const scheduled = listRes.rows[0]?.data?.scheduled || [];
      const drafts = listRes.rows[0]?.data?.drafts || [];

      const groups = new Map<
        string,
        {
          identity: ExamIdentity;
          examIds: string[];
          key: string;
        }
      >();
      scheduled.forEach((row) => {
        if (!row.course_id || !row.exam_type_id) return;
        const identity: ExamIdentity = {
          title: row.title,
          course_id: row.course_id,
          branch_id: row.branch_id,
          branch_ids: row.branch_ids || [],
          batch_id: row.batch_id,
          exam_type_id: row.exam_type_id,
          academic_year: row.academic_year || '',
        };
        const groupIdentity = [
          identity.title,
          identity.course_id,
          identity.batch_id || '',
          identity.exam_type_id,
          identity.academic_year,
        ];
        const groupKey = JSON.stringify(
          identity.branch_ids?.length
            ? [...groupIdentity, [...identity.branch_ids].sort()]
            : groupIdentity,
        );
        const group = groups.get(groupKey) || {
          identity,
          examIds: [],
          key: getExamGroupKey(identity),
        };
        group.examIds.push(row.id);
        groups.set(groupKey, group);
      });

      const groupEntries = [...groups.entries()];
      let workflowByGroup: Record<string, Record<string, unknown>> = {};
      if (groupEntries.length > 0) {
        const flagsRes = await pool.query<{ flags: Record<string, Record<string, unknown>> }>(
          `SELECT public.fn_stu_exam_group_workflow_flags($1::uuid, $2::text[], $3::jsonb) AS flags`,
          [
            instituteId,
            groupEntries.map(([, group]) => group.key),
            JSON.stringify(
              groupEntries.map(([groupKey, group]) => ({
                groupKey,
                allocationKey: group.key,
                examIds: group.examIds,
                courseId: group.identity.course_id,
                batchId: group.identity.batch_id || null,
                branchIds: group.identity.branch_ids?.length
                  ? group.identity.branch_ids
                  : group.identity.branch_id
                    ? [group.identity.branch_id]
                    : [],
              })),
            ),
          ],
        );
        workflowByGroup = flagsRes.rows[0]?.flags || {};
      }

      const scheduledRows = scheduled.map((row) => {
        const groupIdentity = [
          row.title,
          row.course_id || '',
          row.batch_id || '',
          row.exam_type_id || '',
          row.academic_year || '',
        ];
        const groupKey = JSON.stringify(
          row.branch_ids?.length ? [...groupIdentity, [...row.branch_ids].sort()] : groupIdentity,
        );
        return { ...row, ...(workflowByGroup[groupKey] || {}) };
      });
      res.status(200).json({ success: true, data: [...drafts, ...scheduledRows] });
    } catch (error: unknown) {
      logger.error({ error, instituteId }, 'Could not list exams');
      res.status(500).json({ success: false, message: 'Unable to retrieve exams' });
    }
  },

  createExam: async (req: Request, res: Response): Promise<void> => {
    const { instituteId, staffId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({
        success: false,
        message: 'A valid institution session is required',
      });
      return;
    }
    const parsedBody = createExamSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({
        success: false,
        message: parsedBody.error.issues[0]?.message || 'Invalid exam payload',
      });
      return;
    }
    const {
      title,
      branch_id,
      exam_type_id,
      course_id,
      batch_id,
      subject_id,
      subject_name,
      exam_date,
      start_time,
      end_time,
      duration_minutes,
      room,
      invigilator,
      max_marks,
      passing_marks,
    } = parsedBody.data;
    if (passing_marks > max_marks) {
      res.status(400).json({
        success: false,
        message: 'Passing marks cannot exceed max marks',
      });
      return;
    }
    if (end_time && !matchesExamDuration(start_time, end_time, duration_minutes)) {
      res.status(400).json({
        success: false,
        message: 'End time must match the exam duration',
      });
      return;
    }
    const resolvedEndTime = end_time || getEndTimeFromDuration(start_time, duration_minutes);
    try {
      const scope = getUserScope(req);
      let resolvedBranchId = branch_id || null;
      if (batch_id) {
        const bRes = await pool.query<{ branch_id: string | null }>(
          `SELECT public.fn_stu_exam_get_batch_branch($1::uuid, $2::uuid) AS branch_id`,
          [instituteId, batch_id],
        );
        if (bRes.rows[0]?.branch_id && !resolvedBranchId) {
          resolvedBranchId = bRes.rows[0].branch_id;
        }
      }
      if (scope.isBranchRestricted) {
        if (scope.branchIds.length === 0) {
          res.status(403).json({ success: false, message: 'Permission denied: no branch assigned.' });
          return;
        }
        if (resolvedBranchId && !scope.branchIds.includes(resolvedBranchId)) {
          res.status(403).json({
            success: false,
            message: 'Permission denied: cannot create exam for another branch.',
          });
          return;
        }
        if (!resolvedBranchId) {
          resolvedBranchId = scope.branchIds[0] || null;
        }
      }
      const createAccess = await assertExamScopeAccess(
        pool,
        instituteId,
        req,
        {
          branch_id: resolvedBranchId,
          course_id: course_id || null,
          batch_id: batch_id || null,
          subject_id: subject_id || null,
        },
        { checkTeacherSubject: true, requireUnsharedBatch: true },
      );
      if (!createAccess.ok) {
        res.status(createAccess.status || 403).json({
          success: false,
          message: createAccess.message || 'Permission denied for this exam.',
        });
        return;
      }
      if (scope.isBatchRestricted && batch_id && !scope.batchIds.includes(batch_id)) {
        res.status(403).json({
          success: false,
          message: 'Permission denied: cannot create exam for another batch.',
        });
        return;
      }

      const outcomeRes = await pool.query<{
        result: { ok: boolean; status_code: number; message?: string; data?: Record<string, unknown> };
      }>(
        `SELECT public.fn_stu_exam_create(
           $1::uuid, $2::uuid, $3::text, $4::uuid, $5::uuid, $6::uuid, $7::uuid, $8::text,
           $9::date, $10::time, $11::time, $12::int, $13::text, $14::text,
           $15::numeric, $16::numeric, $17::uuid
         ) AS result`,
        [
          instituteId,
          resolvedBranchId,
          title,
          exam_type_id,
          course_id || null,
          batch_id || null,
          subject_id || null,
          subject_name || null,
          exam_date,
          start_time,
          resolvedEndTime,
          duration_minutes,
          room,
          invigilator,
          max_marks,
          passing_marks,
          staffId,
        ],
      );
      const outcome = outcomeRes.rows[0]!.result;
      if (!outcome.ok) {
        res.status(outcome.status_code).json({ success: false, message: outcome.message });
        return;
      }
      res.status(201).json({
        success: true,
        data: outcome.data,
        message: 'Exam created successfully.',
      });
    } catch (error: unknown) {
      logger.error({ error, instituteId }, 'Could not create exam');
      res.status(500).json({ success: false, message: 'Unable to create exam' });
    }
  },

  updateExamStatus: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({
        success: false,
        message: 'A valid institution session is required',
      });
      return;
    }

    const parsedExamId = uuidSchema.safeParse(req.params.examId);
    if (!parsedExamId.success) {
      res.status(400).json({ success: false, message: 'Invalid exam ID' });
      return;
    }

    const parsedBody = scheduleExamStatusSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({
        success: false,
        message: parsedBody.error.issues[0]?.message || 'Invalid exam status',
      });
      return;
    }

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const outcomeRes = await client.query<{
        result: { ok: boolean; status_code: number; message?: string; updated_count?: number };
      }>(`SELECT public.fn_stu_exam_update_status($1::uuid, $2::uuid) AS result`, [
        instituteId,
        parsedExamId.data,
      ]);
      const outcome = outcomeRes.rows[0]!.result;
      if (!outcome.ok) {
        await client.query('ROLLBACK');
        res.status(outcome.status_code).json({ success: false, message: outcome.message });
        return;
      }
      await client.query('COMMIT');
      res.status(200).json({
        success: true,
        data: { status: parsedBody.data.status, updated_count: outcome.updated_count },
        message: 'Exam status changed to scheduled.',
      });
    } catch (error: unknown) {
      if (client) {
        await client.query('ROLLBACK').catch((rollbackError: unknown) => {
          logger.error(
            { rollbackError, instituteId, examId: parsedExamId.data },
            'Could not roll back exam status update',
          );
        });
      }
      logger.error({ error, instituteId, examId: parsedExamId.data }, 'Could not update exam status');
      res.status(500).json({ success: false, message: 'Unable to update exam status' });
    } finally {
      client?.release();
    }
  },

  createExamSchedules: async (req: Request, res: Response): Promise<void> => {
    const { instituteId, staffId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({
        success: false,
        message: 'A valid institution session is required',
      });
      return;
    }

    const parsedBody = createExamSchedulesSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({
        success: false,
        message: parsedBody.error.issues[0]?.message || 'Invalid subject exam schedule',
      });
      return;
    }
    const {
      title,
      exam_type_id,
      draft_id,
      course_id,
      branch_ids: requestedBranchIds = [],
      batch_id,
      schedules,
      max_marks,
      passing_marks,
    } = parsedBody.data;
    if (passing_marks > max_marks) {
      res.status(400).json({
        success: false,
        message: 'Passing marks cannot exceed max marks',
      });
      return;
    }

    const dates = schedules.map((schedule) => schedule.exam_date);
    if (new Set(dates).size !== dates.length) {
      res.status(409).json({
        success: false,
        message: 'Each subject must be scheduled on a different day.',
      });
      return;
    }

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');

      const prepRes = await client.query<{
        result: {
          ok: boolean;
          status_code?: number;
          message?: string;
          draft?: {
            exam_format_id: string | null;
            branch_ids: string[];
            calculate_percentage: boolean;
            enable_student_ranking: boolean;
            grading_system: string;
            allow_supplementary_exam: boolean;
            result_publishing: boolean;
          } | null;
        };
      }>(`SELECT public.fn_stu_exam_prepare_schedules($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid) AS result`, [
        instituteId,
        course_id,
        batch_id || null,
        exam_type_id,
        draft_id || null,
      ]);
      const prep = prepRes.rows[0]!.result;
      if (!prep.ok) {
        await client.query('ROLLBACK');
        res.status(prep.status_code || 400).json({ success: false, message: prep.message });
        return;
      }

      const scheduleAccess = await assertExamScopeAccess(
        client,
        instituteId,
        req,
        { course_id, batch_id: batch_id || null },
        { requireUnsharedBatch: true },
      );
      if (!scheduleAccess.ok) {
        await client.query('ROLLBACK');
        res.status(scheduleAccess.status || 403).json({
          success: false,
          message: scheduleAccess.message || 'Permission denied for this exam schedule.',
        });
        return;
      }
      const teacher = await getTeacherExamRestriction(client, instituteId, req);
      if (teacher.isTeacher) {
        const unauthorizedSubject = schedules.some((s) => !teacher.subjectIds.includes(s.subject_id));
        if (unauthorizedSubject) {
          await client.query('ROLLBACK');
          res.status(403).json({
            success: false,
            message: 'Permission denied: cannot schedule exams for subjects outside your allocations.',
          });
          return;
        }
      }

      let branchIds = prep.draft?.branch_ids || requestedBranchIds;
      const examFormatId = prep.draft?.exam_format_id || null;
      const examSettings = prep.draft
        ? {
            calculate_percentage: prep.draft.calculate_percentage,
            enable_student_ranking: prep.draft.enable_student_ranking,
            grading_system: prep.draft.grading_system,
            allow_supplementary_exam: prep.draft.allow_supplementary_exam,
            result_publishing: prep.draft.result_publishing,
          }
        : {
            calculate_percentage: true,
            enable_student_ranking: true,
            grading_system: 'Standard Grading',
            allow_supplementary_exam: true,
            result_publishing: true,
          };

      const resolvedBranches = resolveExamBranchIds(req, branchIds);
      if (resolvedBranches.error) {
        await client.query('ROLLBACK');
        res.status(403).json({ success: false, message: resolvedBranches.error });
        return;
      }
      branchIds = resolvedBranches.branchIds;

      const subjectIds = schedules.map((schedule) => schedule.subject_id);
      const insertRes = await client.query<{
        result: { ok: boolean; status_code: number; message?: string; data?: Array<Record<string, unknown>> };
      }>(
        `SELECT public.fn_stu_exam_insert_schedules(
           $1::uuid, $2::text, $3::uuid, $4::uuid, $5::uuid, $6::uuid,
           $7::uuid[], $8::date[], $9::uuid[], $10::jsonb, $11::numeric, $12::numeric,
           $13::jsonb, $14::uuid, $15::uuid
         ) AS result`,
        [
          instituteId,
          title,
          exam_type_id,
          examFormatId,
          course_id,
          batch_id || null,
          branchIds,
          dates,
          subjectIds,
          JSON.stringify(schedules),
          max_marks,
          passing_marks,
          JSON.stringify(examSettings),
          draft_id || null,
          staffId,
        ],
      );
      const outcome = insertRes.rows[0]!.result;
      if (!outcome.ok) {
        await client.query('ROLLBACK');
        res.status(outcome.status_code).json({ success: false, message: outcome.message });
        return;
      }

      await client.query('COMMIT');
      res.status(201).json({
        success: true,
        data: outcome.data,
        message: 'Subject exams scheduled successfully.',
      });
    } catch (error: unknown) {
      if (client) {
        await client.query('ROLLBACK').catch((rollbackError: unknown) => {
          logger.error(
            { rollbackError, instituteId, courseId: course_id },
            'Could not roll back subject exam schedules',
          );
        });
      }
      logger.error({ error, instituteId, courseId: course_id }, 'Could not schedule subject exams');
      res.status(500).json({ success: false, message: 'Unable to schedule exams' });
    } finally {
      client?.release();
    }
  },

  updateExam: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({
        success: false,
        message: 'A valid institution session is required',
      });
      return;
    }
    const parsedExamId = uuidSchema.safeParse(req.params.examId);
    if (!parsedExamId.success) {
      res.status(400).json({ success: false, message: 'Invalid exam ID' });
      return;
    }
    const parsedBody = createExamSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({
        success: false,
        message: parsedBody.error.issues[0]?.message || 'Invalid exam payload',
      });
      return;
    }
    const {
      title,
      exam_type_id,
      course_id,
      batch_id,
      subject_id,
      subject_name,
      exam_date,
      start_time,
      end_time,
      duration_minutes,
      room,
      invigilator,
      max_marks,
      passing_marks,
    } = parsedBody.data;
    if (passing_marks > max_marks) {
      res.status(400).json({
        success: false,
        message: 'Passing marks cannot exceed max marks',
      });
      return;
    }
    if (end_time && !matchesExamDuration(start_time, end_time, duration_minutes)) {
      res.status(400).json({
        success: false,
        message: 'End time must match the exam duration',
      });
      return;
    }
    const resolvedEndTime = end_time || getEndTimeFromDuration(start_time, duration_minutes);

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const examRes = await client.query<{
        exam: {
          id: string;
          exam_type_id: string | null;
          course_id: string | null;
          batch_id: string | null;
          subject_id: string | null;
          subject_name: string | null;
          max_marks: number;
          passing_marks: number;
          result_count: number;
        } | null;
      }>(`SELECT public.fn_stu_exam_get_for_update($1::uuid, $2::uuid) AS exam`, [
        instituteId,
        parsedExamId.data,
      ]);
      const currentExam = examRes.rows[0]?.exam;
      if (!currentExam) {
        await client.query('ROLLBACK');
        res.status(404).json({ success: false, message: 'Exam not found' });
        return;
      }

      const currentExamAccess = await assertExamScopeAccess(
        client,
        instituteId,
        req,
        {
          id: parsedExamId.data,
          course_id: currentExam.course_id,
          batch_id: currentExam.batch_id,
          subject_id: currentExam.subject_id,
        },
        { checkTeacherSubject: true, requireUnsharedBatch: true },
      );
      if (!currentExamAccess.ok) {
        await client.query('ROLLBACK');
        res.status(currentExamAccess.status || 403).json({
          success: false,
          message: currentExamAccess.message || 'Permission denied for this exam.',
        });
        return;
      }
      const targetExamAccess = await assertExamScopeAccess(
        client,
        instituteId,
        req,
        {
          course_id: course_id || null,
          batch_id: batch_id || null,
          subject_id: subject_id || null,
        },
        { checkTeacherSubject: true, requireUnsharedBatch: true },
      );
      if (!targetExamAccess.ok) {
        await client.query('ROLLBACK');
        res.status(targetExamAccess.status || 403).json({
          success: false,
          message: targetExamAccess.message || 'Permission denied for the target course or batch.',
        });
        return;
      }

      const hasResults = Number(currentExam.result_count || 0) > 0;
      const hasChangedSubject =
        String(currentExam.subject_id || '') !== String(subject_id || '') ||
        (!currentExam.subject_id &&
          !subject_id &&
          String(currentExam.subject_name || '') !== String(subject_name || ''));
      const hasChangedGradingConfiguration =
        String(currentExam.exam_type_id || '') !== exam_type_id ||
        String(currentExam.course_id || '') !== String(course_id || '') ||
        String(currentExam.batch_id || '') !== String(batch_id || '') ||
        hasChangedSubject ||
        Number(currentExam.max_marks) !== max_marks ||
        Number(currentExam.passing_marks) !== passing_marks;
      if (hasResults && hasChangedGradingConfiguration) {
        await client.query('ROLLBACK');
        res.status(409).json({
          success: false,
          message:
            'Category, course, subject, and marks settings cannot be changed after student marks are recorded. The exam title and date can still be updated.',
        });
        return;
      }

      const applyRes = await client.query<{
        result: { ok: boolean; status_code: number; message?: string; data?: Record<string, unknown> };
      }>(
        `SELECT public.fn_stu_exam_apply_update(
           $1::uuid, $2::uuid, $3::text, $4::uuid, $5::uuid, $6::uuid, $7::uuid, $8::text,
           $9::date, $10::time, $11::time, $12::int, $13::text, $14::text,
           $15::numeric, $16::numeric, $17::boolean
         ) AS result`,
        [
          instituteId,
          parsedExamId.data,
          title,
          exam_type_id,
          course_id || null,
          batch_id || null,
          subject_id || null,
          subject_name || null,
          exam_date,
          start_time,
          resolvedEndTime,
          duration_minutes,
          room,
          invigilator,
          max_marks,
          passing_marks,
          hasResults,
        ],
      );
      const outcome = applyRes.rows[0]!.result;
      if (!outcome.ok) {
        await client.query('ROLLBACK');
        res.status(outcome.status_code).json({ success: false, message: outcome.message });
        return;
      }
      await client.query('COMMIT');
      res.json({
        success: true,
        data: outcome.data,
        message: 'Exam updated successfully.',
      });
    } catch (error: unknown) {
      if (client) await client.query('ROLLBACK').catch(() => undefined);
      logger.error({ error, instituteId, examId: parsedExamId.data }, 'Could not update exam');
      res.status(500).json({ success: false, message: 'Unable to update exam' });
    } finally {
      client?.release();
    }
  },

  deleteExam: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({
        success: false,
        message: 'A valid institution session is required',
      });
      return;
    }
    const parsedExamId = uuidSchema.safeParse(req.params.examId);
    if (!parsedExamId.success) {
      res.status(400).json({ success: false, message: 'Invalid exam ID' });
      return;
    }

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const examRes = await client.query<{
        exam: {
          id: string;
          title: string;
          course_id: string | null;
          batch_id: string | null;
          exam_type_id: string | null;
          academic_year: string | null;
        } | null;
      }>(`SELECT public.fn_stu_exam_get_for_delete($1::uuid, $2::uuid) AS exam`, [
        instituteId,
        parsedExamId.data,
      ]);
      const exam = examRes.rows[0]?.exam;
      if (!exam) {
        await client.query('ROLLBACK');
        res.status(404).json({ success: false, message: 'Exam not found' });
        return;
      }
      const deleteAccess = await assertExamScopeAccess(
        client,
        instituteId,
        req,
        {
          id: parsedExamId.data,
          course_id: exam.course_id,
          batch_id: exam.batch_id,
        },
        { checkTeacherSubject: true, requireUnsharedBatch: true },
      );
      if (!deleteAccess.ok) {
        await client.query('ROLLBACK');
        res.status(deleteAccess.status || 403).json({
          success: false,
          message: deleteAccess.message || 'Permission denied for this exam.',
        });
        return;
      }

      const execRes = await client.query<{
        deleted_results: number;
        has_remaining_group_exams: boolean;
      }>(
        `SELECT * FROM public.fn_stu_exam_execute_delete(
           $1::uuid, $2::uuid, $3::text, $4::uuid, $5::uuid, $6::uuid
         )`,
        [
          instituteId,
          parsedExamId.data,
          exam.title,
          exam.course_id,
          exam.batch_id,
          exam.exam_type_id,
        ],
      );
      const execRow = execRes.rows[0]!;
      if (
        !execRow.has_remaining_group_exams &&
        exam.course_id &&
        exam.exam_type_id &&
        exam.academic_year
      ) {
        await deleteExamConfigurationsForExam(client, {
          institute_id: instituteId,
          exam_title: exam.title,
          academic_year: exam.academic_year,
          course_id: exam.course_id,
          batch_id: exam.batch_id,
          exam_type_id: exam.exam_type_id,
        });
      }
      await client.query('COMMIT');
      res.json({
        success: true,
        data: {
          id: parsedExamId.data,
          deleted_results: execRow.deleted_results || 0,
        },
        message: 'Exam and its student results were deleted.',
      });
    } catch (error: unknown) {
      if (client) await client.query('ROLLBACK').catch(() => undefined);
      logger.error({ error, instituteId, examId: parsedExamId.data }, 'Could not delete exam');
      res.status(500).json({ success: false, message: 'Unable to delete exam' });
    } finally {
      client?.release();
    }
  },

  getOrCreateStudentExamAdmitCardQr: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({
        success: false,
        message: 'A valid institution session is required',
      });
      return;
    }

    const parsedExamId = uuidSchema.safeParse(req.params.examId);
    const parsedStudentId = uuidSchema.safeParse(req.params.studentId);
    if (!parsedExamId.success || !parsedStudentId.success) {
      res.status(400).json({
        success: false,
        message: 'Invalid exam or student ID',
      });
      return;
    }

    try {
      const examRes = await pool.query<{ identity: ExamIdentity | null }>(
        `SELECT public.fn_stu_exam_get_identity($1::uuid, $2::uuid) AS identity`,
        [instituteId, parsedExamId.data],
      );
      const identity = examRes.rows[0]?.identity;
      if (!identity) {
        res.status(404).json({ success: false, message: 'Scheduled exam not found' });
        return;
      }
      const qrExamAccess = await assertExamScopeAccess(pool, instituteId, req, {
        id: parsedExamId.data,
        course_id: identity.course_id,
        batch_id: identity.batch_id,
      });
      if (!qrExamAccess.ok) {
        res.status(qrExamAccess.status || 403).json({
          success: false,
          message: qrExamAccess.message || 'Permission denied for this exam.',
        });
        return;
      }
      const qrStudent = await resolveStudentRecord(pool, instituteId, parsedStudentId.data, true);
      if (!qrStudent) {
        res.status(404).json({ success: false, message: 'Student not found' });
        return;
      }
      if (!(await canAccessStudentRecord(pool, instituteId, getUserScope(req), qrStudent))) {
        res.status(403).json({ success: false, message: 'Permission denied for this student.' });
        return;
      }

      const examGroupKey = getExamGroupKey(identity);
      const token = randomBytes(32).toString('base64url');
      const qrPayload = `/exam-admit-card/${token}`;
      const outcomeRes = await pool.query<{
        result: { ok: boolean; status_code: number; message?: string; data?: Record<string, unknown> };
      }>(
        `SELECT public.fn_stu_exam_get_or_create_admit_qr(
           $1::uuid, $2::uuid, $3::uuid, $4::text, $5::text, $6::text, $7::jsonb
         ) AS result`,
        [
          instituteId,
          parsedExamId.data,
          parsedStudentId.data,
          examGroupKey,
          token,
          qrPayload,
          JSON.stringify(identity),
        ],
      );
      const outcome = outcomeRes.rows[0]!.result;
      if (!outcome.ok) {
        res.status(outcome.status_code).json({ success: false, message: outcome.message });
        return;
      }
      if (!outcome.data) {
        throw new Error('Unable to persist the admit-card QR token.');
      }
      res.status(200).json({ success: true, data: outcome.data });
    } catch (error: unknown) {
      logger.error(
        {
          error,
          instituteId,
          examId: parsedExamId.data,
          studentId: parsedStudentId.data,
        },
        'Could not load student admit-card QR token',
      );
      res.status(500).json({
        success: false,
        message: 'Unable to load the student admit-card QR code',
      });
    }
  },

  verifyPublicExamAdmitCard: async (req: Request, res: Response): Promise<void> => {
    const clientIp = req.ip || req.socket?.remoteAddress || 'unknown';
    if (!checkAdmitCardVerifyRateLimit(clientIp)) {
      res.status(429).json({
        success: false,
        message: 'Too many admit card verification attempts. Please wait a minute and try again.',
      });
      return;
    }

    const tokenParam = req.params.token;
    const token = typeof tokenParam === 'string' ? tokenParam : '';
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
      res.status(404).json({ success: false, message: 'Admit card not found or no longer available.' });
      return;
    }
    const parsedBody = examAdmitCardRollNumberSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({
        success: false,
        message: parsedBody.error.issues[0]?.message || 'Enter your roll number.',
      });
      return;
    }

    try {
      const verificationResult = await pool.query<{ verified: boolean }>(
        `SELECT public.fn_stu_exam_verify_admit_roll_number($1::text, $2::text) AS verified`,
        [token, parsedBody.data.roll_number],
      );
      if (!verificationResult.rows[0]?.verified) {
        res.status(403).json({
          success: false,
          message: 'The roll number does not match this admit card.',
        });
        return;
      }

      await studentService.getExamAdmitCardByQrToken(req, res);
    } catch (error: unknown) {
      logger.error({ error }, 'Could not verify roll number for admit card');
      res.status(500).json({
        success: false,
        message: 'Unable to verify your roll number. Please try again later.',
      });
    }
  },

  getExamAdmitCardByQrToken: async (req: Request, res: Response): Promise<void> => {
    const tokenParam = req.params.token;
    const token = typeof tokenParam === 'string' ? tokenParam : '';
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
      res.status(404).json({ success: false, message: 'Admit card not found or no longer available.' });
      return;
    }

    try {
      const cardRes = await pool.query<{ card: Record<string, unknown> | null }>(
        `SELECT public.fn_stu_exam_get_admit_card_by_qr($1::text) AS card`,
        [token],
      );
      const card = cardRes.rows[0]?.card;
      if (!card) {
        res.status(404).json({ success: false, message: 'Admit card not found or no longer available.' });
        return;
      }

      res.status(200).json({
        success: true,
        data: card,
      });
    } catch (error: unknown) {
      logger.error({ error }, 'Could not load admit card from QR token');
      res.status(500).json({
        success: false,
        message: 'Unable to verify this admit card. Please try again later.',
      });
    }
  },

  recordPublicExamAdmitCardDownload: async (req: Request, res: Response): Promise<void> => {
    const tokenParam = req.params.token;
    const token = typeof tokenParam === 'string' ? tokenParam : '';
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
      res.status(404).json({ success: false, message: 'Admit card not found or no longer available.' });
      return;
    }
    const parsedBody = examAdmitCardRollNumberSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({
        success: false,
        message: parsedBody.error.issues[0]?.message || 'Enter your roll number.',
      });
      return;
    }

    try {
      const result = await pool.query<{ allowed: boolean }>(
        `SELECT public.fn_stu_exam_record_admit_card_download($1::text, $2::text) AS allowed`,
        [token, parsedBody.data.roll_number],
      );
      if (!result.rows[0]?.allowed) {
        res.status(403).json({
          success: false,
          message: 'The roll number does not match this admit card, or it is no longer available.',
        });
        return;
      }

      res.status(200).json({ success: true, message: 'Admit card download allowed.' });
    } catch (error: unknown) {
      logger.error({ error }, 'Could not authorize admit card download');
      res.status(500).json({
        success: false,
        message: 'Unable to authorize admit card download.',
      });
    }
  },

  listExamAttendance: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({
        success: false,
        message: 'A valid institution session is required',
      });
      return;
    }

    const parsedExamId = uuidSchema.safeParse(req.params.examId);
    if (!parsedExamId.success) {
      res.status(400).json({ success: false, message: 'Invalid exam ID' });
      return;
    }

    try {
      const outcomeRes = await pool.query<{
        result: { ok: boolean; status_code: number; message?: string; data?: Array<Record<string, unknown>> };
      }>(`SELECT public.fn_stu_exam_list_attendance($1::uuid, $2::uuid) AS result`, [
        instituteId,
        parsedExamId.data,
      ]);
      const outcome = outcomeRes.rows[0]!.result;
      if (!outcome.ok) {
        res.status(outcome.status_code).json({ success: false, message: outcome.message });
        return;
      }
      res.status(200).json({ success: true, data: outcome.data });
    } catch (error: unknown) {
      logger.error(
        { error, instituteId, examId: parsedExamId.data },
        'Could not list exam attendance',
      );
      res.status(500).json({ success: false, message: 'Unable to load exam attendance' });
    }
  },

  markExamAttendanceFromQr: async (req: Request, res: Response): Promise<void> => {
    const { instituteId, staffId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({
        success: false,
        message: 'A valid institution session is required',
      });
      return;
    }

    const parsedExamId = uuidSchema.safeParse(req.params.examId);
    const parsedBody = examAttendanceScanSchema.safeParse(req.body);
    if (!parsedExamId.success) {
      res.status(400).json({ success: false, message: 'Invalid exam ID' });
      return;
    }
    if (!parsedBody.success) {
      res.status(400).json({
        success: false,
        message: parsedBody.error.issues[0]?.message || 'Invalid admit-card QR code',
      });
      return;
    }

    try {
      const examRes = await pool.query<{ identity: ExamIdentity | null }>(
        `SELECT public.fn_stu_exam_get_identity($1::uuid, $2::uuid) AS identity`,
        [instituteId, parsedExamId.data],
      );
      const exam = examRes.rows[0]?.identity;
      if (!exam) {
        res.status(404).json({ success: false, message: 'Scheduled exam not found' });
        return;
      }

      const groupKey = getExamGroupKey(exam);
      const outcomeRes = await pool.query<{
        result: { ok: boolean; status_code: number; message?: string; data?: Record<string, unknown> };
      }>(
        `SELECT public.fn_stu_exam_mark_attendance_qr(
           $1::uuid, $2::uuid, $3::text, $4::uuid, $5::text, $6::jsonb
         ) AS result`,
        [
          instituteId,
          parsedExamId.data,
          parsedBody.data.token,
          staffId,
          groupKey,
          JSON.stringify(exam),
        ],
      );
      const outcome = outcomeRes.rows[0]!.result;
      if (!outcome.ok) {
        res.status(outcome.status_code).json({ success: false, message: outcome.message });
        return;
      }
      if (!outcome.data) {
        throw new Error('Unable to persist exam attendance.');
      }

      res.status(200).json({
        success: true,
        data: outcome.data,
      });
    } catch (error: unknown) {
      logger.error(
        { error, instituteId, examId: parsedExamId.data },
        'Could not mark exam attendance from QR code',
      );
      res.status(500).json({ success: false, message: 'Unable to mark exam attendance' });
    }
  },

  markExamStudentAttendanceManually: async (req: Request, res: Response): Promise<void> => {
    const { instituteId, staffId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({
        success: false,
        message: 'A valid institution session is required',
      });
      return;
    }

    const parsedExamId = uuidSchema.safeParse(req.params.examId);
    const parsedStudentId = uuidSchema.safeParse(req.params.studentId);
    const parsedBody = examAttendanceManualSchema.safeParse(req.body);
    if (!parsedExamId.success || !parsedStudentId.success) {
      res.status(400).json({ success: false, message: 'Invalid exam or student ID' });
      return;
    }
    if (!parsedBody.success) {
      res.status(400).json({ success: false, message: 'Select present or absent attendance.' });
      return;
    }

    try {
      const outcomeRes = await pool.query<{
        result: { ok: boolean; status_code: number; message?: string; data?: Record<string, unknown> };
      }>(
        `SELECT public.fn_stu_exam_mark_attendance_manual(
           $1::uuid, $2::uuid, $3::uuid, $4::text, $5::uuid
         ) AS result`,
        [instituteId, parsedExamId.data, parsedStudentId.data, parsedBody.data.status, staffId],
      );
      const outcome = outcomeRes.rows[0]!.result;
      if (!outcome.ok) {
        res.status(outcome.status_code).json({ success: false, message: outcome.message });
        return;
      }
      if (!outcome.data) {
        throw new Error('Unable to persist exam attendance.');
      }

      res.status(200).json({ success: true, data: outcome.data });
    } catch (error: unknown) {
      logger.error(
        {
          error,
          instituteId,
          examId: parsedExamId.data,
          studentId: parsedStudentId.data,
        },
        'Could not manually mark exam student attendance',
      );
      res.status(500).json({ success: false, message: 'Unable to update exam attendance' });
    }
  },

  listExamEnrollments: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({
        success: false,
        message: 'A valid institution session is required',
      });
      return;
    }

    const parsedExamId = uuidSchema.safeParse(req.params.examId);
    if (!parsedExamId.success) {
      res.status(400).json({ success: false, message: 'Invalid exam ID' });
      return;
    }

    try {
      const preRes = await pool.query<{ fields: { course_id: string | null; batch_id: string | null } | null }>(
        `SELECT public.fn_stu_get_exam_scope_fields($1::uuid, $2::uuid) AS fields`,
        [instituteId, parsedExamId.data],
      );
      const preExam = preRes.rows[0]?.fields;
      if (!preExam) {
        res.status(404).json({ success: false, message: 'Exam not found' });
        return;
      }
      const listEnrollAccess = await assertExamScopeAccess(pool, instituteId, req, {
        id: parsedExamId.data,
        course_id: preExam.course_id,
        batch_id: preExam.batch_id,
      });
      if (!listEnrollAccess.ok) {
        res.status(listEnrollAccess.status || 403).json({
          success: false,
          message: listEnrollAccess.message || 'Permission denied for this exam.',
        });
        return;
      }

      const enrollScope = getUserScope(req);
      const outcomeRes = await pool.query<{
        result: {
          ok: boolean;
          status_code: number;
          message?: string;
          exam?: Record<string, unknown>;
          students?: Array<{ is_eligible: boolean; is_enrolled: boolean } & Record<string, unknown>>;
          enrollment_managed?: boolean;
        };
      }>(
        `SELECT public.fn_stu_exam_list_enrollments(
           $1::uuid, $2::uuid, $3::boolean, $4::uuid[], $5::boolean, $6::uuid[], $7::boolean, $8::uuid[]
         ) AS result`,
        [
          instituteId,
          parsedExamId.data,
          enrollScope.isBranchRestricted,
          enrollScope.branchIds,
          enrollScope.isCourseRestricted,
          enrollScope.courseIds,
          enrollScope.isBatchRestricted,
          enrollScope.batchIds,
        ],
      );
      const outcome = outcomeRes.rows[0]!.result;
      if (!outcome.ok) {
        res.status(outcome.status_code).json({ success: false, message: outcome.message });
        return;
      }
      const students = outcome.students || [];
      res.status(200).json({
        success: true,
        data: {
          exam: outcome.exam,
          students,
          eligible_count: students.filter((student) => student.is_eligible).length,
          enrolled_count: students.filter((student) => student.is_enrolled).length,
          enrollment_managed: Boolean(outcome.enrollment_managed),
        },
      });
    } catch (error: unknown) {
      logger.error(
        { error, instituteId, examId: parsedExamId.data },
        'Could not list exam enrollments',
      );
      res.status(500).json({ success: false, message: 'Unable to load exam enrollments' });
    }
  },

  enrollStudentsInExam: async (req: Request, res: Response): Promise<void> => {
    const { instituteId, staffId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({
        success: false,
        message: 'A valid institution session is required',
      });
      return;
    }

    const parsedExamId = uuidSchema.safeParse(req.params.examId);
    const parsedBody = examEnrollmentSchema.safeParse(req.body);
    if (!parsedExamId.success) {
      res.status(400).json({ success: false, message: 'Invalid exam ID' });
      return;
    }
    if (!parsedBody.success) {
      res.status(400).json({
        success: false,
        message: parsedBody.error.issues[0]?.message || 'Invalid student selection',
      });
      return;
    }

    const studentIds = [...new Set(parsedBody.data.student_ids)];
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const lockRes = await client.query<{
        result: {
          ok: boolean;
          status_code?: number;
          message?: string;
          exam?: {
            title: string;
            course_id: string | null;
            batch_id: string | null;
            exam_type_id: string | null;
            branch_id: string | null;
            branch_ids: string[];
          };
          exam_ids?: string[];
        };
      }>(`SELECT public.fn_stu_exam_lock_and_get_group_for_enroll($1::uuid, $2::uuid) AS result`, [
        instituteId,
        parsedExamId.data,
      ]);
      const lockData = lockRes.rows[0]!.result;
      if (!lockData.ok || !lockData.exam) {
        await client.query('ROLLBACK');
        res.status(lockData.status_code || 404).json({
          success: false,
          message: lockData.message || 'Exam not found',
        });
        return;
      }
      const exam = lockData.exam;
      const deleteAccess = await assertExamScopeAccess(
        client,
        instituteId,
        req,
        {
          id: parsedExamId.data,
          course_id: exam.course_id,
          batch_id: exam.batch_id,
        },
        { checkTeacherSubject: true, requireUnsharedBatch: true },
      );
      if (!deleteAccess.ok) {
        await client.query('ROLLBACK');
        res.status(deleteAccess.status || 403).json({
          success: false,
          message: deleteAccess.message || 'Permission denied for this exam.',
        });
        return;
      }
      if (!exam.course_id) {
        await client.query('ROLLBACK');
        res.status(400).json({
          success: false,
          message: 'This exam is not linked to a course and cannot enroll students.',
        });
        return;
      }

      const branchIds = exam.branch_ids?.length
        ? exam.branch_ids
        : exam.branch_id
          ? [exam.branch_id]
          : null;
      const enrollRes = await client.query<{
        result: { ok: boolean; status_code: number; message?: string; enrolled_count?: number };
      }>(
        `SELECT public.fn_stu_exam_enroll_students(
           $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid[], $6::uuid[], $7::uuid[], $8::uuid
         ) AS result`,
        [
          instituteId,
          parsedExamId.data,
          exam.course_id,
          exam.batch_id,
          branchIds,
          lockData.exam_ids || [],
          studentIds,
          staffId,
        ],
      );
      const outcome = enrollRes.rows[0]!.result;
      if (!outcome.ok) {
        await client.query('ROLLBACK');
        res.status(outcome.status_code).json({ success: false, message: outcome.message });
        return;
      }

      await client.query('COMMIT');
      const enrolledCount = outcome.enrolled_count || 0;
      res.status(200).json({
        success: true,
        data: { enrolled_count: enrolledCount },
        message: `Enrolled ${enrolledCount} student${enrolledCount === 1 ? '' : 's'} in the exam.`,
      });
    } catch (error: unknown) {
      if (client) await client.query('ROLLBACK').catch(() => undefined);
      logger.error(
        { error, instituteId, examId: parsedExamId.data },
        'Could not enroll students in exam',
      );
      res.status(500).json({ success: false, message: 'Unable to enroll students' });
    } finally {
      client?.release();
    }
  },

  updateStudentExamEnrollment: async (req: Request, res: Response): Promise<void> => {
    const { instituteId, staffId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({ success: false, message: 'A valid institution session is required' });
      return;
    }

    const parsedExamId = uuidSchema.safeParse(req.params.examId);
    const parsedStudentId = uuidSchema.safeParse(req.params.studentId);
    const parsedBody = examEnrollmentStatusSchema.safeParse(req.body);
    if (!parsedExamId.success || !parsedStudentId.success || !parsedBody.success) {
      res.status(400).json({
        success: false,
        message: 'Invalid exam enrollment request',
      });
      return;
    }

    try {
      const examRes = await pool.query<{
        exam: {
          title: string;
          course_id: string | null;
          branch_id: string | null;
          branch_ids: string[];
          batch_id: string | null;
          exam_type_id: string | null;
        } | null;
      }>(`SELECT public.fn_stu_exam_get_for_details_update($1::uuid, $2::uuid) AS exam`, [
        instituteId,
        parsedExamId.data,
      ]);
      const exam = examRes.rows[0]?.exam;
      if (!exam) {
        res.status(404).json({ success: false, message: 'Exam not found' });
        return;
      }
      const listEnrollAccess = await assertExamScopeAccess(
        pool,
        instituteId,
        req,
        { id: parsedExamId.data, course_id: exam.course_id, batch_id: exam.batch_id },
        { requireUnsharedBatch: true },
      );
      if (!listEnrollAccess.ok) {
        res.status(listEnrollAccess.status || 403).json({
          success: false,
          message: listEnrollAccess.message || 'Permission denied for this exam.',
        });
        return;
      }
      const targetStudent = await resolveStudentRecord(pool, instituteId, parsedStudentId.data, true);
      if (!targetStudent) {
        res.status(404).json({ success: false, message: 'Student not found' });
        return;
      }
      if (!(await canAccessStudentRecord(pool, instituteId, getUserScope(req), targetStudent))) {
        res.status(403).json({ success: false, message: 'Permission denied for this student.' });
        return;
      }

      const outcomeRes = await pool.query<{
        result: { ok: boolean; status_code: number; message?: string };
      }>(
        `SELECT public.fn_stu_exam_update_student_enrollment(
           $1::uuid, $2::uuid, $3::uuid, $4::text, $5::text, $6::uuid,
           $7::text, $8::uuid, $9::uuid, $10::uuid, $11::uuid, $12::uuid[]
         ) AS result`,
        [
          instituteId,
          parsedExamId.data,
          parsedStudentId.data,
          parsedBody.data.status,
          parsedBody.data.reason || null,
          staffId,
          exam.title,
          exam.course_id,
          exam.batch_id,
          exam.exam_type_id,
          exam.branch_id,
          exam.branch_ids || [],
        ],
      );
      const outcome = outcomeRes.rows[0]!.result;
      if (!outcome.ok) {
        res.status(outcome.status_code).json({ success: false, message: outcome.message });
        return;
      }

      res.status(200).json({
        success: true,
        data: { status: parsedBody.data.status },
        message:
          parsedBody.data.status === 'rejected'
            ? 'Student is not allowed to take this exam.'
            : 'Student enrollment restored.',
      });
    } catch (error: unknown) {
      logger.error({ error, instituteId, examId: parsedExamId.data }, 'Could not update exam enrollment');
      res.status(500).json({ success: false, message: 'Unable to update exam enrollment' });
    }
  },

  getStudentRankings: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({ success: false, message: 'A valid institution session is required' });
      return;
    }

    try {
      const scope = getUserScope(req);
      const teacher = await getTeacherExamRestriction(pool, instituteId, req);
      const rankingsRes = await pool.query<{ rows: Array<Record<string, unknown>> }>(
        `SELECT public.fn_stu_exam_get_student_rankings(
           $1::uuid, $2::boolean, $3::uuid[], $4::boolean, $5::uuid[],
           $6::boolean, $7::uuid[], $8::boolean, $9::uuid[]
         ) AS rows`,
        [
          instituteId,
          scope.isBranchRestricted,
          scope.branchIds,
          scope.isCourseRestricted,
          scope.courseIds,
          scope.isBatchRestricted,
          scope.batchIds,
          teacher.isTeacher,
          teacher.batchIds,
        ],
      );
      res.status(200).json({ success: true, data: rankingsRes.rows[0]?.rows || [] });
    } catch (error: unknown) {
      logger.error({ error, instituteId }, 'Could not load generated student rankings');
      res.status(500).json({ success: false, message: 'Unable to load generated student rankings' });
    }
  },

  getExamResultVerification: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({ success: false, message: 'A valid institution session is required' });
      return;
    }
    const parsedExamId = uuidSchema.safeParse(req.params.examId);
    if (!parsedExamId.success) {
      res.status(400).json({ success: false, message: 'Invalid exam ID' });
      return;
    }

    try {
      const review = await loadExamResultReview(pool, parsedExamId.data, instituteId);
      if (!review) {
        res.status(404).json({ success: false, message: 'Exam not found' });
        return;
      }
      if (!review.exam.course_id) {
        res.status(400).json({
          success: false,
          message: 'This exam must be linked to a course before results can be verified.',
        });
        return;
      }
      const verifyAccess = await assertExamScopeAccess(pool, instituteId, req, {
        id: parsedExamId.data,
        course_id: review.exam.course_id,
        batch_id: review.exam.batch_id,
      });
      if (!verifyAccess.ok) {
        res.status(verifyAccess.status || 403).json({
          success: false,
          message: verifyAccess.message || 'Permission denied for this exam.',
        });
        return;
      }

      const verifyScope = getUserScope(req);
      const calcRes = review.anchor_exam_id
        ? await pool.query<{
            rows: Array<{
              student_id: string;
              calculated_at: string | null;
              ranking_generated_at: string | null;
              published_at: string | null;
            } & Record<string, unknown>>;
          }>(
            `SELECT public.fn_stu_exam_get_verification_calculated(
               $1::uuid, $2::uuid, $3::uuid[],
               $4::boolean, $5::uuid[], $6::boolean, $7::uuid[], $8::boolean, $9::uuid[]
             ) AS rows`,
            [
              instituteId,
              review.anchor_exam_id,
              review.student_ids,
              verifyScope.isBranchRestricted,
              verifyScope.branchIds,
              verifyScope.isCourseRestricted,
              verifyScope.courseIds,
              verifyScope.isBatchRestricted,
              verifyScope.batchIds,
            ],
          )
        : { rows: [{ rows: [] }] };
      const calculatedRows = calcRes.rows[0]?.rows || [];
      const calculatedAt = calculatedRows[0]?.calculated_at || null;
      const subjectMarksByStudent = await loadExamGroupSubjectMarks(
        pool,
        instituteId,
        review.exam_ids,
        calculatedRows.map((row) => row.student_id),
      );

      res.status(200).json({
        success: true,
        data: {
          exam: review.exam,
          subjects: review.subjects,
          student_count: review.student_ids.length,
          is_complete:
            review.subjects.length > 0 &&
            review.student_ids.length > 0 &&
            review.subjects.every((subject) => subject.pending_count === 0),
          calculated_at: calculatedAt,
          ranking_generated_at: calculatedRows[0]?.ranking_generated_at || null,
          is_published: Boolean(calculatedRows[0]?.published_at),
          published_at: calculatedRows[0]?.published_at || null,
          calculated_results: calculatedRows.map((row) => ({
            ...row,
            subject_results: subjectMarksByStudent.get(row.student_id) || [],
          })),
        },
      });
    } catch (error: unknown) {
      logger.error(
        { error, instituteId, examId: parsedExamId.data },
        'Could not load exam result verification',
      );
      res.status(500).json({ success: false, message: 'Unable to load result verification' });
    }
  },

  saveExamSubjectVerification: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({ success: false, message: 'A valid institution session is required' });
      return;
    }
    const parsedExamId = uuidSchema.safeParse(req.params.examId);
    const parsedBody = saveExamSubjectVerificationSchema.safeParse(req.body);
    if (!parsedExamId.success || !parsedBody.success) {
      res.status(400).json({
        success: false,
        message: parsedBody.success ? 'Invalid exam ID' : 'Invalid subject verification update',
      });
      return;
    }

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      let review = await loadExamResultReview(client, parsedExamId.data, instituteId);
      if (!review) {
        await client.query('ROLLBACK');
        res.status(404).json({ success: false, message: 'Exam not found' });
        return;
      }

      await client.query(`SELECT public.fn_stu_exam_lock_group($1::uuid, $2::uuid[])`, [
        instituteId,
        review.exam_ids,
      ]);
      review = await loadExamResultReview(client, parsedExamId.data, instituteId);
      if (!review) {
        await client.query('ROLLBACK');
        res.status(404).json({ success: false, message: 'Exam not found' });
        return;
      }

      const subject = review.subjects.find((item) => item.id === parsedBody.data.subject_exam_id);
      if (!subject) {
        await client.query('ROLLBACK');
        res.status(404).json({ success: false, message: 'Subject exam not found' });
        return;
      }
      const subjectVerifyAccess = await assertExamScopeAccess(
        client,
        instituteId,
        req,
        { id: subject.id, course_id: review.exam.course_id, batch_id: review.exam.batch_id },
        { checkTeacherSubject: true, requireUnsharedBatch: true },
      );
      if (!subjectVerifyAccess.ok) {
        await client.query('ROLLBACK');
        res.status(subjectVerifyAccess.status || 403).json({
          success: false,
          message: subjectVerifyAccess.message || 'Permission denied for this subject exam.',
        });
        return;
      }
      if (parsedBody.data.verified && subject.pending_count > 0) {
        await client.query('ROLLBACK');
        res.status(409).json({
          success: false,
          message: 'Complete marks and attendance for this subject before verifying it.',
        });
        return;
      }

      const saveRes = await client.query<{
        result: { ok: boolean; status_code: number; message?: string };
      }>(
        `SELECT public.fn_stu_exam_save_subject_verification(
           $1::uuid, $2::uuid, $3::uuid[], $4::uuid, $5::boolean, $6::boolean
         ) AS result`,
        [
          instituteId,
          review.anchor_exam_id,
          review.exam_ids,
          subject.id,
          parsedBody.data.verified,
          subject.result_verified !== parsedBody.data.verified,
        ],
      );
      const outcome = saveRes.rows[0]!.result;
      if (!outcome.ok) {
        await client.query('ROLLBACK');
        res.status(outcome.status_code).json({ success: false, message: outcome.message });
        return;
      }
      await client.query('COMMIT');
      res.status(200).json({
        success: true,
        message: parsedBody.data.verified ? 'Subject verification saved.' : 'Subject unverified.',
      });
    } catch (error: unknown) {
      if (client) await client.query('ROLLBACK').catch(() => undefined);
      logger.error(
        { error, instituteId, examId: parsedExamId.data },
        'Could not save subject verification',
      );
      res.status(500).json({ success: false, message: 'Unable to save subject verification' });
    } finally {
      client?.release();
    }
  },

  calculateExamGroupResults: async (req: Request, res: Response): Promise<void> => {
    const { instituteId, staffId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({ success: false, message: 'A valid institution session is required' });
      return;
    }
    const parsedExamId = uuidSchema.safeParse(req.params.examId);
    const parsedBody = calculateExamResultsSchema.safeParse(req.body);
    if (!parsedExamId.success || !parsedBody.success) {
      res.status(400).json({
        success: false,
        message: parsedBody.success ? 'Invalid exam ID' : 'Verify every subject before calculating results.',
      });
      return;
    }

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      let review = await loadExamResultReview(client, parsedExamId.data, instituteId);
      if (!review) {
        await client.query('ROLLBACK');
        res.status(404).json({ success: false, message: 'Exam not found' });
        return;
      }
      if (!review.exam.course_id) {
        await client.query('ROLLBACK');
        res.status(400).json({
          success: false,
          message: 'This exam must be linked to a course before results can be calculated.',
        });
        return;
      }
      const calcAccess = await assertExamScopeAccess(
        client,
        instituteId,
        req,
        { id: parsedExamId.data, course_id: review.exam.course_id, batch_id: review.exam.batch_id },
        { requireUnsharedBatch: true },
      );
      if (!calcAccess.ok) {
        await client.query('ROLLBACK');
        res.status(calcAccess.status || 403).json({
          success: false,
          message: calcAccess.message || 'Permission denied for this exam.',
        });
        return;
      }

      await client.query(`SELECT public.fn_stu_exam_lock_group($1::uuid, $2::uuid[])`, [
        instituteId,
        review.exam_ids,
      ]);
      review = await loadExamResultReview(client, parsedExamId.data, instituteId);
      if (!review) {
        await client.query('ROLLBACK');
        res.status(404).json({ success: false, message: 'Exam not found' });
        return;
      }

      const subjectIds = review.subjects.map((subject) => subject.id);
      const verifiedIds = [...new Set(parsedBody.data.verified_subject_ids)].sort();
      if (
        subjectIds.length !== verifiedIds.length ||
        subjectIds.some((subjectId) => !verifiedIds.includes(subjectId)) ||
        review.subjects.some((subject) => !subject.result_verified)
      ) {
        await client.query('ROLLBACK');
        res.status(400).json({
          success: false,
          message: 'Verify every subject in this exam before calculating results.',
        });
        return;
      }
      if (review.student_ids.length === 0) {
        await client.query('ROLLBACK');
        res.status(409).json({
          success: false,
          message: 'There are no eligible or enrolled students in this exam.',
        });
        return;
      }
      const incompleteSubjects = review.subjects.filter((subject) => subject.pending_count > 0);
      if (incompleteSubjects.length > 0) {
        await client.query('ROLLBACK');
        res.status(409).json({
          success: false,
          message: `Marks or attendance are missing for ${incompleteSubjects
            .map((subject) => subject.subject_name)
            .join(', ')}.`,
        });
        return;
      }
      if (!review.anchor_exam_id) {
        await client.query('ROLLBACK');
        res.status(409).json({ success: false, message: 'No subject schedules are available.' });
        return;
      }

      const allocationKey =
        review.exam.course_id && review.exam.exam_type_id
          ? getExamGroupKey({
              title: review.exam.title,
              course_id: review.exam.course_id,
              batch_id: review.exam.batch_id,
              exam_type_id: review.exam.exam_type_id,
              academic_year: review.exam.academic_year || '',
            })
          : null;
      const filterBranches = review.exam.branch_ids?.length
        ? review.exam.branch_ids
        : review.exam.branch_id
          ? [review.exam.branch_id]
          : null;

      const stateRes = await client.query<{
        result: {
          ok: boolean;
          status_code: number;
          message?: string;
          aggregates?: Array<{
            student_id: string;
            student_code: string | null;
            name: string;
            roll_number: string | null;
            total_marks: string | number;
            max_marks: string | number;
            passing_marks: string | number;
            absent_subject_count: number;
          }>;
        };
      }>(
        `SELECT public.fn_stu_exam_calc_check_state_and_aggregates(
           $1::uuid, $2::uuid, $3::uuid[], $4::uuid[], $5::text, $6::text,
           $7::text, $8::uuid, $9::uuid, $10::uuid, $11::uuid[], $12::text
         ) AS result`,
        [
          instituteId,
          review.anchor_exam_id,
          review.exam_ids,
          review.student_ids,
          review.exam.exam_status,
          review.exam.title,
          review.exam.academic_year || '',
          review.exam.course_id,
          review.exam.exam_type_id,
          review.exam.batch_id,
          filterBranches,
          allocationKey,
        ],
      );
      const calcState = stateRes.rows[0]!.result;
      if (!calcState.ok) {
        await client.query('ROLLBACK');
        res.status(calcState.status_code).json({ success: false, message: calcState.message });
        return;
      }

      const gradeRules = await getActiveGradeRules(instituteId, client);
      const calculationTime = new Date().toISOString();
      const calculations = (calcState.aggregates || []).map((row) => {
        const totalMarks = Number(row.total_marks);
        const maxMarks = Number(row.max_marks);
        const passingMarks = Number(row.passing_marks);
        const grade = computeGrade(totalMarks, maxMarks, passingMarks, gradeRules);
        return {
          ...row,
          total_marks: Number(totalMarks.toFixed(2)),
          max_marks: Number(maxMarks.toFixed(2)),
          percentage: maxMarks > 0 ? Number(((totalMarks / maxMarks) * 100).toFixed(2)) : 0,
          grade: grade.grade,
          result_status: grade.status,
          absent_subject_count: Number(row.absent_subject_count),
          subject_count: review!.subjects.length,
          attended_subject_count: review!.subjects.length - Number(row.absent_subject_count),
          rank: 0,
          calculated_at: calculationTime,
          published_at: null,
          published_by: null,
        };
      });
      const getRankingScore = (result: (typeof calculations)[number]) =>
        review!.exam.calculate_percentage ? result.percentage : result.total_marks;
      calculations.sort(
        (left, right) =>
          getRankingScore(right) - getRankingScore(left) ||
          String(left.roll_number || left.student_code || left.name).localeCompare(
            String(right.roll_number || right.student_code || right.name),
          ),
      );

      await client.query(
        `SELECT public.fn_stu_exam_save_calculated_results($1::uuid, $2::uuid, $3::uuid[], $4::jsonb, $5::uuid)`,
        [instituteId, review.anchor_exam_id, review.exam_ids, JSON.stringify(calculations), staffId],
      );

      const subjectMarksByStudent = await loadExamGroupSubjectMarks(
        client,
        instituteId,
        review.exam_ids,
        review.student_ids,
      );
      await client.query('COMMIT');
      res.status(200).json({
        success: true,
        data: {
          calculated_at: calculationTime,
          calculated_results: calculations.map((result) => ({
            ...result,
            subject_results: subjectMarksByStudent.get(result.student_id) || [],
          })),
        },
        message: `Calculated results for ${calculations.length} student${calculations.length === 1 ? '' : 's'} across ${review.subjects.length} subject${review.subjects.length === 1 ? '' : 's'}.`,
      });
    } catch (error: unknown) {
      if (client) await client.query('ROLLBACK').catch(() => undefined);
      logger.error(
        { error, instituteId, examId: parsedExamId.data },
        'Could not calculate exam group results',
      );
      res.status(500).json({ success: false, message: 'Unable to calculate exam results' });
    } finally {
      client?.release();
    }
  },

  generateExamGroupRanking: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({ success: false, message: 'A valid institution session is required' });
      return;
    }
    const parsedExamId = uuidSchema.safeParse(req.params.examId);
    if (!parsedExamId.success) {
      res.status(400).json({ success: false, message: 'Invalid exam ID' });
      return;
    }

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      let review = await loadExamResultReview(client, parsedExamId.data, instituteId);
      if (!review) {
        await client.query('ROLLBACK');
        res.status(404).json({ success: false, message: 'Exam not found' });
        return;
      }

      await client.query(`SELECT public.fn_stu_exam_lock_group($1::uuid, $2::uuid[])`, [
        instituteId,
        review.exam_ids,
      ]);
      review = await loadExamResultReview(client, parsedExamId.data, instituteId);
      if (!review) {
        await client.query('ROLLBACK');
        res.status(404).json({ success: false, message: 'Exam not found' });
        return;
      }
      if (!review.exam.enable_student_ranking) {
        await client.query('ROLLBACK');
        res.status(409).json({
          success: false,
          message: 'Student ranking is disabled in this exam configuration.',
        });
        return;
      }
      const rankGenAccess = await assertExamScopeAccess(
        client,
        instituteId,
        req,
        { id: parsedExamId.data, course_id: review.exam.course_id, batch_id: review.exam.batch_id },
        { requireUnsharedBatch: true },
      );
      if (!rankGenAccess.ok) {
        await client.query('ROLLBACK');
        res.status(rankGenAccess.status || 403).json({
          success: false,
          message: rankGenAccess.message || 'Permission denied for this exam.',
        });
        return;
      }
      if (
        review.student_ids.length === 0 ||
        review.subjects.length === 0 ||
        review.subjects.some((subject) => subject.pending_count > 0 || !subject.result_verified)
      ) {
        await client.query('ROLLBACK');
        res.status(409).json({
          success: false,
          message: 'Verify every subject and complete marks and attendance before generating rankings.',
        });
        return;
      }

      const calcRes = await client.query<{
        state: {
          result_count: number;
          eligible_count: number;
          published_at: string | null;
        };
      }>(`SELECT public.fn_stu_exam_get_calculation_state($1::uuid, $2::uuid, $3::uuid[]) AS state`, [
        instituteId,
        review.anchor_exam_id,
        review.student_ids,
      ]);
      const state = calcRes.rows[0]?.state;
      if (!state) {
        throw new Error('Could not read the calculated result state.');
      }
      if (
        Number(state.result_count || 0) !== review.student_ids.length ||
        Number(state.eligible_count || 0) !== review.student_ids.length
      ) {
        await client.query('ROLLBACK');
        res.status(409).json({
          success: false,
          message: 'Verify and calculate the latest exam results before generating rankings.',
        });
        return;
      }
      if (state.published_at) {
        await client.query('ROLLBACK');
        res.status(409).json({
          success: false,
          message: 'These results are already published and cannot be re-ranked.',
        });
        return;
      }

      const generatedAt = await updateExamGroupRanks(client, instituteId, review, true);
      if (!generatedAt) {
        throw new Error('Ranking generation did not update any calculated results.');
      }
      await client.query('COMMIT');
      res.status(200).json({
        success: true,
        data: { ranking_generated_at: generatedAt },
        message: `Generated rankings for ${review.student_ids.length} students.`,
      });
    } catch (error: unknown) {
      if (client) await client.query('ROLLBACK').catch(() => undefined);
      logger.error(
        { error, instituteId, examId: parsedExamId.data },
        'Could not generate exam group rankings',
      );
      res.status(500).json({ success: false, message: 'Unable to generate exam rankings' });
    } finally {
      client?.release();
    }
  },

  publishExamGroupResults: async (req: Request, res: Response): Promise<void> => {
    const { instituteId, staffId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({ success: false, message: 'A valid institution session is required' });
      return;
    }
    const parsedExamId = uuidSchema.safeParse(req.params.examId);
    const parsedBody = publishExamResultsSchema.safeParse(req.body ?? {});
    if (!parsedExamId.success || !parsedBody.success) {
      res.status(400).json({ success: false, message: 'Invalid exam or publish request.' });
      return;
    }

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      let review = await loadExamResultReview(client, parsedExamId.data, instituteId);
      if (!review) {
        await client.query('ROLLBACK');
        res.status(404).json({ success: false, message: 'Exam not found' });
        return;
      }

      await client.query(`SELECT public.fn_stu_exam_lock_group($1::uuid, $2::uuid[])`, [
        instituteId,
        review.exam_ids,
      ]);
      review = await loadExamResultReview(client, parsedExamId.data, instituteId);
      if (!review) {
        await client.query('ROLLBACK');
        res.status(404).json({ success: false, message: 'Exam not found' });
        return;
      }
      if (!review.exam.course_id || !review.anchor_exam_id) {
        await client.query('ROLLBACK');
        res.status(409).json({
          success: false,
          message: 'A course and subject schedules are required before publishing results.',
        });
        return;
      }
      const publishAccess = await assertExamScopeAccess(
        client,
        instituteId,
        req,
        { id: parsedExamId.data, course_id: review.exam.course_id, batch_id: review.exam.batch_id },
        { requireUnsharedBatch: true },
      );
      if (!publishAccess.ok) {
        await client.query('ROLLBACK');
        res.status(publishAccess.status || 403).json({
          success: false,
          message: publishAccess.message || 'Permission denied for this exam.',
        });
        return;
      }
      if (!review.exam.result_publishing) {
        await client.query('ROLLBACK');
        res.status(409).json({
          success: false,
          message: 'Result publishing is disabled in this exam configuration.',
        });
        return;
      }
      if (
        review.student_ids.length === 0 ||
        review.subjects.length === 0 ||
        review.subjects.some((subject) => subject.pending_count > 0)
      ) {
        await client.query('ROLLBACK');
        res.status(409).json({
          success: false,
          message: 'Complete marks and attendance for every eligible student and subject first.',
        });
        return;
      }

      const stateRes = await client.query<{
        state: {
          result_count: number;
          eligible_count: number;
          published_at: string | null;
          ranking_generated: boolean | null;
        };
      }>(`SELECT public.fn_stu_exam_get_calculation_state($1::uuid, $2::uuid, $3::uuid[]) AS state`, [
        instituteId,
        review.anchor_exam_id,
        review.student_ids,
      ]);
      const state = stateRes.rows[0]?.state;
      if (!state) {
        throw new Error('Could not read the calculated result state.');
      }
      if (
        Number(state.result_count || 0) !== review.student_ids.length ||
        Number(state.eligible_count || 0) !== review.student_ids.length
      ) {
        await client.query('ROLLBACK');
        res.status(409).json({
          success: false,
          message: 'Verify and calculate the latest exam results before publishing.',
        });
        return;
      }
      if (review.exam.enable_student_ranking && !state.ranking_generated) {
        await client.query('ROLLBACK');
        res.status(409).json({
          success: false,
          message: 'Generate student rankings before publishing the exam results.',
        });
        return;
      }

      await updateExamGroupRanks(client, instituteId, review, false);

      const pubRes = await client.query<{
        data: {
          published_at: string | null;
          calculated_results: Array<{ student_id: string } & Record<string, unknown>>;
        };
      }>(`SELECT public.fn_stu_exam_publish_results($1::uuid, $2::uuid, $3::uuid[], $4::uuid) AS data`, [
        instituteId,
        review.anchor_exam_id,
        review.exam_ids,
        staffId,
      ]);
      const pubData = pubRes.rows[0]!.data;
      const publishedAt = pubData.published_at || state.published_at;
      const calculatedResults = pubData.calculated_results || [];
      const subjectMarksByStudent = await loadExamGroupSubjectMarks(
        client,
        instituteId,
        review.exam_ids,
        calculatedResults.map((row) => row.student_id),
      );
      await client.query('COMMIT');
      res.status(200).json({
        success: true,
        data: {
          published_at: publishedAt,
          calculated_results: calculatedResults.map((row) => ({
            ...row,
            subject_results: subjectMarksByStudent.get(row.student_id) || [],
          })),
        },
        message: review.exam.enable_student_ranking
          ? `Published results for ${review.student_ids.length} eligible students.`
          : `Published results for ${review.student_ids.length} eligible students. Ranking is disabled in the exam configuration.`,
      });
    } catch (error: unknown) {
      if (client) await client.query('ROLLBACK').catch(() => undefined);
      logger.error(
        { error, instituteId, examId: parsedExamId.data },
        'Could not publish exam group results',
      );
      res.status(500).json({ success: false, message: 'Unable to publish exam results' });
    } finally {
      client?.release();
    }
  },

  unpublishExamGroupResults: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({ success: false, message: 'A valid institution session is required' });
      return;
    }
    const parsedExamId = uuidSchema.safeParse(req.params.examId);
    if (!parsedExamId.success) {
      res.status(400).json({ success: false, message: 'Invalid exam ID' });
      return;
    }

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      let review = await loadExamResultReview(client, parsedExamId.data, instituteId);
      if (!review) {
        await client.query('ROLLBACK');
        res.status(404).json({ success: false, message: 'Exam not found' });
        return;
      }

      await client.query(`SELECT public.fn_stu_exam_lock_group($1::uuid, $2::uuid[])`, [
        instituteId,
        review.exam_ids,
      ]);
      review = await loadExamResultReview(client, parsedExamId.data, instituteId);
      if (!review) {
        await client.query('ROLLBACK');
        res.status(404).json({ success: false, message: 'Exam not found' });
        return;
      }
      if (!review.anchor_exam_id) {
        await client.query('ROLLBACK');
        res.status(409).json({
          success: false,
          message: 'There are no calculated results to unpublish.',
        });
        return;
      }
      const unpublishAccess = await assertExamScopeAccess(
        client,
        instituteId,
        req,
        { id: parsedExamId.data, course_id: review.exam.course_id, batch_id: review.exam.batch_id },
        { requireUnsharedBatch: true },
      );
      if (!unpublishAccess.ok) {
        await client.query('ROLLBACK');
        res.status(unpublishAccess.status || 403).json({
          success: false,
          message: unpublishAccess.message || 'Permission denied for this exam.',
        });
        return;
      }

      const stateRes = await client.query<{
        state: { result_count: number; has_published: boolean };
      }>(`SELECT public.fn_stu_exam_get_calculation_state($1::uuid, $2::uuid, $3::uuid[]) AS state`, [
        instituteId,
        review.anchor_exam_id,
        review.student_ids,
      ]);
      const state = stateRes.rows[0]?.state;
      if (!Number(state?.result_count || 0)) {
        await client.query('ROLLBACK');
        res.status(409).json({
          success: false,
          message: 'There are no calculated results to unpublish.',
        });
        return;
      }
      if (!state?.has_published) {
        await client.query('COMMIT');
        res.status(200).json({
          success: true,
          message: 'Exam results are already unpublished.',
        });
        return;
      }

      await client.query(`SELECT public.fn_stu_exam_unpublish_results($1::uuid, $2::uuid, $3::uuid[])`, [
        instituteId,
        review.anchor_exam_id,
        review.exam_ids,
      ]);
      await client.query('COMMIT');
      res.status(200).json({
        success: true,
        message: 'Exam results are now unpublished. Calculated marks and rankings were retained.',
      });
    } catch (error: unknown) {
      if (client) await client.query('ROLLBACK').catch(() => undefined);
      logger.error(
        { error, instituteId, examId: parsedExamId.data },
        'Could not unpublish exam group results',
      );
      res.status(500).json({ success: false, message: 'Unable to unpublish exam results' });
    } finally {
      client?.release();
    }
  },

  getExamResults: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({
        success: false,
        message: 'A valid institution session is required',
      });
      return;
    }
    const parsedExamId = uuidSchema.safeParse(req.params.examId);
    if (!parsedExamId.success) {
      res.status(400).json({ success: false, message: 'Invalid exam ID' });
      return;
    }
    try {
      const examRes = await pool.query<{
        exam: ({
          id: string;
          branch_id: string | null;
          branch_ids: string[] | null;
          batch_branch_id: string | null;
          course_id: string | null;
          batch_id: string | null;
          subject_id: string | null;
        } & Record<string, unknown>) | null;
      }>(`SELECT public.fn_stu_exam_get_results($1::uuid, $2::uuid) AS exam`, [
        instituteId,
        parsedExamId.data,
      ]);
      const exam = examRes.rows[0]?.exam;
      if (!exam) {
        res.status(404).json({ success: false, message: 'Exam not found' });
        return;
      }

      const scope = getUserScope(req);
      const getResultsAccess = await assertExamScopeAccess(
        pool,
        instituteId,
        req,
        {
          id: parsedExamId.data,
          branch_id: exam.branch_id,
          batch_branch_id: exam.batch_branch_id,
          course_id: exam.course_id,
          batch_id: exam.batch_id,
          subject_id: exam.subject_id,
        },
        { checkTeacherSubject: true },
      );
      if (!getResultsAccess.ok) {
        res.status(getResultsAccess.status || 403).json({
          success: false,
          message: getResultsAccess.message || 'Permission denied for this exam.',
        });
        return;
      }
      const examBranchIds = exam.branch_ids?.length
        ? exam.branch_ids
        : exam.branch_id
          ? [exam.branch_id]
          : null;
      const rosterRes = await pool.query<{ rows: Array<Record<string, unknown>> }>(
        `SELECT public.fn_stu_exam_get_results_roster(
           $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6::uuid[],
           $7::boolean, $8::uuid[], $9::boolean, $10::uuid[], $11::boolean, $12::uuid[]
         ) AS rows`,
        [
          instituteId,
          parsedExamId.data,
          exam.course_id,
          exam.batch_id,
          exam.branch_id,
          examBranchIds,
          scope.isBranchRestricted,
          scope.branchIds,
          scope.isCourseRestricted,
          scope.courseIds,
          scope.isBatchRestricted,
          scope.batchIds,
        ],
      );

      res.status(200).json({
        success: true,
        data: {
          exam,
          students: rosterRes.rows[0]?.rows || [],
        },
      });
    } catch (error: unknown) {
      logger.error({ error, instituteId }, 'Could not load exam results');
      res.status(500).json({ success: false, message: 'Unable to load exam results' });
    }
  },

  saveExamResults: async (req: Request, res: Response): Promise<void> => {
    const { instituteId, staffId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({
        success: false,
        message: 'A valid institution session is required',
      });
      return;
    }
    const parsedExamId = uuidSchema.safeParse(req.params.examId);
    if (!parsedExamId.success) {
      res.status(400).json({ success: false, message: 'Invalid exam ID' });
      return;
    }
    const parsedBody = bulkExamResultsSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({
        success: false,
        message: parsedBody.error.issues[0]?.message || 'Invalid exam marks',
      });
      return;
    }
    const submittedStudentIds = parsedBody.data.results.map((item) => item.student_id);
    if (new Set(submittedStudentIds).size !== submittedStudentIds.length) {
      res.status(400).json({
        success: false,
        message: 'A student can only be included once in an exam result submission.',
      });
      return;
    }

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const examRes = await client.query<{
        exam: {
          id: string;
          branch_id: string | null;
          branch_ids: string[] | null;
          course_id: string | null;
          batch_id: string | null;
          subject_id: string | null;
          subject_name: string | null;
          title: string;
          exam_date: string;
          exam_type_id: string | null;
          max_marks: number;
          passing_marks: number;
        } | null;
      }>(`SELECT public.fn_stu_exam_get_for_save_results($1::uuid, $2::uuid) AS exam`, [
        instituteId,
        parsedExamId.data,
      ]);
      const exam = examRes.rows[0]?.exam;
      if (!exam) {
        await client.query('ROLLBACK');
        res.status(404).json({ success: false, message: 'Exam not found' });
        return;
      }
      const examBranchIds = exam.branch_ids?.length
        ? exam.branch_ids
        : exam.branch_id
          ? [exam.branch_id]
          : null;
      const saveResultsAccess = await assertExamScopeAccess(
        client,
        instituteId,
        req,
        {
          id: parsedExamId.data,
          branch_id: exam.branch_id,
          course_id: exam.course_id,
          batch_id: exam.batch_id,
          subject_id: exam.subject_id,
        },
        { checkTeacherSubject: true, requireUnsharedBatch: true },
      );
      if (!saveResultsAccess.ok) {
        await client.query('ROLLBACK');
        res.status(saveResultsAccess.status || 403).json({
          success: false,
          message: saveResultsAccess.message || 'Permission denied for this exam.',
        });
        return;
      }

      const saveScope = getUserScope(req);
      const allowedRes = await client.query<{ allowed: boolean }>(
        `SELECT public.fn_stu_exam_validate_save_results_students(
           $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid[], $6::uuid[],
           $7::boolean, $8::uuid[], $9::boolean, $10::uuid[], $11::boolean, $12::uuid[]
         ) AS allowed`,
        [
          instituteId,
          exam.id,
          exam.course_id,
          exam.batch_id,
          examBranchIds,
          submittedStudentIds,
          saveScope.isBranchRestricted,
          saveScope.branchIds,
          saveScope.isCourseRestricted,
          saveScope.courseIds,
          saveScope.isBatchRestricted,
          saveScope.batchIds,
        ],
      );
      if (!allowedRes.rows[0]?.allowed) {
        await client.query('ROLLBACK');
        res.status(403).json({
          success: false,
          message: 'Only active students enrolled in this exam course and batch may receive marks.',
        });
        return;
      }

      const maxMarks = Number(exam.max_marks);
      const passingMarks = Number(exam.passing_marks);
      const gradeRules = await getActiveGradeRules(instituteId, client);

      const upsertRows = parsedBody.data.results.map((item) => {
        const isAbsent =
          item.result_status === 'absent' ||
          item.obtained_marks === null ||
          item.obtained_marks === undefined;
        const marks = isAbsent ? null : Math.min(Number(item.obtained_marks), maxMarks);
        const computed = isAbsent
          ? { grade: 'AB', status: 'absent' as const }
          : computeGrade(marks!, maxMarks, passingMarks, gradeRules);
        return {
          student_id: item.student_id,
          obtained_marks: marks,
          grade: computed.grade,
          result_status: item.result_status || computed.status,
          remarks: item.remarks || '',
        };
      });

      await client.query(
        `SELECT public.fn_stu_exam_save_results_upsert(
           $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::text, $6::text,
           $7::date, $8::numeric, $9::uuid, $10::jsonb, $11::uuid
         )`,
        [
          instituteId,
          exam.id,
          exam.course_id,
          exam.batch_id,
          exam.title,
          exam.subject_name,
          exam.exam_date,
          maxMarks,
          exam.exam_type_id,
          JSON.stringify(upsertRows),
          staffId,
        ],
      );

      await client.query('COMMIT');
      res.status(200).json({ success: true, message: 'Exam marks saved.' });
    } catch (error: unknown) {
      if (client) await client.query('ROLLBACK').catch(() => undefined);
      logger.error({ error, instituteId }, 'Could not save exam results');
      res.status(500).json({ success: false, message: 'Unable to save exam results' });
    } finally {
      client?.release();
    }
  },

  bulkImport: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({
        success: false,
        message: 'A valid institution session is required',
      });
      return;
    }
    const parsedBody = bulkImportSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({
        success: false,
        message: parsedBody.error.issues[0]?.message || 'Invalid import payload',
      });
      return;
    }

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');

      const ctxRes = await client.query<{
        ctx: {
          courses: Array<{ id: string; name: string; code: string }>;
          branches: Array<{ id: string; name: string }>;
          batches: Array<{ id: string; name: string; course_id: string }>;
        };
      }>(`SELECT public.fn_stu_bulk_import_context($1::uuid) AS ctx`, [instituteId]);

      const courses = ctxRes.rows[0]?.ctx?.courses || [];
      const branches = ctxRes.rows[0]?.ctx?.branches || [];
      const batches = ctxRes.rows[0]?.ctx?.batches || [];
      const scope = getUserScope(req);
      const instituteConfig = await getInstituteConfig(client, instituteId);
      const appPrefix = normalizeCodePrefix(
        instituteConfig.admission_form_settings.application_no_prefix,
        'ADM-',
      );
      const defaultAcademicYear =
        instituteConfig.academic_year.current_year ||
        `${new Date().getFullYear()}-${new Date().getFullYear() + 1}`;
      const rollPrefix = normalizeCodePrefix(instituteConfig.academic_year.auto_roll_no_prefix, 'ROLL-');
      const receiptPrefix = normalizeCodePrefix(instituteConfig.fee_settings.receipt_prefix, 'RCPT-');

      let importedCount = 0;
      const skipped: Array<{
        row: number;
        student_name: string;
        reason: string;
      }> = [];
      const year = new Date().getFullYear();

      for (let i = 0; i < parsedBody.data.rows.length; i += 1) {
        const row = parsedBody.data.rows[i]!;
        const rowIndex = i + 1;

        const cleanCourseKey = row.course_name_or_code.trim().toLowerCase();
        const matchedCourse =
          (row.course_id ? courses.find((c) => c.id === row.course_id) : undefined) ||
          (cleanCourseKey
            ? courses.find(
                (c) =>
                  c.name.toLowerCase() === cleanCourseKey || c.code.toLowerCase() === cleanCourseKey,
              )
            : undefined);
        if (cleanCourseKey && !matchedCourse) {
          skipped.push({
            row: rowIndex,
            student_name: row.student_name,
            reason: `Course "${row.course_name_or_code}" not found`,
          });
          continue;
        }
        const courseId = matchedCourse?.id || null;
        if (!courseId) {
          skipped.push({
            row: rowIndex,
            student_name: row.student_name,
            reason: 'Course is required and could not be matched',
          });
          continue;
        }
        if (scope.isCourseRestricted && !scope.courseIds.includes(courseId)) {
          skipped.push({
            row: rowIndex,
            student_name: row.student_name,
            reason: `Course "${row.course_name_or_code || courseId}" is outside your assigned course scope`,
          });
          continue;
        }

        const cleanBranchKey = row.branch_name.trim().toLowerCase();
        const resolvedBranch =
          row.branch_id ||
          (cleanBranchKey ? branches.find((b) => b.name.toLowerCase() === cleanBranchKey)?.id : null) ||
          (scope.isBranchRestricted ? scope.branchIds[0] || null : null);
        if (scope.isBranchRestricted && (!resolvedBranch || !scope.branchIds.includes(resolvedBranch))) {
          skipped.push({
            row: rowIndex,
            student_name: row.student_name,
            reason: `Branch "${row.branch_name || 'Unassigned'}" is outside your assigned branch scope`,
          });
          continue;
        }
        const branchId = resolvedBranch;

        const cleanBatchKey = row.batch_name.trim().toLowerCase();
        const batchId =
          row.batch_id ||
          (cleanBatchKey
            ? batches.find(
                (b) => b.name.toLowerCase() === cleanBatchKey && (!courseId || b.course_id === courseId),
              )?.id || batches.find((b) => b.name.toLowerCase() === cleanBatchKey)?.id
            : null) ||
          null;
        if (scope.isBatchRestricted && (!batchId || !scope.batchIds.includes(batchId))) {
          skipped.push({
            row: rowIndex,
            student_name: row.student_name,
            reason: `Batch "${row.batch_name || 'Unassigned'}" is outside your assigned batch scope`,
          });
          continue;
        }

        const cleanPhone = row.phone.replace(/\D/g, '').slice(-10) || row.phone;
        const cleanEmail = row.email ? row.email.toLowerCase() : `${cleanPhone}@student.local`;
        const validDob = /^\d{4}-\d{2}-\d{2}$/.test(row.date_of_birth) ? row.date_of_birth : null;

        const checkRes = await client.query<{
          duplicate_active: boolean;
          course_total: string | number;
        }>(`SELECT * FROM public.fn_stu_bulk_import_check_row($1::uuid, $2::text, $3::uuid, $4::uuid)`, [
          instituteId,
          cleanPhone,
          courseId,
          branchId,
        ]);
        const rowCheck = checkRes.rows[0]!;
        if (rowCheck.duplicate_active) {
          skipped.push({
            row: rowIndex,
            student_name: row.student_name,
            reason: 'Duplicate active student phone in this course',
          });
          continue;
        }

        const paidAmt = roundMoney(row.paid_amount || 0);
        const courseFeeTotal = roundMoney(rowCheck.course_total || 0);
        if (paidAmt > 0 && courseFeeTotal > 0 && paidAmt > courseFeeTotal + 0.005) {
          skipped.push({
            row: rowIndex,
            student_name: row.student_name,
            reason: `Paid amount (₹${paidAmt}) exceeds course total fee (₹${courseFeeTotal})`,
          });
          continue;
        }

        const appId = randomUUID();
        const passwordHash = await bcrypt.hash(createStudentPassword(), 10);
        const appNo = await generateNextAdmissionNumber(client, instituteId, appPrefix);
        const resolvedAcademicYear = (row.academic_year || '').trim() || defaultAcademicYear;
        const resolvedRollNumber =
          (row.roll_number || '').trim() || (await generateNextRollNumber(client, instituteId, rollPrefix));
        const derivedPaymentStatus =
          paidAmt <= 0
            ? 'pending'
            : courseFeeTotal > 0 && paidAmt + 0.005 < courseFeeTotal
              ? 'partial'
              : 'paid';
        const answersPayload = {
          student_phone: cleanPhone,
          student_email: row.email || '',
          address: row.address || '',
          city: row.city || '',
          state: row.state || '',
          pincode: row.pincode || '',
          paid_amount: paidAmt,
          payment_status: derivedPaymentStatus,
          import_source: 'excel_bulk_import',
        };

        const nameParts = row.student_name.trim().split(/\s+/);
        const firstName = nameParts[0] || row.student_name;
        const lastName = nameParts.slice(1).join(' ') || '';
        const studentCode = `STU-${year}-${Math.floor(100000 + Math.random() * 900000)}`;
        const feeStatus =
          derivedPaymentStatus === 'paid'
            ? 'paid'
            : derivedPaymentStatus === 'partial'
              ? 'partial'
              : 'due';
        const defaultSubjectIds = await getDefaultEnrollmentSubjectIds(
          client,
          instituteId,
          courseId,
          batchId,
        );

        const insRes = await client.query<{ student_id: string }>(
          `SELECT public.fn_stu_bulk_import_insert_row(
             $1::uuid, $2::uuid, $3::text, $4::uuid, $5::uuid, $6::uuid,
             $7::text, $8::text, $9::text, $10::text, $11::text, $12::date, $13::text,
             $14::text, $15::text, $16::text, $17::text, $18::text, $19::jsonb,
             $20::text, $21::text, $22::text, $23::text,
             $24::text, $25::text, $26::text, $27::text, $28::jsonb
           ) AS student_id`,
          [
            instituteId,
            appId,
            appNo,
            courseId,
            branchId,
            batchId,
            row.student_name,
            cleanPhone,
            cleanEmail,
            row.email || '',
            passwordHash,
            validDob,
            row.gender || null,
            row.guardian_name || '',
            row.guardian_phone || '',
            row.guardian_email || '',
            resolvedAcademicYear,
            resolvedRollNumber,
            JSON.stringify(answersPayload),
            firstName,
            lastName,
            studentCode,
            feeStatus,
            row.address || '',
            row.city || '',
            row.state || '',
            row.pincode || '',
            JSON.stringify(defaultSubjectIds),
          ],
        );
        const newStudentId = insRes.rows[0]!.student_id;

        if (paidAmt > 0) {
          const receiptNo = await generateNextReceiptNumber(client, instituteId, receiptPrefix);
          await createPaymentRecord(client, {
            instituteId,
            applicationId: appId,
            studentId: newStudentId,
            courseId,
            receiptNo,
            amount: paidAmt,
            provider: 'manual',
            method: row.payment_method || 'cash',
            gatewayVerified: false,
          });
        }

        if (courseFeeTotal > 0) {
          const isPartialImport = paidAmt > 0 && paidAmt + 0.005 < courseFeeTotal;
          await upsertStudentFeePlanAndInstallments(client, instituteId, {
            applicationId: appId,
            studentId: newStudentId,
            courseId,
            cadence: isPartialImport ? 'monthly' : 'one_time',
            installmentCount: isPartialImport ? 2 : 1,
            firstDueDate: null,
          });
          await recalculateApplicationPaymentStatus(client, instituteId, appId);
        }

        importedCount += 1;
      }

      await client.query('COMMIT');
      res.status(201).json({
        success: true,
        message: `Imported ${importedCount} student(s)${skipped.length ? `, skipped ${skipped.length}` : ''}.`,
        data: {
          imported_count: importedCount,
          skipped_count: skipped.length,
          skipped,
        },
      });
    } catch (error: unknown) {
      if (client) await client.query('ROLLBACK').catch(() => undefined);
      logger.error({ error, instituteId }, 'Bulk student import failed');
      res.status(500).json({
        success: false,
        message: 'Unable to complete bulk student import',
      });
    } finally {
      client?.release();
    }
  },
};

export default studentService;
