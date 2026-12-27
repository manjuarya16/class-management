import type { Pool, PoolClient } from 'pg';
import type { AssignedRoleSummary, ModulePermission, PermissionAction, TenantPermissionMatrix } from '@src/interfaces/permissionInterface';
export type { AssignedRoleSummary, ModulePermission, PermissionAction, TenantPermissionMatrix };
export declare const isFullAdminRole: (roleName: unknown, userId?: unknown, instituteId?: unknown) => boolean;
export declare const buildFullPermissionMatrix: () => TenantPermissionMatrix;
export declare const resolveTenantPermissions: (instituteId: string, userId: string | undefined, roleName: string | null | undefined, roleId?: string | number | null) => Promise<{
    isFullAdmin: boolean;
    permissions: TenantPermissionMatrix;
}>;
/** Returns all roles assigned to a tenant user, falling back to their primary role_name. */
export declare const getUserAssignedRoles: (dbClient: Pool | PoolClient, instituteId: string, userId: string, fallbackRoleName?: string | null) => Promise<AssignedRoleSummary[]>;
export declare const DEFAULT_TEACHER_ROLE_PERMISSIONS: ReadonlyArray<readonly [string, boolean, boolean, boolean, boolean]>;
export declare const ensureDefaultTeacherRole: (dbClient: Pool | PoolClient, instituteId: string) => Promise<string>;
//# sourceMappingURL=permissionHelper.d.ts.map