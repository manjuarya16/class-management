import type { Request } from 'express';
import type { Pool, PoolClient } from 'pg';
export type UserScope = {
    isBranchRestricted: boolean;
    branchIds: string[];
    isBatchRestricted: boolean;
    batchIds: string[];
    isCourseRestricted: boolean;
    courseIds: string[];
};
export declare const isUserScopeRestricted: (req: Request) => boolean;
export declare const getUserScope: (req: Request) => UserScope;
/**
 * Builds an AND SQL predicate enforcing strict branch scoping.
 * Legacy rows with NULL branch_id are only visible to Main Campus assignees (or full-scope admins),
 * UNLESS allowSharedCatalogNull is true (for catalog items like Courses / Subjects / Classes).
 */
export declare const buildBranchScopeCondition: (dbClient: Pool | PoolClient, instituteId: string, scope: UserScope, columnExpr: string, params: unknown[], options?: {
    allowSharedCatalogNull?: boolean;
}) => Promise<string>;
export declare const buildBatchScopeCondition: (scope: UserScope, columnExpr: string, params: unknown[], options?: {
    courseColumnExpr?: string;
    enrollmentStudentIdExpr?: string;
}) => string;
/**
 * Builds an AND SQL predicate enforcing direct course assignment scoping.
 * Records without a course (course_id IS NULL) are hidden from course-restricted users unless allowNull is true.
 */
export declare const buildCourseDirectScopeCondition: (scope: UserScope, courseIdExpr: string, params: unknown[], options?: {
    allowNull?: boolean;
    enrollmentStudentIdExpr?: string;
}) => string;
/**
 * Builds an AND SQL predicate restricting courses to the user's branch, course & batch scope.
 * When multiple restrictions apply, all active restrictions must pass.
 */
export declare const buildCourseScopeCondition: (dbClient: Pool | PoolClient, instituteId: string, scope: UserScope, courseIdExpr: string, courseBranchExpr: string, params: unknown[]) => Promise<string>;
/**
 * Builds an AND SQL predicate restricting subjects to the user's branch & batch scope.
 * When batch-restricted, only subjects mapped to courses of scope.batchIds or listed in b.subject_ids are visible.
 */
export declare const buildSubjectScopeCondition: (dbClient: Pool | PoolClient, instituteId: string, scope: UserScope, subjectIdExpr: string, params: unknown[]) => Promise<string>;
/**
 * Verifies whether the current scoped user may access/modify a specific entity belonging to (branchId, batchId).
 */
export declare const canAccessScopedRecord: (dbClient: Pool | PoolClient, instituteId: string, scope: UserScope, recordBranchId: string | null | undefined, recordBatchId?: string | null | undefined, options?: {
    allowSharedCatalogNull?: boolean;
    recordCourseId?: string | null | undefined;
}) => Promise<boolean>;
//# sourceMappingURL=userScope.d.ts.map