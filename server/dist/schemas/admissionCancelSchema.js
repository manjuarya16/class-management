"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.admissionCancelSchema = void 0;
const zod_1 = require("zod");
exports.admissionCancelSchema = zod_1.z.object({
    reason: zod_1.z.enum([
        'document_verification_failed',
        'student_withdrawal',
        'admission_cancelled',
        'other',
    ]),
    notes: zod_1.z.string().trim().min(3, 'Please provide a reason or note for cancelling this admission').max(2000),
    target_status: zod_1.z.enum(['withdrawn', 'rejected']).optional().default('withdrawn'),
});
//# sourceMappingURL=admissionCancelSchema.js.map