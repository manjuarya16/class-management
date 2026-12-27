import { create } from 'zustand';
import axios from 'axios';
import { API } from '@/config/axios.config';
import type { Classroom, ClassroomInput, ClassroomState } from '@/interfaces/classroomInterface';

interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
}

const extractClassroomError = (error: unknown, fallback: string): string => {
  if (axios.isAxiosError<{ message?: string }>(error)) {
    return error.response?.data?.message || error.message || fallback;
  }
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  return fallback;
};

export const useClassroomStore = create<ClassroomState>((set) => ({
  classrooms: [],
  loading: false,
  saving: false,
  error: null,

  fetchClassrooms: async () => {
    try {
      set({ loading: true, error: null });
      const res = await API.get<ApiResponse<Classroom[]>>('/classrooms');
      if (!res.data.success) throw new Error(res.data.message || 'Classroom request failed');
      set({ classrooms: res.data.data ?? [] });
      return res.data.data ?? [];
    } catch (error: unknown) {
      const msg = extractClassroomError(error, 'Classroom request failed');
      set({ error: msg });
      throw new Error(msg);
    } finally {
      set({ loading: false });
    }
  },

  fetchClassroom: async (id: string) => {
    try {
      set({ loading: true, error: null });
      const res = await API.get<ApiResponse<Classroom>>(`/classrooms/${encodeURIComponent(id)}`);
      if (!res.data.success) throw new Error(res.data.message || 'Classroom request failed');
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractClassroomError(error, 'Classroom request failed');
      set({ error: msg });
      throw new Error(msg);
    } finally {
      set({ loading: false });
    }
  },

  createClassroom: async (input: ClassroomInput) => {
    try {
      set({ saving: true, error: null });
      const res = await API.post<ApiResponse<Classroom>>('/classrooms', input);
      if (!res.data.success) throw new Error(res.data.message || 'Classroom request failed');
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractClassroomError(error, 'Classroom request failed');
      set({ error: msg });
      throw new Error(msg);
    } finally {
      set({ saving: false });
    }
  },

  updateClassroom: async (id: string, input: ClassroomInput) => {
    try {
      set({ saving: true, error: null });
      const res = await API.put<ApiResponse<Classroom>>(`/classrooms/${encodeURIComponent(id)}`, input);
      if (!res.data.success) throw new Error(res.data.message || 'Classroom request failed');
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractClassroomError(error, 'Classroom request failed');
      set({ error: msg });
      throw new Error(msg);
    } finally {
      set({ saving: false });
    }
  },

  deleteClassroom: async (id: string) => {
    try {
      set({ saving: true, error: null });
      const res = await API.delete<ApiResponse<{ id: string }>>(`/classrooms/${encodeURIComponent(id)}`);
      if (!res.data.success) throw new Error(res.data.message || 'Classroom request failed');
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractClassroomError(error, 'Classroom request failed');
      set({ error: msg });
      throw new Error(msg);
    } finally {
      set({ saving: false });
    }
  },
}));
