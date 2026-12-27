"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const checkSuperAdmin = (req, res, next) => {
    const user = req.user;
    if (user?.is_super_admin !== true) {
        res.status(403).json({ success: false, message: 'Super admin access required' });
        return;
    }
    next();
};
exports.default = checkSuperAdmin;
//# sourceMappingURL=checkSuperAdmin.js.map