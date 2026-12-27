"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.hashAttendanceQrToken = exports.createAttendanceQrToken = void 0;
const node_crypto_1 = require("node:crypto");
const createAttendanceQrToken = () => {
    const token = (0, node_crypto_1.randomBytes)(32).toString('hex');
    return {
        token,
        tokenHash: (0, node_crypto_1.createHash)('sha256').update(token).digest('hex'),
    };
};
exports.createAttendanceQrToken = createAttendanceQrToken;
const hashAttendanceQrToken = (token) => (0, node_crypto_1.createHash)('sha256').update(token).digest('hex');
exports.hashAttendanceQrToken = hashAttendanceQrToken;
//# sourceMappingURL=attendanceQrToken.js.map