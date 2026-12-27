import { z } from 'zod';

const uuidSchema = z.string().uuid();
const attachmentSchema = z.object({
  file_name: z.string().trim().min(1).max(255),
  mime_type: z.string().trim().min(1).max(150),
  content_base64: z.string().min(1).max(12_000_000),
});

export const assignmentInputSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().max(100_000).default(''),
  question: z.string().max(100_000).refine(
    value => value.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ').trim().length > 0,
    'Assignment question is required',
  ),
  course_id: uuidSchema,
  subject_id: uuidSchema,
  branch_id: uuidSchema.nullable().optional().default(null),
  batch_id: uuidSchema.nullable().optional().default(null),
  due_at: z.string().datetime({ offset: true }),
  max_score: z.coerce.number().min(0).max(999_999.99).default(100),
  status: z.enum(['active', 'inactive']).default('active'),
  attachments: z.array(attachmentSchema).max(5).default([]),
});

export const studentSubmissionSchema = z.object({
  answer: z.string().max(50_000).default(''),
  attachments: z.array(attachmentSchema).max(5).default([]),
});

export const studentAssignmentDraftSchema = z.object({
  answer: z.string().max(50_000).default(''),
  attachments: z.array(attachmentSchema).max(5).default([]),
});

export const assignmentGradeSchema = z.object({
  score: z.coerce.number().min(0).max(999_999.99),
  feedback: z.string().trim().max(5_000).default(''),
});

export const assignmentStatusSchema = z.object({
  status: z.enum(['active', 'inactive']),
});

export const assignmentIdSchema = uuidSchema;
