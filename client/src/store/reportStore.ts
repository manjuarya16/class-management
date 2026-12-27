import { create } from 'zustand';
import { API } from '@/config';
import type {
  ReportFilterOptionsResponse,
  ReportQueryParams,
  ReportRunResponse,
  ReportState,
} from '@/interfaces/reportInterface';

const extractErrorMessage = (error: unknown, fallback: string): string => {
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
  return fallback;
};

export const useReportStore = create<ReportState>((set) => ({
  filterOptions: {
    branches: [],
    courses: [],
    batches: [],
  },
  report: null,
  loading: false,
  filtersLoading: false,
  error: null,

  fetchFilterOptions: async () => {
    try {
      set({ filtersLoading: true });
      const response = await API.get<ReportFilterOptionsResponse>('/reports/filters');
      if (response.data?.success && response.data.data) {
        set({ filterOptions: response.data.data });
      }
    } catch {
      // Non-blocking filter load
    } finally {
      set({ filtersLoading: false });
    }
  },

  fetchReport: async (params: ReportQueryParams) => {
    try {
      set({ loading: true, error: null });
      const response = await API.get<ReportRunResponse>('/reports/run', { params });
      if (response.data?.success && response.data.data) {
        set({ report: response.data.data });
      } else {
        set({ error: response.data?.message || 'Failed to load report.' });
      }
    } catch (error: unknown) {
      set({ error: extractErrorMessage(error, 'Failed to load report.') });
    } finally {
      set({ loading: false });
    }
  },

  resetReport: () => {
    set({
      report: null,
      loading: false,
      error: null,
    });
  },
}));

export default useReportStore;
