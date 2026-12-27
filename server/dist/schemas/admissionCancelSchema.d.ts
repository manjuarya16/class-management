import { z } from 'zod';
export declare const admissionCancelSchema: z.ZodObject<{
    reason: z.ZodEnum<{
        other: "other";
        document_verification_failed: "document_verification_failed";
        student_withdrawal: "student_withdrawal";
        admission_cancelled: "admission_cancelled";
    }>;
    notes: z.ZodString;
    target_status: z.ZodDefault<z.ZodOptional<z.ZodEnum<{
        rejected: "rejected";
        withdrawn: "withdrawn";
    }>>>;
}, z.core.$strip>;
export type AdmissionCancelInput = z.infer<typeof admissionCancelSchema>;
//# sourceMappingURL=admissionCancelSchema.d.ts.map