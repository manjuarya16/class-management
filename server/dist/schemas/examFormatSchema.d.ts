import { z } from "zod";
export declare const examFormatInputSchema: z.ZodObject<{
    name: z.ZodString;
    marking_scheme: z.ZodEnum<{
        theory: "theory";
        practical: "practical";
        combined: "combined";
    }>;
}, z.core.$strip>;
export type ExamFormatInput = z.infer<typeof examFormatInputSchema>;
//# sourceMappingURL=examFormatSchema.d.ts.map