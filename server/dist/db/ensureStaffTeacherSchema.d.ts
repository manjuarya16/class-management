import type { Pool, PoolClient } from 'pg';
export declare const ensureStaffTeacherSchema: () => Promise<void>;
export type StaffTeacherScope = {
    staffId: string | null;
    userId: string | null;
    courseIds: string[];
    subjectIds: string[];
    batchIds: string[];
    branchIds: string[];
    isUnscopedAdmin: boolean;
};
export declare const getTeacherEffectiveAllocations: (dbClient: Pool | PoolClient, instituteId: string, userId: string | undefined, options?: {
    isFullAdmin?: boolean;
}) => Promise<StaffTeacherScope>;
export declare const getTeacherAssignedSubjectIds: (dbClient: Pool | PoolClient, instituteId: string, userId: string, effectiveSubjectIds: string[]) => Promise<string[]>;
export declare const hasStaffAllocations: (dbClient: Pool | PoolClient, instituteId: string, userId: string | undefined) => Promise<boolean>;
//# sourceMappingURL=ensureStaffTeacherSchema.d.ts.map