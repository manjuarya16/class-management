"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.admissionRefundSchema = void 0;
const zod_1 = require("zod");
exports.admissionRefundSchema = zod_1.z.object({
    payment_id: zod_1.z.string().uuid('Select a valid payment to refund'),
    amount: zod_1.z.coerce.number().positive('Refund amount must be greater than zero'),
    reason: zod_1.z.enum([
        'document_verification_failed',
        'student_withdrawal',
        'admission_cancelled',
        'duplicate_payment',
        'other',
    ]),
    notes: zod_1.z.string().trim().max(2000).optional().default(''),
    mode: zod_1.z.enum(['razorpay', 'bank_transfer', 'upi', 'cash', 'cheque', 'other']).optional(),
    manual_reference: zod_1.z.string().trim().max(100).optional().default(''),
    non_refundable_retained: zod_1.z.coerce.number().nonnegative().optional().default(0),
});
//# sourceMappingURL=admissionRefundSchema.js.map