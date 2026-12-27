"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.runReportQuerySchema = exports.reportCategorySchema = void 0;
const zod_1 = require("zod");
exports.reportCategorySchema = zod_1.z.enum([
    'students',
    'admissions',
    'academics',
    'attendance',
    'fees',
    'financial',
    'examinations',
]);
const optionalUuidSchema = zod_1.z.preprocess((val) => (typeof val === 'string' && val.trim() === '' ? undefined : val), zod_1.z.string().uuid().optional());
const optionalDateSchema = zod_1.z.preprocess((val) => (typeof val === 'string' && val.trim() === '' ? undefined : val), zod_1.z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional());
exports.runReportQuerySchema = zod_1.z.object({
    category: zod_1.z.preprocess((val) => (typeof val === 'string' && val.trim() ? val.trim().toLowerCase() : 'students'), exports.reportCategorySchema),
    report_type: zod_1.z.preprocess((val) => (typeof val === 'string' ? val.trim().toLowerCase() : ''), zod_1.z.string().max(80).default('')),
    from_date: optionalDateSchema,
    to_date: optionalDateSchema,
    branch_id: optionalUuidSchema,
    course_id: optionalUuidSchema,
    batch_id: optionalUuidSchema,
});
//# sourceMappingURL=reportSchema.js.map