export interface Batch {
  id: string;
  course_id: string;
  course_name?: string;
  course_code?: string;
  branch_id?: string | null;
  branch_name?: string;
  code: string;
  name: string;
  start_date?: string | null;
  end_date?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  days_of_week: number[];
  capacity: number;
  filled_seats: number;
  available_seats: number;
  utilization_rate?: number;
  admission_open: boolean;
  classroom?: string;
  teacher_name?: string;
  teacher_id?: string | null;
  subject_ids?: string[];
  subjects?: Array<{
    id: string;
    code: string;
    name: string;
  }>;
  remarks?: string;
  status: 'Upcoming' | 'Ongoing' | 'Completed' | 'Cancelled' | 'Suspended' | string;
  created_at?: string;
  enrolled_students?: BatchStudent[];
}

export interface BatchStudent {
  id: string;
  profile_student_id?: string | null;
  student_name: string;
  roll_number?: string;
  student_email?: string | null;
  student_phone?: string;
  status: 'Active' | 'Transferred' | 'Completed' | 'Cancelled' | string;
  enrollment_date: string;
  transfer_reason?: string;
  application_id?: string | null;
  photo_url?: string;
  admission_no?: string;
  student_id?: string;
  fee_plan?: string;
  installment_count?: number | string;
  total_fee_amount?: number | string;
  paid_amount?: number | string;
  payment_status?: string;
}

export type BatchStudentDetailed = BatchStudent & {
  created_at?: string;
  application_id?: string | null;
  enquiry_id?: string | null;
  batch_id: string;
  batch_name?: string;
  batch_code?: string;
  course_id?: string;
  course_name?: string;
  course_code?: string;
  branch_id?: string;
  branch_name?: string;
  branch_city?: string;
  application_no?: string;
  guardian_name?: string;
  guardian_phone?: string;
  guardian_email?: string;
  inquiry_id?: string;
};

export interface EligibleCandidate {
  id: string;
  application_id?: string;
  enquiry_id?: string;
  application_no?: string;
  inquiry_id?: string;
  student_name: string;
  gender?: string;
  student_email?: string;
  student_phone?: string;
  guardian_name?: string;
  guardian_phone?: string;
  course_id?: string;
  course_name?: string;
  course_code?: string;
  batch_id?: string;
  batch_name?: string;
  branch_id?: string;
  branch_name?: string;
  status: string;
}

export interface EligibleEnrolleesResponse {
  applications: EligibleCandidate[];
  enquiries: EligibleCandidate[];
}

export interface BatchUtilizationReport {
  summary: {
    total_batches: number | string;
    total_capacity: number | string;
    total_enrolled: number | string;
    total_available: number | string;
    overall_utilization: number | string;
    ongoing_batches: number | string;
    upcoming_batches: number | string;
    completed_batches: number | string;
    inactive_batches: number | string;
  };
  course_breakdown: Array<{
    course_id: string;
    course_name: string;
    course_code: string;
    batch_count: number | string;
    total_capacity: number | string;
    total_enrolled: number | string;
    total_available: number | string;
    utilization_rate: number | string;
  }>;
}

export interface BatchState {
  batches: Batch[];
  loading: boolean;
  saving: boolean;
  error: string | null;
  fetchBatches: (filters?: {
    course_id?: string;
    branch_id?: string;
    status?: string;
    search?: string;
    for_admission?: boolean;
  }) => Promise<Batch[]>;
  fetchBatchById: (id: string) => Promise<Batch>;
  createBatch: (data: Partial<Batch>) => Promise<Batch>;
  updateBatch: (id: string, data: Partial<Batch>) => Promise<Batch>;
  updateBatchStatus: (id: string, status: string, admission_open?: boolean) => Promise<Batch>;
  deleteBatch: (id: string) => Promise<{ success: boolean; message: string }>;
  fetchBatchStudents: (batchId: string) => Promise<BatchStudent[]>;
  enrollStudentInBatch: (
    batchId: string,
    data: {
      student_name: string;
      roll_number?: string;
      student_email?: string;
      student_phone?: string;
      enquiry_id?: string;
      application_id?: string;
    },
  ) => Promise<BatchStudent>;
  transferStudentBetweenBatches: (
    sourceBatchId: string,
    data: {
      student_id: string;
      target_batch_id: string;
      transfer_reason?: string;
    },
  ) => Promise<BatchStudent>;
  fetchBatchUtilizationReport: () => Promise<BatchUtilizationReport>;
  fetchAllStudents: () => Promise<BatchStudentDetailed[]>;
  fetchEligibleStudentsForEnrollment: (courseId?: string, batchId?: string) => Promise<EligibleEnrolleesResponse>;
}
