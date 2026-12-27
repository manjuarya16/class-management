import { z } from 'zod';

const courseExtraSchema = z.record(z.string(), z.unknown()).superRefine((extra, context) => {
  const materials = extra.materials_resources;
  if (typeof materials === 'string' && materials.length > 20_000) {
    context.addIssue({
      code: 'too_big',
      origin: 'string',
      maximum: 20_000,
      inclusive: true,
      path: ['materials_resources'],
      message: 'Learning resources cannot exceed 20,000 characters',
    });
  }
  const rollConfig = extra.roll_number_config;
  if (rollConfig && typeof rollConfig === 'object' && !Array.isArray(rollConfig)) {
    const prefix = (rollConfig as Record<string, unknown>).prefix;
    if (typeof prefix === 'string' && (prefix.length > 60 || !/^[A-Z0-9._/-]*$/i.test(prefix))) {
      context.addIssue({
        code: 'custom',
        path: ['roll_number_config', 'prefix'],
        message: 'Roll number prefix must use up to 60 letters, numbers, periods, underscores, hyphens, or slashes',
      });
    }
    const startNumber = (rollConfig as Record<string, unknown>).start_number;
    if (startNumber !== undefined && (typeof startNumber !== 'number' || !Number.isInteger(startNumber)
      || startNumber < 1 || startNumber > 1_000_000_000)) {
      context.addIssue({
        code: 'custom',
        path: ['roll_number_config', 'start_number'],
        message: 'Starting roll number must be a positive whole number',
      });
    }
  }
});

export const feeComponentInputSchema = z.object({
  id: z.string().uuid().optional().nullable(),
  branch_id: z.string().uuid().optional().nullable(),
  name: z.string().trim().min(1).max(200).optional().default('Course Fee'),
  component_type: z.string().trim().max(50).optional().default('tuition'),
  amount: z.coerce.number().finite().nonnegative().max(1_000_000_000).default(0),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().or(z.literal('')),
  is_payable_on_apply: z.boolean().optional().default(false),
  is_refundable: z.boolean().optional().default(false),
  tax_percent: z.coerce.number().finite().min(0).max(100).optional().default(0),
});

export const createCourseSchema = z.object({
  name: z.string().trim().min(2, 'Course name must have at least 2 characters').max(200),
  code: z.string().trim().max(80).optional(),
  branch_id: z.string().uuid().optional().nullable(),
  branch_ids: z.array(z.string().uuid()).max(500).optional(),
  category: z.string().trim().max(200).optional(),
  category_id: z.string().uuid().optional().nullable(),
  level: z.string().trim().min(1).max(100).default('Undergraduate'),
  description: z.string().trim().max(5000).optional().default(''),
  syllabus: z.string().trim().max(20000).optional().default(''),
  duration_value: z.coerce.number().int().min(1, 'Course duration is required and must be at least 1').max(1000),
  duration_unit: z.string().trim().min(1, 'Duration unit is required').max(30),
  mode: z.string().trim().max(40).optional().default('offline'),
  eligibility: z.string().trim().max(2000).optional().default(''),
  prerequisites: z.string().trim().max(2000).optional().default(''),
  brochure_url: z.string().trim().max(500).optional().nullable(),
  is_public: z.boolean().optional().default(true),
  status: z.string().optional().default('active'),
  subject_ids: z.array(z.string().uuid()).max(500).optional().default([]),
  extra: courseExtraSchema.optional().default({}),
  fee_components: z.array(feeComponentInputSchema).max(200).optional().default([]),
});

export const updateCourseSchema = createCourseSchema.partial();

export const categorySchema = z.object({
  name: z.string().trim().min(2).max(200),
  code: z.string().trim().max(60).regex(/^[A-Z0-9._/-]*$/i).optional().or(z.literal('')),
  description: z.string().trim().max(2000).optional().default(''),
  status: z.enum(['Active', 'Inactive', 'active', 'inactive']).default('Active'),
});

export const academicLevelSchema = z.object({
  name: z.string().trim().min(2, 'Academic level name must have at least 2 characters').max(200),
  code: z.string().trim().max(60).optional(),
  description: z.string().trim().max(2000).optional().default(''),
  status: z.enum(['Active', 'Inactive', 'active', 'inactive']).default('Active'),
});

export const feeTypeSchema = z.object({
  name: z.string().trim().min(2, 'Fee type name must have at least 2 characters').max(200),
  code: z.string().trim().max(60).regex(/^[A-Z0-9._/-]*$/i).optional().or(z.literal('')),
  description: z.string().trim().max(2000).optional().default(''),
  status: z.enum(['Active', 'Inactive', 'active', 'inactive']).default('Active'),
});

export const subjectSchema = z.object({
  code: z.string().trim().min(2).max(80).regex(/^[A-Z0-9._/-]+$/i),
  name: z.string().trim().min(2).max(200),
  type: z.enum(['Core', 'Elective', 'Practical', 'Theory', 'core', 'elective', 'practical', 'theory']).default('Core'),
  credits: z.coerce.number().finite().min(0.5).max(12).default(3.0),
  description: z.string().trim().max(2000).optional().default(''),
  status: z
    .enum([
      'Active',
      'Inactive',
      'Cancelled',
      'Suspended',
      'Discontinued',
      'active',
      'inactive',
      'cancelled',
      'suspended',
      'discontinued',
    ])
    .default('Active'),
});

export const updateSubjectCoursesSchema = z.object({
  course_ids: z.array(z.string().uuid()),
});
