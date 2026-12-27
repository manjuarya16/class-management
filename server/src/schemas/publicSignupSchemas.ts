import { z } from 'zod';

const optionalPhone = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().trim().regex(/^[0-9]{10}$/, 'Enter a valid 10-digit phone number.').optional()
);

const personName = z
  .string()
  .trim()
  .min(2)
  .max(150)
  .regex(/^[\p{L}\p{M}]+(?:[ '\u2019-][\p{L}\p{M}]+)*$/u);

const institutionName = z.string().trim().min(2).max(200);
const email = z
  .string()
  .trim()
  .email('Enter a valid email address.')
  .max(150)
  .toLowerCase();
const password = z
  .string()
  .min(8)
  .max(72)
  .regex(/[A-Z]/)
  .regex(/[a-z]/)
  .regex(/[0-9]/)
  .regex(/[^A-Za-z0-9\s]/)
  .regex(/^\S+$/);

export const bookDemoSchema = z.object({
  contact_name: personName,
  organization_name: institutionName,
  email,
  phone: optionalPhone,
  message: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.string().trim().max(2000).optional()
  ),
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
  pricing_tier_id: z.string().uuid(),
});
