"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const pino_1 = __importDefault(require("pino"));
const db_1 = __importDefault(require("@src/db/db"));
const passport_1 = require("@src/passport/passport");
const platformNotificationService_1 = require("@src/services/platformNotificationService");
const permissionHelper_1 = require("@src/services/permissionHelper");
const logger = (0, pino_1.default)();
const listTrialTiers = async (_req, res) => {
    try {
        const result = await db_1.default.query(`SELECT id, name, description, amount::TEXT, currency, billing_interval, trial_days, features
       FROM public.platform_pricing_tiers
       WHERE is_active = true AND trial_days > 0
       ORDER BY sort_order, amount, name`);
        res.status(200).json({ success: true, data: result.rows });
    }
    catch (error) {
        logger.error({ error }, 'Public trial tier list failed');
        res.status(500).json({ success: false, message: 'Unable to load trial plans right now.' });
    }
};
const listPublicPricingTiers = async (_req, res) => {
    try {
        const result = await db_1.default.query(`SELECT id, code, name, description, amount::TEXT, currency, billing_interval,
              features, is_active, sort_order, created_at, updated_at, trial_days
       FROM public.platform_pricing_tiers
       WHERE is_active = true
       ORDER BY sort_order, amount, name`);
        res.status(200).json({ success: true, data: result.rows });
    }
    catch (error) {
        logger.error({ error }, 'Public pricing tier list failed');
        res.status(500).json({ success: false, message: 'Unable to load pricing packages right now.' });
    }
};
const bookDemo = async (req, res) => {
    const { contact_name, organization_name, email, phone, message } = req.body;
    try {
        const result = await db_1.default.query(`INSERT INTO public.platform_demo_requests
         (contact_name, organization_name, email, phone, message)
       VALUES ($1, $2, LOWER($3), $4, $5)
       RETURNING id`, [contact_name, organization_name, email, phone || null, message || null]);
        const request = result.rows[0];
        if (!request)
            throw new Error('Demo request insert returned no result.');
        const notificationCreated = await (0, platformNotificationService_1.createPlatformNotification)({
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
    }
    catch (error) {
        logger.error({ error }, 'Public demo request submission failed');
        res.status(500).json({ success: false, message: 'Unable to submit your demo request right now.' });
    }
};
const activateTrial = async (req, res) => {
    const body = req.body;
    let connection;
    try {
        connection = await db_1.default.connect();
        await connection.query('BEGIN');
        const tierResult = await connection.query(`SELECT id, name, description, amount::TEXT, currency, billing_interval, trial_days, features
       FROM public.platform_pricing_tiers
       WHERE id = $1::uuid AND is_active = true AND trial_days > 0
       FOR SHARE`, [body.pricing_tier_id]);
        const tier = tierResult.rows[0];
        if (!tier) {
            await connection.query('ROLLBACK');
            res.status(400).json({
                success: false,
                message: 'Choose an active plan with a trial period.',
            });
            return;
        }
        const existingSlug = await connection.query('SELECT 1 FROM public.institutes WHERE slug = $1 LIMIT 1', [body.slug]);
        if (existingSlug.rows.length > 0) {
            await connection.query('ROLLBACK');
            res.status(409).json({
                success: false,
                message: 'That institution slug is already in use.',
                errors: { slug: ['Choose a different institution slug.'] },
            });
            return;
        }
        const passwordHash = await bcryptjs_1.default.hash(body.admin_password, 12);
        const institutionResult = await connection.query(`SELECT * FROM public.fn_create_institute_with_admin_profile(
         $1::text, $2::text, $3::text, $4::text, $5::text, $6::text,
         $7::text, $8::text, $9::text, $10::text, $11::smallint, $12::text,
         $13::text, $14::text, $15::text, $16::jsonb, $17::jsonb, $18::jsonb,
         $19::jsonb, $20::jsonb, $21::jsonb, $22::text, $23::text, $24::text,
         $25::text
       )`, [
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
        ]);
        const institution = institutionResult.rows[0];
        if (!institution)
            throw new Error('Institution creation returned no result.');
        await connection.query(`UPDATE public.institute_users
       SET course_access_scope = 'all'
       WHERE id = $1::uuid AND institute_id = $2::uuid`, [institution.admin_user_id, institution.institute_id]);
        await (0, permissionHelper_1.ensureDefaultTeacherRole)(connection, institution.institute_id);
        await connection.query(`INSERT INTO public.platform_subscriptions
         (institute_id, pricing_tier_id, status, starts_at, trial_ends_at)
       VALUES ($1::uuid, $2::uuid, 'trial', CURRENT_DATE, CURRENT_DATE + $3::integer)`, [institution.institute_id, tier.id, tier.trial_days]);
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
        const token = jsonwebtoken_1.default.sign(user, await (0, passport_1.getJwtSecret)(), { expiresIn: '24h' });
        const notificationCreated = await (0, platformNotificationService_1.createPlatformNotification)({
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
    }
    catch (error) {
        if (connection) {
            await connection.query('ROLLBACK').catch((rollbackError) => {
                logger.error({ rollbackError }, 'Public trial signup rollback failed');
            });
        }
        const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
        const constraint = typeof error === 'object' &&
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
    }
    finally {
        connection?.release();
    }
};
exports.default = { listTrialTiers, listPublicPricingTiers, bookDemo, activateTrial };
//# sourceMappingURL=publicSignupService.js.map