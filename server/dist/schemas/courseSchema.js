"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.updateSubjectCoursesSchema = exports.subjectSchema = exports.feeTypeSchema = exports.academicLevelSchema = exports.categorySchema = exports.updateCourseSchema = exports.createCourseSchema = exports.feeComponentInputSchema = void 0;
const zod_1 = require("zod");
exports.feeComponentInputSchema = zod_1.z.object({
    id: zod_1.z.string().uuid().optional().nullable(),
    branch_id: zod_1.z.string().uuid().optional().nullable(),
    name: zod_1.z.string().optional().default('Course Fee'),
    component_type: zod_1.z.string().optional().default('tuition'),
    amount: zod_1.z.coerce.number().nonnegative().default(0),
    due_date: zod_1.z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().or(zod_1.z.literal('')),
    is_payable_on_apply: zod_1.z.boolean().optional().default(false),
    is_refundable: zod_1.z.boolean().optional().default(false),
    tax_percent: zod_1.z.coerce.number().nonnegative().optional().default(0),
});
exports.createCourseSchema = zod_1.z.object({
    name: zod_1.z.string().min(2, 'Course name must have at least 2 characters'),
    code: zod_1.z.string().optional(),
    branch_id: zod_1.z.string().uuid().optional().nullable(),
    branch_ids: zod_1.z.array(zod_1.z.string().uuid()).optional(),
    category: zod_1.z.string().optional(),
    category_id: zod_1.z.string().uuid().optional().nullable(),
    level: zod_1.z.string().default('Undergraduate'),
    description: zod_1.z.string().optional().default(''),
    syllabus: zod_1.z.string().optional().default(''),
    duration_value: zod_1.z.coerce.number().int().min(1, 'Course duration is required and must be at least 1'),
    duration_unit: zod_1.z.string().trim().min(1, 'Duration unit is required'),
    mode: zod_1.z.string().optional().default('offline'),
    eligibility: zod_1.z.string().optional().default(''),
    prerequisites: zod_1.z.string().optional().default(''),
    brochure_url: zod_1.z.string().optional().nullable(),
    is_public: zod_1.z.boolean().optional().default(true),
    status: zod_1.z.string().optional().default('active'),
    subject_ids: zod_1.z.array(zod_1.z.string()).optional().default([]),
    extra: zod_1.z.record(zod_1.z.string(), zod_1.z.unknown()).optional().default({}),
    fee_components: zod_1.z.array(exports.feeComponentInputSchema).optional().default([]),
});
exports.updateCourseSchema = exports.createCourseSchema.partial();
exports.categorySchema = zod_1.z.object({
    name: zod_1.z.string().min(2),
    code: zod_1.z.string().optional(),
    description: zod_1.z.string().optional().default(''),
    status: zod_1.z.enum(['Active', 'Inactive', 'active', 'inactive']).default('Active'),
});
exports.academicLevelSchema = zod_1.z.object({
    name: zod_1.z.string().trim().min(2, 'Academic level name must have at least 2 characters').max(120),
    code: zod_1.z.string().trim().max(60).optional(),
    description: zod_1.z.string().optional().default(''),
    status: zod_1.z.enum(['Active', 'Inactive', 'active', 'inactive']).default('Active'),
});
exports.feeTypeSchema = zod_1.z.object({
    name: zod_1.z.string().trim().min(2, 'Fee type name must have at least 2 characters').max(120),
    code: zod_1.z.string().trim().max(80).optional(),
    description: zod_1.z.string().optional().default(''),
    status: zod_1.z.enum(['Active', 'Inactive', 'active', 'inactive']).default('Active'),
});
exports.subjectSchema = zod_1.z.object({
    code: zod_1.z.string().min(2),
    name: zod_1.z.string().min(2),
    type: zod_1.z.enum(['Core', 'Elective', 'Practical', 'Theory', 'core', 'elective', 'practical', 'theory']).default('Core'),
    credits: zod_1.z.coerce.number().nonnegative().default(3.0),
    description: zod_1.z.string().optional().default(''),
    status: zod_1.z
        .enum([
        'Active',
        'Inactive',
        'Cancelled',
        'Suspended',
        'Discontinued',
        'active',
        'inactive',
        'cancelled',
        'suspended',
        'discontinued',
    ])
        .default('Active'),
});
exports.updateSubjectCoursesSchema = zod_1.z.object({
    course_ids: zod_1.z.array(zod_1.z.string().uuid()),
});
//# sourceMappingURL=courseSchema.js.map