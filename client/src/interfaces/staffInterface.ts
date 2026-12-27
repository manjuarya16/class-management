export type StaffQualificationRow = {
  degree: string;
  specialization?: string;
  institution?: string;
  passing_year?: string;
  grade?: string;
};

export type StaffExperienceRow = {
  organization: string;
  role_title?: string;
  from_date?: string;
  to_date?: string;
  years?: number;
  remarks?: string;
};

export type StaffWorkloadSummary = {
  weekly_hours: number;
  max_weekly_hours: number;
  utilization_pct: number;
  weekly_slots: number;
  assigned_batches_count: number;
  assigned_courses_count: number;
  assigned_subjects_count: number;
};

export type StaffDocumentItem = {
  id: string;
  document_type: string;
  title: string;
  file_name: string;
  file_url: string;
  mime_type?: string | null;
  file_size?: number | null;
  created_at: string;
};

export type StaffHistoryItem = {
  id: string;
  event_type: string;
  title: string;
  details?: Record<string, unknown>;
  performed_by_name?: string | null;
  created_at: string;
};

export type TimetableSlotItem = {
  id: string;
  rule_id?: string;
  branch_id?: string | null;
  course_id?: string | null;
  course_name?: string | null;
  batch_id: string;
  batch_name?: string | null;
  batch_code?: string | null;
  subject_id?: string | null;
  subject_name?: string | null;
  subject_code?: string | null;
  staff_id?: string | null;
  teacher_user_id?: string | null;
  teacher_name?: string | null;
  teacher_employee_id?: string | null;
  class_date?: string | null;
  effective_from?: string | null;
  effective_to?: string | null;
  day_of_week: number;
  start_time: string;
  end_time: string;
  room_no?: string | null;
  slot_type: 'lecture' | 'lab' | 'tutorial' | 'doubt_session' | 'exam' | string;
  notes?: string | null;
  is_batch_fallback?: boolean;
  is_substitution_assignment?: boolean;
  substitution_for_teacher_name?: string | null;
};

export type TimetableOccurrenceItem = {
  id: string;
  rule_id: string;
  date: string;
  start_time: string;
  end_time: string;
  starts_at: string;
  ends_at: string;
  batch_id: string;
  batch_name: string;
  course_id: string | null;
  course_name: string | null;
  subject_id: string | null;
  subject_name: string | null;
  room: string | null;
  original_teacher_id: string | null;
  original_teacher_name: string | null;
  actual_teacher_id: string | null;
  actual_teacher_name: string | null;
  status:
    | 'scheduled'
    | 'substitution_pending'
    | 'substituted'
    | 'needs_action'
    | 'held'
    | 'cancelled'
    | 'rescheduled'
    | 'extra'
    | 'approved';
  cancel_reason: string | null;
  makeup_for_id: string | null;
  original_teacher_leave_status: 'approved' | 'pending' | null;
  actual_teacher_leave_status: 'approved' | 'pending' | null;
  substitute_teacher_id: string | null;
  substitute_teacher_name: string | null;
  substitution_request_status: 'requested' | 'accepted' | null;
};

export type AvailableSubstituteTeacher = {
  staff_id: string;
  teacher_id: string;
  full_name: string;
  employee_id: string;
  recommended: boolean;
  available: boolean;
  conflict_reasons: string[];
  warning_reasons: string[];
};

export type StaffProfileItem = {
  id: string;
  institute_id: string;
  user_id?: string | null;
  attendance_qr_token?: string | null;
  employee_id: string;
  staff_type: 'teaching' | 'non_teaching';
  has_staff_profile?: boolean;
  full_name: string;
  email?: string | null;
  phone?: string | null;
  alternate_phone?: string | null;
  gender?: string | null;
  date_of_birth?: string | null;
  blood_group?: string | null;
  photo_url?: string | null;
  current_address?: string | null;
  permanent_address?: string | null;
  emergency_contact_name?: string | null;
  emergency_contact_phone?: string | null;
  department?: string | null;
  designation?: string | null;
  employment_type: 'full_time' | 'part_time' | 'visiting' | 'contract';
  employment_status: 'active' | 'probation' | 'on_leave' | 'resigned' | 'terminated' | 'inactive';
  joining_date?: string | null;
  leaving_date?: string | null;
  total_experience_years: number;
  qualifications: StaffQualificationRow[];
  experiences: StaffExperienceRow[];
  course_ids: string[];
  subject_ids: string[];
  batch_ids: string[];
  branch_ids: string[];
  max_weekly_hours: number;
  salary_type: 'monthly' | 'hourly' | 'per_lecture' | 'per_day' | 'contract';
  basic_salary: number;
  allowances: number;
  deductions: number;
  net_salary: number;
  bank_name?: string | null;
  account_number?: string | null;
  ifsc_code?: string | null;
  upi_id?: string | null;
  pan_number?: string | null;
  notes?: string | null;
  user_role_name?: string | null;
  user_assigned_role_id?: string | null;
  user_account_status?: string | null;
  branch_access_scope?: string | null;
  batch_access_scope?: string | null;
  last_login_at?: string | null;
  workload?: StaffWorkloadSummary;
  assigned_courses?: Array<{ id: string; name: string; code?: string }>;
  assigned_subjects?: Array<{ id: string; name: string; code?: string; type?: string }>;
  assigned_batches?: Array<{ id: string; name: string; code?: string; start_time?: string; end_time?: string; days_of_week?: string[]; course_name?: string }>;
  assigned_branches?: Array<{ id: string; name: string; code?: string }>;
  documents?: StaffDocumentItem[];
  history?: StaffHistoryItem[];
  timetable_slots?: TimetableSlotItem[];
  created_at: string;
  updated_at?: string;
};

export type StaffInputPayload = Omit<
  Partial<StaffProfileItem>,
  'id' | 'institute_id' | 'created_at' | 'updated_at'
> & {
  create_login_account?: boolean;
  role_name?: string;
  role_id?: string | null;
  password?: string;
  existing_user_id?: string | null;
};

export type StaffDepartmentItem = {
  id: string;
  institute_id: string;
  name: string;
  department_type: 'teaching' | 'non_teaching' | 'all';
  description?: string | null;
  is_active: boolean;
  staff_count?: number;
  created_at: string;
  updated_at?: string;
};

export type StaffAssignmentRecord = {
  id: string;
  institute_id: string;
  staff_id: string;
  staff_name?: string;
  staff_employee_id?: string;
  staff_designation?: string | null;
  staff_department?: string | null;
  staff_joining_date?: string | null;
  staff_employment_status?: string | null;
  academic_year: string;
  branch_id?: string | null;
  branch_name?: string | null;
  section_label?: string | null;
  course_id?: string | null;
  course_name?: string | null;
  batch_id?: string | null;
  batch_name?: string | null;
  batch_code?: string | null;
  subject_id?: string | null;
  subject_name?: string | null;
  subject_code?: string | null;
  role_type: 'class_teacher' | 'subject_teacher' | 'co_teacher' | 'lab_instructor' | 'mentor';
  periods_per_week: number;
  start_date: string;
  end_date?: string | null;
  status: 'active' | 'transferred' | 'reassigned' | 'completed' | 'cancelled';
  transfer_reason?: string | null;
  reassigned_to_staff_id?: string | null;
  reassigned_to_staff_name?: string | null;
  reassigned_to_employee_id?: string | null;
  previous_assignment_id?: string | null;
  notes?: string | null;
  created_at: string;
};

export type StaffHistoryAuditItem = StaffHistoryItem & {
  staff_id: string;
  staff_name?: string;
  staff_employee_id?: string;
  staff_designation?: string | null;
  staff_department?: string | null;
  joining_date?: string | null;
  employment_status?: string | null;
};

export type TeacherWorkloadOverviewItem = {
  staff_id: string;
  user_id?: string | null;
  employee_id: string;
  full_name: string;
  department?: string | null;
  designation?: string | null;
  employment_status: string;
  total_periods: number;
  min_weekly_periods: number;
  allocated_periods: number;
  slot_periods: number;
  assignment_periods: number;
  remaining_periods: number;
  overload_periods: number;
  weekly_hours: number;
  max_weekly_hours: number;
  weekly_slots: number;
  utilization_pct: number;
  workload_status: 'overloaded' | 'underloaded' | 'optimal';
  subjects_count: number;
  batches_count: number;
  courses_count: number;
};

export type WorkloadOverviewPayload = {
  summary: {
    total_teachers: number;
    overloaded_count: number;
    underloaded_count: number;
    optimal_count: number;
    total_allocated_periods: number;
    total_capacity_periods: number;
    avg_utilization_pct: number;
  };
  teachers: TeacherWorkloadOverviewItem[];
};

export type TeacherSubstitutionItem = {
  id: string;
  timetable_slot_id?: string | null;
  original_staff_id: string;
  original_teacher_name?: string;
  original_employee_id?: string;
  substitute_staff_id: string;
  substitute_teacher_name?: string;
  substitute_employee_id?: string;
  substitution_date: string;
  start_time?: string | null;
  end_time?: string | null;
  period_number?: number | null;
  batch_id?: string | null;
  batch_name?: string | null;
  batch_code?: string | null;
  course_name?: string | null;
  subject_id?: string | null;
  subject_name?: string | null;
  subject_code?: string | null;
  room_no?: string | null;
  reason?: string | null;
  status: 'assigned' | 'completed' | 'cancelled';
  assigned_by_name?: string | null;
  created_at: string;
};

export type WorkloadReportsPayload = {
  teacher_wise: Array<{
    staff_id: string;
    employee_id: string;
    full_name: string;
    department: string;
    designation: string;
    total_periods: number;
    min_weekly_periods: number;
    allocated_periods: number;
    remaining_periods: number;
    weekly_hours: number;
    utilization_pct: number;
    workload_status: 'overloaded' | 'underloaded' | 'optimal';
    subjects_count: number;
    batches_count: number;
    substitutions_taken: number;
    substitutions_given: number;
  }>;
  subject_wise: Array<{
    subject_id: string;
    subject_name: string;
    subject_code: string;
    course_name: string;
    teachers_count: number;
    teacher_names: string[];
    batches_count: number;
    total_slots: number;
    total_periods: number;
    total_weekly_hours: number;
  }>;
};

export interface StaffStoreState {
  staffList: StaffProfileItem[];
  departments: StaffDepartmentItem[];
  loading: boolean;
  saving: boolean;
  error: string | null;
}
