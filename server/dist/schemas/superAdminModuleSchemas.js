"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.changePasswordSchema = exports.profileSchema = exports.getPlatformModuleSchema = exports.isPlatformModuleKey = exports.sendPlatformPaymentLinkSchema = exports.razorpayPaymentVerificationSchema = exports.demoRescheduleSchema = exports.demoFollowUpSchema = exports.updateTrialDaysSchema = exports.activateDemoRequestSchema = void 0;
const zod_1 = require("zod");
const platformPermissions_1 = require("@src/constants/platformPermissions");
const optionalText = (max) => zod_1.z.preprocess((value) => (typeof value === 'string' && value.trim() === '' ? undefined : value), zod_1.z.string().trim().max(max).optional());
const personName = zod_1.z
    .string()
    .trim()
    .min(2, 'Name must be at least 2 characters.')
    .max(150, 'Name cannot exceed 150 characters.')
    .regex(/^[\p{L}\p{M}]+(?:[ '\u2019-][\p{L}\p{M}]+)*$/u, 'Use letters only; spaces, apostrophes, and hyphens are allowed.');
const optionalPhone = zod_1.z.preprocess((value) => (typeof value === 'string' && value.trim() === '' ? undefined : value), zod_1.z
    .string()
    .trim()
    .regex(/^\+?[0-9]{7,15}$/, 'Enter 7 to 15 digits, optionally starting with +.')
    .optional());
const strongPassword = zod_1.z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .max(72, 'Password cannot exceed 72 characters.')
    .regex(/[A-Z]/, 'Password must include an uppercase letter.')
    .regex(/[a-z]/, 'Password must include a lowercase letter.')
    .regex(/[0-9]/, 'Password must include a number.')
    .regex(/[^A-Za-z0-9\s]/, 'Password must include a special character.')
    .regex(/^\S+$/, 'Password cannot contain spaces.');
const roleName = zod_1.z
    .string()
    .trim()
    .min(2, 'Role name must be at least 2 characters.')
    .max(100, 'Role name cannot exceed 100 characters.')
    .regex(/^[\p{L}\p{M} ]+$/u, 'Use letters and spaces only.');
const optionalDate = zod_1.z.preprocess((value) => (value === '' ? undefined : value), zod_1.z.iso.date().optional());
const optionalDateTime = zod_1.z.preprocess((value) => (value === '' ? undefined : value), zod_1.z.iso.datetime({ offset: true }).optional());
const requiredAmount = zod_1.z.preprocess((value) => (value === '' || value === null ? undefined : value), zod_1.z.coerce.number().finite().min(0).max(9999999999.99));
const permissionSchema = zod_1.z.enum(platformPermissions_1.PLATFORM_PERMISSIONS);
const schemas = {
    pricing: zod_1.z.object({
        code: zod_1.z.preprocess((value) => (typeof value === 'string' && value.trim() === '' ? undefined : value), zod_1.z.string().trim().max(50).regex(/^[a-z0-9_-]+$/).optional()),
        name: zod_1.z.string().trim().min(1).max(100),
        description: optionalText(1000),
        amount: requiredAmount,
        currency: zod_1.z.enum(['INR', 'USD', 'EUR', 'GBP']).default('INR'),
        billing_interval: zod_1.z.enum(['monthly', 'quarterly', 'yearly', 'one_time']),
        trial_days: zod_1.z.preprocess((value) => (value === '' || value === null ? undefined : value), zod_1.z.coerce.number().int().min(0).max(365).default(14)),
        features: zod_1.z.array(zod_1.z.string().trim().min(1).max(300)).max(50).default([]),
        is_active: zod_1.z.boolean().default(true),
        sort_order: zod_1.z.number().int().min(-2147483648).max(2147483647).default(0),
    }),
    subscriptions: zod_1.z.object({
        institution_id: zod_1.z.string().uuid(),
        pricing_tier_id: zod_1.z.string().uuid(),
        status: zod_1.z.enum(['trial', 'active', 'past_due', 'cancelled', 'expired']).default('trial'),
        starts_at: optionalDate,
        ends_at: optionalDate,
        trial_ends_at: optionalDate,
        notes: optionalText(1000),
    }),
    payments: zod_1.z.object({
        institution_id: zod_1.z.string().uuid(),
        subscription_id: zod_1.z.preprocess((value) => (value === '' ? undefined : value), zod_1.z.string().uuid().optional()),
        invoice_number: zod_1.z.string().trim().min(1).max(100),
        amount: requiredAmount,
        currency: zod_1.z.enum(['INR', 'USD', 'EUR', 'GBP']).default('INR'),
        status: zod_1.z.enum(['pending', 'paid', 'failed', 'refunded', 'void']).default('pending'),
        payment_method: optionalText(50),
        reference_number: optionalText(150),
        due_date: optionalDate,
        paid_at: optionalDate,
        notes: optionalText(1000),
    }),
    users: zod_1.z.object({
        name: personName,
        email: zod_1.z.string().trim().email().max(150).toLowerCase(),
        phone: optionalPhone,
        role_id: zod_1.z.string().uuid(),
        password: zod_1.z.preprocess((value) => (value === '' ? undefined : value), strongPassword.optional()),
        is_active: zod_1.z.boolean().default(true),
    }),
    roles: zod_1.z.object({
        name: roleName,
        description: optionalText(500),
        parent_role_id: zod_1.z.preprocess((value) => (value === '' || value === undefined ? null : value), zod_1.z.string().uuid().nullable()),
        permissions: zod_1.z.array(permissionSchema).max(100).default([]),
    }).superRefine((role, context) => {
        const isTopRole = role.name.toLowerCase() === 'super admin';
        if (isTopRole && role.parent_role_id !== null) {
            context.addIssue({
                code: 'custom',
                path: ['parent_role_id'],
                message: 'The Super Admin role cannot have a parent role.',
            });
        }
        else if (!isTopRole && role.parent_role_id === null) {
            context.addIssue({
                code: 'custom',
                path: ['parent_role_id'],
                message: 'Select a parent role.',
            });
        }
    }),
    'access-management': zod_1.z.object({
        permissions: zod_1.z.array(permissionSchema).max(100),
    }),
    demos: zod_1.z.object({
        contact_name: zod_1.z.string().trim().min(2).max(150),
        organization_name: zod_1.z.string().trim().min(2).max(200),
        email: zod_1.z.string().trim().email().max(150),
        phone: optionalText(20),
        message: optionalText(2000),
        status: zod_1.z.enum(['new', 'contacted', 'scheduled', 'converted', 'closed']).default('new'),
        follow_up_at: optionalDateTime,
    }),
    'email-templates': zod_1.z.object({
        code: zod_1.z.string().trim().min(1).max(100).regex(/^[a-z0-9_-]+$/),
        name: zod_1.z.string().trim().min(2).max(150),
        channel: zod_1.z.enum(['email', 'sms']).default('email'),
        language: zod_1.z.string().trim().min(2).max(10).default('en'),
        subject: optionalText(255),
        body: zod_1.z.string().min(1).max(50000),
        is_active: zod_1.z.boolean().default(true),
    }),
    smtp: zod_1.z.object({
        host: zod_1.z.string().trim().min(1).max(255),
        port: zod_1.z.preprocess((value) => (value === '' || value === null ? undefined : value), zod_1.z.coerce.number().int().min(1).max(65535)),
        username: optionalText(255),
        password: zod_1.z.preprocess((value) => (typeof value === 'string' && value.trim() === '' ? undefined : value), zod_1.z.string().max(1000).optional()),
        from_name: optionalText(150),
        from_email: zod_1.z.string().trim().email().max(255),
        secure: zod_1.z.boolean().default(false),
    }),
    notifications: zod_1.z.object({
        title: zod_1.z.string().trim().min(1).max(200),
        message: zod_1.z.string().trim().min(1).max(2000),
        type: zod_1.z.enum(['info', 'success', 'warning', 'critical']).default('info'),
        is_read: zod_1.z.boolean().default(false),
    }),
};
exports.activateDemoRequestSchema = zod_1.z.object({
    activation_type: zod_1.z.enum(['trial', 'active']),
    trial_days: zod_1.z.preprocess((value) => (value === '' || value === null || value === undefined ? undefined : value), zod_1.z.coerce.number().int().min(1).max(365).optional()),
    pricing_tier_id: zod_1.z.string().uuid(),
}).superRefine((value, context) => {
    if (value.activation_type === 'trial' && value.trial_days === undefined) {
        context.addIssue({
            code: 'custom',
            path: ['trial_days'],
            message: 'Enter a trial duration between 1 and 365 days.',
        });
    }
});
exports.updateTrialDaysSchema = zod_1.z.object({
    trial_days: zod_1.z.coerce.number().int().min(1).max(365),
});
exports.demoFollowUpSchema = zod_1.z.object({
    note: zod_1.z.string().trim().min(1, 'Enter follow-up details.').max(2000),
});
exports.demoRescheduleSchema = zod_1.z.object({
    demo_scheduled_at: zod_1.z.iso.datetime({ offset: true }).refine((value) => new Date(value).getTime() > Date.now(), 'Choose a future date and time for the demo.'),
});
exports.razorpayPaymentVerificationSchema = zod_1.z.object({
    razorpay_order_id: zod_1.z.string().trim().min(1).max(100),
    razorpay_payment_id: zod_1.z.string().trim().min(1).max(100),
    razorpay_signature: zod_1.z.string().trim().regex(/^[0-9a-f]{64}$/i),
});
exports.sendPlatformPaymentLinkSchema = zod_1.z.object({
    invoice_id: zod_1.z.string().uuid(),
});
const isPlatformModuleKey = (value) => value === 'domains' || Object.prototype.hasOwnProperty.call(schemas, value);
exports.isPlatformModuleKey = isPlatformModuleKey;
const getPlatformModuleSchema = (module) => schemas[module];
exports.getPlatformModuleSchema = getPlatformModuleSchema;
exports.profileSchema = zod_1.z.object({
    name: zod_1.z.string().trim().min(2).max(150),
    phone: optionalText(20),
});
exports.changePasswordSchema = zod_1.z.object({
    current_password: zod_1.z.string().min(1).max(72),
    new_password: strongPassword,
});
//# sourceMappingURL=superAdminModuleSchemas.js.map