import { z } from 'zod';

export const reportCategorySchema = z.enum([
  'students',
  'admissions',
  'academics',
  'attendance',
  'fees',
  'financial',
  'examinations',
]);

const optionalUuidSchema = z.preprocess(
  (val) => (typeof val === 'string' && val.trim() === '' ? undefined : val),
  z.string().uuid().optional(),
);

const optionalDateSchema = z.preprocess(
  (val) => (typeof val === 'string' && val.trim() === '' ? undefined : val),
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
);

export const runReportQuerySchema = z.object({
  category: z.preprocess(
    (val) => (typeof val === 'string' && val.trim() ? val.trim().toLowerCase() : 'students'),
    reportCategorySchema,
  ),
  report_type: z.preprocess(
    (val) => (typeof val === 'string' ? val.trim().toLowerCase() : ''),
    z.string().max(80).default(''),
  ),
  from_date: optionalDateSchema,
  to_date: optionalDateSchema,
  branch_id: optionalUuidSchema,
  course_id: optionalUuidSchema,
  batch_id: optionalUuidSchema,
});

export type RunReportQueryInput = z.infer<typeof runReportQuerySchema>;
