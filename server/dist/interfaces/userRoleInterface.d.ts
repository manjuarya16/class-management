export interface UserRoleMutationResult {
    ok: boolean;
    status: number;
    message?: string;
    data?: unknown;
}
export interface ResolvedRoleItem {
    id: string;
    name: string;
    is_system: boolean;
}
export interface AuditLogRow {
    id: string;
    user_name: string;
    module: string;
    action: string;
    description: string;
    ip_address: string | null;
    created_at: string;
}
//# sourceMappingURL=userRoleInterface.d.ts.map