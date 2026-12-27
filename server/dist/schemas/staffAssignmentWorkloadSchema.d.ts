import { z } from 'zod';
export declare const createAssignmentSchema: z.ZodObject<{
    staff_id: z.ZodString;
    academic_year: z.ZodString;
    branch_id: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    section_label: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    course_id: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    batch_id: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    subject_id: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    role_type: z.ZodDefault<z.ZodEnum<{
        class_teacher: "class_teacher";
        subject_teacher: "subject_teacher";
        co_teacher: "co_teacher";
        lab_instructor: "lab_instructor";
        mentor: "mentor";
    }>>;
    periods_per_week: z.ZodDefault<z.ZodCoercedNumber<unknown>>;
    start_date: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    end_date: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    notes: z.ZodNullable<z.ZodOptional<z.ZodString>>;
}, z.core.$strip>;
export declare const updateAssignmentSchema: z.ZodObject<{
    academic_year: z.ZodOptional<z.ZodString>;
    branch_id: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    section_label: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    course_id: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    batch_id: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    subject_id: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    role_type: z.ZodOptional<z.ZodEnum<{
        class_teacher: "class_teacher";
        subject_teacher: "subject_teacher";
        co_teacher: "co_teacher";
        lab_instructor: "lab_instructor";
        mentor: "mentor";
    }>>;
    periods_per_week: z.ZodOptional<z.ZodCoercedNumber<unknown>>;
    start_date: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    end_date: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    status: z.ZodOptional<z.ZodEnum<{
        active: "active";
        cancelled: "cancelled";
        completed: "completed";
        transferred: "transferred";
        reassigned: "reassigned";
    }>>;
    notes: z.ZodNullable<z.ZodOptional<z.ZodString>>;
}, z.core.$strip>;
export declare const transferReassignSchema: z.ZodObject<{
    action_type: z.ZodEnum<{
        transfer: "transfer";
        reassign: "reassign";
    }>;
    effective_date: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    reason: z.ZodString;
    to_staff_id: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    new_academic_year: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    new_branch_id: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    new_section_label: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    new_course_id: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    new_batch_id: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    new_subject_id: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    new_role_type: z.ZodOptional<z.ZodEnum<{
        class_teacher: "class_teacher";
        subject_teacher: "subject_teacher";
        co_teacher: "co_teacher";
        lab_instructor: "lab_instructor";
        mentor: "mentor";
    }>>;
    new_periods_per_week: z.ZodOptional<z.ZodCoercedNumber<unknown>>;
    notes: z.ZodNullable<z.ZodOptional<z.ZodString>>;
}, z.core.$strip>;
export declare const workloadLimitsSchema: z.ZodObject<{
    max_weekly_periods: z.ZodCoercedNumber<unknown>;
    min_weekly_periods: z.ZodCoercedNumber<unknown>;
    max_weekly_hours: z.ZodOptional<z.ZodCoercedNumber<unknown>>;
}, z.core.$strip>;
export declare const createSubstitutionSchema: z.ZodObject<{
    timetable_slot_id: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    original_staff_id: z.ZodString;
    substitute_staff_id: z.ZodString;
    substitution_date: z.ZodString;
    start_time: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    end_time: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    period_number: z.ZodNullable<z.ZodOptional<z.ZodCoercedNumber<unknown>>>;
    batch_id: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    subject_id: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    room_no: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    reason: z.ZodNullable<z.ZodOptional<z.ZodString>>;
}, z.core.$strip>;
export declare const updateSubstitutionStatusSchema: z.ZodObject<{
    status: z.ZodEnum<{
        cancelled: "cancelled";
        completed: "completed";
        assigned: "assigned";
    }>;
}, z.core.$strip>;
//# sourceMappingURL=staffAssignmentWorkloadSchema.d.ts.map