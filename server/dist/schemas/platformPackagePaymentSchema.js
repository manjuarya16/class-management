"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.reviewPlatformPackageOfflinePaymentSchema = exports.submitPlatformPackageOfflinePaymentSchema = exports.verifyPlatformPackagePaymentSchema = exports.createPlatformPackageOrderSchema = void 0;
const zod_1 = require("zod");
exports.createPlatformPackageOrderSchema = zod_1.z.object({
    pricing_tier_id: zod_1.z.string().uuid().optional(),
    payment_id: zod_1.z.string().uuid().optional(),
    installment_count: zod_1.z.union([zod_1.z.literal(1), zod_1.z.literal(3), zod_1.z.literal(6), zod_1.z.literal(12)]).default(1),
}).refine((value) => Boolean(value.payment_id) !== Boolean(value.pricing_tier_id), 'Provide either a pricing tier or a pending installment.');
exports.verifyPlatformPackagePaymentSchema = zod_1.z.object({
    razorpay_order_id: zod_1.z.string().trim().min(1).max(100),
    razorpay_payment_id: zod_1.z.string().trim().min(1).max(100),
    razorpay_signature: zod_1.z.string().trim().regex(/^[a-f0-9]{64}$/i),
});
exports.submitPlatformPackageOfflinePaymentSchema = zod_1.z.object({
    pricing_tier_id: zod_1.z.string().uuid().optional(),
    payment_id: zod_1.z.string().uuid().optional(),
    installment_count: zod_1.z.union([zod_1.z.literal(1), zod_1.z.literal(3), zod_1.z.literal(6), zod_1.z.literal(12)]).default(1),
    file_name: zod_1.z.string().trim().min(1).max(255),
    proof_data_url: zod_1.z.string().max(7_000_000).regex(/^data:(?:image\/(?:jpeg|png|webp)|application\/pdf);base64,(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/i),
}).refine((value) => Boolean(value.payment_id) !== Boolean(value.pricing_tier_id), 'Provide either a pricing tier or a pending installment.');
exports.reviewPlatformPackageOfflinePaymentSchema = zod_1.z.object({
    decision: zod_1.z.enum(['approved', 'rejected']),
    review_note: zod_1.z.string().trim().max(1000).optional(),
});
//# sourceMappingURL=platformPackagePaymentSchema.js.map