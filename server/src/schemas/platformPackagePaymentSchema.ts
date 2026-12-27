import { z } from 'zod';

export const createPlatformPackageOrderSchema = z.object({
  pricing_tier_id: z.string().uuid().optional(),
  payment_id: z.string().uuid().optional(),
  installment_count: z.union([z.literal(1), z.literal(3), z.literal(6), z.literal(12)]).default(1),
}).refine(
  (value) => Boolean(value.payment_id) !== Boolean(value.pricing_tier_id),
  'Provide either a pricing tier or a pending installment.'
);

export const verifyPlatformPackagePaymentSchema = z.object({
  razorpay_order_id: z.string().trim().min(1).max(100),
  razorpay_payment_id: z.string().trim().min(1).max(100),
  razorpay_signature: z.string().trim().regex(/^[a-f0-9]{64}$/i),
});

export const submitPlatformPackageOfflinePaymentSchema = z.object({
  pricing_tier_id: z.string().uuid().optional(),
  payment_id: z.string().uuid().optional(),
  installment_count: z.union([z.literal(1), z.literal(3), z.literal(6), z.literal(12)]).default(1),
  file_name: z.string().trim().min(1).max(255),
  proof_data_url: z.string().max(7_000_000).regex(
    /^data:(?:image\/(?:jpeg|png|webp)|application\/pdf);base64,(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/i
  ),
}).refine(
  (value) => Boolean(value.payment_id) !== Boolean(value.pricing_tier_id),
  'Provide either a pricing tier or a pending installment.'
);

export const reviewPlatformPackageOfflinePaymentSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  review_note: z.string().trim().max(1000).optional(),
});
