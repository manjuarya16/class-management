"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getPlatformRazorpayCredentials = void 0;
const zod_1 = require("zod");
const pino_1 = __importDefault(require("pino"));
const db_1 = __importDefault(require("@src/db/db"));
const platformConfigEncryption_1 = require("@src/utils/platformConfigEncryption");
const logger = (0, pino_1.default)();
const razorpayApiUrl = 'https://api.razorpay.com/v1/payments?count=1';
const saveSchema = zod_1.z.object({
    key_id: zod_1.z.string().trim().min(3, 'Enter a valid Razorpay Key ID.').max(255),
    key_secret: zod_1.z.string().max(500).optional(),
    is_active: zod_1.z.boolean(),
});
const testSchema = zod_1.z.object({
    key_id: zod_1.z.string().trim().min(3).max(255).optional(),
    key_secret: zod_1.z.string().max(500).optional(),
});
const getEnvironment = (keyId) => keyId.startsWith('rzp_live') ? 'live' : 'test';
const isPostgresError = (error, code) => typeof error === 'object' && error !== null && 'code' in error && error.code === code;
const getStoredConfig = async () => {
    const result = await db_1.default.query(`SELECT key_id, secret_enc, is_active
     FROM public.platform_payment_gateway_accounts
     WHERE provider = 'razorpay'`);
    return result.rows[0];
};
const getEnvironmentCredentials = () => {
    const keyId = process.env.PLATFORM_RAZORPAY_KEY_ID?.trim();
    const keySecret = process.env.PLATFORM_RAZORPAY_KEY_SECRET?.trim();
    return keyId && keySecret ? { keyId, keySecret } : null;
};
const getPlatformRazorpayCredentials = async () => {
    let stored;
    try {
        stored = await getStoredConfig();
    }
    catch (error) {
        if (isPostgresError(error, '42P01'))
            return getEnvironmentCredentials();
        throw error;
    }
    if (stored) {
        if (!stored.is_active)
            return null;
        return {
            keyId: stored.key_id,
            keySecret: (0, platformConfigEncryption_1.decryptPlatformConfigSecret)(stored.secret_enc),
        };
    }
    return getEnvironmentCredentials();
};
exports.getPlatformRazorpayCredentials = getPlatformRazorpayCredentials;
const getKeySecretForKeyId = (keyId, stored, submittedSecret) => {
    if (submittedSecret)
        return submittedSecret;
    if (stored?.key_id === keyId)
        return (0, platformConfigEncryption_1.decryptPlatformConfigSecret)(stored.secret_enc);
    const environmentCredentials = getEnvironmentCredentials();
    if (environmentCredentials?.keyId === keyId)
        return environmentCredentials.keySecret;
    return '';
};
const platformPaymentGatewayService = {
    get: async (_req, res) => {
        try {
            const stored = await getStoredConfig();
            const environmentCredentials = getEnvironmentCredentials();
            const keyId = stored?.key_id || environmentCredentials?.keyId || '';
            const hasSecret = Boolean(stored?.secret_enc || environmentCredentials?.keySecret);
            res.status(200).json({
                success: true,
                data: {
                    provider: 'razorpay',
                    key_id: keyId,
                    is_active: stored?.is_active ?? Boolean(environmentCredentials),
                    has_secret: hasSecret,
                    environment: getEnvironment(keyId),
                    source: stored ? 'database' : environmentCredentials ? 'environment' : 'unconfigured',
                },
            });
        }
        catch (error) {
            if (isPostgresError(error, '42P01')) {
                res.status(503).json({
                    success: false,
                    message: 'Apply migration 018_platform_payment_gateway.sql to configure platform payments.',
                });
                return;
            }
            logger.error({ error }, 'Platform payment gateway settings load failed');
            res.status(500).json({ success: false, message: 'Unable to load payment gateway settings.' });
        }
    },
    save: async (req, res) => {
        const validation = saveSchema.safeParse(req.body);
        if (!validation.success) {
            res.status(400).json({
                success: false,
                message: validation.error.issues[0]?.message || 'Invalid payment gateway settings.',
            });
            return;
        }
        try {
            const stored = await getStoredConfig();
            const keyId = validation.data.key_id;
            const submittedSecret = validation.data.key_secret?.trim() || '';
            const secret = getKeySecretForKeyId(keyId, stored, submittedSecret);
            if (!secret) {
                res.status(400).json({
                    success: false,
                    message: 'Enter the Razorpay Key Secret before saving this Key ID.',
                });
                return;
            }
            const encryptedSecret = stored?.key_id === keyId && !submittedSecret
                ? stored.secret_enc
                : (0, platformConfigEncryption_1.encryptPlatformConfigSecret)(secret);
            await db_1.default.query(`INSERT INTO public.platform_payment_gateway_accounts
           (provider, key_id, secret_enc, is_active)
         VALUES ('razorpay', $1, $2, $3)
         ON CONFLICT (provider) DO UPDATE SET
           key_id = EXCLUDED.key_id,
           secret_enc = EXCLUDED.secret_enc,
           is_active = EXCLUDED.is_active,
           updated_at = CURRENT_TIMESTAMP`, [keyId, encryptedSecret, validation.data.is_active]);
            res.status(200).json({
                success: true,
                message: 'Platform Razorpay configuration saved successfully.',
            });
        }
        catch (error) {
            if (isPostgresError(error, '42P01')) {
                res.status(503).json({
                    success: false,
                    message: 'Apply migration 018_platform_payment_gateway.sql to configure platform payments.',
                });
                return;
            }
            if (error instanceof Error &&
                error.message === 'PLATFORM_CONFIG_ENCRYPTION_KEY must be configured as 64 hexadecimal characters.') {
                logger.error({ error }, 'Platform payment gateway encryption key is missing or invalid');
                res.status(503).json({
                    success: false,
                    message: 'Configure PLATFORM_CONFIG_ENCRYPTION_KEY as 64 hexadecimal characters and restart the server.',
                });
                return;
            }
            logger.error({ error }, 'Platform payment gateway settings save failed');
            res.status(500).json({ success: false, message: 'Unable to save payment gateway settings.' });
        }
    },
    test: async (req, res) => {
        const validation = testSchema.safeParse(req.body);
        if (!validation.success) {
            res.status(400).json({
                success: false,
                message: validation.error.issues[0]?.message || 'Invalid Razorpay test credentials.',
            });
            return;
        }
        try {
            const stored = await getStoredConfig();
            const environmentCredentials = getEnvironmentCredentials();
            const keyId = validation.data.key_id || stored?.key_id || environmentCredentials?.keyId || '';
            const keySecret = getKeySecretForKeyId(keyId, stored, validation.data.key_secret?.trim() || '');
            if (!keyId || !keySecret) {
                res.status(400).json({
                    success: false,
                    message: 'Both Razorpay Key ID and Key Secret are required to test the connection.',
                });
                return;
            }
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 10000);
            try {
                const response = await fetch(razorpayApiUrl, {
                    headers: {
                        Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`,
                    },
                    signal: controller.signal,
                });
                const payload = await response.json().catch(() => null);
                if (!response.ok) {
                    const errorMessage = typeof payload === 'object' &&
                        payload !== null &&
                        'error' in payload &&
                        typeof payload.error === 'object' &&
                        payload.error !== null &&
                        'description' in payload.error &&
                        typeof payload.error.description === 'string'
                        ? payload.error.description
                        : 'Razorpay rejected the supplied credentials.';
                    res.status(400).json({ success: false, message: errorMessage });
                    return;
                }
                res.status(200).json({
                    success: true,
                    message: `Razorpay ${getEnvironment(keyId)} credentials are valid.`,
                });
            }
            catch (error) {
                res.status(502).json({
                    success: false,
                    message: error instanceof Error && error.name === 'AbortError'
                        ? 'Razorpay connection test timed out.'
                        : 'Unable to connect to Razorpay.',
                });
            }
            finally {
                clearTimeout(timeout);
            }
        }
        catch (error) {
            if (isPostgresError(error, '42P01')) {
                res.status(503).json({
                    success: false,
                    message: 'Apply migration 018_platform_payment_gateway.sql to configure platform payments.',
                });
                return;
            }
            logger.error({ error }, 'Platform payment gateway test failed');
            res.status(500).json({ success: false, message: 'Unable to test payment gateway settings.' });
        }
    },
};
exports.default = platformPaymentGatewayService;
//# sourceMappingURL=platformPaymentGatewayService.js.map