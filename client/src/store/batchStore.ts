import { create } from 'zustand';
import axios from 'axios';
import { API } from '@/config';
import type {
  Batch,
  BatchState,
  BatchStudent,
  BatchStudentDetailed,
  BatchUtilizationReport,
  EligibleEnrolleesResponse,
} from '@/interfaces/batchInterface';

interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
}

const extractBatchError = (err: unknown, fallback: string): string => {
  if (axios.isAxiosError<{ message?: string }>(err)) {
    return err.response?.data?.message || err.message || fallback;
  }
  return err instanceof Error ? err.message : fallback;
};

export const useBatchStore = create<BatchState>((set) => ({
  batches: [],
  loading: false,
  saving: false,
  error: null,

  fetchBatches: async (filters) => {
    try {
      set({ loading: true, error: null });
      const res = await API.get<ApiResponse<Batch[]>>('/batches', { params: filters });
      const rows = res.data.data ?? [];
      set({ batches: rows });
      return rows;
    } catch (error: unknown) {
      const msg = extractBatchError(error, 'Failed to fetch batches');
      set({ error: msg });
      throw error;
    } finally {
      set({ loading: false });
    }
  },

  fetchBatchById: async (id) => {
    try {
      set({ loading: true, error: null });
      const res = await API.get<ApiResponse<Batch>>(`/batches/${id}`);
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractBatchError(error, 'Failed to fetch batch');
      set({ error: msg });
      throw error;
    } finally {
      set({ loading: false });
    }
  },

  createBatch: async (data) => {
    try {
      set({ saving: true, error: null });
      const res = await API.post<ApiResponse<Batch>>('/batches', data);
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractBatchError(error, 'Failed to create batch');
      set({ error: msg });
      throw error;
    } finally {
      set({ saving: false });
    }
  },

  updateBatch: async (id, data) => {
    try {
      set({ saving: true, error: null });
      const res = await API.put<ApiResponse<Batch>>(`/batches/${id}`, data);
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractBatchError(error, 'Failed to update batch');
      set({ error: msg });
      throw error;
    } finally {
      set({ saving: false });
    }
  },

  updateBatchStatus: async (id, status, admission_open) => {
    try {
      set({ saving: true, error: null });
      const res = await API.patch<ApiResponse<Batch>>(`/batches/${id}/status`, { status, admission_open });
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractBatchError(error, 'Failed to update batch status');
      set({ error: msg });
      throw error;
    } finally {
      set({ saving: false });
    }
  },

  deleteBatch: async (id) => {
    try {
      set({ saving: true, error: null });
      const res = await API.delete<ApiResponse<null>>(`/batches/${id}`);
      return { success: res.data.success, message: res.data.message || '' };
    } catch (error: unknown) {
      const msg = extractBatchError(error, 'Failed to delete batch');
      set({ error: msg });
      throw error;
    } finally {
      set({ saving: false });
    }
  },

  fetchBatchStudents: async (batchId) => {
    try {
      set({ loading: true, error: null });
      const res = await API.get<ApiResponse<BatchStudent[]>>(`/batches/${batchId}/students`);
      return res.data.data ?? [];
    } catch (error: unknown) {
      const msg = extractBatchError(error, 'Failed to load batch students');
      set({ error: msg });
      throw error;
    } finally {
      set({ loading: false });
    }
  },

  enrollStudentInBatch: async (batchId, data) => {
    try {
      set({ saving: true, error: null });
      const res = await API.post<ApiResponse<BatchStudent>>(`/batches/${batchId}/enroll`, data);
      return res.data.data;
    } catch (err: unknown) {
      const msg = extractBatchError(err, 'Failed to enroll student into batch');
      set({ error: msg });
      throw new Error(msg);
    } finally {
      set({ saving: false });
    }
  },

  transferStudentBetweenBatches: async (sourceBatchId, data) => {
    try {
      set({ saving: true, error: null });
      const res = await API.post<ApiResponse<BatchStudent>>(`/batches/${sourceBatchId}/transfer`, data);
      return res.data.data;
    } catch (err: unknown) {
      const msg = extractBatchError(err, 'Failed to transfer student');
      set({ error: msg });
      throw new Error(msg);
    } finally {
      set({ saving: false });
    }
  },

  fetchBatchUtilizationReport: async () => {
    try {
      set({ loading: true, error: null });
      const res = await API.get<ApiResponse<BatchUtilizationReport>>('/batches/reports/utilization');
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractBatchError(error, 'Failed to load batch utilization report');
      set({ error: msg });
      throw error;
    } finally {
      set({ loading: false });
    }
  },

  fetchAllStudents: async () => {
    try {
      set({ loading: true, error: null });
      const res = await API.get<ApiResponse<BatchStudentDetailed[]>>('/batches/students/all');
      return res.data.data ?? [];
    } catch (error: unknown) {
      const msg = extractBatchError(error, 'Failed to load students');
      set({ error: msg });
      throw error;
    } finally {
      set({ loading: false });
    }
  },

  fetchEligibleStudentsForEnrollment: async (courseId, batchId) => {
    try {
      set({ loading: true, error: null });
      const res = await API.get<ApiResponse<EligibleEnrolleesResponse>>('/batches/students/eligible', {
        params: {
          ...(courseId ? { course_id: courseId } : {}),
          ...(batchId ? { batch_id: batchId } : {}),
        },
      });
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractBatchError(error, 'Failed to load eligible students');
      set({ error: msg });
      throw error;
    } finally {
      set({ loading: false });
    }
  },
}));
