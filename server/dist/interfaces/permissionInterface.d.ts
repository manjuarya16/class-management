export type ModulePermission = {
    can_view: boolean;
    can_add: boolean;
    can_edit: boolean;
    can_delete: boolean;
};
export type PermissionAction = keyof ModulePermission;
export type TenantPermissionMatrix = Record<string, ModulePermission>;
export type AssignedRoleSummary = {
    id: string;
    name: string;
    is_system: boolean;
    is_primary: boolean;
};
//# sourceMappingURL=permissionInterface.d.ts.map