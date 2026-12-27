export type StudentAttendanceCardQrClaims = {
  instituteId: string;
  studentId: string;
};

export type StudentLoginRow = {
  applicant_id: string;
  application_id: string;
  institute_id: string;
  institute_slug: string;
  institute_name: string;
  institute_logo_url: string | null;
  branding_name: string | null;
  favicon_url: string | null;
  email: string;
  phone: string | null;
  student_name: string;
  password_hash: string | null;
  application_no: string;
  application_status: string;
  course_name: string | null;
  branch_name: string | null;
  batch_name: string | null;
};

export type ExamResultReviewSubject = {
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
};

export type ExamSubjectMark = {
  exam_id: string;
  subject_name: string;
  obtained_marks: number | null;
  max_marks: number;
  grade: string | null;
  result_status: 'pass' | 'fail' | 'absent' | null;
};

export type StudentIdentityContext = {
  applicantId: string;
  applicationId: string | null;
  instituteId: string;
};

export type ResolvedStudentRecord = {
  id: string;
  student_id: string;
  application_id: string | null;
  applicant_id: string | null;
  name: string;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  phone: string | null;
  gender: string | null;
  date_of_birth: string | null;
  admission_date: string | null;
  status: string;
  fee_status: string | null;
  academic_year: string | null;
  admission_no: string | null;
  roll_number: string | null;
  photo_url: string | null;
  blood_group: string | null;
  religion: string | null;
  category: string | null;
  caste: string | null;
  mother_tongue: string | null;
  languages_known: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  guardian_name: string | null;
  guardian_phone: string | null;
  guardian_email: string | null;
  course_id: string | null;
  branch_id: string | null;
  batch_id: string | null;
};

export type ExamResultReviewSummary = {
  exam: {
    id: string;
    title: string;
    course_id: string | null;
    branch_id: string | null;
    branch_ids: string[];
    batch_id: string | null;
    exam_type_id: string | null;
    exam_status: 'active' | 'inactive';
    course_name: string | null;
    batch_name: string | null;
    exam_category_name: string | null;
    academic_year: string | null;
    calculate_percentage: boolean;
    enable_student_ranking: boolean;
    result_publishing: boolean;
  };
  exam_ids: string[];
  anchor_exam_id: string | null;
  student_ids: string[];
  subjects: ExamResultReviewSubject[];
};

export type ScopeJsonPayload = {
  isBranchRestricted: boolean;
  branchIds: string[];
  isCourseRestricted: boolean;
  courseIds: string[];
  isBatchRestricted: boolean;
  batchIds: string[];
  includeMainBranch?: boolean;
};

export type ExamScopeAccessResult = {
  ok: boolean;
  status?: 403;
  message?: string;
};

export type TeacherExamRestriction = {
  isTeacher: boolean;
  batchIds: string[];
  courseIds: string[];
  subjectIds: string[];
};
