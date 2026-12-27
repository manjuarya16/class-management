import { Router } from 'express';
import userRoleService from '@src/services/userRoleService';
import historyService from '@src/services/historyService';
import { jwtAuth } from '@src/passport/passport';
import { requireAnyPermission, requirePermission } from '@src/middleware/requireTenantPermission';

const userRoleRouter = Router();

// Require authenticated user
userRoleRouter.use(jwtAuth);

// Users CRUD & actions (for_dropdown=true allows batch/course creators to pick teachers in their branch)
userRoleRouter.get('/users', (req, res, next) => {
  if (String(req.query.for_dropdown || '').toLowerCase() === 'true') {
    return requireAnyPermission([
      ['users_roles', 'can_view'],
      ['batches', 'can_add'],
      ['batches', 'can_edit'],
      ['courses', 'can_add'],
    ])(req, res, next);
  }
  return requirePermission('users_roles', 'can_view')(req, res, next);
}, userRoleService.getUsers);
userRoleRouter.post('/users', requirePermission('users_roles', 'can_add'), userRoleService.createUser);
userRoleRouter.get('/users/:id/attendance-card-qr', requireAnyPermission([['users_roles', 'can_view'], ['attendance', 'can_view']]), userRoleService.getUserAttendanceCardQrToken);
userRoleRouter.put('/users/:id', requirePermission('users_roles', 'can_edit'), userRoleService.updateUser);
userRoleRouter.patch('/users/:id/status', requirePermission('users_roles', 'can_edit'), userRoleService.toggleUserStatus);
userRoleRouter.post('/users/:id/reset-password', requirePermission('users_roles', 'can_edit'), userRoleService.resetPassword);
userRoleRouter.delete('/users/:id', requirePermission('users_roles', 'can_delete'), userRoleService.deleteUser);

// Roles & Permissions CRUD
userRoleRouter.get('/roles', requirePermission('users_roles', 'can_view'), userRoleService.getRoles);
userRoleRouter.post('/roles', requirePermission('users_roles', 'can_add'), userRoleService.createRole);
userRoleRouter.put('/roles/:id', requirePermission('users_roles', 'can_edit'), userRoleService.updateRole);
userRoleRouter.delete('/roles/:id', requirePermission('users_roles', 'can_delete'), userRoleService.deleteRole);

// Logs & History
userRoleRouter.get('/audit-logs', requirePermission('history', 'can_view'), historyService.getAuditLogs);
userRoleRouter.delete('/audit-logs', requirePermission('history', 'can_delete'), historyService.deleteAuditLogs);
userRoleRouter.get('/login-history', requirePermission('history', 'can_view'), historyService.getLoginHistory);
userRoleRouter.delete('/login-history', requirePermission('history', 'can_delete'), historyService.deleteLoginHistory);

export default userRoleRouter;
