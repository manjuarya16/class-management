import { z } from 'zod';
export declare const admissionEligibilitySchema: z.ZodObject<{
    decision: z.ZodEnum<{
        pending: "pending";
        eligible: "eligible";
        not_eligible: "not_eligible";
    }>;
    remarks: z.ZodDefault<z.ZodString>;
}, z.core.$strip>;
//# sourceMappingURL=admissionEligibilitySchema.d.ts.map