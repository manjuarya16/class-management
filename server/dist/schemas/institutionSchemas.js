"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.uploadBrandingImageSchema = exports.updateInstitutionSchema = exports.createInstitutionSchema = void 0;
const zod_1 = require("zod");
const blankToEmpty = (value) => typeof value === 'string' && value.trim() === '' ? '' : value;
const blankToNull = (value) => typeof value === 'string' && value.trim() === '' ? null : value;
const optionalText = (maxLength) => zod_1.z.preprocess(blankToEmpty, zod_1.z.string().trim().max(maxLength).nullable().optional());
const httpUrlValue = (maxLength) => zod_1.z
    .string()
    .trim()
    .max(maxLength)
    .url('Enter a valid URL.')
    .refine((value) => /^https?:\/\//i.test(value), 'URL must begin with http:// or https://.');
const imageDataUrl = zod_1.z
    .string()
    .trim()
    .max(2_000_000)
    .regex(/^data:image\/(?:jpeg|png|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/i);
const institutionTypeValues = [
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
];
const isInstitutionType = (value) => institutionTypeValues.some((institutionType) => institutionType === value);
const institutionTypeSchema = zod_1.z.string().refine(isInstitutionType, 'Please select institution type.');
const optionalHttpUrl = (maxLength) => zod_1.z.preprocess(blankToEmpty, zod_1.z.union([httpUrlValue(maxLength), zod_1.z.literal(''), zod_1.z.null()]).optional());
const optionalImageValue = zod_1.z.preprocess(blankToEmpty, zod_1.z.union([httpUrlValue(500), imageDataUrl, zod_1.z.literal(''), zod_1.z.null()]).optional());
const institutionEmail = zod_1.z.preprocess((value) => (value === null || value === undefined ? '' : blankToEmpty(value)), zod_1.z
    .string()
    .trim()
    .min(1, 'Institution email is required.')
    .max(150, 'Email cannot exceed 150 characters.')
    .email('Enter a valid institution email address.'));
const optionalPhone = zod_1.z.preprocess(blankToEmpty, zod_1.z.union([
    zod_1.z.string().trim().regex(/^[0-9]{10}$/, 'Enter a valid 10-digit phone number.'),
    zod_1.z.literal(''),
    zod_1.z.null(),
]).optional());
const recognitionSchema = zod_1.z.object({
    course_id: zod_1.z.preprocess(blankToNull, zod_1.z.string().uuid().nullable().optional()),
    kind: zod_1.z.enum(['affiliation', 'accreditation', 'approval']),
    body_name: zod_1.z.string().trim().min(1).max(200),
    body_type: zod_1.z.preprocess(blankToNull, zod_1.z
        .enum(['board', 'university', 'regulator', 'accreditor', 'skill_authority', 'exam_board', 'other'])
        .nullable()
        .optional()),
    reference_no: optionalText(100),
    grade: optionalText(50),
    valid_from: zod_1.z.preprocess(blankToNull, zod_1.z.iso.date().nullable().optional()),
    valid_to: zod_1.z.preprocess(blankToNull, zod_1.z.iso.date().nullable().optional()),
    document_url: optionalHttpUrl(500),
    is_active: zod_1.z.boolean().default(true),
    sort_order: zod_1.z.number().int().min(-2147483648).max(2147483647).default(0),
});
const gallerySchema = zod_1.z
    .array(zod_1.z.object({
    type: zod_1.z.string().trim().min(1).max(20),
    url: zod_1.z.union([httpUrlValue(500), imageDataUrl]),
    caption: zod_1.z.string().max(255).optional(),
}))
    .superRefine((gallery, context) => {
    const dataUrlCharacters = gallery.reduce((total, item) => total + (/^data:image\//i.test(item.url) ? item.url.length : 0), 0);
    if (dataUrlCharacters > 12_000_000) {
        context.addIssue({
            code: 'custom',
            message: 'Gallery images exceed the total upload size limit.',
        });
    }
});
exports.createInstitutionSchema = zod_1.z.object({
    name: zod_1.z.string().trim().min(2).max(200),
    slug: zod_1.z.preprocess(blankToEmpty, zod_1.z.union([
        zod_1.z.string().trim().toLowerCase().max(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
        zod_1.z.literal(''),
    ]).optional()),
    logo_url: optionalImageValue,
    banner_url: optionalHttpUrl(500),
    tagline: optionalText(255),
    about: optionalText(5000),
    vision_mission: optionalText(3000),
    head_name: optionalText(150),
    head_message: optionalText(3000),
    established_year: zod_1.z.number().int().min(0).max(32767).nullable().optional(),
    registration_no: optionalText(100),
    email: institutionEmail,
    phone: optionalPhone,
    website: optionalHttpUrl(255),
    social_links: zod_1.z.record(zod_1.z.string().trim().min(1).max(100), httpUrlValue(500)).optional(),
    facilities: zod_1.z
        .array(zod_1.z.object({
        name: zod_1.z.string().trim().min(1).max(100),
        description: zod_1.z.string().max(500).optional(),
    }))
        .optional(),
    gallery: gallerySchema.optional(),
    achievements: zod_1.z
        .array(zod_1.z.object({
        title: zod_1.z.string().trim().min(1).max(200),
        year: zod_1.z.number().int().min(0).max(32767).optional(),
    }))
        .optional(),
    recognitions: zod_1.z.array(recognitionSchema).default([]),
    settings: zod_1.z.object({}).catchall(zod_1.z.unknown()).optional(),
    status: zod_1.z.enum(['pending', 'active', 'suspended', 'closed']).default('active'),
    institute_type: institutionTypeSchema,
    admin_name: zod_1.z.string().trim().min(2).max(150),
    admin_email: zod_1.z.string().trim().email().max(150),
    admin_password: zod_1.z.string().min(8).max(72),
});
exports.updateInstitutionSchema = exports.createInstitutionSchema.omit({
    admin_name: true,
    admin_email: true,
    admin_password: true,
});
exports.uploadBrandingImageSchema = zod_1.z.object({
    kind: zod_1.z.enum(['logo', 'favicon']),
    mime_type: zod_1.z.enum([
        'image/jpeg',
        'image/png',
        'image/webp',
        'image/gif',
        'image/svg+xml',
        'image/x-icon',
        'image/vnd.microsoft.icon',
    ]),
    content_base64: zod_1.z.string().min(1, 'Image content is required.'),
});
//# sourceMappingURL=institutionSchemas.js.map