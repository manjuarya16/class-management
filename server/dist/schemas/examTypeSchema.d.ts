import { z } from 'zod';
export declare const examTypeInputSchema: z.ZodObject<{
    name: z.ZodString;
    short_code: z.ZodString;
    assessment_category: z.ZodEnum<{
        Formative: "Formative";
        Summative: "Summative";
    }>;
    academic_year: z.ZodString;
    total_marks: z.ZodCoercedNumber<unknown>;
    pass_marks: z.ZodCoercedNumber<unknown>;
    duration: z.ZodString;
    weightage: z.ZodCoercedNumber<unknown>;
    status: z.ZodEnum<{
        active: "active";
        inactive: "inactive";
    }>;
    description: z.ZodDefault<z.ZodOptional<z.ZodString>>;
}, z.core.$strip>;
export type ExamTypeInput = z.infer<typeof examTypeInputSchema>;
//# sourceMappingURL=examTypeSchema.d.ts.map