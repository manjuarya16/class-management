import { create } from 'zustand';
import { API } from '@/config';
import type {
  TeacherCoursesBatchesData,
  TeacherDashboardData,
  TeacherPerformanceRow,
  TeacherPortalStoreState,
  TeacherStudentRow,
  TeacherSubstitutionRequest,
  StudyMaterialItem,
} from '@/interfaces/teacherPortalInterface';
import type { TimetableSlotItem } from '@/interfaces/staffInterface';

type ApiResponse<T> = {
  success: boolean;
  data: T;
  message?: string;
};

export const useTeacherPortalStore = create<TeacherPortalStoreState>(() => ({
  dashboard: null,
  loading: false,
  saving: false,
  error: null,
}));

export const getTeacherDashboard = async (): Promise<TeacherDashboardData> => {
  useTeacherPortalStore.setState({ loading: true, error: null });
  try {
    const res = await API.get<ApiResponse<TeacherDashboardData>>('/teacher-portal/dashboard');
    useTeacherPortalStore.setState({ dashboard: res.data.data });
    return res.data.data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch teacher dashboard';
    useTeacherPortalStore.setState({ error: message });
    throw err;
  } finally {
    useTeacherPortalStore.setState({ loading: false });
  }
};

export const getTeacherCoursesBatches = async (): Promise<TeacherCoursesBatchesData> => {
  useTeacherPortalStore.setState({ loading: true, error: null });
  try {
    const res = await API.get<ApiResponse<TeacherCoursesBatchesData>>('/teacher-portal/courses-batches');
    return res.data.data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch teacher courses and batches';
    useTeacherPortalStore.setState({ error: message });
    throw err;
  } finally {
    useTeacherPortalStore.setState({ loading: false });
  }
};

export const getTeacherTimetable = async (): Promise<{
  today_weekday: number;
  today_weekday_name: string;
  slots: TimetableSlotItem[];
  today_slots: TimetableSlotItem[];
}> => {
  useTeacherPortalStore.setState({ loading: true, error: null });
  try {
    const res = await API.get<
      ApiResponse<{
        today_weekday: number;
        today_weekday_name: string;
        slots: TimetableSlotItem[];
        today_slots: TimetableSlotItem[];
      }>
    >('/teacher-portal/timetable');
    return res.data.data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch teacher timetable';
    useTeacherPortalStore.setState({ error: message });
    throw err;
  } finally {
    useTeacherPortalStore.setState({ loading: false });
  }
};

export const getMySubstitutionRequests = async (): Promise<TeacherSubstitutionRequest[]> => {
  useTeacherPortalStore.setState({ loading: true, error: null });
  try {
    const res = await API.get<ApiResponse<TeacherSubstitutionRequest[]>>(
      '/teacher-portal/substitution-requests',
    );
    return res.data.data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch substitution requests';
    useTeacherPortalStore.setState({ error: message });
    throw err;
  } finally {
    useTeacherPortalStore.setState({ loading: false });
  }
};

export const respondToSubstitutionRequest = async (
  id: string,
  response: 'accept' | 'decline',
): Promise<void> => {
  useTeacherPortalStore.setState({ saving: true, error: null });
  try {
    await API.patch(`/teacher-portal/substitution-requests/${encodeURIComponent(id)}`, { response });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to respond to substitution request';
    useTeacherPortalStore.setState({ error: message });
    throw err;
  } finally {
    useTeacherPortalStore.setState({ saving: false });
  }
};

export const getTeacherStudents = async (params?: {
  batch_id?: string;
  course_id?: string;
  search?: string;
}): Promise<TeacherStudentRow[]> => {
  useTeacherPortalStore.setState({ loading: true, error: null });
  try {
    const res = await API.get<ApiResponse<TeacherStudentRow[]>>('/teacher-portal/students', { params });
    return res.data.data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch teacher students';
    useTeacherPortalStore.setState({ error: message });
    throw err;
  } finally {
    useTeacherPortalStore.setState({ loading: false });
  }
};

export const getTeacherPerformance = async (params?: {
  batch_id?: string;
}): Promise<TeacherPerformanceRow[]> => {
  useTeacherPortalStore.setState({ loading: true, error: null });
  try {
    const res = await API.get<ApiResponse<TeacherPerformanceRow[]>>('/teacher-portal/performance', { params });
    return res.data.data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch teacher performance';
    useTeacherPortalStore.setState({ error: message });
    throw err;
  } finally {
    useTeacherPortalStore.setState({ loading: false });
  }
};

export const getStudyMaterials = async (params?: {
  course_id?: string;
  batch_id?: string;
}): Promise<StudyMaterialItem[]> => {
  useTeacherPortalStore.setState({ loading: true, error: null });
  try {
    const res = await API.get<ApiResponse<StudyMaterialItem[]>>('/teacher-portal/study-materials', { params });
    return res.data.data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch study materials';
    useTeacherPortalStore.setState({ error: message });
    throw err;
  } finally {
    useTeacherPortalStore.setState({ loading: false });
  }
};

export const createStudyMaterial = async (formData: FormData): Promise<StudyMaterialItem> => {
  useTeacherPortalStore.setState({ saving: true, error: null });
  try {
    const res = await API.post<ApiResponse<StudyMaterialItem>>('/teacher-portal/study-materials', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data.data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to create study material';
    useTeacherPortalStore.setState({ error: message });
    throw err;
  } finally {
    useTeacherPortalStore.setState({ saving: false });
  }
};

export const deleteStudyMaterial = async (id: string): Promise<void> => {
  useTeacherPortalStore.setState({ saving: true, error: null });
  try {
    await API.delete(`/teacher-portal/study-materials/${encodeURIComponent(id)}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to delete study material';
    useTeacherPortalStore.setState({ error: message });
    throw err;
  } finally {
    useTeacherPortalStore.setState({ saving: false });
  }
};
