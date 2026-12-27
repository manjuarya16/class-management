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
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const duplicateInstitutionEmailMessage = 'Institution email is already in use.';
const isInstitutionEmailInUse = async (email, excludeInstitutionId) => {
    const result = await db_1.default.query(`SELECT EXISTS (
       SELECT 1
       FROM public.institutes
       WHERE LOWER(BTRIM(email)) = LOWER(BTRIM($1::TEXT))
         AND ($2::UUID IS NULL OR id <> $2::UUID)
     ) AS duplicate`, [email, excludeInstitutionId ?? null]);
    return result.rows[0]?.duplicate === true;
};
const getUniqueConstraint = (error) => typeof error === 'object' &&
    error !== null &&
    'constraint' in error &&
    typeof error.constraint === 'string'
    ? error.constraint
    : undefined;
const respondWithInstitutionConflict = (res, field, message) => {
    res.status(409).json({
        success: false,
        message,
        errors: { [field]: [message] },
    });
};
const listInstitutions = async (_req, res) => {
    try {
        const result = await db_1.default.query(`SELECT
         i.id,
         i.name,
         i.email,
         i.slug,
         i.institute_type AS ngo_type,
         p.name AS plan_name,
         p.code AS plan_code,
         COALESCE(s.status, i.status) AS computed_status,
         s.status AS subscription_status,
         i.status,
         s.ends_at AS subscription_expiry_date,
         i.created_at
       FROM public.institutes AS i
       LEFT JOIN public.platform_subscriptions AS s ON s.institute_id = i.id
       LEFT JOIN public.platform_pricing_tiers AS p ON p.id = s.pricing_tier_id
       ORDER BY i.created_at DESC, i.name`);
        const institutions = result.rows.map((institution) => ({
            ...institution,
            institute_type: institution.ngo_type,
        }));
        res.status(200).json({ success: true, data: institutions });
    }
    catch (error) {
        logger.error({ error }, 'Super admin institution list failed');
        res.status(500).json({ success: false, message: 'Unable to load institutions right now' });
    }
};
const createInstitution = async (req, res) => {
    const body = req.body;
    const slug = body.slug?.trim() ||
        body.name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/(^-|-$)/g, '');
    if (!slug) {
        res.status(400).json({ success: false, message: 'Institution name cannot form a valid slug' });
        return;
    }
    try {
        if (await isInstitutionEmailInUse(body.email)) {
            respondWithInstitutionConflict(res, 'email', duplicateInstitutionEmailMessage);
            return;
        }
        const passwordHash = await bcryptjs_1.default.hash(body.admin_password, 10);
        const client = await db_1.default.connect();
        let institution;
        try {
            await client.query('BEGIN');
            const result = await client.query(`SELECT * FROM public.fn_create_institute_with_admin_profile(
          $1::text, $2::text, $3::text, $4::text, $5::text, $6::text,
          $7::text, $8::text, $9::text, $10::text, $11::smallint, $12::text,
          $13::text, $14::text, $15::text, $16::jsonb, $17::jsonb, $18::jsonb,
          $19::jsonb, $20::jsonb, $21::jsonb, $22::text, $23::text, $24::text,
          $25::text
        )`, [
                body.name,
                slug,
                body.institute_type,
                body.logo_url || null,
                body.banner_url || null,
                body.tagline || null,
                body.about || null,
                body.vision_mission || null,
                body.head_name || null,
                body.head_message || null,
                body.established_year ?? null,
                body.registration_no || null,
                body.email || null,
                body.phone || null,
                body.website || null,
                JSON.stringify(body.social_links ?? {}),
                JSON.stringify(body.facilities ?? []),
                JSON.stringify(body.gallery ?? []),
                JSON.stringify(body.achievements ?? []),
                JSON.stringify(body.settings ?? {}),
                JSON.stringify(body.recognitions ?? []),
                body.status || 'active',
                body.admin_name,
                body.admin_email,
                passwordHash,
            ]);
            institution = result.rows[0];
            if (!institution) {
                await client.query('ROLLBACK');
                res.status(500).json({ success: false, message: 'Institution creation returned no result.' });
                return;
            }
            await client.query(`UPDATE public.institute_users
         SET course_access_scope = 'all'
         WHERE id = $1::uuid AND institute_id = $2::uuid`, [institution.admin_user_id, institution.institute_id]);
            await (0, permissionHelper_1.ensureDefaultTeacherRole)(client, institution.institute_id);
            await client.query(`INSERT INTO public.institute_system_settings (institute_id, admission_form_settings)
         VALUES ($1::uuid, jsonb_build_object('portal_online_admission_enabled', false))
         ON CONFLICT (institute_id) DO UPDATE
         SET admission_form_settings = COALESCE(public.institute_system_settings.admission_form_settings, '{}'::jsonb)
           || jsonb_build_object('portal_online_admission_enabled', false)`, [institution.institute_id]);
            await client.query('COMMIT');
        }
        catch (txErr) {
            await client.query('ROLLBACK').catch(() => undefined);
            throw txErr;
        }
        finally {
            client.release();
        }
        const notificationCreated = await (0, platformNotificationService_1.createPlatformNotification)({
            title: 'Institution created',
            message: `${institution.institute_name} was created on the platform.`,
            type: 'success',
        });
        res.status(201).json({
            success: true,
            message: notificationCreated
                ? 'Institution created successfully'
                : 'Institution created successfully, but its notification could not be recorded.',
            data: institution,
        });
    }
    catch (error) {
        if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23505') {
            if (getUniqueConstraint(error) === 'uq_institutes_email_ci') {
                respondWithInstitutionConflict(res, 'email', duplicateInstitutionEmailMessage);
            }
            else {
                respondWithInstitutionConflict(res, 'slug', 'That institution slug is already in use.');
            }
            return;
        }
        logger.error({ error }, 'Super admin institution creation failed');
        res.status(500).json({ success: false, message: 'Unable to create institution right now' });
    }
};
const getInstitution = async (req, res) => {
    const { id } = req.params;
    if (typeof id !== 'string' || !uuidPattern.test(id)) {
        res.status(400).json({ success: false, message: 'Invalid institution ID.' });
        return;
    }
    try {
        const result = await db_1.default.query('SELECT * FROM public.fn_admin_get_institution($1::uuid)', [id]);
        const institution = result.rows[0];
        if (!institution) {
            res.status(404).json({ success: false, message: 'Institution not found.' });
            return;
        }
        const [subscription, latestPayment, packagePlan] = await Promise.all([
            db_1.default.query(`SELECT s.id, tier.name AS package_name, tier.code AS package_code,
                tier.amount::text, tier.currency, tier.billing_interval, s.status,
                s.starts_at::text, s.ends_at::text, s.trial_ends_at::text
         FROM public.platform_subscriptions AS s
         JOIN public.platform_pricing_tiers AS tier ON tier.id = s.pricing_tier_id
         WHERE s.institute_id = $1::uuid
         LIMIT 1`, [id]),
            db_1.default.query(`SELECT id, invoice_number, amount::text, currency, status, payment_method,
                reference_number, due_date::text, paid_at::text, created_at::text,
                package_plan_id, installment_number
         FROM public.platform_billing_payments
         WHERE institute_id = $1::uuid
         ORDER BY created_at DESC
         LIMIT 1`, [id]),
            db_1.default.query(`SELECT plan.id, tier.name AS package_name, tier.code AS package_code,
                plan.status, plan.installment_count, plan.total_amount::text,
                plan.currency, plan.created_at::text, plan.activated_at::text,
                COUNT(payment.id) FILTER (WHERE payment.status = 'paid')::int AS paid_installments,
                COALESCE(
                  jsonb_agg(
                    jsonb_build_object(
                      'id', payment.id,
                      'invoice_number', payment.invoice_number,
                      'installment_number', payment.installment_number,
                      'amount', payment.amount::text,
                      'currency', payment.currency,
                      'status', payment.status,
                      'payment_method', payment.payment_method,
                      'reference_number', payment.reference_number,
                      'due_date', payment.due_date,
                      'paid_at', payment.paid_at
                    )
                    ORDER BY payment.installment_number
                  ) FILTER (WHERE payment.id IS NOT NULL),
                  '[]'::jsonb
                ) AS installments
         FROM public.platform_package_payment_plans AS plan
         JOIN public.platform_pricing_tiers AS tier ON tier.id = plan.pricing_tier_id
         LEFT JOIN public.platform_billing_payments AS payment
           ON payment.package_plan_id = plan.id
         WHERE plan.institute_id = $1::uuid
           AND plan.status <> 'cancelled'
         GROUP BY plan.id, tier.name, tier.code
         ORDER BY plan.created_at DESC
         LIMIT 1`, [id]),
        ]);
        res.status(200).json({
            success: true,
            data: {
                ...institution,
                billing: {
                    subscription: subscription.rows[0] ?? null,
                    latest_payment: latestPayment.rows[0] ?? null,
                    package_plan: packagePlan.rows[0] ?? null,
                },
            },
        });
    }
    catch (error) {
        logger.error({ error }, 'Super admin institution detail failed');
        res.status(500).json({ success: false, message: 'Unable to load institution right now' });
    }
};
const updateInstitution = async (req, res) => {
    const { id } = req.params;
    if (typeof id !== 'string' || !uuidPattern.test(id)) {
        res.status(400).json({ success: false, message: 'Invalid institution ID.' });
        return;
    }
    const body = req.body;
    const slug = body.slug?.trim() ||
        body.name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/(^-|-$)/g, '');
    if (!slug) {
        res.status(400).json({ success: false, message: 'Institution name cannot form a valid slug' });
        return;
    }
    try {
        if (await isInstitutionEmailInUse(body.email, id)) {
            respondWithInstitutionConflict(res, 'email', duplicateInstitutionEmailMessage);
            return;
        }
        const result = await db_1.default.query(`SELECT * FROM public.fn_admin_update_institution(
        $1::uuid, $2::text, $3::text, $4::text, $5::text, $6::text,
        $7::text, $8::text, $9::text, $10::text, $11::text, $12::smallint,
        $13::text, $14::text, $15::text, $16::text, $17::jsonb, $18::jsonb,
        $19::jsonb, $20::jsonb, $21::jsonb, $22::jsonb, $23::text
      )`, [
            id,
            body.name,
            slug,
            body.institute_type,
            body.logo_url || null,
            body.banner_url || null,
            body.tagline || null,
            body.about || null,
            body.vision_mission || null,
            body.head_name || null,
            body.head_message || null,
            body.established_year ?? null,
            body.registration_no || null,
            body.email || null,
            body.phone || null,
            body.website || null,
            JSON.stringify(body.social_links ?? {}),
            JSON.stringify(body.facilities ?? []),
            JSON.stringify(body.gallery ?? []),
            JSON.stringify(body.achievements ?? []),
            JSON.stringify(body.settings ?? {}),
            JSON.stringify(body.recognitions ?? []),
            body.status || 'active',
        ]);
        if (!result.rows[0]) {
            res.status(404).json({ success: false, message: 'Institution not found.' });
            return;
        }
        const notificationCreated = await (0, platformNotificationService_1.createPlatformNotification)({
            title: 'Institution updated',
            message: `${body.name} was updated on the platform.`,
            type: 'info',
        });
        res.status(200).json({
            success: true,
            message: notificationCreated
                ? 'Institution updated successfully'
                : 'Institution updated successfully, but its notification could not be recorded.',
            data: result.rows[0],
        });
    }
    catch (error) {
        if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23505') {
            if (getUniqueConstraint(error) === 'uq_institutes_email_ci') {
                respondWithInstitutionConflict(res, 'email', duplicateInstitutionEmailMessage);
            }
            else {
                respondWithInstitutionConflict(res, 'slug', 'That institution slug is already in use.');
            }
            return;
        }
        logger.error({ error }, 'Super admin institution update failed');
        res.status(500).json({ success: false, message: 'Unable to update institution right now' });
    }
};
const createTenantAccess = async (req, res) => {
    const claims = req.user;
    const instituteId = String(req.params.id);
    if (claims?.is_super_admin !== true) {
        res.status(403).json({ success: false, message: 'Super Admin access is required.' });
        return;
    }
    if (!uuidPattern.test(instituteId)) {
        res.status(400).json({ success: false, message: 'Invalid institution ID.' });
        return;
    }
    try {
        const result = await db_1.default.query(`SELECT
         iu.id AS user_id,
         i.id AS institute_id,
         i.slug AS institute_slug,
         i.name AS institute_name,
         iu.email,
         iu.name,
         iu.role_id,
         iu.role_name
       FROM public.institutes AS i
       JOIN public.institute_users AS iu ON iu.institute_id = i.id
       WHERE i.id = $1::uuid
         AND i.status = 'active'
         AND iu.status = 'active'
         AND LOWER(iu.role_name) = 'institution admin'
       ORDER BY iu.created_at, iu.id
       LIMIT 1`, [instituteId]);
        const admin = result.rows[0];
        if (!admin) {
            res.status(404).json({
                success: false,
                message: 'No active institution administrator is available for tenant login.',
            });
            return;
        }
        const user = {
            id: admin.user_id,
            name: admin.name,
            email: admin.email,
            role_id: admin.role_id,
            role_name: admin.role_name,
            institute_id: admin.institute_id,
            institute_slug: admin.institute_slug,
            institute_name: admin.institute_name,
        };
        const token = jsonwebtoken_1.default.sign({
            ...user,
            is_tenant_impersonation: true,
            impersonated_by: claims.id,
            impersonated_by_email: claims.email,
        }, await (0, passport_1.getJwtSecret)(), { expiresIn: '1h' });
        logger.warn({
            admin_id: claims.id,
            admin_email: claims.email,
            institute_id: admin.institute_id,
            institute_slug: admin.institute_slug,
            tenant_user_id: admin.user_id,
        }, 'Super Admin initiated tenant access');
        res.status(200).json({ success: true, token, user });
    }
    catch (error) {
        logger.error({ error, instituteId }, 'Super admin tenant access failed');
        res.status(500).json({ success: false, message: 'Unable to open the tenant workspace right now.' });
    }
};
exports.default = {
    listInstitutions,
    createInstitution,
    getInstitution,
    updateInstitution,
    createTenantAccess,
};
//# sourceMappingURL=adminInstitutionService.js.map