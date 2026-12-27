import { z } from 'zod';
export declare const enquiryConversionSchema: z.ZodObject<{
    course_id: z.ZodOptional<z.ZodString>;
    email: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>>;
}, z.core.$strict>;
//# sourceMappingURL=enquiryConversionSchema.d.ts.map