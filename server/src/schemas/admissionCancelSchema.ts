import { z } from 'zod';

export const admissionCancelSchema = z.object({
  reason: z.enum([
    'document_verification_failed',
    'student_withdrawal',
    'admission_cancelled',
    'other',
  ]),
  notes: z.string().trim().min(3, 'Please provide a reason or note for cancelling this admission').max(2000),
  target_status: z.enum(['withdrawn', 'rejected']).optional().default('withdrawn'),
});

export type AdmissionCancelInput = z.infer<typeof admissionCancelSchema>;
