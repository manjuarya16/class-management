export interface Course {
  id: string;
  branch_id?: string | null;
  branch_ids?: string[];
  branch_name?: string;
  branches?: Array<{
    id: string;
    name: string;
  }>;
  code: string;
  name: string;
  category?: string;
  category_id?: string | null;
  level: string;
  description?: string;
  syllabus?: string;
  duration_value: number;
  duration_unit: 'Days' | 'Weeks' | 'Months' | 'Years' | string;
  mode: 'Classroom' | 'Online' | 'Hybrid' | string;
  eligibility?: string;
  prerequisites?: string;
  brochure_url?: string | null;
  is_public: boolean;
  status: string;
  created_at: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  extra?: Record<string, any>;
  subject_count?: number | string;
  batch_count?: number | string;
  student_count?: number | string;
  total_fees?: number | string;
  payable_on_apply_fees?: number | string;
  subjects?: Array<{
    id: string;
    code: string;
    name: string;
    type: string;
    credits: number;
    status?: string;
    is_mandatory: boolean;
  }>;
  fee_components?: Array<{
    id?: string;
    branch_id?: string | null;
    branch_name?: string;
    name: string;
    component_type: string;
    amount: number | string;
    due_date?: string | null;
    is_payable_on_apply?: boolean;
    is_refundable?: boolean;
    tax_percent?: number | string;
  }>;
  batches?: Array<{
    id: string;
    code: string;
    name: string;
    capacity: number;
    filled_seats: number;
    status: string;
    classroom?: string;
    teacher_name?: string;
  }>;
}

export interface CourseCategory {
  id: string;
  code: string;
  name: string;
  description?: string;
  status: string;
  course_count?: number | string;
  courses?: Array<{
    id: string;
    code: string;
    name: string;
    category?: string;
    level?: string;
    status: string;
  }>;
}

export interface AcademicLevel {
  id: string;
  code: string;
  name: string;
  description?: string;
  status: string;
  sort_order?: number;
  course_count?: number | string;
  class_count?: number | string;
}

export interface FeeType {
  id: string;
  code: string;
  name: string;
  description?: string;
  status: string;
  sort_order?: number;
  component_count?: number | string;
}

export interface Subject {
  id: string;
  code: string;
  name: string;
  type: 'Core' | 'Elective' | 'Practical' | 'Theory';
  credits: number;
  description?: string;
  status: string;
  course_count?: number | string;
  courses?: Array<{
    id: string;
    code: string;
    name: string;
    category?: string;
    level?: string;
    status: string;
  }>;
}

export interface CourseStudentReport {
  summary: {
    total_courses: number;
    total_students_enrolled: number;
    total_capacity: number;
    total_batches: number;
    overall_occupancy_rate: number | string;
  };
  courses: Array<{
    course_id: string;
    course_code: string;
    course_name: string;
    category: string;
    level: string;
    duration_value: number;
    duration_unit: string;
    mode: string;
    status: string;
    batch_count: number;
    total_capacity: number;
    enrolled_students: number;
    available_seats: number;
    occupancy_rate: number | string;
    batches: Array<{
      id: string;
      code: string;
      name: string;
      capacity: number;
      filled_seats: number;
      status: string;
    }>;
  }>;
}

export interface CourseEnrolledStudent {
  id: string;
  student_name: string;
  roll_number?: string;
  student_email?: string;
  student_phone?: string;
  enrolled_at: string;
  status: string;
  batch_id?: string;
  batch_name?: string;
  batch_code?: string;
  course_id: string;
  course_name?: string;
  course_code?: string;
  photo_url?: string;
  admission_no?: string;
  application_id?: string;
  fee_plan?: string;
  installment_count?: number | string;
  total_fee_amount?: number | string;
  paid_amount?: number | string;
  payment_status?: string;
}

export interface CourseOption {
  id: string;
  code: string;
  name: string;
}

export interface BatchOption {
  id: string;
  code: string;
  name: string;
}

export interface BranchOption {
  id: string;
  name: string;
}

export interface CourseState {
  courses: Course[];
  categories: CourseCategory[];
  levels: AcademicLevel[];
  feeTypes: FeeType[];
  subjects: Subject[];
  loading: boolean;
  saving: boolean;
  error: string | null;
  fetchCourses: (params?: { for_admission?: boolean; active_only?: boolean }) => Promise<Course[]>;
  fetchCourseById: (id: string) => Promise<Course>;
  createCourse: (data: Partial<Course> & { subject_ids?: string[] }) => Promise<Course>;
  updateCourse: (id: string, data: Partial<Course> & { subject_ids?: string[] }) => Promise<Course>;
  updateCourseStatus: (id: string, status: string) => Promise<Course>;
  deleteCourse: (id: string) => Promise<{ success: boolean; message: string }>;
  uploadCourseBrochure: (file: File) => Promise<{ brochure_url: string; file_name: string }>;
  fetchCourseCategories: () => Promise<CourseCategory[]>;
  createCourseCategory: (data: Partial<CourseCategory>) => Promise<CourseCategory>;
  updateCourseCategory: (id: string, data: Partial<CourseCategory>) => Promise<CourseCategory>;
  deleteCourseCategory: (id: string) => Promise<{ success: boolean; message?: string }>;
  fetchAcademicLevels: () => Promise<AcademicLevel[]>;
  createAcademicLevel: (data: Partial<AcademicLevel>) => Promise<AcademicLevel>;
  updateAcademicLevel: (id: string, data: Partial<AcademicLevel>) => Promise<AcademicLevel>;
  deleteAcademicLevel: (id: string) => Promise<{ success: boolean; message?: string }>;
  fetchFeeTypes: () => Promise<FeeType[]>;
  createFeeType: (data: Partial<FeeType>) => Promise<FeeType>;
  updateFeeType: (id: string, data: Partial<FeeType>) => Promise<FeeType>;
  deleteFeeType: (id: string) => Promise<{ success: boolean; message?: string }>;
  fetchSubjects: (params?: { active_only?: boolean }) => Promise<Subject[]>;
  createSubject: (data: Partial<Subject>) => Promise<Subject>;
  updateSubject: (id: string, data: Partial<Subject>) => Promise<Subject>;
  deleteSubject: (id: string) => Promise<void>;
  assignSubjectsToCourse: (courseId: string, subjectIds: string[]) => Promise<void>;
  updateSubjectCourses: (subjectId: string, courseIds: string[]) => Promise<void>;
  fetchCourseStudentReport: () => Promise<CourseStudentReport>;
  fetchCourseStudents: (courseId: string) => Promise<CourseEnrolledStudent[]>;
  fetchBranches: () => Promise<BranchOption[]>;
  fetchCourseOptions: () => Promise<CourseOption[]>;
  fetchCourseBatches: (courseId: string, branchId?: string) => Promise<BatchOption[]>;
}
