"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.superAdminLoginSchema = exports.tenantLoginSchema = void 0;
const joi_1 = __importDefault(require("joi"));
const zod_1 = require("zod");
exports.tenantLoginSchema = joi_1.default.object({
    username: joi_1.default.string().trim().lowercase().email().required(),
    password: joi_1.default.string().min(6).max(128).required(),
    slug: joi_1.default.string()
        .trim()
        .lowercase()
        .max(100)
        .pattern(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
        .optional()
        .allow('', null)
        .messages({
        'string.pattern.base': 'Enter a valid institution slug.',
    }),
});
exports.superAdminLoginSchema = zod_1.z.object({
    email: zod_1.z.string().trim().toLowerCase().email().min(1).max(150),
    password: zod_1.z.string().min(6).max(128),
});
//# sourceMappingURL=authSchemas.js.map