export type HistorySection = 'audit' | 'login_history';

export interface AuditLogItem {
  id: string;
  user_name: string;
  module: string;
  action: string;
  description: string;
  ip_address?: string;
  created_at: string;
}

export interface LoginHistoryItem {
  id: string;
  user_name: string;
  user_email: string;
  ip_address?: string;
  user_agent?: string;
  status: 'success' | 'failed' | string;
  login_time: string;
  logout_time?: string | null;
}

export interface AuditLogsQueryParams {
  module?: string;
  action?: string;
  search?: string;
  limit?: number;
}

export interface DeleteAuditLogsPayload {
  ids?: string[];
  module?: string;
  clear_all?: boolean;
}

export interface DeleteLoginHistoryPayload {
  ids?: string[];
  clear_all?: boolean;
}

export interface HistoryState {
  auditLogs: AuditLogItem[];
  loginHistory: LoginHistoryItem[];
  loadingAudit: boolean;
  loadingLogin: boolean;
  deleting: boolean;
  error: string | null;
  fetchAuditLogs: (params?: AuditLogsQueryParams) => Promise<void>;
  fetchLoginHistory: () => Promise<void>;
  deleteAuditLogs: (payload: DeleteAuditLogsPayload) => Promise<number>;
  deleteLoginHistory: (payload: DeleteLoginHistoryPayload) => Promise<number>;
}
