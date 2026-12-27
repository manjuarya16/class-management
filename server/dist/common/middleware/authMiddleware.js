"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.checkAuth = checkAuth;
function checkAuth(req, res, next) {
    const user = req.user;
    if (!user) {
        return res.status(401).json({ success: false, message: 'Unauthorized' });
    }
    next();
}
//# sourceMappingURL=authMiddleware.js.map