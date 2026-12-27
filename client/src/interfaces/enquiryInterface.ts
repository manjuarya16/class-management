import type { Enquiry, EnquiryApplication } from '@/pages/apps/students/enquiryData';

export type EnquiryRecord = {
  id: string;
  inquiry_id: string;
  institute_id: string;
  branch_id: string | null;
  branch_name: string | null;
  course_id: string | null;
  course_name: string | null;
  course_level: string | null;
  batch_id: string | null;
  batch_name: string | null;
  source: string;
  student_name: string;
  parent_name: string | null;
  phone: string;
  email: string | null;
  city: string | null;
  message: string | null;
  preferred_contact_time: string | null;
  consent_given: boolean;
  assigned_to: string | null;
  assigned_to_name: string | null;
  status: string;
  lost_reason?: string | null;
  next_followup_at: string | Date | null;
  has_been_contacted?: boolean;
  has_shown_interest?: boolean;
  created_at: string | Date;
  date_of_birth: string | null;
  gender: string | null;
  guardian_phone: string | null;
  guardian_email: string | null;
  applications: EnquiryApplication[];
};

export type ConvertEnquiryPayload = {
  course_id?: string;
  email: string;
};

export type ConvertedAdmission = {
  id: string;
  applicationNo: string;
  emailSent?: boolean;
  emailDeferred?: boolean;
};

export type CreateEnquiryPayload = {
  student_name: string;
  date_of_birth: string;
  gender: string;
  source?: string;
  parent_name: string;
  guardian_phone: string;
  guardian_email: string;
  phone: string;
  email: string;
  course_id: string;
  branch_name: string;
  preferred_contact_time: string;
  message: string;
  assigned_to?: string | null;
  next_followup_at?: string | null;
  city?: string | null;
};

export type EnquiryStaffOption = {
  id: string;
  name: string;
  email: string;
  role_name?: string | null;
  designation?: string | null;
};

export type EnquiryReportsData = {
  summary: {
    total_enquiries: number;
    new_count: number;
    contacted_count: number;
    interested_count: number;
    converted_count: number;
    lost_count: number;
    due_today_count: number;
    overdue_count: number;
    conversion_rate: number;
  };
  by_source: Array<{
    source: string;
    total_enquiries: number;
    converted_enquiries: number;
    lost_enquiries: number;
    admitted_count: number;
    collected_revenue: string | number;
    conversion_rate: number;
  }>;
  by_counsellor: Array<{
    staff_id: string;
    staff_name: string;
    total_assigned: number;
    converted_count: number;
    lost_count: number;
    pending_followups: number;
    conversion_rate: number;
  }>;
  lost_reasons: Array<{ reason: string; count: number }>;
  reminders: Array<{
    id: string;
    inquiry_id: string;
    student_name: string;
    phone: string;
    status: string;
    source: string;
    next_followup_at: string;
    course_name?: string | null;
    assigned_to_name?: string | null;
    reminder_state: 'overdue' | 'due_today';
  }>;
};

export type EnquiryFollowUpRecord = {
  id: string;
  enquiry_id: string;
  contact_method: string;
  outcome: string;
  next_followup_at: string | Date;
  notes: string;
  created_at: string | Date;
};

export type EnquiryActivityRecord = {
  id: string;
  action: string;
  summary: string;
  metadata: Record<string, unknown>;
  actor_name: string | null;
  created_at: string | Date;
};

export type EnquiryFollowUpEntry = {
  id: string;
  nextFollowUpDate: string;
  method: string;
  outcome: string;
  notes: string;
};

export type EnquiryActivityEntry = {
  id: string;
  action: string;
  summary: string;
  metadata: Record<string, unknown>;
  actorName: string | null;
  createdAt: string;
};

export type CreateEnquiryFollowUpPayload = {
  contact_method: 'Call' | 'WhatsApp' | 'Visit' | 'Email';
  outcome: 'Interested' | 'Contacted' | 'Follow-up' | 'No Response' | 'Not Interested';
  next_followup_at: string;
  notes: string;
};

export interface EnquiryStoreState {
  enquiries: Enquiry[];
  loading: boolean;
  saving: boolean;
  error: string | null;
}
