import { z } from 'zod';
export declare const commonBatchesQuerySchema: z.ZodObject<{
    course_id: z.ZodString;
    branch_id: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export declare const commonCitiesQuerySchema: z.ZodObject<{
    state_id: z.ZodCoercedNumber<unknown>;
}, z.core.$strip>;
//# sourceMappingURL=commonSchema.d.ts.map