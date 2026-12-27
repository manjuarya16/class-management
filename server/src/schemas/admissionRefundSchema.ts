import { z } from 'zod';

export const admissionRefundSchema = z.object({
  payment_id: z.string().uuid('Select a valid payment to refund'),
  amount: z.coerce.number().positive('Refund amount must be greater than zero').max(100000000),
  reason: z.enum([
    'document_verification_failed',
    'student_withdrawal',
    'admission_cancelled',
    'duplicate_payment',
    'other',
  ]),
  notes: z.string().trim().max(2000).optional().default(''),
  mode: z.enum(['razorpay', 'bank_transfer', 'upi', 'cash', 'cheque', 'other']).optional(),
  manual_reference: z.string().trim().max(100).optional().default(''),
  non_refundable_retained: z.coerce.number().nonnegative().max(100000000).optional().default(0),
});

export type AdmissionRefundInput = z.infer<typeof admissionRefundSchema>;
