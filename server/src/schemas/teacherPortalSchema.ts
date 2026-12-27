import { z } from 'zod';

export const createStudyMaterialSchema = z.object({
  title: z.string().trim().min(1, 'Title and valid Course are required.').max(200),
  course_id: z.string().uuid('Title and valid Course are required.'),
  batch_id: z.string().uuid().optional().nullable().or(z.literal('')),
  subject_id: z.string().uuid().optional().nullable().or(z.literal('')),
  material_type: z.string().trim().min(1).max(80).optional().default('notes'),
  description: z.string().trim().max(2000).optional().default(''),
  external_url: z
    .string()
    .trim()
    .max(2048)
    .url()
    .refine(value => /^https?:\/\//i.test(value), 'Resource URL must use HTTP or HTTPS.')
    .optional()
    .nullable()
    .or(z.literal('')),
});
