import { z } from 'zod';
export declare const studentPaymentPlanSchema: z.ZodObject<{
    payment_option: z.ZodEnum<{
        installments: "installments";
        full: "full";
    }>;
    installment_count: z.ZodCoercedNumber<unknown>;
    installment_cadence: z.ZodDefault<z.ZodString>;
}, z.core.$strip>;
export declare const studentOfflinePaymentSchema: z.ZodObject<{
    payment_option: z.ZodEnum<{
        installments: "installments";
        full: "full";
    }>;
    installment_count: z.ZodCoercedNumber<unknown>;
    installment_cadence: z.ZodDefault<z.ZodString>;
    offline_payment_method: z.ZodEnum<{
        cash: "cash";
        upi: "upi";
        bank_transfer: "bank_transfer";
        cheque: "cheque";
        card: "card";
    }>;
    offline_payment_reference: z.ZodOptional<z.ZodString>;
    offline_payment_proof: z.ZodOptional<z.ZodObject<{
        file_name: z.ZodString;
        mime_type: z.ZodEnum<{
            "image/jpeg": "image/jpeg";
            "image/png": "image/png";
            "application/pdf": "application/pdf";
        }>;
        content_base64: z.ZodString;
    }, z.core.$strip>>;
}, z.core.$strip>;
export declare const studentPayLaterSchema: z.ZodObject<{
    installment_count: z.ZodCoercedNumber<unknown>;
    installment_cadence: z.ZodDefault<z.ZodString>;
    payment_option: z.ZodLiteral<"installments">;
    pay_by_date: z.ZodString;
}, z.core.$strip>;
export declare const studentPaymentVerificationSchema: z.ZodObject<{
    razorpay_order_id: z.ZodString;
    razorpay_payment_id: z.ZodString;
    razorpay_signature: z.ZodString;
}, z.core.$strip>;
export declare const studentPaymentCancelSchema: z.ZodObject<{
    razorpay_order_id: z.ZodString;
}, z.core.$strip>;
export type StudentPaymentPlanInput = z.infer<typeof studentPaymentPlanSchema>;
export type StudentOfflinePaymentInput = z.infer<typeof studentOfflinePaymentSchema>;
export type StudentPayLaterInput = z.infer<typeof studentPayLaterSchema>;
//# sourceMappingURL=studentPaymentSchema.d.ts.map