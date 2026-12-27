"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.canAccessScopedRecord = exports.buildSubjectScopeCondition = exports.buildCourseScopeCondition = exports.buildCourseDirectScopeCondition = exports.buildBatchScopeCondition = exports.buildBranchScopeCondition = exports.getUserScope = exports.isUserScopeRestricted = void 0;
const ensureBranchSchema_1 = require("@src/db/ensureBranchSchema");
const isUserScopeRestricted = (req) => {
    const s = (0, exports.getUserScope)(req);
    return s.isBranchRestricted || s.isCourseRestricted || s.isBatchRestricted;
};
exports.isUserScopeRestricted = isUserScopeRestricted;
const parseIdList = (raw) => {
    if (Array.isArray(raw)) {
        return raw.filter((v) => typeof v === 'string' && v.trim().length > 0);
    }
    if (typeof raw === 'string') {
        try {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
                return parsed.filter((v) => typeof v === 'string' && v.trim().length > 0);
            }
        }
        catch { }
    }
    return [];
};
const getUserScope = (req) => {
    const user = req.user;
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
    if (user.is_full_admin === true ||
        user.is_super_admin === true ||
        roleName.includes('super_admin') ||
        roleName.includes('super admin')) {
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
exports.getUserScope = getUserScope;
/**
 * Builds an AND SQL predicate enforcing strict branch scoping.
 * Legacy rows with NULL branch_id are only visible to Main Campus assignees (or full-scope admins),
 * UNLESS allowSharedCatalogNull is true (for catalog items like Courses / Subjects / Classes).
 */
const buildBranchScopeCondition = async (dbClient, instituteId, scope, columnExpr, params, options) => {
    if (!scope.isBranchRestricted)
        return '';
    if (scope.branchIds.length === 0)
        return ' AND FALSE';
    const includeNull = Boolean(options?.allowSharedCatalogNull) ||
        (await (0, ensureBranchSchema_1.doesScopeIncludeMainBranch)(dbClient, instituteId, scope.branchIds));
    params.push(scope.branchIds);
    const idx = params.length;
    return includeNull
        ? ` AND (${columnExpr} = ANY($${idx}::uuid[]) OR ${columnExpr} IS NULL)`
        : ` AND ${columnExpr} = ANY($${idx}::uuid[])`;
};
exports.buildBranchScopeCondition = buildBranchScopeCondition;
const buildBatchScopeCondition = (scope, columnExpr, params, options) => {
    if (!scope.isBatchRestricted)
        return '';
    if (scope.batchIds.length === 0)
        return ' AND FALSE';
    params.push(scope.batchIds);
    const idx = params.length;
    const extraMatches = [];
    if (options?.enrollmentStudentIdExpr) {
        extraMatches.push(`EXISTS (
        SELECT 1 FROM public.student_enrollments se_bscope
        WHERE se_bscope.student_id = ${options.enrollmentStudentIdExpr}
          AND LOWER(COALESCE(se_bscope.status, 'active')) = 'active'
          AND se_bscope.batch_id = ANY($${idx}::uuid[])
      )`);
    }
    if (options?.courseColumnExpr) {
        extraMatches.push(`(${columnExpr} IS NULL AND ${options.courseColumnExpr} IN (
        SELECT DISTINCT b_cscope.course_id
        FROM public.batches b_cscope
        WHERE b_cscope.id = ANY($${idx}::uuid[]) AND b_cscope.course_id IS NOT NULL
      ))`);
    }
    if (extraMatches.length === 0) {
        return ` AND ${columnExpr} = ANY($${idx}::uuid[])`;
    }
    return ` AND (${columnExpr} = ANY($${idx}::uuid[]) OR ${extraMatches.join(' OR ')})`;
};
exports.buildBatchScopeCondition = buildBatchScopeCondition;
/**
 * Builds an AND SQL predicate enforcing direct course assignment scoping.
 * Records without a course (course_id IS NULL) are hidden from course-restricted users unless allowNull is true.
 */
const buildCourseDirectScopeCondition = (scope, courseIdExpr, params, options) => {
    if (!scope.isCourseRestricted)
        return '';
    if (scope.courseIds.length === 0)
        return ' AND FALSE';
    params.push(scope.courseIds);
    const idx = params.length;
    const clauses = [`${courseIdExpr} = ANY($${idx}::uuid[])`];
    if (options?.allowNull) {
        clauses.push(`${courseIdExpr} IS NULL`);
    }
    if (options?.enrollmentStudentIdExpr) {
        clauses.push(`EXISTS (
        SELECT 1 FROM public.student_enrollments se_cscope
        WHERE se_cscope.student_id = ${options.enrollmentStudentIdExpr}
          AND LOWER(COALESCE(se_cscope.status, 'active')) = 'active'
          AND se_cscope.course_id = ANY($${idx}::uuid[])
      )`);
    }
    return ` AND (${clauses.join(' OR ')})`;
};
exports.buildCourseDirectScopeCondition = buildCourseDirectScopeCondition;
/**
 * Builds an AND SQL predicate restricting courses to the user's branch, course & batch scope.
 * When multiple restrictions apply, all active restrictions must pass.
 */
const buildCourseScopeCondition = async (dbClient, instituteId, scope, courseIdExpr, courseBranchExpr, params) => {
    let sql = await (0, exports.buildBranchScopeCondition)(dbClient, instituteId, scope, courseBranchExpr, params, {
        allowSharedCatalogNull: true,
    });
    if (scope.isCourseRestricted) {
        if (scope.courseIds.length === 0)
            return `${sql} AND FALSE`;
        params.push(scope.courseIds);
        const cIdx = params.length;
        sql += ` AND ${courseIdExpr} = ANY($${cIdx}::uuid[])`;
    }
    else if (scope.isBatchRestricted) {
        if (scope.batchIds.length === 0)
            return `${sql} AND FALSE`;
        let batchBranchSql = '';
        if (scope.isBranchRestricted) {
            if (scope.branchIds.length === 0)
                return `${sql} AND FALSE`;
            const includeMain = await (0, ensureBranchSchema_1.doesScopeIncludeMainBranch)(dbClient, instituteId, scope.branchIds);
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
exports.buildCourseScopeCondition = buildCourseScopeCondition;
/**
 * Builds an AND SQL predicate restricting subjects to the user's branch & batch scope.
 * When batch-restricted, only subjects mapped to courses of scope.batchIds or listed in b.subject_ids are visible.
 */
const buildSubjectScopeCondition = async (dbClient, instituteId, scope, subjectIdExpr, params) => {
    let sql = '';
    if (scope.isCourseRestricted) {
        if (scope.courseIds.length === 0)
            return `${sql} AND FALSE`;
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
        if (scope.batchIds.length === 0)
            return `${sql} AND FALSE`;
        let batchBranchSql = '';
        if (scope.isBranchRestricted) {
            if (scope.branchIds.length === 0)
                return `${sql} AND FALSE`;
            const includeMain = await (0, ensureBranchSchema_1.doesScopeIncludeMainBranch)(dbClient, instituteId, scope.branchIds);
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
exports.buildSubjectScopeCondition = buildSubjectScopeCondition;
/**
 * Verifies whether the current scoped user may access/modify a specific entity belonging to (branchId, batchId).
 */
const canAccessScopedRecord = async (dbClient, instituteId, scope, recordBranchId, recordBatchId, options) => {
    if (scope.isBranchRestricted) {
        if (scope.branchIds.length === 0)
            return false;
        if (recordBranchId) {
            if (!scope.branchIds.includes(recordBranchId))
                return false;
        }
        else if (!options?.allowSharedCatalogNull) {
            const includesMain = await (0, ensureBranchSchema_1.doesScopeIncludeMainBranch)(dbClient, instituteId, scope.branchIds);
            if (!includesMain)
                return false;
        }
    }
    if (scope.isCourseRestricted) {
        if (scope.courseIds.length === 0)
            return false;
        if (options?.recordCourseId) {
            if (!scope.courseIds.includes(options.recordCourseId))
                return false;
        }
        else if (recordBatchId) {
            const res = await dbClient.query(`SELECT EXISTS (
           SELECT 1 FROM public.batches
           WHERE institute_id = $1::uuid AND id = $2::uuid AND course_id = ANY($3::uuid[])
         ) AS ok`, [instituteId, recordBatchId, scope.courseIds]);
            if (!res.rows[0]?.ok)
                return false;
        }
        else {
            return false;
        }
    }
    if (scope.isBatchRestricted) {
        if (scope.batchIds.length === 0)
            return false;
        if (recordBatchId) {
            if (!scope.batchIds.includes(recordBatchId))
                return false;
        }
        else if (options?.recordCourseId) {
            const res = await dbClient.query(`SELECT EXISTS (
           SELECT 1 FROM public.batches
           WHERE institute_id = $1::uuid AND id = ANY($2::uuid[]) AND course_id = $3::uuid
         ) AS ok`, [instituteId, scope.batchIds, options.recordCourseId]);
            if (!res.rows[0]?.ok)
                return false;
        }
        else {
            return false;
        }
    }
    return true;
};
exports.canAccessScopedRecord = canAccessScopedRecord;
//# sourceMappingURL=userScope.js.map