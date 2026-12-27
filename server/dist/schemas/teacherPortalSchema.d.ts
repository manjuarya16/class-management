import { z } from 'zod';
export declare const createStudyMaterialSchema: z.ZodObject<{
    title: z.ZodString;
    course_id: z.ZodString;
    batch_id: z.ZodUnion<[z.ZodNullable<z.ZodOptional<z.ZodString>>, z.ZodLiteral<"">]>;
    subject_id: z.ZodUnion<[z.ZodNullable<z.ZodOptional<z.ZodString>>, z.ZodLiteral<"">]>;
    material_type: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    description: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    external_url: z.ZodUnion<[z.ZodNullable<z.ZodOptional<z.ZodString>>, z.ZodLiteral<"">]>;
}, z.core.$strip>;
//# sourceMappingURL=teacherPortalSchema.d.ts.map