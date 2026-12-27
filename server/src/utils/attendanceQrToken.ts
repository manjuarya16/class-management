import { createHash, randomBytes } from 'node:crypto';

export const createAttendanceQrToken = () => {
  const token = randomBytes(32).toString('hex');
  return {
    token,
    tokenHash: createHash('sha256').update(token).digest('hex'),
  };
};

export const hashAttendanceQrToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');
