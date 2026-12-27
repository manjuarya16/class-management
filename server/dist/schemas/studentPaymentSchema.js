"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.studentPaymentCancelSchema = exports.studentPaymentVerificationSchema = exports.studentPayLaterSchema = exports.studentOfflinePaymentSchema = exports.studentPaymentPlanSchema = void 0;
const zod_1 = require("zod");
exports.studentPaymentPlanSchema = zod_1.z.object({
    payment_option: zod_1.z.enum(['full', 'installments']),
    installment_count: zod_1.z.coerce.number().int().min(1).max(24),
    installment_cadence: zod_1.z.string().trim().min(1).max(30).default('monthly'),
}).superRefine((data, context) => {
    if (data.payment_option === 'installments' && data.installment_count < 2) {
        context.addIssue({
            code: 'custom',
            path: ['installment_count'],
            message: 'Choose a plan with at least two installments.',
        });
    }
});
exports.studentOfflinePaymentSchema = exports.studentPaymentPlanSchema.safeExtend({
    offline_payment_method: zod_1.z.enum(['cash', 'upi', 'card', 'bank_transfer', 'cheque']),
    offline_payment_reference: zod_1.z.string().trim().max(150).optional(),
    offline_payment_proof: zod_1.z.object({
        file_name: zod_1.z.string().trim().min(1).max(255),
        mime_type: zod_1.z.enum(['image/jpeg', 'image/png', 'application/pdf']),
        content_base64: zod_1.z.string().min(4).max(7_000_000).regex(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/),
    }).optional(),
}).superRefine((data, context) => {
    const proof = data.offline_payment_proof;
    if (data.offline_payment_method === 'cheque' && !proof) {
        context.addIssue({
            code: 'custom',
            path: ['offline_payment_proof'],
            message: 'Upload a cheque image or PDF.',
        });
    }
    if (proof) {
        const padding = proof.content_base64.endsWith('==') ? 2 : proof.content_base64.endsWith('=') ? 1 : 0;
        const fileSize = (proof.content_base64.length * 3) / 4 - padding;
        if (fileSize <= 0 || fileSize > 5 * 1024 * 1024) {
            context.addIssue({
                code: 'custom',
                path: ['offline_payment_proof'],
                message: 'Cheque proof must be a valid file no larger than 5 MB.',
            });
        }
    }
});
exports.studentPayLaterSchema = exports.studentPaymentPlanSchema.safeExtend({
    payment_option: zod_1.z.literal('installments'),
    pay_by_date: zod_1.z.string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a valid pay-by date.')
        .refine(value => {
        const date = new Date(`${value}T00:00:00.000Z`);
        return !Number.isNaN(date.getTime()) &&
            date.getUTCFullYear() >= 1 &&
            date.toISOString().slice(0, 10) === value;
    }, 'Enter a valid pay-by date.'),
});
exports.studentPaymentVerificationSchema = zod_1.z.object({
    razorpay_order_id: zod_1.z.string().trim().min(1).max(100),
    razorpay_payment_id: zod_1.z.string().trim().min(1).max(100),
    razorpay_signature: zod_1.z.string().trim().min(1).max(256),
});
exports.studentPaymentCancelSchema = zod_1.z.object({
    razorpay_order_id: zod_1.z.string().trim().min(1).max(100),
});
//# sourceMappingURL=studentPaymentSchema.js.map