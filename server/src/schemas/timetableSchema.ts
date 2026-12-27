import { z } from 'zod';

const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  });

export const occurrenceStatusSchema = z.enum([
  'scheduled',
  'substitution_pending',
  'substituted',
  'needs_action',
  'held',
  'cancelled',
  'rescheduled',
  'extra',
  'approved',
]);

export const occurrenceQuerySchema = z.object({
  rule_id: z.string().uuid(),
  from_date: dateSchema,
  through_date: dateSchema,
  status: z.union([occurrenceStatusSchema, z.literal('all')]).default('all'),
});

export const assignSubstitutionSchema = z.object({
  substitute_teacher_id: z.string().uuid(),
  reason: z.string().trim().min(2).max(500),
});

export const respondSubstitutionSchema = z.object({
  response: z.enum(['accept', 'decline']),
});
