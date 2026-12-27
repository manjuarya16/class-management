import { z } from 'zod';

const blankToEmpty = (value: unknown) =>
  typeof value === 'string' && value.trim() === '' ? '' : value;

const blankToNull = (value: unknown) =>
  typeof value === 'string' && value.trim() === '' ? null : value;

const optionalText = (maxLength: number) =>
  z.preprocess(
    blankToEmpty,
    z.string().trim().max(maxLength).nullable().optional()
  );

const httpUrlValue = (maxLength: number) =>
  z
    .string()
    .trim()
    .max(maxLength)
    .url('Enter a valid URL.')
    .refine((value) => /^https?:\/\//i.test(value), 'URL must begin with http:// or https://.');

const imageDataUrl = z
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
] as const;

const isInstitutionType = (
  value: string
): value is (typeof institutionTypeValues)[number] =>
  institutionTypeValues.some((institutionType) => institutionType === value);
const institutionTypeSchema = z.string().refine(isInstitutionType, 'Please select institution type.');

const optionalHttpUrl = (maxLength: number) =>
  z.preprocess(
    blankToEmpty,
    z.union([httpUrlValue(maxLength), z.literal(''), z.null()]).optional()
  );

const optionalImageValue = z.preprocess(
  blankToEmpty,
  z.union([httpUrlValue(500), imageDataUrl, z.literal(''), z.null()]).optional()
);

const institutionEmail = z.preprocess(
  (value) => (value === null || value === undefined ? '' : blankToEmpty(value)),
  z
    .string()
    .trim()
    .min(1, 'Institution email is required.')
    .max(150, 'Email cannot exceed 150 characters.')
    .email('Enter a valid institution email address.')
);

const optionalPhone = z.preprocess(
  blankToEmpty,
  z.union([
    z.string().trim().regex(/^[0-9]{10}$/, 'Enter a valid 10-digit phone number.'),
    z.literal(''),
    z.null(),
  ]).optional()
);

const recognitionSchema = z.object({
  course_id: z.preprocess(blankToNull, z.string().uuid().nullable().optional()),
  kind: z.enum(['affiliation', 'accreditation', 'approval']),
  body_name: z.string().trim().min(1).max(200),
  body_type: z.preprocess(
    blankToNull,
    z
      .enum(['board', 'university', 'regulator', 'accreditor', 'skill_authority', 'exam_board', 'other'])
      .nullable()
      .optional()
  ),
  reference_no: optionalText(100),
  grade: optionalText(50),
  valid_from: z.preprocess(blankToNull, z.iso.date().nullable().optional()),
  valid_to: z.preprocess(blankToNull, z.iso.date().nullable().optional()),
  document_url: optionalHttpUrl(500),
  is_active: z.boolean().default(true),
  sort_order: z.number().int().min(-2147483648).max(2147483647).default(0),
});

const gallerySchema = z
  .array(
    z.object({
      type: z.string().trim().min(1).max(20),
      url: z.union([httpUrlValue(500), imageDataUrl]),
      caption: z.string().max(255).optional(),
    })
  )
  .superRefine((gallery, context) => {
    const dataUrlCharacters = gallery.reduce(
      (total, item) => total + (/^data:image\//i.test(item.url) ? item.url.length : 0),
      0
    );
    if (dataUrlCharacters > 12_000_000) {
      context.addIssue({
        code: 'custom',
        message: 'Gallery images exceed the total upload size limit.',
      });
    }
  });

export const createInstitutionSchema = z.object({
  name: z.string().trim().min(2).max(200),
  slug: z.preprocess(
    blankToEmpty,
    z.union([
      z.string().trim().toLowerCase().max(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
      z.literal(''),
    ]).optional()
  ),
  logo_url: optionalImageValue,
  banner_url: optionalHttpUrl(500),
  tagline: optionalText(255),
  about: optionalText(5000),
  vision_mission: optionalText(3000),
  head_name: optionalText(150),
  head_message: optionalText(3000),
  established_year: z.number().int().min(0).max(32767).nullable().optional(),
  registration_no: optionalText(100),
  email: institutionEmail,
  phone: optionalPhone,
  website: optionalHttpUrl(255),
  social_links: z.record(z.string().trim().min(1).max(100), httpUrlValue(500)).optional(),
  facilities: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(100),
        description: z.string().max(500).optional(),
      })
    )
    .optional(),
  gallery: gallerySchema.optional(),
  achievements: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(200),
        year: z.number().int().min(0).max(32767).optional(),
      })
    )
    .optional(),
  recognitions: z.array(recognitionSchema).default([]),
  settings: z.object({}).catchall(z.unknown()).optional(),
  status: z.enum(['pending', 'active', 'suspended', 'closed']).default('active'),
  institute_type: institutionTypeSchema,
  admin_name: z.string().trim().min(2).max(150),
  admin_email: z.string().trim().email().max(150),
  admin_password: z.string().min(8).max(72),
});

export const updateInstitutionSchema = createInstitutionSchema.omit({
  admin_name: true,
  admin_email: true,
  admin_password: true,
});

export const uploadBrandingImageSchema = z.object({
  kind: z.enum(['logo', 'favicon']),
  mime_type: z.enum([
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'image/svg+xml',
    'image/x-icon',
    'image/vnd.microsoft.icon',
  ]),
  content_base64: z.string().min(1, 'Image content is required.'),
});
