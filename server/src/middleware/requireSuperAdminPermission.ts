import type { NextFunction, Request, Response } from 'express';
import type { JwtPayload } from 'jsonwebtoken';

interface SuperAdminClaims extends JwtPayload {
  is_platform_owner?: boolean;
  is_super_admin?: boolean;
  id?: string | number;
  role_name?: string;
  permissions?: unknown;
}

const requireSuperAdminPermission = (permission: string) => (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const user = req.user as SuperAdminClaims | undefined;
  const permissions = Array.isArray(user?.permissions) ? user.permissions : [];

  const hasExplicitPermissions = Array.isArray(user?.permissions);
  const isLegacySuperAdmin =
    user?.is_super_admin === true &&
    !hasExplicitPermissions &&
    (user.id === 0 || user.role_name === 'Super Admin');

  if (
    user?.is_platform_owner === true ||
    (hasExplicitPermissions && permissions.includes(permission)) ||
    isLegacySuperAdmin
  ) {
    next();
    return;
  }

  res.status(403).json({ success: false, message: 'You do not have permission to perform this action.' });
};

export default requireSuperAdminPermission;
