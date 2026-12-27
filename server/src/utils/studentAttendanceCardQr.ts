import { createHmac, timingSafeEqual } from 'node:crypto';
import { getJwtSecret } from '@src/passport/passport';
import type { StudentAttendanceCardQrClaims } from '@src/interfaces/studentInterface';

export type { StudentAttendanceCardQrClaims };

const TOKEN_PREFIX = 'student-card-v1';
const UUID_PATTERN = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const TOKEN_PATTERN = new RegExp(
  `^${TOKEN_PREFIX}\\.(${UUID_PATTERN})\\.(${UUID_PATTERN})\\.([0-9a-f]{64})$`,
  'i',
);

const signStudentAttendanceCardQr = async (instituteId: string, studentId: string) => {
  const secret = await getJwtSecret();
  return createHmac('sha256', secret)
    .update(`${TOKEN_PREFIX}:${instituteId.toLowerCase()}:${studentId.toLowerCase()}`)
    .digest('hex');
};

export const isStudentAttendanceCardQrToken = (token: string): boolean =>
  TOKEN_PATTERN.test(token);

export const createStudentAttendanceCardQrToken = async (
  instituteId: string,
  studentId: string,
): Promise<string> => {
  const signature = await signStudentAttendanceCardQr(instituteId, studentId);
  return `${TOKEN_PREFIX}.${instituteId}.${studentId}.${signature}`;
};

export const verifyStudentAttendanceCardQrToken = async (
  token: string,
  expectedInstituteId: string,
): Promise<StudentAttendanceCardQrClaims | null> => {
  const match = TOKEN_PATTERN.exec(token);
  if (!match) return null;

  const [, tokenInstituteId, tokenStudentId, signatureHex] = match;
  if (!tokenInstituteId || !tokenStudentId || !signatureHex) return null;

  const instituteId = tokenInstituteId.toLowerCase();
  const studentId = tokenStudentId.toLowerCase();
  if (instituteId !== expectedInstituteId.toLowerCase()) return null;

  const expectedSignature = Buffer.from(
    await signStudentAttendanceCardQr(instituteId, studentId),
    'hex',
  );
  const receivedSignature = Buffer.from(signatureHex, 'hex');
  if (!timingSafeEqual(expectedSignature, receivedSignature)) return null;

  return { instituteId, studentId };
};
