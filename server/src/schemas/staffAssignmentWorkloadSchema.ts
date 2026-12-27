import { z } from 'zod';

export const createAssignmentSchema = z.object({
  staff_id: z.string().uuid(),
  academic_year: z.string().trim().min(2).max(50),
  branch_id: z.string().uuid().optional().nullable(),
  section_label: z.string().trim().max(80).optional().nullable(),
  course_id: z.string().uuid().optional().nullable(),
  batch_id: z.string().uuid().optional().nullable(),
  subject_id: z.string().uuid().optional().nullable(),
  role_type: z.enum(['class_teacher', 'subject_teacher', 'co_teacher', 'lab_instructor', 'mentor']).default('subject_teacher'),
  periods_per_week: z.coerce.number().int().min(0).max(60).default(0),
  start_date: z.string().trim().optional().nullable(),
  end_date: z.string().trim().optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export const updateAssignmentSchema = z.object({
  academic_year: z.string().trim().min(2).max(50).optional(),
  branch_id: z.string().uuid().optional().nullable(),
  section_label: z.string().trim().max(80).optional().nullable(),
  course_id: z.string().uuid().optional().nullable(),
  batch_id: z.string().uuid().optional().nullable(),
  subject_id: z.string().uuid().optional().nullable(),
  role_type: z.enum(['class_teacher', 'subject_teacher', 'co_teacher', 'lab_instructor', 'mentor']).optional(),
  periods_per_week: z.coerce.number().int().min(0).max(60).optional(),
  start_date: z.string().trim().optional().nullable(),
  end_date: z.string().trim().optional().nullable(),
  status: z.enum(['active', 'transferred', 'reassigned', 'completed', 'cancelled']).optional(),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export const transferReassignSchema = z.object({
  action_type: z.enum(['transfer', 'reassign']),
  effective_date: z.string().trim().optional().nullable(),
  reason: z.string().trim().min(2).max(1000),
  to_staff_id: z.string().uuid().optional().nullable(),
  new_academic_year: z.string().trim().max(50).optional().nullable(),
  new_branch_id: z.string().uuid().optional().nullable(),
  new_section_label: z.string().trim().max(80).optional().nullable(),
  new_course_id: z.string().uuid().optional().nullable(),
  new_batch_id: z.string().uuid().optional().nullable(),
  new_subject_id: z.string().uuid().optional().nullable(),
  new_role_type: z.enum(['class_teacher', 'subject_teacher', 'co_teacher', 'lab_instructor', 'mentor']).optional(),
  new_periods_per_week: z.coerce.number().int().min(0).max(60).optional(),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export const workloadLimitsSchema = z.object({
  max_weekly_periods: z.coerce.number().int().min(1).max(80),
  min_weekly_periods: z.coerce.number().int().min(0).max(60),
  max_weekly_hours: z.coerce.number().min(1).max(80).optional(),
});

export const createSubstitutionSchema = z.object({
  timetable_slot_id: z.string().uuid().optional().nullable(),
  original_staff_id: z.string().uuid(),
  substitute_staff_id: z.string().uuid(),
  substitution_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format'),
  start_time: z.string().regex(/^\d{2}:\d{2}$/).optional().nullable(),
  end_time: z.string().regex(/^\d{2}:\d{2}$/).optional().nullable(),
  period_number: z.coerce.number().int().min(1).max(20).optional().nullable(),
  batch_id: z.string().uuid().optional().nullable(),
  subject_id: z.string().uuid().optional().nullable(),
  room_no: z.string().trim().max(80).optional().nullable(),
  reason: z.string().trim().max(500).optional().nullable(),
});

export const updateSubstitutionStatusSchema = z.object({
  status: z.enum(['assigned', 'completed', 'cancelled']),
});
