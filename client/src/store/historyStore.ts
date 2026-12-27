import { create } from 'zustand';
import { API } from '@/config';
import type {
  AuditLogItem,
  AuditLogsQueryParams,
  DeleteAuditLogsPayload,
  DeleteLoginHistoryPayload,
  HistoryState,
  LoginHistoryItem,
} from '@/interfaces/historyInterface';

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

export const useHistoryStore = create<HistoryState>((set) => ({
  auditLogs: [],
  loginHistory: [],
  loadingAudit: false,
  loadingLogin: false,
  deleting: false,
  error: null,

  fetchAuditLogs: async (params?: AuditLogsQueryParams) => {
    try {
      set({ loadingAudit: true, error: null });
      const res = await API.get<{ success: boolean; data: AuditLogItem[]; message?: string }>(
        '/users-roles/audit-logs',
        { params },
      );
      if (res.data?.success && Array.isArray(res.data.data)) {
        set({ auditLogs: res.data.data });
      } else {
        set({ error: res.data?.message || 'Unable to fetch audit logs' });
      }
    } catch (error: unknown) {
      const msg = extractErrorMessage(error, 'Unable to fetch audit logs');
      set({ error: msg });
      throw new Error(msg);
    } finally {
      set({ loadingAudit: false });
    }
  },

  fetchLoginHistory: async () => {
    try {
      set({ loadingLogin: true, error: null });
      const res = await API.get<{ success: boolean; data: LoginHistoryItem[]; message?: string }>(
        '/users-roles/login-history',
      );
      if (res.data?.success && Array.isArray(res.data.data)) {
        set({ loginHistory: res.data.data });
      } else {
        set({ error: res.data?.message || 'Unable to fetch login history' });
      }
    } catch (error: unknown) {
      const msg = extractErrorMessage(error, 'Unable to fetch login history');
      set({ error: msg });
      throw new Error(msg);
    } finally {
      set({ loadingLogin: false });
    }
  },

  deleteAuditLogs: async (payload: DeleteAuditLogsPayload) => {
    try {
      set({ deleting: true, error: null });
      const res = await API.delete<{ success: boolean; deleted_count?: number; message?: string }>(
        '/users-roles/audit-logs',
        { data: payload },
      );
      return res.data?.deleted_count || 0;
    } catch (error: unknown) {
      const msg = extractErrorMessage(error, 'Unable to delete audit logs');
      set({ error: msg });
      throw new Error(msg);
    } finally {
      set({ deleting: false });
    }
  },

  deleteLoginHistory: async (payload: DeleteLoginHistoryPayload) => {
    try {
      set({ deleting: true, error: null });
      const res = await API.delete<{ success: boolean; deleted_count?: number; message?: string }>(
        '/users-roles/login-history',
        { data: payload },
      );
      return res.data?.deleted_count || 0;
    } catch (error: unknown) {
      const msg = extractErrorMessage(error, 'Unable to delete login history');
      set({ error: msg });
      throw new Error(msg);
    } finally {
      set({ deleting: false });
    }
  },
}));

export default useHistoryStore;
