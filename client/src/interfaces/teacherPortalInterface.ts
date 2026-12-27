import type { TimetableSlotItem } from '@/interfaces/staffInterface';

export type TeacherDashboardData = {
  profile: {
    user_id: string;
    staff_id: string | null;
    employee_id: string | null;
    full_name: string;
    designation: string;
    department: string | null;
    photo_url: string | null;
    max_weekly_hours: number;
  };
  stats: {
    assigned_courses: number;
    assigned_batches: number;
    total_students: number;
    today_classes: number;
    weekly_hours: number;
    max_weekly_hours: number;
    pending_evaluations: number;
    study_materials_count: number;
  };
  today_weekday: number;
  today_weekday_name: string;
  today_schedule: TimetableSlotItem[];
  batches: Array<{
    id: string;
    name: string;
    code?: string | null;
    course_id?: string | null;
    course_name?: string | null;
    branch_name?: string | null;
    start_time?: string | null;
    end_time?: string | null;
    days_of_week?: string[];
    classroom?: string | null;
    status?: string;
    student_count?: number;
  }>;
  courses: Array<{
    id: string;
    name: string;
    code?: string | null;
    level?: string | null;
    mode?: string | null;
    status?: string;
  }>;
  recent_announcements: Array<{
    id: string;
    title: string;
    content: string;
    audience_type?: string;
    priority?: string;
    published_at?: string | null;
    created_at: string;
  }>;
};

export type TeacherCoursesBatchesData = {
  courses: Array<{
    id: string;
    name: string;
    code?: string | null;
    category_name?: string | null;
    level_name?: string | null;
    mode?: string | null;
    syllabus?: string | null;
    extra?: {
      materials_resources?: string | null;
    };
    brochure_url?: string | null;
    status?: string;
  }>;
  batches: Array<{
    id: string;
    name: string;
    code?: string | null;
    course_id?: string | null;
    subject_ids?: string[];
    branch_id?: string | null;
    course_name?: string | null;
    course_code?: string | null;
    branch_name?: string | null;
    start_date?: string | null;
    end_date?: string | null;
    start_time?: string | null;
    end_time?: string | null;
    days_of_week?: string[];
    classroom?: string | null;
    capacity?: number;
    enrolled_students?: number;
    status?: string;
  }>;
  subjects: Array<{
    id: string;
    name: string;
    code?: string | null;
    type?: string | null;
    credits?: number;
  }>;
};

export type TeacherStudentRow = {
  id: string;
  profile_student_id?: string | null;
  student_code: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  roll_number?: string | null;
  status: string;
  batch_id?: string | null;
  batch_name?: string | null;
  course_id?: string | null;
  course_name?: string | null;
  attendance_total: number;
  attendance_present: number;
  attendance_pct: number;
  avg_exam_pct: number;
};

export type TeacherPerformanceRow = {
  id: string;
  student_code: string;
  name: string;
  roll_number?: string | null;
  batch_name?: string | null;
  course_name?: string | null;
  attendance_total: number;
  attendance_present: number;
  attendance_pct: number;
  exams_attempted: number;
  exams_passed: number;
  avg_exam_pct: number;
  assignments_submitted: number;
  avg_assignment_pct: number;
  composite_score: number;
  performance_band: 'Excellent' | 'On Track' | 'Needs Attention' | 'No Data';
};

export type StudyMaterialItem = {
  id: string;
  course_id: string;
  course_name?: string | null;
  course_code?: string | null;
  batch_id?: string | null;
  batch_name?: string | null;
  subject_id?: string | null;
  subject_name?: string | null;
  title: string;
  description?: string | null;
  material_type: string;
  file_url?: string | null;
  file_name?: string | null;
  external_url?: string | null;
  mime_type?: string | null;
  file_size?: number | null;
  uploaded_by_name?: string | null;
  created_at: string;
};

export type TeacherSubstitutionRequest = {
  id: string;
  reason: string;
  status: 'requested' | 'accepted';
  requested_at: string;
  date: string;
  start_time: string;
  end_time: string;
  room: string | null;
  batch_name: string;
  subject_name: string | null;
  original_teacher_name: string | null;
};

export interface TeacherPortalStoreState {
  dashboard: TeacherDashboardData | null;
  loading: boolean;
  saving: boolean;
  error: string | null;
}
