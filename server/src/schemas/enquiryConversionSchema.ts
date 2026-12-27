import { z } from 'zod';

export const enquiryConversionSchema = z.object({
  course_id: z.string().uuid('The enquiry has no valid selected program').optional(),
  email: z.union([
    z.string().trim().toLowerCase().max(150).email('Enter a valid email address'),
    z.literal(''),
  ]).optional(),
}).strict();
