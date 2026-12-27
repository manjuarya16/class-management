"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.decryptPlatformConfigSecret = exports.encryptPlatformConfigSecret = void 0;
const node_crypto_1 = require("node:crypto");
const getEncryptionKey = () => {
    const configuredKey = process.env.PLATFORM_CONFIG_ENCRYPTION_KEY;
    if (!configuredKey || !/^[0-9a-f]{64}$/i.test(configuredKey)) {
        throw new Error('PLATFORM_CONFIG_ENCRYPTION_KEY must be configured as 64 hexadecimal characters.');
    }
    return Buffer.from(configuredKey, 'hex');
};
const encryptPlatformConfigSecret = (value) => {
    const iv = (0, node_crypto_1.randomBytes)(12);
    const cipher = (0, node_crypto_1.createCipheriv)('aes-256-gcm', getEncryptionKey(), iv);
    const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `v1:${iv.toString('base64')}:${tag.toString('base64')}:${ciphertext.toString('base64')}`;
};
exports.encryptPlatformConfigSecret = encryptPlatformConfigSecret;
const decryptPlatformConfigSecret = (value) => {
    const [version, encodedIv, encodedTag, encodedCiphertext, ...extra] = value.split(':');
    if (version !== 'v1' ||
        !encodedIv ||
        !encodedTag ||
        encodedCiphertext === undefined ||
        extra.length > 0) {
        throw new Error('Stored platform secret has an invalid encrypted format.');
    }
    const decipher = (0, node_crypto_1.createDecipheriv)('aes-256-gcm', getEncryptionKey(), Buffer.from(encodedIv, 'base64'));
    decipher.setAuthTag(Buffer.from(encodedTag, 'base64'));
    return Buffer.concat([
        decipher.update(Buffer.from(encodedCiphertext, 'base64')),
        decipher.final(),
    ]).toString('utf8');
};
exports.decryptPlatformConfigSecret = decryptPlatformConfigSecret;
//# sourceMappingURL=platformConfigEncryption.js.map