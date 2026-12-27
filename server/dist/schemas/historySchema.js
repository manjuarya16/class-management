"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.deleteLoginHistorySchema = exports.deleteAuditLogsSchema = exports.auditLogsQuerySchema = void 0;
const zod_1 = require("zod");
exports.auditLogsQuerySchema = zod_1.z.object({
    module: zod_1.z.preprocess((val) => (typeof val === 'string' && val.trim() ? val.trim().toLowerCase() : 'all'), zod_1.z.string().max(80)),
    action: zod_1.z.preprocess((val) => (typeof val === 'string' && val.trim() ? val.trim().toLowerCase() : 'all'), zod_1.z.string().max(80)),
    search: zod_1.z.preprocess((val) => (typeof val === 'string' && val.trim() ? val.trim() : undefined), zod_1.z.string().max(200).optional()),
    limit: zod_1.z.preprocess((val) => (val === undefined || val === '' ? 200 : Number(val)), zod_1.z.number().int().min(1).max(500).default(200)),
});
exports.deleteAuditLogsSchema = zod_1.z
    .object({
    ids: zod_1.z.array(zod_1.z.string().uuid()).optional().default([]),
    module: zod_1.z.preprocess((val) => (typeof val === 'string' && val.trim() ? val.trim().toLowerCase() : 'all'), zod_1.z.string().max(80).default('all')),
    clear_all: zod_1.z.boolean().optional().default(false),
})
    .refine((data) => data.ids.length > 0 || data.clear_all === true, {
    message: 'Select at least one record or choose Clear All.',
});
exports.deleteLoginHistorySchema = zod_1.z
    .object({
    ids: zod_1.z.array(zod_1.z.string().uuid()).optional().default([]),
    clear_all: zod_1.z.boolean().optional().default(false),
})
    .refine((data) => data.ids.length > 0 || data.clear_all === true, {
    message: 'Select at least one record or choose Clear All.',
});
//# sourceMappingURL=historySchema.js.map