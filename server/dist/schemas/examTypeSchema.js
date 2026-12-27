"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.examTypeInputSchema = void 0;
const zod_1 = require("zod");
exports.examTypeInputSchema = zod_1.z.object({
    name: zod_1.z.string().trim().min(1, 'Exam category name is required').max(150),
    short_code: zod_1.z.string().trim().min(1, 'Short code is required').max(30),
    assessment_category: zod_1.z.enum(['Formative', 'Summative']),
    academic_year: zod_1.z.string().trim().min(1, 'Academic year is required').max(20),
    total_marks: zod_1.z.coerce.number().positive().max(100_000),
    pass_marks: zod_1.z.coerce.number().nonnegative().max(100_000),
    duration: zod_1.z.string().trim().min(1, 'Duration is required').max(50),
    weightage: zod_1.z.coerce.number().min(0).max(100),
    status: zod_1.z.enum(['active', 'inactive']),
    description: zod_1.z.string().trim().max(2_000).optional().default(''),
}).refine(input => input.pass_marks <= input.total_marks, {
    message: 'Pass marks cannot exceed total marks',
    path: ['pass_marks'],
});
//# sourceMappingURL=examTypeSchema.js.map