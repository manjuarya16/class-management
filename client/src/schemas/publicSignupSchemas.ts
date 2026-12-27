import { z } from 'zod';

const personName = z
  .string()
  .trim()
  .min(2, 'Enter at least 2 characters.')
  .max(150, 'Name cannot exceed 150 characters.')
  .regex(
    /^[\p{L}\p{M}]+(?:[ '\u2019-][\p{L}\p{M}]+)*$/u,
    'Use letters, spaces, apostrophes, or hyphens.'
  );

const institutionName = z.string().trim().min(2, 'Enter at least 2 characters.').max(200);
const email = z.string().trim().email('Enter a valid email address.').max(150).toLowerCase();
const optionalPhone = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z
    .string()
    .trim()
    .regex(/^[0-9]{10}$/, 'Enter a valid 10-digit phone number.')
    .optional()
);
const password = z
  .string()
  .min(8, 'Use at least 8 characters.')
  .max(72, 'Password cannot exceed 72 characters.')
  .regex(/[A-Z]/, 'Include an uppercase letter.')
  .regex(/[a-z]/, 'Include a lowercase letter.')
  .regex(/[0-9]/, 'Include a number.')
  .regex(/[^A-Za-z0-9\s]/, 'Include a special character.')
  .regex(/^\S+$/, 'Password cannot contain spaces.');

export const bookDemoSchema = z.object({
  contact_name: personName,
  organization_name: institutionName,
  email,
  phone: optionalPhone,
  message: z.string().trim().max(2000).optional(),
});

export const activateTrialSchema = z.object({
  institution_name: institutionName,
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, 'Enter an institution slug.')
    .max(100, 'Slug cannot exceed 100 characters.')
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers, and hyphens.'),
  registration_no: z.string().trim().min(1, 'Enter the registration number.').max(100),
  organization_objective: z.string().trim().max(3000).optional(),
  institute_type: z.enum([
    'ngo',
    'coaching',
    'tuition',
    'school',
    'college',
    'university',
    'training',
    'hobby',
    'skill',
    'other',
  ]),
  email,
  phone: optionalPhone,
  admin_name: personName,
  admin_email: email,
  admin_password: password,
  pricing_tier_id: z.string().uuid('Choose a trial plan.'),
});

export type BookDemoInput = z.input<typeof bookDemoSchema>;
export type ActivateTrialInput = z.input<typeof activateTrialSchema>;
