import { z } from 'zod';

const optionalText = (max: number) =>
  z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.string().trim().max(max).optional()
  );

const personName = z
  .string()
  .trim()
  .min(2, 'Name must be at least 2 characters.')
  .max(150, 'Name cannot exceed 150 characters.')
  .regex(
    /^[\p{L}\p{M}]+(?:[ '\u2019-][\p{L}\p{M}]+)*$/u,
    'Use letters only; spaces, apostrophes, and hyphens are allowed.'
  );

const optionalPhone = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z
    .string()
    .trim()
    .regex(/^\+?[0-9]{7,15}$/, 'Enter 7 to 15 digits, optionally starting with +.')
    .optional()
);

const strongPassword = z
  .string()
  .min(8, 'Password must be at least 8 characters.')
  .max(72, 'Password cannot exceed 72 characters.')
  .regex(/[A-Z]/, 'Password must include an uppercase letter.')
  .regex(/[a-z]/, 'Password must include a lowercase letter.')
  .regex(/[0-9]/, 'Password must include a number.')
  .regex(/[^A-Za-z0-9\s]/, 'Password must include a special character.')
  .regex(/^\S+$/, 'Password cannot contain spaces.');

const roleName = z
  .string()
  .trim()
  .min(2, 'Role name must be at least 2 characters.')
  .max(100, 'Role name cannot exceed 100 characters.')
  .regex(/^[\p{L}\p{M} ]+$/u, 'Use letters and spaces only.');

const optionalDate = z.preprocess(
  (value) => (value === '' ? undefined : value),
  z.iso.date().optional()
);

const optionalDateTime = z.preprocess(
  (value) => (value === '' ? undefined : value),
  z.iso.datetime({ offset: true }).optional()
);

const optionalCurrency = z.enum(['INR', 'USD', 'EUR', 'GBP']);
const requiredAmount = z.preprocess(
  (value) => (value === '' || value === null ? undefined : value),
  z.coerce.number().finite().min(0).max(9999999999.99)
);
const trialDays = z.preprocess(
  (value) => (value === '' || value === null ? undefined : value),
  z.coerce.number().int().min(0).max(365).default(14)
);
const platformPermissions = [
  'platform.dashboard.view',
  'platform.organizations.view',
  'platform.organizations.create',
  'platform.organizations.edit',
  'platform.organizations.delete',
  'platform.domains.view',
  'platform.subscriptions.view',
  'platform.subscriptions.create',
  'platform.subscriptions.edit',
  'platform.subscriptions.delete',
  'platform.payments.view',
  'platform.payments.create',
  'platform.payments.edit',
  'platform.payments.delete',
  'platform.users.view',
  'platform.users.create',
  'platform.users.edit',
  'platform.users.delete',
  'platform.roles.view',
  'platform.roles.create',
  'platform.roles.edit',
  'platform.roles.delete',
  'platform.access_management.view',
  'platform.access_management.edit',
  'platform.demos.view',
  'platform.demos.create',
  'platform.demos.edit',
  'platform.demos.delete',
  'platform.pricing.view',
  'platform.pricing.create',
  'platform.pricing.edit',
  'platform.pricing.delete',
  'platform.email_templates.view',
  'platform.email_templates.create',
  'platform.email_templates.edit',
  'platform.email_templates.delete',
  'platform.smtp.view',
  'platform.smtp.edit',
  'platform.notifications.view',
  'platform.notifications.create',
  'platform.notifications.edit',
  'platform.notifications.delete',
  'platform.profile.view',
  'platform.profile.edit',
] as const;

const schemas = {
  pricing: z.object({
    code: z.preprocess(
      (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
      z.string().trim().max(50).regex(/^[a-z0-9_-]+$/).optional()
    ),
    name: z.string().trim().min(1).max(100),
    description: optionalText(1000),
    amount: requiredAmount,
    currency: optionalCurrency.default('INR'),
    billing_interval: z.enum(['monthly', 'quarterly', 'yearly', 'one_time']),
    trial_days: trialDays,
    features: z.array(z.string().trim().min(1).max(300)).max(50).default([]),
    is_active: z.boolean().default(true),
    sort_order: z.number().int().min(-2147483648).max(2147483647).default(0),
  }),
  subscriptions: z.object({
    institution_id: z.string().uuid(),
    pricing_tier_id: z.string().uuid(),
    status: z.enum(['trial', 'active', 'past_due', 'cancelled', 'expired']).default('trial'),
    starts_at: optionalDate,
    ends_at: optionalDate,
    trial_ends_at: optionalDate,
    notes: optionalText(1000),
  }),
  payments: z.object({
    institution_id: z.string().uuid(),
    subscription_id: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.string().uuid().optional()
    ),
    invoice_number: z.string().trim().min(1).max(100),
    amount: requiredAmount,
    currency: optionalCurrency.default('INR'),
    status: z.enum(['pending', 'paid', 'failed', 'refunded', 'void']).default('pending'),
    payment_method: optionalText(50),
    reference_number: optionalText(150),
    due_date: optionalDate,
    paid_at: optionalDate,
    notes: optionalText(1000),
  }),
  users: z.object({
    name: personName,
    email: z.string().trim().email().max(150).toLowerCase(),
    phone: optionalPhone,
    role_id: z.string().uuid(),
    password: z.preprocess(
      (value) => (value === '' ? undefined : value),
      strongPassword.optional()
    ),
    is_active: z.boolean().default(true),
  }),
  roles: z.object({
    name: roleName,
    description: optionalText(500),
    parent_role_id: z.preprocess(
      (value) => (value === '' || value === undefined ? null : value),
      z.string().uuid().nullable()
    ),
    permissions: z.array(z.enum(platformPermissions)).max(100).default([]),
  }).superRefine((role, context) => {
    const isTopRole = role.name.toLowerCase() === 'super admin';
    if (isTopRole && role.parent_role_id !== null) {
      context.addIssue({
        code: 'custom',
        path: ['parent_role_id'],
        message: 'The Super Admin role cannot have a parent role.',
      });
    } else if (!isTopRole && role.parent_role_id === null) {
      context.addIssue({
        code: 'custom',
        path: ['parent_role_id'],
        message: 'Select a parent role.',
      });
    }
  }),
  'access-management': z.object({
    permissions: z.array(z.enum(platformPermissions)).max(100),
  }),
  demos: z.object({
    contact_name: z.string().trim().min(2).max(150),
    organization_name: z.string().trim().min(2).max(200),
    email: z.string().trim().email().max(150),
    phone: optionalText(20),
    message: optionalText(2000),
    status: z.enum(['new', 'contacted', 'scheduled', 'converted', 'closed']).default('new'),
    follow_up_at: optionalDateTime,
  }),
  'email-templates': z.object({
    code: z.string().trim().min(1).max(100).regex(/^[a-z0-9_-]+$/),
    name: z.string().trim().min(2).max(150),
    channel: z.enum(['email', 'sms']).default('email'),
    language: z.string().trim().min(2).max(10).default('en'),
    subject: optionalText(255),
    body: z.string().min(1).max(50000),
    is_active: z.boolean().default(true),
  }),
  smtp: z.object({
    host: z.string().trim().min(1).max(255),
    port: z.preprocess(
      (value) => (value === '' || value === null ? undefined : value),
      z.coerce.number().int().min(1).max(65535)
    ),
    username: optionalText(255),
    password: z.preprocess(
      (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
      z.string().max(1000).optional()
    ),
    from_name: optionalText(150),
    from_email: z.string().trim().email().max(255),
    secure: z.boolean().default(false),
  }),
  notifications: z.object({
    title: z.string().trim().min(1).max(200),
    message: z.string().trim().min(1).max(2000),
    type: z.enum(['info', 'success', 'warning', 'critical']).default('info'),
    is_read: z.boolean().default(false),
  }),
} as const;

export const activateDemoRequestSchema = z.object({
  activation_type: z.enum(['trial', 'active']),
  trial_days: z.preprocess(
    (value) => (value === '' || value === null || value === undefined ? undefined : value),
    z.coerce.number().int().min(1).max(365).optional()
  ),
  pricing_tier_id: z.string().uuid(),
}).superRefine((value, context) => {
  if (value.activation_type === 'trial' && value.trial_days === undefined) {
    context.addIssue({
      code: 'custom',
      path: ['trial_days'],
      message: 'Enter a trial duration between 1 and 365 days.',
    });
  }
});

export type ActivateDemoRequest = z.infer<typeof activateDemoRequestSchema>;

export type SuperAdminModuleSchemaKey = keyof typeof schemas;

export const getSuperAdminModuleSchema = (moduleKey: SuperAdminModuleSchemaKey) =>
  schemas[moduleKey];

export const superAdminProfileSchema = z.object({
  name: z.string().trim().min(2).max(150),
  phone: optionalText(20),
});

export const superAdminChangePasswordSchema = z
  .object({
    current_password: z.string().min(1).max(72),
    new_password: strongPassword,
    confirm_password: z.string().min(8).max(72),
  })
  .refine((values) => values.new_password === values.confirm_password, {
    message: 'The new password and confirmation do not match.',
    path: ['confirm_password'],
  });
