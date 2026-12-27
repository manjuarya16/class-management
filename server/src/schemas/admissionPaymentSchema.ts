import { z } from 'zod';

const validDate = (value: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};

export const admissionPaymentSchema = z.object({
  amount: z.coerce.number().positive().max(100000000),
  method: z.enum(['cash', 'bank_transfer', 'cheque', 'upi', 'card', 'online', 'other']),
  reference: z.string().trim().max(150).default(''),
  fee_component_id: z.string().uuid().optional().nullable(),
  payment_category: z.enum(['fee', 'advance']).optional().default('fee'),
  notes: z.string().trim().max(500).optional().default(''),
  paid_at: z.string().refine(validDate, 'Enter a valid payment date').optional(),
  razorpay_order_id: z.string().trim().max(150).optional(),
  razorpay_payment_id: z.string().trim().max(150).optional(),
  razorpay_signature: z.string().trim().max(300).optional(),
  idempotency_key: z.string().trim().min(1).max(128).optional().nullable(),
});

export const admissionPaymentProofReviewSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  review_note: z.string().trim().max(1000).optional(),
});
export type AdmissionPaymentInput = z.infer<typeof admissionPaymentSchema>;
