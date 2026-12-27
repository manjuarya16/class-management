import { z } from 'zod';

export const examTypeInputSchema = z.object({
  name: z.string().trim().min(1, 'Exam category name is required').max(150),
  short_code: z.string().trim().min(1, 'Short code is required').max(30),
  assessment_category: z.enum(['Formative', 'Summative']),
  academic_year: z.string().trim().min(1, 'Academic year is required').max(20),
  total_marks: z.coerce.number().positive().max(100_000),
  pass_marks: z.coerce.number().nonnegative().max(100_000),
  duration: z.string().trim().min(1, 'Duration is required').max(50),
  weightage: z.coerce.number().min(0).max(100),
  status: z.enum(['active', 'inactive']),
  description: z.string().trim().max(2_000).optional().default(''),
}).refine(input => input.pass_marks <= input.total_marks, {
  message: 'Pass marks cannot exceed total marks',
  path: ['pass_marks'],
});

export type ExamTypeInput = z.infer<typeof examTypeInputSchema>;
