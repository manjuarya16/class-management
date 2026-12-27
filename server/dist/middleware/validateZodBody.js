"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const validateZodBody = (schema) => (req, res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
        const errors = {};
        for (const issue of result.error.issues) {
            const field = issue.path.map(String).join('.');
            errors[field] = [...(errors[field] || []), issue.message];
        }
        res.status(400).json({
            success: false,
            message: result.error.issues[0]?.message || 'Validation failed',
            errors,
        });
        return;
    }
    req.body = result.data;
    next();
};
exports.default = validateZodBody;
//# sourceMappingURL=validateZodBody.js.map