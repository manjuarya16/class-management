import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { Request, Response } from 'express';
import pino from 'pino';
import pool from '@src/db/db';
import { getJwtSecret } from '@src/passport/passport';
import { getUserAssignedRoles, resolveTenantPermissions } from '@src/services/permissionHelper';
import { hasStaffAllocations } from '@src/utils/staffTeacherScopeHelper';

const logger = pino();

interface TenantUserRow {
  user_id: string;
  institute_id: string;
  institute_slug: string;
  institute_name: string;
  email: string;
  name: string;
  password_hash: string;
  role_id: string | number;
  assigned_role_id: string | null;
  role_name: string;
  user_status: string;
  institute_status: string;
  branch_access_scope?: string;
  branch_ids?: any;
  batch_access_scope?: string;
  batch_ids?: any;
  course_access_scope?: string;
}

const authService = {
  login: async (req: Request, res: Response): Promise<void> => {
    const { username, password, slug } = req.body as {
      username: string;
      password: string;
      slug?: string;
    };

    try {
      const lookupResult = await pool.query<TenantUserRow>(
        `SELECT * FROM public.fn_auth_login_user_lookup($1::text, $2::text)`,
        [username.trim(), typeof slug === 'string' ? slug.trim().toLowerCase() : null],
      );
      const user = lookupResult.rows[0];

      if (!user) {
        res.status(401).json({ success: false, message: 'Invalid email or password' });
        return;
      }

      if (!(await bcrypt.compare(password, user.password_hash))) {
        res.status(401).json({ success: false, message: 'Invalid email or password' });
        return;
      }

      if (user.user_status !== 'active') {
        res.status(401).json({ success: false, message: 'Invalid email or password' });
        return;
      }

      if (user.institute_status !== 'active') {
        res.status(403).json({
          success: false,
          message: 'This institution is not active.',
        });
        return;
      }

      let branchIds: string[] = [];
      if (Array.isArray(user.branch_ids)) {
        branchIds = user.branch_ids;
      } else if (typeof user.branch_ids === 'string') {
        try {
          const parsed = JSON.parse(user.branch_ids);
          if (Array.isArray(parsed)) branchIds = parsed;
        } catch { }
      }

      let batchIds: string[] = [];
      if (Array.isArray(user.batch_ids)) {
        batchIds = user.batch_ids;
      } else if (typeof user.batch_ids === 'string') {
        try {
          const parsed = JSON.parse(user.batch_ids);
          if (Array.isArray(parsed)) batchIds = parsed;
        } catch { }
      }

      const branchScope = user.branch_access_scope || 'all';
      const batchScope = user.batch_access_scope || 'all';
      const courseScope = user.course_access_scope || 'all';
      const userCoursesRes = await pool.query<{ course_id: string }>(
        `SELECT * FROM public.fn_auth_login_course_ids($1::uuid, $2::uuid)`,
        [user.user_id, user.institute_id],
      );
      const courseIds = userCoursesRes.rows.map((r) => r.course_id);
      const staffProfileRes = await pool.query<{
        staff_type: string | null;
        designation: string | null;
      }>(
        `SELECT * FROM public.fn_auth_login_staff_profile($1::uuid, $2::uuid)`,
        [user.user_id, user.institute_id],
      );
      const staffProfile = staffProfileRes.rows[0];
      const assignedRoles = await getUserAssignedRoles(
        pool,
        user.institute_id,
        user.user_id,
        user.role_name,
      );
      const activeRole = assignedRoles.find((r) => r.is_primary) || assignedRoles[0];
      const activeRoleName = activeRole?.name || user.role_name;
      const resolvedPerms = await resolveTenantPermissions(
        user.institute_id,
        user.user_id,
        activeRoleName,
      );
      const userHasStaffAllocations = await hasStaffAllocations(pool, user.institute_id, user.user_id);
      const loginSessionId = crypto.randomUUID();

      const token = jwt.sign(
        {
          id: user.user_id,
          email: user.email,
          name: user.name,
          role_id: user.role_id,
          active_role_id: activeRole?.id,
          role_name: activeRoleName,
          login_session_id: loginSessionId,
          staff_type: staffProfile?.staff_type,
          designation: staffProfile?.designation,
          institute_id: user.institute_id,
          institute_slug: user.institute_slug,
          institute_name: user.institute_name,
          branch_access_scope: branchScope,
          branch_ids: branchIds,
          batch_access_scope: batchScope,
          batch_ids: batchIds,
          is_full_admin: resolvedPerms.isFullAdmin,
        },
        await getJwtSecret()
      );

      void pool
        .query('SELECT public.fn_institute_user_update_last_login($1::uuid)', [user.user_id])
        .catch((error: unknown) => logger.error({ error }, 'Could not update last login'));

      void pool
        .query(
          `SELECT public.fn_auth_record_login($1::uuid, $2::text, $3::text, $4::uuid)`,
          [user.institute_id, user.name, user.email, loginSessionId],
        )
        .catch((error: unknown) => logger.warn({ error }, 'Could not record login history'));

      res.status(200).json({
        success: true,
        message: 'Login successful',
        token,
        user: {
          id: user.user_id,
          name: user.name,
          email: user.email,
          role_id: user.role_id,
          active_role_id: activeRole?.id,
          role_name: activeRoleName,
          assigned_roles: assignedRoles,
          staff_type: staffProfile?.staff_type,
          designation: staffProfile?.designation,
          institute_id: user.institute_id,
          institute_slug: user.institute_slug,
          institute_name: user.institute_name,
          branch_access_scope: branchScope,
          branch_ids: branchIds,
          batch_access_scope: batchScope,
          batch_ids: batchIds,
          course_access_scope: courseScope,
          course_ids: courseIds,
          is_full_admin: resolvedPerms.isFullAdmin,
          has_staff_allocations: userHasStaffAllocations,
          permissions: resolvedPerms.permissions,
        },
      });
    } catch (error: unknown) {
      logger.error({ error }, 'Tenant login failed');
      res.status(500).json({ success: false, message: 'Unable to sign in right now' });
    }
  },

  me: async (req: Request, res: Response): Promise<void> => {
    const user = req.user as Record<string, unknown> | undefined;
    if (!user) {
      res.status(401).json({ success: false, message: 'Authentication required' });
      return;
    }
    res.status(200).json({
      success: true,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role_id: user.role_id,
        active_role_id: user.active_role_id,
        role_name: user.role_name,
        assigned_roles: Array.isArray(user.assigned_roles) ? user.assigned_roles : [],
        staff_type: user.staff_type,
        designation: user.designation,
        institute_id: user.institute_id,
        institute_slug: user.institute_slug,
        institute_name: user.institute_name,
        branch_access_scope: user.branch_access_scope || 'all',
        branch_ids: Array.isArray(user.branch_ids) ? user.branch_ids : [],
        batch_access_scope: user.batch_access_scope || 'all',
        batch_ids: Array.isArray(user.batch_ids) ? user.batch_ids : [],
        course_access_scope: user.course_access_scope || 'all',
        course_ids: Array.isArray(user.course_ids) ? user.course_ids : [],
        is_full_admin: Boolean(user.is_full_admin),
        has_staff_allocations: Boolean(user.has_staff_allocations),
        permissions: user.permissions || {},
      },
    });
  },

  switchRole: async (req: Request, res: Response): Promise<void> => {
    const user = req.user as Record<string, any> | undefined;
    const userId = typeof user?.id === 'string' ? user.id : '';
    const instituteId = typeof user?.institute_id === 'string' ? user.institute_id : '';
    if (!userId || !instituteId || userId === instituteId) {
      res.status(403).json({ success: false, message: 'Role switching is only available for tenant staff users.' });
      return;
    }

    const { role_id, role_name } = (req.body || {}) as { role_id?: string; role_name?: string };
    const cleanRoleId = typeof role_id === 'string' ? role_id.trim() : '';
    const cleanRoleName = typeof role_name === 'string' ? role_name.trim() : '';
    if (!cleanRoleId && !cleanRoleName) {
      res.status(400).json({ success: false, message: 'Target role_id or role_name is required.' });
      return;
    }

    try {
      const userRes = await pool.query<{
        role_name: string;
        status: string;
        is_active: boolean | null;
      }>(
        `SELECT * FROM public.fn_auth_switch_role_user($1::uuid, $2::uuid)`,
        [userId, instituteId],
      );
      const dbUser = userRes.rows[0];
      if (!dbUser || dbUser.status !== 'active' || dbUser.is_active === false) {
        res.status(401).json({ success: false, message: 'User account is inactive.' });
        return;
      }

      const assignedRoles = await getUserAssignedRoles(pool, instituteId, userId, dbUser.role_name);
      const targetRole = assignedRoles.find(
        (r) =>
          (cleanRoleId && r.id === cleanRoleId) ||
          (cleanRoleName && r.name.trim().toLowerCase() === cleanRoleName.toLowerCase()),
      );
      if (!targetRole) {
        res.status(403).json({ success: false, message: 'The selected role is not assigned to your account.' });
        return;
      }

      const resolvedPerms = await resolveTenantPermissions(instituteId, userId, targetRole.name);
      const token = jwt.sign(
        {
          id: userId,
          email: user?.email,
          name: user?.name,
          role_id: user?.role_id,
          active_role_id: targetRole.id,
          role_name: targetRole.name,
          staff_type: user?.staff_type,
          designation: user?.designation,
          institute_id: instituteId,
          institute_slug: user?.institute_slug,
          institute_name: user?.institute_name,
          branch_access_scope: user?.branch_access_scope || 'all',
          branch_ids: user?.branch_ids || [],
          batch_access_scope: user?.batch_access_scope || 'all',
          batch_ids: user?.batch_ids || [],
          is_full_admin: resolvedPerms.isFullAdmin,
        },
        await getJwtSecret(),
      );

      res.status(200).json({
        success: true,
        message: `Switched active role to ${targetRole.name}`,
        token,
        user: {
          ...user,
          active_role_id: targetRole.id,
          role_name: targetRole.name,
          assigned_roles: assignedRoles,
          is_full_admin: resolvedPerms.isFullAdmin,
          permissions: resolvedPerms.permissions,
        },
      });
    } catch (error: unknown) {
      logger.error({ error, userId, instituteId }, 'Failed to switch active role');
      res.status(500).json({ success: false, message: 'Unable to switch role right now' });
    }
  },

  logout: async (req: Request, res: Response): Promise<void> => {
    const reqUser = req.user as { institute_id?: string; email?: string; login_session_id?: string } | undefined;
    const instituteId = reqUser?.institute_id;
    const email = reqUser?.email;
    let sessionId = reqUser?.login_session_id;

    if (!sessionId) {
      const authHeader = req.headers?.authorization;
      const bearerToken = typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : '';
      if (bearerToken) {
        const decoded = jwt.decode(bearerToken) as { login_session_id?: string } | null;
        if (decoded?.login_session_id) sessionId = decoded.login_session_id;
      }
    }

    if (instituteId && email) {
      try {
      } catch (error: unknown) {
        logger.warn({ error }, 'Could not prepare logout database functions');
      }
      if (sessionId) {
        await pool
          .query<{ fn_auth_record_logout_by_session: boolean }>(
            `SELECT public.fn_auth_record_logout_by_session($1::uuid, $2::uuid)`,
            [instituteId, sessionId],
          )
          .catch((error: unknown) => logger.warn({ error }, 'Could not record logout time by session'));
      } else {
        await pool
          .query<{ fn_auth_record_latest_logout: boolean }>(
            `SELECT public.fn_auth_record_latest_logout($1::uuid, $2::text)`,
            [instituteId, email],
          )
          .catch((error: unknown) => logger.warn({ error }, 'Could not record logout time'));
      }
    }

    res.status(200).json({ success: true, message: 'Logged out successfully' });
  },
};

export default authService;
