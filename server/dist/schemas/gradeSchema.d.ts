import { z } from "zod";
export declare const gradeInputSchema: z.ZodObject<{
    grade: z.ZodString;
    marks_from: z.ZodCoercedNumber<unknown>;
    marks_upto: z.ZodCoercedNumber<unknown>;
    grade_points: z.ZodCoercedNumber<unknown>;
    status: z.ZodEnum<{
        active: "active";
        inactive: "inactive";
    }>;
    description: z.ZodDefault<z.ZodOptional<z.ZodString>>;
}, z.core.$strip>;
export type GradeInput = z.infer<typeof gradeInputSchema>;
//# sourceMappingURL=gradeSchema.d.ts.map