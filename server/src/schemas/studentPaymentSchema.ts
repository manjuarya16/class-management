import { z } from 'zod';

export const studentPaymentPlanSchema = z.object({
  payment_option: z.enum(['full', 'installments']),
  installment_count: z.coerce.number().int().min(1).max(24),
  installment_cadence: z.string().trim().min(1).max(30).default('monthly'),
}).superRefine((data, context) => {
  if (data.payment_option === 'installments' && data.installment_count < 2) {
    context.addIssue({
      code: 'custom',
      path: ['installment_count'],
      message: 'Choose a plan with at least two installments.',
    });
  }
});

export const studentOfflinePaymentSchema = studentPaymentPlanSchema.safeExtend({
  offline_payment_method: z.enum(['cash', 'upi', 'card', 'bank_transfer', 'cheque']),
  offline_payment_reference: z.string().trim().max(150).optional(),
  offline_payment_proof: z.object({
    file_name: z.string().trim().min(1).max(255),
    mime_type: z.enum(['image/jpeg', 'image/png', 'application/pdf']),
    content_base64: z.string().min(4).max(7_000_000).regex(
      /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/,
    ),
  }).optional(),
}).superRefine((data, context) => {
  const proof = data.offline_payment_proof;
  if (data.offline_payment_method === 'cheque' && !proof) {
    context.addIssue({
      code: 'custom',
      path: ['offline_payment_proof'],
      message: 'Upload a cheque image or PDF.',
    });
  }
  if (proof) {
    const padding = proof.content_base64.endsWith('==') ? 2 : proof.content_base64.endsWith('=') ? 1 : 0;
    const fileSize = (proof.content_base64.length * 3) / 4 - padding;
    if (fileSize <= 0 || fileSize > 5 * 1024 * 1024) {
      context.addIssue({
        code: 'custom',
        path: ['offline_payment_proof'],
        message: 'Cheque proof must be a valid file no larger than 5 MB.',
      });
    }
  }
});

export const studentPayLaterSchema = studentPaymentPlanSchema.safeExtend({
  payment_option: z.literal('installments'),
  pay_by_date: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a valid pay-by date.')
    .refine(value => {
      const date = new Date(`${value}T00:00:00.000Z`);
      return !Number.isNaN(date.getTime()) &&
        date.getUTCFullYear() >= 1 &&
        date.toISOString().slice(0, 10) === value;
    }, 'Enter a valid pay-by date.'),
});

export const studentPaymentVerificationSchema = z.object({
  razorpay_order_id: z.string().trim().min(1).max(100),
  razorpay_payment_id: z.string().trim().min(1).max(100),
  razorpay_signature: z.string().trim().min(1).max(256),
});

export const studentPaymentCancelSchema = z.object({
  razorpay_order_id: z.string().trim().min(1).max(100),
});

export type StudentPaymentPlanInput = z.infer<typeof studentPaymentPlanSchema>;
export type StudentOfflinePaymentInput = z.infer<typeof studentOfflinePaymentSchema>;
export type StudentPayLaterInput = z.infer<typeof studentPayLaterSchema>;
