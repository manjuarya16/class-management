export interface StaffDirectoryActor {
    userId: string | undefined;
    name: string;
    roleId: unknown;
    roleName: string | undefined;
    isFullAdmin: boolean;
}
export interface StaffServiceMutationResult {
    ok: boolean;
    status: number;
    message?: string;
    data?: unknown;
}
//# sourceMappingURL=staffInterface.d.ts.map