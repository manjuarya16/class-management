export type AllocationEmailApplicationRow = {
  application_id: string;
  application_no: string;
  student_name: string;
  applicant_id: string | null;
  has_active_student: boolean;
  credentials_email_pending: boolean;
  course_id: string | null;
  branch_id: string | null;
  batch_id: string | null;
  course_name: string | null;
  branch_name: string | null;
  batch_name: string | null;
  batch_start_time: string | null;
  batch_end_time: string | null;
  study_mode: string | null;
  institute_name: string;
  institute_slug: string;
  email: string | null;
};

export type ApplicationFinancialsSummary = {
  totalFees: number;
  totalPaid: number;
  totalRefunded: number;
  netPaid: number;
};

export type AdmissionManualTransitionValidationResult =
  | { ok: true }
  | { ok: false; message: string };
