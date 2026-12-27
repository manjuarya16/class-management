import { z } from 'zod';

export const admissionDocumentVerificationSchema = z.union([
  z
    .object({
      storage_key: z.string().trim().min(1),
      status: z.enum(['pending', 'verified', 'rejected']).optional().default('verified'),
      reviewer_note: z.string().trim().max(1000).optional().default(''),
    })
    .superRefine((data, ctx) => {
      if (data.status === 'rejected' && !data.reviewer_note.trim()) {
        ctx.addIssue({
          code: 'custom',
          path: ['reviewer_note'],
          message: 'Please provide a reason when rejecting a document.',
        });
      }
    }),
  z.object({
    mark_all: z.literal(true),
  }),
]);
