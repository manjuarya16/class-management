import { z } from 'zod';
import { publicEnquirySchema } from './portalSchemas';

const validDate = (value: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};

const blankToNull = (value: unknown) =>
  typeof value === 'string' && value.trim() === '' ? null : value;

export const internalEnquirySchema = publicEnquirySchema
  .omit({ consent_given: true, course_id: true, branch_id: true })
  .extend({
    date_of_birth: z
      .string()
      .trim()
      .min(1, 'Date of birth is required')
      .refine(
        (value) => validDate(value) && value <= new Date().toISOString().slice(0, 10),
        'Please enter a valid date of birth',
      ),
    course_id: z.string().uuid('Please select a valid course / programme of interest'),
    branch_name: z.preprocess(
      blankToNull,
      z.string().trim().max(150).nullable().optional(),
    ),
    source: z.preprocess(blankToNull, z.string().trim().max(50).nullable().optional()),
    assigned_to: z.preprocess(blankToNull, z.string().uuid().nullable().optional()),
    next_followup_at: z.preprocess(
      blankToNull,
      z
        .string()
        .trim()
        .refine(validDate, 'Please enter a valid follow-up date')
        .nullable()
        .optional(),
    ),
    city: z.preprocess(blankToNull, z.string().trim().max(100).nullable().optional()),
  });
