import type { Request } from 'express';
import type { Pool, PoolClient } from 'pg';

export const doesScopeIncludeMainBranch = async (
  dbClient: Pool | PoolClient,
  instituteId: string,
  branchIds: string[],
): Promise<boolean> => {
  if (!branchIds.length) return false;
  const res = await dbClient.query<{ has_main: boolean }>(
    `SELECT public.fn_fee_scope_includes_main_branch($1::uuid, $2::uuid[]) AS has_main`,
    [instituteId, branchIds],
  );
  return Boolean(res.rows[0]?.has_main);
};

export type UserScope = {
  isBranchRestricted: boolean;
  branchIds: string[];
  isBatchRestricted: boolean;
  batchIds: string[];
  isCourseRestricted: boolean;
  courseIds: string[];
};

export const isUserScopeRestricted = (req: Request): boolean => {
  const s = getUserScope(req);
  return s.isBranchRestricted || s.isCourseRestricted || s.isBatchRestricted;
};

const parseIdList = (raw: unknown): string[] => {
  if (Array.isArray(raw)) {
    return raw.filter((v): v is string => typeof v === 'string' && v.trim().length > 0);
  }
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter((v): v is string => typeof v === 'string' && v.trim().length > 0);
      }
    } catch {}
  }
  return [];
};

export const getUserScope = (req: Request): UserScope => {
  const user = req.user as any;
  if (!user) {
    return {
      isBranchRestricted: false,
      branchIds: [],
      isBatchRestricted: false,
      batchIds: [],
      isCourseRestricted: false,
      courseIds: [],
    };
  }

  // Super Admin / Institute Full Admin has full unrestricted access within their scope
  const roleName = String(user.role_name || '').toLowerCase();
  if (
    user.is_full_admin === true ||
    user.is_super_admin === true ||
    roleName.includes('super_admin') ||
    roleName.includes('super admin')
  ) {
    return {
      isBranchRestricted: false,
      branchIds: [],
      isBatchRestricted: false,
      batchIds: [],
      isCourseRestricted: false,
      courseIds: [],
    };
  }

  const branchIds = parseIdList(user.branch_ids);
  const batchIds = parseIdList(user.batch_ids);
  const courseIds = parseIdList(user.course_ids);

  const isBranchRestricted = user.branch_access_scope === 'assigned_branches';
  const isBatchRestricted = user.batch_access_scope === 'assigned_batches';
  const isCourseRestricted = user.course_access_scope === 'assigned_courses';

  return {
    isBranchRestricted,
    branchIds: isBranchRestricted ? branchIds : [],
    isBatchRestricted,
    batchIds: isBatchRestricted ? batchIds : [],
    isCourseRestricted,
    courseIds: isCourseRestricted ? courseIds : [],
  };
};

/**
 * Builds an AND SQL predicate enforcing strict branch scoping.
 * Legacy rows with NULL branch_id are only visible to Main Campus assignees (or full-scope admins),
 * UNLESS allowSharedCatalogNull is true (for catalog items like Courses / Subjects / Classes).
 */
export const buildBranchScopeCondition = async (
  dbClient: Pool | PoolClient,
  instituteId: string,
  scope: UserScope,
  columnExpr: string,
  params: unknown[],
  options?: { allowSharedCatalogNull?: boolean },
): Promise<string> => {
  if (!scope.isBranchRestricted) return '';
  if (scope.branchIds.length === 0) return ' AND FALSE';

  const includeNull =
    Boolean(options?.allowSharedCatalogNull) ||
    (await doesScopeIncludeMainBranch(dbClient, instituteId, scope.branchIds));

  params.push(scope.branchIds);
  const idx = params.length;
  return includeNull
    ? ` AND (${columnExpr} = ANY($${idx}::uuid[]) OR ${columnExpr} IS NULL)`
    : ` AND ${columnExpr} = ANY($${idx}::uuid[])`;
};

export const buildBatchScopeCondition = (
  scope: UserScope,
  columnExpr: string,
  params: unknown[],
  options?: { courseColumnExpr?: string; enrollmentStudentIdExpr?: string },
): string => {
  if (!scope.isBatchRestricted) return '';
  if (scope.batchIds.length === 0) return ' AND FALSE';
  params.push(scope.batchIds);
  const idx = params.length;

  const extraMatches: string[] = [];
  if (options?.enrollmentStudentIdExpr) {
    extraMatches.push(
      `EXISTS (
        SELECT 1 FROM public.student_enrollments se_bscope
        WHERE se_bscope.student_id = ${options.enrollmentStudentIdExpr}
          AND LOWER(COALESCE(se_bscope.status, 'active')) = 'active'
          AND se_bscope.batch_id = ANY($${idx}::uuid[])
      )`,
    );
  }
  if (options?.courseColumnExpr) {
    extraMatches.push(
      `(${columnExpr} IS NULL AND ${options.courseColumnExpr} IN (
        SELECT DISTINCT b_cscope.course_id
        FROM public.batches b_cscope
        WHERE b_cscope.id = ANY($${idx}::uuid[]) AND b_cscope.course_id IS NOT NULL
      ))`,
    );
  }

  if (extraMatches.length === 0) {
    return ` AND ${columnExpr} = ANY($${idx}::uuid[])`;
  }
  return ` AND (${columnExpr} = ANY($${idx}::uuid[]) OR ${extraMatches.join(' OR ')})`;
};

/**
 * Builds an AND SQL predicate enforcing direct course assignment scoping.
 * Records without a course (course_id IS NULL) are hidden from course-restricted users unless allowNull is true.
 */
export const buildCourseDirectScopeCondition = (
  scope: UserScope,
  courseIdExpr: string,
  params: unknown[],
  options?: { allowNull?: boolean; enrollmentStudentIdExpr?: string },
): string => {
  if (!scope.isCourseRestricted) return '';
  if (scope.courseIds.length === 0) return ' AND FALSE';

  params.push(scope.courseIds);
  const idx = params.length;

  const clauses: string[] = [`${courseIdExpr} = ANY($${idx}::uuid[])`];
  if (options?.allowNull) {
    clauses.push(`${courseIdExpr} IS NULL`);
  }
  if (options?.enrollmentStudentIdExpr) {
    clauses.push(
      `EXISTS (
        SELECT 1 FROM public.student_enrollments se_cscope
        WHERE se_cscope.student_id = ${options.enrollmentStudentIdExpr}
          AND LOWER(COALESCE(se_cscope.status, 'active')) = 'active'
          AND se_cscope.course_id = ANY($${idx}::uuid[])
      )`,
    );
  }
  return ` AND (${clauses.join(' OR ')})`;
};

/**
 * Builds an AND SQL predicate restricting courses to the user's branch, course & batch scope.
 * When multiple restrictions apply, all active restrictions must pass.
 */
export const buildCourseScopeCondition = async (
  dbClient: Pool | PoolClient,
  instituteId: string,
  scope: UserScope,
  courseIdExpr: string,
  courseBranchExpr: string,
  params: unknown[],
): Promise<string> => {
  let sql = await buildBranchScopeCondition(dbClient, instituteId, scope, courseBranchExpr, params, {
    allowSharedCatalogNull: true,
  });

  if (scope.isCourseRestricted) {
    if (scope.courseIds.length === 0) return `${sql} AND FALSE`;
    params.push(scope.courseIds);
    const cIdx = params.length;
    sql += ` AND ${courseIdExpr} = ANY($${cIdx}::uuid[])`;
  } else if (scope.isBatchRestricted) {
    if (scope.batchIds.length === 0) return `${sql} AND FALSE`;

    let batchBranchSql = '';
    if (scope.isBranchRestricted) {
      if (scope.branchIds.length === 0) return `${sql} AND FALSE`;
      const includeMain = await doesScopeIncludeMainBranch(dbClient, instituteId, scope.branchIds);
      params.push(scope.branchIds);
      const brIdx = params.length;
      batchBranchSql = includeMain
        ? ` AND (b_sc.branch_id = ANY($${brIdx}::uuid[]) OR b_sc.branch_id IS NULL)`
        : ` AND b_sc.branch_id = ANY($${brIdx}::uuid[])`;
    }

    params.push(instituteId, scope.batchIds);
    const instIdx = params.length - 1;
    const btIdx = params.length;
    sql += ` AND EXISTS (
      SELECT 1 FROM public.batches b_sc
      WHERE b_sc.course_id = ${courseIdExpr}
        AND b_sc.institute_id = $${instIdx}::uuid
        AND b_sc.id = ANY($${btIdx}::uuid[])
        ${batchBranchSql}
    )`;
  }

  return sql;
};

/**
 * Builds an AND SQL predicate restricting subjects to the user's branch & batch scope.
 * When batch-restricted, only subjects mapped to courses of scope.batchIds or listed in b.subject_ids are visible.
 */
export const buildSubjectScopeCondition = async (
  dbClient: Pool | PoolClient,
  instituteId: string,
  scope: UserScope,
  subjectIdExpr: string,
  params: unknown[],
): Promise<string> => {
  let sql = '';

  if (scope.isCourseRestricted) {
    if (scope.courseIds.length === 0) return `${sql} AND FALSE`;
    params.push(instituteId, scope.courseIds);
    const instCIdx = params.length - 1;
    const cIdx = params.length;
    sql += ` AND (
      EXISTS (
        SELECT 1
        FROM public.course_subjects cs_cr
        WHERE cs_cr.subject_id = ${subjectIdExpr}
          AND cs_cr.course_id = ANY($${cIdx}::uuid[])
      )
      OR EXISTS (
        SELECT 1
        FROM public.batches b_cr
        WHERE b_cr.institute_id = $${instCIdx}::uuid
          AND b_cr.course_id = ANY($${cIdx}::uuid[])
          AND ${subjectIdExpr} = ANY(COALESCE(b_cr.subject_ids, '{}'::uuid[]))
      )
    )`;
  }

  if (scope.isBatchRestricted) {
    if (scope.batchIds.length === 0) return `${sql} AND FALSE`;

    let batchBranchSql = '';
    if (scope.isBranchRestricted) {
      if (scope.branchIds.length === 0) return `${sql} AND FALSE`;
      const includeMain = await doesScopeIncludeMainBranch(dbClient, instituteId, scope.branchIds);
      params.push(scope.branchIds);
      const brIdx = params.length;
      batchBranchSql = includeMain
        ? ` AND (b_sc.branch_id = ANY($${brIdx}::uuid[]) OR b_sc.branch_id IS NULL)`
        : ` AND b_sc.branch_id = ANY($${brIdx}::uuid[])`;
    }

    params.push(instituteId, scope.batchIds);
    const instIdx = params.length - 1;
    const btIdx = params.length;
    sql += ` AND (
      EXISTS (
        SELECT 1
        FROM public.course_subjects cs_sc
        JOIN public.batches b_sc
          ON b_sc.course_id = cs_sc.course_id
         AND b_sc.institute_id = $${instIdx}::uuid
        WHERE cs_sc.subject_id = ${subjectIdExpr}
          AND b_sc.id = ANY($${btIdx}::uuid[])
          ${batchBranchSql}
      )
      OR EXISTS (
        SELECT 1
        FROM public.batches b_sc
        WHERE b_sc.institute_id = $${instIdx}::uuid
          AND b_sc.id = ANY($${btIdx}::uuid[])
          ${batchBranchSql}
          AND ${subjectIdExpr} = ANY(COALESCE(b_sc.subject_ids, '{}'::uuid[]))
      )
    )`;
  }

  return sql;
};

/**
 * Verifies whether the current scoped user may access/modify a specific entity belonging to (branchId, batchId).
 */
export const canAccessScopedRecord = async (
  dbClient: Pool | PoolClient,
  instituteId: string,
  scope: UserScope,
  recordBranchId: string | null | undefined,
  recordBatchId?: string | null | undefined,
  options?: { allowSharedCatalogNull?: boolean; recordCourseId?: string | null | undefined },
): Promise<boolean> => {
  if (scope.isBranchRestricted) {
    if (scope.branchIds.length === 0) return false;
    if (recordBranchId) {
      if (!scope.branchIds.includes(recordBranchId)) return false;
    } else if (!options?.allowSharedCatalogNull) {
      const includesMain = await doesScopeIncludeMainBranch(dbClient, instituteId, scope.branchIds);
      if (!includesMain) return false;
    }
  }
  if (scope.isCourseRestricted) {
    if (scope.courseIds.length === 0) return false;
    if (options?.recordCourseId) {
      if (!scope.courseIds.includes(options.recordCourseId)) return false;
    } else if (recordBatchId) {
      const res = await dbClient.query<{ ok: boolean }>(
        `SELECT EXISTS (
           SELECT 1 FROM public.batches
           WHERE institute_id = $1::uuid AND id = $2::uuid AND course_id = ANY($3::uuid[])
         ) AS ok`,
        [instituteId, recordBatchId, scope.courseIds],
      );
      if (!res.rows[0]?.ok) return false;
    } else {
      return false;
    }
  }
  if (scope.isBatchRestricted) {
    if (scope.batchIds.length === 0) return false;
    if (recordBatchId) {
      if (!scope.batchIds.includes(recordBatchId)) return false;
    } else if (options?.recordCourseId) {
      const res = await dbClient.query<{ ok: boolean }>(
        `SELECT EXISTS (
           SELECT 1 FROM public.batches
           WHERE institute_id = $1::uuid AND id = ANY($2::uuid[]) AND course_id = $3::uuid
         ) AS ok`,
        [instituteId, scope.batchIds, options.recordCourseId],
      );
      if (!res.rows[0]?.ok) return false;
    } else {
      return false;
    }
  }
  return true;
};
