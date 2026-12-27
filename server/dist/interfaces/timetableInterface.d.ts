export interface OccurrenceContext {
    id: string;
    institute_id: string;
    rule_id: string;
    date: string;
    start_time: string;
    end_time: string;
    starts_at: Date;
    ends_at: Date;
    batch_id: string;
    subject_id: string | null;
    batch_name: string;
    subject_name: string | null;
    room: string | null;
    original_teacher_id: string | null;
    actual_teacher_id: string | null;
    status: string;
    branch_id: string | null;
    course_id: string | null;
}
export interface AvailableTeacherRow {
    staff_id: string;
    teacher_id: string;
    full_name: string;
    employee_id: string;
    recommended: boolean;
    has_approved_leave: boolean;
    has_pending_leave: boolean;
    has_timetable_conflict: boolean;
}
export interface TimetableRuleScope {
    branch_id: string | null;
    course_id: string | null;
    batch_id: string;
}
//# sourceMappingURL=timetableInterface.d.ts.map