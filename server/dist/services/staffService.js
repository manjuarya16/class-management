"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.staffService = void 0;
const pino_1 = __importDefault(require("pino"));
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const zod_1 = require("zod");
const db_1 = __importDefault(require("@src/db/db"));
const userScope_1 = require("@src/utils/userScope");
const permissionHelper_1 = require("@src/services/permissionHelper");
const ensureRoleHierarchySchema_1 = require("@src/db/ensureRoleHierarchySchema");
const smtpSettingsService_1 = require("@src/services/smtpSettingsService");
const studentCredentials_1 = require("@src/services/studentCredentials");
const staffAttendanceCardQr_1 = require("@src/utils/staffAttendanceCardQr");
const staffSchema_1 = require("@src/schemas/staffSchema");
const logger = (0, pino_1.default)();
const uuidSchema = zod_1.z.string().uuid();
const getInstituteId = (req) => {
    const user = req.user;
    return typeof user?.institute_id === 'string' && uuidSchema.safeParse(user.institute_id).success
        ? user.institute_id
        : null;
};
const getActor = (req) => {
    const user = req.user;
    const userId = typeof user?.id === 'string' && uuidSchema.safeParse(user.id).success ? user.id : undefined;
    const instituteId = typeof user?.institute_id === 'string' ? user.institute_id : undefined;
    const isFullAdmin = user?.is_full_admin === true || (0, permissionHelper_1.isFullAdminRole)(user?.role_name, userId, instituteId);
    return {
        userId,
        name: user?.name || user?.email || 'Administrator',
        roleId: user?.assigned_role_id || user?.role_id,
        roleName: user?.role_name,
        isFullAdmin,
    };
};
const hasStaffPermission = (req, actor, rules) => {
    if (actor.isFullAdmin)
        return true;
    const perms = req.user?.permissions;
    if (!perms)
        return false;
    return rules.some(([mod, act]) => Boolean(perms[mod]?.[act]));
};
const canViewSalaryAndBank = (req, actor) => hasStaffPermission(req, actor, [['finance', 'can_view']]);
const redactSalaryAndBankFields = (row) => ({
    ...row,
    salary_type: null,
    basic_salary: null,
    allowances: null,
    deductions: null,
    net_salary: null,
    bank_name: null,
    account_number: null,
    ifsc_code: null,
    upi_id: null,
    pan_number: null,
});
const parseUuidList = (val) => {
    if (!Array.isArray(val))
        return [];
    return Array.from(new Set(val.map((v) => String(v).trim()).filter((v) => uuidSchema.safeParse(v).success)));
};
const assertStaffTargetAccess = async (instituteId, req, actor, target, options) => {
    const isSelf = Boolean(actor.userId &&
        ((target.userId && target.userId === actor.userId) ||
            (target.staffProfileId && target.staffProfileId === actor.userId)));
    if (isSelf && options?.allowSelf) {
        return { ok: true, isSelf: true };
    }
    if (options?.requireAdminOrPermission && !hasStaffPermission(req, actor, options.requireAdminOrPermission)) {
        return { ok: false, status: 403, message: 'Permission denied: you do not have access to view this staff profile.' };
    }
    const scope = (0, userScope_1.getUserScope)(req);
    if (scope.isBranchRestricted) {
        if (scope.branchIds.length === 0) {
            return { ok: false, status: 403, message: 'Permission denied: no branch assigned.' };
        }
        const targetBranchIds = parseUuidList(target.branchIds);
        if (target.branchAccessScope === 'all' ||
            targetBranchIds.length === 0 ||
            !targetBranchIds.some((bid) => scope.branchIds.includes(bid))) {
            return { ok: false, status: 403, message: 'Permission denied: staff member is outside your assigned branches.' };
        }
    }
    if (!actor.isFullAdmin) {
        if (isSelf) {
            return { ok: false, status: 403, message: 'Permission denied: cannot modify your own staff record.' };
        }
        const hierarchyCtx = await (0, ensureRoleHierarchySchema_1.getRoleHierarchyContext)(instituteId, actor.userId, actor.roleId, actor.roleName);
        const targetRoleLower = String(target.roleName || '').trim().toLowerCase();
        const isDescendantRole = Boolean(targetRoleLower && hierarchyCtx.descendantRoleNames.includes(targetRoleLower));
        const isReportingSubordinate = Boolean(target.userId && hierarchyCtx.reportingSubordinateIds.includes(target.userId));
        if (target.userId && !isDescendantRole && !isReportingSubordinate) {
            return { ok: false, status: 403, message: 'Permission denied: target staff role is outside or above your hierarchy.' };
        }
    }
    return { ok: true, isSelf };
};
const isTeacherRoleName = (roleName) => /teacher|faculty|lecturer|instructor|professor|tutor/i.test(roleName);
const teacherPayBasisValidationMessage = (body, treatTeachingStaffAsTeacher) => {
    if (!body || typeof body !== 'object' || Array.isArray(body))
        return null;
    const payload = body;
    const roleName = typeof payload.role_name === 'string' ? payload.role_name : '';
    const isTeacher = isTeacherRoleName(roleName) || (treatTeachingStaffAsTeacher && payload.staff_type === 'teaching');
    if (!isTeacher)
        return null;
    const payBasisOptions = new Set(['monthly', 'hourly', 'per_lecture', 'per_day', 'contract']);
    if (typeof payload.salary_type !== 'string' || !payBasisOptions.has(payload.salary_type)) {
        return 'Pay basis is required for teacher roles.';
    }
    const rate = typeof payload.basic_salary === 'number' ? payload.basic_salary : Number(payload.basic_salary);
    if (!Number.isFinite(rate) || rate <= 0) {
        return 'Enter a pay rate greater than zero for teacher roles.';
    }
    return null;
};
const parseMinutes = (hhmm) => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
    if (!m)
        return 0;
    return Number(m[1]) * 60 + Number(m[2]);
};
const computeSlotHours = (startTime, endTime) => {
    const diff = parseMinutes(endTime) - parseMinutes(startTime);
    if (!Number.isFinite(diff) || diff <= 0)
        return 0;
    return Math.round((diff / 60) * 100) / 100;
};
const computeConfiguredNetSalary = (salaryType, basicSalary, allowances, deductions) => salaryType === 'monthly' || salaryType === 'contract'
    ? Math.max(0, basicSalary + allowances - deductions)
    : 0;
const resolveStaffRole = async (client, instituteId, roleId, roleName) => {
    const validRoleId = roleId && uuidSchema.safeParse(roleId).success ? roleId : null;
    const res = await client.query(`SELECT public.fn_stf_resolve_role($1::uuid, $2::uuid, $3::text) AS fn_stf_resolve_role`, [instituteId, validRoleId, roleName]);
    return res.rows[0]?.fn_stf_resolve_role ?? null;
};
const generateNextEmployeeId = async (client, instituteId, staffType) => {
    const res = await client.query(`SELECT public.fn_stf_generate_next_employee_id($1::uuid, $2::text) AS fn_stf_generate_next_employee_id`, [instituteId, staffType]);
    return res.rows[0].fn_stf_generate_next_employee_id;
};
exports.staffService = {
    getNextEmployeeId: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        let client;
        try {
            const staffType = String(req.query.staff_type || 'teaching');
            client = await db_1.default.connect();
            const nextId = await generateNextEmployeeId(client, instituteId, staffType);
            res.json({ success: true, data: { employee_id: nextId } });
        }
        catch (err) {
            logger.error({ err }, 'Failed generating employee ID');
            res.status(500).json({ success: false, message: 'Failed to generate Employee ID' });
        }
        finally {
            client?.release();
        }
    },
    uploadPhoto: async (req, res) => {
        if (!req.file) {
            res.status(400).json({ success: false, message: 'Please attach an image file.' });
            return;
        }
        res.json({
            success: true,
            data: {
                photo_url: `/uploads/staff_photos/${req.file.filename}`,
                file_name: req.file.originalname,
            },
        });
    },
    listStaff: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        let client;
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            const actor = getActor(req);
            const staffTypeFilter = typeof req.query.staff_type === 'string' ? req.query.staff_type.trim() : '';
            const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';
            const departmentFilter = typeof req.query.department === 'string' ? req.query.department.trim() : '';
            const branchFilter = typeof req.query.branch_id === 'string' && uuidSchema.safeParse(req.query.branch_id).success
                ? req.query.branch_id
                : null;
            let descendantRoleNames = [];
            let subordinateIds = [];
            if (!actor.isFullAdmin) {
                const hierarchyCtx = await (0, ensureRoleHierarchySchema_1.getRoleHierarchyContext)(instituteId, actor.userId, actor.roleId, actor.roleName);
                descendantRoleNames = hierarchyCtx.descendantRoleNames;
                subordinateIds = hierarchyCtx.reportingSubordinateIds;
            }
            client = await db_1.default.connect();
            const result = await client.query(`SELECT public.fn_stf_list_staff(
          $1::uuid, $2::text, $3::text, $4::text, $5::text, $6::boolean, $7::text[], $8::boolean, $9::uuid, $10::text[], $11::uuid[]
        ) AS fn_stf_list_staff`, [
                instituteId,
                staffTypeFilter,
                statusFilter,
                departmentFilter,
                branchFilter,
                scope.isBranchRestricted,
                scope.branchIds,
                actor.isFullAdmin,
                actor.userId || null,
                descendantRoleNames,
                subordinateIds,
            ]);
            const data = result.rows[0]?.fn_stf_list_staff ?? { staff: [], slots: [], batches: [] };
            const showSalary = canViewSalaryAndBank(req, actor);
            const enriched = await Promise.all(data.staff.map(async (row) => {
                const assignedCourseIds = parseUuidList(row.course_ids);
                const assignedSubjectIds = parseUuidList(row.subject_ids);
                const assignedBatchIds = new Set(parseUuidList(row.batch_ids));
                if (row.user_id) {
                    for (const b of data.batches) {
                        if (b.teacher_id === row.user_id)
                            assignedBatchIds.add(b.id);
                    }
                }
                const mySlots = data.slots.filter((sl) => sl.staff_id === row.id || (row.user_id && sl.teacher_user_id === row.user_id));
                const weeklyHours = mySlots.reduce((acc, sl) => acc + computeSlotHours(sl.start_time, sl.end_time), 0);
                const maxWeekly = Number(row.max_weekly_hours || 24);
                const utilizationPct = maxWeekly > 0 ? Math.round((weeklyHours / maxWeekly) * 100) : 0;
                const attendanceQrToken = await (0, staffAttendanceCardQr_1.createStaffAttendanceCardQrToken)(instituteId, String(row.user_id || row.id));
                const baseRow = showSalary ? row : redactSalaryAndBankFields(row);
                return {
                    ...baseRow,
                    attendance_qr_token: attendanceQrToken,
                    course_ids: assignedCourseIds,
                    subject_ids: assignedSubjectIds,
                    batch_ids: Array.from(assignedBatchIds),
                    branch_ids: parseUuidList(row.branch_ids),
                    workload: {
                        weekly_hours: Math.round(weeklyHours * 100) / 100,
                        max_weekly_hours: maxWeekly,
                        utilization_pct: utilizationPct,
                        weekly_slots: mySlots.length,
                        assigned_batches_count: assignedBatchIds.size,
                        assigned_courses_count: assignedCourseIds.length,
                        assigned_subjects_count: assignedSubjectIds.length,
                    },
                };
            }));
            res.json({ success: true, data: enriched });
        }
        catch (err) {
            logger.error({ err }, 'Error listing staff');
            res.status(500).json({ success: false, message: 'Failed to fetch staff profiles' });
        }
        finally {
            client?.release();
        }
    },
    getStaffById: async (req, res) => {
        const instituteId = getInstituteId(req);
        const staffId = String(req.params.id || '');
        if (!instituteId || !uuidSchema.safeParse(staffId).success) {
            res.status(400).json({ success: false, message: 'Invalid staff ID' });
            return;
        }
        let client;
        try {
            const actor = getActor(req);
            const showSalary = canViewSalaryAndBank(req, actor);
            client = await db_1.default.connect();
            const resData = await client.query(`SELECT public.fn_stf_get_staff_by_id($1::uuid, $2::uuid) AS fn_stf_get_staff_by_id`, [instituteId, staffId]);
            const payload = resData.rows[0]?.fn_stf_get_staff_by_id;
            if (!payload?.staff) {
                const uRow = payload?.user_only;
                if (!uRow) {
                    res.status(404).json({ success: false, message: 'Staff profile not found' });
                    return;
                }
                const access = await assertStaffTargetAccess(instituteId, req, actor, {
                    staffProfileId: uRow.id,
                    userId: uRow.user_id,
                    branchIds: uRow.branch_ids,
                    branchAccessScope: uRow.branch_access_scope,
                    roleName: uRow.user_role_name,
                }, { allowSelf: true, requireAdminOrPermission: [['users_roles', 'can_view'], ['batches', 'can_view']] });
                if (!access.ok) {
                    res.status(access.status || 403).json({ success: false, message: access.message || 'Permission denied' });
                    return;
                }
                const isTeach = /teacher|faculty|lecturer|instructor|professor|tutor/i.test(String(uRow.user_role_name || ''));
                const userOnlyPayload = {
                    ...uRow,
                    employee_id: `USR-${String(uRow.id).slice(0, 6).toUpperCase()}`,
                    staff_type: isTeach ? 'teaching' : 'non_teaching',
                    employment_type: 'full_time',
                    employment_status: uRow.user_account_status === 'active' ? 'active' : 'inactive',
                    total_experience_years: 0,
                    qualifications: [],
                    experiences: [],
                    course_ids: [],
                    subject_ids: [],
                    batch_ids: parseUuidList(uRow.batch_ids),
                    branch_ids: parseUuidList(uRow.branch_ids),
                    max_weekly_hours: 24,
                    salary_type: 'monthly',
                    basic_salary: 0,
                    allowances: 0,
                    deductions: 0,
                    net_salary: 0,
                    assigned_courses: [],
                    assigned_subjects: [],
                    assigned_batches: [],
                    assigned_branches: [],
                    documents: [],
                    history: [],
                    timetable_slots: [],
                    workload: {
                        weekly_hours: 0,
                        max_weekly_hours: 24,
                        utilization_pct: 0,
                        weekly_slots: 0,
                        assigned_batches_count: parseUuidList(uRow.batch_ids).length,
                        assigned_courses_count: 0,
                        assigned_subjects_count: 0,
                    },
                };
                res.json({
                    success: true,
                    data: showSalary ? userOnlyPayload : redactSalaryAndBankFields(userOnlyPayload),
                });
                return;
            }
            const row = payload.staff;
            const access = await assertStaffTargetAccess(instituteId, req, actor, {
                staffProfileId: row.id,
                userId: row.user_id,
                branchIds: row.branch_ids,
                branchAccessScope: row.branch_access_scope,
                roleName: row.user_role_name,
            }, { allowSelf: true, requireAdminOrPermission: [['users_roles', 'can_view'], ['batches', 'can_view']] });
            if (!access.ok) {
                res.status(access.status || 403).json({ success: false, message: access.message || 'Permission denied' });
                return;
            }
            const courseIds = parseUuidList(row.course_ids);
            const subjectIds = parseUuidList(row.subject_ids);
            const batchIds = parseUuidList(row.batch_ids);
            const branchIds = parseUuidList(row.branch_ids);
            const weeklySlots = (payload.timetable_slots || []).filter((slot) => !slot.class_date);
            const weeklyHours = weeklySlots.reduce((acc, sl) => acc + computeSlotHours(String(sl.start_time), String(sl.end_time)), 0);
            const maxWeekly = Number(row.max_weekly_hours || 24);
            res.json({
                success: true,
                data: {
                    ...(showSalary ? row : redactSalaryAndBankFields(row)),
                    course_ids: courseIds,
                    subject_ids: subjectIds,
                    batch_ids: batchIds,
                    branch_ids: branchIds,
                    assigned_courses: payload.assigned_courses || [],
                    assigned_subjects: payload.assigned_subjects || [],
                    assigned_batches: payload.assigned_batches || [],
                    assigned_branches: payload.assigned_branches || [],
                    documents: payload.documents || [],
                    history: payload.history || [],
                    timetable_slots: payload.timetable_slots || [],
                    workload: {
                        weekly_hours: Math.round(weeklyHours * 100) / 100,
                        max_weekly_hours: maxWeekly,
                        utilization_pct: maxWeekly > 0 ? Math.round((weeklyHours / maxWeekly) * 100) : 0,
                        weekly_slots: weeklySlots.length,
                        assigned_batches_count: (payload.assigned_batches || []).length,
                        assigned_courses_count: (payload.assigned_courses || []).length,
                        assigned_subjects_count: (payload.assigned_subjects || []).length,
                    },
                },
            });
        }
        catch (err) {
            logger.error({ err }, 'Error loading staff details');
            res.status(500).json({ success: false, message: 'Failed to load staff details' });
        }
        finally {
            client?.release();
        }
    },
    createStaff: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        const parse = staffSchema_1.staffInputSchema.safeParse(req.body);
        if (!parse.success) {
            const firstIssue = parse.error.issues[0];
            res.status(400).json({
                success: false,
                message: firstIssue ? `${firstIssue.path.join('.') || 'field'}: ${firstIssue.message}` : 'Validation error',
            });
            return;
        }
        const payBasisError = teacherPayBasisValidationMessage(req.body, true);
        if (payBasisError) {
            res.status(400).json({ success: false, message: payBasisError });
            return;
        }
        const data = parse.data;
        const actor = getActor(req);
        let client;
        try {
            client = await db_1.default.connect();
            const employeeId = data.employee_id.trim() || (await generateNextEmployeeId(client, instituteId, data.staff_type));
            const dupEmp = await client.query(`SELECT public.fn_stf_check_duplicate_emp_id($1::uuid, $2::text, NULL, NULL) AS fn_stf_check_duplicate_emp_id`, [instituteId, employeeId]);
            if (dupEmp.rows[0]?.fn_stf_check_duplicate_emp_id) {
                res.status(400).json({ success: false, message: `Employee ID "${employeeId}" already exists.` });
                return;
            }
            if (data.create_login_account && !data.email) {
                res.status(400).json({ success: false, message: 'Email address is required to create a login account.' });
                return;
            }
            const courseIds = parseUuidList(data.course_ids);
            const subjectIds = parseUuidList(data.subject_ids);
            const batchIds = parseUuidList(data.batch_ids);
            const branchIds = parseUuidList(data.branch_ids);
            const requestedRoleName = data.role_name?.trim() || (data.staff_type === 'teaching' ? 'Teacher' : 'Receptionist');
            const assignedRole = await resolveStaffRole(client, instituteId, data.role_id, requestedRoleName);
            if (data.role_id && !assignedRole) {
                res.status(400).json({ success: false, message: 'Selected role does not belong to this institution.' });
                return;
            }
            if (data.create_login_account && !assignedRole) {
                res.status(400).json({
                    success: false,
                    message: 'Select a specific role before enabling this staff login.',
                });
                return;
            }
            const effectiveRoleId = assignedRole?.id || null;
            const effectiveRoleName = assignedRole?.name || requestedRoleName;
            const netSalary = computeConfiguredNetSalary(data.salary_type, Number(data.basic_salary), Number(data.allowances), Number(data.deductions));
            const actorScope = (0, userScope_1.getUserScope)(req);
            if (actorScope.isBranchRestricted) {
                if (actorScope.branchIds.length === 0 ||
                    data.branch_access_scope === 'all' ||
                    branchIds.length === 0 ||
                    branchIds.some((bid) => !actorScope.branchIds.includes(bid))) {
                    res.status(403).json({
                        success: false,
                        message: 'Permission denied: you cannot create staff outside your assigned branches.',
                    });
                    return;
                }
            }
            if (!actor.isFullAdmin && (data.create_login_account || data.role_name?.trim())) {
                const hierarchyCtx = await (0, ensureRoleHierarchySchema_1.getRoleHierarchyContext)(instituteId, actor.userId, actor.roleId, actor.roleName);
                if (!effectiveRoleId || !hierarchyCtx.descendantRoleIds.includes(effectiveRoleId)) {
                    res.status(403).json({
                        success: false,
                        message: 'Permission denied: you cannot assign a role outside or above your hierarchy.',
                    });
                    return;
                }
            }
            const userStatus = data.employment_status === 'active' || data.employment_status === 'probation' ? 'active' : 'inactive';
            let linkedUserId = data.existing_user_id || null;
            const rawPassword = data.password?.trim() || 'Password@123';
            const effectiveBranchScope = data.branch_access_scope === 'all' ? 'all' : 'assigned_branches';
            const effectiveBatchScope = data.batch_access_scope === 'all' ? 'all' : 'assigned_batches';
            if (data.create_login_account && data.email) {
                if (!linkedUserId) {
                    const emailRes = await client.query(`SELECT public.fn_stf_find_user_by_email($1::uuid, $2::text) AS fn_stf_find_user_by_email`, [instituteId, data.email]);
                    linkedUserId = emailRes.rows[0]?.fn_stf_find_user_by_email ?? null;
                }
                if (!linkedUserId) {
                    if (actorScope.isBranchRestricted && (effectiveBranchScope === 'all' || branchIds.some((bid) => !actorScope.branchIds.includes(bid)))) {
                        res.status(403).json({ success: false, message: 'Permission denied: you cannot grant branch access beyond your own.' });
                        return;
                    }
                    if (actorScope.isCourseRestricted && courseIds.some((cid) => !actorScope.courseIds.includes(cid))) {
                        res.status(403).json({ success: false, message: 'Permission denied: you cannot grant course access beyond your own.' });
                        return;
                    }
                    if (actorScope.isBatchRestricted && (effectiveBatchScope === 'all' || batchIds.some((bid) => !actorScope.batchIds.includes(bid)))) {
                        res.status(403).json({ success: false, message: 'Permission denied: you cannot grant batch access beyond your own.' });
                        return;
                    }
                }
            }
            const passwordHash = data.create_login_account && data.email && !linkedUserId
                ? await bcryptjs_1.default.hash(rawPassword, 10)
                : null;
            const showSalary = canViewSalaryAndBank(req, actor);
            await client.query('BEGIN');
            let created;
            let createdNewLogin = false;
            try {
                const resCreate = await client.query(`SELECT public.fn_stf_create_staff(
            $1::uuid, $2::uuid, $3::boolean, $4::text, $5::text, $6::uuid, $7::text, $8::text, $9::text,
            $10::text, $11::text, $12::text, $13::text, $14::text, $15::text, $16::text, $17::text, $18::text,
            $19::text, $20::text, $21::text, $22::text, $23::text, $24::text, $25::text, $26::text, $27::text,
            $28::text, $29::text, $30::numeric, $31::jsonb, $32::jsonb, $33::uuid[], $34::uuid[], $35::uuid[], $36::uuid[],
            $37::numeric, $38::text, $39::numeric, $40::numeric, $41::numeric, $42::numeric,
            $43::text, $44::text, $45::text, $46::text, $47::text, $48::text, $49::uuid, $50::text
          ) AS fn_stf_create_staff`, [
                    instituteId,
                    linkedUserId,
                    Boolean(data.create_login_account && data.email),
                    passwordHash,
                    effectiveRoleName,
                    effectiveRoleId,
                    userStatus,
                    effectiveBranchScope,
                    effectiveBatchScope,
                    employeeId,
                    data.staff_type,
                    data.full_name,
                    data.email || null,
                    data.phone || null,
                    data.alternate_phone || null,
                    data.gender || null,
                    data.date_of_birth || '',
                    data.blood_group || null,
                    data.photo_url || null,
                    data.current_address || null,
                    data.permanent_address || null,
                    data.emergency_contact_name || null,
                    data.emergency_contact_phone || null,
                    data.department || null,
                    data.designation || null,
                    data.employment_type,
                    data.employment_status,
                    data.joining_date || '',
                    data.leaving_date || '',
                    data.total_experience_years,
                    JSON.stringify(data.qualifications || []),
                    JSON.stringify(data.experiences || []),
                    courseIds,
                    subjectIds,
                    batchIds,
                    branchIds,
                    data.max_weekly_hours,
                    showSalary ? data.salary_type : 'monthly',
                    showSalary ? data.basic_salary : 0,
                    showSalary ? data.allowances : 0,
                    showSalary ? data.deductions : 0,
                    showSalary ? netSalary : 0,
                    showSalary ? (data.bank_name || null) : null,
                    showSalary ? (data.account_number || null) : null,
                    showSalary ? (data.ifsc_code || null) : null,
                    showSalary ? (data.upi_id || null) : null,
                    showSalary ? (data.pan_number || null) : null,
                    data.notes || null,
                    actor.userId || null,
                    actor.name,
                ]);
                created = resCreate.rows[0].fn_stf_create_staff.staff;
                createdNewLogin = resCreate.rows[0].fn_stf_create_staff.created_new_login;
                await client.query('COMMIT');
            }
            catch (txErr) {
                await client.query('ROLLBACK').catch(() => undefined);
                throw txErr;
            }
            let emailSent = false;
            if (createdNewLogin && data.email) {
                try {
                    const instRes = await client.query(`SELECT public.fn_ur_get_institution_for_email($1::uuid) AS fn_ur_get_institution_for_email`, [instituteId]);
                    const inst = instRes.rows[0]?.fn_ur_get_institution_for_email;
                    if (inst) {
                        const effectiveRole = data.role_name || 'Teacher';
                        const loginUrl = (0, studentCredentials_1.getStaffLoginUrl)(req, inst.slug, effectiveRole);
                        await (0, smtpSettingsService_1.sendUserCredentialsEmail)(instituteId, data.email, {
                            name: data.full_name,
                            institutionName: inst.name,
                            roleName: effectiveRole,
                            designation: data.designation || null,
                            email: data.email,
                            password: rawPassword,
                            loginUrl,
                            intro: `Welcome to ${inst.name}. Your staff & portal account (${employeeId}) has been created.`,
                        });
                        emailSent = true;
                    }
                }
                catch (emailErr) {
                    logger.warn({ err: emailErr }, 'Could not send staff credentials email');
                }
            }
            res.status(201).json({
                success: true,
                data: { ...created, emailSent },
                message: emailSent
                    ? `Staff profile registered and credentials emailed to ${data.email}`
                    : 'Staff profile registered successfully',
            });
        }
        catch (err) {
            logger.error({ err }, 'Error creating staff profile');
            res.status(500).json({ success: false, message: 'Failed to create staff profile' });
        }
        finally {
            client?.release();
        }
    },
    updateStaff: async (req, res) => {
        const instituteId = getInstituteId(req);
        const staffId = String(req.params.id || '');
        if (!instituteId || !uuidSchema.safeParse(staffId).success) {
            res.status(400).json({ success: false, message: 'Invalid staff ID' });
            return;
        }
        const parse = staffSchema_1.staffInputSchema.safeParse(req.body);
        if (!parse.success) {
            const firstIssue = parse.error.issues[0];
            res.status(400).json({
                success: false,
                message: firstIssue ? `${firstIssue.path.join('.') || 'field'}: ${firstIssue.message}` : 'Validation error',
            });
            return;
        }
        const payBasisError = teacherPayBasisValidationMessage(req.body, true);
        if (payBasisError) {
            res.status(400).json({ success: false, message: payBasisError });
            return;
        }
        const data = parse.data;
        const actor = getActor(req);
        let client;
        try {
            client = await db_1.default.connect();
            const prevRes = await client.query(`SELECT public.fn_stf_get_staff_for_update($1::uuid, $2::uuid) AS fn_stf_get_staff_for_update`, [instituteId, staffId]);
            const prev = prevRes.rows[0]?.fn_stf_get_staff_for_update;
            if (!prev) {
                res.status(404).json({ success: false, message: 'Staff profile not found' });
                return;
            }
            const existingAccess = await assertStaffTargetAccess(instituteId, req, actor, {
                staffProfileId: prev.id,
                userId: prev.user_id,
                branchIds: prev.branch_ids,
                branchAccessScope: prev.user_branch_access_scope,
                roleName: prev.user_role_name,
            });
            if (!existingAccess.ok) {
                res.status(existingAccess.status || 403).json({
                    success: false,
                    message: existingAccess.message || 'Permission denied for this staff member.',
                });
                return;
            }
            const updateScope = (0, userScope_1.getUserScope)(req);
            const nextBranchIds = parseUuidList(data.branch_ids);
            if (updateScope.isBranchRestricted && nextBranchIds.some((bid) => !updateScope.branchIds.includes(bid))) {
                res.status(403).json({
                    success: false,
                    message: 'Permission denied: you cannot assign branches outside your own scope.',
                });
                return;
            }
            const employeeId = data.employee_id.trim() || prev.employee_id;
            const dupEmp = await client.query(`SELECT public.fn_stf_check_duplicate_emp_id($1::uuid, $2::text, $3::uuid, NULL) AS fn_stf_check_duplicate_emp_id`, [instituteId, employeeId, staffId]);
            if (dupEmp.rows[0]?.fn_stf_check_duplicate_emp_id) {
                res.status(400).json({ success: false, message: `Employee ID "${employeeId}" is already assigned to another staff member.` });
                return;
            }
            const courseIds = parseUuidList(data.course_ids);
            const subjectIds = parseUuidList(data.subject_ids);
            const batchIds = parseUuidList(data.batch_ids);
            const branchIds = parseUuidList(data.branch_ids);
            const canEditSalary = canViewSalaryAndBank(req, actor);
            const netSalary = canEditSalary
                ? Math.max(0, Number(data.basic_salary) + Number(data.allowances) - Number(data.deductions))
                : Number(prev.net_salary ?? 0);
            const userStatus = data.employment_status === 'active' || data.employment_status === 'probation' ? 'active' : 'inactive';
            const requestedRoleName = data.role_name?.trim() || (data.staff_type === 'teaching' ? 'Teacher' : 'Receptionist');
            const assignedRole = await resolveStaffRole(client, instituteId, data.role_id, requestedRoleName);
            if (data.role_id && !assignedRole) {
                res.status(400).json({ success: false, message: 'Selected role does not belong to this institution.' });
                return;
            }
            if (data.create_login_account && !assignedRole) {
                res.status(400).json({
                    success: false,
                    message: 'Select a specific role before enabling this staff login.',
                });
                return;
            }
            const effectiveRoleId = assignedRole?.id || null;
            const effectiveRoleName = assignedRole?.name || requestedRoleName;
            if (!actor.isFullAdmin && data.create_login_account) {
                const hierarchyCtx = await (0, ensureRoleHierarchySchema_1.getRoleHierarchyContext)(instituteId, actor.userId, actor.roleId, actor.roleName);
                if (!effectiveRoleId || !hierarchyCtx.descendantRoleIds.includes(effectiveRoleId)) {
                    res.status(403).json({
                        success: false,
                        message: 'Permission denied: you cannot assign a role outside or above your hierarchy.',
                    });
                    return;
                }
            }
            const linkedUserId = prev.user_id || data.existing_user_id || null;
            const effectiveBranchScope = data.branch_access_scope === 'all' ? 'all' : 'assigned_branches';
            const effectiveBatchScope = data.batch_access_scope === 'all' ? 'all' : 'assigned_batches';
            if (data.create_login_account && data.email && !linkedUserId) {
                if (updateScope.isBranchRestricted && (effectiveBranchScope === 'all' || branchIds.some((bid) => !updateScope.branchIds.includes(bid)))) {
                    res.status(403).json({ success: false, message: 'Permission denied: you cannot grant branch access beyond your own.' });
                    return;
                }
                if (updateScope.isCourseRestricted && courseIds.some((cid) => !updateScope.courseIds.includes(cid))) {
                    res.status(403).json({ success: false, message: 'Permission denied: you cannot grant course access beyond your own.' });
                    return;
                }
                if (updateScope.isBatchRestricted && (effectiveBatchScope === 'all' || batchIds.some((bid) => !updateScope.batchIds.includes(bid)))) {
                    res.status(403).json({ success: false, message: 'Permission denied: you cannot grant batch access beyond your own.' });
                    return;
                }
            }
            const passwordHash = data.create_login_account && data.email && !linkedUserId
                ? await bcryptjs_1.default.hash(data.password?.trim() || 'Password@123', 10)
                : null;
            const historyEvents = [];
            if (prev.employment_status !== data.employment_status) {
                historyEvents.push({
                    type: 'status_changed',
                    title: `Employment status changed from ${prev.employment_status} to ${data.employment_status}`,
                    details: { from: prev.employment_status, to: data.employment_status, leaving_date: data.leaving_date || null },
                });
            }
            if (Number(prev.net_salary) !== netSalary || prev.salary_type !== data.salary_type) {
                historyEvents.push({
                    type: 'salary_updated',
                    title: `Salary structure updated (Net: INR ${netSalary.toFixed(2)})`,
                    details: { previous_net: Number(prev.net_salary), new_net: netSalary, salary_type: data.salary_type },
                });
            }
            const prevAllocKey = JSON.stringify({
                c: parseUuidList(prev.course_ids).sort(),
                s: parseUuidList(prev.subject_ids).sort(),
                b: parseUuidList(prev.batch_ids).sort(),
            });
            const nextAllocKey = JSON.stringify({
                c: [...courseIds].sort(),
                s: [...subjectIds].sort(),
                b: [...batchIds].sort(),
            });
            if (prevAllocKey !== nextAllocKey) {
                historyEvents.push({
                    type: 'allocation_changed',
                    title: `Updated academic allocations (${courseIds.length} courses, ${subjectIds.length} subjects, ${batchIds.length} batches)`,
                    details: { course_ids: courseIds, subject_ids: subjectIds, batch_ids: batchIds },
                });
            }
            if (historyEvents.length === 0) {
                historyEvents.push({
                    type: 'profile_updated',
                    title: 'Updated staff profile details',
                    details: { department: data.department, designation: data.designation },
                });
            }
            await client.query('BEGIN');
            let updatedRow;
            try {
                const updRes = await client.query(`SELECT public.fn_stf_update_staff(
            $1::uuid, $2::uuid, $3::uuid, $4::boolean, $5::text, $6::text, $7::uuid, $8::text, $9::text, $10::text,
            $11::text, $12::text, $13::text, $14::text, $15::text, $16::text, $17::text, $18::text, $19::text,
            $20::text, $21::text, $22::text, $23::text, $24::text, $25::text, $26::text, $27::text, $28::text,
            $29::text, $30::text, $31::numeric, $32::jsonb, $33::jsonb, $34::uuid[], $35::uuid[], $36::uuid[], $37::uuid[],
            $38::numeric, $39::text, $40::numeric, $41::numeric, $42::numeric, $43::numeric,
            $44::text, $45::text, $46::text, $47::text, $48::text, $49::text, $50::jsonb, $51::uuid, $52::text
          ) AS fn_stf_update_staff`, [
                    instituteId,
                    staffId,
                    linkedUserId,
                    Boolean(data.create_login_account && data.email),
                    passwordHash,
                    effectiveRoleName,
                    effectiveRoleId,
                    userStatus,
                    effectiveBranchScope,
                    effectiveBatchScope,
                    employeeId,
                    data.staff_type,
                    data.full_name,
                    data.email || null,
                    data.phone || null,
                    data.alternate_phone || null,
                    data.gender || null,
                    data.date_of_birth || '',
                    data.blood_group || null,
                    data.photo_url ?? prev.photo_url,
                    data.current_address || null,
                    data.permanent_address || null,
                    data.emergency_contact_name || null,
                    data.emergency_contact_phone || null,
                    data.department || null,
                    data.designation || null,
                    data.employment_type,
                    data.employment_status,
                    data.joining_date || '',
                    data.leaving_date || '',
                    data.total_experience_years,
                    JSON.stringify(data.qualifications || []),
                    JSON.stringify(data.experiences || []),
                    courseIds,
                    subjectIds,
                    batchIds,
                    branchIds,
                    data.max_weekly_hours,
                    canEditSalary ? data.salary_type : prev.salary_type,
                    canEditSalary ? data.basic_salary : prev.basic_salary,
                    canEditSalary ? data.allowances : prev.allowances,
                    canEditSalary ? data.deductions : prev.deductions,
                    netSalary,
                    canEditSalary ? (data.bank_name || null) : prev.bank_name,
                    canEditSalary ? (data.account_number || null) : prev.account_number,
                    canEditSalary ? (data.ifsc_code || null) : prev.ifsc_code,
                    canEditSalary ? (data.upi_id || null) : prev.upi_id,
                    canEditSalary ? (data.pan_number || null) : prev.pan_number,
                    data.notes || null,
                    JSON.stringify(historyEvents),
                    actor.userId || null,
                    actor.name,
                ]);
                updatedRow = updRes.rows[0].fn_stf_update_staff;
                await client.query('COMMIT');
            }
            catch (txErr) {
                await client.query('ROLLBACK').catch(() => undefined);
                throw txErr;
            }
            res.json({ success: true, data: updatedRow, message: 'Staff profile updated successfully' });
        }
        catch (err) {
            logger.error({ err }, 'Error updating staff profile');
            res.status(500).json({ success: false, message: 'Failed to update staff profile' });
        }
        finally {
            client?.release();
        }
    },
    updateStaffStatus: async (req, res) => {
        const instituteId = getInstituteId(req);
        const staffId = String(req.params.id || '');
        if (!instituteId || !uuidSchema.safeParse(staffId).success) {
            res.status(400).json({ success: false, message: 'Invalid staff ID' });
            return;
        }
        const parse = staffSchema_1.updateStaffStatusSchema.safeParse(req.body);
        if (!parse.success) {
            res.status(400).json({ success: false, message: 'Invalid employment status payload' });
            return;
        }
        const actor = getActor(req);
        let client;
        try {
            client = await db_1.default.connect();
            const existingRes = await client.query(`SELECT public.fn_stf_get_staff_for_update($1::uuid, $2::uuid) AS fn_stf_get_staff_for_update`, [instituteId, staffId]);
            const existing = existingRes.rows[0]?.fn_stf_get_staff_for_update;
            if (!existing) {
                res.status(404).json({ success: false, message: 'Staff profile not found' });
                return;
            }
            const statusAccess = await assertStaffTargetAccess(instituteId, req, actor, {
                staffProfileId: existing.id,
                userId: existing.user_id,
                branchIds: existing.branch_ids,
                branchAccessScope: existing.user_branch_access_scope,
                roleName: existing.user_role_name,
            });
            if (!statusAccess.ok) {
                res.status(statusAccess.status || 403).json({
                    success: false,
                    message: statusAccess.message || 'Permission denied for this staff member.',
                });
                return;
            }
            const { employment_status, leaving_date, reason } = parse.data;
            await client.query('BEGIN');
            try {
                await client.query(`SELECT public.fn_stf_update_staff_status(
            $1::uuid, $2::uuid, $3::uuid, $4::text, $5::text, $6::text, $7::text, $8::uuid, $9::text
          )`, [
                    instituteId,
                    staffId,
                    existing.user_id,
                    existing.employment_status,
                    employment_status,
                    leaving_date || '',
                    reason,
                    actor.userId || null,
                    actor.name,
                ]);
                await client.query('COMMIT');
            }
            catch (txErr) {
                await client.query('ROLLBACK').catch(() => undefined);
                throw txErr;
            }
            res.json({ success: true, message: 'Employment status updated successfully' });
        }
        catch (err) {
            logger.error({ err }, 'Error updating staff status');
            res.status(500).json({ success: false, message: 'Failed to update staff status' });
        }
        finally {
            client?.release();
        }
    },
    deleteStaff: async (req, res) => {
        const instituteId = getInstituteId(req);
        const targetId = String(req.params.id || '');
        if (!instituteId || !uuidSchema.safeParse(targetId).success) {
            res.status(400).json({ success: false, message: 'Invalid staff ID' });
            return;
        }
        const actor = getActor(req);
        let client;
        try {
            client = await db_1.default.connect();
            const ctxRes = await client.query(`SELECT public.fn_stf_get_delete_context($1::uuid, $2::uuid) AS fn_stf_get_delete_context`, [instituteId, targetId]);
            const ctx = ctxRes.rows[0]?.fn_stf_get_delete_context;
            const linkedUserId = ctx?.staff?.user_id || (!ctx?.staff ? targetId : null);
            if (ctx?.staff) {
                const delAccess = await assertStaffTargetAccess(instituteId, req, actor, {
                    staffProfileId: ctx.staff.id,
                    userId: ctx.staff.user_id,
                    branchIds: ctx.staff.branch_ids,
                    branchAccessScope: ctx.staff.user_branch_access_scope,
                    roleName: ctx.staff.user_role_name,
                });
                if (!delAccess.ok) {
                    res.status(delAccess.status || 403).json({
                        success: false,
                        message: delAccess.message || 'Permission denied for this staff member.',
                    });
                    return;
                }
            }
            else if (ctx?.user) {
                const delAccess = await assertStaffTargetAccess(instituteId, req, actor, {
                    userId: ctx.user.id,
                    branchIds: ctx.user.branch_ids,
                    branchAccessScope: ctx.user.branch_access_scope,
                    roleName: ctx.user.role_name,
                });
                if (!delAccess.ok) {
                    res.status(delAccess.status || 403).json({
                        success: false,
                        message: delAccess.message || 'Permission denied for this staff member.',
                    });
                    return;
                }
            }
            await client.query('BEGIN');
            let deleted = false;
            try {
                const delRes = await client.query(`SELECT public.fn_stf_delete_staff($1::uuid, $2::uuid, $3::uuid) AS fn_stf_delete_staff`, [instituteId, ctx?.staff?.id ?? null, linkedUserId]);
                deleted = Boolean(delRes.rows[0]?.fn_stf_delete_staff);
                if (!deleted) {
                    await client.query('ROLLBACK');
                    res.status(404).json({ success: false, message: 'Staff profile not found' });
                    return;
                }
                await client.query('COMMIT');
            }
            catch (txErr) {
                await client.query('ROLLBACK').catch(() => undefined);
                throw txErr;
            }
            res.json({ success: true, message: 'Teacher / Staff record removed from both directory and users.' });
        }
        catch (err) {
            logger.error({ err }, 'Error deleting staff profile');
            res.status(500).json({ success: false, message: 'Failed to delete staff profile' });
        }
        finally {
            client?.release();
        }
    },
    getStaffByUserId: async (req, res) => {
        const instituteId = getInstituteId(req);
        const userId = String(req.params.userId || '');
        if (!instituteId || !uuidSchema.safeParse(userId).success) {
            res.status(400).json({ success: false, message: 'Invalid user ID' });
            return;
        }
        let client;
        try {
            const actor = getActor(req);
            const showSalary = canViewSalaryAndBank(req, actor);
            client = await db_1.default.connect();
            const resData = await client.query(`SELECT public.fn_stf_get_staff_by_user_id($1::uuid, $2::uuid) AS fn_stf_get_staff_by_user_id`, [instituteId, userId]);
            const payload = resData.rows[0]?.fn_stf_get_staff_by_user_id;
            if (!payload?.staff) {
                if (payload?.user) {
                    const uAccess = await assertStaffTargetAccess(instituteId, req, actor, {
                        userId: payload.user.id,
                        branchIds: payload.user.branch_ids,
                        branchAccessScope: payload.user.branch_access_scope,
                        roleName: payload.user.role_name,
                    }, { allowSelf: true, requireAdminOrPermission: [['users_roles', 'can_view'], ['batches', 'can_view']] });
                    if (!uAccess.ok) {
                        res.status(uAccess.status || 403).json({ success: false, message: uAccess.message || 'Permission denied' });
                        return;
                    }
                }
                res.json({ success: true, data: null });
                return;
            }
            const spRow = payload.staff;
            const byUserAccess = await assertStaffTargetAccess(instituteId, req, actor, {
                staffProfileId: spRow.id,
                userId: spRow.user_id,
                branchIds: spRow.branch_ids ?? spRow.user_branch_ids,
                branchAccessScope: spRow.user_branch_access_scope,
                roleName: spRow.user_role_name,
            }, { allowSelf: true, requireAdminOrPermission: [['users_roles', 'can_view'], ['batches', 'can_view']] });
            if (!byUserAccess.ok) {
                res.status(byUserAccess.status || 403).json({ success: false, message: byUserAccess.message || 'Permission denied' });
                return;
            }
            res.json({
                success: true,
                data: {
                    ...(showSalary ? spRow : redactSalaryAndBankFields(spRow)),
                    course_ids: parseUuidList(spRow.course_ids),
                    subject_ids: parseUuidList(spRow.subject_ids),
                    batch_ids: parseUuidList(spRow.batch_ids),
                    branch_ids: parseUuidList(spRow.branch_ids),
                    documents: payload.documents || [],
                },
            });
        }
        catch (err) {
            logger.error({ err }, 'Error fetching staff profile by user');
            res.status(500).json({ success: false, message: 'Failed to fetch linked staff profile' });
        }
        finally {
            client?.release();
        }
    },
    upsertStaffByUserId: async (req, res) => {
        const instituteId = getInstituteId(req);
        const userId = String(req.params.userId || '');
        if (!instituteId || !uuidSchema.safeParse(userId).success) {
            res.status(400).json({ success: false, message: 'Invalid user ID' });
            return;
        }
        const parse = staffSchema_1.staffInputSchema.safeParse(req.body);
        if (!parse.success) {
            const firstIssue = parse.error.issues[0];
            res.status(400).json({
                success: false,
                message: firstIssue ? `${firstIssue.path.join('.') || 'field'}: ${firstIssue.message}` : 'Validation error',
            });
            return;
        }
        const payBasisError = teacherPayBasisValidationMessage(req.body, false);
        if (payBasisError) {
            res.status(400).json({ success: false, message: payBasisError });
            return;
        }
        const data = parse.data;
        const actor = getActor(req);
        let client;
        try {
            client = await db_1.default.connect();
            const ctxRes = await client.query(`SELECT public.fn_stf_get_user_and_staff_for_upsert($1::uuid, $2::uuid) AS fn_stf_get_user_and_staff_for_upsert`, [instituteId, userId]);
            const ctx = ctxRes.rows[0]?.fn_stf_get_user_and_staff_for_upsert;
            if (!ctx?.user) {
                res.status(404).json({ success: false, message: 'User account not found' });
                return;
            }
            const upsertAccess = await assertStaffTargetAccess(instituteId, req, actor, {
                userId: ctx.user.id,
                branchIds: ctx.user.branch_ids,
                branchAccessScope: ctx.user.branch_access_scope,
                roleName: ctx.user.role_name,
            });
            if (!upsertAccess.ok) {
                res.status(upsertAccess.status || 403).json({
                    success: false,
                    message: upsertAccess.message || 'Permission denied for this user.',
                });
                return;
            }
            const prev = ctx.staff;
            const employeeId = data.employee_id.trim() || prev?.employee_id || (await generateNextEmployeeId(client, instituteId, data.staff_type));
            const dupEmp = await client.query(`SELECT public.fn_stf_check_duplicate_emp_id($1::uuid, $2::text, NULL, $3::uuid) AS fn_stf_check_duplicate_emp_id`, [instituteId, employeeId, userId]);
            if (dupEmp.rows[0]?.fn_stf_check_duplicate_emp_id) {
                res.status(400).json({ success: false, message: `Employee ID "${employeeId}" is already in use.` });
                return;
            }
            const courseIds = parseUuidList(data.course_ids);
            const subjectIds = parseUuidList(data.subject_ids);
            const batchIds = parseUuidList(data.batch_ids);
            const branchIds = parseUuidList(data.branch_ids);
            const upsertScope = (0, userScope_1.getUserScope)(req);
            if (upsertScope.isBranchRestricted && branchIds.some((bid) => !upsertScope.branchIds.includes(bid))) {
                res.status(403).json({
                    success: false,
                    message: 'Permission denied: you cannot assign branches outside your own scope.',
                });
                return;
            }
            const canEditSalary = canViewSalaryAndBank(req, actor);
            const netSalary = Math.max(0, Number(data.basic_salary) + Number(data.allowances) - Number(data.deductions));
            await client.query('BEGIN');
            let savedRow;
            try {
                const resUpsert = await client.query(`SELECT public.fn_stf_upsert_staff_by_user_id(
            $1::uuid, $2::uuid, $3::uuid, $4::text, $5::text, $6::text, $7::text, $8::text, $9::text,
            $10::text, $11::text, $12::text, $13::text, $14::text, $15::text, $16::text, $17::text,
            $18::text, $19::text, $20::text, $21::text, $22::text, $23::text, $24::numeric,
            $25::jsonb, $26::jsonb, $27::uuid[], $28::uuid[], $29::uuid[], $30::uuid[],
            $31::numeric, $32::text, $33::numeric, $34::numeric, $35::numeric, $36::numeric,
            $37::text, $38::text, $39::text, $40::text, $41::text, $42::text, $43::uuid, $44::text
          ) AS fn_stf_upsert_staff_by_user_id`, [
                    instituteId,
                    userId,
                    prev?.id || null,
                    employeeId,
                    data.staff_type,
                    data.full_name,
                    data.email || null,
                    data.phone || null,
                    data.alternate_phone || null,
                    data.gender || null,
                    data.date_of_birth || '',
                    data.blood_group || null,
                    data.photo_url || null,
                    data.current_address || null,
                    data.permanent_address || null,
                    data.emergency_contact_name || null,
                    data.emergency_contact_phone || null,
                    data.department || null,
                    data.designation || null,
                    data.employment_type,
                    data.employment_status,
                    data.joining_date || '',
                    data.leaving_date || '',
                    data.total_experience_years,
                    JSON.stringify(data.qualifications || []),
                    JSON.stringify(data.experiences || []),
                    courseIds,
                    subjectIds,
                    batchIds,
                    branchIds,
                    data.max_weekly_hours,
                    prev ? (canEditSalary ? data.salary_type : prev.salary_type) : data.salary_type,
                    prev ? (canEditSalary ? data.basic_salary : prev.basic_salary) : data.basic_salary,
                    prev ? (canEditSalary ? data.allowances : prev.allowances) : data.allowances,
                    prev ? (canEditSalary ? data.deductions : prev.deductions) : data.deductions,
                    prev ? (canEditSalary ? netSalary : prev.net_salary) : netSalary,
                    prev ? (canEditSalary ? (data.bank_name || null) : prev.bank_name) : (data.bank_name || null),
                    prev ? (canEditSalary ? (data.account_number || null) : prev.account_number) : (data.account_number || null),
                    prev ? (canEditSalary ? (data.ifsc_code || null) : prev.ifsc_code) : (data.ifsc_code || null),
                    prev ? (canEditSalary ? (data.upi_id || null) : prev.upi_id) : (data.upi_id || null),
                    prev ? (canEditSalary ? (data.pan_number || null) : prev.pan_number) : (data.pan_number || null),
                    data.notes || null,
                    actor.userId || null,
                    actor.name,
                ]);
                savedRow = resUpsert.rows[0].fn_stf_upsert_staff_by_user_id;
                await client.query('COMMIT');
            }
            catch (txErr) {
                await client.query('ROLLBACK').catch(() => undefined);
                throw txErr;
            }
            res.json({ success: true, data: savedRow, message: 'Staff profile synchronized successfully' });
        }
        catch (err) {
            logger.error({ err }, 'Error syncing staff profile for user');
            res.status(500).json({ success: false, message: 'Failed to sync staff profile' });
        }
        finally {
            client?.release();
        }
    },
    uploadDocument: async (req, res) => {
        const instituteId = getInstituteId(req);
        const staffId = String(req.params.id || '');
        if (!instituteId || !uuidSchema.safeParse(staffId).success) {
            res.status(400).json({ success: false, message: 'Invalid staff ID' });
            return;
        }
        if (!req.file) {
            res.status(400).json({ success: false, message: 'Please attach a document file.' });
            return;
        }
        const actor = getActor(req);
        let client;
        try {
            client = await db_1.default.connect();
            const spRes = await client.query(`SELECT public.fn_stf_get_qr_context($1::uuid, $2::uuid) AS fn_stf_get_qr_context`, [instituteId, staffId]);
            const targetStaff = spRes.rows[0]?.fn_stf_get_qr_context;
            if (!targetStaff) {
                res.status(404).json({ success: false, message: 'Staff profile not found' });
                return;
            }
            const docAccess = await assertStaffTargetAccess(instituteId, req, actor, {
                staffProfileId: targetStaff.id,
                userId: targetStaff.user_id,
                branchIds: targetStaff.branch_ids,
                branchAccessScope: targetStaff.user_branch_access_scope,
                roleName: targetStaff.user_role_name,
            });
            if (!docAccess.ok) {
                res.status(docAccess.status || 403).json({
                    success: false,
                    message: docAccess.message || 'Permission denied for this staff member.',
                });
                return;
            }
            const documentType = String(req.body?.document_type || 'other').trim().slice(0, 60);
            const title = String(req.body?.title || req.file.originalname).trim().slice(0, 180);
            const fileUrl = `/uploads/staff_documents/${req.file.filename}`;
            const insRes = await client.query(`SELECT public.fn_stf_insert_document(
          $1::uuid, $2::uuid, $3::text, $4::text, $5::text, $6::text, $7::text, $8::bigint, $9::uuid, $10::text
        ) AS fn_stf_insert_document`, [
                instituteId,
                staffId,
                documentType,
                title,
                req.file.originalname,
                fileUrl,
                req.file.mimetype,
                req.file.size,
                actor.userId || null,
                actor.name,
            ]);
            res.status(201).json({
                success: true,
                data: insRes.rows[0].fn_stf_insert_document,
                message: 'Document uploaded successfully',
            });
        }
        catch (err) {
            logger.error({ err }, 'Error uploading staff document');
            res.status(500).json({ success: false, message: 'Failed to upload staff document' });
        }
        finally {
            client?.release();
        }
    },
    deleteDocument: async (req, res) => {
        const instituteId = getInstituteId(req);
        const staffId = String(req.params.id || '');
        const docId = String(req.params.docId || '');
        if (!instituteId || !uuidSchema.safeParse(staffId).success || !uuidSchema.safeParse(docId).success) {
            res.status(400).json({ success: false, message: 'Invalid ID' });
            return;
        }
        let client;
        try {
            const actor = getActor(req);
            client = await db_1.default.connect();
            const spRes = await client.query(`SELECT public.fn_stf_get_qr_context($1::uuid, $2::uuid) AS fn_stf_get_qr_context`, [instituteId, staffId]);
            const spRow = spRes.rows[0]?.fn_stf_get_qr_context;
            if (spRow) {
                const docAccess = await assertStaffTargetAccess(instituteId, req, actor, {
                    staffProfileId: spRow.id,
                    userId: spRow.user_id,
                    branchIds: spRow.branch_ids,
                    branchAccessScope: spRow.user_branch_access_scope,
                    roleName: spRow.user_role_name,
                });
                if (!docAccess.ok) {
                    res.status(docAccess.status || 403).json({
                        success: false,
                        message: docAccess.message || 'Permission denied for this staff member.',
                    });
                    return;
                }
            }
            const delRes = await client.query(`SELECT public.fn_stf_delete_document($1::uuid, $2::uuid, $3::uuid) AS fn_stf_delete_document`, [instituteId, staffId, docId]);
            if (!delRes.rows[0]?.fn_stf_delete_document) {
                res.status(404).json({ success: false, message: 'Document not found' });
                return;
            }
            res.json({ success: true, message: 'Document deleted successfully' });
        }
        catch (err) {
            logger.error({ err }, 'Error deleting staff document');
            res.status(500).json({ success: false, message: 'Failed to delete document' });
        }
        finally {
            client?.release();
        }
    },
    listTimetableSlots: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        let client;
        try {
            const staffIdFilter = typeof req.query.staff_id === 'string' && uuidSchema.safeParse(req.query.staff_id).success
                ? req.query.staff_id
                : null;
            const batchIdFilter = typeof req.query.batch_id === 'string' && uuidSchema.safeParse(req.query.batch_id).success
                ? req.query.batch_id
                : null;
            const scope = (0, userScope_1.getUserScope)(req);
            client = await db_1.default.connect();
            const result = await client.query(`SELECT public.fn_stf_list_timetable_slots(
          $1::uuid, $2::uuid, $3::uuid, $4::boolean, $5::uuid[], $6::boolean, $7::boolean, $8::uuid[], $9::boolean, $10::uuid[]
        ) AS fn_stf_list_timetable_slots`, [
                instituteId,
                staffIdFilter,
                batchIdFilter,
                scope.isBranchRestricted,
                scope.branchIds,
                true,
                scope.isCourseRestricted,
                scope.courseIds,
                scope.isBatchRestricted,
                scope.batchIds,
            ]);
            const payload = result.rows[0]?.fn_stf_list_timetable_slots ?? { slots: [], substitutions: [] };
            const combinedSlots = [...payload.slots, ...payload.substitutions].sort((a, b) => {
                const aDate = typeof a.class_date === 'string' ? a.class_date.slice(0, 10) : '';
                const bDate = typeof b.class_date === 'string' ? b.class_date.slice(0, 10) : '';
                if (aDate && bDate && aDate !== bDate)
                    return aDate.localeCompare(bDate);
                if (aDate !== bDate)
                    return aDate ? 1 : -1;
                if (Number(a.day_of_week) !== Number(b.day_of_week)) {
                    return Number(a.day_of_week) - Number(b.day_of_week);
                }
                return String(a.start_time).localeCompare(String(b.start_time));
            });
            res.json({ success: true, data: combinedSlots });
        }
        catch (err) {
            logger.error({ err }, 'Error listing timetable slots');
            res.status(500).json({ success: false, message: 'Failed to load timetable slots' });
        }
        finally {
            client?.release();
        }
    },
    createTimetableSlot: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        const parse = staffSchema_1.timetableSlotSchema.safeParse(req.body);
        if (!parse.success) {
            const firstIssue = parse.error.issues[0];
            res.status(400).json({
                success: false,
                message: firstIssue ? `${firstIssue.path.join('.') || 'field'}: ${firstIssue.message}` : 'Validation error',
            });
            return;
        }
        const data = parse.data;
        if (parseMinutes(data.end_time) <= parseMinutes(data.start_time)) {
            res.status(400).json({ success: false, message: 'End time must be after start time.' });
            return;
        }
        const isWeekly = data.schedule_type === 'weekly' || (!data.schedule_type && !data.class_date);
        const classDate = isWeekly ? null : data.class_date || null;
        const dayOfWeeks = isWeekly
            ? [...new Set(data.day_of_weeks || (data.day_of_week ? [data.day_of_week] : []))]
            : [new Date(`${classDate}T00:00:00.000Z`).getUTCDay() || 7];
        const effectiveFrom = isWeekly ? data.effective_from || null : classDate;
        const effectiveTo = isWeekly ? data.effective_to || null : classDate;
        const subjectId = data.subject_id || null;
        if (!subjectId && data.period_number == null) {
            res.status(400).json({ success: false, message: 'Subject is required for timetable scheduling.' });
            return;
        }
        let client;
        try {
            client = await db_1.default.connect();
            const ctxRes = await client.query(`SELECT public.fn_stf_get_timetable_create_context(
          $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid
        ) AS fn_stf_get_timetable_create_context`, [instituteId, data.batch_id, subjectId, data.staff_id || null, data.teacher_user_id || null]);
            const ctx = ctxRes.rows[0]?.fn_stf_get_timetable_create_context;
            if (!ctx) {
                res.status(404).json({ success: false, message: 'Selected batch not found' });
                return;
            }
            const scope = (0, userScope_1.getUserScope)(req);
            const effectiveBranchId = ctx.branch_id || null;
            const effectiveCourseId = ctx.course_id || null;
            if ((data.branch_id && effectiveBranchId && data.branch_id !== effectiveBranchId) ||
                (data.course_id && effectiveCourseId && data.course_id !== effectiveCourseId)) {
                res.status(400).json({ success: false, message: 'Selected course and branch must match the chosen batch.' });
                return;
            }
            if (!(await (0, userScope_1.canAccessScopedRecord)(client, instituteId, scope, effectiveBranchId, data.batch_id, { recordCourseId: effectiveCourseId }))) {
                res.status(403).json({ success: false, message: 'Permission denied: cannot create timetable slot outside your scope.' });
                return;
            }
            if (!effectiveCourseId) {
                res.status(400).json({ success: false, message: 'The selected batch must belong to a course.' });
                return;
            }
            if (subjectId && !ctx.subject_valid) {
                res.status(400).json({ success: false, message: 'Subject must be assigned to the selected batch and course.' });
                return;
            }
            const staffId = ctx.resolved_staff_id;
            let teacherUserId = ctx.resolved_teacher_user_id;
            if (!staffId && data.period_number == null) {
                res.status(400).json({ success: false, message: 'Teacher is required for timetable scheduling.' });
                return;
            }
            if (staffId && subjectId) {
                const teacher = ctx.teacher;
                if (!teacher || teacher.staff_type !== 'teaching') {
                    res.status(400).json({ success: false, message: 'Select a valid teaching staff member.' });
                    return;
                }
                teacherUserId = teacher.user_id;
                const teacherCourseIds = parseUuidList(teacher.course_ids);
                const teacherSubjectIds = parseUuidList(teacher.subject_ids);
                const teacherBatchIds = parseUuidList(teacher.batch_ids);
                const isAssignedToBatch = teacherBatchIds.includes(data.batch_id) ||
                    Boolean(teacher.user_id && ctx.batch_teacher_id === teacher.user_id);
                if (!isAssignedToBatch ||
                    (teacherCourseIds.length > 0 && !teacherCourseIds.includes(effectiveCourseId)) ||
                    (teacherSubjectIds.length > 0 && !teacherSubjectIds.includes(subjectId))) {
                    res.status(400).json({
                        success: false,
                        message: 'Teacher must be assigned to the selected batch, course, and subject.',
                    });
                    return;
                }
            }
            await client.query('BEGIN');
            try {
                const insRes = await client.query(`SELECT public.fn_stf_create_timetable_slots(
            $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6::uuid, $7::uuid,
            $8::date, $9::date, $10::date, $11::smallint[], $12::varchar, $13::varchar,
            $14::text, $15::text, $16::text, $17::text, $18::int, $19::int
          ) AS fn_stf_create_timetable_slots`, [
                    instituteId,
                    data.branch_id || effectiveBranchId || null,
                    effectiveCourseId,
                    data.batch_id,
                    subjectId,
                    staffId,
                    teacherUserId,
                    classDate,
                    effectiveFrom,
                    effectiveTo,
                    dayOfWeeks,
                    data.start_time,
                    data.end_time,
                    data.room_no || null,
                    data.slot_type,
                    data.notes || null,
                    data.academic_year || null,
                    data.period_number ?? null,
                    data.periods_count ?? 1,
                ]);
                await client.query('COMMIT');
                const out = insRes.rows[0].fn_stf_create_timetable_slots;
                res.status(201).json({ success: true, data: out.data, message: out.message });
            }
            catch (txErr) {
                await client.query('ROLLBACK').catch(() => undefined);
                const msg = txErr instanceof Error ? txErr.message : '';
                if (msg.startsWith('TIMETABLE_CONFLICT:')) {
                    res.status(409).json({ success: false, message: msg.replace('TIMETABLE_CONFLICT:', '') });
                    return;
                }
                throw txErr;
            }
        }
        catch (err) {
            logger.error({ err }, 'Error creating timetable slot');
            res.status(500).json({ success: false, message: 'Failed to create timetable slot' });
        }
        finally {
            client?.release();
        }
    },
    updateTimetableSlot: async (req, res) => {
        const instituteId = getInstituteId(req);
        const slotId = String(req.params.slotId || '');
        if (!instituteId || !uuidSchema.safeParse(slotId).success) {
            res.status(400).json({ success: false, message: 'Invalid slot ID' });
            return;
        }
        const parse = staffSchema_1.timetableSlotActionSchema.safeParse(req.body);
        if (!parse.success) {
            const firstIssue = parse.error.issues[0];
            res.status(400).json({
                success: false,
                message: firstIssue?.message || 'Invalid timetable action',
            });
            return;
        }
        let client;
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            client = await db_1.default.connect();
            const slotRes = await client.query(`SELECT public.fn_stf_get_timetable_slot($1::uuid, $2::uuid) AS fn_stf_get_timetable_slot`, [instituteId, slotId]);
            const slot = slotRes.rows[0]?.fn_stf_get_timetable_slot;
            if (!slot) {
                res.status(404).json({ success: false, message: 'Timetable slot not found' });
                return;
            }
            if (!(await (0, userScope_1.canAccessScopedRecord)(client, instituteId, scope, slot.branch_id, slot.batch_id, { recordCourseId: slot.course_id }))) {
                res.status(403).json({ success: false, message: 'Permission denied: cannot update timetable outside your scope.' });
                return;
            }
            if (!slot.is_active) {
                res.status(409).json({ success: false, message: 'This timetable entry is already cancelled.' });
                return;
            }
            if (parse.data.action === 'cancel') {
                await client.query(`SELECT public.fn_stf_cancel_timetable_slot($1::uuid, $2::uuid)`, [instituteId, slotId]);
                res.json({ success: true, message: 'Timetable entry cancelled' });
                return;
            }
            if (slot.class_date || !slot.effective_to) {
                res.status(400).json({ success: false, message: 'Only date-ranged weekly entries can be extended.' });
                return;
            }
            if (parse.data.effective_to <= slot.effective_to.slice(0, 10)) {
                res.status(400).json({ success: false, message: 'New end date must be later than the current end date.' });
                return;
            }
            await client.query('BEGIN');
            try {
                await client.query(`SELECT public.fn_stf_extend_timetable_slot($1::uuid, $2::uuid, $3::date)`, [instituteId, slotId, parse.data.effective_to]);
                await client.query('COMMIT');
            }
            catch (error) {
                await client.query('ROLLBACK').catch(() => undefined);
                throw error;
            }
            res.json({ success: true, message: 'Timetable entry extended' });
        }
        catch (err) {
            logger.error({ err, slotId }, 'Error updating timetable slot');
            res.status(500).json({ success: false, message: 'Failed to update timetable slot' });
        }
        finally {
            client?.release();
        }
    },
    deleteTimetableSlot: async (req, res) => {
        const instituteId = getInstituteId(req);
        const slotId = String(req.params.slotId || '');
        if (!instituteId || !uuidSchema.safeParse(slotId).success) {
            res.status(400).json({ success: false, message: 'Invalid slot ID' });
            return;
        }
        let client;
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            client = await db_1.default.connect();
            const slotRes = await client.query(`SELECT public.fn_stf_get_timetable_slot($1::uuid, $2::uuid) AS fn_stf_get_timetable_slot`, [instituteId, slotId]);
            const slotRow = slotRes.rows[0]?.fn_stf_get_timetable_slot;
            if (!slotRow) {
                res.status(404).json({ success: false, message: 'Timetable slot not found' });
                return;
            }
            if (!(await (0, userScope_1.canAccessScopedRecord)(client, instituteId, scope, slotRow.branch_id, slotRow.batch_id, { recordCourseId: slotRow.course_id }))) {
                res.status(403).json({ success: false, message: 'Permission denied: cannot delete timetable slot outside your scope.' });
                return;
            }
            const delRes = await client.query(`SELECT public.fn_stf_delete_timetable_slot($1::uuid, $2::uuid) AS fn_stf_delete_timetable_slot`, [instituteId, slotId]);
            const out = delRes.rows[0]?.fn_stf_delete_timetable_slot;
            if (!out?.ok) {
                res.status(out?.status || 400).json({ success: false, message: out?.message || 'Failed to remove timetable slot' });
                return;
            }
            res.json({ success: true, message: out.message });
        }
        catch (err) {
            logger.error({ err }, 'Error deleting timetable slot');
            res.status(500).json({ success: false, message: 'Failed to remove timetable slot' });
        }
        finally {
            client?.release();
        }
    },
    listDepartments: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        const departmentType = typeof req.query.department_type === 'string' ? req.query.department_type.trim() : '';
        const activeOnly = req.query.active_only === 'true';
        let client;
        try {
            client = await db_1.default.connect();
            const result = await client.query(`SELECT public.fn_stf_list_departments($1::uuid, $2::text, $3::boolean) AS fn_stf_list_departments`, [instituteId, departmentType, activeOnly]);
            res.json({ success: true, data: result.rows[0]?.fn_stf_list_departments ?? [] });
        }
        catch (err) {
            logger.error({ err }, 'Error listing staff departments');
            res.status(500).json({ success: false, message: 'Failed to load departments' });
        }
        finally {
            client?.release();
        }
    },
    createDepartment: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        const actor = getActor(req);
        if (!actor.isFullAdmin || (0, userScope_1.isUserScopeRestricted)(req)) {
            res.status(403).json({
                success: false,
                message: 'Permission denied: only unrestricted admins can create departments.',
            });
            return;
        }
        const parse = staffSchema_1.departmentSchema.safeParse(req.body);
        if (!parse.success) {
            const issue = parse.error.issues[0];
            res.status(400).json({ success: false, message: issue?.message || 'Invalid department data' });
            return;
        }
        const { name, department_type, description, is_active } = parse.data;
        let client;
        try {
            client = await db_1.default.connect();
            const result = await client.query(`SELECT public.fn_stf_create_department($1::uuid, $2::text, $3::text, $4::text, $5::boolean) AS fn_stf_create_department`, [instituteId, name, department_type, description || '', is_active]);
            const out = result.rows[0]?.fn_stf_create_department;
            if (!out?.ok) {
                res.status(out?.status || 400).json({ success: false, message: out?.message || 'Failed to create department' });
                return;
            }
            res.status(out.status || 201).json({ success: true, data: out.data, message: out.message });
        }
        catch (err) {
            logger.error({ err }, 'Error creating staff department');
            res.status(500).json({ success: false, message: 'Failed to create department' });
        }
        finally {
            client?.release();
        }
    },
    updateDepartment: async (req, res) => {
        const instituteId = getInstituteId(req);
        const deptId = String(req.params.deptId || '');
        if (!instituteId || !uuidSchema.safeParse(deptId).success) {
            res.status(400).json({ success: false, message: 'Invalid department ID' });
            return;
        }
        const actor = getActor(req);
        if (!actor.isFullAdmin || (0, userScope_1.isUserScopeRestricted)(req)) {
            res.status(403).json({
                success: false,
                message: 'Permission denied: only unrestricted admins can update departments.',
            });
            return;
        }
        const parse = staffSchema_1.departmentSchema.safeParse(req.body);
        if (!parse.success) {
            const issue = parse.error.issues[0];
            res.status(400).json({ success: false, message: issue?.message || 'Invalid department data' });
            return;
        }
        const { name, department_type, description, is_active } = parse.data;
        let client;
        try {
            client = await db_1.default.connect();
            await client.query('BEGIN');
            let out;
            try {
                const result = await client.query(`SELECT public.fn_stf_update_department($1::uuid, $2::uuid, $3::text, $4::text, $5::text, $6::boolean) AS fn_stf_update_department`, [instituteId, deptId, name, department_type, description || '', is_active]);
                out = result.rows[0]?.fn_stf_update_department;
                if (!out?.ok) {
                    await client.query('ROLLBACK');
                    res.status(out?.status || 400).json({ success: false, message: out?.message || 'Failed to update department' });
                    return;
                }
                await client.query('COMMIT');
            }
            catch (txErr) {
                await client.query('ROLLBACK').catch(() => undefined);
                throw txErr;
            }
            res.json({ success: true, data: out.data, message: out.message });
        }
        catch (err) {
            logger.error({ err }, 'Error updating staff department');
            res.status(500).json({ success: false, message: 'Failed to update department' });
        }
        finally {
            client?.release();
        }
    },
    deleteDepartment: async (req, res) => {
        const instituteId = getInstituteId(req);
        const deptId = String(req.params.deptId || '');
        if (!instituteId || !uuidSchema.safeParse(deptId).success) {
            res.status(400).json({ success: false, message: 'Invalid department ID' });
            return;
        }
        const actor = getActor(req);
        if (!actor.isFullAdmin || (0, userScope_1.isUserScopeRestricted)(req)) {
            res.status(403).json({
                success: false,
                message: 'Permission denied: only unrestricted admins can delete departments.',
            });
            return;
        }
        let client;
        try {
            client = await db_1.default.connect();
            const del = await client.query(`SELECT public.fn_stf_delete_department($1::uuid, $2::uuid) AS fn_stf_delete_department`, [instituteId, deptId]);
            const out = del.rows[0]?.fn_stf_delete_department;
            if (!out?.ok) {
                res.status(out?.status || 404).json({ success: false, message: out?.message || 'Department not found' });
                return;
            }
            res.json({ success: true, message: out.message });
        }
        catch (err) {
            logger.error({ err }, 'Error deleting staff department');
            res.status(500).json({ success: false, message: 'Failed to delete department' });
        }
        finally {
            client?.release();
        }
    },
    getAttendanceCardQrToken: async (req, res) => {
        const instituteId = getInstituteId(req);
        const id = String(req.params.id || '');
        if (!instituteId || !uuidSchema.safeParse(id).success) {
            res.status(400).json({ success: false, message: 'Invalid staff ID' });
            return;
        }
        let client;
        try {
            const actor = getActor(req);
            client = await db_1.default.connect();
            const result = await client.query(`SELECT public.fn_stf_get_qr_context($1::uuid, $2::uuid) AS fn_stf_get_qr_context`, [instituteId, id]);
            const staff = result.rows[0]?.fn_stf_get_qr_context;
            if (!staff) {
                res.status(404).json({ success: false, message: 'Staff profile was not found' });
                return;
            }
            const qrAccess = await assertStaffTargetAccess(instituteId, req, actor, {
                staffProfileId: staff.id,
                userId: staff.user_id,
                branchIds: staff.branch_ids,
                branchAccessScope: staff.user_branch_access_scope,
                roleName: staff.user_role_name,
            }, { allowSelf: true });
            if (!qrAccess.ok) {
                res.status(qrAccess.status || 403).json({
                    success: false,
                    message: qrAccess.message || 'Permission denied for this staff member.',
                });
                return;
            }
            const token = await (0, staffAttendanceCardQr_1.createStaffAttendanceCardQrToken)(instituteId, staff.user_id || staff.id);
            res.status(200).json({ success: true, data: { token } });
        }
        catch (err) {
            logger.error({ err, instituteId, staffId: id }, 'Could not create staff attendance ID card QR code');
            res.status(500).json({ success: false, message: 'Unable to create the staff attendance QR code' });
        }
        finally {
            client?.release();
        }
    },
};
exports.default = exports.staffService;
//# sourceMappingURL=staffService.js.map