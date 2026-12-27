import type { SuperAdminUser } from '@/interfaces/superAdminUser';

export const hasSuperAdminPermission = (
  user: SuperAdminUser | null,
  permission: string
): boolean => {
  if (!user) return false;
  if (user.is_platform_owner === true) return true;
  if (Array.isArray(user.permissions)) return user.permissions.includes(permission);

  return user.is_super_admin === true &&
    (user.id === 0 || user.role_name === 'Super Admin');
};
