import type { ReactNode } from 'react';
import type { InstituteSystemSettingsPayload } from '@/services/systemSettingsService';
import type { ExamConfigurationSettings } from '@/services/examConfigurationService';
import type {
  AdmitCardTemplateKey,
  AdmitCardTextConfig,
  AdmitCardThemeColors,
} from '@/services/admitCardAllocationService';

export type StudentFeeRecord = {
  id: string;
  student_id: string;
  name: string;
  first_name?: string;
  last_name?: string;
  email?: string;
  phone?: string;
  gender?: string;
  date_of_birth?: string;
  admission_date?: string;
  status: string;
  fee_status: string;
  academic_year?: string;
  admission_no?: string;
  roll_number?: string;
  photo_url?: string;
  blood_group?: string;
  religion?: string;
  category?: string;
  caste?: string;
  mother_tongue?: string;
  languages_known?: string;
  address?: string;
  city?: string;
  state?: string;
  pincode?: string;
  guardian_name?: string;
  guardian_phone?: string;
  guardian_email?: string;
  created_at: string;
  application_id?: string;
  course_id?: string;
  branch_id?: string;
  batch_id?: string;
  course_name?: string;
  course_code?: string;
  branch_name?: string;
  batch_name?: string;
  batch_code?: string;
  app_no?: string;
  fee_plan?: 'one_time' | 'installment' | string;
  installment_count?: string | number;
  total_fee_amount?: string | number;
  portal_paid_amount?: string | number;
  portal_payment_status?: string;
  razorpay_payment_id?: string;
  total_paid_payments?: string | number;
  payments_count?: number;
  total_refunded?: string | number;
  active_enrollment_count?: number;
  active_enrollments?: Array<{
    course_id: string;
    course_name: string;
    course_code?: string;
    branch_name?: string | null;
    batch_name?: string | null;
    batch_code?: string | null;
  }>;
};

export type StudentListStats = {
  total_students: number;
  full_paid_count: number;
  installment_count: number;
  total_collected: number;
};

export type StudentListResponse = {
  success: boolean;
  data: StudentFeeRecord[];
  stats: StudentListStats;
  message?: string;
};

export type StudentSubjectOption = {
  id: string;
  code: string;
  name: string;
  type: string;
  credits?: number;
  is_mandatory?: boolean;
};

export type StudentEnrollmentRecord = {
  id: string;
  course_id: string;
  course_name: string;
  course_code: string;
  branch_id?: string | null;
  branch_name?: string | null;
  batch_id?: string | null;
  batch_name?: string | null;
  batch_code?: string | null;
  roll_number?: string | null;
  subject_ids: string[];
  available_subjects: StudentSubjectOption[];
  status: 'active' | 'completed' | 'transferred' | 'discontinued' | 'inactive';
  enrolled_at: string;
  completed_at?: string | null;
  notes?: string | null;
};

export type StudentBatchHistoryEntry = {
  id: string;
  batch_id: string;
  batch_name: string;
  batch_code?: string | null;
  enrollment_date: string;
  status: string;
  transfer_reason?: string | null;
  transferred_to_batch_name?: string | null;
};

export type StudentAttendanceEntry = {
  id: string;
  attendance_date: string;
  status: 'present' | 'absent' | 'late' | 'excused';
  remarks?: string | null;
  course_name?: string | null;
  batch_name?: string | null;
};

export type StudentExamResultEntry = {
  id: string;
  exam_id?: string | null;
  exam_name: string;
  subject_name?: string | null;
  exam_date: string;
  max_marks: number;
  obtained_marks?: number | null;
  grade?: string | null;
  result_status: 'pass' | 'fail' | 'absent';
  remarks?: string | null;
  course_name?: string | null;
  batch_name?: string | null;
};

export type StudentProfilePayload = {
  student: StudentFeeRecord;
  institute: {
    id: string;
    name: string;
    slug: string;
    email?: string | null;
    phone?: string | null;
    address?: string | null;
    city?: string | null;
    state?: string | null;
    logo_url?: string | null;
  } | null;
  application: {
    id: string;
    application_no: string;
    status: string;
    academic_year?: string | null;
    roll_number?: string | null;
    admission_date?: string | null;
    answers?: Record<string, unknown>;
    admin_remarks?: string | null;
  } | null;
  enrollments: StudentEnrollmentRecord[];
  batch_history: StudentBatchHistoryEntry[];
  documents: Array<{
    id: string;
    file_name: string;
    storage_key: string;
    mime_type: string;
    verification: string;
    reviewer_note?: string | null;
  }>;
  payments: Array<{
    id: string;
    receipt_no?: string | null;
    application_id?: string | null;
    course_id?: string | null;
    amount: string | number;
    currency: string;
    provider: string;
    method: string;
    reference?: string | null;
    payment_category?: string;
    notes?: string;
    cancelled_at?: string | null;
    cancellation_reason?: string | null;
    status: string;
    paid_at?: string | null;
    created_at: string;
    fee_component?: string | null;
    application_no?: string | null;
    course_name?: string | null;
    refunded_amount?: string | number;
  }>;
  refunds: Array<{
    id: string;
    amount: string | number;
    reason: string;
    mode: string;
    provider_refund_id?: string | null;
    manual_reference?: string | null;
    status: string;
    processed_at?: string | null;
    created_at: string;
  }>;
  fee_components: Array<{
    id: string;
    course_id?: string | null;
    course_name?: string | null;
    course_code?: string | null;
    name: string;
    component_type?: string;
    amount: string | number;
    tax_percent?: string | number | null;
    due_date?: string | null;
    frequency?: string | null;
    is_payable_on_apply?: boolean;
    is_refundable?: boolean;
  }>;
  fee_summary?: {
    base_fee: number;
    discount_total: number;
    waiver_total: number;
    late_fee_total: number;
    net_payable: number;
    net_paid: number;
    balance_due: number;
    advance_credit: number;
    overdue_amount: number;
  };
  fee_summaries?: Array<{
    application_id: string;
    course_id: string | null;
    course_name: string | null;
    cadence: string;
    installment_count: number;
    first_due_date: string | null;
    base_fee: number;
    discount_total: number;
    waiver_total: number;
    late_fee_total: number;
    net_payable: number;
    net_paid: number;
    balance_due: number;
    advance_credit: number;
    overdue_amount: number;
    items: Array<Record<string, any>>;
    adjustments: Array<Record<string, any>>;
    installments: Array<Record<string, any>>;
  }>;
  installments?: Array<{
    id: string;
    application_id?: string | null;
    course_id?: string | null;
    course_name?: string | null;
    installment_no: number;
    title: string;
    amount: number;
    paid_amount: number;
    due_date: string;
    late_fee_applied: number;
    status: 'pending' | 'partial' | 'paid' | 'overdue';
    paid_at?: string | null;
  }>;
  adjustments?: Array<{
    id: string;
    application_id?: string | null;
    course_name?: string | null;
    adjustment_type: 'discount' | 'scholarship' | 'waiver' | 'late_fee' | 'surcharge';
    title: string;
    amount: number;
    reason?: string;
    status: 'active' | 'void';
    created_at: string;
  }>;
  attendance: StudentAttendanceEntry[];
  attendance_summary: {
    total: number;
    present: number;
    absent: number;
    late: number;
    excused: number;
    percentage: number;
  };
  exam_results: StudentExamResultEntry[];
  exam_summary: {
    total_exams: number;
    passed: number;
    failed: number;
    absent: number;
    average_percentage: number;
  };
  system_settings?: InstituteSystemSettingsPayload['settings'] | null;
};

export type BulkImportStudentRow = {
  student_name: string;
  phone: string;
  email?: string;
  date_of_birth?: string;
  gender?: string;
  guardian_name?: string;
  guardian_phone?: string;
  guardian_email?: string;
  address?: string;
  city?: string;
  state?: string;
  pincode?: string;
  course_name_or_code?: string;
  branch_name?: string;
  batch_name?: string;
  roll_number?: string;
  academic_year?: string;
  paid_amount?: number;
  payment_method?: string;
};

export type AttendanceRosterRow = {
  id: string;
  student_id: string;
  name: string;
  roll_number?: string | null;
  phone?: string | null;
  photo_url?: string | null;
  course_id?: string | null;
  course_name?: string | null;
  batch_id?: string | null;
  batch_name?: string | null;
  attendance_status?: 'present' | 'absent' | 'late' | 'excused' | null;
  attendance_remarks?: string | null;
};

export type StudentExamSchedule = {
  id: string;
  title: string;
  exam_type_id?: string | null;
  exam_format_id?: string | null;
  exam_category_name?: string | null;
  academic_year?: string | null;
  course_id?: string | null;
  course_name?: string | null;
  branch_id?: string | null;
  branch_ids?: string[];
  batch_id?: string | null;
  batch_name?: string | null;
  subject_id?: string | null;
  subject_name?: string | null;
  subject_label?: string | null;
  subject_code?: string | null;
  exam_date: string | null;
  start_time: string | null;
  end_time?: string | null;
  duration_minutes: number | null;
  room: string | null;
  invigilator: string | null;
  max_marks: number;
  passing_marks: number;
  status: string;
  exam_status?: 'active' | 'inactive';
  calculate_percentage?: boolean;
  enable_student_ranking?: boolean;
  grading_system?: string;
  allow_supplementary_exam?: boolean;
  result_publishing?: boolean;
  graded_count: number;
  workflow_has_admit_card?: boolean;
  workflow_eligible_count?: number;
  workflow_addressed_count?: number;
  workflow_enrollment_complete?: boolean;
  workflow_results_calculated?: boolean;
  workflow_results_published?: boolean;
  workflow_ranking_generated?: boolean;
};

export type StudentExamDraftInput = {
  title: string;
  exam_type_id: string;
  exam_format_id: string;
  course_id: string;
  branch_ids: string[];
  exam_status: 'active' | 'inactive';
  settings: ExamConfigurationSettings;
};

export type StudentExamDraft = Omit<StudentExamDraftInput, 'exam_format_id'> & {
  id: string;
  exam_format_id: string | null;
  exam_category_name: string;
  academic_year: string;
  course_name: string;
  max_marks: number;
  passing_marks: number;
  status: 'draft';
  created_at: string;
};

export type ExamEnrollmentStudent = {
  id: string;
  student_id: string | null;
  admission_no?: string | null;
  name: string;
  roll_number?: string | null;
  email?: string | null;
  phone?: string | null;
  photo_url?: string | null;
  gender?: string | null;
  date_of_birth?: string | null;
  course_name?: string | null;
  batch_name?: string | null;
  branch_name?: string | null;
  is_eligible: boolean;
  is_enrolled: boolean;
  is_rejected: boolean;
  has_results: boolean;
  has_published_results: boolean;
};

export type StudentExamEnrollmentData = {
  exam: {
    id: string;
    title: string;
    course_id: string | null;
    batch_id: string | null;
    exam_type_id: string | null;
    exam_status: 'active' | 'inactive';
    status: string;
    course_name: string | null;
    batch_name: string | null;
    exam_category_name: string | null;
    academic_year: string | null;
    is_active: boolean;
    subjects: Array<{
      id: string;
      subject_id: string | null;
      subject_name: string | null;
      subject_code: string | null;
      exam_date: string | null;
    }>;
  };
  students: ExamEnrollmentStudent[];
  eligible_count: number;
  enrolled_count: number;
  enrollment_managed: boolean;
};

export type StudentExamAttendanceRecord = {
  student_id: string;
  status: 'present' | 'absent';
  attendance_method: 'qr' | 'manual';
  marked_at: string;
  marked_by: string | null;
};

export type StudentExamAttendanceCheckIn = StudentExamAttendanceRecord & {
  student_name: string;
  roll_number: string | null;
};

export type StudentExamAdmitCardQr = {
  token: string;
  qr_payload: string;
  qr_format: string;
  qr_version: number;
  created_at: string;
};

export type PublicStudentExamAdmitCard = {
  allow_redownload: boolean;
  download_allowed: boolean;
  institute_name: string;
  exam: {
    title: string;
    exam_category_name: string | null;
    academic_year: string;
    course_name: string | null;
    batch_name: string | null;
    subjects: Array<{
      id: string;
      subject_name: string;
      subject_code: string | null;
      exam_date: string | null;
      start_time: string | null;
      end_time: string | null;
      room: string | null;
      invigilator: string | null;
    }>;
  };
  student: {
    name: string;
    student_id: string | null;
    admission_no: string | null;
    roll_number: string | null;
    photo_url: string | null;
    course_name: string | null;
  };
  template: {
    template_key: AdmitCardTemplateKey;
    text_config: Partial<AdmitCardTextConfig>;
    custom_theme_colors: Partial<AdmitCardThemeColors>;
  };
};

export type StudentExamInput = {
  title: string;
  exam_type_id: string;
  course_id?: string | null;
  batch_id?: string | null;
  subject_id?: string | null;
  subject_name?: string | null;
  exam_date: string;
  start_time: string;
  end_time: string;
  duration_minutes: number;
  room: string;
  invigilator: string;
  max_marks: number;
  passing_marks: number;
};

export type StudentExamScheduleBatchInput = {
  title: string;
  exam_type_id: string;
  course_id: string;
  draft_id?: string;
  batch_id?: string | null;
  max_marks: number;
  passing_marks: number;
  schedules: Array<{
    subject_id: string;
    exam_date: string;
    start_time: string;
    end_time: string;
    duration_minutes: number;
    room: string;
    invigilator: string;
  }>;
};

export type ExamResultVerificationData = {
  exam: {
    id: string;
    title: string;
    course_id: string | null;
    batch_id: string | null;
    exam_type_id: string | null;
    course_name: string | null;
    batch_name: string | null;
    exam_category_name: string | null;
    academic_year: string | null;
    calculate_percentage: boolean;
    enable_student_ranking: boolean;
    result_publishing: boolean;
  };
  subjects: Array<{
    id: string;
    subject_name: string;
    subject_code: string | null;
    exam_date: string | null;
    max_marks: number;
    passing_marks: number;
    result_count: number;
    marks_count: number;
    absent_count: number;
    pending_count: number;
    result_verified: boolean;
  }>;
  student_count: number;
  is_complete: boolean;
  calculated_at: string | null;
  ranking_generated_at: string | null;
  is_published: boolean;
  published_at: string | null;
  calculated_results: Array<{
    student_id: string;
    student_code: string | null;
    name: string;
    roll_number: string | null;
    total_marks: number | string;
    max_marks: number | string;
    percentage: number | string;
    grade: string;
    result_status: 'pass' | 'fail';
    rank: number;
    subject_count: number;
    attended_subject_count: number;
    absent_subject_count: number;
    calculated_at: string;
    ranking_generated_at: string | null;
    published_at: string | null;
    published_by: string | null;
    subject_results: Array<{
      exam_id: string;
      subject_name: string;
      obtained_marks: number | null;
      max_marks: number;
      grade: string | null;
      result_status: 'pass' | 'fail' | 'absent' | null;
    }>;
  }>;
};

export type GeneratedStudentRanking = {
  exam_id: string;
  exam_title: string;
  course_name: string | null;
  batch_name: string | null;
  exam_category_name: string | null;
  academic_year: string | null;
  student_id: string;
  student_code: string | null;
  student_name: string;
  roll_number: string | null;
  rank: number;
  total_marks: number | string;
  max_marks: number | string;
  percentage: number | string;
  grade: string;
  result_status: 'pass' | 'fail';
  ranking_generated_at: string;
  published_at: string | null;
};

export interface StudentStoreState {
  students: StudentFeeRecord[];
  stats: StudentListStats | null;
  loading: boolean;
  saving: boolean;
  error: string | null;
}

export type StudentApiResponse<T> = {
  success: boolean;
  data: T;
  message?: string;
};

export type StudentProfileTab = 'Overview' | 'Courses & Batches' | 'Documents' | 'Fees & Payments';
export type StudentFeePlanFilter = 'All' | 'Full Paid' | 'Installment';

export type BulkStudentImportModalProps = {
  onClose: () => void;
  onSuccess: () => void;
};

export type StudentIdCardModalProps = {
  student: StudentFeeRecord;
  instituteName?: string;
  instituteAddress?: string | null;
  institutePhone?: string | null;
  systemSettings?: InstituteSystemSettingsPayload['settings'] | null;
  onClose: () => void;
};

export type StudentLoginResult = {
  name: string;
  email: string;
  phone?: string | null;
  application_id?: string;
  institute_name: string;
  institute_slug: string;
  logo_url: string | null;
  branding_name: string;
  favicon_url: string | null;
  application_no: string;
  application_status: string;
  course_name: string | null;
  branch_name: string | null;
  batch_name: string | null;
};

export type StudentInstitutionBranding = {
  name: string;
  logo_url: string | null;
  branding_name: string;
  favicon_url: string | null;
};

export type StudentLoginApiResponse = {
  success: boolean;
  message?: string;
  token: string;
  student: StudentLoginResult;
};

export type StudentSiteConfig = {
  slug: string;
  name: string;
  logo_url: string | null;
  branding_name: string;
  favicon_url: string | null;
};

export type StudentSiteConfigResponse = {
  success: boolean;
  data?: StudentSiteConfig;
};

export type StudentPortalPageProps = {
  title: string;
  description?: string;
  children: (student: StudentLoginResult) => ReactNode;
};

export type StudentPortalExamSchedule = {
  id: string;
  title: string;
  exam_date: string | null;
  start_time: string | null;
  end_time: string | null;
  duration_minutes: number | null;
  room: string | null;
  invigilator: string | null;
  max_marks: number | string;
  passing_marks: number | string;
  status: string;
  exam_status: 'active' | 'inactive';
  course_id: string;
  branch_id: string | null;
  branch_ids: string[];
  exam_type_id: string | null;
  course_name: string | null;
  batch_id: string | null;
  batch_name: string | null;
  subject_name: string;
  subject_code: string | null;
  exam_category_name: string | null;
  academic_year: string | null;
};

export type StudentPublishedExamResult = {
  exam_id: string;
  exam_title: string;
  exam_date: string | null;
  course_name: string | null;
  batch_name: string | null;
  exam_category_name: string | null;
  academic_year: string | null;
  total_marks: number | string;
  max_marks: number | string;
  percentage: number | string;
  grade: string;
  result_status: 'pass' | 'fail';
  rank: number;
  subject_count: number;
  attended_subject_count: number;
  absent_subject_count: number;
  calculated_at: string;
  published_at: string;
  subject_results: Array<{
    exam_id: string;
    subject_name: string;
    exam_date: string | null;
    obtained_marks: number | string | null;
    max_marks: number | string;
    grade: string | null;
    result_status: 'pass' | 'fail' | 'absent' | null;
  }>;
};

export type StudentAdmitCard = {
  exam_id: string;
  exam_group_key: string;
  token: string;
  title: string;
  exam_date: string | null;
  start_time: string | null;
  end_time: string | null;
  course_name: string | null;
  batch_name: string | null;
  exam_category_name: string | null;
  academic_year: string | null;
};

export type StudentUploadedStudyMaterial = {
  id: string;
  title: string;
  description?: string | null;
  material_type: string;
  file_url?: string | null;
  file_name?: string | null;
  external_url?: string | null;
  uploaded_by_name?: string | null;
  created_at: string;
};

export type StudentPortalEnrolledCourse = {
  application_id: string;
  application_no: string;
  application_status: string;
  course_id: string | null;
  course_code: string | null;
  course_name: string | null;
  course_level: string | null;
  course_description: string | null;
  course_syllabus?: string | null;
  brochure_url?: string | null;
  materials_resources?: string | null;
  uploaded_materials?: StudentUploadedStudyMaterial[];
  course_subjects: Array<{
    id: string;
    code: string | null;
    name: string;
    type: string | null;
    credits: number | string | null;
    is_mandatory: boolean;
  }>;
  branch_name: string | null;
  batch_id: string | null;
  batch_code: string | null;
  batch_name: string | null;
  start_date: string | null;
  end_date: string | null;
  start_time: string | null;
  end_time: string | null;
  days_of_week: string[] | string | null;
  classroom: string | null;
  teacher_name: string | null;
};

export type StudentStudyMaterialCourse = {
  application_id: string;
  application_no: string;
  application_status: string;
  course_code: string | null;
  course_name: string | null;
  course_level: string | null;
  course_description: string | null;
  course_syllabus: string | null;
  brochure_url: string | null;
  materials_resources: string | null;
  uploaded_materials?: StudentUploadedStudyMaterial[];
};

export type StudentAttendanceSummary = {
  total: number;
  present: number;
  absent: number;
  late: number;
  leave: number;
  excused: number;
  attendance_percentage: number;
};

export type StudentAssignmentStatusFilter =
  | 'all'
  | 'not_submitted'
  | 'draft'
  | 'awaiting_review'
  | 'graded';

export type StudentExaminationStatus = 'upcoming' | 'completed' | 'cancelled';
export type StudentExaminationStatusFilter = 'all' | StudentExaminationStatus;
export type StudentExaminationViewMode = 'grid' | 'list';

export type StudentExaminationGroup = {
  key: string;
  title: string;
  course_name: string | null;
  batch_name: string | null;
  exam_category_name: string | null;
  academic_year: string | null;
  schedules: StudentPortalExamSchedule[];
  dates: string[];
  status: StudentExaminationStatus;
};

export type StudentResultExaminationGroup = {
  key: string;
  schedules: StudentPortalExamSchedule[];
  dates: string[];
};

export type StudentResultListItem = {
  examId: string;
  title: string;
  date: string;
  sortDate: string;
  result: StudentPublishedExamResult | null;
};

export type StudentPortalAcademicRecord = {
  exam_passed: string;
  institute_name: string;
  passing_year: string;
  grade: string;
};

export type StudentPortalProfileForm = {
  student_name: string;
  date_of_birth: string;
  gender: string;
  phone: string;
  email: string;
  course_id: string;
  branch_id: string;
  batch_id: string;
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
  academic_year: string;
  admission_date: string;
  roll_number: string;
  blood_group: string;
  religion: string;
  category: string;
  caste: string;
  mother_tongue: string;
  languages_known: string;
  guardian_relationship: string;
  guardian_occupation: string;
  father_name: string;
  mother_name: string;
  permanent_address: string;
  academic_records: StudentPortalAcademicRecord[];
};

export type StudentPortalProfileResponse = {
  student: StudentLoginResult & StudentPortalProfileForm & {
    application_id: string;
    application_status: string;
    application_no: string;
    course_name: string | null;
    branch_name: string | null;
    batch_name: string | null;
    withdrawal_requested?: boolean;
    withdrawal_reason?: string;
    withdrawal_requested_at?: string | null;
  };
  courses: Array<{ id: string; name: string }>;
  branches: Array<{ id: string; name: string }>;
  batches: Array<{ id: string; name: string; course_id: string; branch_id: string | null }>;
  documents: Array<{
    file_name: string;
    storage_key: string;
    mime_type: string;
    verification: string;
    reviewer_note?: string | null;
  }>;
  fees: Array<{
    id: string;
    name: string;
    component_type: string;
    amount: number | string;
    tax_percent: number | string;
    due_date?: string | null;
    is_payable_on_apply: boolean;
    is_refundable?: boolean;
  }>;
  payments: Array<{
    id: string;
    receipt_no?: string | null;
    amount: number | string;
    currency: string;
    method: string | null;
    status: string;
    reference: string | null;
    payment_category?: string;
    cancelled_at?: string | null;
    paid_at: string | null;
    created_at: string;
    fee_component: string | null;
    installment_count?: number | string;
    refunded_amount?: number | string;
  }>;
  refunds?: Array<{
    id: string;
    amount: number | string;
    currency: string;
    reason: string;
    notes: string | null;
    mode: string;
    provider_refund_id: string | null;
    manual_reference: string | null;
    status: string;
    processed_at: string | null;
    created_at: string;
  }>;
  fee_summary?: {
    base_fee: number;
    discount_total: number;
    waiver_total: number;
    late_fee_total: number;
    net_payable: number;
    net_paid: number;
    balance_due: number;
    advance_credit: number;
    overdue_amount: number;
    cadence: string;
    installment_count: number;
    installments: Array<{
      id: string;
      installment_no: number;
      title: string;
      amount: number;
      paid_amount: number;
      due_date: string;
      status: string;
      paid_at: string | null;
    }>;
    adjustments: Array<{
      id: string;
      adjustment_type: string;
      title: string;
      amount: number;
      reason: string;
      status: string;
    }>;
  } | null;
  course_installment_config?: {
    allow_installments?: boolean;
    allowed_cadences?: string[];
    installment_counts_by_cadence?: Record<string, number[]>;
    custom_amounts_by_plan?: Record<string, number[]>;
    down_payment_amount?: number | null;
  } | null;
  payment_method_settings: {
    enabled_methods: string[];
    bank_name: string;
    account_name: string;
    account_number: string;
    ifsc_code: string;
    upi_id: string;
  };
  payment_gateway_available: boolean;
  declaration_accepted: boolean;
};

export type StudentPortalRazorpayOrder = {
  order_id: string;
  amount: number;
  currency: string;
  key_id: string;
  institute_name: string;
  description: string;
  prefill: { name: string; email: string; contact: string };
};

export type StudentPortalRazorpayResult = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};

export type StudentPortalRazorpayOptions = {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill: { name: string; email: string; contact: string };
  theme: { color: string };
  handler: (result: StudentPortalRazorpayResult) => void;
  modal: { ondismiss: () => void };
};

export type StudentPortalRazorpayCheckout = new (options: StudentPortalRazorpayOptions) => { open: () => void };
export type StudentPortalDocumentType = 'student_photo' | 'identity_proof' | 'academic_record' | 'other_document';
export type StudentPortalProfileFieldErrors = Partial<Record<keyof StudentPortalProfileForm | 'student_photo', string>>;
export type StudentPortalProfileTab = 'profile' | 'fees' | 'transactions';
export type StudentPortalProfileOverviewTab = 'personal' | 'course-batch' | 'academic' | 'guardian' | 'documents';
export type StudentPortalTransactionStatusFilter = 'all' | 'paid' | 'pending' | 'failed' | 'refunded';
export type StudentPortalMutationResponse = {
  message: string;
  data: StudentPortalProfileResponse;
};
