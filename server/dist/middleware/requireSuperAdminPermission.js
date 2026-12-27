"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const requireSuperAdminPermission = (permission) => (req, res, next) => {
    const user = req.user;
    const permissions = Array.isArray(user?.permissions) ? user.permissions : [];
    const hasExplicitPermissions = Array.isArray(user?.permissions);
    const isLegacySuperAdmin = user?.is_super_admin === true &&
        !hasExplicitPermissions &&
        (user.id === 0 || user.role_name === 'Super Admin');
    if (user?.is_platform_owner === true ||
        (hasExplicitPermissions && permissions.includes(permission)) ||
        isLegacySuperAdmin) {
        next();
        return;
    }
    res.status(403).json({ success: false, message: 'You do not have permission to perform this action.' });
};
exports.default = requireSuperAdminPermission;
//# sourceMappingURL=requireSuperAdminPermission.js.map