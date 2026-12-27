import { useCallback, useMemo } from 'react';
import { useAuthStore } from '@/store/authStore';

export type PermissionAction = 'can_view' | 'can_add' | 'can_edit' | 'can_delete';

export type ModulePermissionEntry = {
  can_view: boolean;
  can_add: boolean;
  can_edit: boolean;
  can_delete: boolean;
};

export type TenantPermissionMatrix = Record<string, ModulePermissionEntry>;

const FULL_ADMIN_ROLE_NAMES = new Set([
  'institution_admin',
  'institution admin',
  'institute admin',
  'super_admin',
  'super admin',
  'superadmin',
  'admin',
  'owner',
  'organization admin',
  'organisation admin',
]);

export const isFullAdminUser = (user: any): boolean => {
  if (!user) return false;
  if (typeof user.is_full_admin === 'boolean') return user.is_full_admin;
  if (user.id && user.institute_id && String(user.id) === String(user.institute_id)) return true;
  const roleName = String(user.role_name || user.role || '')
    .trim()
    .toLowerCase();
  return FULL_ADMIN_ROLE_NAMES.has(roleName);
};

export const isTeacherPortalUser = (user: unknown): boolean => {
  if (!user || typeof user !== 'object') return false;
  const candidate = user as {
    user_type?: unknown;
    staff_type?: unknown;
    role_name?: unknown;
    role?: unknown;
    designation?: unknown;
  };
  if (candidate.user_type === 'student') return false;
  if (typeof candidate.staff_type === 'string' && candidate.staff_type.toLowerCase() === 'teaching') {
    return true;
  }

  const roleText = [candidate.role_name, candidate.role, candidate.designation]
    .filter((value): value is string => typeof value === 'string')
    .join(' ')
    .toLowerCase();
  return /(teacher|faculty|lecturer|instructor|professor|tutor)/i.test(roleText)
    || (typeof window !== 'undefined' && window.localStorage.getItem('teacherPortalMode') === 'true');
};

export const hasPermission = (
  user: any,
  moduleKey?: string | string[],
  action: PermissionAction = 'can_view',
): boolean => {
  if (!user) return false;
  if (!moduleKey) return true;
  if (isFullAdminUser(user)) return true;

  const perms = (user.permissions || {}) as TenantPermissionMatrix;
  const keys = Array.isArray(moduleKey) ? moduleKey : [moduleKey];
  return keys.some((k) => Boolean(perms[k]?.[action]));
};

export const getUserBranchScope = (user: any): {
  isBranchRestricted: boolean;
  branchIds: string[];
  isBatchRestricted: boolean;
  batchIds: string[];
} => {
  if (!user || isFullAdminUser(user)) {
    return { isBranchRestricted: false, branchIds: [], isBatchRestricted: false, batchIds: [] };
  }
  const branchIds = Array.isArray(user.branch_ids) ? user.branch_ids.filter((id: unknown) => typeof id === 'string') : [];
  const batchIds = Array.isArray(user.batch_ids) ? user.batch_ids.filter((id: unknown) => typeof id === 'string') : [];
  const isBranchRestricted = user.branch_access_scope === 'assigned_branches';
  const isBatchRestricted = user.batch_access_scope === 'assigned_batches';
  return {
    isBranchRestricted,
    branchIds: isBranchRestricted ? branchIds : [],
    isBatchRestricted,
    batchIds: isBatchRestricted ? batchIds : [],
  };
};

export const usePermissions = () => {
  const user = useAuthStore((state) => state.user);
  const fullAdmin = useMemo(() => isFullAdminUser(user), [user]);
  const scope = useMemo(() => getUserBranchScope(user), [user]);

  const can = useCallback(
    (moduleKey: string | string[], action: PermissionAction = 'can_view') =>
      hasPermission(user, moduleKey, action),
    [user],
  );

  const canAny = useCallback(
    (rules: Array<[string, PermissionAction]>) =>
      Boolean(user) && (fullAdmin || rules.some(([mod, act]) => hasPermission(user, mod, act))),
    [user, fullAdmin],
  );

  return {
    user,
    isFullAdmin: fullAdmin,
    ...scope,
    can,
    canAny,
  };
};
