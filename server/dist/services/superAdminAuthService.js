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
const platformPermissions_1 = require("@src/constants/platformPermissions");
const logger = (0, pino_1.default)();
const isDisabled = (active) => active === false ||
    active === 0 ||
    active === null ||
    (typeof active === 'string' && ['false', '0', 'suspended'].includes(active.toLowerCase()));
const superAdminAuthService = {
    login: async (req, res) => {
        const { email, password } = req.body;
        const normalizedEmail = email.toLowerCase();
        const configuredEmail = process.env.SUPER_ADMIN_EMAIL;
        const configuredPasswordHash = process.env.SUPER_ADMIN_PASSWORD_HASH;
        try {
            let user = null;
            let passwordHash = null;
            if (configuredEmail &&
                configuredPasswordHash &&
                normalizedEmail === configuredEmail.toLowerCase()) {
                let profile;
                try {
                    const [overrideResult, profileResult] = await Promise.all([
                        db_1.default.query('SELECT public.fn_platform_admin_profile_password_override($1::text) AS password_hash', [normalizedEmail]),
                        db_1.default.query('SELECT name, phone FROM public.fn_platform_admin_profile_get($1::text)', [normalizedEmail]),
                    ]);
                    passwordHash = overrideResult.rows[0]?.password_hash ?? configuredPasswordHash;
                    profile = profileResult.rows[0];
                }
                catch (error) {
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
                    permissions: [...platformPermissions_1.PLATFORM_PERMISSIONS],
                };
            }
            else {
                const result = await db_1.default.query('SELECT * FROM public.fn_platform_admin_auth_by_email($1::text)', [normalizedEmail]);
                const row = result.rows[0];
                if (row && !isDisabled(row.is_active)) {
                    const { password_hash: storedPasswordHash, ...safeUser } = row;
                    user = safeUser;
                    passwordHash = storedPasswordHash;
                }
            }
            if (!user || !passwordHash || !(await bcryptjs_1.default.compare(password, passwordHash))) {
                res.status(401).json({ success: false, message: 'Invalid email or password' });
                return;
            }
            if (user.id !== 'root') {
                await db_1.default.query('SELECT public.fn_platform_admin_update_last_login($1::uuid)', [user.id]);
            }
            const superAdminUser = {
                ...user,
                permissions: user.permissions ?? [],
                is_platform_owner: user.id === 'root',
                is_super_admin: true,
            };
            const token = jsonwebtoken_1.default.sign(superAdminUser, await (0, passport_1.getJwtSecret)(), { expiresIn: '24h' });
            res.status(200).json({
                success: true,
                message: 'Super Admin login successful',
                token,
                user: superAdminUser,
            });
        }
        catch (error) {
            logger.error({ error }, 'Super admin login failed');
            res.status(500).json({ success: false, message: 'Unable to sign in right now' });
        }
    },
};
exports.default = superAdminAuthService;
//# sourceMappingURL=superAdminAuthService.js.map