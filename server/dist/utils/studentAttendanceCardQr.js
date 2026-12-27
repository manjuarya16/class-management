"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.verifyStudentAttendanceCardQrToken = exports.createStudentAttendanceCardQrToken = exports.isStudentAttendanceCardQrToken = void 0;
const node_crypto_1 = require("node:crypto");
const passport_1 = require("@src/passport/passport");
const TOKEN_PREFIX = 'student-card-v1';
const UUID_PATTERN = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const TOKEN_PATTERN = new RegExp(`^${TOKEN_PREFIX}\\.(${UUID_PATTERN})\\.(${UUID_PATTERN})\\.([0-9a-f]{64})$`, 'i');
const signStudentAttendanceCardQr = async (instituteId, studentId) => {
    const secret = await (0, passport_1.getJwtSecret)();
    return (0, node_crypto_1.createHmac)('sha256', secret)
        .update(`${TOKEN_PREFIX}:${instituteId.toLowerCase()}:${studentId.toLowerCase()}`)
        .digest('hex');
};
const isStudentAttendanceCardQrToken = (token) => TOKEN_PATTERN.test(token);
exports.isStudentAttendanceCardQrToken = isStudentAttendanceCardQrToken;
const createStudentAttendanceCardQrToken = async (instituteId, studentId) => {
    const signature = await signStudentAttendanceCardQr(instituteId, studentId);
    return `${TOKEN_PREFIX}.${instituteId}.${studentId}.${signature}`;
};
exports.createStudentAttendanceCardQrToken = createStudentAttendanceCardQrToken;
const verifyStudentAttendanceCardQrToken = async (token, expectedInstituteId) => {
    const match = TOKEN_PATTERN.exec(token);
    if (!match)
        return null;
    const [, tokenInstituteId, tokenStudentId, signatureHex] = match;
    if (!tokenInstituteId || !tokenStudentId || !signatureHex)
        return null;
    const instituteId = tokenInstituteId.toLowerCase();
    const studentId = tokenStudentId.toLowerCase();
    if (instituteId !== expectedInstituteId.toLowerCase())
        return null;
    const expectedSignature = Buffer.from(await signStudentAttendanceCardQr(instituteId, studentId), 'hex');
    const receivedSignature = Buffer.from(signatureHex, 'hex');
    if (!(0, node_crypto_1.timingSafeEqual)(expectedSignature, receivedSignature))
        return null;
    return { instituteId, studentId };
};
exports.verifyStudentAttendanceCardQrToken = verifyStudentAttendanceCardQrToken;
//# sourceMappingURL=studentAttendanceCardQr.js.map