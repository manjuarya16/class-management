export type MonthlyPayrollEmployee = {
  staff_id: string;
  employee_id: string;
  full_name: string;
  designation: string | null;
  staff_type: 'teaching' | 'non_teaching';
  salary_type: 'monthly' | 'hourly' | 'per_lecture' | 'per_day' | 'contract' | string;
  rate: number;
  units: number;
  unit_label: string;
  full_days: number;
  half_days: number;
  paid_leave_days: number;
  eligible_days: number;
  approved_lectures: number;
  approved_hours: number;
  pending_sessions: number;
  base_pay: number;
  allowances: number;
  deductions: number;
  gross_pay: number;
  net_pay: number;
};

export type PayrollTeachingSession = {
  id: string;
  staff_id: string;
  employee_id: string;
  full_name: string;
  session_date: string;
  branch_id: string | null;
  course_name: string | null;
  batch_name: string | null;
  subject_name: string | null;
  slot_type: string;
  start_time: string;
  end_time: string;
  duration_minutes: number;
  status: 'pending' | 'approved' | 'rejected';
  notes: string | null;
  review_remarks?: string | null;
  reviewed_at: string | null;
  reviewed_by_name: string | null;
};

export type TeacherTeachingSession = {
  id: string;
  timetable_slot_id: string;
  session_date: string;
  course_name: string | null;
  batch_name: string | null;
  subject_name: string | null;
  slot_type: string;
  start_time: string;
  end_time: string;
  duration_minutes: number;
  status: 'pending' | 'approved' | 'rejected';
  notes: string | null;
  reviewed_at: string | null;
};

export interface PayrollStoreState {
  employees: MonthlyPayrollEmployee[];
  sessions: PayrollTeachingSession[];
  mySessions: TeacherTeachingSession[];
  loading: boolean;
  saving: boolean;
  error: string | null;
}
