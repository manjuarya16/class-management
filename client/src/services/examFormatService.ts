import axios from 'axios';
import { API } from '@/config/axios.config';

export type ExamMarkingScheme = 'theory' | 'practical' | 'combined';

export type ExamFormat = {
  id: string;
  name: string;
  marking_scheme: ExamMarkingScheme;
  created_at: string;
};

export type ExamFormatInput = Pick<ExamFormat, 'name' | 'marking_scheme'>;

type ApiResponse<T> = {
  success: boolean;
  data: T;
  message?: string;
};

const request = async <T>(promise: Promise<{ data: ApiResponse<T> }>): Promise<T> => {
  try {
    const response = await promise;
    if (!response.data.success) {
      throw new Error(response.data.message || 'Exam type request failed');
    }
    return response.data.data;
  } catch (error: unknown) {
    if (axios.isAxiosError<{ message?: string }>(error)) {
      throw new Error(error.response?.data?.message || error.message || 'Exam type request failed');
    }
    throw error;
  }
};

export const getExamFormats = () => request<ExamFormat[]>(API.get('/exam-formats'));

export const createExamFormat = (input: ExamFormatInput) =>
  request<ExamFormat>(API.post('/exam-formats', input));

export const updateExamFormat = (id: string, input: ExamFormatInput) =>
  request<ExamFormat>(API.put(`/exam-formats/${encodeURIComponent(id)}`, input));

export const deleteExamFormat = (id: string) =>
  request<{ id: string }>(API.delete(`/exam-formats/${encodeURIComponent(id)}`));
