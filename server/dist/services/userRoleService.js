"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.UUID_REGEX = void 0;
const pino_1 = __importDefault(require("pino"));
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const zod_1 = require("zod");
const db_1 = __importDefault(require("@src/db/db"));
const smtpSettingsService_1 = require("@src/services/smtpSettingsService");
const studentCredentials_1 = require("@src/services/studentCredentials");
const userScope_1 = require("@src/utils/userScope");
const staffAttendanceCardQr_1 = require("@src/utils/staffAttendanceCardQr");
const permissionHelper_1 = require("@src/services/permissionHelper");
const ensureRoleHierarchySchema_1 = require("@src/db/ensureRoleHierarchySchema");
const userRoleSchema_1 = require("@src/schemas/userRoleSchema");
const logger = (0, pino_1.default)();
const uuidSchema = zod_1.z.string().uuid();
exports.UUID_REGEX = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const getInstituteId = (req) => {
    const user = req.user;
    return typeof user?.institute_id === 'string' ? user.institute_id : null;
};
const getUserName = (req) => {
    const user = req.user;
    return user?.name || user?.email || 'Administrator';
};
const getClientIp = (req) => {
    const forwarded = req.headers?.['x-forwarded-for'];
    if (typeof forwarded === 'string') {
        return (forwarded.split(',')[0] || '').trim();
    }
    return req.socket?.remoteAddress || '127.0.0.1';
};
const getRequestUserIdentity = (req) => {
    const user = req.user;
    const userId = typeof user?.id === 'string' ? user.id : undefined;
    const instituteId = typeof user?.institute_id === 'string' ? user.institute_id : undefined;
    const isFullAdmin = user?.is_full_admin === true ||
        (0, permissionHelper_1.isFullAdminRole)(user?.role_name, userId, instituteId);
    return {
        userId,
        roleId: user?.assigned_role_id || user?.role_id,
        roleName: user?.role_name,
        isFullAdmin,
    };
};
const areIdSetsEqual = (a, b) => {
    const setA = new Set(a.map((v) => v.toLowerCase()));
    const setB = new Set(b.map((v) => v.toLowerCase()));
    if (setA.size !== setB.size)
        return false;
    for (const item of setA) {
        if (!setB.has(item))
            return false;
    }
    return true;
};
const PERMISSION_ACTIONS = ['can_view', 'can_add', 'can_edit', 'can_delete'];
const getActorPermissionMatrix = async (req, instituteId, identity) => {
    const userPerms = req.user?.permissions;
    if (userPerms && Object.keys(userPerms).length > 0) {
        return userPerms;
    }
    const resolved = await (0, permissionHelper_1.resolveTenantPermissions)(instituteId, identity.userId || '', identity.roleName || '', identity.roleId);
    return resolved.permissions;
};
const getRolePermissionMatrix = async (client, roleId) => {
    const res = await client.query(`SELECT public.fn_ur_get_role_permissions($1::uuid) AS fn_ur_get_role_permissions`, [roleId]);
    const matrix = {};
    for (const row of res.rows[0]?.fn_ur_get_role_permissions || []) {
        matrix[row.module] = {
            can_view: Boolean(row.can_view),
            can_add: Boolean(row.can_add),
            can_edit: Boolean(row.can_edit),
            can_delete: Boolean(row.can_delete),
        };
    }
    return matrix;
};
const findEscalatedPermission = (actorPerms, requestedPerms) => {
    for (const [modKey, entry] of Object.entries(requestedPerms || {})) {
        if (!entry)
            continue;
        const actorEntry = actorPerms[modKey];
        for (const action of PERMISSION_ACTIONS) {
            if (entry[action] === true && !actorEntry?.[action]) {
                return { module: modKey, action };
            }
        }
    }
    return null;
};
const parseJsonIdArray = (val) => {
    if (Array.isArray(val))
        return val.map((v) => String(v));
    if (typeof val === 'string') {
        try {
            const parsed = JSON.parse(val);
            return Array.isArray(parsed) ? parsed.map((v) => String(v)) : [];
        }
        catch {
            return [];
        }
    }
    return [];
};
const userWithinBranchScope = (scope, targetUser) => {
    if (!scope.isBranchRestricted)
        return true;
    if ((0, permissionHelper_1.isFullAdminRole)(targetUser.role_name))
        return false;
    if (targetUser.branch_access_scope !== 'assigned_branches')
        return false;
    const targetBranches = parseJsonIdArray(targetUser.branch_ids);
    return targetBranches.some((bid) => scope.branchIds.includes(bid));
};
const resolveInstituteRole = async (client, instituteId, roleId, roleName) => {
    const validRoleId = roleId && uuidSchema.safeParse(roleId).success ? roleId : null;
    const res = await client.query(`SELECT public.fn_ur_resolve_role($1::uuid, $2::uuid, $3::text) AS fn_ur_resolve_role`, [instituteId, validRoleId, roleName?.trim() || null]);
    return res.rows[0]?.fn_ur_resolve_role ?? null;
};
const resolveMultiInstituteRoles = async (client, instituteId, roleIdsInput, fallbackRoleId, fallbackRoleName) => {
    const uniqueIds = Array.from(new Set([fallbackRoleId, ...(roleIdsInput || [])].filter((roleId) => Boolean(roleId))));
    if (uniqueIds.length > 0) {
        const res = await client.query(`SELECT public.fn_ur_get_roles_by_ids($1::uuid, $2::uuid[]) AS fn_ur_get_roles_by_ids`, [instituteId, uniqueIds]);
        const rows = res.rows[0]?.fn_ur_get_roles_by_ids || [];
        const byId = new Map(rows.map((r) => [r.id, r]));
        const ordered = [];
        for (const rid of uniqueIds) {
            const found = byId.get(rid);
            if (found) {
                const lower = found.name.toLowerCase().trim();
                if (lower.includes('super_admin') || lower.includes('super admin') || lower === 'student') {
                    throw Object.assign(new Error('Super Admin and Student roles cannot be assigned to system users.'), { statusCode: 400 });
                }
                ordered.push(found);
            }
        }
        if (ordered.length > 0)
            return ordered;
    }
    const single = await resolveInstituteRole(client, instituteId, fallbackRoleId, fallbackRoleName);
    if (single) {
        return [{ id: single.id, name: single.name, is_system: false }];
    }
    return [];
};
const isTargetUserWithinHierarchy = (hierarchyCtx, currentUserId, targetUser, options) => {
    if ((0, permissionHelper_1.isFullAdminRole)(targetUser.role_name))
        return false;
    if (options?.allowSelf && currentUserId && targetUser.id === currentUserId)
        return true;
    if (targetUser.role_id && hierarchyCtx.descendantRoleIds.includes(targetUser.role_id))
        return true;
    const normalizedTargetRole = String(targetUser.role_name || '').trim().toLowerCase();
    if (normalizedTargetRole && hierarchyCtx.descendantRoleNames.includes(normalizedTargetRole))
        return true;
    if (hierarchyCtx.reportingSubordinateIds.includes(targetUser.id))
        return true;
    return false;
};
const resolveAuditLogDescriptions = async (client, instituteId, rows) => {
    const uuidSet = new Set();
    for (const row of rows) {
        const matches = String(row.description || '').match(exports.UUID_REGEX);
        if (matches) {
            for (const m of matches) {
                uuidSet.add(m.toLowerCase());
            }
        }
    }
    const labelMap = new Map();
    if (uuidSet.size > 0) {
        const uuids = Array.from(uuidSet);
        try {
            const res = await client.query(`SELECT public.fn_ur_resolve_audit_uuid_labels($1::uuid, $2::uuid[]) AS fn_ur_resolve_audit_uuid_labels`, [instituteId, uuids]);
            const data = res.rows[0]?.fn_ur_resolve_audit_uuid_labels;
            if (data) {
                for (const r of data.apps || []) {
                    const label = [r.student_name, r.application_no ? `(${r.application_no})` : null].filter(Boolean).join(' ');
                    if (label)
                        labelMap.set(r.id.toLowerCase(), label);
                }
                for (const r of data.payments || []) {
                    const amt = r.amount !== null && r.amount !== undefined ? `₹${Number(r.amount).toFixed(2)}` : null;
                    const who = r.student_name || r.application_no || null;
                    const main = r.receipt_no || amt || 'Payment';
                    const extra = [r.receipt_no ? amt : null, who].filter(Boolean).join(', ');
                    labelMap.set(r.id.toLowerCase(), extra ? `${main} (${extra})` : main);
                }
                for (const r of data.students || []) {
                    const label = [r.name, r.roll_number ? `(${r.roll_number})` : null].filter(Boolean).join(' ');
                    if (label)
                        labelMap.set(r.id.toLowerCase(), label);
                }
                for (const r of data.discounts || []) {
                    if (r.name)
                        labelMap.set(r.id.toLowerCase(), r.name);
                }
                for (const r of data.adjustments || []) {
                    const amt = r.amount !== null && r.amount !== undefined ? ` (₹${Number(r.amount).toFixed(2)})` : '';
                    if (r.title)
                        labelMap.set(r.id.toLowerCase(), `${r.title}${amt}`);
                }
                for (const r of data.courses || []) {
                    if (r.name)
                        labelMap.set(r.id.toLowerCase(), r.name);
                }
                for (const r of data.batches || []) {
                    if (r.name)
                        labelMap.set(r.id.toLowerCase(), r.name);
                }
                for (const r of data.users || []) {
                    if (r.name)
                        labelMap.set(r.id.toLowerCase(), r.name);
                }
            }
        }
        catch (err) {
            logger.warn({ err, instituteId }, 'Non-blocking audit UUID resolution warning');
        }
    }
    return rows.map((row) => {
        let description = String(row.description || '').replace(exports.UUID_REGEX, (match) => {
            return labelMap.get(match.toLowerCase()) || `#${match.slice(0, 8)}`;
        });
        const legacyRoleUpdateMatch = description.match(/^Updated permissions for role:\s*(.+)$/i);
        if (legacyRoleUpdateMatch?.[1]) {
            description = `Updated module access permissions for the "${legacyRoleUpdateMatch[1].trim()}" role`;
        }
        else if (/^Configuration saved successfully\.?$/i.test(description.trim())) {
            description = 'Updated System Settings configuration';
        }
        return {
            ...row,
            description,
        };
    });
};
const userRoleService = {
    getUsers: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        let client;
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            const identity = getRequestUserIdentity(req);
            const isDropdownRequest = String(req.query.for_dropdown || '').toLowerCase() === 'true';
            const filterBranchId = typeof req.query.branch_id === 'string' && uuidSchema.safeParse(req.query.branch_id).success
                ? req.query.branch_id
                : null;
            let descendantRoleNames = [];
            let subordinateIds = [];
            if (!identity.isFullAdmin && !isDropdownRequest) {
                const hierarchyCtx = await (0, ensureRoleHierarchySchema_1.getRoleHierarchyContext)(instituteId, identity.userId, identity.roleId, identity.roleName);
                descendantRoleNames = hierarchyCtx.descendantRoleNames;
                subordinateIds = hierarchyCtx.reportingSubordinateIds;
            }
            const validActorId = identity.userId && uuidSchema.safeParse(identity.userId).success ? identity.userId : null;
            client = await db_1.default.connect();
            const result = await client.query(`SELECT public.fn_ur_get_users(
          $1::uuid, $2::boolean, $3::uuid[], $4::boolean, $5::boolean, $6::uuid, $7::text[], $8::uuid[], $9::uuid
        ) AS fn_ur_get_users`, [
                instituteId,
                scope.isBranchRestricted,
                scope.branchIds,
                identity.isFullAdmin,
                isDropdownRequest,
                validActorId,
                descendantRoleNames,
                subordinateIds,
                filterBranchId,
            ]);
            const data = result.rows[0]?.fn_ur_get_users ?? {
                users: [],
                branches: [],
                batches: [],
                user_courses: [],
                user_roles: [],
            };
            const branchMap = new Map(data.branches.map((b) => [b.id, b]));
            const batchMap = new Map(data.batches.map((b) => [b.id, b]));
            const userRolesMap = new Map();
            for (const row of data.user_roles) {
                const list = userRolesMap.get(row.user_id) || [];
                list.push({
                    id: row.role_id,
                    name: row.role_name,
                    is_system: Boolean(row.is_system),
                    is_primary: Boolean(row.is_primary),
                });
                userRolesMap.set(row.user_id, list);
            }
            const userCourseMap = new Map();
            for (const row of data.user_courses) {
                if (scope.isCourseRestricted && !scope.courseIds.includes(row.course_id)) {
                    continue;
                }
                const list = userCourseMap.get(row.user_id) || [];
                list.push({ id: row.course_id, name: row.course_name, code: row.course_code });
                userCourseMap.set(row.user_id, list);
            }
            const enrichedUsers = await Promise.all(data.users.map(async (u) => {
                const rawIds = Array.isArray(u.branch_ids) ? u.branch_ids : [];
                const branchList = u.branch_access_scope === 'all'
                    ? [{ id: 'all', name: 'All Branches (Full Access)' }]
                    : rawIds.map((bid) => branchMap.get(bid) || { id: bid, name: 'Assigned Branch' });
                const rawBatchIds = Array.isArray(u.batch_ids) ? u.batch_ids : [];
                const batchList = u.batch_access_scope === 'all'
                    ? [{ id: 'all', name: 'All Batches (Full Cohort Access)' }]
                    : rawBatchIds.map((bid) => batchMap.get(bid) || { id: bid, name: 'Assigned Batch' });
                const effectiveCourseScope = u.course_access_scope || 'all';
                const visibleCourses = userCourseMap.get(u.id) || [];
                const assignedCourses = effectiveCourseScope === 'all'
                    ? [{ id: 'all', name: 'All Courses (Full Access)' }]
                    : visibleCourses;
                const attendanceQrToken = await (0, staffAttendanceCardQr_1.createStaffAttendanceCardQrToken)(instituteId, u.id);
                const mappedRoles = userRolesMap.get(u.id);
                const assignedRoles = mappedRoles && mappedRoles.length > 0
                    ? mappedRoles
                    : u.role_id && u.role_name
                        ? [{ id: String(u.role_id), name: String(u.role_name), is_system: false, is_primary: true }]
                        : [];
                return {
                    ...u,
                    role_ids: assignedRoles.map((ar) => ar.id),
                    assigned_roles: assignedRoles,
                    course_access_scope: effectiveCourseScope,
                    course_ids: effectiveCourseScope === 'all' ? [] : visibleCourses.map((c) => c.id),
                    assigned_courses: assignedCourses,
                    attendance_qr_token: attendanceQrToken,
                    assigned_branches: branchList,
                    assigned_batches: batchList,
                };
            }));
            res.json({ success: true, data: enrichedUsers });
        }
        catch (err) {
            logger.error({ err }, 'Error fetching users');
            res.status(500).json({ success: false, message: 'Failed to fetch users' });
        }
        finally {
            client?.release();
        }
    },
    createUser: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        const parse = userRoleSchema_1.userInputSchema.safeParse(req.body);
        if (!parse.success) {
            const firstIssue = parse.error.issues[0];
            const errorMsg = firstIssue ? `${firstIssue.path.join('.') || 'field'}: ${firstIssue.message}` : 'Validation error';
            res.status(400).json({ success: false, message: errorMsg, errors: parse.error.format() });
            return;
        }
        const { name, email, phone, designation, role_name, role_id, role_ids, reporting_to_user_id, branch_ids, branch_access_scope, batch_ids, batch_access_scope, course_ids, course_access_scope, status, password, } = parse.data;
        let client;
        try {
            client = await db_1.default.connect();
            const scope = (0, userScope_1.getUserScope)(req);
            const identity = getRequestUserIdentity(req);
            const resolvedRole = await resolveInstituteRole(client, instituteId, role_id, role_name);
            if (!resolvedRole) {
                res.status(400).json({ success: false, message: 'Select a valid, unambiguous role.' });
                return;
            }
            const resolvedRoles = await resolveMultiInstituteRoles(client, instituteId, role_ids, resolvedRole.id, resolvedRole.name);
            const primaryRole = resolvedRoles[0] || resolvedRole;
            const effectiveRoleId = primaryRole.id;
            const effectiveRoleName = primaryRole.name;
            if (!identity.isFullAdmin) {
                const hierarchyCtx = await (0, ensureRoleHierarchySchema_1.getRoleHierarchyContext)(instituteId, identity.userId, identity.roleId, identity.roleName);
                const actorPerms = await getActorPermissionMatrix(req, instituteId, identity);
                const rolesToCheck = resolvedRoles.length > 0 ? resolvedRoles : (effectiveRoleId ? [{ id: effectiveRoleId, name: effectiveRoleName }] : []);
                if (rolesToCheck.length === 0) {
                    res.status(403).json({
                        success: false,
                        message: 'You can only assign roles that fall below your role in the hierarchy.',
                    });
                    return;
                }
                for (const rItem of rolesToCheck) {
                    if (!hierarchyCtx.descendantRoleIds.includes(rItem.id)) {
                        res.status(403).json({
                            success: false,
                            message: 'You can only assign roles that fall below your role in the hierarchy.',
                        });
                        return;
                    }
                    const targetRolePerms = await getRolePermissionMatrix(client, rItem.id);
                    const escalated = findEscalatedPermission(actorPerms, targetRolePerms);
                    if (escalated) {
                        res.status(403).json({
                            success: false,
                            message: `Permission denied: you cannot assign a role with permissions you do not hold (${escalated.module}: ${escalated.action.replace('can_', '')}).`,
                        });
                        return;
                    }
                }
            }
            if (scope.isCourseRestricted) {
                if (course_access_scope === 'all') {
                    res.status(403).json({
                        success: false,
                        message: 'Users with restricted course access cannot grant All Courses access.',
                    });
                    return;
                }
                const unauthorizedCourses = (course_ids || []).filter((cid) => !scope.courseIds.includes(cid));
                if (unauthorizedCourses.length > 0) {
                    res.status(403).json({
                        success: false,
                        message: 'You can only assign courses that you have access to.',
                    });
                    return;
                }
            }
            const uniqueCourseIds = course_access_scope === 'all' ? [] : Array.from(new Set(course_ids || []));
            if (course_access_scope === 'assigned_courses' && uniqueCourseIds.length === 0) {
                res.status(400).json({
                    success: false,
                    message: 'Please select at least one course for Allocated Courses Only access.',
                });
                return;
            }
            if (uniqueCourseIds.length > 0) {
                const validCoursesRes = await client.query(`SELECT public.fn_ur_validate_courses_belong($1::uuid, $2::uuid[]) AS fn_ur_validate_courses_belong`, [instituteId, uniqueCourseIds]);
                if (!validCoursesRes.rows[0]?.fn_ur_validate_courses_belong) {
                    res.status(400).json({
                        success: false,
                        message: 'One or more selected courses do not belong to this institution.',
                    });
                    return;
                }
            }
            const effectiveReportingToUserId = reporting_to_user_id ||
                (!identity.isFullAdmin && identity.userId && uuidSchema.safeParse(identity.userId).success
                    ? identity.userId
                    : null);
            let effectiveBranchScope = branch_access_scope;
            let effectiveBranchIds = Array.from(new Set(branch_ids || []));
            if (scope.isBranchRestricted) {
                if ((0, permissionHelper_1.isFullAdminRole)(effectiveRoleName)) {
                    res.status(403).json({
                        success: false,
                        message: 'Branch-restricted users cannot create full Institute Admin accounts.',
                    });
                    return;
                }
                if (branch_access_scope === 'all') {
                    res.status(403).json({
                        success: false,
                        message: 'Branch-restricted users cannot grant All Branches access.',
                    });
                    return;
                }
                const unauthorizedBranches = effectiveBranchIds.filter((bid) => !scope.branchIds.includes(bid));
                if (unauthorizedBranches.length > 0) {
                    res.status(403).json({
                        success: false,
                        message: 'You can only assign branches that you have access to.',
                    });
                    return;
                }
                effectiveBranchScope = 'assigned_branches';
                if (effectiveBranchIds.length === 0) {
                    effectiveBranchIds = [...scope.branchIds];
                }
                if (effectiveBranchIds.length === 0) {
                    res.status(403).json({
                        success: false,
                        message: 'You can only assign users to your own branch(es).',
                    });
                    return;
                }
            }
            const effectiveBatchScope = batch_access_scope;
            const effectiveBatchIds = effectiveBatchScope === 'all' ? [] : Array.from(new Set(batch_ids || []));
            if (scope.isBatchRestricted) {
                if (batch_access_scope === 'all') {
                    res.status(403).json({
                        success: false,
                        message: 'Batch-restricted users cannot grant All Batches access.',
                    });
                    return;
                }
                const unauthorizedBatches = effectiveBatchIds.filter((bid) => !scope.batchIds.includes(bid));
                if (unauthorizedBatches.length > 0) {
                    res.status(403).json({
                        success: false,
                        message: 'You can only assign batches that you have access to.',
                    });
                    return;
                }
            }
            const dupRes = await client.query(`SELECT public.fn_ur_check_duplicate_email($1::uuid, $2::text, NULL) AS fn_ur_check_duplicate_email`, [instituteId, email.trim()]);
            if (dupRes.rows[0]?.fn_ur_check_duplicate_email) {
                res.status(400).json({ success: false, message: 'A user with this email address already exists.' });
                return;
            }
            const rawPassword = password || 'Password@123';
            const passwordHash = await bcryptjs_1.default.hash(rawPassword, 10);
            let created;
            await client.query('BEGIN');
            try {
                const insertRes = await client.query(`SELECT public.fn_ur_create_user(
            $1::uuid, $2::text, $3::text, $4::text, $5::text,
            $6::text, $7::text, $8::uuid, $9::text, $10::boolean,
            $11::jsonb, $12::text, $13::jsonb, $14::text,
            $15::text, $16::uuid, $17::uuid[], $18::uuid[], $19::text, $20::text
          ) AS fn_ur_create_user`, [
                    instituteId,
                    name.trim(),
                    email.trim(),
                    phone?.trim() || null,
                    designation?.trim() || null,
                    passwordHash,
                    effectiveRoleName,
                    effectiveReportingToUserId,
                    status,
                    status === 'active',
                    JSON.stringify(effectiveBranchIds),
                    effectiveBranchScope,
                    JSON.stringify(effectiveBatchIds),
                    effectiveBatchScope,
                    course_access_scope,
                    effectiveRoleId,
                    resolvedRoles.map((r) => r.id),
                    uniqueCourseIds,
                    getUserName(req),
                    getClientIp(req),
                ]);
                created = insertRes.rows[0].fn_ur_create_user;
                await client.query('COMMIT');
            }
            catch (txErr) {
                await client.query('ROLLBACK').catch(() => undefined);
                throw txErr;
            }
            created.course_ids = uniqueCourseIds;
            created.role_ids = resolvedRoles.map((r) => r.id);
            created.assigned_roles = resolvedRoles.map((r, idx) => ({ ...r, is_primary: idx === 0 }));
            let emailSent = false;
            try {
                const instRes = await client.query(`SELECT public.fn_ur_get_institution_for_email($1::uuid) AS fn_ur_get_institution_for_email`, [instituteId]);
                const institution = instRes.rows[0]?.fn_ur_get_institution_for_email;
                if (institution) {
                    const loginUrl = (0, studentCredentials_1.getStaffLoginUrl)(req, institution.slug, created.role_name);
                    await (0, smtpSettingsService_1.sendUserCredentialsEmail)(instituteId, created.email, {
                        name: created.name,
                        institutionName: institution.name,
                        roleName: created.role_name,
                        designation: created.designation || null,
                        email: created.email,
                        password: rawPassword,
                        loginUrl,
                        intro: `Welcome to ${institution.name}. Your staff user account has been successfully created.`,
                    });
                    emailSent = true;
                    logger.info({ email: created.email, role: created.role_name }, 'Staff credentials email sent successfully');
                }
            }
            catch (emailErr) {
                logger.error({ err: emailErr, email: created.email }, 'Failed to send staff credentials email');
            }
            const attendanceQrToken = await (0, staffAttendanceCardQr_1.createStaffAttendanceCardQrToken)(instituteId, created.id);
            res.status(201).json({
                success: true,
                data: { ...created, attendance_qr_token: attendanceQrToken, emailSent },
                message: emailSent
                    ? `User created successfully and credentials emailed to ${created.email}`
                    : 'User created successfully',
            });
        }
        catch (err) {
            logger.error({ err }, 'Error creating user');
            res.status(500).json({ success: false, message: 'Failed to create user' });
        }
        finally {
            client?.release();
        }
    },
    updateUser: async (req, res) => {
        const instituteId = getInstituteId(req);
        const id = String(req.params.id || '');
        if (!instituteId || !uuidSchema.safeParse(id).success) {
            res.status(400).json({ success: false, message: 'Invalid user ID' });
            return;
        }
        const parse = userRoleSchema_1.updateUserInputSchema.safeParse(req.body);
        if (!parse.success) {
            const firstIssue = parse.error.issues[0];
            const errorMsg = firstIssue ? `${firstIssue.path.join('.') || 'field'}: ${firstIssue.message}` : 'Validation error';
            res.status(400).json({ success: false, message: errorMsg, errors: parse.error.format() });
            return;
        }
        const { name, email, phone, designation, role_name, role_id, role_ids, reporting_to_user_id, branch_ids, branch_access_scope, batch_ids, batch_access_scope, course_ids, course_access_scope, subject_ids, max_weekly_hours, sync_teacher_allocation, confirm_removals, status, } = parse.data;
        let client;
        try {
            client = await db_1.default.connect();
            const scope = (0, userScope_1.getUserScope)(req);
            const identity = getRequestUserIdentity(req);
            const resolvedRole = await resolveInstituteRole(client, instituteId, role_id, role_name);
            if (!resolvedRole) {
                res.status(400).json({ success: false, message: 'Select a valid, unambiguous role.' });
                return;
            }
            const resolvedRoles = await resolveMultiInstituteRoles(client, instituteId, role_ids, resolvedRole.id, resolvedRole.name);
            const primaryRole = resolvedRoles[0] || resolvedRole;
            const effectiveRoleId = primaryRole.id;
            const effectiveRoleName = primaryRole.name;
            const ctxRes = await client.query(`SELECT public.fn_ur_get_update_user_context($1::uuid, $2::uuid) AS fn_ur_get_update_user_context`, [instituteId, id]);
            const ctx = ctxRes.rows[0]?.fn_ur_get_update_user_context;
            if (!ctx) {
                res.status(404).json({ success: false, message: 'User not found' });
                return;
            }
            const targetUser = ctx.target;
            const existingCourseIds = ctx.existing_course_ids || [];
            const existingCourseScope = targetUser.course_access_scope || 'all';
            const isEditingSelf = identity.userId === id;
            if (isEditingSelf) {
                const isRoleChanging = effectiveRoleName.toLowerCase() !== String(targetUser.role_name || '').trim().toLowerCase() ||
                    Boolean(targetUser.assigned_role_id && effectiveRoleId !== targetUser.assigned_role_id);
                if (isRoleChanging) {
                    res.status(403).json({ success: false, message: 'You cannot change your own role.' });
                    return;
                }
                const isCourseScopeChanging = course_access_scope !== undefined && course_access_scope !== existingCourseScope;
                const isCourseListChanging = req.body?.course_ids !== undefined && !areIdSetsEqual(course_ids || [], existingCourseIds);
                if (isCourseScopeChanging || isCourseListChanging) {
                    res.status(403).json({ success: false, message: 'You cannot edit your own course access.' });
                    return;
                }
                const isBranchChanging = branch_access_scope !== (targetUser.branch_access_scope || 'all') ||
                    !areIdSetsEqual(branch_ids || [], parseJsonIdArray(targetUser.branch_ids));
                if (isBranchChanging) {
                    res.status(403).json({ success: false, message: 'You cannot edit your own branch access.' });
                    return;
                }
                const isBatchChanging = batch_access_scope !== (targetUser.batch_access_scope || 'all') ||
                    !areIdSetsEqual(batch_ids || [], parseJsonIdArray(targetUser.batch_ids));
                if (isBatchChanging) {
                    res.status(403).json({ success: false, message: 'You cannot edit your own batch access.' });
                    return;
                }
            }
            if (!identity.isFullAdmin) {
                const hierarchyCtx = await (0, ensureRoleHierarchySchema_1.getRoleHierarchyContext)(instituteId, identity.userId, identity.roleId, identity.roleName);
                if (!isTargetUserWithinHierarchy(hierarchyCtx, identity.userId, targetUser, { allowSelf: true })) {
                    res.status(403).json({
                        success: false,
                        message: 'Permission denied: you can only edit users under your role hierarchy.',
                    });
                    return;
                }
                if (!isEditingSelf) {
                    const rolesToCheck = resolvedRoles.length > 0 ? resolvedRoles : (effectiveRoleId ? [{ id: effectiveRoleId, name: effectiveRoleName }] : []);
                    if (rolesToCheck.length === 0) {
                        res.status(403).json({
                            success: false,
                            message: 'You can only assign roles that fall below your role in the hierarchy.',
                        });
                        return;
                    }
                    const actorPerms = await getActorPermissionMatrix(req, instituteId, identity);
                    for (const rItem of rolesToCheck) {
                        if (!hierarchyCtx.descendantRoleIds.includes(rItem.id)) {
                            res.status(403).json({
                                success: false,
                                message: 'You can only assign roles that fall below your role in the hierarchy.',
                            });
                            return;
                        }
                        const targetRolePerms = await getRolePermissionMatrix(client, rItem.id);
                        const escalated = findEscalatedPermission(actorPerms, targetRolePerms);
                        if (escalated) {
                            res.status(403).json({
                                success: false,
                                message: `Permission denied: you cannot assign a role with permissions you do not hold (${escalated.module}: ${escalated.action.replace('can_', '')}).`,
                            });
                            return;
                        }
                    }
                }
            }
            const nextCourseScope = isEditingSelf
                ? existingCourseScope
                : (course_access_scope ?? existingCourseScope);
            let finalCourseIds = [];
            if (isEditingSelf) {
                finalCourseIds = existingCourseIds;
            }
            else if (scope.isCourseRestricted) {
                if (existingCourseScope === 'all' && nextCourseScope !== 'all') {
                    res.status(403).json({
                        success: false,
                        message: 'Users with restricted course access cannot change a user from All Courses.',
                    });
                    return;
                }
                if (nextCourseScope === 'all' && existingCourseScope !== 'all') {
                    res.status(403).json({
                        success: false,
                        message: 'Users with restricted course access cannot grant All Courses access.',
                    });
                    return;
                }
                const submittedCourses = Array.from(new Set(course_ids || []));
                const hiddenExistingCourses = existingCourseIds.filter((cid) => !scope.courseIds.includes(cid));
                const unauthorizedCourses = submittedCourses.filter((cid) => !scope.courseIds.includes(cid) && !hiddenExistingCourses.includes(cid));
                if (unauthorizedCourses.length > 0) {
                    res.status(403).json({
                        success: false,
                        message: 'You can only assign courses that you have access to.',
                    });
                    return;
                }
                finalCourseIds =
                    nextCourseScope === 'all'
                        ? []
                        : Array.from(new Set([...hiddenExistingCourses, ...submittedCourses]));
            }
            else {
                finalCourseIds = nextCourseScope === 'all' ? [] : Array.from(new Set(course_ids || []));
            }
            if (!isEditingSelf && nextCourseScope === 'assigned_courses' && finalCourseIds.length === 0) {
                res.status(400).json({
                    success: false,
                    message: 'Please select at least one course for Allocated Courses Only access.',
                });
                return;
            }
            if (finalCourseIds.length > 0) {
                const validCoursesRes = await client.query(`SELECT public.fn_ur_validate_courses_belong($1::uuid, $2::uuid[]) AS fn_ur_validate_courses_belong`, [instituteId, finalCourseIds]);
                if (!validCoursesRes.rows[0]?.fn_ur_validate_courses_belong) {
                    res.status(400).json({
                        success: false,
                        message: 'One or more selected courses do not belong to this institution.',
                    });
                    return;
                }
            }
            const existingBranchScope = targetUser.branch_access_scope || 'all';
            const existingBranchIds = parseJsonIdArray(targetUser.branch_ids);
            let effectiveBranchScope = isEditingSelf ? existingBranchScope : branch_access_scope;
            let effectiveBranchIds = [];
            if (isEditingSelf) {
                effectiveBranchIds = existingBranchIds;
            }
            else if (scope.isBranchRestricted) {
                if (!userWithinBranchScope(scope, targetUser)) {
                    res.status(403).json({ success: false, message: 'Permission denied: user belongs to another branch.' });
                    return;
                }
                if ((0, permissionHelper_1.isFullAdminRole)(effectiveRoleName)) {
                    res.status(403).json({
                        success: false,
                        message: 'Branch-restricted users cannot promote users to full Institute Admin.',
                    });
                    return;
                }
                if (existingBranchScope === 'all' && branch_access_scope !== 'all') {
                    res.status(403).json({
                        success: false,
                        message: 'Branch-restricted users cannot change a user from All Branches.',
                    });
                    return;
                }
                if (branch_access_scope === 'all' && existingBranchScope !== 'all') {
                    res.status(403).json({
                        success: false,
                        message: 'Branch-restricted users cannot grant All Branches access.',
                    });
                    return;
                }
                const submittedBranches = Array.from(new Set(branch_ids || []));
                const hiddenExistingBranches = existingBranchIds.filter((bid) => !scope.branchIds.includes(bid));
                const unauthorizedBranches = submittedBranches.filter((bid) => !scope.branchIds.includes(bid) && !hiddenExistingBranches.includes(bid));
                if (unauthorizedBranches.length > 0) {
                    res.status(403).json({
                        success: false,
                        message: 'You can only assign branches that you have access to.',
                    });
                    return;
                }
                effectiveBranchScope = 'assigned_branches';
                effectiveBranchIds = Array.from(new Set([...hiddenExistingBranches, ...submittedBranches]));
            }
            else {
                effectiveBranchIds = effectiveBranchScope === 'all' ? [] : Array.from(new Set(branch_ids || []));
            }
            const existingBatchScope = targetUser.batch_access_scope || 'all';
            const existingBatchIds = parseJsonIdArray(targetUser.batch_ids);
            const effectiveBatchScope = isEditingSelf ? existingBatchScope : batch_access_scope;
            let effectiveBatchIds = [];
            if (isEditingSelf) {
                effectiveBatchIds = existingBatchIds;
            }
            else if (scope.isBatchRestricted) {
                if (existingBatchScope === 'all' && batch_access_scope !== 'all') {
                    res.status(403).json({
                        success: false,
                        message: 'Batch-restricted users cannot change a user from All Batches.',
                    });
                    return;
                }
                if (batch_access_scope === 'all' && existingBatchScope !== 'all') {
                    res.status(403).json({
                        success: false,
                        message: 'Batch-restricted users cannot grant All Batches access.',
                    });
                    return;
                }
                const submittedBatches = Array.from(new Set(batch_ids || []));
                const hiddenExistingBatches = existingBatchIds.filter((bid) => !scope.batchIds.includes(bid));
                const unauthorizedBatches = submittedBatches.filter((bid) => !scope.batchIds.includes(bid) && !hiddenExistingBatches.includes(bid));
                if (unauthorizedBatches.length > 0) {
                    res.status(403).json({
                        success: false,
                        message: 'You can only assign batches that you have access to.',
                    });
                    return;
                }
                effectiveBatchIds =
                    effectiveBatchScope === 'all'
                        ? []
                        : Array.from(new Set([...hiddenExistingBatches, ...submittedBatches]));
            }
            else {
                effectiveBatchIds = effectiveBatchScope === 'all' ? [] : Array.from(new Set(batch_ids || []));
            }
            const effectiveReportingToUserId = reporting_to_user_id && reporting_to_user_id !== id ? reporting_to_user_id : null;
            const dupRes = await client.query(`SELECT public.fn_ur_check_duplicate_email($1::uuid, $2::text, $3::uuid) AS fn_ur_check_duplicate_email`, [instituteId, email.trim(), id]);
            if (dupRes.rows[0]?.fn_ur_check_duplicate_email) {
                res.status(400).json({ success: false, message: 'This email address is already in use by another user.' });
                return;
            }
            const existingStaff = ctx.staff || null;
            const batchById = new Map((ctx.batches || []).map((b) => [b.id, b]));
            const subjectById = new Map((ctx.subjects || []).map((s) => [s.id, s]));
            const isBatchValidForNewScope = (b) => {
                const courseOk = nextCourseScope === 'all' || (b.course_id !== null && finalCourseIds.includes(b.course_id));
                const branchOk = effectiveBranchScope === 'all' || b.branch_id === null || effectiveBranchIds.includes(b.branch_id);
                return courseOk && branchOk;
            };
            const candidateBatchIds = effectiveBatchScope === 'assigned_batches'
                ? effectiveBatchIds
                : existingStaff
                    ? parseJsonIdArray(existingStaff.batch_ids)
                    : [];
            const removedBatches = [];
            const prunedBatchSet = new Set();
            for (const bid of candidateBatchIds) {
                const b = batchById.get(bid);
                const isHiddenFromEditor = (scope.isBatchRestricted && !scope.batchIds.includes(bid)) ||
                    (scope.isCourseRestricted && b?.course_id != null && !scope.courseIds.includes(b.course_id)) ||
                    (scope.isBranchRestricted && b?.branch_id != null && !scope.branchIds.includes(b.branch_id));
                if (b && !isHiddenFromEditor && !isBatchValidForNewScope(b)) {
                    removedBatches.push({ id: b.id, name: b.name, code: b.code });
                }
                else {
                    prunedBatchSet.add(bid);
                }
            }
            const finalBatchIds = effectiveBatchScope === 'assigned_batches'
                ? effectiveBatchIds.filter((bid) => prunedBatchSet.has(bid))
                : [];
            const finalStaffBatchIds = Array.from(prunedBatchSet);
            const candidateSubjectIds = subject_ids !== undefined
                ? Array.from(new Set(subject_ids))
                : existingStaff
                    ? parseJsonIdArray(existingStaff.subject_ids)
                    : [];
            const validSubjectSet = new Set();
            if (nextCourseScope === 'all') {
                (ctx.subjects || []).forEach((s) => validSubjectSet.add(s.id));
            }
            else {
                for (const cs of ctx.course_subjects || []) {
                    if (finalCourseIds.includes(cs.course_id))
                        validSubjectSet.add(cs.subject_id);
                }
                for (const b of ctx.batches || []) {
                    if (b.course_id && finalCourseIds.includes(b.course_id) && isBatchValidForNewScope(b)) {
                        parseJsonIdArray(b.subject_ids).forEach((sid) => validSubjectSet.add(sid));
                    }
                }
            }
            const removedSubjects = [];
            const finalSubjectIds = [];
            for (const sid of candidateSubjectIds) {
                if (!validSubjectSet.has(sid)) {
                    const s = subjectById.get(sid);
                    removedSubjects.push({ id: sid, name: s?.name || sid, code: s?.code || null });
                }
                else {
                    finalSubjectIds.push(sid);
                }
            }
            const batchTeacherConflicts = (ctx.batches || [])
                .filter((b) => b.teacher_id === id)
                .filter((b) => !isBatchValidForNewScope(b) ||
                (effectiveBatchScope === 'assigned_batches' && !finalBatchIds.includes(b.id)))
                .map((b) => ({ id: b.id, name: b.name, code: b.code }));
            const timetableConflicts = (ctx.slots || [])
                .filter((sl) => {
                const courseMismatch = nextCourseScope === 'assigned_courses' &&
                    sl.course_id !== null &&
                    !finalCourseIds.includes(sl.course_id);
                const branchMismatch = effectiveBranchScope === 'assigned_branches' &&
                    sl.branch_id !== null &&
                    !effectiveBranchIds.includes(sl.branch_id);
                const batchMismatch = effectiveBatchScope === 'assigned_batches' && !finalBatchIds.includes(sl.batch_id);
                const subjectMismatch = (sync_teacher_allocation || existingStaff !== null) &&
                    sl.subject_id !== null &&
                    !finalSubjectIds.includes(sl.subject_id) &&
                    removedSubjects.some((rs) => rs.id === sl.subject_id);
                return courseMismatch || branchMismatch || batchMismatch || subjectMismatch;
            })
                .map((sl) => ({
                id: sl.id,
                day_of_week: sl.day_of_week,
                start_time: sl.start_time,
                end_time: sl.end_time,
                batch_name: sl.batch_name,
                course_name: sl.course_name,
                subject_name: sl.subject_name,
            }));
            if ((removedBatches.length > 0 ||
                removedSubjects.length > 0 ||
                batchTeacherConflicts.length > 0 ||
                timetableConflicts.length > 0) &&
                !confirm_removals) {
                res.status(409).json({
                    success: false,
                    requires_confirmation: true,
                    message: 'Removing courses or branches will remove invalid batches/subjects and affect active batch or timetable allocations.',
                    conflicts: {
                        removed_batches: removedBatches,
                        removed_subjects: removedSubjects,
                        batch_teacher_conflicts: batchTeacherConflicts,
                        timetable_conflicts: timetableConflicts,
                    },
                });
                return;
            }
            const staffBranchIds = effectiveBranchScope === 'assigned_branches' ? effectiveBranchIds : [];
            const staffCourseIds = nextCourseScope === 'assigned_courses'
                ? finalCourseIds
                : Array.from(new Set(course_ids || []));
            let updated = null;
            await client.query('BEGIN');
            try {
                const updateRes = await client.query(`SELECT public.fn_ur_update_user(
            $1::uuid, $2::uuid, $3::text, $4::text, $5::text, $6::text,
            $7::text, $8::uuid, $9::jsonb, $10::text, $11::jsonb, $12::text,
            $13::text, $14::text, $15::boolean, $16::uuid, $17::uuid[], $18::uuid[],
            $19::uuid, $20::jsonb, $21::jsonb, $22::jsonb, $23::jsonb, $24::int,
            $25::uuid[], $26::uuid[], $27::text, $28::text
          ) AS fn_ur_update_user`, [
                    instituteId,
                    id,
                    name.trim(),
                    email.trim(),
                    phone?.trim() || null,
                    designation?.trim() || null,
                    effectiveRoleName,
                    effectiveReportingToUserId,
                    JSON.stringify(effectiveBranchIds),
                    effectiveBranchScope,
                    JSON.stringify(finalBatchIds),
                    effectiveBatchScope,
                    nextCourseScope,
                    status,
                    status === 'active',
                    effectiveRoleId,
                    resolvedRoles.map((r) => r.id),
                    finalCourseIds,
                    existingStaff ? existingStaff.id : null,
                    JSON.stringify(staffBranchIds),
                    JSON.stringify(staffCourseIds),
                    JSON.stringify(finalStaffBatchIds),
                    JSON.stringify(finalSubjectIds),
                    max_weekly_hours ?? null,
                    batchTeacherConflicts.map((b) => b.id),
                    timetableConflicts.map((t) => t.id),
                    getUserName(req),
                    getClientIp(req),
                ]);
                updated = updateRes.rows[0]?.fn_ur_update_user ?? null;
                if (!updated) {
                    await client.query('ROLLBACK');
                    res.status(404).json({ success: false, message: 'User not found' });
                    return;
                }
                await client.query('COMMIT');
            }
            catch (txErr) {
                await client.query('ROLLBACK').catch(() => undefined);
                throw txErr;
            }
            updated.course_ids = finalCourseIds;
            updated.subject_ids = finalSubjectIds;
            res.json({
                success: true,
                data: updated,
                removed: {
                    batches: removedBatches,
                    subjects: removedSubjects,
                    batch_teacher_conflicts: batchTeacherConflicts,
                    timetable_conflicts: timetableConflicts,
                },
                message: 'User updated successfully',
            });
        }
        catch (err) {
            logger.error({ err }, 'Error updating user');
            res.status(500).json({ success: false, message: 'Failed to update user' });
        }
        finally {
            client?.release();
        }
    },
    toggleUserStatus: async (req, res) => {
        const instituteId = getInstituteId(req);
        const id = String(req.params.id || '');
        if (!instituteId || !uuidSchema.safeParse(id).success) {
            res.status(400).json({ success: false, message: 'Invalid user ID' });
            return;
        }
        let client;
        try {
            client = await db_1.default.connect();
            const scope = (0, userScope_1.getUserScope)(req);
            const identity = getRequestUserIdentity(req);
            const userRes = await client.query(`SELECT public.fn_ur_get_user_basic($1::uuid, $2::uuid) AS fn_ur_get_user_basic`, [instituteId, id]);
            const curr = userRes.rows[0]?.fn_ur_get_user_basic;
            if (!curr) {
                res.status(404).json({ success: false, message: 'User not found' });
                return;
            }
            if (!identity.isFullAdmin) {
                const hierarchyCtx = await (0, ensureRoleHierarchySchema_1.getRoleHierarchyContext)(instituteId, identity.userId, identity.roleId, identity.roleName);
                if (!isTargetUserWithinHierarchy(hierarchyCtx, identity.userId, curr, { allowSelf: false })) {
                    res.status(403).json({
                        success: false,
                        message: 'Permission denied: you can only change status for users under your role hierarchy.',
                    });
                    return;
                }
            }
            if (!userWithinBranchScope(scope, curr)) {
                res.status(403).json({ success: false, message: 'Permission denied: user belongs to another branch.' });
                return;
            }
            const newStatus = curr.status === 'active' ? 'suspended' : 'active';
            const newActive = newStatus === 'active';
            await client.query(`SELECT public.fn_ur_toggle_user_status($1::uuid, $2::uuid, $3::text, $4::boolean, $5::text, $6::text, $7::text)`, [instituteId, id, newStatus, newActive, getUserName(req), getClientIp(req), curr.name]);
            res.json({
                success: true,
                data: { status: newStatus, is_active: newActive },
                message: `User ${newStatus === 'active' ? 'activated' : 'deactivated'} successfully`,
            });
        }
        catch (err) {
            logger.error({ err }, 'Error toggling user status');
            res.status(500).json({ success: false, message: 'Failed to change user status' });
        }
        finally {
            client?.release();
        }
    },
    resetPassword: async (req, res) => {
        const instituteId = getInstituteId(req);
        const id = String(req.params.id || '');
        if (!instituteId || !uuidSchema.safeParse(id).success) {
            res.status(400).json({ success: false, message: 'Invalid user ID' });
            return;
        }
        const parse = userRoleSchema_1.resetUserPasswordSchema.safeParse(req.body);
        if (!parse.success) {
            res.status(400).json({ success: false, message: 'Password must be at least 6 characters long' });
            return;
        }
        let client;
        try {
            client = await db_1.default.connect();
            const scope = (0, userScope_1.getUserScope)(req);
            const identity = getRequestUserIdentity(req);
            if (scope.isBranchRestricted || !identity.isFullAdmin) {
                const targetRes = await client.query(`SELECT public.fn_ur_get_user_basic($1::uuid, $2::uuid) AS fn_ur_get_user_basic`, [instituteId, id]);
                const targetUser = targetRes.rows[0]?.fn_ur_get_user_basic;
                if (!targetUser) {
                    res.status(404).json({ success: false, message: 'User not found' });
                    return;
                }
                if (!identity.isFullAdmin) {
                    const hierarchyCtx = await (0, ensureRoleHierarchySchema_1.getRoleHierarchyContext)(instituteId, identity.userId, identity.roleId, identity.roleName);
                    if (!isTargetUserWithinHierarchy(hierarchyCtx, identity.userId, targetUser, { allowSelf: true })) {
                        res.status(403).json({
                            success: false,
                            message: 'Permission denied: you can only reset passwords for users under your role hierarchy.',
                        });
                        return;
                    }
                }
                if (!userWithinBranchScope(scope, targetUser)) {
                    res.status(403).json({ success: false, message: 'Permission denied: user belongs to another branch.' });
                    return;
                }
            }
            const passwordHash = await bcryptjs_1.default.hash(parse.data.new_password, 10);
            const updateRes = await client.query(`SELECT public.fn_ur_reset_user_password($1::uuid, $2::uuid, $3::text, $4::text, $5::text) AS fn_ur_reset_user_password`, [instituteId, id, passwordHash, getUserName(req), getClientIp(req)]);
            if (!updateRes.rows[0]?.fn_ur_reset_user_password) {
                res.status(404).json({ success: false, message: 'User not found' });
                return;
            }
            res.json({ success: true, message: 'Password reset successfully' });
        }
        catch (err) {
            logger.error({ err }, 'Error resetting password');
            res.status(500).json({ success: false, message: 'Failed to reset password' });
        }
        finally {
            client?.release();
        }
    },
    deleteUser: async (req, res) => {
        const instituteId = getInstituteId(req);
        const id = String(req.params.id || '');
        if (!instituteId || !uuidSchema.safeParse(id).success) {
            res.status(400).json({ success: false, message: 'Invalid user ID' });
            return;
        }
        let client;
        try {
            client = await db_1.default.connect();
            const scope = (0, userScope_1.getUserScope)(req);
            const identity = getRequestUserIdentity(req);
            const userRes = await client.query(`SELECT public.fn_ur_get_user_basic($1::uuid, $2::uuid) AS fn_ur_get_user_basic`, [instituteId, id]);
            const u = userRes.rows[0]?.fn_ur_get_user_basic;
            if (!u) {
                res.status(404).json({ success: false, message: 'User not found' });
                return;
            }
            if (!identity.isFullAdmin) {
                const hierarchyCtx = await (0, ensureRoleHierarchySchema_1.getRoleHierarchyContext)(instituteId, identity.userId, identity.roleId, identity.roleName);
                if (!isTargetUserWithinHierarchy(hierarchyCtx, identity.userId, u, { allowSelf: false })) {
                    res.status(403).json({
                        success: false,
                        message: 'Permission denied: you can only delete users under your role hierarchy.',
                    });
                    return;
                }
            }
            if (!userWithinBranchScope(scope, u)) {
                res.status(403).json({ success: false, message: 'Permission denied: user belongs to another branch.' });
                return;
            }
            if (u.role_name?.toLowerCase().includes('super admin') || u.role_name?.toLowerCase().includes('owner')) {
                res.status(400).json({ success: false, message: 'Primary Super Administrator / Institute Owner account cannot be deleted.' });
                return;
            }
            await client.query(`SELECT public.fn_ur_delete_user($1::uuid, $2::uuid, $3::text, $4::text, $5::text, $6::text)`, [instituteId, id, u.name, u.email, getUserName(req), getClientIp(req)]);
            res.json({ success: true, message: 'User deleted successfully' });
        }
        catch (err) {
            logger.error({ err }, 'Error deleting user');
            res.status(500).json({ success: false, message: 'Failed to delete user' });
        }
        finally {
            client?.release();
        }
    },
    getRoles: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        let client;
        try {
            const identity = getRequestUserIdentity(req);
            let hierarchyCtx = null;
            if (!identity.isFullAdmin) {
                hierarchyCtx = await (0, ensureRoleHierarchySchema_1.getRoleHierarchyContext)(instituteId, identity.userId, identity.roleId, identity.roleName);
            }
            client = await db_1.default.connect();
            const rolesRes = await client.query(`SELECT public.fn_ur_get_roles($1::uuid, $2::boolean, $3::uuid[]) AS fn_ur_get_roles`, [instituteId, identity.isFullAdmin, hierarchyCtx?.visibleRoleIds || []]);
            const payload = rolesRes.rows[0]?.fn_ur_get_roles ?? { roles: [], permissions: [] };
            const permissionsMap = {};
            for (const p of payload.permissions) {
                if (!permissionsMap[p.role_id]) {
                    permissionsMap[p.role_id] = [];
                }
                permissionsMap[p.role_id].push(p);
            }
            const rolesWithPerms = payload.roles.map((r) => ({
                ...r,
                can_manage: identity.isFullAdmin || Boolean(hierarchyCtx?.descendantRoleIds.includes(r.id)),
                is_own_role: Boolean(hierarchyCtx?.ownRoleId && hierarchyCtx.ownRoleId === r.id),
                permissions: permissionsMap[r.id] || [],
            }));
            res.json({ success: true, data: rolesWithPerms });
        }
        catch (err) {
            logger.error({ err }, 'Error fetching roles');
            res.status(500).json({ success: false, message: 'Failed to fetch roles' });
        }
        finally {
            client?.release();
        }
    },
    createRole: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        const parse = userRoleSchema_1.roleInputSchema.safeParse(req.body);
        if (!parse.success) {
            const firstIssue = parse.error.issues[0];
            const errorMsg = firstIssue ? `${firstIssue.path.join('.') || 'field'}: ${firstIssue.message}` : 'Validation error';
            res.status(400).json({ success: false, message: errorMsg, errors: parse.error.format() });
            return;
        }
        const { name, description, parent_role_id, permissions } = parse.data;
        const code = name.trim().toLowerCase().replace(/[^a-z0-9]/g, '_') + '_' + Math.floor(100 + Math.random() * 900);
        let client;
        try {
            client = await db_1.default.connect();
            const identity = getRequestUserIdentity(req);
            let effectiveParentRoleId = parent_role_id || null;
            if (!identity.isFullAdmin) {
                const hierarchyCtx = await (0, ensureRoleHierarchySchema_1.getRoleHierarchyContext)(instituteId, identity.userId, identity.roleId, identity.roleName);
                if (!effectiveParentRoleId) {
                    effectiveParentRoleId = hierarchyCtx.ownRoleId;
                }
                if (!effectiveParentRoleId || !hierarchyCtx.visibleRoleIds.includes(effectiveParentRoleId)) {
                    res.status(403).json({
                        success: false,
                        message: 'You can only create roles under your own role or a subordinate role in the hierarchy.',
                    });
                    return;
                }
                const actorPerms = await getActorPermissionMatrix(req, instituteId, identity);
                const escalated = findEscalatedPermission(actorPerms, permissions);
                if (escalated) {
                    res.status(403).json({
                        success: false,
                        message: `Permission denied: you cannot grant permissions you do not hold (${escalated.module}: ${escalated.action.replace('can_', '')}).`,
                    });
                    return;
                }
            }
            if (effectiveParentRoleId) {
                const parentCheck = await client.query(`SELECT public.fn_ur_check_role_exists($1::uuid, $2::uuid) AS fn_ur_check_role_exists`, [instituteId, effectiveParentRoleId]);
                if (!parentCheck.rows[0]?.fn_ur_check_role_exists) {
                    res.status(400).json({ success: false, message: 'Selected parent role does not exist.' });
                    return;
                }
            }
            const permsArray = Object.entries(permissions).map(([modName, perms]) => ({
                module: modName,
                can_view: Boolean(perms.can_view),
                can_add: Boolean(perms.can_add),
                can_edit: Boolean(perms.can_edit),
                can_delete: Boolean(perms.can_delete),
            }));
            let newRole;
            await client.query('BEGIN');
            try {
                const insertRes = await client.query(`SELECT public.fn_ur_create_role(
            $1::uuid, $2::text, $3::text, $4::text, $5::uuid, $6::jsonb, $7::text, $8::text
          ) AS fn_ur_create_role`, [
                    instituteId,
                    name.trim(),
                    code,
                    description?.trim() || null,
                    effectiveParentRoleId,
                    JSON.stringify(permsArray),
                    getUserName(req),
                    getClientIp(req),
                ]);
                newRole = insertRes.rows[0].fn_ur_create_role;
                await client.query('COMMIT');
            }
            catch (txErr) {
                await client.query('ROLLBACK').catch(() => undefined);
                throw txErr;
            }
            res.status(201).json({ success: true, data: newRole, message: 'Custom role created successfully' });
        }
        catch (err) {
            logger.error({ err }, 'Error creating role');
            res.status(500).json({ success: false, message: 'Failed to create role' });
        }
        finally {
            client?.release();
        }
    },
    updateRole: async (req, res) => {
        const instituteId = getInstituteId(req);
        const roleId = String(req.params.id || '');
        if (!instituteId || !uuidSchema.safeParse(roleId).success) {
            res.status(400).json({ success: false, message: 'Invalid role ID' });
            return;
        }
        const parse = userRoleSchema_1.roleInputSchema.safeParse(req.body);
        if (!parse.success) {
            const firstIssue = parse.error.issues[0];
            const errorMsg = firstIssue ? `${firstIssue.path.join('.') || 'field'}: ${firstIssue.message}` : 'Validation error';
            res.status(400).json({ success: false, message: errorMsg, errors: parse.error.format() });
            return;
        }
        const { name, description, parent_role_id, permissions } = parse.data;
        let client;
        try {
            client = await db_1.default.connect();
            const identity = getRequestUserIdentity(req);
            let effectiveParentRoleId = parent_role_id || null;
            if (effectiveParentRoleId) {
                if (await (0, ensureRoleHierarchySchema_1.wouldCreateRoleCycle)(instituteId, roleId, effectiveParentRoleId)) {
                    res.status(400).json({
                        success: false,
                        message: 'Invalid parent role: a role cannot report to itself or one of its subordinate roles.',
                    });
                    return;
                }
                const parentCheck = await client.query(`SELECT public.fn_ur_check_role_exists($1::uuid, $2::uuid) AS fn_ur_check_role_exists`, [instituteId, effectiveParentRoleId]);
                if (!parentCheck.rows[0]?.fn_ur_check_role_exists) {
                    res.status(400).json({ success: false, message: 'Selected parent role does not exist.' });
                    return;
                }
            }
            if (!identity.isFullAdmin) {
                const hierarchyCtx = await (0, ensureRoleHierarchySchema_1.getRoleHierarchyContext)(instituteId, identity.userId, identity.roleId, identity.roleName);
                if (!hierarchyCtx.descendantRoleIds.includes(roleId)) {
                    res.status(403).json({
                        success: false,
                        message: 'Permission denied: you can only edit roles below your role in the hierarchy.',
                    });
                    return;
                }
                if (!effectiveParentRoleId) {
                    effectiveParentRoleId = hierarchyCtx.ownRoleId;
                }
                if (!effectiveParentRoleId || !hierarchyCtx.visibleRoleIds.includes(effectiveParentRoleId)) {
                    res.status(403).json({
                        success: false,
                        message: 'Parent role must be your own role or a subordinate role in your hierarchy.',
                    });
                    return;
                }
                const actorPerms = await getActorPermissionMatrix(req, instituteId, identity);
                const escalated = findEscalatedPermission(actorPerms, permissions);
                if (escalated) {
                    res.status(403).json({
                        success: false,
                        message: `Permission denied: you cannot grant permissions you do not hold (${escalated.module}: ${escalated.action.replace('can_', '')}).`,
                    });
                    return;
                }
            }
            const roleCtxRes = await client.query(`SELECT public.fn_ur_get_role_for_update($1::uuid, $2::uuid) AS fn_ur_get_role_for_update`, [instituteId, roleId]);
            const roleCtx = roleCtxRes.rows[0]?.fn_ur_get_role_for_update;
            if (!roleCtx) {
                res.status(404).json({ success: false, message: 'Role not found' });
                return;
            }
            const existing = roleCtx.role;
            const updatedName = existing.is_system ? existing.name : name.trim();
            const finalParentId = existing.is_system ? null : effectiveParentRoleId;
            const prevPermsMap = new Map(roleCtx.permissions.map((r) => [r.module, r]));
            const actionLabels = [
                ['can_view', 'View'],
                ['can_add', 'Create'],
                ['can_edit', 'Edit'],
                ['can_delete', 'Delete'],
            ];
            const grantedSummary = [];
            const revokedSummary = [];
            for (const [modName, nextPerms] of Object.entries(permissions)) {
                const prev = prevPermsMap.get(modName);
                const addedActions = [];
                const removedActions = [];
                for (const [key, label] of actionLabels) {
                    const wasEnabled = Boolean(prev?.[key]);
                    const isEnabled = Boolean(nextPerms[key]);
                    if (!wasEnabled && isEnabled)
                        addedActions.push(label);
                    if (wasEnabled && !isEnabled)
                        removedActions.push(label);
                }
                const rawLabel = modName.split('.').pop() || modName;
                const modLabel = rawLabel
                    .replace(/_/g, ' ')
                    .replace(/\b\w/g, (ch) => ch.toUpperCase());
                if (addedActions.length > 0)
                    grantedSummary.push(`${modLabel} (${addedActions.join(', ')})`);
                if (removedActions.length > 0)
                    revokedSummary.push(`${modLabel} (${removedActions.join(', ')})`);
            }
            const changeParts = [];
            if (grantedSummary.length > 0)
                changeParts.push(`Added access: ${grantedSummary.join(', ')}`);
            if (revokedSummary.length > 0)
                changeParts.push(`Removed access: ${revokedSummary.join(', ')}`);
            const auditDescription = changeParts.length > 0
                ? `Updated "${updatedName}" role permissions — ${changeParts.join(' | ')}`
                : `Saved "${updatedName}" role settings (no permission changes)`;
            const permsArray = Object.entries(permissions).map(([modName, perms]) => ({
                module: modName,
                can_view: Boolean(perms.can_view),
                can_add: Boolean(perms.can_add),
                can_edit: Boolean(perms.can_edit),
                can_delete: Boolean(perms.can_delete),
            }));
            await client.query('BEGIN');
            try {
                await client.query(`SELECT public.fn_ur_update_role(
            $1::uuid, $2::uuid, $3::text, $4::text, $5::uuid, $6::jsonb, $7::text, $8::text, $9::text
          )`, [
                    instituteId,
                    roleId,
                    updatedName,
                    description?.trim() || null,
                    finalParentId,
                    JSON.stringify(permsArray),
                    auditDescription,
                    getUserName(req),
                    getClientIp(req),
                ]);
                await client.query('COMMIT');
            }
            catch (txErr) {
                await client.query('ROLLBACK').catch(() => undefined);
                throw txErr;
            }
            res.json({ success: true, message: 'Role permissions updated successfully' });
        }
        catch (err) {
            logger.error({ err }, 'Error updating role');
            res.status(500).json({ success: false, message: 'Failed to update role' });
        }
        finally {
            client?.release();
        }
    },
    deleteRole: async (req, res) => {
        const instituteId = getInstituteId(req);
        const roleId = String(req.params.id || '');
        if (!instituteId || !uuidSchema.safeParse(roleId).success) {
            res.status(400).json({ success: false, message: 'Invalid role ID' });
            return;
        }
        let client;
        try {
            client = await db_1.default.connect();
            const identity = getRequestUserIdentity(req);
            const roleCtxRes = await client.query(`SELECT public.fn_ur_get_role_for_update($1::uuid, $2::uuid) AS fn_ur_get_role_for_update`, [instituteId, roleId]);
            const role = roleCtxRes.rows[0]?.fn_ur_get_role_for_update?.role;
            if (!role) {
                res.status(404).json({ success: false, message: 'Role not found' });
                return;
            }
            if (role.is_system) {
                res.status(400).json({ success: false, message: 'Default system roles cannot be deleted.' });
                return;
            }
            if (!identity.isFullAdmin) {
                const hierarchyCtx = await (0, ensureRoleHierarchySchema_1.getRoleHierarchyContext)(instituteId, identity.userId, identity.roleId, identity.roleName);
                if (!hierarchyCtx.descendantRoleIds.includes(roleId)) {
                    res.status(403).json({
                        success: false,
                        message: 'Permission denied: you can only delete roles below your role in the hierarchy.',
                    });
                    return;
                }
            }
            await client.query(`SELECT public.fn_ur_delete_role($1::uuid, $2::uuid, $3::uuid, $4::text, $5::text, $6::text)`, [instituteId, roleId, role.parent_role_id || null, role.name, getUserName(req), getClientIp(req)]);
            res.json({ success: true, message: 'Role deleted successfully' });
        }
        catch (err) {
            logger.error({ err }, 'Error deleting role');
            res.status(500).json({ success: false, message: 'Failed to delete role' });
        }
        finally {
            client?.release();
        }
    },
    getAuditLogs: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        const rawModule = typeof req.query.module === 'string' ? req.query.module.trim().toLowerCase() : 'all';
        const rawAction = typeof req.query.action === 'string' ? req.query.action.trim().toLowerCase() : '';
        const rawSearch = typeof req.query.search === 'string' ? req.query.search.trim() : '';
        const parsedLimit = Number(req.query.limit);
        const limit = Number.isFinite(parsedLimit) && parsedLimit > 0 ? Math.min(Math.floor(parsedLimit), 500) : 200;
        let client;
        try {
            client = await db_1.default.connect();
            const result = await client.query(`SELECT public.fn_ur_get_audit_logs($1::uuid, $2::text, $3::text, $4::text, $5::int) AS fn_ur_get_audit_logs`, [instituteId, rawModule, rawAction, rawSearch, limit]);
            const resolvedRows = await resolveAuditLogDescriptions(client, instituteId, result.rows[0]?.fn_ur_get_audit_logs || []);
            res.json({ success: true, data: resolvedRows });
        }
        catch (err) {
            logger.error({ err }, 'Error fetching audit logs');
            res.status(500).json({ success: false, message: 'Failed to fetch audit logs' });
        }
        finally {
            client?.release();
        }
    },
    getLoginHistory: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        let client;
        try {
            client = await db_1.default.connect();
            const result = await client.query(`SELECT public.fn_ur_get_login_history($1::uuid) AS fn_ur_get_login_history`, [instituteId]);
            res.json({ success: true, data: result.rows[0]?.fn_ur_get_login_history || [] });
        }
        catch (err) {
            logger.error({ err }, 'Error fetching login history');
            res.status(500).json({ success: false, message: 'Failed to fetch login history' });
        }
        finally {
            client?.release();
        }
    },
    deleteAuditLogs: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        const parsed = userRoleSchema_1.deleteLogsSchema.safeParse(req.body);
        const ids = parsed.success ? parsed.data.ids : [];
        const clearAll = parsed.success ? parsed.data.clear_all : false;
        const rawModule = parsed.success && parsed.data.module ? parsed.data.module.trim().toLowerCase() : 'all';
        if (ids.length === 0 && !clearAll) {
            res.status(400).json({ success: false, message: 'Select at least one record or choose Clear All.' });
            return;
        }
        let client;
        try {
            client = await db_1.default.connect();
            const result = await client.query(`SELECT public.fn_ur_delete_audit_logs($1::uuid, $2::uuid[], $3::text) AS fn_ur_delete_audit_logs`, [instituteId, ids, rawModule]);
            const deletedCount = result.rows[0]?.fn_ur_delete_audit_logs || 0;
            res.json({
                success: true,
                deleted_count: deletedCount,
                message: `Deleted ${deletedCount} audit record(s).`,
            });
        }
        catch (err) {
            logger.error({ err, instituteId }, 'Error deleting audit logs');
            res.status(500).json({ success: false, message: 'Failed to delete audit logs' });
        }
        finally {
            client?.release();
        }
    },
    deleteLoginHistory: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        const parsed = userRoleSchema_1.deleteLogsSchema.safeParse(req.body);
        const ids = parsed.success ? parsed.data.ids : [];
        const clearAll = parsed.success ? parsed.data.clear_all : false;
        if (ids.length === 0 && !clearAll) {
            res.status(400).json({ success: false, message: 'Select at least one record or choose Clear All.' });
            return;
        }
        let client;
        try {
            client = await db_1.default.connect();
            const result = await client.query(`SELECT public.fn_ur_delete_login_history($1::uuid, $2::uuid[]) AS fn_ur_delete_login_history`, [instituteId, ids]);
            const deletedCount = result.rows[0]?.fn_ur_delete_login_history || 0;
            res.json({
                success: true,
                deleted_count: deletedCount,
                message: `Deleted ${deletedCount} login history record(s).`,
            });
        }
        catch (err) {
            logger.error({ err, instituteId }, 'Error deleting login history');
            res.status(500).json({ success: false, message: 'Failed to delete login history' });
        }
        finally {
            client?.release();
        }
    },
    getUserAttendanceCardQrToken: async (req, res) => {
        const instituteId = getInstituteId(req);
        const id = String(req.params.id || '');
        if (!instituteId || !uuidSchema.safeParse(id).success) {
            res.status(400).json({ success: false, message: 'Invalid user ID' });
            return;
        }
        let client;
        try {
            client = await db_1.default.connect();
            const result = await client.query(`SELECT public.fn_ur_get_user_basic($1::uuid, $2::uuid) AS fn_ur_get_user_basic`, [instituteId, id]);
            const user = result.rows[0]?.fn_ur_get_user_basic;
            if (!user) {
                res.status(404).json({ success: false, message: 'User not found' });
                return;
            }
            const token = await (0, staffAttendanceCardQr_1.createStaffAttendanceCardQrToken)(instituteId, user.id);
            res.status(200).json({ success: true, data: { token } });
        }
        catch (err) {
            logger.error({ err, instituteId, userId: id }, 'Could not create user attendance QR code');
            res.status(500).json({ success: false, message: 'Unable to create the user attendance QR code' });
        }
        finally {
            client?.release();
        }
    },
};
exports.default = userRoleService;
//# sourceMappingURL=userRoleService.js.map