import { create } from 'zustand';
import axios from 'axios';
import { API, API_BASE_URL } from '@/config';
import type { AdmissionStatus } from '@/pages/apps/students/admission/admissionData';
import type {
  AdmissionAllocationPayload,
  AdmissionApplicant,
  AdmissionApplicationDetails,
  AdmissionDocument,
  AdmissionDocumentRecord,
  AdmissionFeeComponent,
  AdmissionPayment,
  AdmissionPaymentProof,
  AdmissionRecord,
  AdmissionRefund,
  AdmissionRefundsSummary,
  AdmissionResponse,
  AdmissionStoreState,
  AdmissionWorkflowStatus,
  AdmissionWorkflowSummary,
  CreateAdmissionPayload,
  UpdateAdmissionPayload,
} from '@/interfaces/admissionInterface';

export const getFullPhotoUrl = (url: string | null | undefined): string | null => {
  if (!url) return null;
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:image/')) {
    return url;
  }
  const baseUrl = API_BASE_URL.replace(/\/api\/?$/, '');
  return `${baseUrl}${url.startsWith('/') ? '' : '/'}${url}`;
};

const admissionStatuses: Record<string, AdmissionStatus> = {
  draft: 'Application Submitted',
  submitted: 'Application Submitted',
  pending: 'Application Submitted',
  under_review: 'Under Review',
  documents_pending: 'Under Review',
  under_verification: 'Under Review',
  information_requested: 'Under Review',
  pending_approval: 'Under Review',
  fee_pending: 'Approved',
  registration_pending: 'Approved',
  allocation_pending: 'Approved',
  admission_completed: 'Approved',
  shortlisted: 'Under Review',
  approved: 'Approved',
  rejected: 'Rejected',
  fee_paid: 'Approved',
  admitted: 'Approved',
  withdrawn: 'Withdrawn',
};

const normalizeClientPaymentStatus = (raw: unknown): 'pending' | 'partial' | 'paid' | 'refunded' => {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'paid') return 'paid';
  if (s === 'partial' || s === 'partially_paid') return 'partial';
  if (s === 'refunded') return 'refunded';
  return 'pending';
};

const formatDate = (value: string | Date | null | undefined): { date: string; sortable: string } => {
  if (!value) return { date: '', sortable: '' };
  const dateValue = value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
  const date = new Date(`${dateValue}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return { date: dateValue, sortable: dateValue };
  return {
    date: new Intl.DateTimeFormat('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(date),
    sortable: dateValue,
  };
};

const toAdmissionApplicant = (record: AdmissionRecord): AdmissionApplicant => {
  const appliedDate = formatDate(record.applied_at);
  const rawStatus = record.status.toLowerCase();
  const rawPhoto =
    (record as any).photo_url ||
    (record.answers?.photo_url as string) ||
    (record.answers?.photo_base64 as string) ||
    null;
  return {
    id: record.id,
    applicationNo: record.application_no,
    name: record.student_name,
    gender: record.gender ?? '',
    status:
      admissionStatuses[rawStatus] ??
      (record.status.replace(/_/g, ' ') as AdmissionStatus),
    classApplied: record.course_level || record.course_name || 'Not specified',
    parent: record.guardian_name || '-',
    parentPhone: record.guardian_phone || '-',
    studentPhone: record.student_phone,
    studentEmail: record.student_email ?? '',
    appliedDate: appliedDate.date,
    appliedAt: appliedDate.sortable,
    adminRemarks: record.admin_remarks ?? '',
    photoUrl: rawPhoto,
    academicYear: (record as any).academic_year || (record.answers?.academic_year as string) || '',
    courseId: record.course_id ?? '',
    batchId: record.batch_id ?? '',
    rollNumber: (record as any).roll_number || (record.answers?.roll_number as string) || '',
    admissionDate: (record as any).admission_date || (record.answers?.admission_date as string) || '',
    bloodGroup: (record as any).blood_group || (record.answers?.blood_group as string) || '',
    religion: (record as any).religion || (record.answers?.religion as string) || '',
    category: (record as any).category || (record.answers?.category as string) || '',
    caste: (record as any).caste || (record.answers?.caste as string) || '',
    motherTongue: (record as any).mother_tongue || (record.answers?.mother_tongue as string) || '',
    languagesKnown: (record as any).languages_known || (record.answers?.languages_known as string) || '',
    paymentStatus: normalizeClientPaymentStatus(record.answers?.payment_status),
    paidAmount: Number(record.answers?.paid_amount ?? 0) || 0,
    totalFeeAmount: Number(record.answers?.total_fee_amount ?? 0) || 0,
    feeDue: Boolean(record.answers?.fee_due),
  };
};

const toAdmissionDetails = (record: AdmissionRecord): AdmissionApplicationDetails => ({
  ...toAdmissionApplicant(record),
  studentId: record.linked_student_id ?? null,
  dateOfBirthInput:
    record.date_of_birth instanceof Date
      ? record.date_of_birth.toISOString().slice(0, 10)
      : record.date_of_birth?.slice(0, 10) ?? '',
  guardianEmail: record.guardian_email ?? '',
  courseName: record.course_name ?? '',
  courseLevel: record.course_level ?? '',
  courseEligibility: record.course_eligibility ?? '',
  coursePrerequisites: record.course_prerequisites ?? '',
  courseId: record.course_id ?? '',
  branchId: record.branch_id ?? '',
  batchId: record.batch_id ?? '',
  branchName: record.branch_name ?? '',
  batchName: record.batch_name ?? '',
  rawStatus: record.status,
  answers: record.answers ?? {},
  adminRemarks: record.admin_remarks ?? '',
  cancelledAt: record.cancelled_at
    ? (record.cancelled_at instanceof Date ? record.cancelled_at.toISOString() : String(record.cancelled_at))
    : null,
  cancellationReason: record.cancellation_reason ?? '',
  cancelledBy: record.cancelled_by ?? '',
});

const toAdmissionDocument = (record: AdmissionDocumentRecord): AdmissionDocument => ({
  documentType: record.document_type ?? undefined,
  fileName: record.file_name,
  storageKey: record.storage_key,
  mimeType: record.mime_type ?? 'application/octet-stream',
  verification: record.verification ?? 'pending',
  reviewerNote: record.reviewer_note ?? '',
  uploadedAt: formatDate(record.uploaded_at).date,
});

export const useAdmissionStore = create<AdmissionStoreState>(() => ({
  applicants: [],
  loading: false,
  saving: false,
  error: null,
}));

export const getAdmissionApplicants = async (): Promise<AdmissionApplicant[]> => {
  useAdmissionStore.setState({ loading: true, error: null });
  try {
    const response = await API.get<AdmissionResponse<AdmissionRecord[]>>('/admissions');
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to retrieve admission applications');
    }
    const list = response.data.data.map(toAdmissionApplicant);
    useAdmissionStore.setState({ applicants: list });
    return list;
  } catch (error: unknown) {
    if (axios.isAxiosError<AdmissionResponse<AdmissionRecord[]>>(error)) {
      const msg = error.response?.data?.message || error.message;
      useAdmissionStore.setState({ error: msg });
      throw new Error(msg);
    }
    useAdmissionStore.setState({ error: error instanceof Error ? error.message : 'Unable to retrieve admission applications' });
    throw error;
  } finally {
    useAdmissionStore.setState({ loading: false });
  }
};

export const getAdmissionApplication = async (
  id: string,
): Promise<AdmissionApplicationDetails> => {
  useAdmissionStore.setState({ loading: true, error: null });
  try {
    const response = await API.get<AdmissionResponse<AdmissionRecord>>(
      `/admissions/${encodeURIComponent(id)}`,
    );
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to retrieve admission application');
    }
    return toAdmissionDetails(response.data.data);
  } catch (error: unknown) {
    if (axios.isAxiosError<AdmissionResponse<AdmissionRecord>>(error)) {
      const msg = error.response?.data?.message || error.message;
      useAdmissionStore.setState({ error: msg });
      throw new Error(msg);
    }
    useAdmissionStore.setState({ error: error instanceof Error ? error.message : 'Unable to retrieve admission application' });
    throw error;
  } finally {
    useAdmissionStore.setState({ loading: false });
  }
};

export const createAdminAdmissionPaymentOrder = async (payload: {
  amount: number;
  course_id?: string;
  student_name?: string;
  student_email?: string;
  student_phone?: string;
  existing_student_id?: string;
  application_id?: string;
}): Promise<{
  order_id: string;
  amount: number;
  currency: string;
  key_id: string;
  institution_name: string;
}> => {
  useAdmissionStore.setState({ saving: true, error: null });
  try {
    const response = await API.post<
      AdmissionResponse<{
        order_id: string;
        amount: number;
        currency: string;
        key_id: string;
        institution_name: string;
      }>
    >('/admissions/create-order', payload);
    if (!response.data.success || !response.data.data) {
      throw new Error(response.data.message || 'Unable to initiate Razorpay payment order');
    }
    return response.data.data;
  } catch (error: unknown) {
    if (axios.isAxiosError<{ message?: string }>(error)) {
      const msg = error.response?.data?.message || error.message;
      useAdmissionStore.setState({ error: msg });
      throw new Error(msg);
    }
    useAdmissionStore.setState({ error: error instanceof Error ? error.message : 'Unable to initiate Razorpay payment order' });
    throw error;
  } finally {
    useAdmissionStore.setState({ saving: false });
  }
};

export const createAdmissionApplication = async (
  payload: CreateAdmissionPayload,
): Promise<{ id: string; applicationNo: string; emailSent?: boolean | null }> => {
  useAdmissionStore.setState({ saving: true, error: null });
  try {
    const response = await API.post<{
      success: boolean;
      message?: string;
      application_id?: string;
      reference_no?: string;
      email_sent?: boolean | null;
    }>('/admissions', payload);
    if (!response.data.success) throw new Error(response.data.message || 'Unable to create admission');
    if (!response.data.application_id || !response.data.reference_no) {
      throw new Error('The application was created, but its reference details were not returned.');
    }
    return {
      id: response.data.application_id,
      applicationNo: response.data.reference_no,
      emailSent: response.data.email_sent,
    };
  } catch (error: unknown) {
    if (axios.isAxiosError<{ message?: string }>(error)) {
      const msg = error.response?.data?.message || error.message;
      useAdmissionStore.setState({ error: msg });
      throw new Error(msg);
    }
    useAdmissionStore.setState({ error: error instanceof Error ? error.message : 'Unable to create admission' });
    throw error;
  } finally {
    useAdmissionStore.setState({ saving: false });
  }
};

export const uploadAdmissionPhoto = async (file: File): Promise<{ photo_url: string; file_name: string }> => {
  useAdmissionStore.setState({ saving: true, error: null });
  try {
    const formData = new FormData();
    formData.append('photo', file);
    const response = await API.post<{
      success: boolean;
      data: { photo_url: string; file_name: string };
    }>('/admissions/upload-photo', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return response.data.data;
  } catch (error: unknown) {
    if (axios.isAxiosError<{ message?: string }>(error)) {
      const msg = error.response?.data?.message || error.message;
      useAdmissionStore.setState({ error: msg });
      throw new Error(msg);
    }
    useAdmissionStore.setState({ error: error instanceof Error ? error.message : 'Unable to upload photo' });
    throw error;
  } finally {
    useAdmissionStore.setState({ saving: false });
  }
};

export const getNextAdmissionRollNumber = async (courseId?: string): Promise<string> => {
  useAdmissionStore.setState({ loading: true, error: null });
  try {
    const response = await API.get<AdmissionResponse<{ roll_number: string }>>(
      '/admissions/next-roll-number',
      { params: courseId ? { course_id: courseId } : undefined },
    );
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to generate roll number');
    }
    return response.data.data.roll_number;
  } catch (error: unknown) {
    if (axios.isAxiosError<AdmissionResponse<{ roll_number: string }>>(error)) {
      const msg = error.response?.data?.message || error.message;
      useAdmissionStore.setState({ error: msg });
      throw new Error(msg);
    }
    useAdmissionStore.setState({ error: error instanceof Error ? error.message : 'Unable to generate roll number' });
    throw error;
  } finally {
    useAdmissionStore.setState({ loading: false });
  }
};

export const uploadAdmissionDocument = async (
  applicationId: string,
  file: File,
  documentType = 'other_document',
  title?: string,
): Promise<AdmissionDocument> => {
  useAdmissionStore.setState({ saving: true, error: null });
  try {
    const formData = new FormData();
    formData.append('document', file);
    formData.append('document_type', documentType);
    if (title?.trim()) {
      formData.append('title', title.trim());
    }
    const response = await API.post<AdmissionResponse<AdmissionDocumentRecord>>(
      `/admissions/${encodeURIComponent(applicationId)}/documents`,
      formData,
      { headers: { 'Content-Type': 'multipart/form-data' } },
    );
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to upload document');
    }
    return toAdmissionDocument(response.data.data);
  } catch (error: unknown) {
    if (axios.isAxiosError<AdmissionResponse<AdmissionDocumentRecord>>(error)) {
      const msg = error.response?.data?.message || error.message;
      useAdmissionStore.setState({ error: msg });
      throw new Error(msg);
    }
    useAdmissionStore.setState({ error: error instanceof Error ? error.message : 'Unable to upload document' });
    throw error;
  } finally {
    useAdmissionStore.setState({ saving: false });
  }
};

export const getAdmissionFees = async (id: string): Promise<AdmissionFeeComponent[]> => {
  useAdmissionStore.setState({ loading: true, error: null });
  try {
    const response = await API.get<AdmissionResponse<AdmissionFeeComponent[]>>(
      `/admissions/${encodeURIComponent(id)}/fees`,
    );
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to retrieve admission fees');
    }
    return response.data.data;
  } catch (error: unknown) {
    if (axios.isAxiosError<AdmissionResponse<AdmissionFeeComponent[]>>(error)) {
      const msg = error.response?.data?.message || error.message;
      useAdmissionStore.setState({ error: msg });
      throw new Error(msg);
    }
    useAdmissionStore.setState({ error: error instanceof Error ? error.message : 'Unable to retrieve admission fees' });
    throw error;
  } finally {
    useAdmissionStore.setState({ loading: false });
  }
};

export const getAdmissionWorkflowSummary = async (id: string): Promise<AdmissionWorkflowSummary> => {
  useAdmissionStore.setState({ loading: true, error: null });
  try {
    const response = await API.get<AdmissionResponse<AdmissionWorkflowSummary>>(
      `/admissions/${encodeURIComponent(id)}/workflow`,
    );
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to retrieve admission workflow');
    }
    return response.data.data;
  } catch (error: unknown) {
    if (axios.isAxiosError<AdmissionResponse<AdmissionWorkflowSummary>>(error)) {
      const msg = error.response?.data?.message || error.message;
      useAdmissionStore.setState({ error: msg });
      throw new Error(msg);
    }
    useAdmissionStore.setState({ error: error instanceof Error ? error.message : 'Unable to retrieve admission workflow' });
    throw error;
  } finally {
    useAdmissionStore.setState({ loading: false });
  }
};

export const getAdmissionPayments = async (id: string): Promise<AdmissionPayment[]> => {
  useAdmissionStore.setState({ loading: true, error: null });
  try {
    const response = await API.get<AdmissionResponse<AdmissionPayment[]>>(`/admissions/${encodeURIComponent(id)}/payments`);
    if (!response.data.success) throw new Error(response.data.message || 'Unable to retrieve payment history');
    return response.data.data;
  } catch (error: unknown) {
    if (axios.isAxiosError<AdmissionResponse<AdmissionPayment[]>>(error)) {
      const msg = error.response?.data?.message || error.message;
      useAdmissionStore.setState({ error: msg });
      throw new Error(msg);
    }
    useAdmissionStore.setState({ error: error instanceof Error ? error.message : 'Unable to retrieve payment history' });
    throw error;
  } finally {
    useAdmissionStore.setState({ loading: false });
  }
};

export const getAdmissionPaymentProof = async (
  applicationId: string,
  paymentId: string,
): Promise<AdmissionPaymentProof> => {
  useAdmissionStore.setState({ loading: true, error: null });
  try {
    const response = await API.get<AdmissionResponse<AdmissionPaymentProof>>(
      `/admissions/${encodeURIComponent(applicationId)}/payments/${encodeURIComponent(paymentId)}/proof`,
    );
    if (!response.data.success) throw new Error(response.data.message || 'Unable to retrieve payment proof');
    return response.data.data;
  } catch (error: unknown) {
    if (axios.isAxiosError<AdmissionResponse<AdmissionPaymentProof>>(error)) {
      const msg = error.response?.data?.message || error.message;
      useAdmissionStore.setState({ error: msg });
      throw new Error(msg);
    }
    useAdmissionStore.setState({ error: error instanceof Error ? error.message : 'Unable to retrieve payment proof' });
    throw error;
  } finally {
    useAdmissionStore.setState({ loading: false });
  }
};

export const reviewAdmissionPaymentProof = async (
  applicationId: string,
  paymentId: string,
  input: { decision: 'approved' | 'rejected'; review_note: string },
): Promise<string> => {
  useAdmissionStore.setState({ saving: true, error: null });
  try {
    const response = await API.post<AdmissionResponse<unknown>>(
      `/admissions/${encodeURIComponent(applicationId)}/payments/${encodeURIComponent(paymentId)}/proof/review`,
      input,
    );
    if (!response.data.success) throw new Error(response.data.message || 'Unable to review payment proof');
    return response.data.message || 'Payment proof reviewed.';
  } catch (error: unknown) {
    if (axios.isAxiosError<AdmissionResponse<unknown>>(error)) {
      const msg = error.response?.data?.message || error.message;
      useAdmissionStore.setState({ error: msg });
      throw new Error(msg);
    }
    useAdmissionStore.setState({ error: error instanceof Error ? error.message : 'Unable to review payment proof' });
    throw error;
  } finally {
    useAdmissionStore.setState({ saving: false });
  }
};

export const recordAdmissionPayment = async (
  id: string,
  payload: {
    amount: number;
    method: string;
    reference: string;
    fee_component_id: string | null;
    payment_category?: 'fee' | 'advance' | 'late_fee';
    notes?: string;
    paid_at?: string;
    razorpay_order_id?: string;
    razorpay_payment_id?: string;
    razorpay_signature?: string;
    idempotency_key?: string | null;
  },
): Promise<AdmissionPayment[]> => {
  useAdmissionStore.setState({ saving: true, error: null });
  try {
    const response = await API.post<AdmissionResponse<AdmissionPayment[]>>(
      `/admissions/${encodeURIComponent(id)}/payments`,
      payload,
    );
    if (!response.data.success) throw new Error(response.data.message || 'Unable to record payment');
    return response.data.data;
  } catch (error: unknown) {
    if (axios.isAxiosError<AdmissionResponse<AdmissionPayment[]>>(error)) {
      const msg = error.response?.data?.message || error.message;
      useAdmissionStore.setState({ error: msg });
      throw new Error(msg);
    }
    useAdmissionStore.setState({ error: error instanceof Error ? error.message : 'Unable to record payment' });
    throw error;
  } finally {
    useAdmissionStore.setState({ saving: false });
  }
};

export const updateAdmissionEligibility = async (
  id: string,
  decision: 'pending' | 'eligible' | 'not_eligible',
  remarks: string,
): Promise<AdmissionApplicationDetails> => {
  useAdmissionStore.setState({ saving: true, error: null });
  try {
    const response = await API.patch<AdmissionResponse<AdmissionRecord>>(
      `/admissions/${encodeURIComponent(id)}/eligibility`,
      { decision, remarks },
    );
    if (!response.data.success) throw new Error(response.data.message || 'Unable to save eligibility decision');
    return toAdmissionDetails(response.data.data);
  } catch (error: unknown) {
    if (axios.isAxiosError<AdmissionResponse<AdmissionRecord>>(error)) {
      const msg = error.response?.data?.message || error.message;
      useAdmissionStore.setState({ error: msg });
      throw new Error(msg);
    }
    useAdmissionStore.setState({ error: error instanceof Error ? error.message : 'Unable to save eligibility decision' });
    throw error;
  } finally {
    useAdmissionStore.setState({ saving: false });
  }
};

export const updateAdmissionAllocation = async (
  id: string,
  payload: AdmissionAllocationPayload,
): Promise<AdmissionApplicationDetails> => {
  useAdmissionStore.setState({ saving: true, error: null });
  try {
    const response = await API.patch<AdmissionResponse<AdmissionRecord>>(
      `/admissions/${encodeURIComponent(id)}/allocation`,
      payload,
    );
    if (!response.data.success) throw new Error(response.data.message || 'Unable to save allocation');
    return toAdmissionDetails(response.data.data);
  } catch (error: unknown) {
    if (axios.isAxiosError<AdmissionResponse<AdmissionRecord>>(error)) {
      const msg = error.response?.data?.message || error.message;
      useAdmissionStore.setState({ error: msg });
      throw new Error(msg);
    }
    useAdmissionStore.setState({ error: error instanceof Error ? error.message : 'Unable to save allocation' });
    throw error;
  } finally {
    useAdmissionStore.setState({ saving: false });
  }
};

export const updateAdmissionApplication = async (
  id: string,
  payload: UpdateAdmissionPayload,
): Promise<AdmissionApplicationDetails> => {
  useAdmissionStore.setState({ saving: true, error: null });
  try {
    const response = await API.patch<AdmissionResponse<AdmissionRecord>>(
      `/admissions/${encodeURIComponent(id)}`,
      payload,
    );
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to update admission application');
    }
    return toAdmissionDetails(response.data.data);
  } catch (error: unknown) {
    if (axios.isAxiosError<AdmissionResponse<AdmissionRecord>>(error)) {
      const msg = error.response?.data?.message || error.message;
      useAdmissionStore.setState({ error: msg });
      throw new Error(msg);
    }
    useAdmissionStore.setState({ error: error instanceof Error ? error.message : 'Unable to update admission application' });
    throw error;
  } finally {
    useAdmissionStore.setState({ saving: false });
  }
};

export const updateAdmissionStatus = async (
  id: string,
  status: AdmissionWorkflowStatus,
  notes: string,
): Promise<AdmissionApplicationDetails> => {
  useAdmissionStore.setState({ saving: true, error: null });
  try {
    const response = await API.patch<AdmissionResponse<AdmissionRecord>>(
      `/admissions/${encodeURIComponent(id)}/status`,
      { status, notes },
    );
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to update admission status');
    }
    return toAdmissionDetails(response.data.data);
  } catch (error: unknown) {
    if (axios.isAxiosError<AdmissionResponse<AdmissionRecord>>(error)) {
      const msg = error.response?.data?.message || error.message;
      useAdmissionStore.setState({ error: msg });
      throw new Error(msg);
    }
    useAdmissionStore.setState({ error: error instanceof Error ? error.message : 'Unable to update admission status' });
    throw error;
  } finally {
    useAdmissionStore.setState({ saving: false });
  }
};

export const deleteAdmissionApplication = async (id: string): Promise<string> => {
  useAdmissionStore.setState({ saving: true, error: null });
  try {
    const response = await API.delete<AdmissionResponse<{ id: string }>>(
      `/admissions/${encodeURIComponent(id)}`,
    );
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to delete admission application');
    }
    return response.data.message || 'Admission deleted successfully.';
  } catch (error: unknown) {
    if (axios.isAxiosError<AdmissionResponse<{ id: string }>>(error)) {
      const msg = error.response?.data?.message || error.message;
      useAdmissionStore.setState({ error: msg });
      throw new Error(msg);
    }
    useAdmissionStore.setState({ error: error instanceof Error ? error.message : 'Unable to delete admission application' });
    throw error;
  } finally {
    useAdmissionStore.setState({ saving: false });
  }
};

export const getAdmissionDocuments = async (id: string): Promise<AdmissionDocument[]> => {
  useAdmissionStore.setState({ loading: true, error: null });
  try {
    const response = await API.get<AdmissionResponse<AdmissionDocumentRecord[]>>(
      `/admissions/${encodeURIComponent(id)}/documents`,
    );
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to retrieve admission documents');
    }
    return response.data.data.map(toAdmissionDocument);
  } catch (error: unknown) {
    if (axios.isAxiosError<AdmissionResponse<AdmissionDocumentRecord[]>>(error)) {
      const msg = error.response?.data?.message || error.message;
      useAdmissionStore.setState({ error: msg });
      throw new Error(msg);
    }
    useAdmissionStore.setState({ error: error instanceof Error ? error.message : 'Unable to retrieve admission documents' });
    throw error;
  } finally {
    useAdmissionStore.setState({ loading: false });
  }
};

export const verifyAdmissionDocument = async (
  id: string,
  storageKey: string,
  status: 'verified' | 'rejected' | 'pending' = 'verified',
  reviewerNote = '',
): Promise<void> => {
  useAdmissionStore.setState({ saving: true, error: null });
  try {
    const response = await API.patch<AdmissionResponse<{ updated: number }>>(
      `/admissions/${encodeURIComponent(id)}/documents/verification`,
      { storage_key: storageKey, status, reviewer_note: reviewerNote },
    );
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to update admission document verification');
    }
  } catch (error: unknown) {
    if (axios.isAxiosError<AdmissionResponse<{ updated: number }>>(error)) {
      const msg = error.response?.data?.message || error.message;
      useAdmissionStore.setState({ error: msg });
      throw new Error(msg);
    }
    useAdmissionStore.setState({ error: error instanceof Error ? error.message : 'Unable to update admission document verification' });
    throw error;
  } finally {
    useAdmissionStore.setState({ saving: false });
  }
};

export const cancelAdmissionApplication = async (
  id: string,
  payload: {
    reason: 'document_verification_failed' | 'student_withdrawal' | 'admission_cancelled' | 'other';
    notes: string;
    target_status?: 'withdrawn' | 'rejected';
  },
): Promise<AdmissionApplicationDetails> => {
  useAdmissionStore.setState({ saving: true, error: null });
  try {
    const response = await API.post<AdmissionResponse<AdmissionRecord>>(
      `/admissions/${encodeURIComponent(id)}/cancel`,
      payload,
    );
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to cancel admission application');
    }
    return toAdmissionDetails(response.data.data);
  } catch (error: unknown) {
    if (axios.isAxiosError<AdmissionResponse<AdmissionRecord>>(error)) {
      const msg = error.response?.data?.message || error.message;
      useAdmissionStore.setState({ error: msg });
      throw new Error(msg);
    }
    useAdmissionStore.setState({ error: error instanceof Error ? error.message : 'Unable to cancel admission application' });
    throw error;
  } finally {
    useAdmissionStore.setState({ saving: false });
  }
};

export const getAdmissionRefunds = async (
  id: string,
): Promise<{ refunds: AdmissionRefund[]; summary: AdmissionRefundsSummary }> => {
  useAdmissionStore.setState({ loading: true, error: null });
  try {
    const response = await API.get<AdmissionResponse<{ refunds: AdmissionRefund[]; summary: AdmissionRefundsSummary }>>(
      `/admissions/${encodeURIComponent(id)}/refunds`,
    );
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to retrieve admission refunds');
    }
    return response.data.data;
  } catch (error: unknown) {
    if (axios.isAxiosError<AdmissionResponse<{ refunds: AdmissionRefund[]; summary: AdmissionRefundsSummary }>>(error)) {
      const msg = error.response?.data?.message || error.message;
      useAdmissionStore.setState({ error: msg });
      throw new Error(msg);
    }
    useAdmissionStore.setState({ error: error instanceof Error ? error.message : 'Unable to retrieve admission refunds' });
    throw error;
  } finally {
    useAdmissionStore.setState({ loading: false });
  }
};

export const createAdmissionRefund = async (
  id: string,
  payload: {
    payment_id: string;
    amount: number;
    reason: 'document_verification_failed' | 'student_withdrawal' | 'admission_cancelled' | 'duplicate_payment' | 'other';
    notes?: string;
    mode?: 'razorpay' | 'bank_transfer' | 'upi' | 'cash' | 'cheque' | 'other';
    manual_reference?: string;
    non_refundable_retained?: number;
  },
): Promise<{ id: string; provider_refund_id: string | null }> => {
  useAdmissionStore.setState({ saving: true, error: null });
  try {
    const response = await API.post<AdmissionResponse<{ id: string; provider_refund_id: string | null }>>(
      `/admissions/${encodeURIComponent(id)}/refunds`,
      payload,
    );
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to process refund');
    }
    return response.data.data;
  } catch (error: unknown) {
    if (axios.isAxiosError<AdmissionResponse<{ id: string; provider_refund_id: string | null }>>(error)) {
      const msg = error.response?.data?.message || error.message;
      useAdmissionStore.setState({ error: msg });
      throw new Error(msg);
    }
    useAdmissionStore.setState({ error: error instanceof Error ? error.message : 'Unable to process refund' });
    throw error;
  } finally {
    useAdmissionStore.setState({ saving: false });
  }
};

export const verifyAllAdmissionDocuments = async (id: string): Promise<void> => {
  useAdmissionStore.setState({ saving: true, error: null });
  try {
    const response = await API.patch<AdmissionResponse<{ updated: number }>>(
      `/admissions/${encodeURIComponent(id)}/documents/verification`,
      { mark_all: true },
    );
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to verify admission documents');
    }
  } catch (error: unknown) {
    if (axios.isAxiosError<AdmissionResponse<{ updated: number }>>(error)) {
      const msg = error.response?.data?.message || error.message;
      useAdmissionStore.setState({ error: msg });
      throw new Error(msg);
    }
    useAdmissionStore.setState({ error: error instanceof Error ? error.message : 'Unable to verify admission documents' });
    throw error;
  } finally {
    useAdmissionStore.setState({ saving: false });
  }
};

export const resendAdmissionEmail = async (applicationId: string): Promise<{ message: string }> => {
  useAdmissionStore.setState({ saving: true, error: null });
  try {
    const response = await API.post<AdmissionResponse<unknown>>(
      `/admissions/${encodeURIComponent(applicationId)}/resend-email`,
    );
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to resend admission email');
    }
    return { message: response.data.message || 'Admission email sent.' };
  } catch (error: unknown) {
    if (axios.isAxiosError<AdmissionResponse<unknown>>(error)) {
      const msg = error.response?.data?.message || error.message;
      useAdmissionStore.setState({ error: msg });
      throw new Error(msg);
    }
    useAdmissionStore.setState({ error: error instanceof Error ? error.message : 'Unable to resend admission email' });
    throw error;
  } finally {
    useAdmissionStore.setState({ saving: false });
  }
};

export const getAdmissionDocumentPreviewUrl = (storageKey: string): string | null => {
  try {
    const apiUrl = new URL(API_BASE_URL, window.location.origin);
    const apiPath = apiUrl.pathname.replace(/\/api\/?$/, '');
    const baseUrl = `${apiUrl.origin}${apiPath}/`;
    const previewUrl = new URL(storageKey.replace(/^\/+/, ''), baseUrl);
    return previewUrl.origin === apiUrl.origin ? previewUrl.href : null;
  } catch {
    return null;
  }
};

export const downloadAdmissionDocument = async (
  admissionDocument: AdmissionDocument,
): Promise<void> => {
  useAdmissionStore.setState({ loading: true, error: null });
  try {
    const fileUrl = getAdmissionDocumentPreviewUrl(admissionDocument.storageKey);
    if (!fileUrl) throw new Error('A download URL is not available for this document.');

    const response = await fetch(fileUrl);
    if (!response.ok) throw new Error('Unable to download the selected document.');

    const objectUrl = URL.createObjectURL(await response.blob());
    const link = window.document.createElement('a');
    link.href = objectUrl;
    link.download = admissionDocument.fileName;
    link.style.display = 'none';
    window.document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Unable to download the selected document.';
    useAdmissionStore.setState({ error: msg });
    throw error;
  } finally {
    useAdmissionStore.setState({ loading: false });
  }
};
