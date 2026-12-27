import type { NextFunction, Request, Response } from 'express';
import requireSuperAdminPermission from '@src/middleware/requireSuperAdminPermission';
import { isPlatformModuleKey } from '@src/schemas/superAdminModuleSchemas';

type ModuleAction = 'view' | 'create' | 'edit' | 'delete';

const modulePermissionPrefix: Record<string, string> = {
  domains: 'domains',
  subscriptions: 'subscriptions',
  payments: 'payments',
  users: 'users',
  roles: 'roles',
  'access-management': 'access_management',
  demos: 'demos',
  pricing: 'pricing',
  'email-templates': 'email_templates',
  smtp: 'smtp',
  notifications: 'notifications',
};

const requireSuperAdminModulePermission = (action: ModuleAction) => (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const module = String(req.params.moduleKey);
  if (!isPlatformModuleKey(module)) {
    res.status(404).json({ success: false, message: 'Unknown platform module.' });
    return;
  }

  const prefix = modulePermissionPrefix[module];
  if (!prefix) {
    res.status(403).json({ success: false, message: 'This platform module cannot be changed.' });
    return;
  }

  const effectiveAction =
    (module === 'access-management' || module === 'smtp') && action !== 'view'
      ? 'edit'
      : action;
  requireSuperAdminPermission(`platform.${prefix}.${effectiveAction}`)(req, res, next);
};

export default requireSuperAdminModulePermission;
