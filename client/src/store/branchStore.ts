import { create } from 'zustand';
import axios from 'axios';
import { API } from '@/config';
import type {
  Branch,
  BranchFinanceBreakdown,
  BranchState,
  BranchTransaction,
  BranchTransactionPayload,
  BranchTransactionSummary,
  BranchTransfer,
  MultiBranchSummary,
  OperationalBranchReport,
  TransferStudentPayload,
} from '@/interfaces/branchInterface';

interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
}

const extractBranchError = (error: unknown, fallback: string): string => {
  if (axios.isAxiosError<{ message?: string }>(error)) {
    return error.response?.data?.message || error.message || fallback;
  }
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  return fallback;
};

export const useBranchStore = create<BranchState>((set) => ({
  branches: [],
  multiBranchSummary: null,
  transfers: [],
  loading: false,
  saving: false,
  error: null,

  fetchBranches: async (params) => {
    try {
      set({ loading: true, error: null });
      const res = await API.get<ApiResponse<Branch[]>>('/branches', { params });
      const list = res.data.data ?? [];
      set({ branches: list });
      return list;
    } catch (error: unknown) {
      const msg = extractBranchError(error, 'Failed to fetch branches');
      set({ error: msg });
      throw error;
    } finally {
      set({ loading: false });
    }
  },

  fetchMultiBranchSummary: async () => {
    try {
      set({ loading: true, error: null });
      const res = await API.get<ApiResponse<MultiBranchSummary>>('/branches/multi-branch-summary');
      set({ multiBranchSummary: res.data.data });
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractBranchError(error, 'Failed to load multi-branch summary');
      set({ error: msg });
      throw error;
    } finally {
      set({ loading: false });
    }
  },

  fetchOperationalReports: async (params) => {
    try {
      set({ loading: true, error: null });
      const res = await API.get<ApiResponse<{ branches: OperationalBranchReport[]; totals: Record<string, number> }>>(
        '/branches/operational-reports',
        { params },
      );
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractBranchError(error, 'Failed to load operational reports');
      set({ error: msg });
      throw error;
    } finally {
      set({ loading: false });
    }
  },

  createBranch: async (data) => {
    try {
      set({ saving: true, error: null });
      const res = await API.post<ApiResponse<Branch>>('/branches', data);
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractBranchError(error, 'Failed to create branch');
      set({ error: msg });
      throw error;
    } finally {
      set({ saving: false });
    }
  },

  updateBranch: async (id, data) => {
    try {
      set({ saving: true, error: null });
      const res = await API.put<ApiResponse<Branch>>(`/branches/${id}`, data);
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractBranchError(error, 'Failed to update branch');
      set({ error: msg });
      throw error;
    } finally {
      set({ saving: false });
    }
  },

  deleteBranch: async (id) => {
    try {
      set({ saving: true, error: null });
      const res = await API.delete<ApiResponse<null>>(`/branches/${id}`);
      return { success: res.data.success, message: res.data.message || '' };
    } catch (error: unknown) {
      const msg = extractBranchError(error, 'Failed to delete branch');
      set({ error: msg });
      throw error;
    } finally {
      set({ saving: false });
    }
  },

  fetchBranchTransfers: async (params) => {
    try {
      set({ loading: true, error: null });
      const res = await API.get<ApiResponse<BranchTransfer[]>>('/branches/transfers/history', { params });
      const list = res.data.data ?? [];
      set({ transfers: list });
      return list;
    } catch (error: unknown) {
      const msg = extractBranchError(error, 'Failed to load branch transfers');
      set({ error: msg });
      throw error;
    } finally {
      set({ loading: false });
    }
  },

  transferStudent: async (data: TransferStudentPayload) => {
    try {
      set({ saving: true, error: null });
      const res = await API.post<ApiResponse<BranchTransfer>>('/branches/transfers', data);
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractBranchError(error, 'Failed to transfer student');
      set({ error: msg });
      throw error;
    } finally {
      set({ saving: false });
    }
  },

  fetchBranchTransactions: async (params) => {
    try {
      set({ loading: true, error: null });
      const res = await API.get<
        ApiResponse<{
          rows: BranchTransaction[];
          summary: BranchTransactionSummary;
          by_branch?: BranchFinanceBreakdown[];
        }>
      >('/branches/finance/transactions', { params });
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractBranchError(error, 'Failed to load branch transactions');
      set({ error: msg });
      throw error;
    } finally {
      set({ loading: false });
    }
  },

  createBranchTransaction: async (data: BranchTransactionPayload) => {
    try {
      set({ saving: true, error: null });
      const res = await API.post<ApiResponse<BranchTransaction>>('/branches/finance/transactions', data);
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractBranchError(error, 'Failed to create branch transaction');
      set({ error: msg });
      throw error;
    } finally {
      set({ saving: false });
    }
  },

  updateBranchTransaction: async (id, data: BranchTransactionPayload) => {
    try {
      set({ saving: true, error: null });
      const res = await API.put<ApiResponse<BranchTransaction>>(`/branches/finance/transactions/${id}`, data);
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractBranchError(error, 'Failed to update branch transaction');
      set({ error: msg });
      throw error;
    } finally {
      set({ saving: false });
    }
  },

  deleteBranchTransaction: async (id) => {
    try {
      set({ saving: true, error: null });
      const res = await API.delete<ApiResponse<null>>(`/branches/finance/transactions/${id}`);
      return { success: res.data.success, message: res.data.message || '' };
    } catch (error: unknown) {
      const msg = extractBranchError(error, 'Failed to delete branch transaction');
      set({ error: msg });
      throw error;
    } finally {
      set({ saving: false });
    }
  },
}));
