import { create } from 'zustand';
import axios from 'axios';
import { API } from '@/config/axios.config';
import type {
  Assignment,
  AssignmentFile,
  AssignmentInput,
  AssignmentOptions,
  AssignmentState,
  AssignmentSubmission,
  StudentAssignment,
} from '@/interfaces/assignmentInterface';

interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
}

const extractAssignmentError = (error: unknown, fallback: string): string => {
  if (axios.isAxiosError<{ message?: string }>(error)) {
    return error.response?.data?.message || error.message || fallback;
  }
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  return fallback;
};

const saveBlob = (blob: Blob, fileName: string) => {
  const url = window.URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.URL.revokeObjectURL(url);
};

export const useAssignmentStore = create<AssignmentState>((set) => ({
  assignments: [],
  studentAssignments: [],
  options: null,
  loading: false,
  saving: false,
  error: null,

  fetchAssignmentOptions: async () => {
    try {
      set({ loading: true, error: null });
      const res = await API.get<ApiResponse<AssignmentOptions>>('/assignments/options');
      set({ options: res.data.data });
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractAssignmentError(error, 'Assignment request failed');
      set({ error: msg });
      throw new Error(msg);
    } finally {
      set({ loading: false });
    }
  },

  fetchAssignments: async () => {
    try {
      set({ loading: true, error: null });
      const res = await API.get<ApiResponse<Assignment[]>>('/assignments');
      const rows = res.data.data ?? [];
      set({ assignments: rows });
      return rows;
    } catch (error: unknown) {
      const msg = extractAssignmentError(error, 'Assignment request failed');
      set({ error: msg });
      throw new Error(msg);
    } finally {
      set({ loading: false });
    }
  },

  createAssignment: async (input: AssignmentInput) => {
    try {
      set({ saving: true, error: null });
      const res = await API.post<ApiResponse<{ id: string }>>('/assignments', input);
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractAssignmentError(error, 'Assignment request failed');
      set({ error: msg });
      throw new Error(msg);
    } finally {
      set({ saving: false });
    }
  },

  updateAssignment: async (id: string, input: AssignmentInput) => {
    try {
      set({ saving: true, error: null });
      const res = await API.put<ApiResponse<null>>(`/assignments/${id}`, input);
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractAssignmentError(error, 'Assignment request failed');
      set({ error: msg });
      throw new Error(msg);
    } finally {
      set({ saving: false });
    }
  },

  publishAssignment: async (id: string) => {
    try {
      set({ saving: true, error: null });
      const res = await API.post<ApiResponse<null>>(`/assignments/${id}/publish`);
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractAssignmentError(error, 'Assignment request failed');
      set({ error: msg });
      throw new Error(msg);
    } finally {
      set({ saving: false });
    }
  },

  updateAssignmentStatus: async (id: string, status: Assignment['status']) => {
    try {
      set({ saving: true, error: null });
      const res = await API.patch<ApiResponse<null>>(`/assignments/${id}/status`, { status });
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractAssignmentError(error, 'Assignment request failed');
      set({ error: msg });
      throw new Error(msg);
    } finally {
      set({ saving: false });
    }
  },

  deleteAssignment: async (id: string) => {
    try {
      set({ saving: true, error: null });
      const res = await API.delete<ApiResponse<null>>(`/assignments/${id}`);
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractAssignmentError(error, 'Assignment request failed');
      set({ error: msg });
      throw new Error(msg);
    } finally {
      set({ saving: false });
    }
  },

  fetchAssignmentSubmissions: async (id: string) => {
    try {
      set({ loading: true, error: null });
      const res = await API.get<ApiResponse<AssignmentSubmission[]>>(`/assignments/${id}/submissions`);
      return res.data.data ?? [];
    } catch (error: unknown) {
      const msg = extractAssignmentError(error, 'Assignment request failed');
      set({ error: msg });
      throw new Error(msg);
    } finally {
      set({ loading: false });
    }
  },

  gradeAssignmentSubmission: async (assignmentId, submissionId, input) => {
    try {
      set({ saving: true, error: null });
      const res = await API.put<ApiResponse<null>>(
        `/assignments/${assignmentId}/submissions/${submissionId}/grade`,
        input,
      );
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractAssignmentError(error, 'Assignment request failed');
      set({ error: msg });
      throw new Error(msg);
    } finally {
      set({ saving: false });
    }
  },

  downloadAssignmentFile: async (assignmentId: string, file: AssignmentFile) => {
    try {
      const response = await API.get<Blob>(`/assignments/${assignmentId}/files/${file.id}`, {
        responseType: 'blob',
      });
      saveBlob(response.data, file.file_name);
    } catch (error: unknown) {
      throw new Error(extractAssignmentError(error, 'Failed to download attachment'));
    }
  },

  fetchStudentAssignments: async () => {
    try {
      set({ loading: true, error: null });
      const res = await API.get<ApiResponse<StudentAssignment[]>>('/public/student/assignments');
      const rows = res.data.data ?? [];
      set({ studentAssignments: rows });
      return rows;
    } catch (error: unknown) {
      const msg = extractAssignmentError(error, 'Assignment request failed');
      set({ error: msg });
      throw new Error(msg);
    } finally {
      set({ loading: false });
    }
  },

  submitStudentAssignment: async (assignmentId, input) => {
    try {
      set({ saving: true, error: null });
      const res = await API.post<ApiResponse<null>>(
        `/public/student/assignments/${assignmentId}/submissions`,
        input,
      );
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractAssignmentError(error, 'Assignment request failed');
      set({ error: msg });
      throw new Error(msg);
    } finally {
      set({ saving: false });
    }
  },

  saveStudentAssignmentDraft: async (assignmentId, input) => {
    try {
      set({ saving: true, error: null });
      const res = await API.put<ApiResponse<null>>(
        `/public/student/assignments/${assignmentId}/draft`,
        input,
      );
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractAssignmentError(error, 'Assignment request failed');
      set({ error: msg });
      throw new Error(msg);
    } finally {
      set({ saving: false });
    }
  },

  downloadStudentAssignmentFile: async (assignmentId: string, file: AssignmentFile) => {
    try {
      const response = await API.get<Blob>(`/public/student/assignments/${assignmentId}/files/${file.id}`, {
        responseType: 'blob',
      });
      saveBlob(response.data, file.file_name);
    } catch (error: unknown) {
      throw new Error(extractAssignmentError(error, 'Failed to download attachment'));
    }
  },
}));
