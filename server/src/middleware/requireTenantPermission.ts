import type { NextFunction, Request, Response } from 'express';
import pool from '@src/db/db';
import {
  isFullAdminRole,
  type PermissionAction,
  type TenantPermissionMatrix,
} from '@src/services/permissionHelper';
import {
  buildCourseScopeCondition,
  buildSubjectScopeCondition,
  canAccessScopedRecord,
  getUserScope,
} from '@src/utils/userScope';

export type PermissionRule = [string, PermissionAction];

type AuthenticatedTenantUser = {
  id?: unknown;
  institute_id?: unknown;
  role_name?: unknown;
  is_full_admin?: boolean;
  permissions?: TenantPermissionMatrix;
};

const checkRule = (
  permissions: TenantPermissionMatrix | undefined,
  moduleKey: string,
  action: PermissionAction,
): boolean => {
  const entry = permissions?.[moduleKey];
  if (!entry) return false;
  return Boolean(entry[action]);
};

export const requireAnyPermission =
  (rules: PermissionRule[]) =>
  (req: Request, res: Response, next: NextFunction): void => {
    const user = req.user as AuthenticatedTenantUser | undefined;
    if (!user) {
      res.status(401).json({ success: false, message: 'Authentication required' });
      return;
    }

    if (
      user.is_full_admin === true ||
      isFullAdminRole(user.role_name, user.id, user.institute_id)
    ) {
      next();
      return;
    }

    const allowed = rules.some(([mod, act]) => checkRule(user.permissions, mod, act));
    if (allowed) {
      next();
      return;
    }

    const firstRule = rules[0];
    const label = firstRule ? `${firstRule[0]} (${firstRule[1].replace('can_', '')})` : 'this resource';
    res.status(403).json({
      success: false,
      message: `Permission denied: your role does not allow ${label} access.`,
    });
  };

export const requirePermission = (moduleKey: string | string[], action: PermissionAction) => {
  const keys = Array.isArray(moduleKey) ? moduleKey : [moduleKey];
  return requireAnyPermission(keys.map((key) => [key, action]));
};

export type ScopedEntityType =
  | 'application'
  | 'enquiry'
  | 'student'
  | 'payment'
  | 'adjustment'
  | 'batch'
  | 'course'
  | 'subject'
  | 'exam';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const requireRecordScope =
  (entity: ScopedEntityType, paramName = 'id') =>
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const scope = getUserScope(req);
    if (!scope.isBranchRestricted && !scope.isBatchRestricted && !scope.isCourseRestricted) {
      next();
      return;
    }

    const user = req.user as AuthenticatedTenantUser | undefined;
    const instituteId = typeof user?.institute_id === 'string' ? user.institute_id : '';
    const recordId = String(req.params[paramName] || '').trim();
    if (!instituteId || !UUID_REGEX.test(recordId)) {
      next();
      return;
    }

    try {
      if (entity === 'course') {
        const cParams: unknown[] = [instituteId, recordId];
        const cSql = await buildCourseScopeCondition(pool, instituteId, scope, 'c.id', 'c.branch_id', cParams);
        const existsRes = await pool.query(
          `SELECT 1 FROM public.courses c WHERE c.id = $2::uuid AND c.institute_id = $1::uuid LIMIT 1`,
          [instituteId, recordId],
        );
        if (existsRes.rows.length === 0) {
          next();
          return;
        }
        const scopedRes = await pool.query(
          `SELECT 1 FROM public.courses c WHERE c.institute_id = $1::uuid AND c.id = $2::uuid ${cSql} LIMIT 1`,
          cParams,
        );
        if (scopedRes.rows.length === 0) {
          res.status(403).json({
            success: false,
            message: 'Permission denied: this course belongs to another branch or batch outside your assigned scope.',
          });
          return;
        }
        next();
        return;
      }

      if (entity === 'subject') {
        const sParams: unknown[] = [instituteId, recordId];
        const sSql = await buildSubjectScopeCondition(pool, instituteId, scope, 's.id', sParams);
        const existsRes = await pool.query(
          `SELECT 1 FROM public.subjects s WHERE s.id = $2::uuid AND s.institute_id = $1::uuid LIMIT 1`,
          [instituteId, recordId],
        );
        if (existsRes.rows.length === 0) {
          next();
          return;
        }
        const scopedRes = await pool.query(
          `SELECT 1 FROM public.subjects s WHERE s.institute_id = $1::uuid AND s.id = $2::uuid ${sSql} LIMIT 1`,
          sParams,
        );
        if (scopedRes.rows.length === 0) {
          res.status(403).json({
            success: false,
            message: 'Permission denied: this subject belongs to another branch or batch outside your assigned scope.',
          });
          return;
        }
        next();
        return;
      }

      let row: {
        branch_id: string | null;
        batch_id: string | null;
        course_id?: string | null;
        student_uuid?: string | null;
      } | undefined;

      switch (entity) {
        case 'application': {
          const r = await pool.query<{ branch_id: string | null; batch_id: string | null; course_id: string | null }>(
            `SELECT branch_id, batch_id, course_id FROM public.applications WHERE id = $1::uuid AND institute_id = $2::uuid LIMIT 1`,
            [recordId, instituteId],
          );
          row = r.rows[0];
          break;
        }
        case 'enquiry': {
          const r = await pool.query<{ branch_id: string | null; batch_id: string | null; course_id: string | null }>(
            `SELECT branch_id, batch_id, course_id FROM public.enquiries WHERE id = $1::uuid AND institute_id = $2::uuid LIMIT 1`,
            [recordId, instituteId],
          );
          row = r.rows[0];
          break;
        }
        case 'student': {
          const r = await pool.query<{
            branch_id: string | null;
            batch_id: string | null;
            course_id: string | null;
            student_uuid: string | null;
          }>(
            `SELECT COALESCE(s.branch_id, a.branch_id) AS branch_id,
                    COALESCE(s.batch_id, a.batch_id) AS batch_id,
                    COALESCE(s.course_id, a.course_id) AS course_id,
                    s.id AS student_uuid
             FROM public.students s
             LEFT JOIN public.applications a ON a.id = s.application_id
             WHERE (s.id = $1::uuid OR s.application_id = $1::uuid) AND s.institute_id = $2::uuid
             LIMIT 1`,
            [recordId, instituteId],
          );
          row = r.rows[0];
          if (!row) {
            const appRes = await pool.query<{ branch_id: string | null; batch_id: string | null; course_id: string | null }>(
              `SELECT branch_id, batch_id, course_id FROM public.applications WHERE id = $1::uuid AND institute_id = $2::uuid LIMIT 1`,
              [recordId, instituteId],
            );
            row = appRes.rows[0];
          }
          break;
        }
        case 'payment': {
          const r = await pool.query<{
            branch_id: string | null;
            batch_id: string | null;
            course_id: string | null;
            student_uuid: string | null;
          }>(
            `SELECT COALESCE(s.branch_id, a.branch_id) AS branch_id,
                    COALESCE(s.batch_id, a.batch_id) AS batch_id,
                    COALESCE(p.course_id, a.course_id) AS course_id,
                    s.id AS student_uuid
             FROM public.payments p
             LEFT JOIN public.applications a ON a.id = p.application_id
             LEFT JOIN public.students s ON (p.student_id IS NOT NULL AND s.id = p.student_id)
                OR (p.student_id IS NULL AND s.application_id = p.application_id)
             WHERE p.id = $1::uuid AND p.institute_id = $2::uuid
             LIMIT 1`,
            [recordId, instituteId],
          );
          row = r.rows[0];
          break;
        }
        case 'adjustment': {
          const r = await pool.query<{
            branch_id: string | null;
            batch_id: string | null;
            course_id: string | null;
            student_uuid: string | null;
          }>(
            `SELECT COALESCE(s.branch_id, a.branch_id) AS branch_id,
                    COALESCE(s.batch_id, a.batch_id) AS batch_id,
                    a.course_id,
                    s.id AS student_uuid
             FROM public.fee_adjustments fa
             JOIN public.applications a ON a.id = fa.application_id
             LEFT JOIN public.students s ON s.application_id = a.id
             WHERE fa.id = $1::uuid AND fa.institute_id = $2::uuid
             LIMIT 1`,
            [recordId, instituteId],
          );
          row = r.rows[0];
          break;
        }
        case 'batch': {
          const r = await pool.query<{ branch_id: string | null; batch_id: string | null; course_id: string | null }>(
            `SELECT branch_id, id AS batch_id, course_id FROM public.batches WHERE id = $1::uuid AND institute_id = $2::uuid LIMIT 1`,
            [recordId, instituteId],
          );
          row = r.rows[0];
          break;
        }
        case 'exam': {
          const r = await pool.query<{ branch_id: string | null; batch_id: string | null; course_id: string | null }>(
            `SELECT COALESCE(e.branch_id, b.branch_id) AS branch_id, e.batch_id, e.course_id
             FROM public.student_exams e
             LEFT JOIN public.batches b ON b.id = e.batch_id
             WHERE e.id = $1::uuid AND e.institute_id = $2::uuid
             LIMIT 1`,
            [recordId, instituteId],
          );
          row = r.rows[0];
          break;
        }
      }

      if (!row) {
        next();
        return;
      }

      let allowed = await canAccessScopedRecord(pool, instituteId, scope, row.branch_id, row.batch_id, {
        recordCourseId: row.course_id,
      });

      if (!allowed && row.student_uuid && (entity === 'student' || entity === 'payment' || entity === 'adjustment')) {
        const enrRes = await pool.query<{
          eff_branch_id: string | null;
          batch_id: string | null;
          eff_course_id: string | null;
        }>(
          `SELECT COALESCE(se.branch_id, b.branch_id, st.branch_id) AS eff_branch_id,
                  se.batch_id,
                  COALESCE(se.course_id, b.course_id, st.course_id) AS eff_course_id
           FROM public.student_enrollments se
           JOIN public.students st ON st.id = se.student_id
           LEFT JOIN public.batches b ON b.id = se.batch_id
           WHERE se.student_id = $1::uuid AND se.institute_id = $2::uuid
             AND LOWER(COALESCE(se.status, 'active')) = 'active'`,
          [row.student_uuid, instituteId],
        );
        for (const enr of enrRes.rows) {
          if (
            await canAccessScopedRecord(pool, instituteId, scope, enr.eff_branch_id, enr.batch_id, {
              recordCourseId: enr.eff_course_id,
            })
          ) {
            allowed = true;
            break;
          }
        }
      }

      if (!allowed) {
        res.status(403).json({
          success: false,
          message: 'Permission denied: this record belongs to another branch or batch outside your assigned scope.',
        });
        return;
      }

      next();
    } catch (err) {
      next(err);
    }
  };
