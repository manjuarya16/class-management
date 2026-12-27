export interface EnquiryStaffUserScopeRow {
    id: string;
    role_name: string | null;
    branch_access_scope: string | null;
    branch_ids: unknown;
    batch_access_scope: string | null;
    batch_ids: unknown;
    course_access_scope: string | null;
    is_active: boolean | null;
    status: string | null;
    course_ids: string[];
}
export interface EnquiryConvertContext {
    enquiry: {
        id: string;
        inquiry_id: string;
        branch_id: string | null;
        course_id: string | null;
        batch_id: string | null;
        batch_name: string | null;
        student_name: string;
        date_of_birth: string | Date | null;
        gender: string | null;
        parent_name: string | null;
        phone: string;
        email: string | null;
        city: string | null;
        message: string | null;
        preferred_contact_time: string | null;
        source: string;
        guardian_phone: string | null;
        guardian_email: string | null;
        consent_given: boolean;
        status: string;
    } | null;
    institution: {
        name: string;
        slug: string;
    } | null;
    linked_application: {
        id: string;
        application_no: string;
    } | null;
    course: {
        id: string;
        name: string;
        level: string | null;
    } | null;
    batch: {
        id: string;
        name: string;
    } | null;
    branch_name: string | null;
}
export interface EnquiryScopeTarget {
    branch_id: string | null;
    course_id: string | null;
    batch_id: string | null;
}
export interface EnquiryStaffOption {
    id: string;
    name: string;
    email: string;
    role_name: string | null;
    designation: string | null;
}
export interface EnquiryReportSummaryRow {
    total_enquiries: number;
    new_count: number;
    contacted_count: number;
    interested_count: number;
    converted_count: number;
    lost_count: number;
    due_today_count: number;
    overdue_count: number;
}
export interface EnquiryReportSourceRow {
    source: string;
    total_enquiries: number;
    converted_enquiries: number;
    lost_enquiries: number;
    admitted_count: number;
    collected_revenue: number;
}
export interface EnquiryReportCounsellorRow {
    staff_id: string;
    staff_name: string;
    total_assigned: number;
    converted_count: number;
    lost_count: number;
    pending_followups: number;
}
export interface EnquiryReportsPayload {
    summary: EnquiryReportSummaryRow;
    by_source: EnquiryReportSourceRow[];
    by_counsellor: EnquiryReportCounsellorRow[];
    lost_reasons: Array<{
        reason: string;
        count: number;
    }>;
    reminders: Array<Record<string, unknown>>;
}
//# sourceMappingURL=enquiryInterface.d.ts.map