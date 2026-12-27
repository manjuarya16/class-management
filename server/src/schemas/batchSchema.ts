import { z } from 'zod';

const batchDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  })
  .nullable()
  .optional();

const batchFieldsSchema = z.object({
  course_id: z.string().uuid('Course is required'),
  branch_id: z.string().uuid().optional().nullable(),
  code: z.string().trim().max(80).optional(),
  name: z.string().trim().min(2, 'Batch name is required').max(200),
  start_date: batchDateSchema,
  end_date: batchDateSchema,
  start_time: z.string().regex(/^(?:[01]?\d|2[0-3]):[0-5]\d$/).optional().nullable(),
  end_time: z.string().regex(/^(?:[01]?\d|2[0-3]):[0-5]\d$/).optional().nullable(),
  days_of_week: z
    .array(z.number().int().min(1).max(7))
    .max(7)
    .refine((days) => new Set(days).size === days.length, 'A weekday can only be selected once')
    .default([1, 2, 3, 4, 5]),
  capacity: z.coerce.number().int().min(1, 'Capacity must be at least 1').max(100_000).default(30),
  classroom: z.string().max(200).optional().default(''),
  teacher_name: z.string().max(150).optional().default(''),
  teacher_id: z.string().uuid().optional().nullable(),
  subject_ids: z.array(z.string().uuid()).optional().default([]),
  admission_open: z.boolean().default(true),
  status: z
    .enum([
      'Upcoming',
      'Ongoing',
      'Completed',
      'Cancelled',
      'Suspended',
      'upcoming',
      'ongoing',
      'completed',
      'cancelled',
      'suspended',
    ])
    .default('Upcoming'),
  remarks: z.string().max(500).optional().default(''),
});

const validateBatchSchedule = (data: {
  start_date?: string | null | undefined;
  end_date?: string | null | undefined;
  start_time?: string | null | undefined;
  end_time?: string | null | undefined;
}, context: z.RefinementCtx) => {
  if (data.start_date && data.end_date && data.start_date > data.end_date) {
    context.addIssue({
      code: 'custom',
      path: ['end_date'],
      message: 'Expected end date must be on or after the start date',
    });
  }
  const startMinutes = data.start_time
    ? data.start_time.split(':').map(Number).reduce((hours, value, index) => hours + value * (index === 0 ? 60 : 1), 0)
    : undefined;
  const endMinutes = data.end_time
    ? data.end_time.split(':').map(Number).reduce((hours, value, index) => hours + value * (index === 0 ? 60 : 1), 0)
    : undefined;
  if (startMinutes !== undefined && endMinutes !== undefined && endMinutes <= startMinutes) {
    context.addIssue({
      code: 'custom',
      path: ['end_time'],
      message: 'End time must be after start time',
    });
  }
};

export const createBatchSchema = batchFieldsSchema.superRefine(validateBatchSchedule);
export const updateBatchSchema = batchFieldsSchema.partial().superRefine(validateBatchSchedule);

export const enrollStudentSchema = z.object({
  student_name: z.string().min(2, 'Student name is required'),
  roll_number: z.string().optional().default(''),
  student_email: z.string().email().optional().or(z.literal('')).nullable(),
  student_phone: z.string().optional().default(''),
  enquiry_id: z.string().uuid().optional().nullable(),
  application_id: z.string().uuid().optional().nullable(),
});

export const transferStudentSchema = z.object({
  student_id: z.string().uuid('Student ID is required'),
  target_batch_id: z.string().uuid('Target batch ID is required'),
  transfer_reason: z.string().optional().default('Batch rescheduling requested by student/administration'),
});
