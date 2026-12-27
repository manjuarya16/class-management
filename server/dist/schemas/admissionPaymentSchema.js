"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.admissionPaymentProofReviewSchema = exports.admissionPaymentSchema = void 0;
const zod_1 = require("zod");
exports.admissionPaymentSchema = zod_1.z.object({
    amount: zod_1.z.coerce.number().positive().max(100000000),
    method: zod_1.z.enum(['cash', 'bank_transfer', 'cheque', 'upi', 'card', 'online', 'other']),
    reference: zod_1.z.string().trim().max(150).default(''),
    fee_component_id: zod_1.z.string().uuid().optional().nullable(),
    payment_category: zod_1.z.enum(['fee', 'advance']).optional().default('fee'),
    notes: zod_1.z.string().trim().max(500).optional().default(''),
    paid_at: zod_1.z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    razorpay_order_id: zod_1.z.string().trim().max(150).optional(),
    razorpay_payment_id: zod_1.z.string().trim().max(150).optional(),
    razorpay_signature: zod_1.z.string().trim().max(300).optional(),
    idempotency_key: zod_1.z.string().trim().min(1).max(128).optional().nullable(),
});
exports.admissionPaymentProofReviewSchema = zod_1.z.object({
    decision: zod_1.z.enum(['approved', 'rejected']),
    review_note: zod_1.z.string().trim().max(1000).optional(),
});
//# sourceMappingURL=admissionPaymentSchema.js.map