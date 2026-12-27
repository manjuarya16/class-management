import { z } from 'zod';
export declare const admissionAllocationSchema: z.ZodObject<{
    course_id: z.ZodString;
    branch_id: z.ZodNullable<z.ZodString>;
    mode: z.ZodEnum<{
        offline: "offline";
        online: "online";
        hybrid: "hybrid";
    }>;
    batch_id: z.ZodNullable<z.ZodString>;
}, z.core.$strip>;
//# sourceMappingURL=admissionAllocationSchema.d.ts.map