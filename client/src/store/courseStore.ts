import { create } from 'zustand';
import axios from 'axios';
import { API } from '@/config';
import type {
  AcademicLevel,
  BatchOption,
  BranchOption,
  Course,
  CourseCategory,
  CourseEnrolledStudent,
  CourseOption,
  CourseState,
  CourseStudentReport,
  FeeType,
  Subject,
} from '@/interfaces/courseInterface';

interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
}

const extractCourseError = (error: unknown, fallback: string): string => {
  if (axios.isAxiosError<{ message?: string }>(error)) {
    return error.response?.data?.message || error.message || fallback;
  }
  return error instanceof Error ? error.message : fallback;
};

export const generateDefaultCourseCode = (courseName = ''): string => {
  const trimmed = courseName.trim();
  if (trimmed) {
    const words = trimmed.split(/\s+/).filter(Boolean);
    const prefix =
      words.length > 1
        ? words.map((w) => (w.charAt(0) || '').toUpperCase()).join('').slice(0, 4)
        : trimmed.slice(0, 4).toUpperCase();
    return `${prefix || 'CRS'}-${Math.floor(100 + Math.random() * 900)}`;
  }
  return `CRS-${Math.floor(1000 + Math.random() * 9000)}`;
};

export const useCourseStore = create<CourseState>((set) => ({
  courses: [],
  categories: [],
  levels: [],
  feeTypes: [],
  subjects: [],
  loading: false,
  saving: false,
  error: null,

  fetchCourses: async (params) => {
    try {
      set({ loading: true, error: null });
      const res = await API.get<ApiResponse<Course[]>>('/courses', { params });
      const rows = res.data.data ?? [];
      set({ courses: rows });
      return rows;
    } catch (error: unknown) {
      const msg = extractCourseError(error, 'Failed to fetch courses');
      set({ error: msg });
      throw error;
    } finally {
      set({ loading: false });
    }
  },

  fetchCourseById: async (id) => {
    try {
      set({ loading: true, error: null });
      const res = await API.get<ApiResponse<Course>>(`/courses/${id}`);
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractCourseError(error, 'Failed to fetch course');
      set({ error: msg });
      throw error;
    } finally {
      set({ loading: false });
    }
  },

  createCourse: async (data) => {
    try {
      set({ saving: true, error: null });
      const res = await API.post<ApiResponse<Course>>('/courses', data);
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractCourseError(error, 'Failed to create course');
      set({ error: msg });
      throw error;
    } finally {
      set({ saving: false });
    }
  },

  updateCourse: async (id, data) => {
    try {
      set({ saving: true, error: null });
      const res = await API.put<ApiResponse<Course>>(`/courses/${id}`, data);
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractCourseError(error, 'Failed to update course');
      set({ error: msg });
      throw error;
    } finally {
      set({ saving: false });
    }
  },

  updateCourseStatus: async (id, status) => {
    try {
      set({ saving: true, error: null });
      const res = await API.patch<ApiResponse<Course>>(`/courses/${id}/status`, { status });
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractCourseError(error, 'Failed to update course status');
      set({ error: msg });
      throw error;
    } finally {
      set({ saving: false });
    }
  },

  deleteCourse: async (id) => {
    try {
      set({ saving: true, error: null });
      const res = await API.delete<ApiResponse<null>>(`/courses/${id}`);
      return { success: res.data.success, message: res.data.message || '' };
    } catch (error: unknown) {
      const msg = extractCourseError(error, 'Failed to delete course');
      set({ error: msg });
      throw error;
    } finally {
      set({ saving: false });
    }
  },

  uploadCourseBrochure: async (file) => {
    try {
      set({ saving: true, error: null });
      const formData = new FormData();
      formData.append('brochure', file);
      const res = await API.post<ApiResponse<{ brochure_url: string; file_name: string }>>(
        '/courses/upload-brochure',
        formData,
        { headers: { 'Content-Type': 'multipart/form-data' } },
      );
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractCourseError(error, 'Failed to upload course brochure');
      set({ error: msg });
      throw error;
    } finally {
      set({ saving: false });
    }
  },

  fetchCourseCategories: async () => {
    try {
      set({ loading: true, error: null });
      const res = await API.get<ApiResponse<CourseCategory[]>>('/courses/categories/all');
      const rows = res.data.data ?? [];
      set({ categories: rows });
      return rows;
    } catch (error: unknown) {
      const msg = extractCourseError(error, 'Failed to fetch categories');
      set({ error: msg });
      throw error;
    } finally {
      set({ loading: false });
    }
  },

  createCourseCategory: async (data) => {
    try {
      set({ saving: true, error: null });
      const res = await API.post<ApiResponse<CourseCategory>>('/courses/categories', data);
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractCourseError(error, 'Failed to create category');
      set({ error: msg });
      throw error;
    } finally {
      set({ saving: false });
    }
  },

  updateCourseCategory: async (id, data) => {
    try {
      set({ saving: true, error: null });
      const res = await API.put<ApiResponse<CourseCategory>>(`/courses/categories/${id}`, data);
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractCourseError(error, 'Failed to update category');
      set({ error: msg });
      throw error;
    } finally {
      set({ saving: false });
    }
  },

  deleteCourseCategory: async (id) => {
    try {
      set({ saving: true, error: null });
      const res = await API.delete<ApiResponse<null>>(`/courses/categories/${id}`);
      return { success: res.data.success, message: res.data.message };
    } catch (error: unknown) {
      const msg = extractCourseError(error, 'Failed to delete category');
      set({ error: msg });
      throw error;
    } finally {
      set({ saving: false });
    }
  },

  fetchAcademicLevels: async () => {
    try {
      set({ loading: true, error: null });
      const res = await API.get<ApiResponse<AcademicLevel[]>>('/courses/levels/all');
      const rows = res.data.data ?? [];
      set({ levels: rows });
      return rows;
    } catch (error: unknown) {
      const msg = extractCourseError(error, 'Failed to fetch academic levels');
      set({ error: msg });
      throw error;
    } finally {
      set({ loading: false });
    }
  },

  createAcademicLevel: async (data) => {
    try {
      set({ saving: true, error: null });
      const res = await API.post<ApiResponse<AcademicLevel>>('/courses/levels', data);
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractCourseError(error, 'Failed to create academic level');
      set({ error: msg });
      throw error;
    } finally {
      set({ saving: false });
    }
  },

  updateAcademicLevel: async (id, data) => {
    try {
      set({ saving: true, error: null });
      const res = await API.put<ApiResponse<AcademicLevel>>(`/courses/levels/${id}`, data);
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractCourseError(error, 'Failed to update academic level');
      set({ error: msg });
      throw error;
    } finally {
      set({ saving: false });
    }
  },

  deleteAcademicLevel: async (id) => {
    try {
      set({ saving: true, error: null });
      const res = await API.delete<ApiResponse<null>>(`/courses/levels/${id}`);
      return { success: res.data.success, message: res.data.message };
    } catch (error: unknown) {
      const msg = extractCourseError(error, 'Failed to delete academic level');
      set({ error: msg });
      throw error;
    } finally {
      set({ saving: false });
    }
  },

  fetchFeeTypes: async () => {
    try {
      set({ loading: true, error: null });
      const res = await API.get<ApiResponse<FeeType[]>>('/courses/fee-types/all');
      const rows = res.data.data ?? [];
      set({ feeTypes: rows });
      return rows;
    } catch (error: unknown) {
      const msg = extractCourseError(error, 'Failed to fetch fee types');
      set({ error: msg });
      throw error;
    } finally {
      set({ loading: false });
    }
  },

  createFeeType: async (data) => {
    try {
      set({ saving: true, error: null });
      const res = await API.post<ApiResponse<FeeType>>('/courses/fee-types', data);
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractCourseError(error, 'Failed to create fee type');
      set({ error: msg });
      throw error;
    } finally {
      set({ saving: false });
    }
  },

  updateFeeType: async (id, data) => {
    try {
      set({ saving: true, error: null });
      const res = await API.put<ApiResponse<FeeType>>(`/courses/fee-types/${id}`, data);
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractCourseError(error, 'Failed to update fee type');
      set({ error: msg });
      throw error;
    } finally {
      set({ saving: false });
    }
  },

  deleteFeeType: async (id) => {
    try {
      set({ saving: true, error: null });
      const res = await API.delete<ApiResponse<null>>(`/courses/fee-types/${id}`);
      return { success: res.data.success, message: res.data.message };
    } catch (error: unknown) {
      const msg = extractCourseError(error, 'Failed to delete fee type');
      set({ error: msg });
      throw error;
    } finally {
      set({ saving: false });
    }
  },

  fetchSubjects: async (params) => {
    try {
      set({ loading: true, error: null });
      const res = await API.get<ApiResponse<Subject[]>>('/courses/subjects/all', { params });
      const rows = res.data.data ?? [];
      set({ subjects: rows });
      return rows;
    } catch (error: unknown) {
      const msg = extractCourseError(error, 'Failed to fetch subjects');
      set({ error: msg });
      throw error;
    } finally {
      set({ loading: false });
    }
  },

  createSubject: async (data) => {
    try {
      set({ saving: true, error: null });
      const res = await API.post<ApiResponse<Subject>>('/courses/subjects', data);
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractCourseError(error, 'Failed to create subject');
      set({ error: msg });
      throw error;
    } finally {
      set({ saving: false });
    }
  },

  updateSubject: async (id, data) => {
    try {
      set({ saving: true, error: null });
      const res = await API.put<ApiResponse<Subject>>(`/courses/subjects/${id}`, data);
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractCourseError(error, 'Failed to update subject');
      set({ error: msg });
      throw error;
    } finally {
      set({ saving: false });
    }
  },

  deleteSubject: async (id) => {
    try {
      set({ saving: true, error: null });
      await API.delete(`/courses/subjects/${id}`);
    } catch (error: unknown) {
      const msg = extractCourseError(error, 'Failed to delete subject');
      set({ error: msg });
      throw error;
    } finally {
      set({ saving: false });
    }
  },

  assignSubjectsToCourse: async (courseId, subjectIds) => {
    try {
      set({ saving: true, error: null });
      await API.post(`/courses/${courseId}/subjects`, { subject_ids: subjectIds });
    } catch (error: unknown) {
      const msg = extractCourseError(error, 'Failed to assign subjects');
      set({ error: msg });
      throw error;
    } finally {
      set({ saving: false });
    }
  },

  updateSubjectCourses: async (subjectId, courseIds) => {
    try {
      set({ saving: true, error: null });
      await API.put(`/courses/subjects/${subjectId}/courses`, { course_ids: courseIds });
    } catch (error: unknown) {
      const msg = extractCourseError(error, 'Failed to update subject courses');
      set({ error: msg });
      throw error;
    } finally {
      set({ saving: false });
    }
  },

  fetchCourseStudentReport: async () => {
    try {
      set({ loading: true, error: null });
      const res = await API.get<ApiResponse<CourseStudentReport>>('/courses/reports/students');
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractCourseError(error, 'Failed to fetch course student report');
      set({ error: msg });
      throw error;
    } finally {
      set({ loading: false });
    }
  },

  fetchCourseStudents: async (courseId) => {
    try {
      set({ loading: true, error: null });
      const res = await API.get<ApiResponse<CourseEnrolledStudent[]>>(`/courses/${courseId}/students`);
      return res.data.data ?? [];
    } catch (error: unknown) {
      const msg = extractCourseError(error, 'Failed to fetch course students');
      set({ error: msg });
      throw error;
    } finally {
      set({ loading: false });
    }
  },

  fetchBranches: async () => {
    try {
      set({ loading: true, error: null });
      const response = await API.get<ApiResponse<BranchOption[]>>('/common/getBranches');
      if (!response.data.success) throw new Error(response.data.message || 'Unable to retrieve branches');
      return response.data.data;
    } catch (error: unknown) {
      const msg = extractCourseError(error, 'Unable to retrieve branches');
      set({ error: msg });
      throw error;
    } finally {
      set({ loading: false });
    }
  },

  fetchCourseOptions: async () => {
    try {
      set({ loading: true, error: null });
      const response = await API.get<ApiResponse<CourseOption[]>>('/common/getCourses');
      if (!response.data.success) throw new Error(response.data.message || 'Unable to retrieve courses');
      return response.data.data;
    } catch (error: unknown) {
      const msg = extractCourseError(error, 'Unable to retrieve courses');
      set({ error: msg });
      throw error;
    } finally {
      set({ loading: false });
    }
  },

  fetchCourseBatches: async (courseId, branchId) => {
    try {
      set({ loading: true, error: null });
      const response = await API.get<ApiResponse<BatchOption[]>>('/common/getBatches', {
        params: { course_id: courseId, ...(branchId ? { branch_id: branchId } : {}) },
      });
      if (!response.data.success) throw new Error(response.data.message || 'Unable to retrieve batches');
      return response.data.data;
    } catch (error: unknown) {
      const msg = extractCourseError(error, 'Unable to retrieve batches');
      set({ error: msg });
      throw error;
    } finally {
      set({ loading: false });
    }
  },
}));
