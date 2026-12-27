import { z } from 'zod';

export const admissionEligibilitySchema = z.object({
  decision: z.enum(['pending', 'eligible', 'not_eligible']),
  remarks: z.string().trim().max(5000).default(''),
});
