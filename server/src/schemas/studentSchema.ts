import { z } from 'zod';

export const uuidSchema = z.string().uuid();
const tenDigitPhone = /^[0-9]{10}$/;
const validDate = (value: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};
const validDateOfBirth = (value: string): boolean =>
  validDate(value) && value <= new Date().toISOString().slice(0, 10);
const optionalEmail = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? '' : value),
  z.union([z.string().trim().max(150).email(), z.literal('')]).optional(),
);
const optionalImportPhone = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? '' : value),
  z.union([z.string().trim().regex(tenDigitPhone, 'Enter a valid 10-digit phone number'), z.literal('')]).optional(),
);

export const examEnrollmentSchema = z.object({
  student_ids: z.array(uuidSchema).min(1, 'Select at least one eligible student').max(500),
});

export const calculateExamResultsSchema = z.object({
  verified_subject_ids: z.array(uuidSchema).min(1).max(500),
});

export const saveExamSubjectVerificationSchema = z.object({
  subject_exam_id: uuidSchema,
  verified: z.boolean(),
});

export const publishExamResultsSchema = z.object({});

export const examEnrollmentStatusSchema = z.object({
  status: z.enum(['enrolled', 'rejected']),
  reason: z.string().trim().max(500).optional(),
});

export const examAttendanceScanSchema = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/, 'Invalid admit-card QR code'),
});

export const examAttendanceManualSchema = z.object({
  status: z.enum(['present', 'absent']),
});

export const examAdmitCardRollNumberSchema = z.object({
  roll_number: z.string().trim().min(1, 'Enter your roll number.').max(100),
});

export const studentStatusSchema = z.object({
  status: z.enum(['active', 'inactive', 'completed', 'discontinued']),
  reason: z.string().trim().max(500).optional().default(''),
});

export const studentProfileUpdateSchema = z.object({
  name: z.string().trim().min(2).max(150).optional(),
  phone: z.string().trim().regex(tenDigitPhone, 'Enter a valid 10-digit phone number').optional(),
  email: z.string().trim().email().max(150).nullable().optional(),
  date_of_birth: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
    z.string().trim().refine(validDateOfBirth, 'Enter a valid date of birth').nullable().optional(),
  ),
  gender: z.string().trim().max(30).nullable().optional(),
  guardian_name: z.string().trim().max(150).nullable().optional(),
  guardian_phone: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
    z.string().trim().regex(tenDigitPhone, 'Enter a valid 10-digit phone number').nullable().optional(),
  ),
  guardian_email: z.string().trim().email().max(150).nullable().optional(),
  address: z.string().trim().max(500).nullable().optional(),
  city: z.string().trim().max(100).nullable().optional(),
  state: z.string().trim().max(100).nullable().optional(),
  pincode: z.string().trim().max(20).nullable().optional(),
  roll_number: z.string().trim().max(50).nullable().optional(),
  academic_year: z.string().trim().max(30).nullable().optional(),
  blood_group: z.string().trim().max(20).nullable().optional(),
});

export const addEnrollmentSchema = z.object({
  course_id: z.string().uuid('Valid course is required'),
  branch_id: z.string().uuid().nullable().optional(),
  batch_id: z.string().uuid().nullable().optional(),
  roll_number: z.string().trim().max(50).nullable().optional(),
  subject_ids: z.array(z.string().uuid()).optional().default([]),
  notes: z.string().trim().max(500).optional().default(''),
});

export const updateEnrollmentSchema = z.object({
  subject_ids: z.array(z.string().uuid()).optional(),
  status: z.enum(['active', 'completed', 'transferred', 'discontinued', 'inactive']).optional(),
  notes: z.string().trim().max(500).optional(),
});

export const transferBatchSchema = z.object({
  target_batch_id: z.string().uuid('Valid target batch is required'),
  enrollment_id: z.string().uuid().nullable().optional(),
  transfer_reason: z.string().trim().min(1, 'Reason is required').max(500),
});

export const attendanceEntrySchema = z.object({
  attendance_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid date (YYYY-MM-DD) is required'),
  status: z.enum(['present', 'absent', 'late', 'excused']),
  course_id: z.string().uuid().nullable().optional(),
  batch_id: z.string().uuid().nullable().optional(),
  remarks: z.string().trim().max(500).optional().default(''),
});

export const bulkAttendanceSchema = z.object({
  attendance_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid date (YYYY-MM-DD) is required'),
  batch_id: z.string().uuid().nullable().optional(),
  course_id: z.string().uuid().nullable().optional(),
  entries: z
    .array(
      z.object({
        student_id: z.string().uuid(),
        status: z.enum(['present', 'absent', 'late', 'excused']),
        remarks: z.string().trim().max(300).optional().default(''),
      }),
    )
    .min(1, 'At least one student attendance entry is required'),
});

export const examDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid exam date is required')
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }, 'Valid exam date is required');

export const examBranchIdsSchema = z
  .array(uuidSchema)
  .max(100, 'Select no more than 100 branches')
  .default([])
  .refine((branchIds) => new Set(branchIds).size === branchIds.length, 'Branches must be unique');

export const timeSchema = z
  .string()
  .regex(/^\d{2}:\d{2}$/, 'Valid exam time is required')
  .refine((value) => {
    const [hours = 0, minutes = 0] = value.split(':').map(Number);
    return hours < 24 && minutes < 60;
  }, 'Valid exam time is required');

export const createExamSchema = z.object({
  title: z.string().trim().min(1, 'Exam title is required').max(180),
  branch_id: z.string().uuid().nullable().optional(),
  exam_type_id: z.string().uuid(),
  course_id: z.string().uuid().nullable().optional(),
  batch_id: z.string().uuid().nullable().optional(),
  subject_id: z.string().uuid().nullable().optional(),
  subject_name: z.string().trim().max(150).nullable().optional(),
  exam_date: examDateSchema,
  start_time: timeSchema,
  end_time: timeSchema.optional(),
  duration_minutes: z.coerce.number().int().min(15).max(720),
  room: z.string().trim().min(1, 'Room is required').max(100),
  invigilator: z.string().trim().min(1, 'Invigilator is required').max(150),
  max_marks: z.coerce.number().positive().max(10000),
  passing_marks: z.coerce.number().nonnegative().max(10000),
});

export const examDraftSchema = z.object({
  title: z.string().trim().min(1, 'Exam title is required').max(180),
  branch_ids: examBranchIdsSchema,
  exam_type_id: z.string().uuid(),
  exam_format_id: z.string().uuid(),
  course_id: z.string().uuid(),
  exam_status: z.enum(['active', 'inactive']).default('inactive'),
  settings: z
    .object({
      calculate_percentage: z.boolean(),
      enable_student_ranking: z.boolean(),
      grading_system: z.enum(['Standard Grading', 'Percentage Grading', 'Grade Point System']),
      allow_supplementary_exam: z.boolean(),
      result_publishing: z.boolean(),
    })
    .default({
      calculate_percentage: true,
      enable_student_ranking: true,
      grading_system: 'Standard Grading',
      allow_supplementary_exam: true,
      result_publishing: true,
    }),
});

export const subjectExamScheduleSchema = z
  .object({
    subject_id: z.string().uuid(),
    exam_date: examDateSchema,
    start_time: timeSchema,
    end_time: timeSchema,
    duration_minutes: z.coerce.number().int().min(15).max(720),
    room: z.string().trim().min(1, 'Room is required').max(100),
    invigilator: z.string().trim().min(1, 'Invigilator is required').max(150),
  })
  .superRefine((schedule, context) => {
    const [startHours = 0, startMinutes = 0] = schedule.start_time.split(':').map(Number);
    const [endHours = 0, endMinutes = 0] = schedule.end_time.split(':').map(Number);
    const duration = endHours * 60 + endMinutes - (startHours * 60 + startMinutes);
    if (duration <= 0) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'End time must be after start time',
        path: ['end_time'],
      });
    } else if (duration !== schedule.duration_minutes) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Duration must match the start and end times',
        path: ['duration_minutes'],
      });
    }
  });

export const createExamSchedulesSchema = createExamSchema
  .omit({
    subject_id: true,
    subject_name: true,
    exam_date: true,
    start_time: true,
    end_time: true,
    duration_minutes: true,
    room: true,
    invigilator: true,
  })
  .extend({
    draft_id: z.string().uuid().optional(),
    branch_ids: examBranchIdsSchema.optional(),
    course_id: z.string().uuid(),
    schedules: z.array(subjectExamScheduleSchema).min(1, 'Select at least one course subject to schedule').max(100),
  })
  .superRefine((input, context) => {
    const subjectIds = input.schedules.map((schedule) => schedule.subject_id);
    if (new Set(subjectIds).size !== subjectIds.length) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'A subject can only be scheduled once per exam group',
        path: ['schedules'],
      });
    }
  });

export const scheduleExamStatusSchema = z.object({
  status: z.literal('scheduled'),
});

export const singleExamResultSchema = z.object({
  exam_name: z.string().trim().min(1, 'Exam name is required').max(180),
  subject_name: z.string().trim().max(150).optional().default(''),
  exam_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid exam date is required'),
  max_marks: z.coerce.number().positive(),
  obtained_marks: z.coerce.number().nonnegative().nullable().optional(),
  result_status: z.enum(['pass', 'fail', 'absent']).optional(),
  remarks: z.string().trim().max(500).optional().default(''),
});

export const bulkExamResultsSchema = z.object({
  results: z
    .array(
      z.object({
        student_id: z.string().uuid(),
        obtained_marks: z.coerce.number().nonnegative().nullable().optional(),
        result_status: z.enum(['pass', 'fail', 'absent']).optional(),
        remarks: z.string().trim().max(300).optional().default(''),
      }),
    )
    .min(1),
});

export const bulkImportRowSchema = z.object({
  student_name: z.string().trim().min(1, 'Student name is required').max(150),
  phone: z.string().trim().regex(tenDigitPhone, 'Enter a valid 10-digit phone number'),
  email: optionalEmail.default(''),
  date_of_birth: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? '' : value),
    z.union([
      z.string().trim().refine(validDateOfBirth, 'Enter a valid date of birth'),
      z.literal(''),
    ]).optional().default(''),
  ),
  gender: z.string().trim().max(30).optional().default(''),
  guardian_name: z.string().trim().max(150).optional().default(''),
  guardian_phone: optionalImportPhone.default(''),
  guardian_email: optionalEmail.default(''),
  address: z.string().trim().max(500).optional().default(''),
  city: z.string().trim().max(100).optional().default(''),
  state: z.string().trim().max(100).optional().default(''),
  pincode: z.string().trim().max(20).optional().default('').refine((value) => value === '' || /^[0-9]{6}$/.test(value), 'Enter a valid 6-digit PIN code'),
  course_name_or_code: z.string().trim().max(150).optional().default(''),
  course_id: z.string().uuid().optional(),
  branch_name: z.string().trim().max(150).optional().default(''),
  branch_id: z.string().uuid().optional(),
  batch_name: z.string().trim().max(150).optional().default(''),
  batch_id: z.string().uuid().optional(),
  roll_number: z.string().trim().max(50).optional().default(''),
  academic_year: z.string().trim().max(30).optional().default(''),
  paid_amount: z.coerce.number().nonnegative().max(100000000).optional().default(0),
  payment_method: z.string().trim().max(40).optional().default('cash'),
});

export const bulkImportSchema = z.object({
  rows: z.array(bulkImportRowSchema).min(1, 'Provide at least one student row').max(500),
});
