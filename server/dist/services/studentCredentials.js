"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getStaffLoginUrl = exports.getStudentLoginUrl = exports.createStudentPassword = void 0;
const node_crypto_1 = require("node:crypto");
const createStudentPassword = () => {
    const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
    const digits = '23456789';
    const characters = [
        letters[(0, node_crypto_1.randomInt)(letters.length)],
        digits[(0, node_crypto_1.randomInt)(digits.length)],
        ...Array.from({ length: 4 }, () => {
            const alphabet = letters + digits;
            return alphabet[(0, node_crypto_1.randomInt)(alphabet.length)];
        }),
    ];
    for (let index = characters.length - 1; index > 0; index -= 1) {
        const swapIndex = (0, node_crypto_1.randomInt)(index + 1);
        [characters[index], characters[swapIndex]] = [characters[swapIndex], characters[index]];
    }
    return characters.join('');
};
exports.createStudentPassword = createStudentPassword;
const readOriginHeader = (req) => {
    if (typeof req.get === 'function') {
        return req.get('origin');
    }
    const rawOrigin = req.headers?.origin;
    return Array.isArray(rawOrigin) ? rawOrigin[0] : rawOrigin;
};
const resolveTenantLoginUrl = (req, institutionSlug, loginPath) => {
    const slug = institutionSlug.trim().toLowerCase();
    const origin = readOriginHeader(req);
    if (origin) {
        try {
            const parsedOrigin = new URL(origin);
            const hostname = parsedOrigin.hostname.toLowerCase();
            const isTenantSubdomain = hostname === `${slug}.localhost` || hostname.startsWith(`${slug}.`);
            if ((parsedOrigin.protocol === 'http:' || parsedOrigin.protocol === 'https:') &&
                isTenantSubdomain) {
                return new URL(loginPath, parsedOrigin.origin).toString();
            }
        }
        catch {
            // Use the configured tenant URL when the request Origin is invalid.
        }
    }
    const configuredUrl = process.env.CLIENT_APP_URL || process.env.FRONTEND_URL || process.env.WEB_APP_URL;
    if (configuredUrl) {
        try {
            const frontend = new URL(configuredUrl);
            const hostname = frontend.hostname.toLowerCase();
            if (hostname === 'localhost' || hostname === '127.0.0.1') {
                frontend.hostname = `${slug}.localhost`;
            }
            else if (!hostname.startsWith(`${slug}.`)) {
                frontend.hostname = `${slug}.${hostname}`;
            }
            frontend.pathname = loginPath;
            frontend.search = '';
            frontend.hash = '';
            return frontend.toString();
        }
        catch {
            // Fall back to the standard local tenant URL.
        }
    }
    return `http://${slug}.localhost:5173${loginPath}`;
};
const getStudentLoginUrl = (req, institutionSlug) => resolveTenantLoginUrl(req, institutionSlug, '/student/login');
exports.getStudentLoginUrl = getStudentLoginUrl;
const getStaffLoginUrl = (req, institutionSlug, roleName) => {
    const roleSlug = roleName
        ? roleName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
        : 'role';
    const loginPath = roleSlug && roleSlug !== 'role' ? `/${roleSlug}/login` : '/role/login';
    return resolveTenantLoginUrl(req, institutionSlug, loginPath);
};
exports.getStaffLoginUrl = getStaffLoginUrl;
//# sourceMappingURL=studentCredentials.js.map