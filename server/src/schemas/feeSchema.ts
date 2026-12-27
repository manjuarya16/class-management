import { z } from 'zod';

export const feeUuidSchema = z.string().uuid();
const feeDateSchema = z.iso.date();

export const adjustmentSchema = z.object({
  application_id: z.string().uuid().optional().nullable(),
  adjustment_type: z.enum(['discount']).default('discount'),
  title: z.string().trim().min(2).max(150),
  calculation_mode: z.enum(['fixed', 'percentage']).default('fixed'),
  amount: z.coerce.number().positive().multipleOf(0.01).max(100000000).optional(),
  percentage_value: z.coerce.number().positive().max(100).optional(),
  reason: z.string().trim().max(500).optional().default(''),
});

export const studentFeeItemsSchema = z.object({
  application_id: z.string().uuid(),
  items: z.array(
    z.object({
      id: z.string().uuid().optional().nullable(),
      fee_component_id: z.string().uuid().optional().nullable(),
      name: z.string().trim().min(1).max(150),
      component_type: z.string().trim().min(1).max(80).default('tuition'),
      amount: z.coerce.number().nonnegative().multipleOf(0.01).max(100000000),
      tax_percent: z.coerce.number().nonnegative().max(100).optional().default(0),
      due_date: feeDateSchema.nullable().optional().or(z.literal('')),
      is_refundable: z.boolean().optional().default(false),
      is_waived: z.boolean().optional().default(false),
    }),
  ),
});

export const studentFeePlanSchema = z.object({
  application_id: z.string().uuid(),
  cadence: z.string().trim().min(1).max(30),
  installment_count: z.coerce.number().int().min(1).max(24).optional().default(1),
  first_due_date: feeDateSchema.nullable().optional().or(z.literal('')),
  notes: z.string().trim().max(500).optional().default(''),
  custom_installments: z
    .array(
      z.object({
        title: z.string().trim().max(120).optional(),
        amount: z.coerce.number().nonnegative().multipleOf(0.01).max(100000000),
        due_date: feeDateSchema,
      }),
    )
    .optional(),
});

export const collectPaymentSchema = z.object({
  student_id: z.string().uuid().optional().nullable(),
  application_id: z.string().uuid().optional().nullable(),
  amount: z.coerce.number().positive().multipleOf(0.01).max(100000000),
  method: z.enum(['cash', 'upi', 'bank_transfer', 'cheque', 'dd', 'card', 'pos', 'online', 'other']),
  reference: z.string().trim().max(150).optional().default(''),
  fee_component_id: z.string().uuid().optional().nullable(),
  payment_category: z.enum(['fee', 'advance']).optional().default('fee'),
  notes: z.string().trim().max(500).optional().default(''),
  remarks: z.string().trim().max(500).optional().default(''),
  paid_at: feeDateSchema.optional(),
  idempotency_key: z.string().trim().min(1).max(128).optional().nullable(),
});

export const clearOrBounceSchema = z.object({
  action: z.enum(['clear', 'bounce']),
  notes: z.string().trim().max(500).optional().default(''),
});

export const updatePaymentSchema = z.object({
  amount: z.coerce.number().positive().multipleOf(0.01).max(100000000).optional(),
  method: z.enum(['cash', 'upi', 'bank_transfer', 'cheque', 'card', 'online', 'other']).optional(),
  reference: z.string().trim().max(150).optional(),
  paid_at: feeDateSchema.optional(),
  payment_category: z.enum(['fee', 'advance']).optional(),
  notes: z.string().trim().max(500).optional(),
});

export const cancelPaymentSchema = z.object({
  reason: z.string().trim().min(3, 'Cancellation reason must be at least 3 characters').max(500),
});

export const sendRemindersSchema = z.object({
  student_ids: z.array(z.string().uuid()).optional().default([]),
  application_ids: z.array(z.string().uuid()).optional().default([]),
  send_to_all_overdue: z.boolean().optional().default(false),
  custom_message: z.string().trim().max(1000).optional().default(''),
});
