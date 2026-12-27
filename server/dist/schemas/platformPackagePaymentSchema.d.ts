import { z } from 'zod';
export declare const createPlatformPackageOrderSchema: z.ZodObject<{
    pricing_tier_id: z.ZodOptional<z.ZodString>;
    payment_id: z.ZodOptional<z.ZodString>;
    installment_count: z.ZodDefault<z.ZodUnion<readonly [z.ZodLiteral<1>, z.ZodLiteral<3>, z.ZodLiteral<6>, z.ZodLiteral<12>]>>;
}, z.core.$strip>;
export declare const verifyPlatformPackagePaymentSchema: z.ZodObject<{
    razorpay_order_id: z.ZodString;
    razorpay_payment_id: z.ZodString;
    razorpay_signature: z.ZodString;
}, z.core.$strip>;
export declare const submitPlatformPackageOfflinePaymentSchema: z.ZodObject<{
    pricing_tier_id: z.ZodOptional<z.ZodString>;
    payment_id: z.ZodOptional<z.ZodString>;
    installment_count: z.ZodDefault<z.ZodUnion<readonly [z.ZodLiteral<1>, z.ZodLiteral<3>, z.ZodLiteral<6>, z.ZodLiteral<12>]>>;
    file_name: z.ZodString;
    proof_data_url: z.ZodString;
}, z.core.$strip>;
export declare const reviewPlatformPackageOfflinePaymentSchema: z.ZodObject<{
    decision: z.ZodEnum<{
        approved: "approved";
        rejected: "rejected";
    }>;
    review_note: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
//# sourceMappingURL=platformPackagePaymentSchema.d.ts.map