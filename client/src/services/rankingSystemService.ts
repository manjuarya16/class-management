import axios from 'axios';
import { API } from '@/config/axios.config';

export type RankingSystemStatus = 'active' | 'pending' | 'completed' | 'inactive' | 'scheduled';

export type RankingSystem = {
  id: string;
  name: string;
  reference_code: string;
  status: RankingSystemStatus;
  description: string;
  created_at: string;
  updated_at: string;
};

export type RankingSystemInput = Pick<RankingSystem, 'name' | 'status' | 'description'>;

type ApiResponse<T> = {
  success: boolean;
  data: T;
  message?: string;
};

const request = async <T>(promise: Promise<{ data: ApiResponse<T> }>): Promise<T> => {
  try {
    const response = await promise;
    if (!response.data.success) {
      throw new Error(response.data.message || 'Ranking system request failed');
    }
    return response.data.data;
  } catch (error: unknown) {
    if (axios.isAxiosError<{ message?: string }>(error)) {
      throw new Error(
        error.response?.data?.message || error.message || 'Ranking system request failed'
      );
    }
    throw error;
  }
};

export const getRankingSystems = () =>
  request<RankingSystem[]>(API.get('/ranking-systems'));

export const createRankingSystem = (input: RankingSystemInput) =>
  request<RankingSystem>(API.post('/ranking-systems', input));

export const updateRankingSystem = (id: string, input: RankingSystemInput) =>
  request<RankingSystem>(API.put(`/ranking-systems/${encodeURIComponent(id)}`, input));

export const deleteRankingSystem = (id: string) =>
  request<{ id: string }>(API.delete(`/ranking-systems/${encodeURIComponent(id)}`));
