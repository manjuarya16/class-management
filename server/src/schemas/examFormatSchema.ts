import { z } from "zod";

export const examFormatInputSchema = z.object({
  name: z.string().trim().min(1, "Exam type name is required").max(100),
  marking_scheme: z.enum(["theory", "practical", "combined"]),
});

export type ExamFormatInput = z.infer<typeof examFormatInputSchema>;
