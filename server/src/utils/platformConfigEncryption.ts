import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const getEncryptionKey = (): Buffer => {
  const configuredKey = process.env.PLATFORM_CONFIG_ENCRYPTION_KEY;
  if (!configuredKey || !/^[0-9a-f]{64}$/i.test(configuredKey)) {
    throw new Error('PLATFORM_CONFIG_ENCRYPTION_KEY must be configured as 64 hexadecimal characters.');
  }
  return Buffer.from(configuredKey, 'hex');
};

export const encryptPlatformConfigSecret = (value: string): string => {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64')}:${tag.toString('base64')}:${ciphertext.toString('base64')}`;
};

export const decryptPlatformConfigSecret = (value: string): string => {
  const [version, encodedIv, encodedTag, encodedCiphertext, ...extra] = value.split(':');
  if (
    version !== 'v1' ||
    !encodedIv ||
    !encodedTag ||
    encodedCiphertext === undefined ||
    extra.length > 0
  ) {
    throw new Error('Stored platform secret has an invalid encrypted format.');
  }

  const decipher = createDecipheriv(
    'aes-256-gcm',
    getEncryptionKey(),
    Buffer.from(encodedIv, 'base64')
  );
  decipher.setAuthTag(Buffer.from(encodedTag, 'base64'));
  return Buffer.concat([
    decipher.update(Buffer.from(encodedCiphertext, 'base64')),
    decipher.final(),
  ]).toString('utf8');
};
