import { z } from 'zod';
export declare const admissionRefundSchema: z.ZodObject<{
    payment_id: z.ZodString;
    amount: z.ZodCoercedNumber<unknown>;
    reason: z.ZodEnum<{
        other: "other";
        document_verification_failed: "document_verification_failed";
        student_withdrawal: "student_withdrawal";
        admission_cancelled: "admission_cancelled";
        duplicate_payment: "duplicate_payment";
    }>;
    notes: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    mode: z.ZodOptional<z.ZodEnum<{
        other: "other";
        razorpay: "razorpay";
        cash: "cash";
        upi: "upi";
        bank_transfer: "bank_transfer";
        cheque: "cheque";
    }>>;
    manual_reference: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    non_refundable_retained: z.ZodDefault<z.ZodOptional<z.ZodCoercedNumber<unknown>>>;
}, z.core.$strip>;
export type AdmissionRefundInput = z.infer<typeof admissionRefundSchema>;
//# sourceMappingURL=admissionRefundSchema.d.ts.map