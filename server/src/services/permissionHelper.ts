import type { Pool, PoolClient } from 'pg';
import pool from '@src/db/db';
import type {
  AssignedRoleSummary,
  ModulePermission,
  PermissionAction,
  TenantPermissionMatrix,
} from '@src/interfaces/permissionInterface';

export type { AssignedRoleSummary, ModulePermission, PermissionAction, TenantPermissionMatrix };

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

export const isFullAdminRole = (roleName: unknown, userId?: unknown, instituteId?: unknown): boolean => {
  if (typeof userId === 'string' && typeof instituteId === 'string' && userId === instituteId) {
    return true;
  }
  if (typeof roleName !== 'string') return false;
  const normalized = roleName.trim().toLowerCase().replace(/\s+/g, ' ');
  return FULL_ACCESS_ROLES.has(normalized);
};

export const buildFullPermissionMatrix = (): TenantPermissionMatrix => {
  const matrix: TenantPermissionMatrix = {};
  for (const mod of ALL_MODULES) {
    matrix[mod] = { can_view: true, can_add: true, can_edit: true, can_delete: true };
  }
  return matrix;
};

export const resolveTenantPermissions = async (
  instituteId: string,
  userId: string | undefined,
  roleName: string | null | undefined,
  roleId?: string | number | null,
): Promise<{ isFullAdmin: boolean; permissions: TenantPermissionMatrix }> => {
  if (isFullAdminRole(roleName, userId, instituteId)) {
    return { isFullAdmin: true, permissions: buildFullPermissionMatrix() };
  }

  const normalizedRoleId = typeof roleId === 'string' && ROLE_UUID_PATTERN.test(roleId)
    ? roleId
    : null;
  const normalizedRoleName = String(roleName || '').trim() || null;
  if (!normalizedRoleId && !normalizedRoleName) {
    return { isFullAdmin: false, permissions: {} };
  }

  let client: PoolClient | undefined;
  try {
    client = await pool.connect();
    const res = await client.query<{
      module: string;
      can_view: boolean;
      can_add: boolean;
      can_edit: boolean;
      can_delete: boolean;
    }>(
      `SELECT module, can_view, can_add, can_edit, can_delete
       FROM public.fn_resolve_tenant_permissions($1::uuid, $2::uuid, $3::text)`,
      [instituteId, normalizedRoleId, normalizedRoleName],
    );

    const permissions: TenantPermissionMatrix = {};
    for (const row of res.rows) {
      permissions[row.module] = {
        can_view: Boolean(row.can_view),
        can_add: Boolean(row.can_add),
        can_edit: Boolean(row.can_edit),
        can_delete: Boolean(row.can_delete),
      };
    }
    return { isFullAdmin: false, permissions };
  } finally {
    client?.release();
  }
};

/** Returns all roles assigned to a tenant user, falling back to their primary role_name. */
export const getUserAssignedRoles = async (
  dbClient: Pool | PoolClient,
  instituteId: string,
  userId: string,
  fallbackRoleName?: string | null,
): Promise<AssignedRoleSummary[]> => {
  const res = await dbClient.query<{
    id: string;
    name: string;
    is_system: boolean;
    is_primary: boolean;
  }>(
    `SELECT id, name, is_system, is_primary
     FROM public.fn_get_user_assigned_roles($1::uuid, $2::uuid, $3::text)`,
    [instituteId, userId, fallbackRoleName ?? null],
  );
  return res.rows.map((row) => ({
    id: row.id,
    name: row.name,
    is_system: Boolean(row.is_system),
    is_primary: Boolean(row.is_primary),
  }));
};

export const DEFAULT_TEACHER_ROLE_PERMISSIONS: ReadonlyArray<readonly [string, boolean, boolean, boolean, boolean]> = [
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

export const ensureDefaultTeacherRole = async (
  dbClient: Pool | PoolClient,
  instituteId: string,
): Promise<string> => {
  const payload = DEFAULT_TEACHER_ROLE_PERMISSIONS.map(([module, can_view, can_add, can_edit, can_delete]) => ({
    module,
    can_view,
    can_add,
    can_edit,
    can_delete,
  }));
  const res = await dbClient.query<{ fn_ensure_default_teacher_role: string }>(
    `SELECT public.fn_ensure_default_teacher_role($1::uuid, $2::jsonb) AS fn_ensure_default_teacher_role`,
    [instituteId, JSON.stringify(payload)],
  );
  return res.rows[0]!.fn_ensure_default_teacher_role;
};
