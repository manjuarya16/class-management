"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ensureDefaultTeacherRole = exports.DEFAULT_TEACHER_ROLE_PERMISSIONS = exports.getUserAssignedRoles = exports.resolveTenantPermissions = exports.buildFullPermissionMatrix = exports.isFullAdminRole = void 0;
const db_1 = __importDefault(require("@src/db/db"));
const ALL_MODULES = [
    'dashboard',
    'students',
    'admissions',
    'courses',
    'batches',
    'attendance',
    'fees',
    'finance',
    'examinations',
    'learning',
    'communication',
    'reports',
    'branches',
    'users_roles',
    'settings',
    'teacher_portal',
];
const FULL_ACCESS_ROLES = new Set([
    'institution admin',
    'institute admin',
    'super admin',
    'super_admin',
    'super admin / institute owner',
    'institute owner',
    'owner',
]);
const ROLE_UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isFullAdminRole = (roleName, userId, instituteId) => {
    if (typeof userId === 'string' && typeof instituteId === 'string' && userId === instituteId) {
        return true;
    }
    if (typeof roleName !== 'string')
        return false;
    const normalized = roleName.trim().toLowerCase().replace(/\s+/g, ' ');
    return FULL_ACCESS_ROLES.has(normalized);
};
exports.isFullAdminRole = isFullAdminRole;
const buildFullPermissionMatrix = () => {
    const matrix = {};
    for (const mod of ALL_MODULES) {
        matrix[mod] = { can_view: true, can_add: true, can_edit: true, can_delete: true };
    }
    return matrix;
};
exports.buildFullPermissionMatrix = buildFullPermissionMatrix;
const resolveTenantPermissions = async (instituteId, userId, roleName, roleId) => {
    if ((0, exports.isFullAdminRole)(roleName, userId, instituteId)) {
        return { isFullAdmin: true, permissions: (0, exports.buildFullPermissionMatrix)() };
    }
    const normalizedRoleId = typeof roleId === 'string' && ROLE_UUID_PATTERN.test(roleId)
        ? roleId
        : null;
    const normalizedRoleName = String(roleName || '').trim() || null;
    if (!normalizedRoleId && !normalizedRoleName) {
        return { isFullAdmin: false, permissions: {} };
    }
    let client;
    try {
        client = await db_1.default.connect();
        const res = await client.query(`SELECT module, can_view, can_add, can_edit, can_delete
       FROM public.fn_resolve_tenant_permissions($1::uuid, $2::uuid, $3::text)`, [instituteId, normalizedRoleId, normalizedRoleName]);
        const permissions = {};
        for (const row of res.rows) {
            permissions[row.module] = {
                can_view: Boolean(row.can_view),
                can_add: Boolean(row.can_add),
                can_edit: Boolean(row.can_edit),
                can_delete: Boolean(row.can_delete),
            };
        }
        return { isFullAdmin: false, permissions };
    }
    finally {
        client?.release();
    }
};
exports.resolveTenantPermissions = resolveTenantPermissions;
/** Returns all roles assigned to a tenant user, falling back to their primary role_name. */
const getUserAssignedRoles = async (dbClient, instituteId, userId, fallbackRoleName) => {
    const res = await dbClient.query(`SELECT id, name, is_system, is_primary
     FROM public.fn_get_user_assigned_roles($1::uuid, $2::uuid, $3::text)`, [instituteId, userId, fallbackRoleName ?? null]);
    return res.rows.map((row) => ({
        id: row.id,
        name: row.name,
        is_system: Boolean(row.is_system),
        is_primary: Boolean(row.is_primary),
    }));
};
exports.getUserAssignedRoles = getUserAssignedRoles;
exports.DEFAULT_TEACHER_ROLE_PERMISSIONS = [
    ['teacher_portal', true, true, true, true],
    ['attendance', true, true, true, false],
    ['batches', true, false, false, false],
    ['communication', true, true, false, false],
    ['courses', true, false, false, false],
    ['dashboard', true, false, false, false],
    ['examinations', true, true, true, false],
    ['learning', true, true, true, true],
    ['reports', true, false, false, false],
    ['students', true, false, false, false],
];
const ensureDefaultTeacherRole = async (dbClient, instituteId) => {
    const payload = exports.DEFAULT_TEACHER_ROLE_PERMISSIONS.map(([module, can_view, can_add, can_edit, can_delete]) => ({
        module,
        can_view,
        can_add,
        can_edit,
        can_delete,
    }));
    const res = await dbClient.query(`SELECT public.fn_ensure_default_teacher_role($1::uuid, $2::jsonb) AS fn_ensure_default_teacher_role`, [instituteId, JSON.stringify(payload)]);
    return res.rows[0].fn_ensure_default_teacher_role;
};
exports.ensureDefaultTeacherRole = ensureDefaultTeacherRole;
//# sourceMappingURL=permissionHelper.js.map