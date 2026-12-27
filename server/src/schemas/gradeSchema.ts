import { z } from "zod";

export const gradeInputSchema = z
  .object({
    grade: z.string().trim().min(1, "Grade is required").max(50),
    marks_from: z.coerce.number().min(0).max(100),
    marks_upto: z.coerce.number().min(0).max(100),
    grade_points: z.coerce.number().min(0).max(10),
    status: z.enum(["active", "inactive"]),
    description: z.string().trim().max(2_000).optional().default(""),
  })
  .refine((input) => input.marks_from <= input.marks_upto, {
    message: "Marks upto must be greater than or equal to marks from",
    path: ["marks_upto"],
  });

export type GradeInput = z.infer<typeof gradeInputSchema>;
