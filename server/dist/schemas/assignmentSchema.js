"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.assignmentIdSchema = exports.assignmentStatusSchema = exports.assignmentGradeSchema = exports.studentAssignmentDraftSchema = exports.studentSubmissionSchema = exports.assignmentInputSchema = void 0;
const zod_1 = require("zod");
const uuidSchema = zod_1.z.string().uuid();
const attachmentSchema = zod_1.z.object({
    file_name: zod_1.z.string().trim().min(1).max(255),
    mime_type: zod_1.z.string().trim().min(1).max(150),
    content_base64: zod_1.z.string().min(1).max(12_000_000),
});
exports.assignmentInputSchema = zod_1.z.object({
    title: zod_1.z.string().trim().min(1).max(200),
    description: zod_1.z.string().max(100_000).default(''),
    question: zod_1.z.string().max(100_000).refine(value => value.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ').trim().length > 0, 'Assignment question is required'),
    course_id: uuidSchema,
    subject_id: uuidSchema,
    branch_id: uuidSchema.nullable().optional().default(null),
    batch_id: uuidSchema.nullable().optional().default(null),
    due_at: zod_1.z.string().datetime({ offset: true }),
    max_score: zod_1.z.coerce.number().min(0).max(999_999.99).default(100),
    status: zod_1.z.enum(['active', 'inactive']).default('active'),
    attachments: zod_1.z.array(attachmentSchema).max(5).default([]),
});
exports.studentSubmissionSchema = zod_1.z.object({
    answer: zod_1.z.string().max(50_000).default(''),
    attachments: zod_1.z.array(attachmentSchema).max(5).default([]),
});
exports.studentAssignmentDraftSchema = zod_1.z.object({
    answer: zod_1.z.string().max(50_000).default(''),
    attachments: zod_1.z.array(attachmentSchema).max(5).default([]),
});
exports.assignmentGradeSchema = zod_1.z.object({
    score: zod_1.z.coerce.number().min(0).max(999_999.99),
    feedback: zod_1.z.string().trim().max(5_000).default(''),
});
exports.assignmentStatusSchema = zod_1.z.object({
    status: zod_1.z.enum(['active', 'inactive']),
});
exports.assignmentIdSchema = uuidSchema;
//# sourceMappingURL=assignmentSchema.js.map