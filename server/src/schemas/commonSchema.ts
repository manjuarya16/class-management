import { z } from 'zod';

export const commonBatchesQuerySchema = z.object({
  course_id: z.string().uuid('A valid course is required'),
  branch_id: z.string().uuid('Invalid branch').optional(),
});

export const commonCitiesQuerySchema = z.object({
  state_id: z.coerce.number().int().positive('state_id is required and must be a valid number'),
});
