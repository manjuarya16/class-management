import { z } from 'zod';

export const studentLoginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(150),
  password: z.string().min(6).max(128),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(100),
});
