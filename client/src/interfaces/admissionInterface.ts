import type { IconType } from 'react-icons';
import type { AdmissionStatus } from '@/pages/apps/students/admission/admissionData';

export type AdmissionResponse<T> = {
  success: boolean;
  data: T;
  message?: string;
};

export type AdmissionRecord = {
  id: string;
  linked_student_id: string | null;
  application_no: string;
  student_name: string;
  date_of_birth: string | Date | null;
  gender: string | null;
  status: string;
  applied_at: string | Date;
  guardian_name: string | null;
  guardian_phone: string | null;
  guardian_email: string | null;
  student_phone: string;
  student_email: string | null;
  applicant_name: string | null;
  course_name: string | null;
  course_level: string | null;
  course_eligibility: string | null;
  course_prerequisites: string | null;
  course_id: string | null;
  branch_id: string | null;
  branch_name: string | null;
  batch_id: string | null;
  batch_name: string | null;
  answers: Record<string, unknown>;
  admin_remarks: string | null;
  cancelled_at?: string | Date | null;
  cancellation_reason?: string | null;
  cancelled_by?: string | null;
};

export type AdmissionDocumentRecord = {
  document_type?: string | null;
  file_name: string;
  storage_key: string;
  mime_type: string | null;
  verification: string | null;
  reviewer_note?: string | null;
  uploaded_at: string | Date;
};

export type AdmissionDocument = {
  documentType?: string;
  fileName: string;
  storageKey: string;
  mimeType: string;
  verification: string;
  reviewerNote: string;
  uploadedAt: string;
};

export type AdmissionFeeComponent = {
  id: string;
  component_type: string;
  name: string;
  amount: string | number;
  is_payable_on_apply: boolean;
  is_refundable: boolean;
  tax_percent: string | number;
  sort_order: number;
};

export type AdmissionApplicant = {
  id: string;
  applicationNo: string;
  name: string;
  gender: string;
  status: AdmissionStatus;
  classApplied: string;
  parent: string;
  parentPhone: string;
  studentPhone: string;
  studentEmail: string;
  appliedDate: string;
  appliedAt: string;
  adminRemarks: string;
  photoUrl?: string | null;
  academicYear?: string;
  courseId?: string;
  batchId?: string;
  rollNumber?: string;
  admissionDate?: string;
  bloodGroup?: string;
  religion?: string;
  category?: string;
  caste?: string;
  motherTongue?: string;
  languagesKnown?: string;
  paymentStatus: 'pending' | 'partial' | 'paid' | 'refunded';
  paidAmount: number;
  totalFeeAmount: number;
  feeDue?: boolean;
};

export type AdmissionApplicationDetails = AdmissionApplicant & {
  studentId: string | null;
  dateOfBirthInput: string;
  guardianEmail: string;
  courseName: string;
  courseLevel: string;
  courseEligibility: string;
  coursePrerequisites: string;
  courseId: string;
  branchId: string;
  batchId: string;
  branchName: string;
  batchName: string;
  rawStatus: string;
  answers: Record<string, unknown>;
  adminRemarks: string;
  cancelledAt: string | null;
  cancellationReason: string;
  cancelledBy: string;
};

export type UpdateAdmissionPayload = {
  student_name: string;
  date_of_birth: string;
  gender: string;
  phone: string;
  email: string;
  guardian_name?: string;
  guardian_phone?: string;
  guardian_email?: string;
  photo_url?: string;
  photo_base64?: string;
  academic_year?: string;
  admission_date?: string;
  roll_number?: string;
  status?: string;
  blood_group?: string;
  religion?: string;
  category?: string;
  caste?: string;
  mother_tongue?: string;
  languages_known?: string;
  course_id?: string;
  branch_id?: string | null;
  batch_id?: string | null;
  mode?: string;
  answers?: Record<string, any>;
  documents?: Array<{
    name: string;
    mime_type: string;
    document_type: string;
    content_base64: string;
    replace_storage_key?: string;
  }>;
  fee_plan?: 'one_time' | 'installment';
  fee_cadence?: string;
  first_due_date?: string;
  installment_count?: number;
  installment_amount?: number;
  total_fee_amount?: number;
  paid_amount?: number;
  payment_type?: 'online' | 'offline';
  payment_collection_mode?: 'razorpay' | 'offline_now' | 'pay_later';
  razorpay_order_id?: string;
  razorpay_payment_id?: string;
  razorpay_signature?: string;
  offline_payment_method?: string;
  offline_payment_reference?: string;
};

export type CreateAdmissionPayload = {
  student_name: string;
  date_of_birth: string;
  gender: string;
  phone: string;
  email: string;
  course_id: string;
  branch_id: string | null;
  batch_id: string | null;
  mode: 'offline' | 'online' | 'hybrid';
  guardian_name: string;
  guardian_phone: string;
  guardian_email: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  previous_school: string;
  previous_marks: string;
  remarks: string;
  declaration_accepted: boolean;
  documents?: Array<{ name: string; mime_type: string; document_type: string; content_base64: string }>;
  academic_year?: string;
  admission_no?: string;
  roll_number?: string;
  admission_date?: string;
  status?: string;
  blood_group?: string;
  religion?: string;
  category?: string;
  caste?: string;
  mother_tongue?: string;
  languages_known?: string;
  photo_url?: string;
  photo_base64?: string;
  fee_plan?: 'one_time' | 'installment';
  fee_cadence?: string;
  first_due_date?: string;
  installment_count?: number;
  installment_amount?: number;
  total_fee_amount?: number;
  paid_amount?: number;
  payment_type?: 'online' | 'offline';
  payment_collection_mode?: 'razorpay' | 'offline_now' | 'pay_later';
  razorpay_order_id?: string;
  razorpay_payment_id?: string;
  razorpay_signature?: string;
  offline_payment_method?: string;
  offline_payment_reference?: string;
};

export type AdmissionWorkflowStatus =
  | 'submitted'
  | 'under_review'
  | 'documents_pending'
  | 'approved'
  | 'rejected'
  | 'withdrawn'
  | 'admitted'
  | 'under_verification'
  | 'information_requested'
  | 'pending_approval'
  | 'fee_pending'
  | 'registration_pending'
  | 'allocation_pending'
  | 'admission_completed'
  | 'fee_paid';

export type AdmissionWorkflowSummary = {
  status: string;
  document_count: number;
  verified_document_count: number;
  total_fees: string | number;
  paid_amount: string | number;
  refunded_amount?: string | number;
  fee_summary?: {
    base_fee?: number;
    discount_total?: number;
    net_payable: number;
    gross_paid: number;
    refunded_total: number;
    net_paid: number;
    balance_due: number;
    payment_status: string;
    cadence?: string;
    installment_count?: number;
    first_due_date?: string | null;
    payments?: Array<{
      id: string;
      receipt_no?: string | null;
      amount: number;
      currency?: string;
      provider: string;
      method: string | null;
      provider_payment_id?: string | null;
      payment_category?: string;
      notes?: string;
      status: string;
      paid_at: string | null;
      created_at: string;
      cancelled_at?: string | null;
    }>;
    installments?: Array<{
      id: string;
      plan_id: string;
      installment_no: number;
      title: string;
      amount: number;
      paid_amount: number;
      due_date: string;
      late_fee_applied: number;
      status: 'pending' | 'partial' | 'paid' | 'overdue';
      paid_at: string | null;
    }>;
  } | null;
  activity: Array<{ status: string; remarks: string | null; date: string }>;
};

export type AdmissionPayment = {
  id: string;
  receipt_no?: string | null;
  amount: string | number;
  currency: string;
  provider: string;
  method: string | null;
  reference: string | null;
  provider_order_id?: string | null;
  payment_category?: string;
  notes?: string;
  cancelled_at?: string | null;
  cancellation_reason?: string | null;
  status: string;
  paid_at: string | null;
  created_at: string;
  fee_component: string | null;
  refunded_amount?: string | number;
  proof_file_name?: string | null;
  proof_review_status?: 'approved' | 'rejected' | null;
  proof_review_note?: string | null;
};

export type AdmissionPaymentProof = {
  file_name: string;
  mime_type: 'image/jpeg' | 'image/png' | 'application/pdf';
  content_base64: string;
};

export type AdmissionRefund = {
  id: string;
  payment_id: string;
  amount: string | number;
  currency: string;
  reason: string;
  notes: string | null;
  mode: string;
  provider: string;
  provider_refund_id: string | null;
  manual_reference: string | null;
  status: string;
  non_refundable_retained: string | number;
  processed_at: string | null;
  created_at: string;
  payment_reference: string | null;
  payment_method: string | null;
  payment_amount: string | number;
};

export type AdmissionRefundsSummary = {
  total_paid: number;
  total_refunded: number;
  refundable_fee_cap: number;
  non_refundable_fee_total: number;
  max_refundable_from_payments: number;
  recommended_refundable: number;
};

export type AdmissionAllocationPayload = {
  course_id: string;
  branch_id: string | null;
  mode: 'offline' | 'online' | 'hybrid';
  batch_id: string | null;
};

export interface AdmissionStoreState {
  applicants: AdmissionApplicant[];
  loading: boolean;
  saving: boolean;
  error: string | null;
}

export type AdmissionFormSectionDefinition = {
  id: string;
  title: string;
  icon: IconType;
};

export type AcademicRecordRow = {
  exam_passed: string;
  institute_name: string;
  passing_year: string;
  grade: string;
};

export type AdmissionTabLabel =
  | 'Application Details'
  | 'Documents'
  | 'Eligibility'
  | 'Fees & Payments'
  | 'Allocation'
  | 'Status / Review'
  | 'Activity History';

export type AdmissionProfileSection =
  | 'Personal'
  | 'Academic'
  | 'Medical'
  | 'Guardian'
  | 'Emergency'
  | 'Transport'
  | 'Hostel'
  | 'Previous School'
  | 'Interview'
  | 'Notes';

export type AdmissionReviewSelection = AdmissionWorkflowStatus | 'eligible' | 'not_eligible';
export type AdmissionStatusFilter = AdmissionStatus | 'All';

export type AdmissionVerificationRow = {
  key: string;
  label: string;
  isMandatory?: boolean;
  document: AdmissionDocument | null;
};

export type AdmissionStatsProps = {
  applicants: AdmissionApplicant[];
  isLoading: boolean;
  hasError: boolean;
};
