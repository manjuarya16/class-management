import type { Request, Response } from 'express';
import pino from 'pino';
import { z } from 'zod';
import pool from '@src/db/db';
import {
  buildBatchScopeCondition,
  buildBranchScopeCondition,
  buildCourseDirectScopeCondition,
  getUserScope,
} from '@src/utils/userScope';
import {
  getTeacherAssignedSubjectIds,
  getTeacherEffectiveAllocations,
} from '@src/utils/staffTeacherScopeHelper';
import { getAttendanceAccess } from '@src/utils/attendanceAccess';
import { createAttendanceQrToken, hashAttendanceQrToken } from '@src/utils/attendanceQrToken';
import {
  isStudentAttendanceCardQrToken,
  verifyStudentAttendanceCardQrToken,
} from '@src/utils/studentAttendanceCardQr';
import {
  createStaffAttendanceCardQrToken,
  isStaffAttendanceCardQrToken,
  verifyStaffAttendanceCardQrToken,
} from '@src/utils/staffAttendanceCardQr';

const logger = pino();
const scannerAttendanceRemark = 'Attendance marked via scanner';
const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const isCalendarDate = (value: string) => {
  const parsedDate = new Date(`${value}T00:00:00.000Z`);
  return date.safeParse(value).success
    && Number.isFinite(parsedDate.getTime())
    && parsedDate.toISOString().slice(0, 10) === value;
};
const withManualAttendanceSource = (remarks: string, markerName: string) => {
  const source = `Attendance marked by ${markerName}`;
  const currentRemark = remarks.trim();
  const previousSource = /^(?:Attendance marked manually|Attendance marked by [^:]+)(?::\s*)?/i;
  if (!currentRemark) return source;
  const note = currentRemark.replace(previousSource, '').trim();
  return previousSource.test(currentRemark)
    ? note ? `${source}: ${note}` : source
    : `${source}: ${currentRemark}`;
};
const calendarYearSchema = z.coerce.number().int().min(1900).max(9998);
const studentStatuses = z.enum(['present', 'absent', 'late', 'leave', 'excused']);
const employeeStatuses = z.enum(['present', 'absent', 'late', 'leave', 'half_day']);
const qrTokenSchema = z.object({
  token: z.string().max(200).refine(
    (token) =>
      /^[0-9a-f]{64}$/i.test(token) ||
      isStudentAttendanceCardQrToken(token) ||
      isStaffAttendanceCardQrToken(token),
  ),
  scan_target: z.enum(['employee', 'student', 'any']),
});
const teacherSubjectAttendanceQrSchema = z.object({
  token: z.string().max(200).refine(isStaffAttendanceCardQrToken),
  attendance_date: date,
  course_id: z.string().uuid().nullable().optional(),
  batch_id: z.string().uuid(),
  subject_id: z.string().uuid(),
});

const getAuth = (req: Request) => {
  const user = req.user as {
    institute_id?: unknown;
    id?: unknown;
  } | undefined;
  return {
    instituteId: typeof user?.institute_id === 'string' ? user.institute_id : null,
    staffId: typeof user?.id === 'string' ? user.id : null,
  };
};

const getTeacherLeaveScope = async (req: Request, instituteId: string, userId: string) => {
  const allocations = await getTeacherEffectiveAllocations(pool, instituteId, userId, {
    isFullAdmin: false,
  });
  const batchIds = new Set(allocations.batchIds);
  const scope = getUserScope(req);
  if (allocations.batchIds.length === 0 && allocations.courseIds.length > 0) {
    const params: unknown[] = [instituteId, allocations.courseIds];
    let batchScopeSql = await buildBranchScopeCondition(
      pool,
      instituteId,
      scope,
      'batch.branch_id',
      params,
    );
    if (scope.isBatchRestricted) {
      if (scope.batchIds.length === 0) {
        batchScopeSql += ' AND FALSE';
      } else {
        params.push(scope.batchIds);
        batchScopeSql += ` AND batch.id = ANY($${params.length}::uuid[])`;
      }
    }
    const courseBatches = await pool.query<{ id: string }>(
      `SELECT batch.id
       FROM public.batches batch
       WHERE batch.institute_id = $1::uuid
         AND batch.course_id = ANY($2::uuid[])
         ${batchScopeSql}`,
      params,
    );
    courseBatches.rows.forEach((batch) => batchIds.add(batch.id));
  }
  const subjectIds = await getTeacherAssignedSubjectIds(
    pool,
    instituteId,
    userId,
    allocations.subjectIds,
  );
  return {
    batchIds: Array.from(batchIds),
    subjectIds,
  };
};

const parseOptionalUuid = (value: unknown) =>
  typeof value === 'string' && uuid.safeParse(value).success ? value : null;

const calculateEmployeeMinutes = (
  checkIn: string | null,
  checkOut: string | null,
  breakMinutes: number,
) => {
  if (!checkIn || !checkOut) return { workingMinutes: 0, overtimeMinutes: 0 };
  const start = new Date(checkIn).getTime();
  const end = new Date(checkOut).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    return { workingMinutes: 0, overtimeMinutes: 0 };
  }
  const elapsed = Math.max(0, Math.floor((end - start) / 60000) - breakMinutes);
  return {
    workingMinutes: elapsed,
    overtimeMinutes: Math.max(0, elapsed - 480),
  };
};

const studentRosterSchema = z.object({
  branch_id: z.string().uuid().nullable().optional(),
  course_id: z.string().uuid().nullable().optional(),
  batch_id: z.string().uuid().nullable().optional(),
  subject_id: z.string().uuid().nullable().optional(),
  timetable_slot_id: z.string().uuid().nullable().optional(),
  attendance_date: date,
});

const studentDailyPunchSchema = z.object({
  student_id: z.string().uuid(),
  action: z.enum(['check_in', 'check_out']),
  attendance_date: date,
  branch_id: z.string().uuid().nullable().optional(),
  course_id: z.string().uuid().nullable().optional(),
  batch_id: z.string().uuid().nullable().optional(),
  subject_id: z.string().uuid().nullable().optional(),
});

const studentSaveSchema = z.object({
  branch_id: z.string().uuid().nullable().optional(),
  course_id: z.string().uuid().nullable().optional(),
  batch_id: z.string().uuid().nullable().optional(),
  subject_id: z.string().uuid().nullable().optional(),
  timetable_slot_id: z.string().uuid().nullable().optional(),
  attendance_date: date,
  entries: z.array(z.object({
    student_id: z.string().uuid(),
    status: studentStatuses,
    remarks: z.string().trim().max(530).optional().default(''),
    marked_at: z.string().datetime({ offset: true }).optional(),
  })).min(1).max(500),
});

const lectureAttendanceFilterSchema = z.object({
  teacher_id: uuid.optional(),
  course_id: uuid.optional(),
  batch_id: uuid.optional(),
  subject_id: uuid.optional(),
});

type StudentAttendanceSaveEntry = z.infer<typeof studentSaveSchema>['entries'][number];

type StudentAttendanceRosterRecord = {
  id: string;
  student_id: string;
  name: string;
  roll_number: string | null;
  course_id: string | null;
  batch_id: string | null;
  branch_id: string | null;
  course_name: string | null;
  batch_name: string | null;
  attendance_status: z.infer<typeof studentStatuses> | null;
  attendance_remarks: string | null;
  attendance_marked_at: string | null;
  check_in_time: string | null;
  check_out_time: string | null;
};

const attachAttendanceMarkerNames = async (
  instituteId: string,
  attendanceDate: string,
  subjectId: string | null,
  roster: StudentAttendanceRosterRecord[],
) => {
  if (roster.length === 0) return roster.map((row) => ({ ...row, attendance_marked_by_name: null }));
  const markerRows = await pool.query<{
    student_id: string;
    batch_id: string | null;
    marked_by_name: string | null;
  }>(
    `SELECT attendance.student_id,
            attendance.batch_id,
            marker.name AS marked_by_name
     FROM public.student_attendance AS attendance
     LEFT JOIN public.institute_users AS marker
       ON marker.id = attendance.marked_by
      AND marker.institute_id = attendance.institute_id
     WHERE attendance.institute_id = $1::uuid
       AND attendance.attendance_date = $2::date
       AND attendance.subject_id IS NOT DISTINCT FROM $3::uuid
       AND attendance.timetable_slot_id IS NULL
       AND attendance.student_id = ANY($4::uuid[])`,
    [instituteId, attendanceDate, subjectId, roster.map((row) => row.id)],
  );
  const namesByStudentAndBatch = new Map(
    markerRows.rows.map((row) => [`${row.student_id}:${row.batch_id ?? ''}`, row.marked_by_name]),
  );
  return roster.map((row) => ({
    ...row,
    attendance_marked_by_name: namesByStudentAndBatch.get(`${row.id}:${row.batch_id ?? ''}`) ?? null,
  }));
};

const saveStudentAttendanceRegister = async (
  functionArgs: Array<string | boolean | string[] | null>,
  instituteId: string,
  attendanceDate: string,
  batchId: string | null,
  subjectId: string | null,
  entries: StudentAttendanceSaveEntry[],
): Promise<string | undefined> => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query<{ result: string }>(
      `SELECT public.attendance_save_student_register(
         $1::uuid, $2::uuid, $3::boolean, $4::boolean, $5::boolean,
         $6::uuid[], $7::boolean, $8::uuid[], $9::date, $10::uuid,
         $11::uuid, $12::uuid, $13::uuid, $14::jsonb
       ) AS result`,
      [...functionArgs, JSON.stringify(entries)],
    );
    const saveResult = result.rows[0]?.result;
    if (saveResult === 'saved') {
      const timestampResult = await client.query(
        `UPDATE public.student_attendance AS attendance
         SET marked_at = COALESCE(NULLIF(entry.value->>'marked_at', '')::timestamptz, NOW())
         FROM jsonb_array_elements($1::jsonb) AS entry(value)
         WHERE attendance.institute_id = $2::uuid
           AND attendance.attendance_date = $3::date
           AND attendance.batch_id IS NOT DISTINCT FROM $4::uuid
           AND attendance.subject_id IS NOT DISTINCT FROM $5::uuid
           AND attendance.timetable_slot_id IS NULL
           AND attendance.student_id = (entry.value->>'student_id')::uuid`,
        [JSON.stringify(entries), instituteId, attendanceDate, batchId, subjectId],
      );
      if (timestampResult.rowCount !== entries.length) {
        throw new Error('Unable to capture an attendance time for every selected student.');
      }
    }
    await client.query('COMMIT');
    return saveResult;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      logger.error({ rollbackError }, 'Could not roll back student attendance save');
    }
    throw error;
  } finally {
    client.release();
  }
};

type TeacherAttendanceTarget = {
  batchIds: string[];
  courseId: string | null;
};

const getAssignedTeacherAttendanceTarget = async (
  instituteId: string,
  teacherId: string,
  batchId: string,
  subjectId: string,
): Promise<TeacherAttendanceTarget | null> => {
  const allocations = await getTeacherEffectiveAllocations(pool, instituteId, teacherId, {
    isFullAdmin: false,
  });
  if (!allocations.batchIds.includes(batchId) || !allocations.subjectIds.includes(subjectId)) {
    return null;
  }

  const result = await pool.query<{
    course_id: string | null;
    subject_is_assigned: boolean;
  }>(
    `SELECT b.course_id,
       CASE
         WHEN cardinality(COALESCE(b.subject_ids, '{}'::uuid[])) > 0
           THEN $3::uuid = ANY(b.subject_ids)
         ELSE EXISTS (
           SELECT 1
           FROM public.course_subjects cs
           WHERE cs.institute_id = b.institute_id
             AND cs.course_id = b.course_id
             AND cs.subject_id = $3::uuid
         )
       END AS subject_is_assigned
     FROM public.batches b
     WHERE b.institute_id = $1::uuid AND b.id = $2::uuid`,
    [instituteId, batchId, subjectId],
  );
  const batch = result.rows[0];
  if (!batch?.subject_is_assigned) return null;
  if (batch.course_id && !allocations.courseIds.includes(batch.course_id)) return null;

  return { batchIds: allocations.batchIds, courseId: batch.course_id };
};

const employeeSaveSchema = z.object({
  category: z.enum(['teacher', 'staff']),
  branch_id: z.string().uuid().nullable().optional(),
  attendance_date: date,
  entries: z.array(z.object({
    employee_id: z.string().uuid(),
    status: employeeStatuses,
    check_in_time: z.string().datetime({ offset: true }).nullable().optional(),
    check_out_time: z.string().datetime({ offset: true }).nullable().optional(),
    break_minutes: z.coerce.number().int().min(0).max(1440).optional().default(0),
    remarks: z.string().trim().max(500).optional().default(''),
  })).min(1).max(1000),
});

const leaveCreateSchema = z.object({
  applicant_type: z.enum(['student', 'staff']).default('staff'),
  applicant_id: z.string().uuid().optional(),
  employee_id: z.string().uuid().optional(),
  leave_type_id: z.string().uuid(),
  branch_id: z.string().uuid().nullable().optional(),
  start_date: date,
  end_date: date,
  reason: z.string().trim().min(1).max(2000),
  supporting_document_url: z.string().trim().url().nullable().optional(),
});

const leaveReviewSchema = z.object({
  status: z.enum(['approved', 'rejected']),
  review_remarks: z.string().trim().max(1000).optional().default(''),
});

const attendanceService = {
  issueEmployeeQrToken: async (req: Request, res: Response) => {
    const { instituteId, staffId } = getAuth(req);
    if (!instituteId || !staffId) {
      return res.status(401).json({ success: false, message: 'A valid employee session is required' });
    }
    if (getAttendanceAccess(req).isStudent) {
      return res.status(403).json({ success: false, message: 'Students must use the student portal to display their QR code.' });
    }

    try {
      const token = await createStaffAttendanceCardQrToken(instituteId, staffId);
      return res.status(200).json({
        success: true,
        data: { token },
      });
    } catch (error) {
      logger.error({ error, instituteId, staffId }, 'Could not issue employee attendance QR token');
      return res.status(500).json({ success: false, message: 'Unable to create your attendance QR code' });
    }
  },

  scanQrToken: async (req: Request, res: Response) => {
    const { instituteId, staffId } = getAuth(req);
    if (!instituteId || !staffId) {
      return res.status(401).json({ success: false, message: 'A valid institution session is required' });
    }
    const access = getAttendanceAccess(req);
    if (!access.isInstitutionAdmin && !access.isTeacher) {
      return res.status(403).json({ success: false, message: 'Only teachers and institution admins can scan attendance QR codes.' });
    }
    const parsed = qrTokenSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, message: 'Scan a valid attendance QR code.' });
    }

    const scope = getUserScope(req);
    try {
      let tokenHash: string;
      let isStudentQr = isStudentAttendanceCardQrToken(parsed.data.token);
      let memberType: string | null = isStudentQr ? 'student' : null;
      const isStaffCardQr = isStaffAttendanceCardQrToken(parsed.data.token);
      if (parsed.data.scan_target === 'employee' && isStudentQr) {
        return res.status(400).json({
          success: false,
          message: 'This is a student QR code. Use the student attendance scanner.',
        });
      }
      if (parsed.data.scan_target === 'student' && isStaffCardQr) {
        return res.status(400).json({
          success: false,
          message: 'This is an employee QR code. Use the employee attendance scanner.',
        });
      }
      if (isStudentQr) {
        const cardQr = await verifyStudentAttendanceCardQrToken(parsed.data.token, instituteId);
        if (!cardQr) {
          return res.status(400).json({ success: false, message: 'This student ID QR code is invalid.' });
        }

        const issuedToken = createAttendanceQrToken();
        const issueResult = await pool.query<{ expires_at: Date | string | null }>(
          `SELECT public.attendance_issue_student_qr_token(
             $1::uuid, student.applicant_id, student.application_id, $3::text
           ) AS expires_at
           FROM public.students AS student
           WHERE student.id = $2::uuid
             AND student.institute_id = $1::uuid
             AND LOWER(COALESCE(student.status, 'active')) = 'active'
           LIMIT 1`,
          [instituteId, cardQr.studentId, issuedToken.tokenHash],
        );
        if (!issueResult.rows[0]?.expires_at) {
          return res.status(404).json({ success: false, message: 'The student linked to this ID card is not active.' });
        }
        tokenHash = issuedToken.tokenHash;
      } else if (isStaffCardQr) {
        const cardQr = await verifyStaffAttendanceCardQrToken(parsed.data.token, instituteId);
        if (!cardQr) {
          return res.status(400).json({ success: false, message: 'This staff ID QR code is invalid.' });
        }

        const resolvedUser = await pool.query<{ user_id: string | null }>(
          `SELECT COALESCE(sp.user_id, iu.id) AS user_id
           FROM public.institute_users iu
           LEFT JOIN public.staff_profiles sp
             ON sp.user_id = iu.id AND sp.institute_id = iu.institute_id
           WHERE iu.institute_id = $1::uuid
             AND (iu.id = $2::uuid OR sp.id = $2::uuid)
           LIMIT 1`,
          [instituteId, cardQr.staffId],
        );
        const employeeUserId = resolvedUser.rows[0]?.user_id;
        if (!employeeUserId) {
          return res.status(404).json({ success: false, message: 'The user or staff linked to this ID card was not found.' });
        }

        const issuedToken = createAttendanceQrToken();
        const issueResult = await pool.query<{ expires_at: Date | string | null }>(
          `SELECT public.attendance_issue_employee_qr_token(
             $1::uuid, $2::uuid, $3::text
           ) AS expires_at`,
          [instituteId, employeeUserId, issuedToken.tokenHash],
        );
        if (!issueResult.rows[0]?.expires_at) {
          return res.status(404).json({ success: false, message: 'The user or staff linked to this ID card is not active.' });
        }
        tokenHash = issuedToken.tokenHash;
      } else {
        tokenHash = hashAttendanceQrToken(parsed.data.token);
      }

      if (!isStudentQr) {
        const memberResult = await pool.query<{ member_type: string }>(
          `SELECT member_type
           FROM public.attendance_qr_tokens
           WHERE institute_id = $1::uuid AND token_hash = $2::text
           LIMIT 1`,
          [instituteId, tokenHash],
        );
        memberType = memberResult.rows[0]?.member_type || null;
        isStudentQr = memberType === 'student';
      }
      if (parsed.data.scan_target === 'employee' && memberType === 'student') {
        return res.status(400).json({
          success: false,
          message: 'This is a student QR code. Use the student attendance scanner.',
        });
      }
      if (
        parsed.data.scan_target === 'student'
        && memberType !== null
        && memberType !== 'student'
      ) {
        return res.status(400).json({
          success: false,
          message: 'This is an employee QR code. Use the employee attendance scanner.',
        });
      }

      const scannedStudentId = isStudentQr
        ? (await pool.query<{ member_id: string }>(
          `SELECT member_id
           FROM public.attendance_qr_tokens
           WHERE institute_id = $1::uuid
             AND token_hash = $2::text
             AND member_type = 'student'
           LIMIT 1`,
          [instituteId, tokenHash],
        )).rows[0]?.member_id ?? null
        : null;

      const teacherBatchIds = access.isTeacher && !access.isInstitutionAdmin
        ? (await getTeacherEffectiveAllocations(pool, instituteId, staffId)).batchIds
        : (scope.isBatchRestricted ? scope.batchIds : []);
      const result = await pool.query<{ result: Record<string, unknown> | null }>(
        isStudentQr
          ? `SELECT public.attendance_scan_student_daily_qr(
               $1::uuid, $2::uuid, $3::boolean, $4::boolean, $5::boolean,
               $6::uuid[], $7::uuid[], $8::text
             ) AS result`
          : `SELECT public.attendance_scan_qr_token(
               $1::uuid, $2::uuid, $3::boolean, $4::boolean, $5::boolean,
               $6::uuid[], $7::uuid[], $8::text
             ) AS result`,
        [
          instituteId,
          staffId,
          access.isInstitutionAdmin,
          access.isTeacher,
          scope.isBranchRestricted,
          scope.branchIds,
          teacherBatchIds,
          tokenHash,
        ],
      );
      const scan = result.rows[0]?.result;
      const outcome = typeof scan?.outcome === 'string' ? scan.outcome : 'invalid_token';
      const scannedEmployeeType = scan?.member_type === 'teacher' || scan?.member_type === 'staff'
        ? scan.member_type
        : null;
      const scannedAttendanceDate = typeof scan?.attendance_date === 'string' ? scan.attendance_date : null;
      if (
        (outcome === 'employee_check_in' || outcome === 'employee_check_out')
        && scannedEmployeeType
        && scannedAttendanceDate
      ) {
        const memberResult = await pool.query<{ member_id: string }>(
          `SELECT member_id
           FROM public.attendance_qr_tokens
           WHERE institute_id = $1::uuid
             AND token_hash = $2::text
             AND member_type = $3::text
           LIMIT 1`,
          [instituteId, tokenHash, scannedEmployeeType],
        );
        const employeeId = memberResult.rows[0]?.member_id;
        if (employeeId) {
          if (scannedEmployeeType === 'teacher') {
            await pool.query(
              `UPDATE public.teacher_attendance
               SET remarks = CASE
                 WHEN remarks ILIKE ($4::text || '%') THEN remarks
                 WHEN NULLIF(BTRIM(remarks), '') IS NULL THEN $4::text
                 ELSE $4::text || ': ' || remarks
               END
               WHERE institute_id = $1::uuid
                 AND teacher_id = $2::uuid
                 AND attendance_date = $3::date`,
              [instituteId, employeeId, scannedAttendanceDate, scannerAttendanceRemark],
            );
          } else {
            await pool.query(
              `UPDATE public.staff_attendance
               SET remarks = CASE
                 WHEN remarks ILIKE ($4::text || '%') THEN remarks
                 WHEN NULLIF(BTRIM(remarks), '') IS NULL THEN $4::text
                 ELSE $4::text || ': ' || remarks
               END
               WHERE institute_id = $1::uuid
                 AND employee_id = $2::uuid
                 AND attendance_date = $3::date`,
              [instituteId, employeeId, scannedAttendanceDate, scannerAttendanceRemark],
            );
          }
        }
      }
      const personName = typeof scan?.name === 'string' ? scan.name : 'Employee';
      const status = typeof scan?.status === 'string' ? scan.status.replaceAll('_', ' ') : '';
      const messages: Record<string, { status: number; message: string }> = {
        student_marked: { status: 200, message: `Attendance marked present for ${personName}.` },
        student_check_in: { status: 200, message: `${personName} checked in.` },
        student_check_out: { status: 200, message: `${personName} checked out.` },
        student_already_complete: { status: 409, message: `${personName}'s check-in and check-out are already recorded for today.` },
        already_marked: { status: 200, message: `${personName} already has ${status || 'attendance'} recorded for today.` },
        employee_check_in: { status: 200, message: `${personName} checked in.` },
        employee_check_out: { status: 200, message: `${personName} checked out.` },
        already_complete: { status: 409, message: `${personName}'s check-in and check-out are already recorded for today.` },
        invalid_token: { status: 400, message: 'This QR code is invalid.' },
        expired: { status: 410, message: 'This scan token expired. Scan the person\'s QR code again.' },
        already_used: { status: 409, message: 'This scan token has already been used. Scan the person\'s QR code again.' },
        forbidden: { status: 403, message: 'You are not authorized to record attendance for this person.' },
        member_not_found: { status: 404, message: 'The person linked to this QR code is not active in this institution.' },
        holiday: { status: 409, message: 'Attendance cannot be marked on an institute holiday.' },
      };
      const response = messages[outcome] || { status: 400, message: 'Unable to process this attendance QR code.' };
      return res.status(response.status).json({
        success: response.status === 200,
        message: response.message,
        data: response.status === 200 && scannedStudentId
          ? { ...(scan || {}), student_id: scannedStudentId }
          : scan,
      });
    } catch (error) {
      logger.error({ error, instituteId, staffId }, 'Could not scan attendance QR code');
      return res.status(500).json({ success: false, message: 'Unable to record attendance from this QR code' });
    }
  },

  scanTeacherSubjectAttendanceQr: async (req: Request, res: Response) => {
    const { instituteId, staffId } = getAuth(req);
    if (!instituteId || !staffId) {
      return res.status(401).json({ success: false, message: 'A valid institution session is required' });
    }
    if (!getAttendanceAccess(req).isTeacher) {
      return res.status(403).json({ success: false, message: 'Only teachers can record their own subject attendance.' });
    }
    const parsed = teacherSubjectAttendanceQrSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, message: 'Scan your own valid teacher ID QR after selecting a batch and subject.' });
    }
    if (!isCalendarDate(parsed.data.attendance_date)) {
      return res.status(400).json({ success: false, message: 'Select a valid attendance date.' });
    }

    try {
      const cardQr = await verifyStaffAttendanceCardQrToken(parsed.data.token, instituteId);
      if (!cardQr) {
        return res.status(400).json({ success: false, message: 'This teacher ID QR code is invalid.' });
      }

      const resolvedUser = await pool.query<{ user_id: string | null }>(
        `SELECT COALESCE(sp.user_id, iu.id) AS user_id
         FROM public.institute_users iu
         LEFT JOIN public.staff_profiles sp
           ON sp.user_id = iu.id AND sp.institute_id = iu.institute_id
         WHERE iu.institute_id = $1::uuid
           AND iu.is_active = TRUE
           AND (iu.id = $2::uuid OR sp.id = $2::uuid)
         LIMIT 1`,
        [instituteId, cardQr.staffId],
      );
      if (resolvedUser.rows[0]?.user_id !== staffId) {
        return res.status(403).json({ success: false, message: 'Scan your own teacher ID QR to record your attendance.' });
      }

      const target = await getAssignedTeacherAttendanceTarget(
        instituteId,
        staffId,
        parsed.data.batch_id,
        parsed.data.subject_id,
      );
      if (!target || (parsed.data.course_id && target.courseId !== parsed.data.course_id)) {
        return res.status(403).json({ success: false, message: 'You can only record attendance for your assigned batches and subjects.' });
      }

      const todayResult = await pool.query<{ today: string }>(
        `SELECT (
           CURRENT_TIMESTAMP AT TIME ZONE COALESCE(
             (SELECT NULLIF(settings.system_wide_settings->>'timezone', '')
              FROM public.institute_system_settings settings
              WHERE settings.institute_id = $1::uuid),
             current_setting('TIMEZONE')
           )
         )::date::text AS today`,
        [instituteId],
      );
      if (parsed.data.attendance_date !== todayResult.rows[0]?.today) {
        return res.status(400).json({ success: false, message: 'Teacher QR attendance can only be recorded for today.' });
      }

      const holidayResult = await pool.query<{ is_holiday: boolean }>(
        `SELECT public.attendance_is_holiday($1::uuid, $2::date, 'students') AS is_holiday`,
        [instituteId, parsed.data.attendance_date],
      );
      if (holidayResult.rows[0]?.is_holiday) {
        return res.status(409).json({ success: false, message: 'Subject attendance cannot be recorded on an institute holiday.' });
      }

      const inserted = await pool.query<{ id: string }>(
        `INSERT INTO public.teacher_subject_attendance (
           institute_id, teacher_id, course_id, batch_id, branch_id, subject_id,
           attendance_date, status, check_in_time, marked_by
         )
         SELECT $1::uuid, $2::uuid, $3::uuid, batch.id, batch.branch_id, $5::uuid,
                $6::date, 'present', CURRENT_TIMESTAMP, $2::uuid
         FROM public.batches batch
         WHERE batch.institute_id = $1::uuid AND batch.id = $4::uuid
         ON CONFLICT (institute_id, teacher_id, attendance_date, batch_id, subject_id) DO NOTHING
         RETURNING id`,
        [
          instituteId,
          staffId,
          target.courseId,
          parsed.data.batch_id,
          parsed.data.subject_id,
          parsed.data.attendance_date,
        ],
      );
      if (!inserted.rows[0]) {
        return res.status(409).json({ success: false, message: 'Your attendance is already marked for this subject and date.' });
      }

      return res.status(201).json({
        success: true,
        message: 'Teacher subject attendance marked present.',
        data: { id: inserted.rows[0].id },
      });
    } catch (error) {
      logger.error({ error, instituteId, staffId }, 'Could not scan teacher subject attendance QR code');
      return res.status(500).json({ success: false, message: 'Unable to record your subject attendance from this QR code' });
    }
  },

  listMyTeacherSubjectAttendance: async (req: Request, res: Response) => {
    const { instituteId, staffId } = getAuth(req);
    if (!instituteId || !staffId) {
      return res.status(401).json({ success: false, message: 'A valid teacher session is required' });
    }
    if (!getAttendanceAccess(req).isTeacher) {
      return res.status(403).json({ success: false, message: 'Only teachers can view their subject attendance history.' });
    }

    try {
      const result = await pool.query<{
        id: string;
        attendance_date: string;
        status: 'present';
        check_in_time: Date | string;
        course_name: string | null;
        batch_name: string;
        subject_name: string;
      }>(
        `SELECT attendance.id,
                attendance.attendance_date::text AS attendance_date,
                attendance.status,
                attendance.check_in_time,
                course.name AS course_name,
                batch.name AS batch_name,
                subject.name AS subject_name
         FROM public.teacher_subject_attendance attendance
         JOIN public.batches batch
           ON batch.id = attendance.batch_id
          AND batch.institute_id = attendance.institute_id
         LEFT JOIN public.courses course
           ON course.id = attendance.course_id
          AND course.institute_id = attendance.institute_id
         JOIN public.subjects subject
           ON subject.id = attendance.subject_id
          AND subject.institute_id = attendance.institute_id
         WHERE attendance.institute_id = $1::uuid
           AND attendance.teacher_id = $2::uuid
         ORDER BY attendance.attendance_date DESC, attendance.check_in_time DESC
         LIMIT 50`,
        [instituteId, staffId],
      );
      return res.status(200).json({
        success: true,
        data: { history: result.rows },
      });
    } catch (error) {
      logger.error({ error, instituteId, staffId }, 'Could not load teacher subject attendance history');
      return res.status(500).json({ success: false, message: 'Unable to load your subject attendance history' });
    }
  },

  listStudentAttendance: async (req: Request, res: Response) => {
    const { instituteId, staffId } = getAuth(req);
    if (!instituteId) return res.status(401).json({ success: false, message: 'A valid institution session is required' });
    const { canManageStudentAttendance: canManageAttendance, isTeacher: isTeacherUser } = getAttendanceAccess(req);
    if (!canManageAttendance && !isTeacherUser) {
      return res.status(403).json({ success: false, message: 'Only teachers and institution admins can view the student attendance register.' });
    }
    if (isTeacherUser && !staffId) {
      return res.status(401).json({ success: false, message: 'A valid staff session is required' });
    }
    const parsed = studentRosterSchema.safeParse({
      ...req.query,
      attendance_date: typeof req.query.attendance_date === 'string' ? req.query.attendance_date : typeof req.query.date === 'string' ? req.query.date : new Date().toISOString().slice(0, 10),
    });
    if (!parsed.success) return res.status(400).json({ success: false, message: parsed.error.issues[0]?.message });

    const scope = getUserScope(req);

    try {
      if (isTeacherUser) {
        const batchId = parsed.data.batch_id;
        const subjectId = parsed.data.subject_id;
        if (!batchId || !subjectId) {
          return res.status(400).json({ success: false, message: 'Select an assigned batch and subject before loading attendance.' });
        }
        const target = await getAssignedTeacherAttendanceTarget(
          instituteId,
          staffId!,
          batchId,
          subjectId,
        );
        if (!target || (parsed.data.course_id && target.courseId !== parsed.data.course_id)) {
          return res.status(403).json({ success: false, message: 'You can only view attendance for your assigned batches and subjects.' });
        }
        const result = await pool.query<{
          holiday: boolean;
          roster: StudentAttendanceRosterRecord[];
          current_date: string;
        }>(
          `SELECT roster.*, TO_CHAR(CURRENT_DATE, 'YYYY-MM-DD') AS current_date
           FROM public.attendance_student_roster(
             $1::uuid, $2::date, $3::uuid, $4::uuid, $5::uuid, $6::uuid,
             $7::boolean, $8::uuid[], $9::boolean, $10::uuid[], $11::uuid, $12::boolean
           ) AS roster`,
          [
            instituteId,
            parsed.data.attendance_date,
            parsed.data.branch_id ?? null,
            null,
            batchId,
            subjectId,
            scope.isBranchRestricted,
            scope.branchIds,
            true,
            target.batchIds,
            staffId,
            true,
          ],
        );
        const roster = await attachAttendanceMarkerNames(
          instituteId,
          parsed.data.attendance_date,
          subjectId,
          result.rows[0]?.roster ?? [],
        );
        return res.status(200).json({
          success: true,
          data: {
            date: parsed.data.attendance_date,
            current_date: result.rows[0]?.current_date,
            holiday: result.rows[0]?.holiday ?? false,
            roster,
          },
        });
      }

      const result = await pool.query<{
        holiday: boolean;
        roster: StudentAttendanceRosterRecord[];
        current_date: string;
      }>(
        `SELECT roster.*, TO_CHAR(CURRENT_DATE, 'YYYY-MM-DD') AS current_date
         FROM public.attendance_student_roster(
           $1::uuid, $2::date, $3::uuid, $4::uuid, $5::uuid, $6::uuid,
           $7::boolean, $8::uuid[], $9::boolean, $10::uuid[], $11::uuid, $12::boolean
         ) AS roster`,
        [
          instituteId,
          parsed.data.attendance_date,
          parsed.data.branch_id ?? null,
          parsed.data.course_id ?? null,
          parsed.data.batch_id ?? null,
          parsed.data.subject_id ?? null,
          scope.isBranchRestricted,
          scope.branchIds,
          scope.isBatchRestricted,
          scope.batchIds,
          isTeacherUser ? staffId : null,
          isTeacherUser,
        ],
      );
      const roster = await attachAttendanceMarkerNames(
        instituteId,
        parsed.data.attendance_date,
        parsed.data.subject_id ?? null,
        result.rows[0]?.roster ?? [],
      );
      return res.status(200).json({
        success: true,
        data: {
          date: parsed.data.attendance_date,
          current_date: result.rows[0]?.current_date,
          holiday: result.rows[0]?.holiday ?? false,
          roster,
        },
      });
    } catch (error) {
      logger.error({ error, instituteId }, 'Could not list student attendance');
      return res.status(500).json({ success: false, message: 'Unable to load student attendance' });
    }
  },

  saveStudentAttendance: async (req: Request, res: Response) => {
    const { instituteId, staffId } = getAuth(req);
    if (!instituteId) return res.status(401).json({ success: false, message: 'A valid institution session is required' });
    const access = getAttendanceAccess(req);
    const { canManageStudentAttendance: canManageAttendance, isTeacher: isTeacherUser } = access;
    if (!canManageAttendance && !isTeacherUser) {
      return res.status(403).json({ success: false, message: 'Only teachers and institution admins can mark student attendance.' });
    }
    const parsed = studentSaveSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: parsed.error.issues[0]?.message });
    const studentIds = parsed.data.entries.map((entry) => entry.student_id);
    const uniqueStudentIds = [...new Set(studentIds)];
    if (studentIds.length !== uniqueStudentIds.length) {
      return res.status(400).json({ success: false, message: 'Each student can only be included once.' });
    }
    const scope = getUserScope(req);
    try {
      if (isTeacherUser) {
        const batchId = parsed.data.batch_id;
        const subjectId = parsed.data.subject_id;
        if (!staffId || !batchId || !subjectId) {
          return res.status(400).json({ success: false, message: 'Select an assigned batch and subject before saving attendance.' });
        }
        const target = await getAssignedTeacherAttendanceTarget(
          instituteId,
          staffId,
          batchId,
          subjectId,
        );
        if (!target || (parsed.data.course_id && target.courseId !== parsed.data.course_id)) {
          return res.status(403).json({ success: false, message: 'You can only mark attendance for your assigned batches and subjects.' });
        }
        const saveResult = await saveStudentAttendanceRegister(
          [
            instituteId,
            staffId,
            access.isInstitutionAdmin,
            true,
            scope.isBranchRestricted,
            scope.branchIds,
            true,
            target.batchIds,
            parsed.data.attendance_date,
            parsed.data.branch_id ?? null,
            target.courseId,
            batchId,
            subjectId,
          ],
          instituteId,
          parsed.data.attendance_date,
          batchId,
          subjectId,
          parsed.data.entries,
        );
        if (saveResult === 'saved') {
          return res.status(200).json({
            success: true,
            message: `Attendance saved for ${parsed.data.entries.length} students.`,
          });
        }
        const failures: Record<string, { status: number; message: string }> = {
          holiday: { status: 409, message: 'Attendance cannot be marked on an institute holiday.' },
          invalid_roster: { status: 403, message: 'Some selected students are not in your assigned batch and subject.' },
        };
        const failure = failures[saveResult || ''] || {
          status: 400,
          message: 'Unable to save attendance for this batch and subject.',
        };
        return res.status(failure.status).json({ success: false, message: failure.message });
      }

      const saveResult = await saveStudentAttendanceRegister(
        [
          instituteId,
          staffId,
          access.isInstitutionAdmin,
          isTeacherUser,
          scope.isBranchRestricted,
          scope.branchIds,
          scope.isBatchRestricted,
          scope.batchIds,
          parsed.data.attendance_date,
          parsed.data.branch_id ?? null,
          parsed.data.course_id ?? null,
          parsed.data.batch_id ?? null,
          parsed.data.subject_id ?? null,
        ],
        instituteId,
        parsed.data.attendance_date,
        parsed.data.batch_id ?? null,
        parsed.data.subject_id ?? null,
        parsed.data.entries,
      );
      if (saveResult === 'holiday') {
        return res.status(409).json({ success: false, message: 'Attendance cannot be marked on an institute holiday.' });
      }
      if (saveResult !== 'saved') {
        return res.status(isTeacherUser ? 403 : 400).json({
          success: false,
          message: isTeacherUser
            ? 'Some selected students are not in your assigned class.'
            : 'Some selected students are not active in this institution or do not match the selected class.',
        });
      }
      return res.status(200).json({ success: true, message: `Attendance saved for ${parsed.data.entries.length} students.` });
    } catch (error) {
      logger.error({ error, instituteId }, 'Could not save student attendance');
      return res.status(500).json({ success: false, message: 'Unable to save student attendance' });
    }
  },

  manualStudentDailyPunch: async (req: Request, res: Response) => {
    const { instituteId, staffId } = getAuth(req);
    if (!instituteId) return res.status(401).json({ success: false, message: 'A valid institution session is required' });
    const access = getAttendanceAccess(req);
    if (!access.canManageStudentAttendance && !access.isTeacher) {
      return res.status(403).json({ success: false, message: 'Only teachers and institution admins can record student campus punches.' });
    }
    const parsed = studentDailyPunchSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, message: parsed.error.issues[0]?.message });
    }
    if (!isCalendarDate(parsed.data.attendance_date)) {
      return res.status(400).json({
        success: false,
        message: 'Enter a valid attendance date.',
      });
    }

    const scope = getUserScope(req);
    try {
      let teacherBatchIds: string[] | null = null;
      if (access.isTeacher) {
        const { batch_id: batchId, subject_id: subjectId } = parsed.data;
        if (!staffId || !batchId || !subjectId) {
          return res.status(400).json({ success: false, message: 'Select an assigned batch and subject before recording a student punch.' });
        }
        const target = await getAssignedTeacherAttendanceTarget(instituteId, staffId, batchId, subjectId);
        if (!target || (parsed.data.course_id && target.courseId !== parsed.data.course_id)) {
          return res.status(403).json({ success: false, message: 'You can only record punches for students in your assigned batches and subjects.' });
        }
        teacherBatchIds = target.batchIds;
      }

      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const currentDate = await client.query<{ attendance_date: string }>(
          `SELECT TO_CHAR(CURRENT_DATE, 'YYYY-MM-DD') AS attendance_date`,
        );
        if (parsed.data.attendance_date !== currentDate.rows[0]?.attendance_date) {
          await client.query('ROLLBACK');
          return res.status(409).json({ success: false, message: 'Manual campus punches can only be recorded for today.' });
        }

        const rosterStudent = await client.query<{ branch_id: string | null }>(
          `SELECT student.value->>'branch_id' AS branch_id
           FROM public.attendance_student_roster(
             $1::uuid, $2::date, $3::uuid, $4::uuid, $5::uuid, $6::uuid,
             $7::boolean, $8::uuid[], $9::boolean, $10::uuid[], $11::uuid, $12::boolean
           ) AS roster
           CROSS JOIN LATERAL jsonb_array_elements(roster.roster) AS student(value)
           WHERE student.value->>'id' = $13::text
           LIMIT 1`,
          [
            instituteId,
            parsed.data.attendance_date,
            parsed.data.branch_id ?? null,
            access.isTeacher ? null : parsed.data.course_id ?? null,
            parsed.data.batch_id ?? null,
            parsed.data.subject_id ?? null,
            scope.isBranchRestricted,
            scope.branchIds,
            access.isTeacher || scope.isBatchRestricted,
            teacherBatchIds ?? scope.batchIds,
            access.isTeacher ? staffId : null,
            access.isTeacher,
            parsed.data.student_id,
          ],
        );
        if (!rosterStudent.rows[0]) {
          await client.query('ROLLBACK');
          return res.status(403).json({
            success: false,
            message: 'This student is not in the selected attendance roster or your authorized scope.',
          });
        }

        const holiday = await client.query<{ is_holiday: boolean }>(
          `SELECT public.attendance_is_holiday($1::uuid, $2::date, 'students') AS is_holiday`,
          [instituteId, parsed.data.attendance_date],
        );
        if (holiday.rows[0]?.is_holiday) {
          await client.query('ROLLBACK');
          return res.status(409).json({ success: false, message: 'Campus attendance cannot be recorded on an institute holiday.' });
        }

        await client.query(
          `SELECT pg_advisory_xact_lock(
             hashtext($1::text),
             hashtext('student:' || $2::text || ':' || $3::text)
           )`,
          [instituteId, parsed.data.student_id, parsed.data.attendance_date],
        );
        const dailyAttendance = await client.query<{
          id: string;
          check_in_time: string;
          check_out_time: string | null;
        }>(
          `SELECT id, check_in_time, check_out_time
           FROM public.student_daily_attendance
           WHERE institute_id = $1::uuid
             AND student_id = $2::uuid
             AND attendance_date = $3::date
           FOR UPDATE`,
          [instituteId, parsed.data.student_id, parsed.data.attendance_date],
        );
        const existing = dailyAttendance.rows[0];
        if (parsed.data.action === 'check_in') {
          if (existing) {
            await client.query('ROLLBACK');
            return res.status(409).json({
              success: false,
              message: existing.check_out_time
                ? 'This student has already completed campus Check-In and Check-Out today.'
                : 'This student has already checked in today.',
            });
          }
          await client.query(
            `INSERT INTO public.student_daily_attendance (
               institute_id, student_id, branch_id, attendance_date, status, check_in_time, marked_by
             )
             VALUES ($1::uuid, $2::uuid, $3::uuid, $4::date, 'present', CLOCK_TIMESTAMP(), $5::uuid)`,
            [
              instituteId,
              parsed.data.student_id,
              rosterStudent.rows[0].branch_id,
              parsed.data.attendance_date,
              staffId,
            ],
          );
        } else {
          if (!existing) {
            await client.query('ROLLBACK');
            return res.status(409).json({ success: false, message: 'Record Check-In before recording Check-Out.' });
          }
          if (existing.check_out_time) {
            await client.query('ROLLBACK');
            return res.status(409).json({ success: false, message: 'This student has already checked out today.' });
          }
          await client.query(
            `UPDATE public.student_daily_attendance
             SET check_out_time = CLOCK_TIMESTAMP(),
                 marked_by = $2::uuid,
                 updated_at = CLOCK_TIMESTAMP()
             WHERE id = $1::uuid`,
            [existing.id, staffId],
          );
        }

        await client.query('COMMIT');
        return res.status(200).json({
          success: true,
          message: parsed.data.action === 'check_in'
            ? 'Manual campus Check-In recorded.'
            : 'Manual campus Check-Out recorded.',
        });
      } catch (error) {
        try {
          await client.query('ROLLBACK');
        } catch (rollbackError) {
          logger.error({ rollbackError }, 'Could not roll back manual student campus punch');
        }
        throw error;
      } finally {
        client.release();
      }
    } catch (error) {
      logger.error({ error, instituteId, staffId }, 'Could not record manual student campus punch');
      return res.status(500).json({ success: false, message: 'Unable to record the manual campus punch.' });
    }
  },

  myAttendance: async (req: Request, res: Response) => {
    const { instituteId, staffId } = getAuth(req);
    if (!instituteId || !staffId) {
      return res.status(401).json({ success: false, message: 'A valid staff session is required' });
    }
    if (getAttendanceAccess(req).isStudent) {
      return res.status(403).json({ success: false, message: 'Use the student attendance portal to view your attendance.' });
    }
    const requestedYear = req.query.year;
    const parsedYear = requestedYear === undefined
      ? { success: true as const, data: new Date().getFullYear() }
      : calendarYearSchema.safeParse(requestedYear);
    if (!parsedYear.success) return res.status(400).json({ success: false, message: 'Invalid attendance year' });

    const category = getAttendanceAccess(req).isTeacher ? 'teacher' : 'staff';
    try {
      const result = await pool.query(
        `SELECT * FROM public.attendance_employee_history($1::uuid, $2::uuid, $3::integer, $4::text)`,
        [instituteId, staffId, parsedYear.data, category],
      );
      const attendance = result.rows;
      const summary = {
        total: attendance.length,
        present: attendance.filter((entry) => entry.status === 'present').length,
        absent: attendance.filter((entry) => entry.status === 'absent').length,
        late: attendance.filter((entry) => entry.status === 'late').length,
        leave: attendance.filter((entry) => entry.status === 'leave').length,
        half_day: attendance.filter((entry) => entry.status === 'half_day').length,
      };
      return res.status(200).json({ success: true, data: { year: parsedYear.data, category, summary, attendance } });
    } catch (error) {
      logger.error({ error, instituteId, staffId }, 'Could not load own employee attendance');
      return res.status(500).json({ success: false, message: 'Unable to load your attendance' });
    }
  },

  myLeaveHolidayCalendar: async (req: Request, res: Response) => {
    const { instituteId, staffId } = getAuth(req);
    if (!instituteId || !staffId) {
      return res.status(401).json({ success: false, message: 'A valid institution session is required' });
    }
    if (getAttendanceAccess(req).isStudent) {
      return res.status(403).json({ success: false, message: 'Use the student portal to view your calendar.' });
    }
    const parsedYear = calendarYearSchema.safeParse(req.query.year ?? new Date().getFullYear());
    if (!parsedYear.success) return res.status(400).json({ success: false, message: 'Invalid calendar year' });
    try {
      const [calendarResult, leaveTypes] = await Promise.all([
        pool.query<{ data: Record<string, unknown> }>(
          `SELECT public.attendance_employee_calendar($1::uuid, $2::uuid, $3::integer) AS data`,
          [instituteId, staffId, parsedYear.data],
        ),
        pool.query(
          `SELECT id, name, code
           FROM public.employee_leave_types
           WHERE institute_id = $1::uuid AND is_active = TRUE
           ORDER BY name`,
          [instituteId],
        ),
      ]);
      return res.status(200).json({
        success: true,
        data: { ...calendarResult.rows[0]?.data, leave_types: leaveTypes.rows },
      });
    } catch (error) {
      logger.error({ error, instituteId, staffId }, 'Could not load employee leave and holiday calendar');
      return res.status(500).json({ success: false, message: 'Unable to load your leave and holiday calendar' });
    }
  },

  listTeacherBatches: async (req: Request, res: Response) => {
    const { instituteId, staffId } = getAuth(req);
    if (!instituteId || !staffId) {
      return res.status(401).json({ success: false, message: 'A valid staff session is required' });
    }
    if (!getAttendanceAccess(req).isTeacher) {
      return res.status(403).json({ success: false, message: 'Only teachers can view their assigned classes.' });
    }
    const scope = getUserScope(req);
    try {
      const result = await pool.query(
        `SELECT * FROM public.attendance_teacher_batches($1::uuid, $2::uuid, $3::uuid[], $4::boolean, $5::uuid[])`,
        [instituteId, staffId, scope.isBatchRestricted ? scope.batchIds : [],
          scope.isBranchRestricted, scope.branchIds],
      );
      return res.status(200).json({ success: true, data: result.rows });
    } catch (error) {
      logger.error({ error, instituteId, staffId }, 'Could not load teacher assigned classes');
      return res.status(500).json({ success: false, message: 'Unable to load your assigned classes' });
    }
  },

  listEmployees: async (req: Request, res: Response) => {
    const { instituteId } = getAuth(req);
    if (!instituteId) return res.status(401).json({ success: false, message: 'A valid institution session is required' });
    if (!getAttendanceAccess(req).canManageEmployeeAttendance) {
      return res.status(403).json({ success: false, message: 'You do not have permission to manage employee attendance.' });
    }
    res.setHeader('Cache-Control', 'private, no-store');
    const categoryValue = req.params.category;
    const category = categoryValue === 'teacher' || categoryValue === 'staff'
      ? categoryValue
      : null;
    if (category === null) return res.status(404).json({ success: false, message: 'Unknown employee category' });

    const fromDate = typeof req.query.from_date === 'string' ? req.query.from_date : '';
    const toDate = typeof req.query.to_date === 'string' ? req.query.to_date : '';
    if (fromDate || toDate) {
      if (!isCalendarDate(fromDate) || !isCalendarDate(toDate)) {
        return res.status(400).json({ success: false, message: 'Both valid start and end dates are required.' });
      }
      if (fromDate > toDate) {
        return res.status(400).json({ success: false, message: 'Start date cannot be after end date.' });
      }
      const scope = getUserScope(req);
      try {
        const result = await pool.query(
          `WITH attendance_rows AS (
             SELECT 'teacher'::TEXT AS category, ta.teacher_id AS employee_id,
                    ta.attendance_date, ta.status, ta.check_in_time, ta.check_out_time,
                    ta.break_minutes, ta.working_minutes, ta.overtime_minutes, ta.remarks
             FROM public.teacher_attendance ta
             WHERE ta.institute_id = $1::uuid
               AND ta.attendance_date BETWEEN $2::date AND $3::date
             UNION ALL
             SELECT 'staff'::TEXT AS category, sa.employee_id,
                    sa.attendance_date, sa.status, sa.check_in_time, sa.check_out_time,
                    sa.break_minutes, sa.working_minutes, sa.overtime_minutes, sa.remarks
             FROM public.staff_attendance sa
             WHERE sa.institute_id = $1::uuid
               AND sa.attendance_date BETWEEN $2::date AND $3::date
           )
           SELECT TO_CHAR(attendance.attendance_date, 'YYYY-MM-DD') AS attendance_date,
                  employee.id, employee.name, employee.email, employee.phone,
                  employee.role_name, employee.designation, employee.branch_ids,
                  attendance.status AS attendance_status,
                  attendance.check_in_time, attendance.check_out_time,
                  attendance.break_minutes, attendance.working_minutes,
                  attendance.overtime_minutes, attendance.remarks
           FROM attendance_rows attendance
           JOIN public.institute_users employee
             ON employee.id = attendance.employee_id
            AND employee.institute_id = $1::uuid
           WHERE attendance.category = $4::text
             AND employee.is_active = TRUE
             AND (
               ($4::text = 'teacher'
                 AND LOWER(CONCAT_WS(' ', NULLIF(employee.role_name, ''), NULLIF(employee.designation, '')))
                     ~ '(teacher|faculty|lecturer|instructor|professor|tutor)')
               OR
               ($4::text = 'staff'
                 AND LOWER(CONCAT_WS(' ', NULLIF(employee.role_name, ''), NULLIF(employee.designation, '')))
                     !~ '(teacher|faculty|lecturer|instructor|professor|tutor)')
             )
             AND (
               NOT $5::boolean
               OR COALESCE(employee.branch_ids, '[]'::jsonb) = '[]'::jsonb
               OR EXISTS (
                 SELECT 1
                 FROM jsonb_array_elements_text(COALESCE(employee.branch_ids, '[]'::jsonb)) AS assigned(branch_id)
                 WHERE assigned.branch_id = ANY(ARRAY(SELECT UNNEST($6::uuid[])::text))
               )
             )
           ORDER BY attendance.attendance_date DESC, employee.name`,
          [instituteId, fromDate, toDate, category, scope.isBranchRestricted, scope.branchIds],
        );
        return res.status(200).json({
          success: true,
          data: { from_date: fromDate, to_date: toDate, entries: result.rows },
        });
      } catch (error) {
        logger.error({ error, instituteId, category, fromDate, toDate }, 'Could not list employee attendance history');
        return res.status(500).json({ success: false, message: 'Unable to load employee attendance history' });
      }
    }

    const attendanceDate = typeof req.query.attendance_date === 'string'
      ? req.query.attendance_date
      : new Date().toISOString().slice(0, 10);
    if (!isCalendarDate(attendanceDate)) return res.status(400).json({ success: false, message: 'Invalid attendance date' });

    const scope = getUserScope(req);
    try {
      const result = await pool.query(
        `SELECT * FROM public.attendance_employee_register($1::uuid, $2::date, $3::text, $4::boolean, $5::uuid[])`,
        [instituteId, attendanceDate, category, scope.isBranchRestricted, scope.branchIds],
      );
      return res.status(200).json({
        success: true,
        data: {
          date: attendanceDate,
          holiday: result.rows[0]?.holiday ?? false,
          employees: result.rows[0]?.employees ?? [],
        },
      });
    } catch (error) {
      logger.error({ error, instituteId, category }, 'Could not list employee attendance');
      return res.status(500).json({ success: false, message: 'Unable to load employee attendance' });
    }
  },

  listLectureAttendance: async (req: Request, res: Response) => {
    const { instituteId } = getAuth(req);
    if (!instituteId) return res.status(401).json({ success: false, message: 'A valid institution session is required' });
    if (!getAttendanceAccess(req).isInstitutionAdmin) {
      return res.status(403).json({ success: false, message: 'Only institution admins can review lecture attendance history.' });
    }

    const fromDate = typeof req.query.from_date === 'string' ? req.query.from_date : '';
    const toDate = typeof req.query.to_date === 'string' ? req.query.to_date : '';
    if (!isCalendarDate(fromDate) || !isCalendarDate(toDate)) {
      return res.status(400).json({ success: false, message: 'Both valid start and end dates are required.' });
    }
    if (fromDate > toDate) {
      return res.status(400).json({ success: false, message: 'Start date cannot be after end date.' });
    }

    const parsedFilters = lectureAttendanceFilterSchema.safeParse({
      teacher_id: req.query.teacher_id,
      course_id: req.query.course_id,
      batch_id: req.query.batch_id,
      subject_id: req.query.subject_id,
    });
    if (!parsedFilters.success) {
      return res.status(400).json({ success: false, message: 'Lecture attendance filters must be valid IDs.' });
    }

    const scope = getUserScope(req);
    try {
      const slotParams: unknown[] = [instituteId];
      let slotWhere = 'WHERE slot.institute_id = $1::uuid AND slot.is_active = TRUE';
      slotWhere += await buildBranchScopeCondition(
        pool,
        instituteId,
        scope,
        'COALESCE(slot.branch_id, batch.branch_id)',
        slotParams,
      );
      slotWhere += buildCourseDirectScopeCondition(
        scope,
        'COALESCE(slot.course_id, batch.course_id)',
        slotParams,
      );
      slotWhere += buildBatchScopeCondition(
        scope,
        'slot.batch_id',
        slotParams,
        { courseColumnExpr: 'COALESCE(slot.course_id, batch.course_id)' },
      );
      const [result, slotsResult] = await Promise.all([
        pool.query(
        `SELECT TO_CHAR(attendance.attendance_date, 'YYYY-MM-DD') AS attendance_date,
                attendance.teacher_id,
                COALESCE(teacher_profile.full_name, teacher.name) AS teacher_name,
                COALESCE(attendance.course_id, batch.course_id) AS course_id,
                course.name AS course_name,
                batch.id AS batch_id,
                batch.name AS batch_name,
                attendance.subject_id,
                subject.name AS subject_name,
                attendance.status AS attendance_status,
                attendance.check_in_time AS marked_at,
                COALESCE(marker_profile.full_name, marker.name) AS marked_by_name
         FROM public.teacher_subject_attendance attendance
         JOIN public.batches batch
           ON batch.id = attendance.batch_id
          AND batch.institute_id = attendance.institute_id
         LEFT JOIN public.courses course
           ON course.id = COALESCE(attendance.course_id, batch.course_id)
          AND course.institute_id = attendance.institute_id
         JOIN public.subjects subject
           ON subject.id = attendance.subject_id
          AND subject.institute_id = attendance.institute_id
         JOIN public.institute_users teacher
           ON teacher.id = attendance.teacher_id
          AND teacher.institute_id = attendance.institute_id
         LEFT JOIN public.staff_profiles teacher_profile
           ON teacher_profile.user_id = attendance.teacher_id
          AND teacher_profile.institute_id = attendance.institute_id
         LEFT JOIN public.institute_users marker
           ON marker.id = attendance.marked_by
          AND marker.institute_id = attendance.institute_id
         LEFT JOIN public.staff_profiles marker_profile
           ON marker_profile.user_id = attendance.marked_by
          AND marker_profile.institute_id = attendance.institute_id
         WHERE attendance.institute_id = $1::uuid
           AND attendance.attendance_date BETWEEN $2::date AND $3::date
           AND (
             NOT $4::boolean
             OR COALESCE(attendance.branch_id, batch.branch_id) = ANY($5::uuid[])
           )
           AND (NOT $6::boolean OR batch.id = ANY($7::uuid[]))
           AND (
             NOT $8::boolean
             OR COALESCE(attendance.course_id, batch.course_id) = ANY($9::uuid[])
           )
           AND ($10::uuid IS NULL OR attendance.teacher_id = $10::uuid)
           AND ($11::uuid IS NULL OR COALESCE(attendance.course_id, batch.course_id) = $11::uuid)
           AND ($12::uuid IS NULL OR batch.id = $12::uuid)
           AND ($13::uuid IS NULL OR attendance.subject_id = $13::uuid)
         ORDER BY attendance.attendance_date DESC, course.name, batch.name,
                  subject.name, teacher.name`,
        [
          instituteId,
          fromDate,
          toDate,
          scope.isBranchRestricted,
          scope.branchIds,
          scope.isBatchRestricted,
          scope.batchIds,
          scope.isCourseRestricted,
          scope.courseIds,
          parsedFilters.data.teacher_id ?? null,
          parsedFilters.data.course_id ?? null,
          parsedFilters.data.batch_id ?? null,
          parsedFilters.data.subject_id ?? null,
        ],
        ),
        pool.query(
          `SELECT slot.id AS timetable_slot_id,
                 COALESCE(slot.teacher_user_id, slot_profile.user_id) AS teacher_id,
                 COALESCE(slot_profile.full_name, slot_teacher.name) AS teacher_name,
                 COALESCE(slot.course_id, batch.course_id) AS course_id,
                 course.name AS course_name,
                 batch.id AS batch_id,
                 batch.name AS batch_name,
                 slot.subject_id,
                 subject.name AS subject_name,
                 slot.start_time AS lecture_start_time,
                 slot.end_time AS lecture_end_time
          FROM public.timetable_slots slot
          JOIN public.batches batch
            ON batch.id = slot.batch_id
           AND batch.institute_id = slot.institute_id
          LEFT JOIN public.courses course
            ON course.id = COALESCE(slot.course_id, batch.course_id)
           AND course.institute_id = slot.institute_id
          LEFT JOIN public.subjects subject
            ON subject.id = slot.subject_id
           AND subject.institute_id = slot.institute_id
          LEFT JOIN public.staff_profiles slot_profile
            ON slot_profile.id = slot.staff_id
           AND slot_profile.institute_id = slot.institute_id
          LEFT JOIN public.institute_users slot_teacher
            ON slot_teacher.id = slot.teacher_user_id
           AND slot_teacher.institute_id = slot.institute_id
          ${slotWhere}
          ORDER BY course.name, batch.name, subject.name, slot.start_time`,
          slotParams,
        ),
      ]);
      return res.status(200).json({
        success: true,
        data: { from_date: fromDate, to_date: toDate, entries: result.rows, slots: slotsResult.rows },
      });
    } catch (error) {
      logger.error({ error, instituteId, fromDate, toDate }, 'Could not list lecture attendance history');
      return res.status(500).json({ success: false, message: 'Unable to load lecture attendance history' });
    }
  },

  saveEmployeeAttendance: async (req: Request, res: Response) => {
    const { instituteId, staffId } = getAuth(req);
    if (!instituteId || !staffId) return res.status(401).json({ success: false, message: 'A valid institution session is required' });
    const requestUser = req.user as { name?: unknown } | undefined;
    const markerName = typeof requestUser?.name === 'string' ? requestUser.name.trim() : '';
    if (!markerName) {
      return res.status(401).json({ success: false, message: 'Unable to identify the user marking attendance. Please sign in again.' });
    }
    if (!getAttendanceAccess(req).canManageEmployeeAttendance) {
      return res.status(403).json({ success: false, message: 'You do not have permission to manage employee attendance.' });
    }
    const parsed = employeeSaveSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: parsed.error.issues[0]?.message });
    const employeeIds = parsed.data.entries.map((entry) => entry.employee_id);
    if (new Set(employeeIds).size !== employeeIds.length) {
      return res.status(400).json({ success: false, message: 'Each employee can only be included once.' });
    }
    const scope = getUserScope(req);
    if (scope.isBranchRestricted && parsed.data.branch_id && !scope.branchIds.includes(parsed.data.branch_id)) {
      return res.status(403).json({ success: false, message: 'You cannot mark attendance for this branch.' });
    }
    const entries = parsed.data.entries.map((entry) => {
      const calculated = calculateEmployeeMinutes(
        entry.check_in_time ?? null,
        entry.check_out_time ?? null,
        entry.break_minutes,
      );
      return {
        ...entry,
        remarks: withManualAttendanceSource(entry.remarks, markerName),
        ...calculated,
      };
    });
    try {
      const scannerRecordedEmployees = parsed.data.category === 'teacher'
        ? await pool.query<{ employee_id: string }>(
          `SELECT teacher_id AS employee_id
           FROM public.teacher_attendance
           WHERE institute_id = $1::uuid
             AND attendance_date = $2::date
             AND teacher_id = ANY($3::uuid[])
             AND remarks ILIKE $4::text`,
          [instituteId, parsed.data.attendance_date, employeeIds, `${scannerAttendanceRemark}%`],
        )
        : await pool.query<{ employee_id: string }>(
          `SELECT employee_id
           FROM public.staff_attendance
           WHERE institute_id = $1::uuid
             AND attendance_date = $2::date
             AND employee_id = ANY($3::uuid[])
             AND remarks ILIKE $4::text`,
          [instituteId, parsed.data.attendance_date, employeeIds, `${scannerAttendanceRemark}%`],
        );
      if (scannerRecordedEmployees.rowCount) {
        return res.status(409).json({
          success: false,
          message: 'Scanner-recorded attendance is locked and cannot be changed manually.',
        });
      }

      const result = await pool.query<{ result: string }>(
        `SELECT public.attendance_save_employee_register(
           $1::uuid, $2::uuid, $3::uuid, $4::text, $5::boolean,
           $6::uuid[], $7::date, $8::jsonb
         ) AS result`,
        [
          instituteId,
          staffId,
          parsed.data.branch_id ?? null,
          parsed.data.category,
          scope.isBranchRestricted,
          scope.branchIds,
          parsed.data.attendance_date,
          JSON.stringify(entries),
        ],
      );
      const outcome = result.rows[0]?.result;
      if (outcome === 'holiday') {
        return res.status(409).json({ success: false, message: 'Attendance cannot be marked on an institute holiday.' });
      }
      if (outcome === 'branch_not_found') {
        return res.status(404).json({ success: false, message: 'Selected branch was not found in this institution.' });
      }
      if (outcome !== 'saved') {
        return res.status(400).json({
          success: false,
          message: 'Some selected employees are inactive, belong to another attendance category, or are outside your branch access.',
        });
      }
      return res.status(200).json({ success: true, message: `Attendance saved for ${parsed.data.entries.length} employees.` });
    } catch (error) {
      logger.error({ error, instituteId }, 'Could not save employee attendance');
      return res.status(500).json({ success: false, message: 'Unable to save employee attendance' });
    }
  },

  listLeaves: async (req: Request, res: Response) => {
    const { instituteId } = getAuth(req);
    if (!instituteId) return res.status(401).json({ success: false, message: 'A valid institution session is required' });
    const access = getAttendanceAccess(req);
    const canViewAllLeaves = access.isInstitutionAdmin
      || (access.hasLeaveManagementPermission && !access.isTeacher && !access.isStudent);
    const canReviewStudent = access.isInstitutionAdmin || access.isTeacher;
    const canReviewStaff = access.canApproveStaffLeave;
    if (!canReviewStudent && !canReviewStaff && !canViewAllLeaves) {
      return res.status(403).json({ success: false, message: 'You are not allowed to view leave requests.' });
    }
    const requestedYear = req.query.year;
    const parsedYear = requestedYear === undefined ? null : calendarYearSchema.safeParse(requestedYear);
    if (parsedYear && !parsedYear.success) {
      return res.status(400).json({ success: false, message: 'Invalid leave calendar year' });
    }
    const yearStart = parsedYear?.success ? `${parsedYear.data}-01-01` : null;
    const nextYearStart = parsedYear?.success ? `${parsedYear.data + 1}-01-01` : null;
    try {
      if (canViewAllLeaves) {
        const result = await pool.query<{
          data: { types: unknown[]; leaves: unknown[]; staff: unknown[]; students: unknown[] };
        }>(
          `SELECT public.attendance_leave_dashboard($1::uuid, $2::date, $3::date) AS data`,
          [instituteId, yearStart, nextYearStart],
        );
        const leaveResult = await pool.query(
          `SELECT lr.id, lr.applicant_type,
                  CASE
                    WHEN lr.applicant_type = 'student' THEN 'student'
                    WHEN LOWER(COALESCE(profile.staff_type, '')) = 'teaching'
                      OR LOWER(COALESCE(employee.role_name, '')) ~ '(teacher|faculty|lecturer|instructor|professor|tutor)'
                      OR LOWER(COALESCE(employee.designation, '')) ~ '(teacher|faculty|lecturer|instructor|professor|tutor)' THEN 'teacher'
                    ELSE 'staff'
                  END AS applicant_role,
                  lr.employee_id, lr.student_id,
                  COALESCE(student.name, employee.name) AS applicant_name,
                  CASE WHEN lr.applicant_type = 'student' THEN student.student_id ELSE employee.email END AS applicant_identifier,
                  leave_type.name AS leave_type_name, reviewer.name AS reviewer_name,
                  TO_CHAR(lr.start_date, 'YYYY-MM-DD') AS start_date,
                  TO_CHAR(lr.end_date, 'YYYY-MM-DD') AS end_date,
                  lr.reason, lr.status, lr.review_remarks, lr.created_at
           FROM public.employee_leave_requests lr
           LEFT JOIN public.students student
             ON student.id = lr.student_id AND student.institute_id = lr.institute_id
           LEFT JOIN public.institute_users employee
             ON employee.id = lr.employee_id AND employee.institute_id = lr.institute_id
           LEFT JOIN public.staff_profiles profile
             ON profile.user_id = employee.id AND profile.institute_id = lr.institute_id
           JOIN public.employee_leave_types leave_type
             ON leave_type.id = lr.leave_type_id AND leave_type.institute_id = lr.institute_id
           LEFT JOIN public.institute_users reviewer
             ON reviewer.id = lr.reviewed_by AND reviewer.institute_id = lr.institute_id
           WHERE lr.institute_id = $1::uuid
             AND ($2::date IS NULL OR (lr.start_date < $3::date AND lr.end_date >= $2::date))
           ORDER BY lr.created_at DESC
           LIMIT CASE WHEN $2::date IS NULL THEN 500 ELSE NULL::INTEGER END`,
          [instituteId, yearStart, nextYearStart],
        );
        const dashboard = result.rows[0]?.data;
        return res.status(200).json({
          success: true,
          data: {
            ...dashboard,
            leaves: leaveResult.rows,
            can_review_student: access.isInstitutionAdmin,
            can_review_staff: access.canApproveStaffLeave,
            can_create_for_others: access.isInstitutionAdmin,
          },
        });
      }

      let teacherBatchIds: string[] = [];
      let teacherSubjectIds: string[] = [];
      const { staffId } = getAuth(req);
      if (canReviewStudent && access.isTeacher) {
        if (staffId) {
          const teacherScope = await getTeacherLeaveScope(req, instituteId, staffId);
          teacherBatchIds = teacherScope.batchIds;
          teacherSubjectIds = teacherScope.subjectIds;
        }
      }
      const result = await pool.query<{ leaves: unknown[] }>(
        `SELECT COALESCE(jsonb_agg(to_jsonb(l) ORDER BY l.created_at DESC), '[]'::jsonb) AS leaves
         FROM (
           SELECT lr.id, lr.applicant_type,
                  CASE
                    WHEN lr.applicant_type = 'student' THEN 'student'
                    WHEN LOWER(COALESCE(profile.staff_type, '')) = 'teaching'
                      OR LOWER(COALESCE(employee.role_name, '')) ~ '(teacher|faculty|lecturer|instructor|professor|tutor)'
                      OR LOWER(COALESCE(employee.designation, '')) ~ '(teacher|faculty|lecturer|instructor|professor|tutor)' THEN 'teacher'
                    ELSE 'staff'
                  END AS applicant_role,
                  lr.employee_id, lr.student_id,
                  COALESCE(s.name, employee.name) AS applicant_name,
                  CASE WHEN lr.applicant_type = 'student' THEN s.student_id ELSE employee.email END AS applicant_identifier,
                  lt.name AS leave_type_name, reviewer.name AS reviewer_name,
                  to_char(lr.start_date, 'YYYY-MM-DD') AS start_date,
                  to_char(lr.end_date, 'YYYY-MM-DD') AS end_date,
                  lr.reason, lr.status, lr.review_remarks, lr.created_at
           FROM public.employee_leave_requests lr
           LEFT JOIN public.students s ON s.id = lr.student_id AND s.institute_id = lr.institute_id
           LEFT JOIN public.institute_users employee ON employee.id = lr.employee_id AND employee.institute_id = lr.institute_id
           LEFT JOIN public.staff_profiles profile ON profile.user_id = employee.id AND profile.institute_id = lr.institute_id
           JOIN public.employee_leave_types lt ON lt.id = lr.leave_type_id AND lt.institute_id = lr.institute_id
           LEFT JOIN public.institute_users reviewer ON reviewer.id = lr.reviewed_by AND reviewer.institute_id = lr.institute_id
           WHERE lr.institute_id = $1::uuid
             AND ($2::date IS NULL OR (lr.start_date < $3::date AND lr.end_date >= $2::date))
             AND (
               (
                 lr.applicant_type = 'staff'
                 AND (
                   ($4::boolean AND NOT $9::boolean)
                   OR ($5::uuid IS NOT NULL AND lr.employee_id = $5::uuid)
                 )
               )
               OR (
                 lr.applicant_type = 'student'
                 AND $6::boolean
                 AND EXISTS (
                   SELECT 1
                   FROM public.student_enrollments enrollment
                   CROSS JOIN LATERAL jsonb_array_elements_text(
                     CASE
                       WHEN jsonb_typeof(COALESCE(enrollment.subject_ids, '[]'::jsonb)) = 'array'
                         THEN COALESCE(enrollment.subject_ids, '[]'::jsonb)
                       ELSE '[]'::jsonb
                     END
                   ) AS enrolled_subject(subject_id)
                   WHERE enrollment.institute_id = s.institute_id
                     AND enrollment.student_id = s.id
                     AND enrollment.batch_id = ANY($7::uuid[])
                     AND LOWER(COALESCE(enrollment.status, 'active')) = 'active'
                     AND EXISTS (
                       SELECT 1
                       FROM unnest($8::text[]) AS assigned_subject(subject_id)
                       WHERE LOWER(enrolled_subject.subject_id) = LOWER(assigned_subject.subject_id)
                     )
                 )
               )
             )
         ) l`,
        [
          instituteId,
          yearStart,
          nextYearStart,
          canReviewStaff,
          staffId,
          canReviewStudent,
          teacherBatchIds,
          teacherSubjectIds,
          access.isTeacher,
        ],
      );
      return res.status(200).json({
        success: true,
        data: {
          types: [],
          leaves: result.rows[0]?.leaves ?? [],
          staff: [],
          students: [],
          can_review_student: canReviewStudent,
          can_review_staff: canReviewStaff && (!access.isTeacher || access.hasLeaveApprovalPermission),
          can_create_for_others: false,
        },
      });
    } catch (error) {
      logger.error({ error, instituteId }, 'Could not list employee leaves');
      return res.status(500).json({ success: false, message: 'Unable to load leave requests' });
    }
  },

  createLeave: async (req: Request, res: Response) => {
    const { instituteId, staffId } = getAuth(req);
    if (!instituteId) return res.status(401).json({ success: false, message: 'A valid institution session is required' });
    const access = getAttendanceAccess(req);
    const parsed = leaveCreateSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: parsed.error.issues[0]?.message });
    if (parsed.data.end_date < parsed.data.start_date) return res.status(400).json({ success: false, message: 'End date cannot be before start date' });
    const isSelfStaffRequest = !access.isStudent
      && Boolean(staffId)
      && parsed.data.applicant_type === 'staff'
      && !parsed.data.applicant_id
      && !parsed.data.employee_id;
    if (!access.isInstitutionAdmin && !isSelfStaffRequest) {
      return res.status(403).json({ success: false, message: 'You may only submit a leave request for yourself.' });
    }
    const applicantId = isSelfStaffRequest
      ? staffId
      : parsed.data.applicant_id ?? parsed.data.employee_id;
    if (!applicantId) return res.status(400).json({ success: false, message: 'Select a student or staff member' });
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const validStartDate = await client.query<{ valid: boolean }>(
        'SELECT $1::date >= CURRENT_DATE AS valid',
        [parsed.data.start_date],
      );
      if (!validStartDate.rows[0]?.valid) {
        await client.query('ROLLBACK');
        return res.status(400).json({ success: false, message: 'Leave cannot start on a past date.' });
      }
      const inserted = await client.query<{ id: string }>(
        `SELECT * FROM public.attendance_create_leave_request(
           $1::uuid, $2::uuid, $3::text, $4::uuid, $5::uuid,
           $6::date, $7::date, $8::text, $9::text
         )`,
        [
          instituteId,
          parsed.data.branch_id ?? null,
          parsed.data.applicant_type,
          applicantId,
          parsed.data.leave_type_id,
          parsed.data.start_date,
          parsed.data.end_date,
          parsed.data.reason,
          parsed.data.supporting_document_url ?? null,
        ],
      );
      if (!inserted.rows[0]) {
        await client.query('ROLLBACK');
        return res.status(404).json({ success: false, message: 'Selected student/staff member or leave type was not found' });
      }
      await client.query(
        `SELECT public.attendance_write_audit_log($1::uuid, $2::uuid, $3::text, $4::text)`,
        [instituteId, staffId, 'create', `Leave request ${inserted.rows[0].id} created`],
      );
      await client.query('COMMIT');
      return res.status(201).json({ success: true, data: inserted.rows[0], message: 'Leave request submitted.' });
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        logger.error({ rollbackError, instituteId }, 'Could not roll back leave creation');
      }
      logger.error({ error, instituteId }, 'Could not create leave request');
      return res.status(500).json({ success: false, message: 'Unable to submit leave request' });
    } finally {
      client.release();
    }
  },

  reviewLeave: async (req: Request, res: Response) => {
    const { instituteId, staffId } = getAuth(req);
    if (!instituteId) return res.status(401).json({ success: false, message: 'A valid institution session is required' });
    if (!staffId) return res.status(401).json({ success: false, message: 'A valid staff session is required' });
    const access = getAttendanceAccess(req);
    if (!access.isInstitutionAdmin && !access.isTeacher && !access.canApproveStaffLeave) {
      return res.status(403).json({ success: false, message: 'You are not allowed to review leave requests.' });
    }
    const id = parseOptionalUuid(req.params.id);
    if (!id) return res.status(400).json({ success: false, message: 'Invalid leave request ID' });
    const parsed = leaveReviewSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, message: parsed.error.issues[0]?.message });
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      let teacherBatchIds: string[] = [];
      let teacherSubjectIds: string[] = [];
      if (!access.isInstitutionAdmin && access.isTeacher) {
        const teacherScope = await getTeacherLeaveScope(req, instituteId, staffId);
        teacherBatchIds = teacherScope.batchIds;
        teacherSubjectIds = teacherScope.subjectIds;
      }
      const requestResult = await client.query<{
        applicant_type: 'student' | 'staff';
        student_id: string | null;
        applicant_is_teacher: boolean;
      }>(
        `SELECT lr.applicant_type, lr.student_id,
                (
                  LOWER(COALESCE(profile.staff_type, '')) = 'teaching'
                  OR LOWER(COALESCE(employee.role_name, '')) ~ '(teacher|faculty|lecturer|instructor|professor|tutor)'
                  OR LOWER(COALESCE(employee.designation, '')) ~ '(teacher|faculty|lecturer|instructor|professor|tutor)'
                ) AS applicant_is_teacher
         FROM public.employee_leave_requests lr
         LEFT JOIN public.institute_users employee
           ON employee.id = lr.employee_id AND employee.institute_id = lr.institute_id
         LEFT JOIN public.staff_profiles profile
           ON profile.user_id = employee.id AND profile.institute_id = lr.institute_id
         WHERE lr.id = $1::uuid AND lr.institute_id = $2::uuid
         FOR UPDATE OF lr`,
        [id, instituteId],
      );
      const leaveRequest = requestResult.rows[0];
      if (!leaveRequest) {
        await client.query('ROLLBACK');
        return res.status(404).json({ success: false, message: 'Leave request not found' });
      }
      if (leaveRequest.applicant_type === 'student' && !access.isInstitutionAdmin) {
        if (!access.isTeacher || teacherBatchIds.length === 0) {
          await client.query('ROLLBACK');
          return res.status(403).json({ success: false, message: 'Only the student’s assigned teachers or institution admins can review this request.' });
        }
        const studentScope = await client.query<{ allowed: boolean }>(
          `SELECT EXISTS (
             SELECT 1
             FROM public.students s
             WHERE s.id = $1::uuid
               AND s.institute_id = $2::uuid
               AND (
                 EXISTS (
                   SELECT 1
                   FROM public.student_enrollments enrollment
                   CROSS JOIN LATERAL jsonb_array_elements_text(
                     CASE
                       WHEN jsonb_typeof(COALESCE(enrollment.subject_ids, '[]'::jsonb)) = 'array'
                         THEN COALESCE(enrollment.subject_ids, '[]'::jsonb)
                       ELSE '[]'::jsonb
                     END
                   ) AS enrolled_subject(subject_id)
                   WHERE enrollment.institute_id = s.institute_id
                     AND enrollment.student_id = s.id
                     AND enrollment.batch_id = ANY($3::uuid[])
                     AND LOWER(COALESCE(enrollment.status, 'active')) = 'active'
                     AND EXISTS (
                       SELECT 1
                       FROM unnest($4::text[]) AS assigned_subject(subject_id)
                       WHERE LOWER(enrolled_subject.subject_id) = LOWER(assigned_subject.subject_id)
                     )
                 )
               )
           ) AS allowed`,
          [leaveRequest.student_id, instituteId, teacherBatchIds, teacherSubjectIds],
        );
        if (!studentScope.rows[0]?.allowed) {
          await client.query('ROLLBACK');
          return res.status(403).json({ success: false, message: 'This student is not enrolled in your assigned batch and subject.' });
        }
      }
      if (
        leaveRequest.applicant_type === 'staff'
        && !access.isInstitutionAdmin
        && access.isTeacher
        && (!access.hasLeaveApprovalPermission || !leaveRequest.applicant_is_teacher)
      ) {
        await client.query('ROLLBACK');
        return res.status(403).json({ success: false, message: 'Teachers may only review teacher leave requests when granted leave approval access.' });
      }
      if (leaveRequest.applicant_type === 'staff' && !access.isInstitutionAdmin && !access.canApproveStaffLeave) {
        await client.query('ROLLBACK');
        return res.status(403).json({ success: false, message: 'Only upper management can review staff leave requests.' });
      }
      const result = await client.query<{ outcome: string; request_data: Record<string, unknown> | null }>(
        `SELECT * FROM public.attendance_review_leave_request(
           $1::uuid, $2::uuid, $3::uuid, $4::text, $5::text
         )`,
        [id, instituteId, staffId, parsed.data.status, parsed.data.review_remarks],
      );
      const review = result.rows[0];
      if (!review) {
        throw new Error('Attendance review function returned no result');
      }
      const outcome = review.outcome;
      if (outcome !== 'updated') {
        await client.query('ROLLBACK');
        if (outcome === 'not_found') {
          return res.status(404).json({ success: false, message: 'Leave request not found' });
        }
        if (outcome === 'self_review') {
          return res.status(403).json({ success: false, message: 'You cannot approve or reject your own leave request.' });
        }
        if (outcome === 'already_reviewed') {
          return res.status(409).json({ success: false, message: 'This leave request has already been reviewed.' });
        }
        throw new Error('Unexpected outcome from attendance_review_leave_request');
      }
      const requestData = review.request_data;
      if (!requestData) {
        throw new Error('Leave review function returned no updated request');
      }
      await client.query(
        `SELECT public.attendance_write_audit_log($1::uuid, $2::uuid, $3::text, $4::text)`,
        [instituteId, staffId, parsed.data.status, `Leave request ${id} ${parsed.data.status}`],
      );
      await client.query('COMMIT');
      return res.status(200).json({
        success: true,
        data: requestData,
        message: `Leave request ${parsed.data.status}.`,
      });
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        logger.error({ rollbackError, instituteId, leaveId: id }, 'Could not roll back leave review');
      }
      logger.error({ error, instituteId, leaveId: id }, 'Could not review leave request');
      return res.status(500).json({ success: false, message: 'Unable to review leave request' });
    } finally {
      client.release();
    }
  },

  reportSummary: async (req: Request, res: Response) => {
    const { instituteId } = getAuth(req);
    if (!instituteId) return res.status(401).json({ success: false, message: 'A valid institution session is required' });
    if (!getAttendanceAccess(req).isInstitutionAdmin) {
      return res.status(403).json({ success: false, message: 'Only institution admins can view attendance reports.' });
    }
    const attendanceDate = typeof req.query.attendance_date === 'string' ? req.query.attendance_date : new Date().toISOString().slice(0, 10);
    if (!date.safeParse(attendanceDate).success) return res.status(400).json({ success: false, message: 'Invalid attendance date' });
    try {
      const result = await pool.query<{ data: Record<string, unknown> }>(
        `SELECT public.attendance_report_summary($1::uuid, $2::date) AS data`,
        [instituteId, attendanceDate],
      );
      return res.status(200).json({
        success: true,
        data: result.rows[0]?.data,
      });
    } catch (error) {
      logger.error({ error, instituteId }, 'Could not load attendance report summary');
      return res.status(500).json({ success: false, message: 'Unable to load attendance report' });
    }
  },
};

export default attendanceService;
