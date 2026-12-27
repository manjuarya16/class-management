"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const userRoleService_1 = __importDefault(require("@src/services/userRoleService"));
const historyService_1 = __importDefault(require("@src/services/historyService"));
const passport_1 = require("@src/passport/passport");
const requireTenantPermission_1 = require("@src/middleware/requireTenantPermission");
const userRoleRouter = (0, express_1.Router)();
// Require authenticated user
userRoleRouter.use(passport_1.jwtAuth);
// Users CRUD & actions (for_dropdown=true allows batch/course creators to pick teachers in their branch)
userRoleRouter.get('/users', (req, res, next) => {
    if (String(req.query.for_dropdown || '').toLowerCase() === 'true') {
        return (0, requireTenantPermission_1.requireAnyPermission)([
            ['users_roles', 'can_view'],
            ['batches', 'can_add'],
            ['batches', 'can_edit'],
            ['courses', 'can_add'],
        ])(req, res, next);
    }
    return (0, requireTenantPermission_1.requirePermission)('users_roles', 'can_view')(req, res, next);
}, userRoleService_1.default.getUsers);
userRoleRouter.post('/users', (0, requireTenantPermission_1.requirePermission)('users_roles', 'can_add'), userRoleService_1.default.createUser);
userRoleRouter.get('/users/:id/attendance-card-qr', (0, requireTenantPermission_1.requireAnyPermission)([['users_roles', 'can_view'], ['attendance', 'can_view']]), userRoleService_1.default.getUserAttendanceCardQrToken);
userRoleRouter.put('/users/:id', (0, requireTenantPermission_1.requirePermission)('users_roles', 'can_edit'), userRoleService_1.default.updateUser);
userRoleRouter.patch('/users/:id/status', (0, requireTenantPermission_1.requirePermission)('users_roles', 'can_edit'), userRoleService_1.default.toggleUserStatus);
userRoleRouter.post('/users/:id/reset-password', (0, requireTenantPermission_1.requirePermission)('users_roles', 'can_edit'), userRoleService_1.default.resetPassword);
userRoleRouter.delete('/users/:id', (0, requireTenantPermission_1.requirePermission)('users_roles', 'can_delete'), userRoleService_1.default.deleteUser);
// Roles & Permissions CRUD
userRoleRouter.get('/roles', (0, requireTenantPermission_1.requirePermission)('users_roles', 'can_view'), userRoleService_1.default.getRoles);
userRoleRouter.post('/roles', (0, requireTenantPermission_1.requirePermission)('users_roles', 'can_add'), userRoleService_1.default.createRole);
userRoleRouter.put('/roles/:id', (0, requireTenantPermission_1.requirePermission)('users_roles', 'can_edit'), userRoleService_1.default.updateRole);
userRoleRouter.delete('/roles/:id', (0, requireTenantPermission_1.requirePermission)('users_roles', 'can_delete'), userRoleService_1.default.deleteRole);
// Logs & History
userRoleRouter.get('/audit-logs', (0, requireTenantPermission_1.requirePermission)('history', 'can_view'), historyService_1.default.getAuditLogs);
userRoleRouter.delete('/audit-logs', (0, requireTenantPermission_1.requirePermission)('history', 'can_delete'), historyService_1.default.deleteAuditLogs);
userRoleRouter.get('/login-history', (0, requireTenantPermission_1.requirePermission)('history', 'can_view'), historyService_1.default.getLoginHistory);
userRoleRouter.delete('/login-history', (0, requireTenantPermission_1.requirePermission)('history', 'can_delete'), historyService_1.default.deleteLoginHistory);
exports.default = userRoleRouter;
//# sourceMappingURL=userRoleRoute.js.map