import axios from 'axios';
import { API } from '@/config/axios.config';

export type ExamType = {
  id: string;
  name: string;
  short_code: string;
  assessment_category: 'Formative' | 'Summative';
  academic_year: string;
  total_marks: number | string;
  pass_marks: number | string;
  duration: string;
  weightage: number | string;
  status: 'active' | 'inactive';
  description: string;
  created_at: string;
};

export type ExamTypeInput = Omit<ExamType, 'id' | 'created_at'>;

type ApiResponse<T> = {
  success: boolean;
  data: T;
  message?: string;
};

const request = async <T>(promise: Promise<{ data: ApiResponse<T> }>): Promise<T> => {
  try {
    const response = await promise;
    if (!response.data.success) {
      throw new Error(response.data.message || 'Exam category request failed');
    }
    return response.data.data;
  } catch (error: unknown) {
    if (axios.isAxiosError<{ message?: string }>(error)) {
      throw new Error(error.response?.data?.message || error.message || 'Exam category request failed');
    }
    throw error;
  }
};

export const getExamTypes = () =>
  request<ExamType[]>(API.get('/exam-types'));

export const createExamType = (input: ExamTypeInput) =>
  request<ExamType>(API.post('/exam-types', input));

export const updateExamType = (id: string, input: ExamTypeInput) =>
  request<ExamType>(API.put(`/exam-types/${encodeURIComponent(id)}`, input));

export const deleteExamType = (id: string) =>
  request<{ message?: string }>(API.delete(`/exam-types/${encodeURIComponent(id)}`));
