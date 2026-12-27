import { z } from 'zod';

const staffDateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  })
  .nullable()
  .optional();

export const qualificationRowSchema = z.object({
  degree: z.string().trim().min(1).max(150),
  specialization: z.string().trim().max(150).optional().default(''),
  institution: z.string().trim().max(200).optional().default(''),
  passing_year: z.string().trim().max(10).optional().default(''),
  grade: z.string().trim().max(50).optional().default(''),
});

export const experienceRowSchema = z.object({
  organization: z.string().trim().min(1).max(200),
  role_title: z.string().trim().max(150).optional().default(''),
  from_date: z.string().trim().max(10).regex(/^(?:\d{4}-\d{2}-\d{2})?$/).optional().default(''),
  to_date: z.string().trim().max(10).regex(/^(?:\d{4}-\d{2}-\d{2})?$/).optional().default(''),
  years: z.coerce.number().finite().min(0).max(80).optional().default(0),
  remarks: z.string().trim().max(500).optional().default(''),
});

export const staffInputSchema = z.object({
  employee_id: z.string().trim().max(50).optional().default(''),
  staff_type: z.enum(['teaching', 'non_teaching']).default('teaching'),
  full_name: z.string().trim().min(2, 'Full name is required').max(150),
  email: z.string().trim().max(254).email('Valid email is required').or(z.literal('')).optional().default(''),
  phone: z.string().trim().max(40).regex(/^[+()\d\s.-]*$/).optional().default(''),
  alternate_phone: z.string().trim().max(40).regex(/^[+()\d\s.-]*$/).optional().default(''),
  gender: z.string().trim().max(20).optional().default(''),
  date_of_birth: staffDateSchema,
  blood_group: z.string().trim().max(15).optional().default(''),
  photo_url: z.string().trim().optional().nullable(),
  current_address: z.string().trim().max(500).optional().default(''),
  permanent_address: z.string().trim().max(500).optional().default(''),
  emergency_contact_name: z.string().trim().max(150).optional().default(''),
  emergency_contact_phone: z.string().trim().max(40).regex(/^[+()\d\s.-]*$/).optional().default(''),
  department: z.string().trim().max(100).optional().default(''),
  designation: z.string().trim().max(120).optional().default(''),
  employment_type: z.enum(['full_time', 'part_time', 'visiting', 'contract']).default('full_time'),
  employment_status: z.enum(['active', 'probation', 'on_leave', 'resigned', 'terminated', 'inactive']).default('active'),
  joining_date: staffDateSchema,
  leaving_date: staffDateSchema,
  total_experience_years: z.coerce.number().min(0).max(80).default(0),
  qualifications: z.array(qualificationRowSchema).max(50).optional().default([]),
  experiences: z.array(experienceRowSchema).max(50).optional().default([]),
  course_ids: z.array(z.string().uuid()).max(500).optional().default([]),
  subject_ids: z.array(z.string().uuid()).max(500).optional().default([]),
  batch_ids: z.array(z.string().uuid()).max(500).optional().default([]),
  branch_ids: z.array(z.string().uuid()).max(500).optional().default([]),
  max_weekly_hours: z.coerce.number().min(1).max(80).default(24),
  salary_type: z.enum(['monthly', 'hourly', 'per_lecture', 'per_day', 'contract']).default('monthly'),
  basic_salary: z.coerce.number().finite().min(0).max(1_000_000_000).default(0),
  allowances: z.coerce.number().finite().min(0).max(1_000_000_000).default(0),
  deductions: z.coerce.number().finite().min(0).max(1_000_000_000).default(0),
  bank_name: z.string().trim().max(120).optional().default(''),
  account_number: z.string().trim().max(60).regex(/^[A-Za-z0-9 -]*$/).optional().default(''),
  ifsc_code: z.string().trim().max(30).regex(/^[A-Za-z0-9]*$/).optional().default(''),
  upi_id: z.string().trim().max(100).regex(/^[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+$/).or(z.literal('')).optional().default(''),
  pan_number: z.string().trim().max(30).regex(/^[A-Za-z0-9]*$/).optional().default(''),
  notes: z.string().trim().max(1500).optional().default(''),
  create_login_account: z.boolean().optional().default(true),
  role_name: z.string().trim().max(100).optional().default('Teacher'),
  role_id: z.string().uuid().optional().nullable(),
  branch_access_scope: z.enum(['all', 'assigned_branches']).optional().default('assigned_branches'),
  batch_access_scope: z.enum(['all', 'assigned_batches']).optional().default('assigned_batches'),
  password: z.string().max(72).optional().nullable(),
  existing_user_id: z.string().uuid().optional().nullable(),
});

export const updateStaffStatusSchema = z.object({
  employment_status: z.enum(['active', 'probation', 'on_leave', 'resigned', 'terminated', 'inactive']),
  leaving_date: z.string().trim().optional().nullable(),
  reason: z.string().trim().max(500).optional().default(''),
});

export const timetableDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must use YYYY-MM-DD format')
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }, 'Date must be a valid calendar date');

export const timetableSlotSchema = z
  .object({
    branch_id: z.string().uuid().optional().nullable(),
    course_id: z.string().uuid().optional().nullable(),
    batch_id: z.string().uuid('Batch is required'),
    subject_id: z.string().uuid().optional().nullable(),
    staff_id: z.string().uuid().optional().nullable(),
    teacher_user_id: z.string().uuid().optional().nullable(),
    schedule_type: z.enum(['weekly', 'date_wise']).optional(),
    class_date: timetableDateSchema.nullable().optional(),
    effective_from: timetableDateSchema.optional().nullable(),
    effective_to: timetableDateSchema.optional().nullable(),
    day_of_week: z.coerce.number().int().min(1).max(7).optional(),
    day_of_weeks: z.array(z.coerce.number().int().min(1).max(7)).min(1).max(7).optional(),
    start_time: z.string().regex(/^(?:[01]?\d|2[0-3]):[0-5]\d$/, 'Start time must be a valid 24-hour HH:MM time'),
    end_time: z.string().regex(/^(?:[01]?\d|2[0-3]):[0-5]\d$/, 'End time must be a valid 24-hour HH:MM time'),
    room_no: z.string().trim().max(80).optional().default(''),
    slot_type: z.enum(['lecture', 'lab', 'tutorial', 'doubt_session', 'exam']).default('lecture'),
    notes: z.string().trim().max(500).optional().default(''),
    academic_year: z.string().trim().max(50).optional().nullable(),
    period_number: z.coerce.number().int().min(1).max(20).optional().nullable(),
    periods_count: z.coerce.number().int().min(1).max(10).optional().default(1),
  })
  .superRefine((data, context) => {
    const startTimeParts = data.start_time.split(':').map(Number);
    const endTimeParts = data.end_time.split(':').map(Number);
    const startMinutesOfDay = Number(startTimeParts[0]) * 60 + Number(startTimeParts[1]);
    const endMinutesOfDay = Number(endTimeParts[0]) * 60 + Number(endTimeParts[1]);
    if (endMinutesOfDay <= startMinutesOfDay) {
      context.addIssue({
        code: 'custom',
        path: ['end_time'],
        message: 'End time must be after start time',
      });
    }
    const isWeekly = data.schedule_type === 'weekly' || (!data.schedule_type && !data.class_date);
    if (isWeekly && data.day_of_week === undefined && !data.day_of_weeks?.length) {
      context.addIssue({
        code: 'custom',
        path: ['day_of_weeks'],
        message: 'Select at least one weekday for a weekly schedule',
      });
    }
    if (data.day_of_weeks && new Set(data.day_of_weeks).size !== data.day_of_weeks.length) {
      context.addIssue({
        code: 'custom',
        path: ['day_of_weeks'],
        message: 'A weekday can only be selected once',
      });
    }
    if (data.schedule_type === 'weekly' && (!data.effective_from || !data.effective_to)) {
      context.addIssue({
        code: 'custom',
        path: ['effective_from'],
        message: 'From and to dates are required for a weekly schedule',
      });
    }
    if (data.effective_from && data.effective_to && data.effective_from > data.effective_to) {
      context.addIssue({
        code: 'custom',
        path: ['effective_to'],
        message: 'To date must be on or after from date',
      });
    }
    if (!isWeekly && !data.class_date) {
      context.addIssue({
        code: 'custom',
        path: ['class_date'],
        message: 'Class date is required for a date-wise schedule',
      });
    }
  });

export const timetableSlotActionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('cancel') }),
  z.object({ action: z.literal('extend'), effective_to: timetableDateSchema }),
]);

export const departmentSchema = z.object({
  name: z.string().trim().min(1, 'Department name is required').max(100),
  department_type: z.enum(['teaching', 'non_teaching', 'all']).default('all'),
  description: z.string().trim().max(500).optional().default(''),
  is_active: z.boolean().optional().default(true),
});
