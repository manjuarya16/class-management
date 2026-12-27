import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { Request, Response } from 'express';
import type { PoolClient } from 'pg';
import pino from 'pino';
import pool from '@src/db/db';
import { getJwtSecret } from '@src/passport/passport';
import { createPlatformNotification } from '@src/services/platformNotificationService';
import { ensureDefaultTeacherRole } from '@src/services/permissionHelper';

const logger = pino();

interface TrialTierRow {
  id: string;
  name: string;
  description: string | null;
  amount: string;
  currency: string;
  billing_interval: string;
  trial_days: number;
  features: unknown;
}

interface PublicPricingTierRow extends TrialTierRow {
  code: string;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

interface TrialSignupBody {
  institution_name: string;
  slug: string;
  institute_type: string;
  registration_no: string;
  organization_objective?: string;
  email: string;
  phone?: string;
  admin_name: string;
  admin_email: string;
  admin_password: string;
  pricing_tier_id: string;
}

interface CreatedInstitutionRow {
  institute_id: string;
  institute_slug: string;
  admin_user_id: string;
  institute_name: string;
  institute_type: string;
  admin_name: string;
  admin_email: string;
}

const listTrialTiers = async (_req: Request, res: Response): Promise<void> => {
  try {
    const result = await pool.query<TrialTierRow>(
      `SELECT id, name, description, amount::TEXT, currency, billing_interval, trial_days, features
       FROM public.platform_pricing_tiers
       WHERE is_active = true AND trial_days > 0
       ORDER BY sort_order, amount, name`
    );
    res.status(200).json({ success: true, data: result.rows });
  } catch (error: unknown) {
    logger.error({ error }, 'Public trial tier list failed');
    res.status(500).json({ success: false, message: 'Unable to load trial plans right now.' });
  }
};

const listPublicPricingTiers = async (_req: Request, res: Response): Promise<void> => {
  try {
    const result = await pool.query<PublicPricingTierRow>(
      `SELECT id, code, name, description, amount::TEXT, currency, billing_interval,
              features, is_active, sort_order, created_at, updated_at, trial_days
       FROM public.platform_pricing_tiers
       WHERE is_active = true
       ORDER BY sort_order, amount, name`
    );
    res.status(200).json({ success: true, data: result.rows });
  } catch (error: unknown) {
    logger.error({ error }, 'Public pricing tier list failed');
    res.status(500).json({ success: false, message: 'Unable to load pricing packages right now.' });
  }
};

const bookDemo = async (req: Request, res: Response): Promise<void> => {
  const { contact_name, organization_name, email, phone, message } = req.body as {
    contact_name: string;
    organization_name: string;
    email: string;
    phone?: string;
    message?: string;
  };
  try {
    const result = await pool.query<{ id: string }>(
      `INSERT INTO public.platform_demo_requests
         (contact_name, organization_name, email, phone, message)
       VALUES ($1, $2, LOWER($3), $4, $5)
       RETURNING id`,
      [contact_name, organization_name, email, phone || null, message || null]
    );
    const request = result.rows[0];
    if (!request) throw new Error('Demo request insert returned no result.');
    const notificationCreated = await createPlatformNotification({
      title: 'New demo request',
      message: `${organization_name} requested a demo.`,
      type: 'success',
    });
    res.status(201).json({
      success: true,
      message: notificationCreated
        ? 'Thanks! Your demo request has been received.'
        : 'Your demo request was received, but the platform notification could not be recorded.',
      data: { id: request.id },
    });
  } catch (error: unknown) {
    logger.error({ error }, 'Public demo request submission failed');
    res.status(500).json({ success: false, message: 'Unable to submit your demo request right now.' });
  }
};

const activateTrial = async (req: Request, res: Response): Promise<void> => {
  const body = req.body as TrialSignupBody;
  let connection: PoolClient | undefined;
  try {
    connection = await pool.connect();
    await connection.query('BEGIN');
    const tierResult = await connection.query<TrialTierRow>(
      `SELECT id, name, description, amount::TEXT, currency, billing_interval, trial_days, features
       FROM public.platform_pricing_tiers
       WHERE id = $1::uuid AND is_active = true AND trial_days > 0
       FOR SHARE`,
      [body.pricing_tier_id]
    );
    const tier = tierResult.rows[0];
    if (!tier) {
      await connection.query('ROLLBACK');
      res.status(400).json({
        success: false,
        message: 'Choose an active plan with a trial period.',
      });
      return;
    }

    const existingSlug = await connection.query(
      'SELECT 1 FROM public.institutes WHERE slug = $1 LIMIT 1',
      [body.slug]
    );
    if (existingSlug.rows.length > 0) {
      await connection.query('ROLLBACK');
      res.status(409).json({
        success: false,
        message: 'That institution slug is already in use.',
        errors: { slug: ['Choose a different institution slug.'] },
      });
      return;
    }

    const passwordHash = await bcrypt.hash(body.admin_password, 12);

    const institutionResult = await connection.query<CreatedInstitutionRow>(
      `SELECT * FROM public.fn_create_institute_with_admin_profile(
         $1::text, $2::text, $3::text, $4::text, $5::text, $6::text,
         $7::text, $8::text, $9::text, $10::text, $11::smallint, $12::text,
         $13::text, $14::text, $15::text, $16::jsonb, $17::jsonb, $18::jsonb,
         $19::jsonb, $20::jsonb, $21::jsonb, $22::text, $23::text, $24::text,
         $25::text
       )`,
      [
        body.institution_name,
        body.slug,
        body.institute_type,
        null,
        null,
        null,
        null,
        body.organization_objective || null,
        null,
        null,
        null,
        body.registration_no,
        body.email,
        body.phone || null,
        null,
        JSON.stringify({}),
        JSON.stringify([]),
        JSON.stringify([]),
        JSON.stringify([]),
        JSON.stringify({}),
        JSON.stringify([]),
        'active',
        body.admin_name,
        body.admin_email,
        passwordHash,
      ]
    );
    const institution = institutionResult.rows[0];
    if (!institution) throw new Error('Institution creation returned no result.');

    await connection.query(
      `UPDATE public.institute_users
       SET course_access_scope = 'all'
       WHERE id = $1::uuid AND institute_id = $2::uuid`,
      [institution.admin_user_id, institution.institute_id],
    );
    await ensureDefaultTeacherRole(connection, institution.institute_id);

    await connection.query(
      `INSERT INTO public.platform_subscriptions
         (institute_id, pricing_tier_id, status, starts_at, trial_ends_at)
       VALUES ($1::uuid, $2::uuid, 'trial', CURRENT_DATE, CURRENT_DATE + $3::integer)`,
      [institution.institute_id, tier.id, tier.trial_days]
    );

    const user = {
      id: institution.admin_user_id,
      name: institution.admin_name,
      email: institution.admin_email,
      role_id: 2,
      role_name: 'Institution Admin',
      institute_id: institution.institute_id,
      institute_slug: institution.institute_slug,
      institute_name: institution.institute_name,
    };
    const token = jwt.sign(user, await getJwtSecret(), { expiresIn: '24h' });

    const notificationCreated = await createPlatformNotification({
      title: 'New institution trial',
      message: `${institution.institute_name} started a ${tier.trial_days}-day trial.`,
      type: 'success',
    }, connection);
    if (!notificationCreated) {
      throw new Error('The institution trial could not be recorded as a platform notification.');
    }

    await connection.query('COMMIT');
    res.status(201).json({
      success: true,
      message: 'Your trial is active. Welcome to your institution workspace.',
      token,
      user,
      data: {
        institution_id: institution.institute_id,
        institution_slug: institution.institute_slug,
        trial_days: tier.trial_days,
      },
    });
  } catch (error: unknown) {
    if (connection) {
      await connection.query('ROLLBACK').catch((rollbackError: unknown) => {
        logger.error({ rollbackError }, 'Public trial signup rollback failed');
      });
    }
    const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
    const constraint =
      typeof error === 'object' &&
      error !== null &&
      'constraint' in error &&
      typeof error.constraint === 'string'
        ? error.constraint
        : '';
    if (code === '23505' && constraint === 'institutes_slug_key') {
      res.status(409).json({
        success: false,
        message: 'That institution slug is already in use.',
        errors: { slug: ['Choose a different institution slug.'] },
      });
      return;
    }
    if (code === '23505') {
      res.status(409).json({
        success: false,
        message: 'This institution or administrator email is already registered.',
      });
      return;
    }
    logger.error({ error }, 'Public trial signup failed');
    res.status(500).json({ success: false, message: 'Unable to activate your trial right now.' });
  } finally {
    connection?.release();
  }
};

export default { listTrialTiers, listPublicPricingTiers, bookDemo, activateTrial };
