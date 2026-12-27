import axios from 'axios';
import { API } from '@/config/axios.config';

export type Announcement = {
  id: string;
  title: string;
  message: string;
  status?: 'active' | 'inactive';
  published_at: string;
  expires_at: string | null;
  created_at?: string;
};

type ApiResponse<T> = { success: boolean; data: T; message?: string };

const request = async <T>(promise: Promise<{ data: ApiResponse<T> }>): Promise<T> => {
  try {
    const response = await promise;
    return response.data.data;
  } catch (error) {
    if (axios.isAxiosError<{ message?: string }>(error)) {
      throw new Error(error.response?.data?.message || error.message || 'Announcement request failed');
    }
    throw error;
  }
};

export const getInstituteAnnouncements = () =>
  request<Announcement[]>(API.get('/announcements'));

export const createAnnouncement = (input: {
  title: string;
  message: string;
  expires_at: string | null;
}) =>
  request<{ id: string }>(API.post('/announcements', input));

export const getAnnouncement = (id: string) =>
  request<Announcement>(API.get(`/announcements/${id}`));

export const updateAnnouncement = (
  id: string,
  input: { title: string; message: string; expires_at: string | null },
) =>
  request<null>(API.put(`/announcements/${id}`, input));

export const updateAnnouncementStatus = (id: string, status: 'active' | 'inactive') =>
  request<null>(API.patch(`/announcements/${id}/status`, { status }));

export const deleteAnnouncement = (id: string) =>
  request<null>(API.delete(`/announcements/${id}`));

export const getStudentAnnouncements = () =>
  request<Announcement[]>(API.get('/public/student/announcements'));
