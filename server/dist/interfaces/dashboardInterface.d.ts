export interface DashboardStudentSummary {
    total: number;
    active: number;
    inactive: number;
    completed: number;
}
export interface DashboardAcademicSummary {
    total_courses: number;
    active_courses: number;
    total_subjects: number;
    active_subjects: number;
    total_classrooms: number;
    active_classrooms: number;
    total_batches: number;
    ongoing_batches: number;
    upcoming_batches: number;
    completed_batches: number;
}
export interface DashboardScheduledClassItem {
    id: string;
    start_time: string;
    end_time: string;
    slot_type: string;
    room_no: string | null;
    course_name: string | null;
    batch_name: string | null;
    subject_name: string | null;
    teacher_name: string | null;
    branch_name: string | null;
}
export interface DashboardAttendanceSummary {
    total_marked: number;
    present: number;
    absent: number;
    late: number;
    half_day: number;
    excused: number;
    leave: number;
    attendance_rate: number;
}
export interface DashboardFeeCollectionSummary {
    daily: number;
    monthly: number;
    yearly: number;
    total_pending: number;
    total_overdue: number;
    overdue_installments_count: number;
    pending_installments_count: number;
}
export interface DashboardIncomeExpenseSummary {
    monthly_income: number;
    monthly_expense: number;
    yearly_income: number;
    yearly_expense: number;
    net_monthly: number;
    net_yearly: number;
}
export interface DashboardEnquiryItem {
    id: string;
    student_name: string;
    phone: string | null;
    email: string | null;
    status: string;
    course_name: string | null;
    next_followup_at: string | null;
    created_at: string;
}
export interface DashboardEnquirySummary {
    total_new: number;
    today_new: number;
    followup_due: number;
    recent: DashboardEnquiryItem[];
}
export interface DashboardAdmissionItem {
    id: string;
    application_id: string | null;
    student_name: string;
    status: string;
    payment_status: string | null;
    course_name: string | null;
    batch_name: string | null;
    created_at: string;
}
export interface DashboardAdmissionStatusBreakdown {
    submitted: number;
    under_review: number;
    approved: number;
    admitted: number;
    rejected_withdrawn: number;
}
export interface DashboardCourseBreakdownItem {
    course_id: string;
    course_name: string;
    applications_count: number;
    admitted_count: number;
    fees_collected: number;
    fees_due: number;
}
export interface DashboardBatchSeatItem {
    id: string;
    batch_name: string;
    course_name: string | null;
    filled_seats: number;
    capacity: number;
}
export interface DashboardAdmissionSummary {
    total_recent_30d: number;
    admitted_30d: number;
    pending_approval: number;
    total_applications: number;
    total_admitted: number;
    status_breakdown: DashboardAdmissionStatusBreakdown;
    recent: DashboardAdmissionItem[];
}
export interface DashboardFeeReminderItem {
    id: string;
    student_id: string | null;
    application_id: string;
    student_name: string;
    course_name: string | null;
    title: string;
    due_amount: number;
    due_date: string;
    status: string;
    is_overdue: boolean;
}
export interface DashboardExamEventItem {
    id: string;
    item_type: 'exam' | 'holiday';
    title: string;
    event_date: string;
    end_date: string | null;
    start_time: string | null;
    end_time: string | null;
    subtitle: string | null;
}
export interface DashboardAnnouncementItem {
    id: string;
    title: string;
    message: string;
    published_at: string;
    expires_at: string | null;
}
export interface DashboardBranchOption {
    id: string;
    name: string;
    is_main: boolean;
}
export interface DashboardOverviewData {
    generated_at: string;
    selected_branch_id: string | null;
    branches: DashboardBranchOption[];
    students: DashboardStudentSummary;
    academics: DashboardAcademicSummary;
    todays_classes: DashboardScheduledClassItem[];
    student_attendance_today: DashboardAttendanceSummary;
    teacher_attendance_today: DashboardAttendanceSummary;
    staff_attendance_today: DashboardAttendanceSummary;
    fee_collection: DashboardFeeCollectionSummary;
    income_expense: DashboardIncomeExpenseSummary;
    enquiries: DashboardEnquirySummary;
    admissions: DashboardAdmissionSummary;
    course_breakdown: DashboardCourseBreakdownItem[];
    batch_seats: DashboardBatchSeatItem[];
    upcoming_fee_reminders: DashboardFeeReminderItem[];
    upcoming_exams_and_events: DashboardExamEventItem[];
    announcements: DashboardAnnouncementItem[];
}
export interface DashboardOverviewResponse {
    success: boolean;
    data?: DashboardOverviewData;
    message?: string;
}
export interface DashboardUser {
    id?: unknown;
    institute_id?: unknown;
    role_name?: unknown;
    user_type?: unknown;
}
//# sourceMappingURL=dashboardInterface.d.ts.map