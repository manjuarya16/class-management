import { create } from 'zustand';
import axios from 'axios';
import { API } from '@/config';
import type { Enquiry } from '@/pages/apps/students/enquiryData';
import type {
  ConvertEnquiryPayload,
  ConvertedAdmission,
  CreateEnquiryFollowUpPayload,
  CreateEnquiryPayload,
  EnquiryActivityEntry,
  EnquiryActivityRecord,
  EnquiryFollowUpEntry,
  EnquiryFollowUpRecord,
  EnquiryRecord,
  EnquiryReportsData,
  EnquiryStaffOption,
  EnquiryStoreState,
} from '@/interfaces/enquiryInterface';

type EnquiryResponse<T> = {
  success: boolean;
  data: T;
  message?: string;
};

const formatDate = (value: string | Date | null): string => {
  if (!value) return '';
  const dateValue = value instanceof Date ? value.toISOString().slice(0, 10) : value.slice(0, 10);
  const date = new Date(`${dateValue}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return dateValue;
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
};

const formatDateInput = (value: string | Date | null): string => {
  if (!value) return '';
  return value instanceof Date ? value.toISOString().slice(0, 10) : value.slice(0, 10);
};

const toEnquiry = (record: EnquiryRecord): Enquiry => ({
  id: record.id,
  inquiryId: record.inquiry_id,
  studentName: record.student_name,
  dateOfBirth: formatDate(record.date_of_birth),
  dateOfBirthInput: formatDateInput(record.date_of_birth),
  gender: record.gender ?? '',
  previousSchool: '',
  previousClass: '',
  parentName: record.parent_name ?? '',
  relationship: '',
  mobile: record.phone,
  email: record.email ?? '',
  address: record.city ?? '',
  interestedClass: record.course_level ?? record.course_name ?? '',
  academicYear: '',
  source: record.source,
  priority: '',
  remarks: record.message ?? '',
  enquiryDate: formatDate(record.created_at),
  assignedTo: record.assigned_to_name ?? 'Unassigned',
  nextFollowUp: formatDate(record.next_followup_at) || '-',
  nextFollowUpInput: formatDateInput(record.next_followup_at) || undefined,
  status: record.status,
  lostReason: record.lost_reason ?? '',
  hasBeenContacted: record.has_been_contacted ?? false,
  hasShownInterest: record.has_shown_interest ?? false,
  branchName: record.branch_name ?? '',
  branchId: record.branch_id ?? undefined,
  batchName: record.batch_name ?? '',
  batchId: record.batch_id ?? undefined,
  courseName: record.course_name ?? '',
  courseId: record.course_id ?? undefined,
  assignedToId: record.assigned_to ?? undefined,
  guardianPhone: record.guardian_phone ?? '',
  guardianEmail: record.guardian_email ?? '',
  preferredContactTime: record.preferred_contact_time ?? '',
  consentGiven: record.consent_given,
  applications: record.applications,
});

const toEnquiryFollowUp = (record: EnquiryFollowUpRecord): EnquiryFollowUpEntry => ({
  id: record.id,
  nextFollowUpDate: formatDate(record.next_followup_at),
  method: record.contact_method,
  outcome: record.outcome,
  notes: record.notes,
});

const toEnquiryActivity = (record: EnquiryActivityRecord): EnquiryActivityEntry => {
  const date = new Date(record.created_at);
  return {
    id: record.id,
    action: record.action,
    summary: record.summary,
    metadata: record.metadata,
    actorName: record.actor_name,
    createdAt: Number.isNaN(date.getTime())
      ? String(record.created_at)
      : new Intl.DateTimeFormat('en-GB', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        }).format(date),
  };
};

export const useEnquiryStore = create<EnquiryStoreState>(() => ({
  enquiries: [],
  loading: false,
  saving: false,
  error: null,
}));

export const getEnquiries = async (): Promise<Enquiry[]> => {
  useEnquiryStore.setState({ loading: true, error: null });
  try {
    const response = await API.get<EnquiryResponse<EnquiryRecord[]>>('/enquiries');
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to retrieve enquiries');
    }
    const mapped = response.data.data.map(toEnquiry);
    useEnquiryStore.setState({ enquiries: mapped });
    return mapped;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to retrieve enquiries';
    useEnquiryStore.setState({ error: message });
    throw err;
  } finally {
    useEnquiryStore.setState({ loading: false });
  }
};

export const convertEnquiryToAdmission = async (
  id: string,
  payload: ConvertEnquiryPayload,
): Promise<ConvertedAdmission> => {
  useEnquiryStore.setState({ saving: true, error: null });
  try {
    const response = await API.post<EnquiryResponse<ConvertedAdmission>>(
      `/enquiries/${encodeURIComponent(id)}/convert`,
      payload,
    );
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to convert enquiry to admission');
    }
    return response.data.data;
  } catch (error: unknown) {
    if (axios.isAxiosError<EnquiryResponse<ConvertedAdmission>>(error)) {
      if (error.response?.status === 409 && error.response.data?.data?.id) {
        return error.response.data.data;
      }
      const msg = error.response?.data?.message || error.message;
      useEnquiryStore.setState({ error: msg });
      throw new Error(msg);
    }
    useEnquiryStore.setState({ error: error instanceof Error ? error.message : 'Conversion failed' });
    throw error;
  } finally {
    useEnquiryStore.setState({ saving: false });
  }
};

export const createEnquiry = async (payload: CreateEnquiryPayload): Promise<Enquiry> => {
  useEnquiryStore.setState({ saving: true, error: null });
  try {
    const response = await API.post<EnquiryResponse<EnquiryRecord>>('/enquiries', payload);
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to save enquiry');
    }
    return toEnquiry(response.data.data);
  } catch (error: unknown) {
    if (axios.isAxiosError<EnquiryResponse<EnquiryRecord>>(error)) {
      const msg = error.response?.data?.message || error.message;
      useEnquiryStore.setState({ error: msg });
      throw new Error(msg);
    }
    useEnquiryStore.setState({ error: error instanceof Error ? error.message : 'Unable to save enquiry' });
    throw error;
  } finally {
    useEnquiryStore.setState({ saving: false });
  }
};

export const updateEnquiry = async (
  id: string,
  payload: CreateEnquiryPayload,
): Promise<Enquiry> => {
  useEnquiryStore.setState({ saving: true, error: null });
  try {
    const response = await API.patch<EnquiryResponse<EnquiryRecord>>(
      `/enquiries/${encodeURIComponent(id)}`,
      payload,
    );
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to update enquiry');
    }
    return toEnquiry(response.data.data);
  } catch (error: unknown) {
    if (axios.isAxiosError<EnquiryResponse<EnquiryRecord>>(error)) {
      const msg = error.response?.data?.message || error.message;
      useEnquiryStore.setState({ error: msg });
      throw new Error(msg);
    }
    useEnquiryStore.setState({ error: error instanceof Error ? error.message : 'Unable to update enquiry' });
    throw error;
  } finally {
    useEnquiryStore.setState({ saving: false });
  }
};

export const assignEnquiry = async (
  id: string,
  assignedTo: string | null,
): Promise<Enquiry> => {
  useEnquiryStore.setState({ saving: true, error: null });
  try {
    const response = await API.patch<EnquiryResponse<EnquiryRecord>>(
      `/enquiries/${encodeURIComponent(id)}/assign`,
      { assigned_to: assignedTo },
    );
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to assign enquiry');
    }
    return toEnquiry(response.data.data);
  } catch (error: unknown) {
    if (axios.isAxiosError<EnquiryResponse<EnquiryRecord>>(error)) {
      const msg = error.response?.data?.message || error.message;
      useEnquiryStore.setState({ error: msg });
      throw new Error(msg);
    }
    useEnquiryStore.setState({ error: error instanceof Error ? error.message : 'Unable to assign enquiry' });
    throw error;
  } finally {
    useEnquiryStore.setState({ saving: false });
  }
};

export const getEnquiryFollowUps = async (enquiryId: string): Promise<EnquiryFollowUpEntry[]> => {
  useEnquiryStore.setState({ loading: true, error: null });
  try {
    const response = await API.get<EnquiryResponse<EnquiryFollowUpRecord[]>>(
      `/enquiries/${encodeURIComponent(enquiryId)}/followups`,
    );
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to retrieve follow-ups');
    }
    return response.data.data.map(toEnquiryFollowUp);
  } catch (error: unknown) {
    if (axios.isAxiosError<EnquiryResponse<EnquiryFollowUpRecord[]>>(error)) {
      const msg = error.response?.data?.message || error.message;
      useEnquiryStore.setState({ error: msg });
      throw new Error(msg);
    }
    useEnquiryStore.setState({ error: error instanceof Error ? error.message : 'Unable to retrieve follow-ups' });
    throw error;
  } finally {
    useEnquiryStore.setState({ loading: false });
  }
};

export const getEnquiryActivities = async (
  enquiryId: string,
): Promise<EnquiryActivityEntry[]> => {
  useEnquiryStore.setState({ loading: true, error: null });
  try {
    const response = await API.get<EnquiryResponse<EnquiryActivityRecord[]>>(
      `/enquiries/${encodeURIComponent(enquiryId)}/activities`,
    );
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to retrieve enquiry activities');
    }
    return response.data.data.map(toEnquiryActivity);
  } catch (error: unknown) {
    if (axios.isAxiosError<EnquiryResponse<EnquiryActivityRecord[]>>(error)) {
      const msg = error.response?.data?.message || error.message;
      useEnquiryStore.setState({ error: msg });
      throw new Error(msg);
    }
    useEnquiryStore.setState({ error: error instanceof Error ? error.message : 'Unable to retrieve enquiry activities' });
    throw error;
  } finally {
    useEnquiryStore.setState({ loading: false });
  }
};

export const createEnquiryFollowUp = async (
  enquiryId: string,
  payload: CreateEnquiryFollowUpPayload,
): Promise<EnquiryFollowUpEntry> => {
  useEnquiryStore.setState({ saving: true, error: null });
  try {
    const response = await API.post<EnquiryResponse<EnquiryFollowUpRecord>>(
      `/enquiries/${encodeURIComponent(enquiryId)}/followups`,
      payload,
    );
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to save follow-up');
    }
    return toEnquiryFollowUp(response.data.data);
  } catch (error: unknown) {
    if (axios.isAxiosError<EnquiryResponse<EnquiryFollowUpRecord>>(error)) {
      const msg = error.response?.data?.message || error.message;
      useEnquiryStore.setState({ error: msg });
      throw new Error(msg);
    }
    useEnquiryStore.setState({ error: error instanceof Error ? error.message : 'Unable to save follow-up' });
    throw error;
  } finally {
    useEnquiryStore.setState({ saving: false });
  }
};

export const sendEnquiryFollowUpReminderEmail = async (enquiryId: string): Promise<string> => {
  useEnquiryStore.setState({ saving: true, error: null });
  try {
    const response = await API.post<{
      success: boolean;
      message?: string;
    }>(`/enquiries/${encodeURIComponent(enquiryId)}/followups/reminder-email`);
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to send reminder email');
    }
    return response.data.message || 'Follow-up reminder email sent.';
  } catch (error: unknown) {
    if (axios.isAxiosError<{ success: boolean; message?: string }>(error)) {
      const msg = error.response?.data?.message || error.message;
      useEnquiryStore.setState({ error: msg });
      throw new Error(msg);
    }
    useEnquiryStore.setState({ error: error instanceof Error ? error.message : 'Unable to send reminder email' });
    throw error;
  } finally {
    useEnquiryStore.setState({ saving: false });
  }
};

export const closeEnquiry = async (id: string, lostReason = ''): Promise<void> => {
  useEnquiryStore.setState({ saving: true, error: null });
  try {
    const response = await API.patch<EnquiryResponse<{ id: string; status: string }>>(
      `/enquiries/${encodeURIComponent(id)}/close`,
      { lost_reason: lostReason },
    );
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to close enquiry');
    }
  } catch (error: unknown) {
    if (axios.isAxiosError<EnquiryResponse<{ id: string; status: string }>>(error)) {
      const msg = error.response?.data?.message || error.message;
      useEnquiryStore.setState({ error: msg });
      throw new Error(msg);
    }
    useEnquiryStore.setState({ error: error instanceof Error ? error.message : 'Unable to close enquiry' });
    throw error;
  } finally {
    useEnquiryStore.setState({ saving: false });
  }
};

export const reopenEnquiry = async (id: string): Promise<{ id: string; status: string }> => {
  useEnquiryStore.setState({ saving: true, error: null });
  try {
    const response = await API.patch<EnquiryResponse<{ id: string; status: string }>>(
      `/enquiries/${encodeURIComponent(id)}/reopen`,
    );
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to reopen enquiry');
    }
    return response.data.data;
  } catch (error: unknown) {
    if (axios.isAxiosError<EnquiryResponse<{ id: string; status: string }>>(error)) {
      const msg = error.response?.data?.message || error.message;
      useEnquiryStore.setState({ error: msg });
      throw new Error(msg);
    }
    useEnquiryStore.setState({ error: error instanceof Error ? error.message : 'Unable to reopen enquiry' });
    throw error;
  } finally {
    useEnquiryStore.setState({ saving: false });
  }
};

export const getEnquiryStaffOptions = async (): Promise<EnquiryStaffOption[]> => {
  useEnquiryStore.setState({ loading: true, error: null });
  try {
    const response = await API.get<EnquiryResponse<EnquiryStaffOption[]>>('/enquiries/staff-options');
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to retrieve staff list');
    }
    return response.data.data;
  } catch (err) {
    useEnquiryStore.setState({ error: err instanceof Error ? err.message : 'Unable to retrieve staff list' });
    throw err;
  } finally {
    useEnquiryStore.setState({ loading: false });
  }
};

export const assignEnquiryStaff = async (id: string, assignedTo: string | null): Promise<Enquiry> => {
  useEnquiryStore.setState({ saving: true, error: null });
  try {
    const response = await API.patch<EnquiryResponse<EnquiryRecord>>(
      `/enquiries/${encodeURIComponent(id)}/assign`,
      { assigned_to: assignedTo },
    );
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to assign counsellor');
    }
    return toEnquiry(response.data.data);
  } catch (err) {
    useEnquiryStore.setState({ error: err instanceof Error ? err.message : 'Unable to assign counsellor' });
    throw err;
  } finally {
    useEnquiryStore.setState({ saving: false });
  }
};

export const getEnquiryReports = async (): Promise<EnquiryReportsData> => {
  useEnquiryStore.setState({ loading: true, error: null });
  try {
    const response = await API.get<EnquiryResponse<EnquiryReportsData>>('/enquiries/reports');
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to retrieve enquiry reports');
    }
    return response.data.data;
  } catch (err) {
    useEnquiryStore.setState({ error: err instanceof Error ? err.message : 'Unable to retrieve enquiry reports' });
    throw err;
  } finally {
    useEnquiryStore.setState({ loading: false });
  }
};

export const markEnquiryContacted = async (id: string): Promise<{ id: string; status: string }> => {
  useEnquiryStore.setState({ saving: true, error: null });
  try {
    const response = await API.patch<EnquiryResponse<{ id: string; status: string }>>(
      `/enquiries/${encodeURIComponent(id)}/contact`,
    );
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to mark enquiry as contacted');
    }
    return response.data.data;
  } catch (error: unknown) {
    if (axios.isAxiosError<EnquiryResponse<{ id: string; status: string }>>(error)) {
      const msg = error.response?.data?.message || error.message;
      useEnquiryStore.setState({ error: msg });
      throw new Error(msg);
    }
    useEnquiryStore.setState({ error: error instanceof Error ? error.message : 'Unable to mark enquiry as contacted' });
    throw error;
  } finally {
    useEnquiryStore.setState({ saving: false });
  }
};

export const deleteEnquiry = async (id: string): Promise<void> => {
  useEnquiryStore.setState({ saving: true, error: null });
  try {
    const response = await API.delete<EnquiryResponse<{ id: string }>>(
      `/enquiries/${encodeURIComponent(id)}`,
    );
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to delete enquiry');
    }
  } catch (error: unknown) {
    if (axios.isAxiosError<EnquiryResponse<{ id: string }>>(error)) {
      const msg = error.response?.data?.message || error.message;
      useEnquiryStore.setState({ error: msg });
      throw new Error(msg);
    }
    useEnquiryStore.setState({ error: error instanceof Error ? error.message : 'Unable to delete enquiry' });
    throw error;
  } finally {
    useEnquiryStore.setState({ saving: false });
  }
};

export const getEnquiryById = async (id: string): Promise<Enquiry> => {
  useEnquiryStore.setState({ loading: true, error: null });
  try {
    const response = await API.get<EnquiryResponse<EnquiryRecord>>(
      `/enquiries/${encodeURIComponent(id)}`,
    );
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to retrieve enquiry');
    }
    return toEnquiry(response.data.data);
  } catch (err) {
    useEnquiryStore.setState({ error: err instanceof Error ? err.message : 'Unable to retrieve enquiry' });
    throw err;
  } finally {
    useEnquiryStore.setState({ loading: false });
  }
};
