export declare const ensureRoleHierarchySchema: () => Promise<void>;
export type RoleHierarchyContext = {
    ownRoleId: string | null;
    ownRoleName: string | null;
    descendantRoleIds: string[];
    descendantRoleNames: string[];
    visibleRoleIds: string[];
    reportingSubordinateIds: string[];
};
export declare const getRoleHierarchyContext: (instituteId: string, currentUserId: string | undefined, currentRoleId: unknown, currentRoleName: unknown) => Promise<RoleHierarchyContext>;
export declare const wouldCreateRoleCycle: (instituteId: string, roleId: string, candidateParentId: string) => Promise<boolean>;
//# sourceMappingURL=ensureRoleHierarchySchema.d.ts.map