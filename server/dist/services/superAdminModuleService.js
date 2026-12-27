"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_crypto_1 = require("node:crypto");
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const pino_1 = __importDefault(require("pino"));
const db_1 = __importDefault(require("@src/db/db"));
const permissionHelper_1 = require("@src/services/permissionHelper");
const superAdminModuleSchemas_1 = require("@src/schemas/superAdminModuleSchemas");
const smtpSettingsService_1 = require("@src/services/smtpSettingsService");
const platformNotificationService_1 = require("@src/services/platformNotificationService");
const platformConfigEncryption_1 = require("@src/utils/platformConfigEncryption");
const logger = (0, pino_1.default)();
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const temporaryPasswordCharsets = [
    'ABCDEFGHJKLMNPQRSTUVWXYZ',
    'abcdefghijkmnopqrstuvwxyz',
    '23456789',
    '!@#$%^&*()-_=+[]{}',
];
const generateTemporaryPassword = () => {
    const characters = temporaryPasswordCharsets.map((charset) => charset[(0, node_crypto_1.randomInt)(charset.length)]);
    const allCharacters = temporaryPasswordCharsets.join('');
    while (characters.length < 24) {
        characters.push(allCharacters[(0, node_crypto_1.randomInt)(allCharacters.length)]);
    }
    for (let index = characters.length - 1; index > 0; index -= 1) {
        const swapIndex = (0, node_crypto_1.randomInt)(index + 1);
        [characters[index], characters[swapIndex]] = [characters[swapIndex], characters[index]];
    }
    return characters.join('');
};
const getModule = (value) => (0, superAdminModuleSchemas_1.isPlatformModuleKey)(value) ? value : null;
const getProfileEmail = (req) => {
    const claims = req.user;
    return typeof claims?.email === 'string' ? claims.email.toLowerCase() : null;
};
const getActorRoleId = async (req) => {
    const claims = req.user;
    if (claims?.is_platform_owner === true) {
        const result = await db_1.default.query(`SELECT id
       FROM public.platform_admin_roles
       WHERE LOWER(name) = 'super admin'
       LIMIT 1`);
        return result.rows[0]?.id ?? null;
    }
    if (claims?.id === undefined || !uuidPattern.test(String(claims.id)))
        return null;
    const result = await db_1.default.query(`SELECT role.id
     FROM public.platform_admin_users AS admin_user
     JOIN public.platform_admin_roles AS role ON role.id = admin_user.role_id
     WHERE admin_user.id = $1::uuid
       AND admin_user.is_active = true`, [String(claims.id)]);
    return result.rows[0]?.id ?? null;
};
const isRoleDescendantOf = async (ancestorRoleId, roleId) => {
    const result = await db_1.default.query(`WITH RECURSIVE descendants AS (
       SELECT id
       FROM public.platform_admin_roles
       WHERE parent_role_id = $1::uuid
       UNION
       SELECT child.id
       FROM public.platform_admin_roles AS child
       JOIN descendants AS parent ON child.parent_role_id = parent.id
     )
     SELECT EXISTS (
       SELECT 1 FROM descendants WHERE id = $2::uuid
     ) AS is_descendant`, [ancestorRoleId, roleId]);
    return result.rows[0]?.is_descendant === true;
};
const getUserRoleId = async (userId) => {
    const result = await db_1.default.query('SELECT role_id FROM public.platform_admin_users WHERE id = $1::uuid', [userId]);
    return result.rows[0]?.role_id ?? null;
};
const getRoleHierarchyLevel = async (roleId) => {
    const result = await db_1.default.query('SELECT hierarchy_level FROM public.platform_admin_roles WHERE id = $1::uuid', [roleId]);
    return result.rows[0]?.hierarchy_level ?? null;
};
const list = async (req, res) => {
    const module = getModule(String(req.params.moduleKey));
    if (!module) {
        res.status(404).json({ success: false, message: 'Unknown platform module.' });
        return;
    }
    try {
        const owner = req.user?.is_platform_owner === true;
        let actorRoleId = null;
        if (module === 'users' || module === 'roles' || module === 'access-management') {
            actorRoleId = await getActorRoleId(req);
            if (actorRoleId === null) {
                res.status(403).json({ success: false, message: 'A valid active platform role is required.' });
                return;
            }
        }
        const result = module === 'payments'
            ? await db_1.default.query('SELECT * FROM public.fn_super_admin_payment_list()')
            : await db_1.default.query(`SELECT * FROM public.fn_super_admin_module_list_admin(
           $1::text, $2::uuid, $3::boolean
         )`, [module, actorRoleId, owner]);
        res.status(200).json({ success: true, data: result.rows });
    }
    catch (error) {
        logger.error({ error, module }, 'Super admin module list failed');
        const databaseErrorCode = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
        const databaseErrorMessage = typeof error === 'object' && error !== null && 'message' in error ? String(error.message) : '';
        if (databaseErrorCode === '42883' &&
            (databaseErrorMessage.includes('fn_super_admin_module_list_admin') ||
                databaseErrorMessage.includes('fn_super_admin_payment_list'))) {
            res.status(500).json({
                success: false,
                message: 'The Super Admin list database function is missing. Apply migrations 030 and 031, then retry.',
            });
            return;
        }
        if (module === 'demos' && databaseErrorCode === '42P01') {
            res.status(500).json({
                success: false,
                message: 'Demo history is missing from the server database. Verify migrations 013 and 029 were applied to the database used by this server.',
            });
            return;
        }
        if (module === 'demos' && databaseErrorCode === '42501') {
            res.status(500).json({
                success: false,
                message: 'The server database user cannot access demo history. Apply the demo history migrations using the server database user or grant that user access to the history tables.',
            });
            return;
        }
        if (module === 'demos' && databaseErrorCode === '42703') {
            res.status(500).json({
                success: false,
                message: 'The demo history schema is outdated. Verify migrations 013, 028, and 029 were applied to the database used by this server.',
            });
            return;
        }
        res.status(500).json({ success: false, message: 'Unable to load this module right now.' });
    }
};
const getNotificationFeed = async (_req, res) => {
    try {
        const [notifications, unreadCount] = await Promise.all([
            db_1.default.query(`SELECT id, title, message, type, is_read, created_at
         FROM public.platform_notifications
         ORDER BY created_at DESC
         LIMIT 8`),
            db_1.default.query('SELECT COUNT(*)::text AS count FROM public.platform_notifications WHERE is_read = false'),
        ]);
        res.status(200).json({
            success: true,
            data: {
                items: notifications.rows,
                unread_count: Number(unreadCount.rows[0]?.count ?? 0),
            },
        });
    }
    catch (error) {
        logger.error({ error }, 'Platform notification feed failed');
        res.status(500).json({ success: false, message: 'Unable to load platform notifications.' });
    }
};
const getOptions = async (req, res) => {
    const module = getModule(String(req.params.moduleKey));
    const resource = String(req.params.resource);
    if (!module) {
        res.status(404).json({ success: false, message: 'Unknown platform module.' });
        return;
    }
    const allowedResources = {
        subscriptions: ['institutions', 'pricing'],
        payments: ['institutions', 'subscriptions'],
        users: ['roles'],
        roles: ['parents'],
        demos: ['pricing'],
    };
    if (!allowedResources[module]?.includes(resource)) {
        res.status(404).json({ success: false, message: 'Unknown option list.' });
        return;
    }
    try {
        let result;
        if (resource === 'institutions') {
            result = await db_1.default.query('SELECT id, name AS label FROM public.institutes ORDER BY name');
        }
        else if (resource === 'pricing') {
            result = await db_1.default.query(`SELECT id,
                name,
                amount::TEXT AS amount,
                currency,
                billing_interval,
                name || ' — ' || currency || ' ' || amount::TEXT || ' / ' ||
                  replace(billing_interval, '_', ' ') || ' — ' ||
                  trial_days::TEXT || '-day trial' AS label,
                trial_days,
                is_active
         FROM public.platform_pricing_tiers
         WHERE is_active = true
         ORDER BY sort_order, name`);
        }
        else if (resource === 'subscriptions') {
            result = await db_1.default.query(`SELECT s.id,
                i.name || ' — ' || p.name || ' (' || s.status || ')' AS label,
                i.id::TEXT AS institution_id,
                p.amount::TEXT AS amount,
                p.currency
         FROM public.platform_subscriptions AS s
         JOIN public.institutes AS i ON i.id = s.institute_id
         JOIN public.platform_pricing_tiers AS p ON p.id = s.pricing_tier_id
         ORDER BY i.name`);
        }
        else {
            const actorRoleId = await getActorRoleId(req);
            if (actorRoleId === null) {
                res.status(403).json({ success: false, message: 'A valid active platform role is required.' });
                return;
            }
            result = await db_1.default.query(`WITH RECURSIVE role_tree AS (
           SELECT id,
                  ARRAY[id]::uuid[] AS id_path,
                  ARRAY[name]::text[] AS name_path,
                  0 AS depth
           FROM public.platform_admin_roles
           WHERE parent_role_id IS NULL
           UNION
           SELECT child.id,
                  array_append(parent.id_path, child.id),
                  array_append(parent.name_path, child.name),
                  parent.depth + 1
           FROM public.platform_admin_roles AS child
           JOIN role_tree AS parent ON child.parent_role_id = parent.id
           WHERE NOT child.id = ANY(parent.id_path)
         ),
         visible_roles AS (
           SELECT id
           FROM public.platform_admin_roles
           WHERE id = $1::uuid
           UNION
           SELECT child.id
           FROM public.platform_admin_roles AS child
           JOIN visible_roles AS parent ON child.parent_role_id = parent.id
         )
         SELECT role.id,
                repeat('— ', GREATEST(role_tree.depth - 1, 0)) || role.name AS label
         FROM public.platform_admin_roles AS role
         JOIN role_tree ON role_tree.id = role.id
         WHERE LOWER(role.name) <> 'super admin'
           AND (
             $2::boolean
             OR (
               role.id IN (SELECT id FROM visible_roles)
               AND role.id <> $1::uuid
             )
           )
         ORDER BY role_tree.name_path`, [actorRoleId, resource === 'parents']);
        }
        res.status(200).json({ success: true, data: result.rows });
    }
    catch (error) {
        logger.error({ error, module, resource }, 'Super admin module options load failed');
        res.status(500).json({ success: false, message: 'Unable to load form options right now.' });
    }
};
const save = async (req, res, isUpdate) => {
    const module = getModule(String(req.params.moduleKey));
    if (!module || module === 'domains') {
        res.status(404).json({ success: false, message: 'This platform module cannot be changed.' });
        return;
    }
    const id = isUpdate ? String(req.params.id) : null;
    if (isUpdate && (!id || !uuidPattern.test(id))) {
        res.status(400).json({ success: false, message: 'Invalid record ID.' });
        return;
    }
    const validation = (0, superAdminModuleSchemas_1.getPlatformModuleSchema)(module).safeParse(req.body);
    if (!validation.success) {
        res.status(400).json({
            success: false,
            message: 'Please correct the highlighted fields.',
            errors: validation.error.issues.map((issue) => ({
                path: issue.path.join('.'),
                message: issue.message,
            })),
        });
        return;
    }
    const data = { ...validation.data };
    try {
        if (module === 'payments' && !id) {
            const subscription = await db_1.default.query(`SELECT status
         FROM public.platform_subscriptions
         WHERE institute_id = $1::uuid`, [String(data.institution_id)]);
            if (subscription.rows[0]?.status === 'trial') {
                res.status(409).json({
                    success: false,
                    message: 'Invoices cannot be created for institutions on a trial subscription.',
                });
                return;
            }
        }
        if (module === 'payments' && id) {
            const packagePayment = await db_1.default.query('SELECT package_plan_id, payment_method, notes FROM public.platform_billing_payments WHERE id = $1::uuid', [id]);
            if (packagePayment.rows[0]?.package_plan_id ||
                packagePayment.rows[0]?.payment_method?.startsWith('package_') ||
                packagePayment.rows[0]?.notes?.startsWith('{"purpose":"package_upgrade"')) {
                res.status(409).json({
                    success: false,
                    message: 'Package payment records must be changed through the package payment verification workflow.',
                });
                return;
            }
        }
        if (module === 'users') {
            const actorRoleId = await getActorRoleId(req);
            if (actorRoleId === null) {
                res.status(403).json({ success: false, message: 'A valid active platform role is required.' });
                return;
            }
            if (id) {
                const targetRoleId = await getUserRoleId(id);
                if (targetRoleId === null || !(await isRoleDescendantOf(actorRoleId, targetRoleId))) {
                    res.status(404).json({ success: false, message: 'The user was not found or is outside your role hierarchy.' });
                    return;
                }
            }
            const assignedRoleExists = await db_1.default.query('SELECT EXISTS (SELECT 1 FROM public.platform_admin_roles WHERE id = $1::uuid) AS role_exists', [String(data.role_id)]);
            if (!assignedRoleExists.rows[0]?.role_exists) {
                res.status(404).json({ success: false, message: 'The selected role was not found.' });
                return;
            }
            if (!(await isRoleDescendantOf(actorRoleId, String(data.role_id)))) {
                res.status(403).json({ success: false, message: 'You can only assign a role below your own role.' });
                return;
            }
        }
        if (module === 'roles') {
            const claims = req.user;
            const isPlatformOwner = claims?.is_platform_owner === true;
            const actorRoleId = await getActorRoleId(req);
            const parentRoleId = typeof data.parent_role_id === 'string' ? data.parent_role_id : null;
            if (actorRoleId === null) {
                res.status(403).json({ success: false, message: 'A valid active platform role is required.' });
                return;
            }
            let targetRoleName = null;
            if (id) {
                const targetRole = await db_1.default.query('SELECT name FROM public.platform_admin_roles WHERE id = $1::uuid', [id]);
                targetRoleName = targetRole.rows[0]?.name ?? null;
                if (targetRoleName === null) {
                    res.status(404).json({ success: false, message: 'The role was not found.' });
                    return;
                }
            }
            if (!isPlatformOwner && id && !(await isRoleDescendantOf(actorRoleId, id))) {
                res.status(404).json({ success: false, message: 'The role was not found or is outside your role hierarchy.' });
                return;
            }
            if (parentRoleId) {
                const parentRoleExists = await db_1.default.query('SELECT EXISTS (SELECT 1 FROM public.platform_admin_roles WHERE id = $1::uuid) AS role_exists', [parentRoleId]);
                if (!parentRoleExists.rows[0]?.role_exists) {
                    res.status(404).json({ success: false, message: 'The selected parent role was not found.' });
                    return;
                }
                if (id && (parentRoleId === id || (await isRoleDescendantOf(id, parentRoleId)))) {
                    res.status(400).json({ success: false, message: 'A role cannot be moved beneath itself or one of its descendants.' });
                    return;
                }
                if (!isPlatformOwner &&
                    parentRoleId !== actorRoleId &&
                    !(await isRoleDescendantOf(actorRoleId, parentRoleId))) {
                    res.status(403).json({ success: false, message: 'You can only select a parent role in your own role hierarchy.' });
                    return;
                }
            }
            const topRoleResult = await db_1.default.query(`SELECT id
         FROM public.platform_admin_roles
         WHERE LOWER(name) = 'super admin'
         LIMIT 1`);
            const topRole = topRoleResult.rows[0];
            const editingTopRole = Boolean(topRole && id === topRole.id);
            if (editingTopRole && String(data.name).toLowerCase() !== 'super admin') {
                res.status(409).json({ success: false, message: 'The Super Admin role name cannot be changed.' });
                return;
            }
            if (String(data.name).toLowerCase() === 'super admin' && topRole && !editingTopRole) {
                res.status(409).json({ success: false, message: 'A Super Admin role already exists.' });
                return;
            }
            if (!isPlatformOwner && (editingTopRole || String(data.name).toLowerCase() === 'super admin')) {
                res.status(403).json({ success: false, message: 'Only the platform owner can manage the Super Admin role.' });
                return;
            }
            const parentHierarchyLevel = parentRoleId ? await getRoleHierarchyLevel(parentRoleId) : null;
            if (parentRoleId && parentHierarchyLevel === null) {
                res.status(404).json({ success: false, message: 'The selected parent role was not found.' });
                return;
            }
            const currentRoleHierarchyLevel = id ? await getRoleHierarchyLevel(id) : null;
            if (parentRoleId && parentHierarchyLevel !== null) {
                data.hierarchy_level = Math.max(parentHierarchyLevel - 1, 0);
            }
            else {
                const maximumRoleLevel = await db_1.default.query('SELECT MAX(hierarchy_level) AS max_level FROM public.platform_admin_roles WHERE id <> COALESCE($1::uuid, $2::uuid)', [id, topRole?.id ?? id]);
                data.hierarchy_level =
                    currentRoleHierarchyLevel ??
                        (maximumRoleLevel.rows[0]?.max_level ?? 0) + 1;
            }
        }
        if (module === 'access-management') {
            const actorRoleId = await getActorRoleId(req);
            const targetRoleExists = id
                ? (await db_1.default.query('SELECT EXISTS (SELECT 1 FROM public.platform_admin_roles WHERE id = $1::uuid) AS role_exists', [id])).rows[0]?.role_exists === true
                : false;
            if (actorRoleId === null ||
                !targetRoleExists ||
                !id ||
                !(await isRoleDescendantOf(actorRoleId, id))) {
                res.status(404).json({ success: false, message: 'The role was not found or is outside your role hierarchy.' });
                return;
            }
        }
        if (module === 'users' && typeof data.email === 'string') {
            const duplicateEmail = await db_1.default.query(`SELECT EXISTS (
           SELECT 1
           FROM public.platform_admin_users AS user_record
           WHERE LOWER(user_record.email) = LOWER($1::TEXT)
             AND ($2::UUID IS NULL OR user_record.id <> $2::UUID)
         ) AS duplicate`, [data.email, id]);
            if (duplicateEmail.rows[0]?.duplicate) {
                const message = 'A platform user with this email already exists.';
                res.status(409).json({
                    success: false,
                    message,
                    errors: { email: [message] },
                });
                return;
            }
        }
        if (module === 'pricing' && !data.code && typeof data.name === 'string') {
            data.code = data.name
                .toLowerCase()
                .trim()
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/(^-|-$)/g, '');
            if (!data.code) {
                res.status(400).json({
                    success: false,
                    message: 'Enter a plan name that can be used to generate a plan code.',
                });
                return;
            }
        }
        let invitationPassword = null;
        let invitationLoginUrl = null;
        if (module === 'users') {
            const password = data.password;
            delete data.password;
            if (!id && data.is_active !== true) {
                res.status(400).json({
                    success: false,
                    message: 'A new platform user must be active to receive login credentials.',
                });
                return;
            }
            if (!id) {
                const configuredClientUrl = process.env.CLIENT_APP_URL || process.env.FRONTEND_URL || process.env.WEB_APP_URL;
                if (!configuredClientUrl && process.env.NODE_ENV === 'production') {
                    res.status(503).json({
                        success: false,
                        message: 'Configure CLIENT_APP_URL before creating platform users.',
                    });
                    return;
                }
                try {
                    const clientUrl = new URL(configuredClientUrl || 'http://localhost:5173');
                    if (clientUrl.protocol !== 'http:' && clientUrl.protocol !== 'https:') {
                        throw new Error('The client application URL must use HTTP or HTTPS.');
                    }
                    invitationLoginUrl = new URL('/super-admin-login', clientUrl).toString();
                }
                catch (error) {
                    res.status(503).json({
                        success: false,
                        message: error instanceof Error
                            ? `Configure a valid client application URL: ${error.message}`
                            : 'Configure a valid client application URL.',
                    });
                    return;
                }
                invitationPassword = typeof password === 'string' ? password : generateTemporaryPassword();
                data.password_hash = await bcryptjs_1.default.hash(invitationPassword, 12);
            }
            else if (typeof password === 'string') {
                data.password_hash = await bcryptjs_1.default.hash(password, 12);
            }
        }
        if (module === 'smtp') {
            const password = data.password;
            delete data.password;
            if (typeof password === 'string')
                data.password_enc = (0, platformConfigEncryption_1.encryptPlatformConfigSecret)(password);
        }
        let savedId;
        if (module === 'roles') {
            const result = await db_1.default.query(`INSERT INTO public.platform_admin_roles AS role (
           id, name, description, parent_role_id, hierarchy_level, permissions
         )
         VALUES (
           COALESCE($1::UUID, gen_random_uuid()),
           $2::TEXT,
           NULLIF($3::TEXT, ''),
           $4::UUID,
           $5::INTEGER,
           $6::JSONB
         )
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name,
           description = EXCLUDED.description,
           parent_role_id = EXCLUDED.parent_role_id,
           hierarchy_level = EXCLUDED.hierarchy_level,
           permissions = EXCLUDED.permissions,
           updated_at = CURRENT_TIMESTAMP
         RETURNING role.id`, [
                id,
                data.name,
                data.description ?? '',
                data.parent_role_id,
                data.hierarchy_level,
                JSON.stringify(data.permissions),
            ]);
            savedId = result.rows[0]?.id;
        }
        else if (module === 'pricing') {
            const result = await db_1.default.query(`INSERT INTO public.platform_pricing_tiers AS tier (
           id, code, name, description, amount, currency, billing_interval,
           trial_days, features, is_active, sort_order
         )
         VALUES (
           COALESCE($1::UUID, gen_random_uuid()), $2, $3, NULLIF($4, ''),
           $5::NUMERIC, $6, $7, $8::INTEGER, $9::JSONB, $10::BOOLEAN, $11::INTEGER
         )
         ON CONFLICT (id) DO UPDATE SET
           code = EXCLUDED.code,
           name = EXCLUDED.name,
           description = EXCLUDED.description,
           amount = EXCLUDED.amount,
           currency = EXCLUDED.currency,
           billing_interval = EXCLUDED.billing_interval,
           trial_days = EXCLUDED.trial_days,
           features = EXCLUDED.features,
           is_active = EXCLUDED.is_active,
           sort_order = EXCLUDED.sort_order,
           updated_at = CURRENT_TIMESTAMP
         RETURNING id`, [
                id,
                data.code,
                data.name,
                data.description ?? '',
                data.amount,
                data.currency,
                data.billing_interval,
                data.trial_days,
                JSON.stringify(data.features),
                data.is_active,
                data.sort_order,
            ]);
            savedId = result.rows[0]?.id;
        }
        else if (module === 'demos') {
            const result = await db_1.default.query(`INSERT INTO public.platform_demo_requests AS demo (
           id, contact_name, organization_name, email, phone, message, status, follow_up_at
         )
         VALUES (
           COALESCE($1::UUID, gen_random_uuid()),
           $2::TEXT,
           $3::TEXT,
           LOWER($4::TEXT),
           NULLIF($5::TEXT, ''),
           NULLIF($6::TEXT, ''),
           $7::TEXT,
           NULLIF($8::TEXT, '')::TIMESTAMPTZ
         )
         ON CONFLICT (id) DO UPDATE SET
           contact_name = EXCLUDED.contact_name,
           organization_name = EXCLUDED.organization_name,
           email = EXCLUDED.email,
           phone = EXCLUDED.phone,
           message = EXCLUDED.message,
           status = EXCLUDED.status,
           follow_up_at = EXCLUDED.follow_up_at,
           updated_at = CURRENT_TIMESTAMP
         RETURNING demo.id`, [
                id,
                data.contact_name,
                data.organization_name,
                data.email,
                data.phone,
                data.message,
                data.status,
                data.follow_up_at,
            ]);
            savedId = result.rows[0]?.id;
        }
        else {
            const result = await db_1.default.query('SELECT public.fn_super_admin_module_save($1::text, $2::uuid, $3::jsonb) AS id', [module, id, JSON.stringify(data)]);
            savedId = result.rows[0]?.id;
        }
        if (!savedId) {
            res.status(500).json({ success: false, message: 'The record was not saved.' });
            return;
        }
        if (module === 'users' && !id && invitationPassword && invitationLoginUrl) {
            try {
                await (0, smtpSettingsService_1.sendPlatformTemplateEmail)('platform_admin_invitation', String(data.email), {
                    name: String(data.name),
                    recipient_name: String(data.name),
                    username: String(data.email),
                    email: String(data.email),
                    temporary_password: invitationPassword,
                    login_url: invitationLoginUrl,
                }, {
                    fallbackSubject: 'Your Super Admin account is ready',
                    requiredPlaceholders: ['username', 'temporary_password', 'login_url'],
                });
            }
            catch (error) {
                logger.error({ err: error, userId: savedId }, 'Platform admin invitation email failed');
                try {
                    const cleanup = await db_1.default.query('SELECT public.fn_super_admin_module_delete($1::text, $2::uuid) AS deleted', ['users', savedId]);
                    if (!cleanup.rows[0]?.deleted) {
                        throw new Error('The newly created user could not be removed.');
                    }
                }
                catch (cleanupError) {
                    logger.error({ err: cleanupError, userId: savedId }, 'Platform admin account cleanup failed after invitation email failure');
                    res.status(500).json({
                        success: false,
                        message: 'The user account was created, but the invitation could not be sent and the account could not be removed. Contact support with the account ID.',
                        data: { id: savedId },
                    });
                    return;
                }
                res.status(error instanceof smtpSettingsService_1.PlatformEmailTemplateError ? 503 : 502).json({
                    success: false,
                    message: error instanceof Error
                        ? `The user was not created because the invitation email could not be sent: ${error.message}`
                        : 'The user was not created because the invitation email could not be sent. Check platform SMTP settings and try again.',
                });
                return;
            }
        }
        let notificationWarning;
        if (module === 'users' || module === 'payments' || module === 'demos') {
            const notification = module === 'users'
                ? {
                    title: isUpdate ? 'Platform user updated' : 'Platform user created',
                    message: `${String(data.name)} (${String(data.email)}) was ${isUpdate ? 'updated' : 'created'}.`,
                    type: isUpdate ? 'info' : 'success',
                }
                : module === 'payments'
                    ? {
                        title: isUpdate ? 'Payment record updated' : 'Payment record created',
                        message: `Invoice ${String(data.invoice_number)}: ${String(data.currency)} ${String(data.amount)} (${String(data.status)}).`,
                        type: data.status === 'paid' ? 'success' : 'info',
                    }
                    : {
                        title: isUpdate ? 'Demo request updated' : 'New demo request',
                        message: `${String(data.organization_name)} demo request is ${String(data.status)}.`,
                        type: isUpdate ? 'info' : 'success',
                    };
            if (!(await (0, platformNotificationService_1.createPlatformNotification)(notification))) {
                notificationWarning = 'The action succeeded, but its notification could not be recorded.';
            }
        }
        const successMessage = isUpdate
            ? 'Record updated successfully.'
            : module === 'users'
                ? `Platform user created and login credentials sent to ${String(data.email)}.`
                : 'Record created successfully.';
        res.status(isUpdate ? 200 : 201).json({
            success: true,
            message: notificationWarning ? `${successMessage} ${notificationWarning}` : successMessage,
            data: { id: savedId },
        });
    }
    catch (error) {
        const code = typeof error === 'object' && error !== null && 'code' in error
            ? String(error.code)
            : '';
        if (code === '23505') {
            if (module === 'users') {
                const message = 'A platform user with this email already exists.';
                res.status(409).json({
                    success: false,
                    message,
                    errors: { email: [message] },
                });
                return;
            }
            res.status(409).json({
                success: false,
                message: 'A record with the same unique value already exists.',
            });
            return;
        }
        if (code === '23503' || code === '22023') {
            res.status(400).json({
                success: false,
                message: 'The selected related record or submitted value is not valid.',
            });
            return;
        }
        if (code === '23514' && module === 'payments') {
            res.status(409).json({
                success: false,
                message: 'This invoice has an active or completed online payment. Its amount, currency, institution, and invoice number cannot be changed.',
            });
            return;
        }
        if (code === '23514' && module === 'roles') {
            res.status(400).json({
                success: false,
                message: 'A role cannot be moved beneath itself or one of its descendants.',
            });
            return;
        }
        if (code === 'P0002') {
            res.status(404).json({ success: false, message: 'The record was not found.' });
            return;
        }
        logger.error({ error, module }, 'Super admin module save failed');
        res.status(500).json({ success: false, message: 'Unable to save this record right now.' });
    }
};
const create = async (req, res) => save(req, res, false);
const update = async (req, res) => save(req, res, true);
const updateTrialDays = async (req, res) => {
    const institutionId = String(req.params.id);
    if (!uuidPattern.test(institutionId)) {
        res.status(400).json({ success: false, message: 'Invalid institution ID.' });
        return;
    }
    const { trial_days: trialDays } = req.body;
    try {
        const result = await db_1.default.query(`UPDATE public.platform_subscriptions
       SET trial_ends_at = starts_at + $2::INTEGER,
           updated_at = CURRENT_TIMESTAMP
       WHERE institute_id = $1::UUID
         AND status = 'trial'
       RETURNING trial_ends_at::TEXT AS trial_ends_at`, [institutionId, trialDays]);
        const subscription = result.rows[0];
        if (!subscription) {
            res.status(404).json({
                success: false,
                message: 'This institution does not have a trial subscription to update.',
            });
            return;
        }
        res.status(200).json({
            success: true,
            message: 'Trial duration updated successfully.',
            data: subscription,
        });
    }
    catch (error) {
        logger.error({ error, institutionId }, 'Super admin trial duration update failed');
        res.status(500).json({ success: false, message: 'Unable to update the trial duration right now.' });
    }
};
const remove = async (req, res) => {
    const module = getModule(String(req.params.moduleKey));
    const id = String(req.params.id);
    if (!module || module === 'domains' || !uuidPattern.test(id)) {
        res.status(400).json({ success: false, message: 'Invalid module or record ID.' });
        return;
    }
    const claims = req.user;
    if (claims?.id !== undefined && String(claims.id) === id) {
        res.status(400).json({ success: false, message: 'You cannot delete your own platform admin account.' });
        return;
    }
    try {
        if (module === 'payments') {
            const packagePayment = await db_1.default.query('SELECT package_plan_id, payment_method, notes FROM public.platform_billing_payments WHERE id = $1::uuid', [id]);
            if (packagePayment.rows[0]?.package_plan_id ||
                packagePayment.rows[0]?.payment_method?.startsWith('package_') ||
                packagePayment.rows[0]?.notes?.startsWith('{"purpose":"package_upgrade"')) {
                res.status(409).json({
                    success: false,
                    message: 'Package payment records cannot be deleted from the generic payments module.',
                });
                return;
            }
        }
        if (module === 'users') {
            const actorRoleId = await getActorRoleId(req);
            const targetRoleId = await getUserRoleId(id);
            if (actorRoleId === null ||
                targetRoleId === null ||
                !(await isRoleDescendantOf(actorRoleId, targetRoleId))) {
                res.status(404).json({ success: false, message: 'The user was not found or is outside your role hierarchy.' });
                return;
            }
        }
        if (module === 'roles' && req.user?.is_platform_owner !== true) {
            const actorRoleId = await getActorRoleId(req);
            if (actorRoleId === null || !(await isRoleDescendantOf(actorRoleId, id))) {
                res.status(404).json({ success: false, message: 'The role was not found or is outside your role hierarchy.' });
                return;
            }
        }
        let deleted = false;
        if (module === 'roles') {
            const result = await db_1.default.query(`DELETE FROM public.platform_admin_roles AS role
         WHERE role.id = $1::uuid
           AND LOWER(role.name) <> 'super admin'
           AND NOT EXISTS (
             SELECT 1
             FROM public.platform_admin_users AS admin_user
             WHERE admin_user.role_id = role.id
           )
           AND NOT EXISTS (
             SELECT 1
             FROM public.platform_admin_roles AS child_role
             WHERE child_role.parent_role_id = role.id
           )
         RETURNING role.id`, [id]);
            deleted = result.rows.length > 0;
            if (!deleted) {
                const roleStatus = await db_1.default.query(`SELECT EXISTS (
             SELECT 1
             FROM public.platform_admin_roles
             WHERE id = $1::uuid AND LOWER(name) = 'super admin'
           ) AS is_protected,
           EXISTS (
             SELECT 1
             FROM public.platform_admin_users
             WHERE role_id = $1::uuid
           ) AS is_assigned,
           EXISTS (
             SELECT 1
             FROM public.platform_admin_roles
             WHERE parent_role_id = $1::uuid
           ) AS has_children`, [id]);
                if (roleStatus.rows[0]?.is_protected) {
                    res.status(409).json({
                        success: false,
                        message: 'The Super Admin role is protected and cannot be deleted.',
                    });
                    return;
                }
                if (roleStatus.rows[0]?.is_assigned) {
                    res.status(409).json({
                        success: false,
                        message: 'This role is assigned to one or more users. Reassign or remove those users before deleting the role.',
                    });
                    return;
                }
                if (roleStatus.rows[0]?.has_children) {
                    res.status(409).json({
                        success: false,
                        message: 'This role has child roles. Move or delete them before deleting this role.',
                    });
                    return;
                }
            }
        }
        else {
            const result = await db_1.default.query('SELECT public.fn_super_admin_module_delete($1::text, $2::uuid) AS deleted', [module, id]);
            deleted = result.rows[0]?.deleted ?? false;
        }
        if (!deleted) {
            res.status(404).json({ success: false, message: 'The record was not found.' });
            return;
        }
        let notificationWarning;
        if (module === 'users' || module === 'payments' || module === 'demos') {
            const subject = module === 'users'
                ? 'Platform user'
                : module === 'payments'
                    ? 'Payment record'
                    : 'Demo request';
            if (!(await (0, platformNotificationService_1.createPlatformNotification)({
                title: `${subject} deleted`,
                message: `${subject} ${id} was deleted.`,
                type: 'warning',
            }))) {
                notificationWarning = ' The notification could not be recorded.';
            }
        }
        res.status(200).json({
            success: true,
            message: `Record deleted successfully.${notificationWarning || ''}`,
        });
    }
    catch (error) {
        const code = typeof error === 'object' && error !== null && 'code' in error
            ? String(error.code)
            : '';
        if (code === '23503') {
            res.status(409).json({
                success: false,
                message: module === 'roles'
                    ? 'This role is assigned to users or has child roles, so it cannot be deleted yet.'
                    : 'This record is being used by another record and cannot be deleted.',
            });
            return;
        }
        if (code === '23514' && module === 'payments') {
            res.status(409).json({
                success: false,
                message: 'This pending invoice has an active Razorpay order and cannot be deleted.',
            });
            return;
        }
        logger.error({ error, module }, 'Super admin module delete failed');
        res.status(500).json({ success: false, message: 'Unable to delete this record right now.' });
    }
};
const activateDemo = async (req, res) => {
    const demoId = String(req.params.id);
    if (!uuidPattern.test(demoId)) {
        res.status(400).json({ success: false, message: 'Invalid demo request ID.' });
        return;
    }
    const body = req.body;
    let connection;
    let transactionActive = false;
    try {
        connection = await db_1.default.connect();
        await connection.query('BEGIN');
        transactionActive = true;
        const demoResult = await connection.query(`SELECT contact_name, organization_name, email, phone, status
       FROM public.platform_demo_requests
       WHERE id = $1::uuid
       FOR UPDATE`, [demoId]);
        const demo = demoResult.rows[0];
        if (!demo) {
            await connection.query('ROLLBACK');
            transactionActive = false;
            res.status(404).json({ success: false, message: 'Demo request not found.' });
            return;
        }
        if (demo.status === 'converted') {
            await connection.query('ROLLBACK');
            transactionActive = false;
            res.status(409).json({ success: false, message: 'This demo request has already been converted.' });
            return;
        }
        const planResult = await connection.query(`SELECT id, trial_days, billing_interval
       FROM public.platform_pricing_tiers
     WHERE id = $1::uuid AND is_active = true
       FOR SHARE`, [body.pricing_tier_id]);
        const plan = planResult.rows[0];
        if (!plan) {
            await connection.query('ROLLBACK');
            transactionActive = false;
            res.status(400).json({
                success: false,
                message: 'Choose an active pricing plan.',
            });
            return;
        }
        const temporaryPassword = generateTemporaryPassword();
        const passwordHash = await bcryptjs_1.default.hash(temporaryPassword, 12);
        const adminEmail = demo.email.trim().toLowerCase();
        const slugBase = demo.organization_name
            .toLowerCase()
            .normalize('NFKD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/(^-|-$)/g, '')
            .slice(0, 80) || 'organization';
        const slug = `${slugBase}-${(0, node_crypto_1.randomUUID)().slice(0, 8)}`;
        const institutionResult = await connection.query(`SELECT * FROM public.fn_create_institute_with_admin_profile(
         $1::text, $2::text, $3::text, $4::text, $5::text, $6::text,
         $7::text, $8::text, $9::text, $10::text, $11::smallint, $12::text,
         $13::text, $14::text, $15::text, $16::jsonb, $17::jsonb, $18::jsonb,
         $19::jsonb, $20::jsonb, $21::jsonb, $22::text, $23::text, $24::text,
         $25::text
       )`, [
            demo.organization_name,
            slug,
            'school',
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            demo.email,
            demo.phone,
            null,
            JSON.stringify({}),
            JSON.stringify([]),
            JSON.stringify([]),
            JSON.stringify([]),
            JSON.stringify({}),
            JSON.stringify([]),
            'active',
            demo.contact_name,
            adminEmail,
            passwordHash,
        ]);
        const institution = institutionResult.rows[0];
        if (!institution)
            throw new Error('Institution creation returned no result.');
        await connection.query(`UPDATE public.institute_users
       SET course_access_scope = 'all'
       WHERE id = $1::uuid AND institute_id = $2::uuid`, [institution.admin_user_id, institution.institute_id]);
        await (0, permissionHelper_1.ensureDefaultTeacherRole)(connection, institution.institute_id);
        await connection.query(`INSERT INTO public.institute_system_settings (institute_id, admission_form_settings)
       VALUES ($1::uuid, jsonb_build_object('portal_online_admission_enabled', false))
       ON CONFLICT (institute_id) DO UPDATE
       SET admission_form_settings = COALESCE(public.institute_system_settings.admission_form_settings, '{}'::jsonb)
         || jsonb_build_object('portal_online_admission_enabled', false)`, [institution.institute_id]);
        await connection.query(`INSERT INTO public.platform_subscriptions
         (institute_id, pricing_tier_id, status, starts_at, ends_at, trial_ends_at, notes)
       VALUES (
         $1::uuid,
         $2::uuid,
         $3::text,
         CURRENT_DATE,
         CASE
           WHEN $3::text <> 'active' THEN NULL
           WHEN $4::text = 'monthly' THEN (CURRENT_DATE + INTERVAL '1 month')::date
           WHEN $4::text = 'quarterly' THEN (CURRENT_DATE + INTERVAL '3 months')::date
           WHEN $4::text = 'yearly' THEN (CURRENT_DATE + INTERVAL '1 year')::date
           ELSE NULL
         END,
         CASE WHEN $3::text = 'trial' THEN CURRENT_DATE + $5::integer ELSE NULL END,
         'Activated from demo request'
       )`, [
            institution.institute_id,
            plan.id,
            body.activation_type,
            plan.billing_interval,
            body.trial_days ?? plan.trial_days,
        ]);
        await connection.query(`UPDATE public.platform_demo_requests
       SET status = 'converted', updated_at = CURRENT_TIMESTAMP
       WHERE id = $1::uuid`, [demoId]);
        const institutionNotificationCreated = await (0, platformNotificationService_1.createPlatformNotification)({
            title: 'Institution created from demo',
            message: `${institution.institute_name} was created from a demo request.`,
            type: 'success',
        }, connection);
        const demoNotificationCreated = await (0, platformNotificationService_1.createPlatformNotification)({
            title: 'Demo request converted',
            message: `${demo.organization_name} was converted to an institution.`,
            type: 'info',
        }, connection);
        if (!institutionNotificationCreated || !demoNotificationCreated) {
            throw new Error('Demo activation notifications could not be recorded.');
        }
        await connection.query('COMMIT');
        transactionActive = false;
        res.status(201).json({
            success: true,
            message: body.activation_type === 'trial'
                ? 'Organization and trial activated successfully.'
                : 'Organization and subscription activated successfully.',
            data: {
                institution_id: institution.institute_id,
                institution_slug: institution.institute_slug,
                subscription_status: body.activation_type,
                trial_days: body.activation_type === 'trial' ? body.trial_days : null,
                admin_email: adminEmail,
                temporary_password: temporaryPassword,
            },
        });
    }
    catch (error) {
        if (connection && transactionActive) {
            await connection.query('ROLLBACK').catch((rollbackError) => {
                logger.error({ rollbackError, demoId }, 'Demo activation rollback failed');
            });
        }
        const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
        if (code === '23505') {
            res.status(409).json({
                success: false,
                message: 'The organization or administrator email is already registered.',
            });
            return;
        }
        if (code === '23503' || code === '22023') {
            res.status(400).json({ success: false, message: 'The selected organization type or plan is invalid.' });
            return;
        }
        logger.error({ error, demoId }, 'Demo request activation failed');
        res.status(500).json({ success: false, message: 'Unable to activate this demo request right now.' });
    }
    finally {
        connection?.release();
    }
};
const addDemoFollowUp = async (req, res) => {
    const demoId = String(req.params.id);
    if (!uuidPattern.test(demoId)) {
        res.status(400).json({ success: false, message: 'Invalid demo request ID.' });
        return;
    }
    const { note } = req.body;
    const claims = req.user;
    const createdByName = typeof claims?.name === 'string' ? claims.name.trim() || null : null;
    const createdByEmail = typeof claims?.email === 'string'
        ? claims.email.trim().toLowerCase() || null
        : null;
    try {
        const result = await db_1.default.query(`WITH updated_request AS (
         UPDATE public.platform_demo_requests
        SET updated_at = CURRENT_TIMESTAMP
         WHERE id = $1::UUID
         RETURNING id
       )
       INSERT INTO public.platform_demo_follow_up_logs (
         demo_request_id, note, created_by_name, created_by_email
       )
       SELECT id, $2::TEXT, $3::TEXT, $4::TEXT
       FROM updated_request
       RETURNING id, demo_request_id, note, created_by_name, created_by_email, created_at`, [demoId, note, createdByName, createdByEmail]);
        const log = result.rows[0];
        if (!log) {
            res.status(404).json({ success: false, message: 'Demo request not found.' });
            return;
        }
        const notificationCreated = await (0, platformNotificationService_1.createPlatformNotification)({
            title: 'Demo follow-up added',
            message: `A follow-up was added to demo request ${demoId}.`,
            type: 'info',
        });
        res.status(201).json({
            success: true,
            message: notificationCreated
                ? 'Follow-up saved successfully.'
                : 'Follow-up saved, but its notification could not be recorded.',
            data: log,
        });
    }
    catch (error) {
        logger.error({ error, demoId }, 'Demo follow-up log creation failed');
        res.status(500).json({ success: false, message: 'Unable to save this follow-up right now.' });
    }
};
const rescheduleDemo = async (req, res) => {
    const demoId = String(req.params.id);
    if (!uuidPattern.test(demoId)) {
        res.status(400).json({ success: false, message: 'Invalid demo request ID.' });
        return;
    }
    const { demo_scheduled_at: scheduledAt } = req.body;
    const claims = req.user;
    const createdByName = typeof claims?.name === 'string' ? claims.name.trim() || null : null;
    const createdByEmail = typeof claims?.email === 'string'
        ? claims.email.trim().toLowerCase() || null
        : null;
    let connection = null;
    try {
        connection = await db_1.default.connect();
        await connection.query('BEGIN');
        const existingResult = await connection.query(`SELECT status, organization_name, demo_scheduled_at
       FROM public.platform_demo_requests
       WHERE id = $1::UUID
       FOR UPDATE`, [demoId]);
        const existing = existingResult.rows[0];
        if (!existing) {
            await connection.query('ROLLBACK');
            res.status(404).json({ success: false, message: 'Demo request not found.' });
            return;
        }
        if (existing.status === 'converted' || existing.status === 'closed') {
            await connection.query('ROLLBACK');
            res.status(409).json({
                success: false,
                message: 'Converted or closed demo requests cannot be scheduled.',
            });
            return;
        }
        await connection.query(`UPDATE public.platform_demo_requests
       SET demo_scheduled_at = $2::TIMESTAMPTZ,
           status = 'scheduled',
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $1::UUID`, [demoId, scheduledAt]);
        const nextSchedule = new Date(scheduledAt).toISOString();
        const previousSchedule = existing.demo_scheduled_at
            ? new Date(existing.demo_scheduled_at).toISOString()
            : null;
        await connection.query(`INSERT INTO public.platform_demo_schedule_history (
         demo_request_id, previous_scheduled_at, scheduled_at, changed_by_name, changed_by_email
       ) VALUES ($1::UUID, $2::TIMESTAMPTZ, $3::TIMESTAMPTZ, $4::TEXT, $5::TEXT)`, [demoId, previousSchedule, scheduledAt, createdByName, createdByEmail]);
        await connection.query('COMMIT');
        const notificationCreated = await (0, platformNotificationService_1.createPlatformNotification)({
            title: previousSchedule ? 'Demo rescheduled' : 'Demo scheduled',
            message: `${existing.organization_name} demo is scheduled for ${nextSchedule}.`,
            type: 'info',
        });
        res.status(200).json({
            success: true,
            message: notificationCreated
                ? previousSchedule ? 'Demo rescheduled successfully.' : 'Demo scheduled successfully.'
                : 'Demo schedule saved, but its notification could not be recorded.',
        });
    }
    catch (error) {
        if (connection)
            await connection.query('ROLLBACK').catch(() => undefined);
        logger.error({ error, demoId }, 'Demo rescheduling failed');
        res.status(500).json({ success: false, message: 'Unable to reschedule this demo right now.' });
    }
    finally {
        connection?.release();
    }
};
const getProfile = async (req, res) => {
    const email = getProfileEmail(req);
    if (!email) {
        res.status(401).json({ success: false, message: 'The current admin profile is unavailable.' });
        return;
    }
    try {
        const result = await db_1.default.query('SELECT * FROM public.fn_platform_admin_profile_get($1::text)', [email]);
        const claims = req.user;
        res.status(200).json({
            success: true,
            data: result.rows[0] ?? {
                email,
                name: claims.name || email,
                phone: null,
            },
        });
    }
    catch (error) {
        logger.error({ error }, 'Super admin profile load failed');
        res.status(500).json({ success: false, message: 'Unable to load your profile right now.' });
    }
};
const updateProfile = async (req, res) => {
    const email = getProfileEmail(req);
    if (!email) {
        res.status(401).json({ success: false, message: 'The current admin profile is unavailable.' });
        return;
    }
    try {
        const result = await db_1.default.query('SELECT * FROM public.fn_platform_admin_profile_update($1::text, $2::text, $3::text)', [email, req.body.name, req.body.phone || null]);
        if (!result.rows[0]) {
            res.status(404).json({ success: false, message: 'The admin profile was not found.' });
            return;
        }
        res.status(200).json({ success: true, data: result.rows[0] });
    }
    catch (error) {
        logger.error({ error }, 'Super admin profile update failed');
        res.status(500).json({ success: false, message: 'Unable to update your profile right now.' });
    }
};
const changePassword = async (req, res) => {
    const email = getProfileEmail(req);
    const claims = req.user;
    if (!email || !claims) {
        res.status(401).json({ success: false, message: 'The current admin profile is unavailable.' });
        return;
    }
    try {
        let currentHash = null;
        if (claims.is_platform_owner === true) {
            const override = await db_1.default.query('SELECT public.fn_platform_admin_profile_password_override($1::text) AS password_hash', [email]);
            currentHash =
                override.rows[0]?.password_hash ??
                    (process.env.SUPER_ADMIN_EMAIL?.toLowerCase() === email
                        ? process.env.SUPER_ADMIN_PASSWORD_HASH ?? null
                        : null);
        }
        else {
            const result = await db_1.default.query('SELECT password_hash FROM public.fn_platform_admin_auth_by_email($1::text)', [email]);
            currentHash = result.rows[0]?.password_hash ?? null;
        }
        const { current_password: currentPassword, new_password: newPassword } = req.body;
        if (!currentHash || !(await bcryptjs_1.default.compare(currentPassword, currentHash))) {
            res.status(400).json({ success: false, message: 'The current password is incorrect.' });
            return;
        }
        const newHash = await bcryptjs_1.default.hash(newPassword, 12);
        await db_1.default.query('SELECT public.fn_platform_admin_profile_change_password($1::text, $2::text)', [email, newHash]);
        res.status(200).json({ success: true, message: 'Password changed successfully.' });
    }
    catch (error) {
        logger.error({ error }, 'Super admin password change failed');
        res.status(500).json({ success: false, message: 'Unable to change your password right now.' });
    }
};
exports.default = {
    list,
    getNotificationFeed,
    getOptions,
    create,
    update,
    updateTrialDays,
    remove,
    activateDemo,
    addDemoFollowUp,
    rescheduleDemo,
    getProfile,
    updateProfile,
    changePassword,
};
//# sourceMappingURL=superAdminModuleService.js.map