"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.verifyStaffAttendanceCardQrToken = exports.createStaffAttendanceCardQrToken = exports.isStaffAttendanceCardQrToken = void 0;
const node_crypto_1 = require("node:crypto");
const passport_1 = require("@src/passport/passport");
const TOKEN_PREFIX = 'staff-card-v1';
const UUID_PATTERN = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const TOKEN_PATTERN = new RegExp(`^${TOKEN_PREFIX}\\.(${UUID_PATTERN})\\.(${UUID_PATTERN})\\.([0-9a-f]{64})$`, 'i');
const signStaffAttendanceCardQr = async (instituteId, staffId) => {
    const secret = await (0, passport_1.getJwtSecret)();
    return (0, node_crypto_1.createHmac)('sha256', secret)
        .update(`${TOKEN_PREFIX}:${instituteId.toLowerCase()}:${staffId.toLowerCase()}`)
        .digest('hex');
};
const isStaffAttendanceCardQrToken = (token) => TOKEN_PATTERN.test(token);
exports.isStaffAttendanceCardQrToken = isStaffAttendanceCardQrToken;
const createStaffAttendanceCardQrToken = async (instituteId, staffId) => {
    const signature = await signStaffAttendanceCardQr(instituteId, staffId);
    return `${TOKEN_PREFIX}.${instituteId}.${staffId}.${signature}`;
};
exports.createStaffAttendanceCardQrToken = createStaffAttendanceCardQrToken;
const verifyStaffAttendanceCardQrToken = async (token, expectedInstituteId) => {
    const match = TOKEN_PATTERN.exec(token);
    if (!match)
        return null;
    const [, tokenInstituteId, tokenStaffId, signatureHex] = match;
    if (!tokenInstituteId || !tokenStaffId || !signatureHex)
        return null;
    const instituteId = tokenInstituteId.toLowerCase();
    const staffId = tokenStaffId.toLowerCase();
    if (instituteId !== expectedInstituteId.toLowerCase())
        return null;
    const expectedSignature = Buffer.from(await signStaffAttendanceCardQr(instituteId, staffId), 'hex');
    const receivedSignature = Buffer.from(signatureHex, 'hex');
    if (!(0, node_crypto_1.timingSafeEqual)(expectedSignature, receivedSignature))
        return null;
    return { instituteId, staffId };
};
exports.verifyStaffAttendanceCardQrToken = verifyStaffAttendanceCardQrToken;
//# sourceMappingURL=staffAttendanceCardQr.js.map