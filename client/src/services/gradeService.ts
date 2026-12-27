import axios from 'axios';
import { API } from '@/config/axios.config';

export type Grade = {
  id: string;
  grade: string;
  marks_from: number | string;
  marks_upto: number | string;
  grade_points: number | string;
  status: 'active' | 'inactive';
  description: string;
  created_at: string;
  updated_at: string;
};

export type GradeInput = Omit<Grade, 'id' | 'created_at' | 'updated_at'>;

type ApiResponse<T> = {
  success: boolean;
  data: T;
  message?: string;
};

const request = async <T>(promise: Promise<{ data: ApiResponse<T> }>): Promise<T> => {
  try {
    const response = await promise;
    if (!response.data.success) {
      throw new Error(response.data.message || 'Grade request failed');
    }
    return response.data.data;
  } catch (error: unknown) {
    if (axios.isAxiosError<{ message?: string }>(error)) {
      throw new Error(error.response?.data?.message || error.message || 'Grade request failed');
    }
    throw error;
  }
};

export const getGrades = () => request<Grade[]>(API.get('/grades'));

export const applyStandardGradeScale = () =>
  request<Grade[]>(API.post('/grades/standard'));

export const createGrade = (input: GradeInput) => request<Grade>(API.post('/grades', input));

export const updateGrade = (id: string, input: GradeInput) =>
  request<Grade>(API.put(`/grades/${encodeURIComponent(id)}`, input));

export const deleteGrade = (id: string) =>
  request<{ id: string }>(API.delete(`/grades/${encodeURIComponent(id)}`));
