"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.admissionDocumentVerificationSchema = void 0;
const zod_1 = require("zod");
exports.admissionDocumentVerificationSchema = zod_1.z.union([
    zod_1.z
        .object({
        storage_key: zod_1.z.string().trim().min(1),
        status: zod_1.z.enum(['pending', 'verified', 'rejected']).optional().default('verified'),
        reviewer_note: zod_1.z.string().trim().max(1000).optional().default(''),
    })
        .superRefine((data, ctx) => {
        if (data.status === 'rejected' && !data.reviewer_note.trim()) {
            ctx.addIssue({
                code: 'custom',
                path: ['reviewer_note'],
                message: 'Please provide a reason when rejecting a document.',
            });
        }
    }),
    zod_1.z.object({
        mark_all: zod_1.z.literal(true),
    }),
]);
//# sourceMappingURL=admissionDocumentVerificationSchema.js.map