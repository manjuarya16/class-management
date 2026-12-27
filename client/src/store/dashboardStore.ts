import { create } from 'zustand';
import { API } from '@/config';
import type {
  DashboardOverviewResponse,
  DashboardState,
} from '@/interfaces/dashboardInterface';

const extractErrorMessage = (error: unknown): string => {
  if (error && typeof error === 'object') {
    const err = error as {
      response?: { data?: { message?: unknown } };
      message?: unknown;
    };
    if (typeof err.response?.data?.message === 'string' && err.response.data.message.trim()) {
      return err.response.data.message;
    }
    if (typeof err.message === 'string' && err.message.trim()) {
      return err.message;
    }
  }
  return 'Unable to load dashboard overview.';
};

export const useDashboardStore = create<DashboardState>((set, get) => ({
  overview: null,
  selectedBranchId: '',
  loading: false,
  error: null,

  setSelectedBranchId: (branchId: string) => {
    set({ selectedBranchId: branchId });
  },

  fetchDashboardOverview: async (branchId?: string) => {
    const targetBranch = typeof branchId === 'string' ? branchId : get().selectedBranchId;
    try {
      set({ loading: true, error: null });
      const params = targetBranch ? { branch_id: targetBranch } : undefined;
      const response = await API.get<DashboardOverviewResponse>('/dashboard/overview', {
        params,
      });
      if (response.data?.success && response.data.data) {
        set({
          overview: response.data.data,
          selectedBranchId: targetBranch,
        });
      } else {
        set({
          error: response.data?.message || 'Unable to load dashboard overview.',
        });
      }
    } catch (error: unknown) {
      set({ error: extractErrorMessage(error) });
    } finally {
      set({ loading: false });
    }
  },

  resetDashboard: () => {
    set({
      overview: null,
      selectedBranchId: '',
      loading: false,
      error: null,
    });
  },
}));

export default useDashboardStore;
