"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.activateTrialSchema = exports.bookDemoSchema = void 0;
const zod_1 = require("zod");
const optionalPhone = zod_1.z.preprocess((value) => (typeof value === 'string' && value.trim() === '' ? undefined : value), zod_1.z.string().trim().regex(/^[0-9]{10}$/, 'Enter a valid 10-digit phone number.').optional());
const personName = zod_1.z
    .string()
    .trim()
    .min(2)
    .max(150)
    .regex(/^[\p{L}\p{M}]+(?:[ '\u2019-][\p{L}\p{M}]+)*$/u);
const institutionName = zod_1.z.string().trim().min(2).max(200);
const email = zod_1.z
    .string()
    .trim()
    .email('Enter a valid email address.')
    .max(150)
    .toLowerCase();
const password = zod_1.z
    .string()
    .min(8)
    .max(72)
    .regex(/[A-Z]/)
    .regex(/[a-z]/)
    .regex(/[0-9]/)
    .regex(/[^A-Za-z0-9\s]/)
    .regex(/^\S+$/);
exports.bookDemoSchema = zod_1.z.object({
    contact_name: personName,
    organization_name: institutionName,
    email,
    phone: optionalPhone,
    message: zod_1.z.preprocess((value) => (typeof value === 'string' && value.trim() === '' ? undefined : value), zod_1.z.string().trim().max(2000).optional()),
});
exports.activateTrialSchema = zod_1.z.object({
    institution_name: institutionName,
    slug: zod_1.z
        .string()
        .trim()
        .toLowerCase()
        .min(1, 'Enter an institution slug.')
        .max(100, 'Slug cannot exceed 100 characters.')
        .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers, and hyphens.'),
    registration_no: zod_1.z.string().trim().min(1, 'Enter the registration number.').max(100),
    organization_objective: zod_1.z.string().trim().max(3000).optional(),
    institute_type: zod_1.z.enum([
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
    pricing_tier_id: zod_1.z.string().uuid(),
});
//# sourceMappingURL=publicSignupSchemas.js.map