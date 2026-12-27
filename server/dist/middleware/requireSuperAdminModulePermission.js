"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const requireSuperAdminPermission_1 = __importDefault(require("@src/middleware/requireSuperAdminPermission"));
const superAdminModuleSchemas_1 = require("@src/schemas/superAdminModuleSchemas");
const modulePermissionPrefix = {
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
const requireSuperAdminModulePermission = (action) => (req, res, next) => {
    const module = String(req.params.moduleKey);
    if (!(0, superAdminModuleSchemas_1.isPlatformModuleKey)(module)) {
        res.status(404).json({ success: false, message: 'Unknown platform module.' });
        return;
    }
    const prefix = modulePermissionPrefix[module];
    if (!prefix) {
        res.status(403).json({ success: false, message: 'This platform module cannot be changed.' });
        return;
    }
    const effectiveAction = (module === 'access-management' || module === 'smtp') && action !== 'view'
        ? 'edit'
        : action;
    (0, requireSuperAdminPermission_1.default)(`platform.${prefix}.${effectiveAction}`)(req, res, next);
};
exports.default = requireSuperAdminModulePermission;
//# sourceMappingURL=requireSuperAdminModulePermission.js.map