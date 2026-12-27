"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const pino_1 = __importDefault(require("pino"));
const zod_1 = require("zod");
const db_1 = __importDefault(require("@src/db/db"));
const userScope_1 = require("@src/utils/userScope");
const attendanceAccess_1 = require("@src/utils/attendanceAccess");
const attendanceQrToken_1 = require("@src/utils/attendanceQrToken");
const ensureStaffTeacherSchema_1 = require("@src/db/ensureStaffTeacherSchema");
const studentAttendanceCardQr_1 = require("@src/utils/studentAttendanceCardQr");
const staffAttendanceCardQr_1 = require("@src/utils/staffAttendanceCardQr");
const logger = (0, pino_1.default)();
const uuid = zod_1.z.string().uuid();
const date = zod_1.z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const isCalendarDate = (value) => {
    const parsedDate = new Date(`${value}T00:00:00.000Z`);
    return date.safeParse(value).success
        && Number.isFinite(parsedDate.getTime())
        && parsedDate.toISOString().slice(0, 10) === value;
};
const calendarYearSchema = zod_1.z.coerce.number().int().min(1900).max(9998);
const studentStatuses = zod_1.z.enum(['present', 'absent', 'late', 'leave', 'excused']);
const employeeStatuses = zod_1.z.enum(['present', 'absent', 'late', 'leave', 'half_day']);
const qrTokenSchema = zod_1.z.object({
    token: zod_1.z.string().max(200).refine((token) => /^[0-9a-f]{64}$/i.test(token) ||
        (0, studentAttendanceCardQr_1.isStudentAttendanceCardQrToken)(token) ||
        (0, staffAttendanceCardQr_1.isStaffAttendanceCardQrToken)(token)),
});
const getAuth = (req) => {
    const user = req.user;
    return {
        instituteId: typeof user?.institute_id === 'string' ? user.institute_id : null,
        staffId: typeof user?.id === 'string' ? user.id : null,
    };
};
const getTeacherLeaveScope = async (req, instituteId, userId) => {
    const allocations = await (0, ensureStaffTeacherSchema_1.getTeacherEffectiveAllocations)(db_1.default, instituteId, userId, {
        isFullAdmin: false,
    });
    const batchIds = new Set(allocations.batchIds);
    const scope = (0, userScope_1.getUserScope)(req);
    if (allocations.batchIds.length === 0 && allocations.courseIds.length > 0) {
        const params = [instituteId, allocations.courseIds];
        let batchScopeSql = await (0, userScope_1.buildBranchScopeCondition)(db_1.default, instituteId, scope, 'batch.branch_id', params);
        if (scope.isBatchRestricted) {
            if (scope.batchIds.length === 0) {
                batchScopeSql += ' AND FALSE';
            }
            else {
                params.push(scope.batchIds);
                batchScopeSql += ` AND batch.id = ANY($${params.length}::uuid[])`;
            }
        }
        const courseBatches = await db_1.default.query(`SELECT batch.id
       FROM public.batches batch
       WHERE batch.institute_id = $1::uuid
         AND batch.course_id = ANY($2::uuid[])
         ${batchScopeSql}`, params);
        courseBatches.rows.forEach((batch) => batchIds.add(batch.id));
    }
    const subjectIds = await (0, ensureStaffTeacherSchema_1.getTeacherAssignedSubjectIds)(db_1.default, instituteId, userId, allocations.subjectIds);
    return {
        batchIds: Array.from(batchIds),
        subjectIds,
    };
};
const parseOptionalUuid = (value) => typeof value === 'string' && uuid.safeParse(value).success ? value : null;
const calculateEmployeeMinutes = (checkIn, checkOut, breakMinutes) => {
    if (!checkIn || !checkOut)
        return { workingMinutes: 0, overtimeMinutes: 0 };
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
const studentRosterSchema = zod_1.z.object({
    branch_id: zod_1.z.string().uuid().nullable().optional(),
    course_id: zod_1.z.string().uuid().nullable().optional(),
    batch_id: zod_1.z.string().uuid().nullable().optional(),
    subject_id: zod_1.z.string().uuid().nullable().optional(),
    timetable_slot_id: zod_1.z.string().uuid().nullable().optional(),
    attendance_date: date,
});
const studentSaveSchema = zod_1.z.object({
    branch_id: zod_1.z.string().uuid().nullable().optional(),
    course_id: zod_1.z.string().uuid().nullable().optional(),
    batch_id: zod_1.z.string().uuid().nullable().optional(),
    subject_id: zod_1.z.string().uuid().nullable().optional(),
    timetable_slot_id: zod_1.z.string().uuid().nullable().optional(),
    attendance_date: date,
    entries: zod_1.z.array(zod_1.z.object({
        student_id: zod_1.z.string().uuid(),
        status: studentStatuses,
        remarks: zod_1.z.string().trim().max(500).optional().default(''),
    })).min(1).max(500),
});
const getAssignedTeacherAttendanceTarget = async (instituteId, teacherId, batchId, subjectId) => {
    const allocations = await (0, ensureStaffTeacherSchema_1.getTeacherEffectiveAllocations)(db_1.default, instituteId, teacherId, {
        isFullAdmin: false,
    });
    if (!allocations.batchIds.includes(batchId) || !allocations.subjectIds.includes(subjectId)) {
        return null;
    }
    const result = await db_1.default.query(`SELECT b.course_id,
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
     WHERE b.institute_id = $1::uuid AND b.id = $2::uuid`, [instituteId, batchId, subjectId]);
    const batch = result.rows[0];
    if (!batch?.subject_is_assigned)
        return null;
    if (batch.course_id && !allocations.courseIds.includes(batch.course_id))
        return null;
    return { batchIds: allocations.batchIds, courseId: batch.course_id };
};
const employeeSaveSchema = zod_1.z.object({
    category: zod_1.z.enum(['teacher', 'staff']),
    branch_id: zod_1.z.string().uuid().nullable().optional(),
    attendance_date: date,
    entries: zod_1.z.array(zod_1.z.object({
        employee_id: zod_1.z.string().uuid(),
        status: employeeStatuses,
        check_in_time: zod_1.z.string().datetime({ offset: true }).nullable().optional(),
        check_out_time: zod_1.z.string().datetime({ offset: true }).nullable().optional(),
        break_minutes: zod_1.z.coerce.number().int().min(0).max(1440).optional().default(0),
        remarks: zod_1.z.string().trim().max(500).optional().default(''),
    })).min(1).max(1000),
});
const leaveCreateSchema = zod_1.z.object({
    applicant_type: zod_1.z.enum(['student', 'staff']).default('staff'),
    applicant_id: zod_1.z.string().uuid().optional(),
    employee_id: zod_1.z.string().uuid().optional(),
    leave_type_id: zod_1.z.string().uuid(),
    branch_id: zod_1.z.string().uuid().nullable().optional(),
    start_date: date,
    end_date: date,
    reason: zod_1.z.string().trim().min(1).max(2000),
    supporting_document_url: zod_1.z.string().trim().url().nullable().optional(),
});
const leaveReviewSchema = zod_1.z.object({
    status: zod_1.z.enum(['approved', 'rejected']),
    review_remarks: zod_1.z.string().trim().max(1000).optional().default(''),
});
const attendanceService = {
    issueEmployeeQrToken: async (req, res) => {
        const { instituteId, staffId } = getAuth(req);
        if (!instituteId || !staffId) {
            return res.status(401).json({ success: false, message: 'A valid employee session is required' });
        }
        if ((0, attendanceAccess_1.getAttendanceAccess)(req).isStudent) {
            return res.status(403).json({ success: false, message: 'Students must use the student portal to display their QR code.' });
        }
        try {
            const token = await (0, staffAttendanceCardQr_1.createStaffAttendanceCardQrToken)(instituteId, staffId);
            return res.status(200).json({
                success: true,
                data: { token },
            });
        }
        catch (error) {
            logger.error({ error, instituteId, staffId }, 'Could not issue employee attendance QR token');
            return res.status(500).json({ success: false, message: 'Unable to create your attendance QR code' });
        }
    },
    scanQrToken: async (req, res) => {
        const { instituteId, staffId } = getAuth(req);
        if (!instituteId || !staffId) {
            return res.status(401).json({ success: false, message: 'A valid institution session is required' });
        }
        const access = (0, attendanceAccess_1.getAttendanceAccess)(req);
        if (!access.isInstitutionAdmin && !access.isTeacher) {
            return res.status(403).json({ success: false, message: 'Only teachers and institution admins can scan attendance QR codes.' });
        }
        const parsed = qrTokenSchema.safeParse(req.body);
        if (!parsed.success) {
            return res.status(400).json({ success: false, message: 'Scan a valid attendance QR code.' });
        }
        const scope = (0, userScope_1.getUserScope)(req);
        try {
            let tokenHash;
            let isStudentQr = (0, studentAttendanceCardQr_1.isStudentAttendanceCardQrToken)(parsed.data.token);
            if ((0, studentAttendanceCardQr_1.isStudentAttendanceCardQrToken)(parsed.data.token)) {
                const cardQr = await (0, studentAttendanceCardQr_1.verifyStudentAttendanceCardQrToken)(parsed.data.token, instituteId);
                if (!cardQr) {
                    return res.status(400).json({ success: false, message: 'This student ID QR code is invalid.' });
                }
                const issuedToken = (0, attendanceQrToken_1.createAttendanceQrToken)();
                const issueResult = await db_1.default.query(`SELECT public.attendance_issue_student_qr_token(
             $1::uuid, student.applicant_id, student.application_id, $3::text
           ) AS expires_at
           FROM public.students AS student
           WHERE student.id = $2::uuid
             AND student.institute_id = $1::uuid
             AND LOWER(COALESCE(student.status, 'active')) = 'active'
           LIMIT 1`, [instituteId, cardQr.studentId, issuedToken.tokenHash]);
                if (!issueResult.rows[0]?.expires_at) {
                    return res.status(404).json({ success: false, message: 'The student linked to this ID card is not active.' });
                }
                tokenHash = issuedToken.tokenHash;
            }
            else if ((0, staffAttendanceCardQr_1.isStaffAttendanceCardQrToken)(parsed.data.token)) {
                const cardQr = await (0, staffAttendanceCardQr_1.verifyStaffAttendanceCardQrToken)(parsed.data.token, instituteId);
                if (!cardQr) {
                    return res.status(400).json({ success: false, message: 'This staff ID QR code is invalid.' });
                }
                const resolvedUser = await db_1.default.query(`SELECT COALESCE(sp.user_id, iu.id) AS user_id
           FROM public.institute_users iu
           LEFT JOIN public.staff_profiles sp
             ON sp.user_id = iu.id AND sp.institute_id = iu.institute_id
           WHERE iu.institute_id = $1::uuid
             AND (iu.id = $2::uuid OR sp.id = $2::uuid)
           LIMIT 1`, [instituteId, cardQr.staffId]);
                const employeeUserId = resolvedUser.rows[0]?.user_id;
                if (!employeeUserId) {
                    return res.status(404).json({ success: false, message: 'The user or staff linked to this ID card was not found.' });
                }
                const issuedToken = (0, attendanceQrToken_1.createAttendanceQrToken)();
                const issueResult = await db_1.default.query(`SELECT public.attendance_issue_employee_qr_token(
             $1::uuid, $2::uuid, $3::text
           ) AS expires_at`, [instituteId, employeeUserId, issuedToken.tokenHash]);
                if (!issueResult.rows[0]?.expires_at) {
                    return res.status(404).json({ success: false, message: 'The user or staff linked to this ID card is not active.' });
                }
                tokenHash = issuedToken.tokenHash;
            }
            else {
                tokenHash = (0, attendanceQrToken_1.hashAttendanceQrToken)(parsed.data.token);
            }
            if (!isStudentQr) {
                const memberResult = await db_1.default.query(`SELECT member_type
           FROM public.attendance_qr_tokens
           WHERE institute_id = $1::uuid AND token_hash = $2::text
           LIMIT 1`, [instituteId, tokenHash]);
                isStudentQr = memberResult.rows[0]?.member_type === 'student';
            }
            const scannedStudentId = isStudentQr
                ? (await db_1.default.query(`SELECT member_id
           FROM public.attendance_qr_tokens
           WHERE institute_id = $1::uuid
             AND token_hash = $2::text
             AND member_type = 'student'
           LIMIT 1`, [instituteId, tokenHash])).rows[0]?.member_id ?? null
                : null;
            const teacherBatchIds = access.isTeacher && !access.isInstitutionAdmin
                ? (await (0, ensureStaffTeacherSchema_1.getTeacherEffectiveAllocations)(db_1.default, instituteId, staffId)).batchIds
                : (scope.isBatchRestricted ? scope.batchIds : []);
            const result = await db_1.default.query(isStudentQr
                ? `SELECT public.attendance_scan_student_daily_qr(
               $1::uuid, $2::uuid, $3::boolean, $4::boolean, $5::boolean,
               $6::uuid[], $7::uuid[], $8::text
             ) AS result`
                : `SELECT public.attendance_scan_qr_token(
               $1::uuid, $2::uuid, $3::boolean, $4::boolean, $5::boolean,
               $6::uuid[], $7::uuid[], $8::text
             ) AS result`, [
                instituteId,
                staffId,
                access.isInstitutionAdmin,
                access.isTeacher,
                scope.isBranchRestricted,
                scope.branchIds,
                teacherBatchIds,
                tokenHash,
            ]);
            const scan = result.rows[0]?.result;
            const outcome = typeof scan?.outcome === 'string' ? scan.outcome : 'invalid_token';
            const personName = typeof scan?.name === 'string' ? scan.name : 'Employee';
            const status = typeof scan?.status === 'string' ? scan.status.replaceAll('_', ' ') : '';
            const messages = {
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
        }
        catch (error) {
            logger.error({ error, instituteId, staffId }, 'Could not scan attendance QR code');
            return res.status(500).json({ success: false, message: 'Unable to record attendance from this QR code' });
        }
    },
    listStudentAttendance: async (req, res) => {
        const { instituteId, staffId } = getAuth(req);
        if (!instituteId)
            return res.status(401).json({ success: false, message: 'A valid institution session is required' });
        const { canManageStudentAttendance: canManageAttendance, isTeacher: isTeacherUser } = (0, attendanceAccess_1.getAttendanceAccess)(req);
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
        if (!parsed.success)
            return res.status(400).json({ success: false, message: parsed.error.issues[0]?.message });
        const scope = (0, userScope_1.getUserScope)(req);
        try {
            if (isTeacherUser) {
                const batchId = parsed.data.batch_id;
                const subjectId = parsed.data.subject_id;
                if (!batchId || !subjectId) {
                    return res.status(400).json({ success: false, message: 'Select an assigned batch and subject before loading attendance.' });
                }
                const target = await getAssignedTeacherAttendanceTarget(instituteId, staffId, batchId, subjectId);
                if (!target || (parsed.data.course_id && target.courseId !== parsed.data.course_id)) {
                    return res.status(403).json({ success: false, message: 'You can only view attendance for your assigned batches and subjects.' });
                }
                const result = await db_1.default.query(`SELECT * FROM public.attendance_student_roster(
             $1::uuid, $2::date, $3::uuid, $4::uuid, $5::uuid, $6::uuid,
             $7::boolean, $8::uuid[], $9::boolean, $10::uuid[], $11::uuid, $12::boolean
           )`, [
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
                ]);
                return res.status(200).json({
                    success: true,
                    data: {
                        date: parsed.data.attendance_date,
                        holiday: result.rows[0]?.holiday ?? false,
                        roster: result.rows[0]?.roster ?? [],
                    },
                });
            }
            const result = await db_1.default.query(`SELECT * FROM public.attendance_student_roster(
           $1::uuid, $2::date, $3::uuid, $4::uuid, $5::uuid, $6::uuid,
           $7::boolean, $8::uuid[], $9::boolean, $10::uuid[], $11::uuid, $12::boolean
         )`, [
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
            ]);
            return res.status(200).json({
                success: true,
                data: {
                    date: parsed.data.attendance_date,
                    holiday: result.rows[0]?.holiday ?? false,
                    roster: result.rows[0]?.roster ?? [],
                },
            });
        }
        catch (error) {
            logger.error({ error, instituteId }, 'Could not list student attendance');
            return res.status(500).json({ success: false, message: 'Unable to load student attendance' });
        }
    },
    saveStudentAttendance: async (req, res) => {
        const { instituteId, staffId } = getAuth(req);
        if (!instituteId)
            return res.status(401).json({ success: false, message: 'A valid institution session is required' });
        const access = (0, attendanceAccess_1.getAttendanceAccess)(req);
        const { canManageStudentAttendance: canManageAttendance, isTeacher: isTeacherUser } = access;
        if (!canManageAttendance && !isTeacherUser) {
            return res.status(403).json({ success: false, message: 'Only teachers and institution admins can mark student attendance.' });
        }
        const parsed = studentSaveSchema.safeParse(req.body);
        if (!parsed.success)
            return res.status(400).json({ success: false, message: parsed.error.issues[0]?.message });
        const studentIds = parsed.data.entries.map((entry) => entry.student_id);
        const uniqueStudentIds = [...new Set(studentIds)];
        if (studentIds.length !== uniqueStudentIds.length) {
            return res.status(400).json({ success: false, message: 'Each student can only be included once.' });
        }
        const scope = (0, userScope_1.getUserScope)(req);
        try {
            if (isTeacherUser) {
                const batchId = parsed.data.batch_id;
                const subjectId = parsed.data.subject_id;
                if (!staffId || !batchId || !subjectId) {
                    return res.status(400).json({ success: false, message: 'Select an assigned batch and subject before saving attendance.' });
                }
                const target = await getAssignedTeacherAttendanceTarget(instituteId, staffId, batchId, subjectId);
                if (!target || (parsed.data.course_id && target.courseId !== parsed.data.course_id)) {
                    return res.status(403).json({ success: false, message: 'You can only mark attendance for your assigned batches and subjects.' });
                }
                const result = await db_1.default.query(`SELECT public.attendance_save_student_register(
             $1::uuid, $2::uuid, $3::boolean, $4::boolean, $5::boolean,
             $6::uuid[], $7::boolean, $8::uuid[], $9::date, $10::uuid,
             $11::uuid, $12::uuid, $13::uuid, $14::jsonb
           ) AS result`, [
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
                    JSON.stringify(parsed.data.entries),
                ]);
                const saveResult = result.rows[0]?.result;
                if (saveResult === 'saved') {
                    return res.status(200).json({
                        success: true,
                        message: `Attendance saved for ${parsed.data.entries.length} students.`,
                    });
                }
                const failures = {
                    holiday: { status: 409, message: 'Attendance cannot be marked on an institute holiday.' },
                    invalid_roster: { status: 403, message: 'Some selected students are not in your assigned batch and subject.' },
                };
                const failure = failures[saveResult || ''] || {
                    status: 400,
                    message: 'Unable to save attendance for this batch and subject.',
                };
                return res.status(failure.status).json({ success: false, message: failure.message });
            }
            const result = await db_1.default.query(`SELECT public.attendance_save_student_register(
           $1::uuid, $2::uuid, $3::boolean, $4::boolean, $5::boolean,
           $6::uuid[], $7::boolean, $8::uuid[], $9::date, $10::uuid,
           $11::uuid, $12::uuid, $13::uuid, $14::jsonb
         ) AS result`, [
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
                JSON.stringify(parsed.data.entries),
            ]);
            if (result.rows[0]?.result === 'holiday') {
                return res.status(409).json({ success: false, message: 'Attendance cannot be marked on an institute holiday.' });
            }
            if (result.rows[0]?.result !== 'saved') {
                return res.status(isTeacherUser ? 403 : 400).json({
                    success: false,
                    message: isTeacherUser
                        ? 'Some selected students are not in your assigned class.'
                        : 'Some selected students are not active in this institution or do not match the selected class.',
                });
            }
            return res.status(200).json({ success: true, message: `Attendance saved for ${parsed.data.entries.length} students.` });
        }
        catch (error) {
            logger.error({ error, instituteId }, 'Could not save student attendance');
            return res.status(500).json({ success: false, message: 'Unable to save student attendance' });
        }
    },
    myAttendance: async (req, res) => {
        const { instituteId, staffId } = getAuth(req);
        if (!instituteId || !staffId) {
            return res.status(401).json({ success: false, message: 'A valid staff session is required' });
        }
        if ((0, attendanceAccess_1.getAttendanceAccess)(req).isStudent) {
            return res.status(403).json({ success: false, message: 'Use the student attendance portal to view your attendance.' });
        }
        const requestedYear = req.query.year;
        const parsedYear = requestedYear === undefined
            ? { success: true, data: new Date().getFullYear() }
            : calendarYearSchema.safeParse(requestedYear);
        if (!parsedYear.success)
            return res.status(400).json({ success: false, message: 'Invalid attendance year' });
        const category = (0, attendanceAccess_1.getAttendanceAccess)(req).isTeacher ? 'teacher' : 'staff';
        try {
            const result = await db_1.default.query(`SELECT * FROM public.attendance_employee_history($1::uuid, $2::uuid, $3::integer, $4::text)`, [instituteId, staffId, parsedYear.data, category]);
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
        }
        catch (error) {
            logger.error({ error, instituteId, staffId }, 'Could not load own employee attendance');
            return res.status(500).json({ success: false, message: 'Unable to load your attendance' });
        }
    },
    myLeaveHolidayCalendar: async (req, res) => {
        const { instituteId, staffId } = getAuth(req);
        if (!instituteId || !staffId) {
            return res.status(401).json({ success: false, message: 'A valid institution session is required' });
        }
        if ((0, attendanceAccess_1.getAttendanceAccess)(req).isStudent) {
            return res.status(403).json({ success: false, message: 'Use the student portal to view your calendar.' });
        }
        const parsedYear = calendarYearSchema.safeParse(req.query.year ?? new Date().getFullYear());
        if (!parsedYear.success)
            return res.status(400).json({ success: false, message: 'Invalid calendar year' });
        try {
            const [calendarResult, leaveTypes] = await Promise.all([
                db_1.default.query(`SELECT public.attendance_employee_calendar($1::uuid, $2::uuid, $3::integer) AS data`, [instituteId, staffId, parsedYear.data]),
                db_1.default.query(`SELECT id, name, code
           FROM public.employee_leave_types
           WHERE institute_id = $1::uuid AND is_active = TRUE
           ORDER BY name`, [instituteId]),
            ]);
            return res.status(200).json({
                success: true,
                data: { ...calendarResult.rows[0]?.data, leave_types: leaveTypes.rows },
            });
        }
        catch (error) {
            logger.error({ error, instituteId, staffId }, 'Could not load employee leave and holiday calendar');
            return res.status(500).json({ success: false, message: 'Unable to load your leave and holiday calendar' });
        }
    },
    listTeacherBatches: async (req, res) => {
        const { instituteId, staffId } = getAuth(req);
        if (!instituteId || !staffId) {
            return res.status(401).json({ success: false, message: 'A valid staff session is required' });
        }
        if (!(0, attendanceAccess_1.getAttendanceAccess)(req).isTeacher) {
            return res.status(403).json({ success: false, message: 'Only teachers can view their assigned classes.' });
        }
        const scope = (0, userScope_1.getUserScope)(req);
        try {
            const result = await db_1.default.query(`SELECT * FROM public.attendance_teacher_batches($1::uuid, $2::uuid, $3::uuid[], $4::boolean, $5::uuid[])`, [instituteId, staffId, scope.isBatchRestricted ? scope.batchIds : [],
                scope.isBranchRestricted, scope.branchIds]);
            return res.status(200).json({ success: true, data: result.rows });
        }
        catch (error) {
            logger.error({ error, instituteId, staffId }, 'Could not load teacher assigned classes');
            return res.status(500).json({ success: false, message: 'Unable to load your assigned classes' });
        }
    },
    listEmployees: async (req, res) => {
        const { instituteId } = getAuth(req);
        if (!instituteId)
            return res.status(401).json({ success: false, message: 'A valid institution session is required' });
        if (!(0, attendanceAccess_1.getAttendanceAccess)(req).isInstitutionAdmin) {
            return res.status(403).json({ success: false, message: 'Only institution admins can manage employee attendance.' });
        }
        const categoryValue = req.params.category;
        const category = categoryValue === 'teacher' || categoryValue === 'staff'
            ? categoryValue
            : null;
        if (category === null)
            return res.status(404).json({ success: false, message: 'Unknown employee category' });
        const fromDate = typeof req.query.from_date === 'string' ? req.query.from_date : '';
        const toDate = typeof req.query.to_date === 'string' ? req.query.to_date : '';
        if (fromDate || toDate) {
            if (!isCalendarDate(fromDate) || !isCalendarDate(toDate)) {
                return res.status(400).json({ success: false, message: 'Both valid start and end dates are required.' });
            }
            if (fromDate > toDate) {
                return res.status(400).json({ success: false, message: 'Start date cannot be after end date.' });
            }
            const scope = (0, userScope_1.getUserScope)(req);
            try {
                const result = await db_1.default.query(`WITH attendance_rows AS (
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
                  employee.role_name, employee.designation,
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
           ORDER BY attendance.attendance_date DESC, employee.name`, [instituteId, fromDate, toDate, category, scope.isBranchRestricted, scope.branchIds]);
                return res.status(200).json({
                    success: true,
                    data: { from_date: fromDate, to_date: toDate, entries: result.rows },
                });
            }
            catch (error) {
                logger.error({ error, instituteId, category, fromDate, toDate }, 'Could not list employee attendance history');
                return res.status(500).json({ success: false, message: 'Unable to load employee attendance history' });
            }
        }
        const attendanceDate = typeof req.query.attendance_date === 'string'
            ? req.query.attendance_date
            : new Date().toISOString().slice(0, 10);
        if (!isCalendarDate(attendanceDate))
            return res.status(400).json({ success: false, message: 'Invalid attendance date' });
        const scope = (0, userScope_1.getUserScope)(req);
        try {
            const result = await db_1.default.query(`SELECT * FROM public.attendance_employee_register($1::uuid, $2::date, $3::text, $4::boolean, $5::uuid[])`, [instituteId, attendanceDate, category, scope.isBranchRestricted, scope.branchIds]);
            return res.status(200).json({
                success: true,
                data: {
                    date: attendanceDate,
                    holiday: result.rows[0]?.holiday ?? false,
                    employees: result.rows[0]?.employees ?? [],
                },
            });
        }
        catch (error) {
            logger.error({ error, instituteId, category }, 'Could not list employee attendance');
            return res.status(500).json({ success: false, message: 'Unable to load employee attendance' });
        }
    },
    listLectureAttendance: async (req, res) => {
        const { instituteId } = getAuth(req);
        if (!instituteId)
            return res.status(401).json({ success: false, message: 'A valid institution session is required' });
        if (!(0, attendanceAccess_1.getAttendanceAccess)(req).isInstitutionAdmin) {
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
        const scope = (0, userScope_1.getUserScope)(req);
        try {
            await (0, ensureStaffTeacherSchema_1.ensureStaffTeacherSchema)();
            const slotParams = [instituteId];
            let slotWhere = 'WHERE slot.institute_id = $1::uuid AND slot.is_active = TRUE';
            slotWhere += await (0, userScope_1.buildBranchScopeCondition)(db_1.default, instituteId, scope, 'COALESCE(slot.branch_id, batch.branch_id)', slotParams);
            slotWhere += (0, userScope_1.buildCourseDirectScopeCondition)(scope, 'COALESCE(slot.course_id, batch.course_id)', slotParams);
            slotWhere += (0, userScope_1.buildBatchScopeCondition)(scope, 'slot.batch_id', slotParams, { courseColumnExpr: 'COALESCE(slot.course_id, batch.course_id)' });
            const [result, slotsResult] = await Promise.all([
                db_1.default.query(`SELECT TO_CHAR(attendance.attendance_date, 'YYYY-MM-DD') AS attendance_date,
                attendance.timetable_slot_id,
                COALESCE(slot.teacher_user_id, slot_profile.user_id, attendance.marked_by) AS teacher_id,
                COALESCE(slot_profile.full_name, slot_teacher.name, marked_profile.full_name, marked_teacher.name) AS teacher_name,
                COALESCE(attendance.course_id, slot.course_id, batch.course_id) AS course_id,
                course.name AS course_name,
                batch.id AS batch_id,
                batch.name AS batch_name,
                COALESCE(attendance.subject_id, slot.subject_id) AS subject_id,
                subject.name AS subject_name,
                slot.start_time AS lecture_start_time,
                slot.end_time AS lecture_end_time,
                student.id AS student_id,
                student.name AS student_name,
                student.roll_number,
                attendance.status AS attendance_status,
                attendance.remarks AS attendance_remarks
         FROM public.student_attendance attendance
         JOIN public.timetable_slots slot
           ON slot.id = attendance.timetable_slot_id
          AND slot.institute_id = attendance.institute_id
         JOIN public.batches batch
           ON batch.id = COALESCE(attendance.batch_id, slot.batch_id)
          AND batch.institute_id = attendance.institute_id
         JOIN public.students student
           ON student.id = attendance.student_id
          AND student.institute_id = attendance.institute_id
         LEFT JOIN public.courses course
           ON course.id = COALESCE(attendance.course_id, slot.course_id, batch.course_id)
          AND course.institute_id = attendance.institute_id
         LEFT JOIN public.subjects subject
           ON subject.id = COALESCE(attendance.subject_id, slot.subject_id)
          AND subject.institute_id = attendance.institute_id
         LEFT JOIN public.staff_profiles slot_profile
           ON slot_profile.id = slot.staff_id
          AND slot_profile.institute_id = attendance.institute_id
         LEFT JOIN public.institute_users slot_teacher
           ON slot_teacher.id = slot.teacher_user_id
          AND slot_teacher.institute_id = attendance.institute_id
         LEFT JOIN public.staff_profiles marked_profile
           ON marked_profile.user_id = attendance.marked_by
          AND marked_profile.institute_id = attendance.institute_id
         LEFT JOIN public.institute_users marked_teacher
           ON marked_teacher.id = attendance.marked_by
          AND marked_teacher.institute_id = attendance.institute_id
         WHERE attendance.institute_id = $1::uuid
           AND attendance.timetable_slot_id IS NOT NULL
           AND attendance.attendance_date BETWEEN $2::date AND $3::date
           AND (
             NOT $4::boolean
             OR COALESCE(slot.branch_id, batch.branch_id, attendance.branch_id) = ANY($5::uuid[])
           )
           AND (NOT $6::boolean OR batch.id = ANY($7::uuid[]))
           AND (
             NOT $8::boolean
             OR COALESCE(attendance.course_id, slot.course_id, batch.course_id) = ANY($9::uuid[])
           )
         ORDER BY attendance.attendance_date DESC, course.name, batch.name,
                  subject.name, slot.start_time, student.name`, [
                    instituteId,
                    fromDate,
                    toDate,
                    scope.isBranchRestricted,
                    scope.branchIds,
                    scope.isBatchRestricted,
                    scope.batchIds,
                    scope.isCourseRestricted,
                    scope.courseIds,
                ]),
                db_1.default.query(`SELECT slot.id AS timetable_slot_id,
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
          ORDER BY course.name, batch.name, subject.name, slot.start_time`, slotParams),
            ]);
            return res.status(200).json({
                success: true,
                data: { from_date: fromDate, to_date: toDate, entries: result.rows, slots: slotsResult.rows },
            });
        }
        catch (error) {
            logger.error({ error, instituteId, fromDate, toDate }, 'Could not list lecture attendance history');
            return res.status(500).json({ success: false, message: 'Unable to load lecture attendance history' });
        }
    },
    saveEmployeeAttendance: async (req, res) => {
        const { instituteId, staffId } = getAuth(req);
        if (!instituteId || !staffId)
            return res.status(401).json({ success: false, message: 'A valid institution session is required' });
        if (!(0, attendanceAccess_1.getAttendanceAccess)(req).isInstitutionAdmin) {
            return res.status(403).json({ success: false, message: 'Only institution admins can manage employee attendance.' });
        }
        const parsed = employeeSaveSchema.safeParse(req.body);
        if (!parsed.success)
            return res.status(400).json({ success: false, message: parsed.error.issues[0]?.message });
        const employeeIds = parsed.data.entries.map((entry) => entry.employee_id);
        if (new Set(employeeIds).size !== employeeIds.length) {
            return res.status(400).json({ success: false, message: 'Each employee can only be included once.' });
        }
        const scope = (0, userScope_1.getUserScope)(req);
        if (scope.isBranchRestricted && parsed.data.branch_id && !scope.branchIds.includes(parsed.data.branch_id)) {
            return res.status(403).json({ success: false, message: 'You cannot mark attendance for this branch.' });
        }
        const entries = parsed.data.entries.map((entry) => {
            const calculated = calculateEmployeeMinutes(entry.check_in_time ?? null, entry.check_out_time ?? null, entry.break_minutes);
            return { ...entry, ...calculated };
        });
        try {
            const result = await db_1.default.query(`SELECT public.attendance_save_employee_register(
           $1::uuid, $2::uuid, $3::uuid, $4::text, $5::boolean,
           $6::uuid[], $7::date, $8::jsonb
         ) AS result`, [
                instituteId,
                staffId,
                parsed.data.branch_id ?? null,
                parsed.data.category,
                scope.isBranchRestricted,
                scope.branchIds,
                parsed.data.attendance_date,
                JSON.stringify(entries),
            ]);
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
        }
        catch (error) {
            logger.error({ error, instituteId }, 'Could not save employee attendance');
            return res.status(500).json({ success: false, message: 'Unable to save employee attendance' });
        }
    },
    listLeaves: async (req, res) => {
        const { instituteId } = getAuth(req);
        if (!instituteId)
            return res.status(401).json({ success: false, message: 'A valid institution session is required' });
        const access = (0, attendanceAccess_1.getAttendanceAccess)(req);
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
            await (0, ensureStaffTeacherSchema_1.ensureStaffTeacherSchema)();
            if (canViewAllLeaves) {
                const result = await db_1.default.query(`SELECT public.attendance_leave_dashboard($1::uuid, $2::date, $3::date) AS data`, [instituteId, yearStart, nextYearStart]);
                const leaveResult = await db_1.default.query(`SELECT lr.id, lr.applicant_type,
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
           LIMIT CASE WHEN $2::date IS NULL THEN 500 ELSE NULL::INTEGER END`, [instituteId, yearStart, nextYearStart]);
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
            let teacherBatchIds = [];
            let teacherSubjectIds = [];
            const { staffId } = getAuth(req);
            if (canReviewStudent && access.isTeacher) {
                if (staffId) {
                    const teacherScope = await getTeacherLeaveScope(req, instituteId, staffId);
                    teacherBatchIds = teacherScope.batchIds;
                    teacherSubjectIds = teacherScope.subjectIds;
                }
            }
            const result = await db_1.default.query(`SELECT COALESCE(jsonb_agg(to_jsonb(l) ORDER BY l.created_at DESC), '[]'::jsonb) AS leaves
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
                   ($4::boolean AND (
                     NOT $9::boolean
                     OR (
                       $10::boolean
                       AND (
                         LOWER(COALESCE(profile.staff_type, '')) = 'teaching'
                         OR LOWER(COALESCE(employee.role_name, '')) ~ '(teacher|faculty|lecturer|instructor|professor|tutor)'
                         OR LOWER(COALESCE(employee.designation, '')) ~ '(teacher|faculty|lecturer|instructor|professor|tutor)'
                       )
                     )
                   ))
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
         ) l`, [
                instituteId,
                yearStart,
                nextYearStart,
                canReviewStaff,
                staffId,
                canReviewStudent,
                teacherBatchIds,
                teacherSubjectIds,
                access.isTeacher,
                access.hasLeaveApprovalPermission,
            ]);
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
        }
        catch (error) {
            logger.error({ error, instituteId }, 'Could not list employee leaves');
            return res.status(500).json({ success: false, message: 'Unable to load leave requests' });
        }
    },
    createLeave: async (req, res) => {
        const { instituteId, staffId } = getAuth(req);
        if (!instituteId)
            return res.status(401).json({ success: false, message: 'A valid institution session is required' });
        const access = (0, attendanceAccess_1.getAttendanceAccess)(req);
        const parsed = leaveCreateSchema.safeParse(req.body);
        if (!parsed.success)
            return res.status(400).json({ success: false, message: parsed.error.issues[0]?.message });
        if (parsed.data.end_date < parsed.data.start_date)
            return res.status(400).json({ success: false, message: 'End date cannot be before start date' });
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
        if (!applicantId)
            return res.status(400).json({ success: false, message: 'Select a student or staff member' });
        const client = await db_1.default.connect();
        try {
            await client.query('BEGIN');
            const validStartDate = await client.query('SELECT $1::date >= CURRENT_DATE AS valid', [parsed.data.start_date]);
            if (!validStartDate.rows[0]?.valid) {
                await client.query('ROLLBACK');
                return res.status(400).json({ success: false, message: 'Leave cannot start on a past date.' });
            }
            const inserted = await client.query(`SELECT * FROM public.attendance_create_leave_request(
           $1::uuid, $2::uuid, $3::text, $4::uuid, $5::uuid,
           $6::date, $7::date, $8::text, $9::text
         )`, [
                instituteId,
                parsed.data.branch_id ?? null,
                parsed.data.applicant_type,
                applicantId,
                parsed.data.leave_type_id,
                parsed.data.start_date,
                parsed.data.end_date,
                parsed.data.reason,
                parsed.data.supporting_document_url ?? null,
            ]);
            if (!inserted.rows[0]) {
                await client.query('ROLLBACK');
                return res.status(404).json({ success: false, message: 'Selected student/staff member or leave type was not found' });
            }
            await client.query(`SELECT public.attendance_write_audit_log($1::uuid, $2::uuid, $3::text, $4::text)`, [instituteId, staffId, 'create', `Leave request ${inserted.rows[0].id} created`]);
            await client.query('COMMIT');
            return res.status(201).json({ success: true, data: inserted.rows[0], message: 'Leave request submitted.' });
        }
        catch (error) {
            try {
                await client.query('ROLLBACK');
            }
            catch (rollbackError) {
                logger.error({ rollbackError, instituteId }, 'Could not roll back leave creation');
            }
            logger.error({ error, instituteId }, 'Could not create leave request');
            return res.status(500).json({ success: false, message: 'Unable to submit leave request' });
        }
        finally {
            client.release();
        }
    },
    reviewLeave: async (req, res) => {
        const { instituteId, staffId } = getAuth(req);
        if (!instituteId)
            return res.status(401).json({ success: false, message: 'A valid institution session is required' });
        if (!staffId)
            return res.status(401).json({ success: false, message: 'A valid staff session is required' });
        const access = (0, attendanceAccess_1.getAttendanceAccess)(req);
        if (!access.isInstitutionAdmin && !access.isTeacher && !access.canApproveStaffLeave) {
            return res.status(403).json({ success: false, message: 'You are not allowed to review leave requests.' });
        }
        const id = parseOptionalUuid(req.params.id);
        if (!id)
            return res.status(400).json({ success: false, message: 'Invalid leave request ID' });
        const parsed = leaveReviewSchema.safeParse(req.body);
        if (!parsed.success)
            return res.status(400).json({ success: false, message: parsed.error.issues[0]?.message });
        const client = await db_1.default.connect();
        try {
            await client.query('BEGIN');
            let teacherBatchIds = [];
            let teacherSubjectIds = [];
            if (!access.isInstitutionAdmin && access.isTeacher) {
                const teacherScope = await getTeacherLeaveScope(req, instituteId, staffId);
                teacherBatchIds = teacherScope.batchIds;
                teacherSubjectIds = teacherScope.subjectIds;
            }
            const requestResult = await client.query(`SELECT lr.applicant_type, lr.student_id,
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
         FOR UPDATE OF lr`, [id, instituteId]);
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
                const studentScope = await client.query(`SELECT EXISTS (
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
           ) AS allowed`, [leaveRequest.student_id, instituteId, teacherBatchIds, teacherSubjectIds]);
                if (!studentScope.rows[0]?.allowed) {
                    await client.query('ROLLBACK');
                    return res.status(403).json({ success: false, message: 'This student is not enrolled in your assigned batch and subject.' });
                }
            }
            if (leaveRequest.applicant_type === 'staff'
                && !access.isInstitutionAdmin
                && access.isTeacher
                && (!access.hasLeaveApprovalPermission || !leaveRequest.applicant_is_teacher)) {
                await client.query('ROLLBACK');
                return res.status(403).json({ success: false, message: 'Teachers may only review teacher leave requests when granted leave approval access.' });
            }
            if (leaveRequest.applicant_type === 'staff' && !access.isInstitutionAdmin && !access.canApproveStaffLeave) {
                await client.query('ROLLBACK');
                return res.status(403).json({ success: false, message: 'Only upper management can review staff leave requests.' });
            }
            const result = await client.query(`SELECT * FROM public.attendance_review_leave_request(
           $1::uuid, $2::uuid, $3::uuid, $4::text, $5::text
         )`, [id, instituteId, staffId, parsed.data.status, parsed.data.review_remarks]);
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
            await client.query(`SELECT public.attendance_write_audit_log($1::uuid, $2::uuid, $3::text, $4::text)`, [instituteId, staffId, parsed.data.status, `Leave request ${id} ${parsed.data.status}`]);
            await client.query('COMMIT');
            return res.status(200).json({
                success: true,
                data: requestData,
                message: `Leave request ${parsed.data.status}.`,
            });
        }
        catch (error) {
            try {
                await client.query('ROLLBACK');
            }
            catch (rollbackError) {
                logger.error({ rollbackError, instituteId, leaveId: id }, 'Could not roll back leave review');
            }
            logger.error({ error, instituteId, leaveId: id }, 'Could not review leave request');
            return res.status(500).json({ success: false, message: 'Unable to review leave request' });
        }
        finally {
            client.release();
        }
    },
    reportSummary: async (req, res) => {
        const { instituteId } = getAuth(req);
        if (!instituteId)
            return res.status(401).json({ success: false, message: 'A valid institution session is required' });
        if (!(0, attendanceAccess_1.getAttendanceAccess)(req).isInstitutionAdmin) {
            return res.status(403).json({ success: false, message: 'Only institution admins can view attendance reports.' });
        }
        const attendanceDate = typeof req.query.attendance_date === 'string' ? req.query.attendance_date : new Date().toISOString().slice(0, 10);
        if (!date.safeParse(attendanceDate).success)
            return res.status(400).json({ success: false, message: 'Invalid attendance date' });
        try {
            const result = await db_1.default.query(`SELECT public.attendance_report_summary($1::uuid, $2::date) AS data`, [instituteId, attendanceDate]);
            return res.status(200).json({
                success: true,
                data: result.rows[0]?.data,
            });
        }
        catch (error) {
            logger.error({ error, instituteId }, 'Could not load attendance report summary');
            return res.status(500).json({ success: false, message: 'Unable to load attendance report' });
        }
    },
};
exports.default = attendanceService;
//# sourceMappingURL=attendanceService.js.map