"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const validateBody = (schema) => (req, res, next) => {
    const { error, value } = schema.validate(req.body, {
        abortEarly: false,
        convert: true,
        stripUnknown: true,
    });
    if (error) {
        const errors = {};
        for (const detail of error.details) {
            const field = detail.path.join('.');
            errors[field] = [...(errors[field] || []), detail.message];
        }
        res.status(400).json({
            success: false,
            message: error.details[0]?.message || 'Validation failed',
            errors,
        });
        return;
    }
    req.body = value;
    next();
};
exports.default = validateBody;
//# sourceMappingURL=validateBody.js.map