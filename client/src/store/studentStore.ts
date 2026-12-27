import { create } from 'zustand';
import axios from 'axios';
import { API } from '@/config';
import type {
  AttendanceRosterRow,
  BulkImportStudentRow,
  ExamResultVerificationData,
  GeneratedStudentRanking,
  PublicStudentExamAdmitCard,
  StudentAdmitCard,
  StudentApiResponse,
  StudentExamAdmitCardQr,
  StudentExamAttendanceCheckIn,
  StudentExamAttendanceRecord,
  StudentExamDraft,
  StudentExamDraftInput,
  StudentExamEnrollmentData,
  StudentExamInput,
  StudentExamSchedule,
  StudentExamScheduleBatchInput,
  StudentFeeRecord,
  StudentInstitutionBranding,
  StudentListResponse,
  StudentListStats,
  StudentLoginApiResponse,
  StudentPortalEnrolledCourse,
  StudentPortalExamSchedule,
  StudentPortalMutationResponse,
  StudentPortalProfileResponse,
  StudentPortalRazorpayOrder,
  StudentPortalRazorpayResult,
  StudentProfilePayload,
  StudentPublishedExamResult,
  StudentSiteConfig,
  StudentSiteConfigResponse,
  StudentStoreState,
  StudentStudyMaterialCourse,
} from '@/interfaces/studentInterface';

const extractApiError = (error: unknown, fallback: string): Error => {
  if (axios.isAxiosError<{ message?: string }>(error)) {
    return new Error(error.response?.data?.message || error.message || fallback);
  }
  return error instanceof Error ? error : new Error(fallback);
};

export const useStudentStore = create<StudentStoreState>(() => ({
  students: [],
  stats: null,
  loading: false,
  saving: false,
  error: null,
}));

export const getFeePaidStudents = async (
  status: 'active' | 'inactive' | 'completed' | 'discontinued' | 'all' = 'active',
): Promise<{
  students: StudentFeeRecord[];
  stats: StudentListStats;
}> => {
  useStudentStore.setState({ loading: true, error: null });
  try {
    const response = await API.get<StudentListResponse>('/students', { params: { status } });
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to retrieve students');
    }
    useStudentStore.setState({ students: response.data.data || [], stats: response.data.stats || null });
    return {
      students: response.data.data,
      stats: response.data.stats,
    };
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to retrieve students');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ loading: false });
  }
};

export const getStudentProfile = async (id: string): Promise<StudentProfilePayload> => {
  useStudentStore.setState({ loading: true, error: null });
  try {
    const response = await API.get<{
      success: boolean;
      data: StudentProfilePayload;
      message?: string;
    }>(`/students/${encodeURIComponent(id)}`);
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to retrieve student profile');
    }
    return response.data.data;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to retrieve student profile');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ loading: false });
  }
};

export const updateStudentProfile = async (
  id: string,
  payload: Partial<Record<string, string | null>>,
): Promise<void> => {
  useStudentStore.setState({ saving: true, error: null });
  try {
    const response = await API.patch<{ success: boolean; message?: string }>(
      `/students/${encodeURIComponent(id)}`,
      payload,
    );
    if (!response.data.success) throw new Error(response.data.message || 'Unable to update student');
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to update student');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ saving: false });
  }
};

export const updateStudentStatus = async (
  id: string,
  status: 'active' | 'inactive' | 'completed' | 'discontinued',
  reason = '',
): Promise<void> => {
  useStudentStore.setState({ saving: true, error: null });
  try {
    const response = await API.patch<{ success: boolean; message?: string }>(
      `/students/${encodeURIComponent(id)}/status`,
      { status, reason },
    );
    if (!response.data.success) throw new Error(response.data.message || 'Unable to update status');
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to update status');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ saving: false });
  }
};

export const addStudentEnrollment = async (
  id: string,
  payload: {
    course_id: string;
    branch_id?: string | null;
    batch_id?: string | null;
    roll_number?: string | null;
    subject_ids?: string[];
    notes?: string;
  },
): Promise<void> => {
  useStudentStore.setState({ saving: true, error: null });
  try {
    const response = await API.post<{ success: boolean; message?: string }>(
      `/students/${encodeURIComponent(id)}/enrollments`,
      payload,
    );
    if (!response.data.success) throw new Error(response.data.message || 'Unable to add enrollment');
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to add enrollment');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ saving: false });
  }
};

export const updateStudentEnrollment = async (
  studentId: string,
  enrollmentId: string,
  payload: { subject_ids?: string[]; status?: string; notes?: string },
): Promise<void> => {
  useStudentStore.setState({ saving: true, error: null });
  try {
    const response = await API.patch<{ success: boolean; message?: string }>(
      `/students/${encodeURIComponent(studentId)}/enrollments/${encodeURIComponent(enrollmentId)}`,
      payload,
    );
    if (!response.data.success) throw new Error(response.data.message || 'Unable to update enrollment');
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to update enrollment');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ saving: false });
  }
};

export const transferStudentBatch = async (
  studentId: string,
  payload: { target_batch_id: string; enrollment_id?: string | null; transfer_reason: string },
): Promise<string> => {
  useStudentStore.setState({ saving: true, error: null });
  try {
    const response = await API.post<{ success: boolean; message?: string }>(
      `/students/${encodeURIComponent(studentId)}/transfer-batch`,
      payload,
    );
    if (!response.data.success) throw new Error(response.data.message || 'Unable to transfer batch');
    return response.data.message || 'Student transferred successfully.';
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to transfer batch');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ saving: false });
  }
};

export const recordStudentAttendance = async (
  studentId: string,
  payload: {
    attendance_date: string;
    status: 'present' | 'absent' | 'late' | 'excused';
    course_id?: string | null;
    batch_id?: string | null;
    remarks?: string;
  },
): Promise<void> => {
  useStudentStore.setState({ saving: true, error: null });
  try {
    const response = await API.post<{ success: boolean; message?: string }>(
      `/students/${encodeURIComponent(studentId)}/attendance`,
      payload,
    );
    if (!response.data.success) throw new Error(response.data.message || 'Unable to record attendance');
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to record attendance');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ saving: false });
  }
};

export const recordStudentExamResult = async (
  studentId: string,
  payload: {
    exam_name: string;
    subject_name?: string;
    exam_date: string;
    max_marks: number;
    obtained_marks?: number | null;
    result_status?: 'pass' | 'fail' | 'absent';
    remarks?: string;
  },
): Promise<void> => {
  useStudentStore.setState({ saving: true, error: null });
  try {
    const response = await API.post<{ success: boolean; message?: string }>(
      `/students/${encodeURIComponent(studentId)}/exam-results`,
      payload,
    );
    if (!response.data.success) throw new Error(response.data.message || 'Unable to record exam result');
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to record exam result');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ saving: false });
  }
};

export const bulkImportStudents = async (
  rows: BulkImportStudentRow[],
): Promise<{
  imported_count: number;
  skipped_count: number;
  skipped: Array<{ row: number; student_name: string; reason: string }>;
}> => {
  useStudentStore.setState({ saving: true, error: null });
  try {
    const response = await API.post<{
      success: boolean;
      data: {
        imported_count: number;
        skipped_count: number;
        skipped: Array<{ row: number; student_name: string; reason: string }>;
      };
      message?: string;
    }>('/students/bulk-import', { rows });
    if (!response.data.success) throw new Error(response.data.message || 'Bulk import failed');
    return response.data.data;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Bulk import failed');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ saving: false });
  }
};

export const getAttendanceRoster = async (params: {
  date: string;
  branch_id?: string;
  batch_id?: string;
  course_id?: string;
}): Promise<{
  date: string;
  roster: AttendanceRosterRow[];
  recent_history: Array<{
    id: string;
    attendance_date: string;
    status: string;
    remarks?: string | null;
    student_uuid: string;
    student_code: string;
    student_name: string;
    roll_number?: string | null;
    branch_name?: string | null;
    course_name?: string | null;
    batch_name?: string | null;
  }>;
  by_branch?: Array<{
    branch_id: string | null;
    branch_name: string;
    total_marked: number;
    present_count: number;
    late_count: number;
    absent_count: number;
    attendance_rate: number;
  }>;
}> => {
  useStudentStore.setState({ loading: true, error: null });
  try {
    const response = await API.get<{
      success: boolean;
      data: {
        date: string;
        roster: AttendanceRosterRow[];
        recent_history: Array<{
          id: string;
          attendance_date: string;
          status: string;
          remarks?: string | null;
          student_uuid: string;
          student_code: string;
          student_name: string;
          roll_number?: string | null;
          branch_name?: string | null;
          course_name?: string | null;
          batch_name?: string | null;
        }>;
        by_branch?: Array<{
          branch_id: string | null;
          branch_name: string;
          total_marked: number;
          present_count: number;
          late_count: number;
          absent_count: number;
          attendance_rate: number;
        }>;
      };
      message?: string;
    }>('/students/attendance', { params });
    if (!response.data.success) throw new Error(response.data.message || 'Unable to load attendance');
    return response.data.data;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to load attendance');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ loading: false });
  }
};

export const saveBulkAttendance = async (payload: {
  attendance_date: string;
  batch_id?: string | null;
  course_id?: string | null;
  entries: Array<{
    student_id: string;
    status: 'present' | 'absent' | 'late' | 'excused';
    remarks?: string;
  }>;
}): Promise<string> => {
  useStudentStore.setState({ saving: true, error: null });
  try {
    const response = await API.post<{ success: boolean; message?: string }>(
      '/students/attendance/bulk',
      payload,
    );
    if (!response.data.success) throw new Error(response.data.message || 'Unable to save attendance');
    return response.data.message || 'Attendance saved';
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to save attendance');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ saving: false });
  }
};

export const getStudentExams = async (params?: { branch_id?: string }): Promise<StudentExamSchedule[]> => {
  useStudentStore.setState({ loading: true, error: null });
  try {
    const response = await API.get<{ success: boolean; data: StudentExamSchedule[]; message?: string }>('/students/exams', { params });
    if (!response.data.success) throw new Error(response.data.message || 'Unable to retrieve exams');
    return response.data.data;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to retrieve exams');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ loading: false });
  }
};

export const createStudentExamDraft = async (
  payload: StudentExamDraftInput,
): Promise<StudentExamDraft> => {
  useStudentStore.setState({ saving: true, error: null });
  try {
    const response = await API.post<{
      success: boolean;
      data: StudentExamDraft;
      message?: string;
    }>('/students/exams/drafts', payload);
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to create exam');
    }
    return response.data.data;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to create exam');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ saving: false });
  }
};

export const getStudentExamDraft = async (draftId: string): Promise<StudentExamDraft> => {
  useStudentStore.setState({ loading: true, error: null });
  try {
    const response = await API.get<{
      success: boolean;
      data: StudentExamDraft;
      message?: string;
    }>(`/students/exams/drafts/${encodeURIComponent(draftId)}`);
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to load exam');
    }
    return response.data.data;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to load exam');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ loading: false });
  }
};

export const updateStudentExamDraft = async (
  draftId: string,
  payload: StudentExamDraftInput,
): Promise<StudentExamDraft> => {
  useStudentStore.setState({ saving: true, error: null });
  try {
    const response = await API.put<{
      success: boolean;
      data: StudentExamDraft;
      message?: string;
    }>(`/students/exams/drafts/${encodeURIComponent(draftId)}`, payload);
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to update exam');
    }
    return response.data.data;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to update exam');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ saving: false });
  }
};

export const updateStudentExamDetails = async (
  examId: string,
  payload: StudentExamDraftInput,
): Promise<void> => {
  useStudentStore.setState({ saving: true, error: null });
  try {
    const response = await API.put<{
      success: boolean;
      message?: string;
    }>(`/students/exams/${encodeURIComponent(examId)}/details`, payload);
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to update exam');
    }
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to update exam');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ saving: false });
  }
};

export const deleteStudentExamDraft = async (draftId: string): Promise<{ id: string }> => {
  useStudentStore.setState({ saving: true, error: null });
  try {
    const response = await API.delete<{
      success: boolean;
      data: { id: string };
      message?: string;
    }>(`/students/exams/drafts/${encodeURIComponent(draftId)}`);
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to delete exam');
    }
    return response.data.data;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to delete exam');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ saving: false });
  }
};

export const createStudentExam = async (
  payload: StudentExamInput,
): Promise<StudentExamSchedule> => {
  useStudentStore.setState({ saving: true, error: null });
  try {
    const response = await API.post<{
      success: boolean;
      data: StudentExamSchedule;
      message?: string;
    }>('/students/exams', payload);
    if (!response.data.success) throw new Error(response.data.message || 'Unable to create exam');
    return response.data.data;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to create exam');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ saving: false });
  }
};

export const createStudentExamSchedules = async (
  payload: StudentExamScheduleBatchInput,
): Promise<StudentExamSchedule[]> => {
  useStudentStore.setState({ saving: true, error: null });
  try {
    const response = await API.post<{
      success: boolean;
      data: StudentExamSchedule[];
      message?: string;
    }>('/students/exams/bulk', payload);
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to create subject exam schedules');
    }
    return response.data.data;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to create subject exam schedules');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ saving: false });
  }
};

export const setStudentExamScheduled = async (examId: string): Promise<void> => {
  useStudentStore.setState({ saving: true, error: null });
  try {
    const response = await API.patch<{
      success: boolean;
      message?: string;
    }>(`/students/exams/${encodeURIComponent(examId)}/status`, { status: 'scheduled' });
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to update exam status');
    }
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to update exam status');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ saving: false });
  }
};

export const updateStudentExam = async (
  examId: string,
  payload: StudentExamInput,
): Promise<StudentExamSchedule> => {
  useStudentStore.setState({ saving: true, error: null });
  try {
    const response = await API.put<{
      success: boolean;
      data: StudentExamSchedule;
      message?: string;
    }>(`/students/exams/${encodeURIComponent(examId)}`, payload);
    if (!response.data.success) throw new Error(response.data.message || 'Unable to update exam');
    return response.data.data;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to update exam');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ saving: false });
  }
};

export const deleteStudentExam = async (
  examId: string,
): Promise<{ id: string; deleted_results: number }> => {
  useStudentStore.setState({ saving: true, error: null });
  try {
    const response = await API.delete<{
      success: boolean;
      data: { id: string; deleted_results: number };
      message?: string;
    }>(`/students/exams/${encodeURIComponent(examId)}`);
    if (!response.data.success) throw new Error(response.data.message || 'Unable to delete exam');
    return response.data.data;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to delete exam');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ saving: false });
  }
};

export const getExamResultsRoster = async (
  examId: string,
): Promise<{
  exam: StudentExamSchedule;
  students: Array<{
    student_uuid: string;
    student_code: string;
    name: string;
    roll_number?: string | null;
    result_id?: string | null;
    obtained_marks?: number | null;
    grade?: string | null;
    result_status?: 'pass' | 'fail' | 'absent' | null;
    attendance_status?: 'present' | 'absent' | null;
    remarks?: string | null;
  }>;
}> => {
  useStudentStore.setState({ loading: true, error: null });
  try {
    const response = await API.get<{
      success: boolean;
      data: {
        exam: StudentExamSchedule;
        students: Array<{
          student_uuid: string;
          student_code: string;
          name: string;
          roll_number?: string | null;
          result_id?: string | null;
          obtained_marks?: number | null;
          grade?: string | null;
          result_status?: 'pass' | 'fail' | 'absent' | null;
          attendance_status?: 'present' | 'absent' | null;
          remarks?: string | null;
        }>;
      };
      message?: string;
    }>(`/students/exams/${encodeURIComponent(examId)}/results`);
    if (!response.data.success) throw new Error(response.data.message || 'Unable to load exam roster');
    return response.data.data;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to load exam roster');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ loading: false });
  }
};

export const getStudentRankings = async (): Promise<GeneratedStudentRanking[]> => {
  useStudentStore.setState({ loading: true, error: null });
  try {
    const response = await API.get<{
      success: boolean;
      data: GeneratedStudentRanking[];
      message?: string;
    }>('/students/rankings');
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to load generated student rankings');
    }
    return response.data.data;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to load generated student rankings');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ loading: false });
  }
};

export const generateExamGroupRanking = async (
  examId: string,
): Promise<{ ranking_generated_at: string; message: string }> => {
  useStudentStore.setState({ saving: true, error: null });
  try {
    const response = await API.post<{
      success: boolean;
      data: { ranking_generated_at: string };
      message?: string;
    }>(`/students/exams/${encodeURIComponent(examId)}/generate-ranking`, {});
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to generate exam rankings');
    }
    return {
      ...response.data.data,
      message: response.data.message || 'Exam rankings generated successfully.',
    };
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to generate exam rankings');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ saving: false });
  }
};

export const getExamResultVerification = async (
  examId: string,
): Promise<ExamResultVerificationData> => {
  useStudentStore.setState({ loading: true, error: null });
  try {
    const response = await API.get<{
      success: boolean;
      data: ExamResultVerificationData;
      message?: string;
    }>(`/students/exams/${encodeURIComponent(examId)}/result-verification`);
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to load exam result verification');
    }
    return response.data.data;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to load exam result verification');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ loading: false });
  }
};

export const saveExamSubjectVerification = async (
  examId: string,
  subjectExamId: string,
  verified: boolean,
): Promise<void> => {
  useStudentStore.setState({ saving: true, error: null });
  try {
    const response = await API.patch<{
      success: boolean;
      message?: string;
    }>(`/students/exams/${encodeURIComponent(examId)}/result-verification`, {
      subject_exam_id: subjectExamId,
      verified,
    });
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to save subject verification');
    }
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to save subject verification');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ saving: false });
  }
};

export const calculateExamGroupResults = async (
  examId: string,
  verifiedSubjectIds: string[],
): Promise<{
  calculated_at: string;
  calculated_results: ExamResultVerificationData['calculated_results'];
  message: string;
}> => {
  useStudentStore.setState({ saving: true, error: null });
  try {
    const response = await API.post<{
      success: boolean;
      data: {
        calculated_at: string;
        calculated_results: ExamResultVerificationData['calculated_results'];
      };
      message?: string;
    }>(`/students/exams/${encodeURIComponent(examId)}/calculate-results`, {
      verified_subject_ids: verifiedSubjectIds,
    });
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to calculate exam results');
    }
    return {
      ...response.data.data,
      message: response.data.message || 'Exam results calculated successfully.',
    };
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to calculate exam results');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ saving: false });
  }
};

export const publishExamGroupResults = async (
  examId: string,
): Promise<{
  published_at: string;
  calculated_results: ExamResultVerificationData['calculated_results'];
  message: string;
}> => {
  useStudentStore.setState({ saving: true, error: null });
  try {
    const response = await API.post<{
      success: boolean;
      data: {
        published_at: string;
        calculated_results: ExamResultVerificationData['calculated_results'];
      };
      message?: string;
    }>(`/students/exams/${encodeURIComponent(examId)}/publish-results`, {});
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to publish exam results');
    }
    return {
      ...response.data.data,
      message: response.data.message || 'Exam results published successfully.',
    };
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to publish exam results');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ saving: false });
  }
};

export const unpublishExamGroupResults = async (examId: string): Promise<{ message: string }> => {
  useStudentStore.setState({ saving: true, error: null });
  try {
    const response = await API.post<{
      success: boolean;
      message?: string;
    }>(`/students/exams/${encodeURIComponent(examId)}/unpublish-results`, {});
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to unpublish exam results');
    }
    return {
      message: response.data.message || 'Exam results unpublished successfully.',
    };
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to unpublish exam results');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ saving: false });
  }
};

export const getStudentExamEnrollments = async (
  examId: string,
): Promise<StudentExamEnrollmentData> => {
  useStudentStore.setState({ loading: true, error: null });
  try {
    const response = await API.get<{
      success: boolean;
      data: StudentExamEnrollmentData;
      message?: string;
    }>(`/students/exams/${encodeURIComponent(examId)}/enrollments`);
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to load exam enrollments');
    }
    return response.data.data;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to load exam enrollments');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ loading: false });
  }
};

export const getStudentExamAttendance = async (
  examId: string,
): Promise<StudentExamAttendanceRecord[]> => {
  useStudentStore.setState({ loading: true, error: null });
  try {
    const response = await API.get<{
      success: boolean;
      data: StudentExamAttendanceRecord[];
      message?: string;
    }>(`/students/exams/${encodeURIComponent(examId)}/attendance`);
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to load exam attendance');
    }
    return response.data.data;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to load exam attendance');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ loading: false });
  }
};

export const markStudentExamAttendanceManually = async (
  examId: string,
  studentId: string,
  status: StudentExamAttendanceRecord['status'],
): Promise<StudentExamAttendanceRecord> => {
  useStudentStore.setState({ saving: true, error: null });
  try {
    const response = await API.post<{
      success: boolean;
      data: StudentExamAttendanceRecord;
      message?: string;
    }>(
      `/students/exams/${encodeURIComponent(examId)}/attendance/${encodeURIComponent(studentId)}/manual`,
      { status },
    );
    if (!response.data.success) {
      throw new Error(response.data.message || `Unable to mark student ${status}`);
    }
    return response.data.data;
  } catch (error: unknown) {
    const err = extractApiError(error, `Unable to mark student ${status}`);
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ saving: false });
  }
};

export const markStudentExamAbsent = async (
  examId: string,
  studentId: string,
): Promise<StudentExamAttendanceRecord> => {
  try {
    return await markStudentExamAttendanceManually(examId, studentId, 'absent');
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to mark student absent');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ saving: false });
  }
};

export const markStudentExamAttendanceFromQr = async (
  examId: string,
  token: string,
): Promise<StudentExamAttendanceCheckIn> => {
  useStudentStore.setState({ saving: true, error: null });
  try {
    const response = await API.post<{
      success: boolean;
      data: StudentExamAttendanceCheckIn;
      message?: string;
    }>(`/students/exams/${encodeURIComponent(examId)}/attendance/scan`, { token });
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to mark exam attendance');
    }
    return response.data.data;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to mark exam attendance');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ saving: false });
  }
};

export const getOrCreateStudentExamAdmitCardQr = async (
  examId: string,
  studentId: string,
): Promise<StudentExamAdmitCardQr> => {
  useStudentStore.setState({ saving: true, error: null });
  try {
    const response = await API.post<{
      success: boolean;
      data: StudentExamAdmitCardQr;
      message?: string;
    }>(
      `/students/exams/${encodeURIComponent(examId)}/students/${encodeURIComponent(studentId)}/admit-card-qr`,
      {},
    );
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to load admit-card QR code');
    }
    return response.data.data;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to load admit-card QR code');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ saving: false });
  }
};

export const verifyPublicStudentExamAdmitCard = async (
  token: string,
  rollNumber: string,
): Promise<PublicStudentExamAdmitCard> => {
  useStudentStore.setState({ loading: true, error: null });
  try {
    const response = await API.post<{
      success: boolean;
      data: PublicStudentExamAdmitCard;
      message?: string;
    }>(`/public/exam-admit-cards/${encodeURIComponent(token)}/verify`, {
      roll_number: rollNumber,
    });
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to verify this admit card.');
    }
    return response.data.data;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to verify this admit card.');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ loading: false });
  }
};

export const getStaffStudentExamAdmitCard = async (
  token: string,
): Promise<PublicStudentExamAdmitCard> => {
  useStudentStore.setState({ loading: true, error: null });
  try {
    const response = await API.get<{
      success: boolean;
      data: PublicStudentExamAdmitCard;
      message?: string;
    }>(`/students/exam-admit-cards/${encodeURIComponent(token)}`);
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to verify this admit card.');
    }
    return response.data.data;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to verify this admit card.');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ loading: false });
  }
};

export const authorizePublicStudentExamAdmitCardDownload = async (
  token: string,
  rollNumber: string,
): Promise<void> => {
  useStudentStore.setState({ saving: true, error: null });
  try {
    const response = await API.post<{
      success: boolean;
      message?: string;
    }>(`/public/exam-admit-cards/${encodeURIComponent(token)}/download`, {
      roll_number: rollNumber,
    });
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to download admit card.');
    }
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to download admit card.');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ saving: false });
  }
};

export const enrollStudentsInExam = async (
  examId: string,
  studentIds: string[],
): Promise<{ enrolled_count: number; message: string }> => {
  useStudentStore.setState({ saving: true, error: null });
  try {
    const response = await API.post<{
      success: boolean;
      data: { enrolled_count: number };
      message?: string;
    }>(`/students/exams/${encodeURIComponent(examId)}/enrollments`, {
      student_ids: studentIds,
    });
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to enroll students');
    }
    return {
      enrolled_count: response.data.data.enrolled_count,
      message: response.data.message || 'Students enrolled in the exam',
    };
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to enroll students');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ saving: false });
  }
};

export const updateStudentExamEnrollment = async (
  examId: string,
  studentId: string,
  status: 'enrolled' | 'rejected',
): Promise<{ status: 'enrolled' | 'rejected'; message: string }> => {
  useStudentStore.setState({ saving: true, error: null });
  try {
    const response = await API.patch<{
      success: boolean;
      data: { status: 'enrolled' | 'rejected' };
      message?: string;
    }>(
      `/students/exams/${encodeURIComponent(examId)}/enrollments/${encodeURIComponent(studentId)}`,
      { status },
    );
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to update exam enrollment');
    }
    return {
      status: response.data.data.status,
      message: response.data.message || 'Exam enrollment updated',
    };
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to update exam enrollment');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ saving: false });
  }
};

export const saveBulkExamResults = async (
  examId: string,
  results: Array<{
    student_id: string;
    obtained_marks?: number | null;
    result_status?: 'pass' | 'fail' | 'absent';
    remarks?: string;
  }>,
): Promise<string> => {
  useStudentStore.setState({ saving: true, error: null });
  try {
    const response = await API.post<{ success: boolean; message?: string }>(
      `/students/exams/${encodeURIComponent(examId)}/results`,
      { results },
    );
    if (!response.data.success) throw new Error(response.data.message || 'Unable to save exam results');
    return response.data.message || 'Exam results saved';
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to save exam results');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ saving: false });
  }
};

export const getStudentExamSchedules = async (): Promise<StudentPortalExamSchedule[]> => {
  useStudentStore.setState({ loading: true, error: null });
  try {
    const response = await API.get<StudentApiResponse<StudentPortalExamSchedule[]>>(
      '/public/student/examination-schedules',
    );
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to load examination schedules.');
    }
    return response.data.data;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to load examination schedules.');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ loading: false });
  }
};

export const getStudentPublishedResults = async (): Promise<StudentPublishedExamResult[]> => {
  useStudentStore.setState({ loading: true, error: null });
  try {
    const response = await API.get<StudentApiResponse<StudentPublishedExamResult[]>>(
      '/public/student/marks-results',
    );
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to load published marks and results.');
    }
    return response.data.data;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to load published marks and results.');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ loading: false });
  }
};

export const getStudentAdmitCards = async (): Promise<StudentAdmitCard[]> => {
  useStudentStore.setState({ loading: true, error: null });
  try {
    const response = await API.get<StudentApiResponse<StudentAdmitCard[]>>('/public/student/admit-cards');
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to load admit cards.');
    }
    return response.data.data;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to load admit cards.');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ loading: false });
  }
};

export const getStudentInstitutionBranding = async (
  slug: string,
): Promise<StudentInstitutionBranding | null> => {
  try {
    const response = await API.get<StudentApiResponse<StudentInstitutionBranding>>(
      `/public/institution/${encodeURIComponent(slug)}/branding`,
    );
    if (!response.data.success || !response.data.data) return null;
    return response.data.data;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to load institution branding.');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ loading: false });
  }
};

export const studentLogin = async (payload: {
  email: string;
  password: string;
  slug: string;
}): Promise<StudentLoginApiResponse> => {
  useStudentStore.setState({ saving: true, error: null });
  try {
    const response = await API.post<StudentLoginApiResponse>('/public/student/login', payload);
    if (!response.data.success || !response.data.token) {
      throw new Error(response.data.message || 'Unable to sign in');
    }
    return response.data;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to sign in. Check your email and password.');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ saving: false });
  }
};

let studentSiteConfigRequest: Promise<StudentSiteConfig | null> | null = null;

export const getStudentSiteConfig = async (hostname: string): Promise<StudentSiteConfig | null> => {
  try {
    if (!studentSiteConfigRequest) {
      studentSiteConfigRequest = API.get<StudentSiteConfigResponse>('/public/site-config', {
        params: { hostname },
      })
        .then(({ data }) => (data.success && data.data ? data.data : null))
        .finally(() => {
          studentSiteConfigRequest = null;
        });
    }
    return await studentSiteConfigRequest;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to load site configuration.');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ loading: false });
  }
};

let studentPortalProfileRequest: Promise<StudentPortalProfileResponse> | null = null;

export const getStudentPortalProfile = async (): Promise<StudentPortalProfileResponse> => {
  useStudentStore.setState({ loading: true, error: null });
  try {
    if (!studentPortalProfileRequest) {
      studentPortalProfileRequest = API.get<StudentApiResponse<StudentPortalProfileResponse>>(
        '/public/student/profile',
      )
        .then(({ data }) => {
          if (!data.success || !data.data) {
            throw new Error(data.message || 'Unable to load your student profile.');
          }
          return data.data;
        })
        .finally(() => {
          studentPortalProfileRequest = null;
        });
    }
    return await studentPortalProfileRequest;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to load your student profile.');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ loading: false });
  }
};

export const updateStudentPortalProfile = async (
  payload: Record<string, unknown>,
): Promise<StudentPortalMutationResponse> => {
  useStudentStore.setState({ saving: true, error: null });
  try {
    const response = await API.put<StudentApiResponse<StudentPortalProfileResponse>>(
      '/public/student/profile',
      payload,
    );
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to save your profile.');
    }
    return {
      message: response.data.message || 'Your profile was updated.',
      data: response.data.data,
    };
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to save your profile.');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ saving: false });
  }
};

export const removeStudentPortalDocument = async (
  type: string,
): Promise<StudentPortalMutationResponse> => {
  useStudentStore.setState({ saving: true, error: null });
  try {
    const response = await API.delete<StudentApiResponse<StudentPortalProfileResponse>>(
      `/public/student/profile/documents/${encodeURIComponent(type)}`,
    );
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to remove the document.');
    }
    return {
      message: response.data.message || 'Document removed successfully.',
      data: response.data.data,
    };
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to remove the document.');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ saving: false });
  }
};

export const submitStudentWithdrawalRequest = async (
  reason: string,
): Promise<StudentPortalMutationResponse> => {
  useStudentStore.setState({ saving: true, error: null });
  try {
    const response = await API.post<StudentApiResponse<StudentPortalProfileResponse>>(
      '/public/student/withdraw',
      { reason },
    );
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to submit cancellation request.');
    }
    return {
      message: response.data.message || 'Cancellation request submitted.',
      data: response.data.data,
    };
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to submit cancellation request.');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ saving: false });
  }
};

export const saveStudentPayLaterPlan = async (payload: {
  payment_option: string;
  installment_count: number;
  installment_cadence: string;
  pay_by_date: string;
}): Promise<StudentPortalMutationResponse> => {
  useStudentStore.setState({ saving: true, error: null });
  try {
    const response = await API.post<StudentApiResponse<StudentPortalProfileResponse>>(
      '/public/student/payments/pay-later',
      payload,
    );
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to save the pay-by date.');
    }
    return {
      message: response.data.message || 'Pay-by date saved. No payment has been taken.',
      data: response.data.data,
    };
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to save the pay-by date.');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ saving: false });
  }
};

export const createStudentPortalPaymentOrder = async (payload: {
  payment_option: string;
  installment_count: number;
  installment_cadence: string;
}): Promise<StudentPortalRazorpayOrder> => {
  useStudentStore.setState({ saving: true, error: null });
  try {
    const response = await API.post<StudentApiResponse<StudentPortalRazorpayOrder>>(
      '/public/student/payments/create-order',
      payload,
    );
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to start the payment.');
    }
    return response.data.data;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to start the payment.');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ saving: false });
  }
};

export const verifyStudentPortalPayment = async (
  result: StudentPortalRazorpayResult,
): Promise<StudentPortalMutationResponse> => {
  useStudentStore.setState({ saving: true, error: null });
  try {
    const response = await API.post<StudentApiResponse<StudentPortalProfileResponse>>(
      '/public/student/payments/verify',
      result,
    );
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to verify the payment.');
    }
    return {
      message: response.data.message || 'Payment completed successfully.',
      data: response.data.data,
    };
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to verify the payment.');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ saving: false });
  }
};

export const cancelStudentPortalPaymentOrder = async (razorpayOrderId: string): Promise<void> => {
  try {
    await API.post('/public/student/payments/cancel', { razorpay_order_id: razorpayOrderId });
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to cancel the payment order.');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ saving: false });
  }
};

export const getStudentEnrolledCourses = async (): Promise<StudentPortalEnrolledCourse[]> => {
  useStudentStore.setState({ loading: true, error: null });
  try {
    const response = await API.get<StudentApiResponse<StudentPortalEnrolledCourse[]>>(
      '/public/student/enrolled-courses',
    );
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to load enrolled course details.');
    }
    return response.data.data ?? [];
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to load enrolled course details.');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ loading: false });
  }
};

export const getStudentStudyMaterialCourses = async (): Promise<StudentStudyMaterialCourse[]> => {
  useStudentStore.setState({ loading: true, error: null });
  try {
    const response = await API.get<StudentApiResponse<StudentStudyMaterialCourse[]>>(
      '/public/student/enrolled-courses',
    );
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to load your study materials.');
    }
    return response.data.data ?? [];
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to load your study materials.');
    useStudentStore.setState({ error: err.message });
    throw err;
  } finally {
    useStudentStore.setState({ loading: false });
  }
};
