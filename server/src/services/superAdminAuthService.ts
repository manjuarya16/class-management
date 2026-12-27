import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { Request, Response } from 'express';
import pino from 'pino';
import pool from '@src/db/db';
import { getJwtSecret } from '@src/passport/passport';
import { PLATFORM_PERMISSIONS } from '@src/constants/platformPermissions';

const logger = pino();

interface SuperAdminRow {
  id: string;
  email: string;
  name: string;
  phone: string | null;
  role_id: string;
  role_name?: string | null;
  password_hash: string;
  is_active?: boolean | string | number | null;
  permissions?: string[] | null;
}

const isDisabled = (active: SuperAdminRow['is_active']): boolean =>
  active === false ||
  active === 0 ||
  active === null ||
  (typeof active === 'string' && ['false', '0', 'suspended'].includes(active.toLowerCase()));

const superAdminAuthService = {
  login: async (req: Request, res: Response): Promise<void> => {
    const { email, password } = req.body as { email: string; password: string };
    const normalizedEmail = email.toLowerCase();
    const configuredEmail = process.env.SUPER_ADMIN_EMAIL;
    const configuredPasswordHash = process.env.SUPER_ADMIN_PASSWORD_HASH;

    try {
      let user: Omit<SuperAdminRow, 'password_hash'> | null = null;
      let passwordHash: string | null = null;

      if (
        configuredEmail &&
        configuredPasswordHash &&
        normalizedEmail === configuredEmail.toLowerCase()
      ) {
        let profile: { name: string; phone: string | null } | undefined;
        try {
          const [overrideResult, profileResult] = await Promise.all([
            pool.query<{ password_hash: string | null }>(
              'SELECT public.fn_platform_admin_profile_password_override($1::text) AS password_hash',
              [normalizedEmail]
            ),
            pool.query<{ name: string; phone: string | null }>(
              'SELECT name, phone FROM public.fn_platform_admin_profile_get($1::text)',
              [normalizedEmail]
            ),
          ]);
          passwordHash = overrideResult.rows[0]?.password_hash ?? configuredPasswordHash;
          profile = profileResult.rows[0];
        } catch (error: unknown) {
          logger.warn({ error }, 'Using configured root super admin credentials because profile lookup failed');
          passwordHash = configuredPasswordHash;
        }
        user = {
          id: 'root',
          email: configuredEmail,
          name: profile?.name ?? 'Root Super Admin',
          phone: profile?.phone ?? null,
          role_id: 'root',
          role_name: 'Super Admin',
          is_active: true,
          permissions: [...PLATFORM_PERMISSIONS],
        };
      } else {
        const result = await pool.query<SuperAdminRow>(
          'SELECT * FROM public.fn_platform_admin_auth_by_email($1::text)',
          [normalizedEmail]
        );
        const row = result.rows[0];

        if (row && !isDisabled(row.is_active)) {
          const { password_hash: storedPasswordHash, ...safeUser } = row;
          user = safeUser;
          passwordHash = storedPasswordHash;
        }
      }

      if (!user || !passwordHash || !(await bcrypt.compare(password, passwordHash))) {
        res.status(401).json({ success: false, message: 'Invalid email or password' });
        return;
      }

      if (user.id !== 'root') {
        await pool.query('SELECT public.fn_platform_admin_update_last_login($1::uuid)', [user.id]);
      }

      const superAdminUser = {
        ...user,
        permissions: user.permissions ?? [],
        is_platform_owner: user.id === 'root',
        is_super_admin: true,
      };
      const token = jwt.sign(superAdminUser, await getJwtSecret(), { expiresIn: '24h' });

      res.status(200).json({
        success: true,
        message: 'Super Admin login successful',
        token,
        user: superAdminUser,
      });
    } catch (error: unknown) {
      logger.error({ error }, 'Super admin login failed');
      res.status(500).json({ success: false, message: 'Unable to sign in right now' });
    }
  },
};

export default superAdminAuthService;
