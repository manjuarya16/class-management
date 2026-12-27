"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getActiveInstituteRazorpay = void 0;
const node_crypto_1 = require("node:crypto");
const zod_1 = require("zod");
const db_1 = __importDefault(require("../db/db"));
const settingsSchema_1 = require("@src/schemas/settingsSchema");
const userScope_1 = require("@src/utils/userScope");
const permissionHelper_1 = require("@src/services/permissionHelper");
const isUnrestrictedAdmin = (req) => {
    if ((0, userScope_1.isUserScopeRestricted)(req))
        return false;
    const user = req.user;
    return user?.is_full_admin === true || (0, permissionHelper_1.isFullAdminRole)(user?.role_name, user?.id, user?.institute_id);
};
const uuidSchema = zod_1.z.string().uuid();
const secretKey = () => {
    const secret = process.env.PAYMENT_GATEWAY_ENCRYPTION_KEY || process.env.SMTP_CONFIG_ENCRYPTION_KEY || process.env.JWT_SECRET_KEY || process.env.jwt_secret_key || process.env.JWT_SECRET;
    if (!secret)
        throw new Error('Set JWT_SECRET to encrypt gateway credentials');
    return (0, node_crypto_1.scryptSync)(secret, 'institute-payment-gateway-v1', 32);
};
const encrypt = (value) => {
    const iv = (0, node_crypto_1.randomBytes)(12);
    const cipher = (0, node_crypto_1.createCipheriv)('aes-256-gcm', secretKey(), iv);
    const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    return [iv, cipher.getAuthTag(), ciphertext].map(part => part.toString('base64')).join('.');
};
const decrypt = (value) => {
    const parts = value.split('.');
    if (parts.length !== 3 || parts.some(part => !part)) {
        throw new Error('Stored secret has an invalid encrypted format');
    }
    const iv = Buffer.from(parts[0], 'base64');
    const tag = Buffer.from(parts[1], 'base64');
    const ciphertext = Buffer.from(parts[2], 'base64');
    const decipher = (0, node_crypto_1.createDecipheriv)('aes-256-gcm', secretKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
};
const getInstituteId = (req, res) => {
    const id = req.user?.institute_id;
    if (typeof id !== 'string' || !uuidSchema.safeParse(id).success) {
        res.status(id ? 403 : 401).json({ success: false, message: 'A valid institution session is required' });
        return null;
    }
    return id;
};
const paymentGatewayService = {
    get: async (req, res) => {
        const instituteId = getInstituteId(req, res);
        if (!instituteId)
            return;
        let client = null;
        try {
            client = await db_1.default.connect();
            const result = await client.query(`SELECT public.fn_get_payment_gateway($1::uuid, 'razorpay') AS row`, [instituteId]);
            const row = result.rows[0]?.row;
            if (!row) {
                res.json({
                    success: true,
                    data: {
                        provider: 'razorpay',
                        key_id: '',
                        is_active: false,
                        has_secret: false,
                        has_webhook_secret: false,
                        environment: 'test',
                    },
                });
                return;
            }
            const environment = row.key_id?.startsWith('rzp_live') ? 'live' : 'test';
            let decryptedSecret = '';
            if (row.secret_enc) {
                try {
                    decryptedSecret = decrypt(row.secret_enc);
                }
                catch (e) {
                    console.warn('Could not decrypt secret_enc', e);
                }
            }
            let decryptedWebhookSecret = '';
            if (row.webhook_secret_enc) {
                try {
                    decryptedWebhookSecret = decrypt(row.webhook_secret_enc);
                }
                catch (e) {
                    console.warn('Could not decrypt webhook_secret_enc', e);
                }
            }
            const showSecrets = isUnrestrictedAdmin(req);
            res.json({
                success: true,
                data: {
                    id: row.id,
                    provider: row.provider,
                    key_id: showSecrets ? row.key_id : '',
                    key_secret: showSecrets ? decryptedSecret : '',
                    webhook_secret: showSecrets ? decryptedWebhookSecret : '',
                    is_active: row.is_active,
                    has_secret: Boolean(row.secret_enc),
                    has_webhook_secret: Boolean(row.webhook_secret_enc),
                    environment,
                },
            });
        }
        catch (error) {
            console.error('Could not load payment gateway settings', error);
            res.status(500).json({ success: false, message: 'Unable to load payment gateway settings' });
        }
        finally {
            client?.release();
        }
    },
    save: async (req, res) => {
        const instituteId = getInstituteId(req, res);
        if (!instituteId)
            return;
        if (!isUnrestrictedAdmin(req)) {
            res.status(403).json({ success: false, message: 'Permission denied: only unrestricted full admins can save payment gateway settings.' });
            return;
        }
        const parsed = settingsSchema_1.paymentGatewaySchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({
                success: false,
                message: parsed.error.issues[0]?.message ?? 'Invalid payment gateway settings',
            });
            return;
        }
        let client = null;
        try {
            client = await db_1.default.connect();
            const priorRes = await client.query(`SELECT public.fn_get_payment_gateway($1::uuid, 'razorpay') AS row`, [instituteId]);
            const prior = priorRes.rows[0]?.row;
            // Determine encrypted secret
            let encryptedSecret;
            if (parsed.data.key_secret && parsed.data.key_secret.trim().length > 0) {
                encryptedSecret = encrypt(parsed.data.key_secret.trim());
            }
            else if (prior?.secret_enc) {
                encryptedSecret = prior.secret_enc;
            }
            else {
                res.status(400).json({ success: false, message: 'Key Secret is required' });
                return;
            }
            // Determine encrypted webhook secret
            let encryptedWebhookSecret = null;
            if (parsed.data.webhook_secret && parsed.data.webhook_secret.trim().length > 0) {
                encryptedWebhookSecret = encrypt(parsed.data.webhook_secret.trim());
            }
            else if (prior?.webhook_secret_enc) {
                encryptedWebhookSecret = prior.webhook_secret_enc;
            }
            await client.query(`SELECT public.fn_save_payment_gateway($1::uuid, 'razorpay', $2::text, $3::text, $4::text, $5::boolean)`, [
                instituteId,
                parsed.data.key_id.trim(),
                encryptedSecret,
                encryptedWebhookSecret,
                parsed.data.is_active,
            ]);
            res.json({
                success: true,
                message: 'Razorpay configuration saved successfully',
            });
        }
        catch (error) {
            console.error('Could not save payment gateway settings', error);
            res.status(500).json({
                success: false,
                message: error instanceof Error ? error.message : 'Unable to save payment gateway settings',
            });
        }
        finally {
            client?.release();
        }
    },
    test: async (req, res) => {
        const instituteId = getInstituteId(req, res);
        if (!instituteId)
            return;
        if (!isUnrestrictedAdmin(req)) {
            res.status(403).json({ success: false, message: 'Permission denied: only unrestricted full admins can test payment gateway settings.' });
            return;
        }
        let client;
        try {
            client = await db_1.default.connect();
            const priorRes = await client.query(`SELECT key_id, secret_enc FROM public.fn_get_payment_gateway($1::uuid)`, [instituteId]);
            let keyId = req.body?.key_id ? String(req.body.key_id).trim() : '';
            let secret = req.body?.key_secret ? String(req.body.key_secret).trim() : '';
            if (!keyId && priorRes.rows[0]?.key_id) {
                keyId = priorRes.rows[0].key_id;
            }
            if (!secret && priorRes.rows[0]?.secret_enc) {
                secret = decrypt(priorRes.rows[0].secret_enc);
            }
            if (!keyId || !secret) {
                res.status(400).json({
                    success: false,
                    message: 'Both Key ID and Key Secret must be provided to test the connection.',
                });
                return;
            }
            // Verify credentials with Razorpay API (HTTP Basic Auth)
            const authHeader = 'Basic ' + Buffer.from(`${keyId}:${secret}`).toString('base64');
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 10000);
            try {
                const response = await fetch('https://api.razorpay.com/v1/payments?count=1', {
                    method: 'GET',
                    headers: {
                        Authorization: authHeader,
                        'Content-Type': 'application/json',
                    },
                    signal: controller.signal,
                });
                clearTimeout(timeoutId);
                if (response.ok) {
                    const env = keyId.startsWith('rzp_live') ? 'Live' : 'Test';
                    res.json({
                        success: true,
                        message: `Connection successful! Validated ${env} credentials with Razorpay.`,
                    });
                }
                else {
                    const data = await response.json().catch(() => null);
                    const desc = data?.error?.description || 'Invalid Key ID or Key Secret';
                    res.status(400).json({
                        success: false,
                        message: `Razorpay rejected credentials: ${desc}`,
                    });
                }
            }
            catch (fetchErr) {
                clearTimeout(timeoutId);
                const isAbort = fetchErr?.name === 'AbortError';
                res.status(502).json({
                    success: false,
                    message: isAbort
                        ? 'Connection timed out while reaching Razorpay servers.'
                        : `Network error connecting to Razorpay: ${fetchErr?.message || 'Unknown error'}`,
                });
            }
        }
        catch (error) {
            console.error('Error testing Razorpay connection', error);
            res.status(500).json({
                success: false,
                message: error instanceof Error ? error.message : 'Failed to test connection',
            });
        }
        finally {
            client?.release();
        }
    },
};
const getActiveInstituteRazorpay = async (instituteId) => {
    let client;
    try {
        client = await db_1.default.connect();
        const result = await client.query(`SELECT key_id, secret_enc, webhook_secret_enc, is_active FROM public.fn_get_payment_gateway($1::uuid)`, [instituteId]);
        if (result.rows.length === 0)
            return null;
        const row = result.rows[0];
        if (!row || !row.is_active || !row.key_id || !row.secret_enc)
            return null;
        const keySecret = decrypt(row.secret_enc);
        let webhookSecret = undefined;
        if (row.webhook_secret_enc) {
            try {
                webhookSecret = decrypt(row.webhook_secret_enc);
            }
            catch {
                // ignore
            }
        }
        return {
            key_id: String(row.key_id),
            key_secret: keySecret,
            ...(webhookSecret ? { webhook_secret: webhookSecret } : {}),
        };
    }
    catch (err) {
        console.error('Failed to decrypt Razorpay credentials for institute', instituteId, err);
        return null;
    }
    finally {
        client?.release();
    }
};
exports.getActiveInstituteRazorpay = getActiveInstituteRazorpay;
exports.default = paymentGatewayService;
//# sourceMappingURL=paymentGatewayService.js.map