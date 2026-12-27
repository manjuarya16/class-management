import { z } from 'zod';
export declare const admissionPaymentSchema: z.ZodObject<{
    amount: z.ZodCoercedNumber<unknown>;
    method: z.ZodEnum<{
        other: "other";
        cash: "cash";
        upi: "upi";
        bank_transfer: "bank_transfer";
        cheque: "cheque";
        card: "card";
        online: "online";
    }>;
    reference: z.ZodDefault<z.ZodString>;
    fee_component_id: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    payment_category: z.ZodDefault<z.ZodOptional<z.ZodEnum<{
        fee: "fee";
        advance: "advance";
    }>>>;
    notes: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    paid_at: z.ZodOptional<z.ZodString>;
    razorpay_order_id: z.ZodOptional<z.ZodString>;
    razorpay_payment_id: z.ZodOptional<z.ZodString>;
    razorpay_signature: z.ZodOptional<z.ZodString>;
    idempotency_key: z.ZodNullable<z.ZodOptional<z.ZodString>>;
}, z.core.$strip>;
export declare const admissionPaymentProofReviewSchema: z.ZodObject<{
    decision: z.ZodEnum<{
        approved: "approved";
        rejected: "rejected";
    }>;
    review_note: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export type AdmissionPaymentInput = z.infer<typeof admissionPaymentSchema>;
//# sourceMappingURL=admissionPaymentSchema.d.ts.map