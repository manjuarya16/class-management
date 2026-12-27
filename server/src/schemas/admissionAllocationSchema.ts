import { z } from 'zod';

export const admissionAllocationSchema = z.object({
  course_id: z.string().uuid(),
  branch_id: z.string().uuid().nullable(),
  mode: z.enum(['offline', 'online', 'hybrid']),
  batch_id: z.string().uuid().nullable(),
});
