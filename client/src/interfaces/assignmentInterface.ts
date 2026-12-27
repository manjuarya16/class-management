export interface AssignmentFile {
  id: string;
  file_name: string;
  mime_type: string;
  size_bytes?: number;
}

export interface AssignmentOption {
  id: string;
  name: string;
  code?: string;
}

export interface AssignmentSubjectOption extends AssignmentOption {
  course_id: string;
}

export interface AssignmentBatchOption extends AssignmentOption {
  course_id: string;
  branch_id: string | null;
}

export interface AssignmentOptions {
  courses: AssignmentOption[];
  subjects: AssignmentSubjectOption[];
  branches: AssignmentOption[];
  batches: AssignmentBatchOption[];
}

export interface Assignment {
  id: string;
  title: string;
  description: string;
  question: string;
  course_id: string;
  subject_id: string | null;
  subject_name: string | null;
  course_name: string;
  branch_id: string | null;
  branch_name: string | null;
  batch_id: string | null;
  batch_name: string | null;
  due_at: string;
  max_score: number | string;
  status: 'active' | 'inactive';
  attachments: AssignmentFile[];
  submission_count: number;
}

export interface AssignmentSubmission {
  id: string;
  submission_id: string | null;
  applicant_id: string;
  application_id: string;
  application_no: string;
  applicant_name: string | null;
  student_name: string;
  student_email: string | null;
  student_phone: string | null;
  answer: string;
  submitted_at: string;
  score: number | string | null;
  feedback: string;
  graded_at: string | null;
  max_score: number | string;
  is_late: boolean;
  submission_status: 'draft' | 'submitted' | null;
  tracking_status: 'not_submitted' | 'draft' | 'awaiting_evaluation' | 'evaluated';
  attachments: AssignmentFile[];
}

export interface AssignmentInput {
  title: string;
  description: string;
  question: string;
  course_id: string;
  subject_id: string;
  branch_id: string | null;
  batch_id: string | null;
  due_at: string;
  max_score: number;
  status: 'active' | 'inactive';
  attachments: Array<{ file_name: string; mime_type: string; content_base64: string }>;
}

export type StudentAssignment = Omit<Assignment, 'submission_count'> & {
  application_id: string;
  application_no: string;
  submission_id: string | null;
  submission_status: 'draft' | 'submitted' | null;
  answer: string | null;
  submitted_at: string | null;
  score: number | string | null;
  feedback: string | null;
  graded_at: string | null;
  is_late: boolean | null;
  submission_attachments: AssignmentFile[];
};

export interface AssignmentState {
  assignments: Assignment[];
  studentAssignments: StudentAssignment[];
  options: AssignmentOptions | null;
  loading: boolean;
  saving: boolean;
  error: string | null;
  fetchAssignmentOptions: () => Promise<AssignmentOptions>;
  fetchAssignments: () => Promise<Assignment[]>;
  createAssignment: (input: AssignmentInput) => Promise<{ id: string }>;
  updateAssignment: (id: string, input: AssignmentInput) => Promise<null>;
  publishAssignment: (id: string) => Promise<null>;
  updateAssignmentStatus: (id: string, status: Assignment['status']) => Promise<null>;
  deleteAssignment: (id: string) => Promise<null>;
  fetchAssignmentSubmissions: (id: string) => Promise<AssignmentSubmission[]>;
  gradeAssignmentSubmission: (
    assignmentId: string,
    submissionId: string,
    input: { score: number; feedback: string },
  ) => Promise<null>;
  downloadAssignmentFile: (assignmentId: string, file: AssignmentFile) => Promise<void>;
  fetchStudentAssignments: () => Promise<StudentAssignment[]>;
  submitStudentAssignment: (
    assignmentId: string,
    input: Pick<AssignmentInput, 'attachments'> & { answer: string },
  ) => Promise<null>;
  saveStudentAssignmentDraft: (
    assignmentId: string,
    input: Pick<AssignmentInput, 'attachments'> & { answer: string },
  ) => Promise<null>;
  downloadStudentAssignmentFile: (assignmentId: string, file: AssignmentFile) => Promise<void>;
}
