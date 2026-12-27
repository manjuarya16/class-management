import { createHmac, timingSafeEqual } from 'node:crypto';
import { getJwtSecret } from '@src/passport/passport';

const TOKEN_PREFIX = 'staff-card-v1';
const UUID_PATTERN = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const TOKEN_PATTERN = new RegExp(
  `^${TOKEN_PREFIX}\\.(${UUID_PATTERN})\\.(${UUID_PATTERN})\\.([0-9a-f]{64})$`,
  'i',
);

export type StaffAttendanceCardQrClaims = {
  instituteId: string;
  staffId: string;
};

const signStaffAttendanceCardQr = async (instituteId: string, staffId: string) => {
  const secret = await getJwtSecret();
  return createHmac('sha256', secret)
    .update(`${TOKEN_PREFIX}:${instituteId.toLowerCase()}:${staffId.toLowerCase()}`)
    .digest('hex');
};

export const isStaffAttendanceCardQrToken = (token: string): boolean =>
  TOKEN_PATTERN.test(token);

export const createStaffAttendanceCardQrToken = async (
  instituteId: string,
  staffId: string,
): Promise<string> => {
  const signature = await signStaffAttendanceCardQr(instituteId, staffId);
  return `${TOKEN_PREFIX}.${instituteId}.${staffId}.${signature}`;
};

export const verifyStaffAttendanceCardQrToken = async (
  token: string,
  expectedInstituteId: string,
): Promise<StaffAttendanceCardQrClaims | null> => {
  const match = TOKEN_PATTERN.exec(token);
  if (!match) return null;

  const [, tokenInstituteId, tokenStaffId, signatureHex] = match;
  if (!tokenInstituteId || !tokenStaffId || !signatureHex) return null;

  const instituteId = tokenInstituteId.toLowerCase();
  const staffId = tokenStaffId.toLowerCase();
  if (instituteId !== expectedInstituteId.toLowerCase()) return null;

  const expectedSignature = Buffer.from(
    await signStaffAttendanceCardQr(instituteId, staffId),
    'hex',
  );
  const receivedSignature = Buffer.from(signatureHex, 'hex');
  if (!timingSafeEqual(expectedSignature, receivedSignature)) return null;

  return { instituteId, staffId };
};
