import axios from 'axios';
import { API } from '@/config/axios.config';

export type ExamConfigurationSubject = {
  subject_id: string;
  is_cancelled?: boolean;
  exam_date?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  duration_minutes?: number | null;
  room?: string | null;
  invigilator?: string | null;
  max_marks: number;
  passing_marks: number;
  theory_marks: number;
  practical_marks: number;
  weightage: number;
};

export type ExamConfigurationSettings = {
  calculate_percentage: boolean;
  enable_student_ranking: boolean;
  grading_system: 'Standard Grading' | 'Percentage Grading' | 'Grade Point System';
  allow_supplementary_exam: boolean;
  result_publishing: boolean;
};

export type ExamConfigurationInput = {
  exam_title?: string | null;
  academic_year: string;
  course_id: string;
  batch_id: string | null;
  exam_type_id: string;
  exam_format: string;
  settings: ExamConfigurationSettings;
  subjects: ExamConfigurationSubject[];
};

export type SavedExamConfiguration = Omit<ExamConfigurationInput, 'settings'> &
  ExamConfigurationSettings;

export type ExamConfigurationListItem = SavedExamConfiguration & {
  id: string;
  course_name: string;
  course_code: string;
  batch_name: string;
  exam_type_name: string;
};

type ApiResponse<T> = {
  success: boolean;
  data: T;
  message?: string;
};

const request = async <T>(promise: Promise<{ data: ApiResponse<T> }>): Promise<T> => {
  try {
    const response = await promise;
    if (!response.data.success) {
      throw new Error(response.data.message || 'Exam configuration request failed');
    }
    return response.data.data;
  } catch (error: unknown) {
    if (axios.isAxiosError<{ message?: string }>(error)) {
      throw new Error(
        error.response?.data?.message || error.message || 'Exam configuration request failed'
      );
    }
    throw error;
  }
};

export const getExamConfiguration = (
  params: Pick<
    ExamConfigurationInput,
    'exam_title' | 'academic_year' | 'course_id' | 'batch_id' | 'exam_type_id'
  >
) => request<SavedExamConfiguration | null>(API.get('/exam-configurations', { params }));

export const getExamConfigurations = () =>
  request<ExamConfigurationListItem[]>(API.get('/exam-configurations/list'));

export const saveExamConfiguration = (input: ExamConfigurationInput) =>
  request<SavedExamConfiguration>(API.put('/exam-configurations', input));

export const deleteExamConfiguration = (id: string) =>
  request<null>(API.delete(`/exam-configurations/${id}`));
