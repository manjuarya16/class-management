export interface AuditLogRecord {
    id: string;
    user_name: string;
    module: string;
    action: string;
    description: string;
    ip_address?: string | null;
    created_at: string;
}
export interface LoginHistoryRecord {
    id: string;
    user_name: string;
    user_email: string;
    status: string;
    login_time: string;
    logout_time?: string | null;
}
export interface HistoryActorUser {
    id?: unknown;
    institute_id?: unknown;
    role_name?: unknown;
}
//# sourceMappingURL=historyInterface.d.ts.map