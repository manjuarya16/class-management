"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.updateSubstitutionStatusSchema = exports.createSubstitutionSchema = exports.workloadLimitsSchema = exports.transferReassignSchema = exports.updateAssignmentSchema = exports.createAssignmentSchema = void 0;
const zod_1 = require("zod");
exports.createAssignmentSchema = zod_1.z.object({
    staff_id: zod_1.z.string().uuid(),
    academic_year: zod_1.z.string().trim().min(2).max(50),
    branch_id: zod_1.z.string().uuid().optional().nullable(),
    section_label: zod_1.z.string().trim().max(80).optional().nullable(),
    course_id: zod_1.z.string().uuid().optional().nullable(),
    batch_id: zod_1.z.string().uuid().optional().nullable(),
    subject_id: zod_1.z.string().uuid().optional().nullable(),
    role_type: zod_1.z.enum(['class_teacher', 'subject_teacher', 'co_teacher', 'lab_instructor', 'mentor']).default('subject_teacher'),
    periods_per_week: zod_1.z.coerce.number().int().min(0).max(60).default(0),
    start_date: zod_1.z.string().trim().optional().nullable(),
    end_date: zod_1.z.string().trim().optional().nullable(),
    notes: zod_1.z.string().trim().max(1000).optional().nullable(),
});
exports.updateAssignmentSchema = zod_1.z.object({
    academic_year: zod_1.z.string().trim().min(2).max(50).optional(),
    branch_id: zod_1.z.string().uuid().optional().nullable(),
    section_label: zod_1.z.string().trim().max(80).optional().nullable(),
    course_id: zod_1.z.string().uuid().optional().nullable(),
    batch_id: zod_1.z.string().uuid().optional().nullable(),
    subject_id: zod_1.z.string().uuid().optional().nullable(),
    role_type: zod_1.z.enum(['class_teacher', 'subject_teacher', 'co_teacher', 'lab_instructor', 'mentor']).optional(),
    periods_per_week: zod_1.z.coerce.number().int().min(0).max(60).optional(),
    start_date: zod_1.z.string().trim().optional().nullable(),
    end_date: zod_1.z.string().trim().optional().nullable(),
    status: zod_1.z.enum(['active', 'transferred', 'reassigned', 'completed', 'cancelled']).optional(),
    notes: zod_1.z.string().trim().max(1000).optional().nullable(),
});
exports.transferReassignSchema = zod_1.z.object({
    action_type: zod_1.z.enum(['transfer', 'reassign']),
    effective_date: zod_1.z.string().trim().optional().nullable(),
    reason: zod_1.z.string().trim().min(2).max(1000),
    to_staff_id: zod_1.z.string().uuid().optional().nullable(),
    new_academic_year: zod_1.z.string().trim().max(50).optional().nullable(),
    new_branch_id: zod_1.z.string().uuid().optional().nullable(),
    new_section_label: zod_1.z.string().trim().max(80).optional().nullable(),
    new_course_id: zod_1.z.string().uuid().optional().nullable(),
    new_batch_id: zod_1.z.string().uuid().optional().nullable(),
    new_subject_id: zod_1.z.string().uuid().optional().nullable(),
    new_role_type: zod_1.z.enum(['class_teacher', 'subject_teacher', 'co_teacher', 'lab_instructor', 'mentor']).optional(),
    new_periods_per_week: zod_1.z.coerce.number().int().min(0).max(60).optional(),
    notes: zod_1.z.string().trim().max(1000).optional().nullable(),
});
exports.workloadLimitsSchema = zod_1.z.object({
    max_weekly_periods: zod_1.z.coerce.number().int().min(1).max(80),
    min_weekly_periods: zod_1.z.coerce.number().int().min(0).max(60),
    max_weekly_hours: zod_1.z.coerce.number().min(1).max(80).optional(),
});
exports.createSubstitutionSchema = zod_1.z.object({
    timetable_slot_id: zod_1.z.string().uuid().optional().nullable(),
    original_staff_id: zod_1.z.string().uuid(),
    substitute_staff_id: zod_1.z.string().uuid(),
    substitution_date: zod_1.z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format'),
    start_time: zod_1.z.string().regex(/^\d{2}:\d{2}$/).optional().nullable(),
    end_time: zod_1.z.string().regex(/^\d{2}:\d{2}$/).optional().nullable(),
    period_number: zod_1.z.coerce.number().int().min(1).max(20).optional().nullable(),
    batch_id: zod_1.z.string().uuid().optional().nullable(),
    subject_id: zod_1.z.string().uuid().optional().nullable(),
    room_no: zod_1.z.string().trim().max(80).optional().nullable(),
    reason: zod_1.z.string().trim().max(500).optional().nullable(),
});
exports.updateSubstitutionStatusSchema = zod_1.z.object({
    status: zod_1.z.enum(['assigned', 'completed', 'cancelled']),
});
//# sourceMappingURL=staffAssignmentWorkloadSchema.js.map