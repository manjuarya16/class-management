import type { Request, Response } from 'express';
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import net from 'node:net';
import tls from 'node:tls';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import pool from '@src/db/db';
import {
  emailTemplatesPayloadSchema,
  smtpSettingsSchema,
} from '@src/schemas/settingsSchema';
import { decryptPlatformConfigSecret } from '@src/utils/platformConfigEncryption';
import { isUserScopeRestricted } from '@src/utils/userScope';
import { isFullAdminRole } from '@src/services/permissionHelper';

const isUnrestrictedAdmin = (req: Request): boolean => {
  if (isUserScopeRestricted(req)) return false;
  const user = req.user as { id?: unknown; institute_id?: unknown; role_name?: unknown; is_full_admin?: boolean } | undefined;
  return user?.is_full_admin === true || isFullAdminRole(user?.role_name, user?.id, user?.institute_id);
};

const uuidSchema = z.string().uuid();
const studentAdmissionTemplateKey = 'student_admission_account';
const studentAdmissionTemplateDeletionMarkerKey = 'student_admission_account__deleted';
const userCredentialsTemplateKey = 'user_account_credentials';
const userCredentialsTemplateDeletionMarkerKey = 'user_account_credentials__deleted';
const enquiryFollowUpTemplateKey = 'enquiry_follow_up_reminder';
const enquiryFollowUpTemplateDeletionMarkerKey = 'enquiry_follow_up_reminder__deleted';

type Settings = z.infer<typeof smtpSettingsSchema> & { password: string };
type SMTPSettingsRow = Omit<Settings, 'password'> & { password_encrypted: string; updated_at: Date };
type EmailBody = string | { text: string; html: string };
type StudentAdmissionEmail = {
  studentName: string;
  institutionName: string;
  applicationNo: string;
  academicYear?: string;
  courseName: string;
  branchName?: string | null;
  batchName?: string | null;
  timings?: string | null;
  studyMode?: string;
  email: string;
  temporaryPassword?: string | null;
  loginUrl: string;
  intro: string;
};
type AdmissionEmailTemplate = {
  template_key: string;
  name: string;
  subject: string;
  body: string;
  enabled: boolean;
};

export type UserCredentialsEmail = {
  name: string;
  institutionName: string;
  roleName: string;
  designation?: string | null;
  email: string;
  password: string;
  loginUrl: string;
  intro?: string;
};

type UserCredentialsEmailTemplate = {
  template_key: string;
  name: string;
  subject: string;
  body: string;
  enabled: boolean;
};
type EnquiryFollowUpReminderEmail = {
  greetingName: string;
  institutionName: string;
  followUpDate: string;
  enquiryReference: string;
  courseName?: string | null;
};
interface PlatformSMTPSettingsRow {
  host: string;
  port: number;
  username: string | null;
  password_enc: string | null;
  from_name: string | null;
  from_email: string;
  secure: boolean;
}

interface PlatformEmailTemplateRow {
  subject: string | null;
  body: string;
}

export class PlatformEmailTemplateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PlatformEmailTemplateError';
  }
}

export const defaultStudentAdmissionEmailTemplate = (): AdmissionEmailTemplate => ({
  template_key: studentAdmissionTemplateKey,
  name: 'Student Admission Account Details',
  subject: 'Admission received - {{applicationNo}}',
  enabled: true,
  body: `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>Your admission details</title></head>
<body style="margin:0;padding:28px 12px;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif;color:#172033;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;"><tr><td align="center">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;max-width:680px;border:1px solid #e5e7eb;border-radius:14px;background:#ffffff;border-collapse:separate;overflow:hidden;">
      <tr><td style="padding:24px 30px;border-bottom:1px solid #e5e7eb;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>
        <td style="font-size:19px;font-weight:700;letter-spacing:.2px;color:#174ea6;">{{institutionName}}</td>
        <td align="right" style="font-size:12px;color:#64748b;white-space:nowrap;">Learn &bull; Grow &bull; Achieve</td>
      </tr></table></td></tr>
      <tr><td style="padding:16px 16px 0;"><div style="padding:21px 26px;border-radius:10px;background:#f3f4f6;font-size:27px;line-height:1.25;font-weight:700;color:#111827;">Your account details</div></td></tr>
      <tr><td style="padding:24px 30px 30px;font-size:15px;line-height:1.65;color:#374151;">
        <p style="margin:0 0 12px;">Hello {{studentName}},</p><p style="margin:0 0 19px;">{{intro}}</p>
        <p style="margin:0 0 9px;font-size:16px;font-weight:700;color:#172033;">Admission details</p>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 22px;border:1px solid #e5e7eb;border-radius:9px;border-collapse:separate;overflow:hidden;font-size:14px;">
          <tr><td style="padding:13px 16px;border-bottom:1px solid #e5e7eb;font-weight:600;color:#1f2937;">Application reference</td><td style="padding:13px 16px;border-bottom:1px solid #e5e7eb;text-align:right;color:#374151;">{{applicationNo}}</td></tr>
          <tr><td style="padding:13px 16px;border-bottom:1px solid #e5e7eb;font-weight:600;color:#1f2937;">Academic year</td><td style="padding:13px 16px;border-bottom:1px solid #e5e7eb;text-align:right;color:#374151;">{{academicYear}}</td></tr>
          <tr><td style="padding:13px 16px;border-bottom:1px solid #e5e7eb;font-weight:600;color:#1f2937;">Programme</td><td style="padding:13px 16px;border-bottom:1px solid #e5e7eb;text-align:right;color:#374151;">{{courseName}}</td></tr>
          <tr><td style="padding:13px 16px;border-bottom:1px solid #e5e7eb;font-weight:600;color:#1f2937;">Branch</td><td style="padding:13px 16px;border-bottom:1px solid #e5e7eb;text-align:right;color:#374151;">{{branchName}}</td></tr>
          <tr><td style="padding:13px 16px;border-bottom:1px solid #e5e7eb;font-weight:600;color:#1f2937;">Batch</td><td style="padding:13px 16px;border-bottom:1px solid #e5e7eb;text-align:right;color:#374151;">{{batchName}}</td></tr>
          <tr><td style="padding:13px 16px;border-bottom:1px solid #e5e7eb;font-weight:600;color:#1f2937;">Timings</td><td style="padding:13px 16px;border-bottom:1px solid #e5e7eb;text-align:right;color:#374151;">{{timings}}</td></tr>
          <tr><td style="padding:13px 16px;font-weight:600;color:#1f2937;">Study mode</td><td style="padding:13px 16px;text-align:right;color:#374151;">{{studyMode}}</td></tr>
        </table>
        <p style="margin:0 0 9px;font-size:16px;font-weight:700;color:#172033;">Your student portal account</p>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 17px;border:1px solid #e5e7eb;border-radius:9px;border-collapse:separate;overflow:hidden;background:#fafafa;font-size:14px;">
          <tr><td style="padding:13px 16px;border-bottom:1px solid #e5e7eb;font-weight:600;color:#1f2937;">Email</td><td style="padding:13px 16px;border-bottom:1px solid #e5e7eb;text-align:right;word-break:break-word;color:#374151;">{{email}}</td></tr>
          <tr><td style="padding:13px 16px;font-weight:600;color:#1f2937;">Temporary password</td><td style="padding:13px 16px;text-align:right;font-weight:700;letter-spacing:1px;color:#374151;">{{temporaryPassword}}</td></tr>
        </table>
        <p style="margin:0 0 20px;color:#64748b;font-size:13px;">Please keep your password secure.</p>
        <table role="presentation" cellspacing="0" cellpadding="0" align="center" style="margin:0 auto 25px;border-collapse:separate;"><tr><td align="center" bgcolor="#2563eb" style="border-radius:8px;"><a href="{{loginUrl}}" style="display:inline-block;padding:14px 28px;border-radius:8px;color:#ffffff;text-decoration:none;font-size:15px;font-weight:700;">Sign in to your account&nbsp; &rarr;</a></td></tr></table>
        <p style="margin:0;text-align:center;color:#64748b;font-size:13px;">Regards, {{institutionName}}</p>
      </td></tr><tr><td style="padding:18px 24px;border-top:1px solid #e5e7eb;text-align:center;color:#64748b;font-size:13px;">Better learning. A brighter future.</td></tr>
    </table>
  </td></tr></table>
</body></html>`,
});

const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, character => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return entities[character] ?? character;
  });

const displayValue = (value?: string | null): string => value?.trim() || 'Not selected';

export const renderStudentAdmissionEmailTemplate = (
  details: StudentAdmissionEmail,
  template: Pick<AdmissionEmailTemplate, 'subject' | 'body'>,
): { subject: string; text: string; html: string } => {
  const hasTempPassword = Boolean(details.temporaryPassword && details.temporaryPassword.trim());
  const values: Record<string, string> = {
    studentName: details.studentName,
    institutionName: details.institutionName,
    applicationNo: details.applicationNo,
    academicYear: displayValue(details.academicYear),
    courseName: details.courseName,
    branchName: displayValue(details.branchName),
    batchName: displayValue(details.batchName),
    timings: displayValue(details.timings),
    studyMode: displayValue(details.studyMode),
    email: details.email,
    temporaryPassword: details.temporaryPassword?.trim() || '',
    loginUrl: details.loginUrl,
    intro: details.intro,
  };
  const bodySource = hasTempPassword
    ? template.body
    : template.body
        .replace(/<tr\b[^>]*>(?:(?!<\/?tr\b)[\s\S])*?{{\s*temporaryPassword\s*}}(?:(?!<\/tr>)[\s\S])*?<\/tr>/gi, '')
        .replace(/<p\b[^>]*>(?:(?!<\/p>)[\s\S])*?Please keep your password secure\.(?:(?!<\/p>)[\s\S])*?<\/p>/gi, '');
  const replace = (value: string): string =>
    value.replace(/{{\s*([a-zA-Z]+)\s*}}/g, (_match, key: string) =>
      Object.prototype.hasOwnProperty.call(values, key) ? escapeHtml(values[key]!) : '',
    );
  const html = replace(bodySource);
  const text = html
    .replace(/<\/(p|div|tr|h[1-6]|table|li)>/gi, '\n')
    .replace(/<br\s*\/?\s*>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return { subject: replace(template.subject), html, text };
};

const defaultUserCredentialsEmailTemplate = (): UserCredentialsEmailTemplate => ({
  template_key: userCredentialsTemplateKey,
  name: 'Staff / User Account Credentials',
  subject: 'Welcome to {{institutionName}} - Your Account Details ({{roleName}})',
  enabled: true,
  body: `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>Your staff account details</title></head>
<body style="margin:0;padding:28px 12px;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif;color:#172033;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;"><tr><td align="center">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;max-width:680px;border:1px solid #e5e7eb;border-radius:14px;background:#ffffff;border-collapse:separate;overflow:hidden;">
      <tr><td style="padding:24px 30px;border-bottom:1px solid #e5e7eb;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>
        <td style="font-size:19px;font-weight:700;letter-spacing:.2px;color:#174ea6;">{{institutionName}}</td>
        <td align="right" style="font-size:12px;color:#64748b;white-space:nowrap;">Staff & Team Portal</td>
      </tr></table></td></tr>
      <tr><td style="padding:16px 16px 0;"><div style="padding:21px 26px;border-radius:10px;background:#eff6ff;font-size:24px;line-height:1.25;font-weight:700;color:#1e40af;">Welcome to the Team</div></td></tr>
      <tr><td style="padding:24px 30px 30px;font-size:15px;line-height:1.65;color:#374151;">
        <p style="margin:0 0 12px;">Hello <strong>{{name}}</strong>,</p><p style="margin:0 0 19px;">{{intro}}</p>
        <p style="margin:0 0 9px;font-size:16px;font-weight:700;color:#172033;">Role & Designation</p>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 22px;border:1px solid #e5e7eb;border-radius:9px;border-collapse:separate;overflow:hidden;font-size:14px;">
          <tr><td style="padding:13px 16px;border-bottom:1px solid #e5e7eb;font-weight:600;color:#1f2937;width:40%;">Assigned Role</td><td style="padding:13px 16px;border-bottom:1px solid #e5e7eb;text-align:right;color:#1d4ed8;font-weight:700;">{{roleName}}</td></tr>
          <tr><td style="padding:13px 16px;font-weight:600;color:#1f2937;">Designation / Title</td><td style="padding:13px 16px;text-align:right;color:#374151;">{{designation}}</td></tr>
        </table>
        <p style="margin:0 0 9px;font-size:16px;font-weight:700;color:#172033;">Your Login Credentials</p>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 17px;border:1px solid #e5e7eb;border-radius:9px;border-collapse:separate;overflow:hidden;background:#fafafa;font-size:14px;">
          <tr><td style="padding:13px 16px;border-bottom:1px solid #e5e7eb;font-weight:600;color:#1f2937;width:40%;">Username (Email)</td><td style="padding:13px 16px;border-bottom:1px solid #e5e7eb;text-align:right;word-break:break-word;color:#111827;font-weight:600;">{{email}}</td></tr>
          <tr><td style="padding:13px 16px;font-weight:600;color:#1f2937;">Temporary Password</td><td style="padding:13px 16px;text-align:right;font-weight:700;letter-spacing:1px;color:#2563eb;">{{password}}</td></tr>
        </table>
        <p style="margin:0 0 20px;color:#64748b;font-size:13px;">For security reasons, we strongly recommend changing your password after your first sign-in.</p>
        <table role="presentation" cellspacing="0" cellpadding="0" align="center" style="margin:0 auto 25px;border-collapse:separate;"><tr><td align="center" bgcolor="#2563eb" style="border-radius:8px;"><a href="{{loginUrl}}" style="display:inline-block;padding:14px 28px;border-radius:8px;color:#ffffff;text-decoration:none;font-size:15px;font-weight:700;">Sign in to your account&nbsp; &rarr;</a></td></tr></table>
        <p style="margin:0;text-align:center;color:#64748b;font-size:13px;">Regards,<br><strong>{{institutionName}} Team</strong></p>
      </td></tr><tr><td style="padding:18px 24px;border-top:1px solid #e5e7eb;text-align:center;color:#64748b;font-size:13px;">Class Management System &bull; Secure Institution Portal</td></tr>
    </table>
  </td></tr></table>
</body></html>`,
});

const renderUserCredentialsEmailTemplate = (
  details: UserCredentialsEmail,
  template: Pick<UserCredentialsEmailTemplate, 'subject' | 'body'>,
): { subject: string; text: string; html: string } => {
  const values: Record<string, string> = {
    name: details.name,
    institutionName: details.institutionName,
    roleName: details.roleName,
    designation: displayValue(details.designation),
    email: details.email,
    password: details.password,
    loginUrl: details.loginUrl,
    intro: details.intro || `Your staff user account has been successfully created for ${details.institutionName}.`,
  };

  const replace = (value: string): string =>
    value.replace(/{{\s*([a-zA-Z]+)\s*}}/g, (_match, key: string) =>
      Object.prototype.hasOwnProperty.call(values, key) ? escapeHtml(values[key]!) : '',
    );
  const html = replace(template.body);
  const text = html
    .replace(/<\/(p|div|tr|h[1-6]|table|li)>/gi, '\n')
    .replace(/<br\s*\/?\s*>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return { subject: replace(template.subject), html, text };
};

const defaultEnquiryFollowUpReminderTemplate = () => ({
  template_key: enquiryFollowUpTemplateKey,
  name: 'Enquiry Follow-up Reminder',
  subject: 'Follow-up reminder from {{institutionName}}',
  enabled: true,
  body: `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>Follow-up reminder</title></head>
<body style="margin:0;padding:28px 12px;background:#f3f6fb;font-family:Arial,Helvetica,sans-serif;color:#172033;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;"><tr><td align="center">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;max-width:640px;border:1px solid #e3e8f0;border-radius:14px;background:#ffffff;border-collapse:separate;overflow:hidden;">
      <tr><td style="padding:22px 28px;background:#1d4ed8;color:#ffffff;font-size:19px;font-weight:700;">{{institutionName}}</td></tr>
      <tr><td style="padding:28px;font-size:15px;line-height:1.65;color:#374151;">
        <p style="margin:0 0 12px;">Hello {{greetingName}},</p>
        <h1 style="margin:0 0 12px;font-size:23px;line-height:1.3;color:#172033;">Your enquiry follow-up is coming up</h1>
        <p style="margin:0 0 22px;color:#64748b;">This is a friendly reminder about your scheduled follow-up with {{institutionName}}.</p>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 22px;border:1px solid #dbeafe;border-radius:10px;border-collapse:separate;overflow:hidden;background:#f8fbff;font-size:14px;">
          <tr><td style="padding:13px 16px;border-bottom:1px solid #e5e7eb;font-weight:600;color:#1f2937;width:42%;">Follow-up date</td><td style="padding:13px 16px;border-bottom:1px solid #e5e7eb;text-align:right;color:#1d4ed8;font-weight:700;">{{followUpDate}}</td></tr>
          <tr><td style="padding:13px 16px;border-bottom:1px solid #e5e7eb;font-weight:600;color:#1f2937;">Enquiry reference</td><td style="padding:13px 16px;border-bottom:1px solid #e5e7eb;text-align:right;color:#374151;">{{enquiryReference}}</td></tr>
          <tr><td style="padding:13px 16px;font-weight:600;color:#1f2937;">Programme</td><td style="padding:13px 16px;text-align:right;color:#374151;">{{courseName}}</td></tr>
        </table>
        <p style="margin:0;color:#64748b;">Please contact {{institutionName}} if you have any questions. We look forward to speaking with you.</p>
      </td></tr>
      <tr><td style="padding:17px 24px;border-top:1px solid #e5e7eb;text-align:center;color:#64748b;font-size:12px;">This reminder was sent by {{institutionName}}.</td></tr>
    </table>
  </td></tr></table>
</body></html>`,
});

const renderEnquiryFollowUpReminderTemplate = (
  details: EnquiryFollowUpReminderEmail,
  template: Pick<ReturnType<typeof defaultEnquiryFollowUpReminderTemplate>, 'subject' | 'body'>,
): { subject: string; text: string; html: string } => {
  const values: Record<string, string> = {
    greetingName: details.greetingName,
    institutionName: details.institutionName,
    followUpDate: details.followUpDate,
    enquiryReference: details.enquiryReference,
    courseName: displayValue(details.courseName),
  };
  const replaceHtml = (value: string): string =>
    value.replace(/{{\s*([a-zA-Z]+)\s*}}/g, (_match, key: string) =>
      Object.prototype.hasOwnProperty.call(values, key) ? escapeHtml(values[key]!) : '',
    );
  const html = replaceHtml(template.body);
  const text = html
    .replace(/<\/(p|div|tr|h[1-6]|table|li)>/gi, '\n')
    .replace(/<br\s*\/?\s*>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  const subject = template.subject.replace(/{{\s*([a-zA-Z]+)\s*}}/g, (_match, key: string) =>
    Object.prototype.hasOwnProperty.call(values, key) ? values[key]! : '',
  );
  return { subject, text, html };
};

const secretKey = (): Buffer => {
  const secret = process.env.SMTP_CONFIG_ENCRYPTION_KEY || process.env.JWT_SECRET_KEY || process.env.jwt_secret_key || process.env.JWT_SECRET;
  if (!secret) throw new Error('Set SMTP_CONFIG_ENCRYPTION_KEY to encrypt SMTP credentials');
  return scryptSync(secret, 'institute-smtp-settings-v1', 32);
};

const encrypt = (value: string): string => {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', secretKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), ciphertext].map(part => part.toString('base64')).join('.');
};

const decrypt = (value: string): string => {
  const parts = value.split('.');
  if (parts.length !== 3 || parts.some(part => !part)) {
    throw new Error('Stored SMTP password has an invalid encrypted format');
  }
  const iv = Buffer.from(parts[0]!, 'base64');
  const tag = Buffer.from(parts[1]!, 'base64');
  const ciphertext = Buffer.from(parts[2]!, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', secretKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
};

class SMTPChannel {
  private buffer = '';
  private lines: string[] = [];
  private waiters: Array<(line: string) => void> = [];
  private failure: Error | null = null;
  private readonly onData = (chunk: Buffer): void => {
    this.buffer += chunk.toString('utf8');
    let newline = this.buffer.indexOf('\n');
    while (newline >= 0) {
      const line = this.buffer.slice(0, newline).replace(/\r$/, '');
      this.buffer = this.buffer.slice(newline + 1);
      const waiter = this.waiters.shift();
      if (waiter) waiter(line); else this.lines.push(line);
      newline = this.buffer.indexOf('\n');
    }
  };
  private readonly onError = (error: Error): void => { this.failure = error; this.wake(); };
  private readonly onClose = (): void => { this.failure ??= new Error('SMTP server closed the connection'); this.wake(); };

  constructor(private readonly socket: net.Socket | tls.TLSSocket) {
    socket.on('data', this.onData);
    socket.on('error', this.onError);
    socket.on('close', this.onClose);
  }

  dispose(): void {
    this.socket.off('data', this.onData);
    this.socket.off('error', this.onError);
    this.socket.off('close', this.onClose);
  }

  write(value: string): void { this.socket.write(`${value}\r\n`); }

  private wake(): void {
    while (this.waiters.length) this.waiters.shift()!(this.failure?.message ?? '');
  }

  private async nextLine(): Promise<string> {
    if (this.lines.length) return this.lines.shift()!;
    if (this.failure) throw this.failure;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.waiters = this.waiters.filter(waiter => waiter !== receive);
        reject(new Error('SMTP server timed out'));
      }, 15000);
      const receive = (line: string): void => {
        clearTimeout(timeout);
        if (this.failure) reject(this.failure); else resolve(line);
      };
      this.waiters.push(receive);
    });
  }

  async reply(): Promise<{ code: number; text: string }> {
    const lines: string[] = [];
    let code = 0;
    while (true) {
      const line = await this.nextLine();
      const match = line.match(/^(\d{3})([ -])(.*)$/);
      if (!match?.[1] || !match[2] || match[3] === undefined) {
        throw new Error(`Invalid SMTP response: ${line}`);
      }
      code = Number(match[1]);
      lines.push(match[3]);
      if (match[2] === ' ') break;
    }
    return { code, text: lines.join(' ') };
  }

  async command(command: string, allowed: number[]): Promise<{ code: number; text: string }> {
    this.write(command);
    const response = await this.reply();
    if (!allowed.includes(response.code)) throw new Error(`SMTP error ${response.code}: ${response.text}`);
    return response;
  }
}

const sendSMTPMessage = async (
  settings: Settings,
  recipient: string,
  subject: string,
  body: EmailBody,
): Promise<void> => {
  // Port 465 always uses implicit TLS. Port 587 uses STARTTLS even if an old
  // setting has use_ssl=true; otherwise clients can attempt TLS before EHLO.
  const useImplicitTLS = settings.port === 465 || (settings.use_ssl && settings.port !== 587);
  const rawSocket = net.connect({ host: settings.host, port: settings.port });
  rawSocket.setTimeout(20000, () => rawSocket.destroy(new Error('SMTP connection timed out')));
  await new Promise<void>((resolve, reject) => {
    rawSocket.once('connect', resolve);
    rawSocket.once('error', reject);
  });
  let socket: net.Socket | tls.TLSSocket = rawSocket;
  if (useImplicitTLS) {
    socket = tls.connect({ socket: rawSocket, host: settings.host, servername: settings.host });
    await new Promise<void>((resolve, reject) => {
      (socket as tls.TLSSocket).once('secureConnect', resolve);
      socket.once('error', reject);
    });
  }
  let channel = new SMTPChannel(socket);
  try {
    const greeting = await channel.reply();
    if (greeting.code !== 220) throw new Error(`SMTP error ${greeting.code}: ${greeting.text}`);
    await channel.command('EHLO class-management.local', [250]);
    if (!useImplicitTLS) {
      await channel.command('STARTTLS', [220]);
      channel.dispose();
      socket = tls.connect({ socket: rawSocket, host: settings.host, servername: settings.host });
      await new Promise<void>((resolve, reject) => {
        (socket as tls.TLSSocket).once('secureConnect', resolve);
        socket.once('error', reject);
      });
      channel = new SMTPChannel(socket);
      await channel.command('EHLO class-management.local', [250]);
    }
    await channel.command('AUTH LOGIN', [334]);
    await channel.command(Buffer.from(settings.username).toString('base64'), [334]);
    await channel.command(Buffer.from(settings.password).toString('base64'), [235]);
    await channel.command(`MAIL FROM:<${settings.from_email}>`, [250]);
    await channel.command(`RCPT TO:<${recipient}>`, [250, 251]);
    await channel.command('DATA', [354]);
    const safeSubject = subject.replace(/[\r\n]/g, ' ');
    const encodeBase64 = (value: string): string =>
      Buffer.from(value, 'utf8').toString('base64').replace(/.{1,76}/g, '$&\r\n').trimEnd();
    const mimeBody = typeof body === 'string'
      ? `Content-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${encodeBase64(body)}`
      : (() => {
          const boundary = `class-management-${randomBytes(16).toString('hex')}`;
          return `Content-Type: multipart/alternative; boundary="${boundary}"\r\n\r\n--${boundary}\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${encodeBase64(body.text)}\r\n--${boundary}\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${encodeBase64(body.html)}\r\n--${boundary}--`;
        })();
    const safeBody = mimeBody.replace(/\r?\n/g, '\r\n').replace(/(^|\r\n)\./g, '$1..');
    socket.write(`From: ${settings.from_name.replace(/[\r\n]/g, '')} <${settings.from_email}>\r\nTo: ${recipient}\r\nSubject: ${safeSubject}\r\nDate: ${new Date().toUTCString()}\r\nMIME-Version: 1.0\r\n${safeBody}\r\n.\r\n`);
    const sent = await channel.reply();
    if (sent.code !== 250) throw new Error(`SMTP error ${sent.code}: ${sent.text}`);
    await channel.command('QUIT', [221]);
  } finally {
    channel.dispose();
    socket.destroy();
  }
};

export const sendPlatformEmail = async (
  recipient: string,
  subject: string,
  body: string | { text: string; html: string },
): Promise<void> => {
  let client: PoolClient | undefined;
  let row: PlatformSMTPSettingsRow | null = null;
  try {
    client = await pool.connect();
    const result = await client.query<{ fn_get_platform_smtp_config: PlatformSMTPSettingsRow | null }>(
      `SELECT public.fn_get_platform_smtp_config() AS fn_get_platform_smtp_config`,
    );
    row = result.rows[0]?.fn_get_platform_smtp_config ?? null;
  } finally {
    client?.release();
  }
  if (!row || !row.password_enc || !row.username?.trim()) {
    throw new Error('Platform SMTP is not fully configured. Update SMTP settings before sending email.');
  }

  await sendSMTPMessage(
    {
      host: row.host,
      port: row.port,
      username: row.username,
      password: decryptPlatformConfigSecret(row.password_enc),
      from_name: row.from_name?.trim() || 'Class Management Platform',
      from_email: row.from_email,
      use_ssl: row.secure,
      enabled: true,
    },
    recipient,
    subject,
    body,
  );
};

export const sendPlatformTemplateEmail = async (
  code: string,
  recipient: string,
  values: Record<string, string>,
  options: { fallbackSubject: string; requiredPlaceholders?: string[] },
): Promise<void> => {
  let client: PoolClient | undefined;
  let template: PlatformEmailTemplateRow | null = null;
  try {
    client = await pool.connect();
    const result = await client.query<{ fn_get_platform_email_template: PlatformEmailTemplateRow | null }>(
      `SELECT public.fn_get_platform_email_template($1::text) AS fn_get_platform_email_template`,
      [code],
    );
    template = result.rows[0]?.fn_get_platform_email_template ?? null;
  } finally {
    client?.release();
  }
  if (!template) {
    throw new PlatformEmailTemplateError(`Activate the ${code} email template before sending this email.`);
  }

  for (const placeholder of options.requiredPlaceholders || []) {
    if (!new RegExp(`\\{\\{\\s*${placeholder}\\s*\\}\\}`, 'i').test(template.body)) {
      throw new PlatformEmailTemplateError(
        `The ${code} email template must include its {{${placeholder}}} placeholder.`,
      );
    }
  }

  const normalizedValues = Object.fromEntries(
    Object.entries(values).map(([key, value]) => [key.toLowerCase(), value]),
  );
  const isHtml = /<\s*(?:!doctype|html|head|body|table|div|p|a|h[1-6])\b/i.test(template.body);
  const render = (text: string): string =>
    text.replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi, (_match, key: string) => {
      const value = normalizedValues[key.toLowerCase()] || '';
      return isHtml ? escapeHtml(value) : value;
    });
  const subject = render(template.subject || options.fallbackSubject)
    .replace(/[\r\n]/g, ' ')
    .trim();
  const renderedBody = render(template.body);
  const emailBody = isHtml
    ? {
        html: renderedBody,
        text: renderedBody
          .replace(/<(style|script)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
          .replace(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, '$2 ($1)')
          .replace(/<br\s*\/?>/gi, '\n')
          .replace(/<\/(?:p|div|tr|table|h[1-6]|li)>/gi, '\n')
          .replace(/<\/td>/gi, ' ')
          .replace(/<[^>]+>/g, '')
          .replace(/&nbsp;/gi, ' ')
          .replace(/&amp;/gi, '&')
          .replace(/&lt;/gi, '<')
          .replace(/&gt;/gi, '>')
          .replace(/&quot;/gi, '"')
          .replace(/&#39;/gi, "'")
          .replace(/[ \t]+\n/g, '\n')
          .replace(/\n{3,}/g, '\n\n')
          .trim(),
      }
    : renderedBody;

  await sendPlatformEmail(recipient, subject, emailBody);
};

const getInstituteId = (req: Request, res: Response): string | null => {
  const id = (req.user as { institute_id?: unknown } | undefined)?.institute_id;
  if (typeof id !== 'string' || !uuidSchema.safeParse(id).success) {
    res.status(id ? 403 : 401).json({ success: false, message: 'A valid institution session is required' });
    return null;
  }
  return id;
};

const getSaved = async (instituteId: string): Promise<Settings | null> => {
  let client: PoolClient | undefined;
  try {
    client = await pool.connect();
    const result = await client.query<{ fn_get_institute_smtp_settings: SMTPSettingsRow | null }>(
      `SELECT public.fn_get_institute_smtp_settings($1::uuid) AS fn_get_institute_smtp_settings`,
      [instituteId],
    );
    const row = result.rows[0]?.fn_get_institute_smtp_settings;
    if (!row) return null;
    const { password_encrypted, ...settings } = row;
    return { ...settings, password: decrypt(password_encrypted) };
  } finally {
    client?.release();
  }
};

export const sendInstituteEmail = async (
  instituteId: string,
  recipient: string,
  subject: string,
  body: EmailBody,
): Promise<void> => {
  const settings = await getSaved(instituteId);
  if (settings && settings.enabled) {
    try {
      await sendSMTPMessage(settings, recipient, subject, body);
      return;
    } catch (sendErr) {
      // If institute SMTP fails, attempt fallback to platform SMTP
      try {
        await sendPlatformEmail(recipient, subject, body);
        return;
      } catch {
        throw sendErr;
      }
    }
  }

  // Fall back to Platform SMTP if configured
  try {
    await sendPlatformEmail(recipient, subject, body);
  } catch {
    throw new Error('Email delivery is not enabled for this institution and platform SMTP is not available');
  }
};

export const sendEnquiryFollowUpReminderEmail = async (
  instituteId: string,
  recipient: string,
  details: EnquiryFollowUpReminderEmail,
): Promise<void> => {
  const defaultTemplate = defaultEnquiryFollowUpReminderTemplate();
  let client: PoolClient | undefined;
  let template: Pick<typeof defaultTemplate, 'subject' | 'body' | 'enabled'> | null = null;
  try {
    client = await pool.connect();
    const result = await client.query<{
      fn_ensure_and_get_email_template: Pick<typeof defaultTemplate, 'subject' | 'body' | 'enabled'> | null;
    }>(
      `SELECT public.fn_ensure_and_get_email_template($1::uuid, $2, $3, $4, $5, $6, $7) AS fn_ensure_and_get_email_template`,
      [
        instituteId,
        defaultTemplate.template_key,
        enquiryFollowUpTemplateDeletionMarkerKey,
        defaultTemplate.name,
        defaultTemplate.subject,
        defaultTemplate.body,
        defaultTemplate.enabled,
      ],
    );
    template = result.rows[0]?.fn_ensure_and_get_email_template ?? null;
  } finally {
    client?.release();
  }
  if (!template || !template.enabled) {
    throw new Error('Enquiry follow-up reminder template is missing or disabled');
  }
  const rendered = renderEnquiryFollowUpReminderTemplate(details, template);
  await sendInstituteEmail(instituteId, recipient, rendered.subject, {
    text: rendered.text,
    html: rendered.html,
  });
};

export const sendInstituteAdmissionEmail = async (
  instituteId: string,
  recipient: string,
  details: StudentAdmissionEmail,
): Promise<void> => {
  const defaultTemplate = defaultStudentAdmissionEmailTemplate();
  let client: PoolClient | undefined;
  let template: Pick<typeof defaultTemplate, 'subject' | 'body' | 'enabled'> | null = null;
  try {
    client = await pool.connect();
    const result = await client.query<{
      fn_ensure_and_get_email_template: Pick<typeof defaultTemplate, 'subject' | 'body' | 'enabled'> | null;
    }>(
      `SELECT public.fn_ensure_and_get_email_template($1::uuid, $2, $3, $4, $5, $6, $7) AS fn_ensure_and_get_email_template`,
      [
        instituteId,
        defaultTemplate.template_key,
        studentAdmissionTemplateDeletionMarkerKey,
        defaultTemplate.name,
        defaultTemplate.subject,
        defaultTemplate.body,
        defaultTemplate.enabled,
      ],
    );
    template = result.rows[0]?.fn_ensure_and_get_email_template ?? null;
  } finally {
    client?.release();
  }
  if (!template || !template.enabled) throw new Error('Student admission email template is missing or disabled');
  const rendered = renderStudentAdmissionEmailTemplate(details, template);
  await sendInstituteEmail(instituteId, recipient, rendered.subject, {
    text: rendered.text,
    html: rendered.html,
  });
};

export const sendUserCredentialsEmail = async (
  instituteId: string,
  recipient: string,
  details: UserCredentialsEmail,
): Promise<void> => {
  const defaultTemplate = defaultUserCredentialsEmailTemplate();
  let client: PoolClient | undefined;
  let template: Pick<typeof defaultTemplate, 'subject' | 'body' | 'enabled'> | null = null;
  try {
    client = await pool.connect();
    const result = await client.query<{
      fn_ensure_and_get_email_template: Pick<typeof defaultTemplate, 'subject' | 'body' | 'enabled'> | null;
    }>(
      `SELECT public.fn_ensure_and_get_email_template($1::uuid, $2, $3, $4, $5, $6, $7) AS fn_ensure_and_get_email_template`,
      [
        instituteId,
        defaultTemplate.template_key,
        userCredentialsTemplateDeletionMarkerKey,
        defaultTemplate.name,
        defaultTemplate.subject,
        defaultTemplate.body,
        defaultTemplate.enabled,
      ],
    );
    template = result.rows[0]?.fn_ensure_and_get_email_template ?? null;
  } finally {
    client?.release();
  }
  if (!template || !template.enabled) throw new Error('User credentials email template is missing or disabled');
  const rendered = renderUserCredentialsEmailTemplate(details, template);
  await sendInstituteEmail(instituteId, recipient, rendered.subject, {
    text: rendered.text,
    html: rendered.html,
  });
};

const smtpSettingsService = {
  get: async (req: Request, res: Response): Promise<void> => {
    const instituteId = getInstituteId(req, res);
    if (!instituteId) return;
    try {
      const settings = await getSaved(instituteId);
      if (!settings) { res.json({ success: true, data: null }); return; }
      const showSecrets = isUnrestrictedAdmin(req);
      res.json({
        success: true,
        data: {
          ...settings,
          password: showSecrets ? settings.password : '',
          has_password: Boolean(settings.password),
        },
      });
    } catch (error) {
      console.error('Could not load SMTP configuration', error);
      res.status(500).json({ success: false, message: 'Unable to load SMTP configuration' });
    }
  },

  save: async (req: Request, res: Response): Promise<void> => {
    const instituteId = getInstituteId(req, res);
    if (!instituteId) return;
    if (!isUnrestrictedAdmin(req)) {
      res.status(403).json({ success: false, message: 'Permission denied: only unrestricted full admins can save SMTP settings.' });
      return;
    }
    const parsed = smtpSettingsSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ success: false, message: parsed.error.issues[0]?.message ?? 'Invalid SMTP settings' }); return; }
    let client: PoolClient | undefined;
    try {
      const prior = await getSaved(instituteId);
      const password = parsed.data.password || prior?.password;
      if (!password) { res.status(400).json({ success: false, message: 'Enter the SMTP password' }); return; }
      const settings = { ...parsed.data, password };
      const encryptedPassword = encrypt(password);
      client = await pool.connect();
      await client.query(
        `SELECT public.fn_save_institute_smtp_settings($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [instituteId, settings.host, settings.port, settings.username, encryptedPassword, settings.from_name,
          settings.from_email, settings.use_ssl, settings.enabled],
      );
      res.json({ success: true, message: 'SMTP settings saved' });
    } catch (error) {
      console.error('Could not save SMTP configuration', error);
      res.status(500).json({ success: false, message: error instanceof Error ? error.message : 'Unable to save SMTP settings' });
    } finally {
      client?.release();
    }
  },

  test: async (req: Request, res: Response): Promise<void> => {
    const instituteId = getInstituteId(req, res);
    if (!instituteId) return;
    if (!isUnrestrictedAdmin(req)) {
      res.status(403).json({ success: false, message: 'Permission denied: only unrestricted full admins can test SMTP settings.' });
      return;
    }
    const recipient = z.string().trim().email().safeParse(req.body?.recipient);
    if (!recipient.success) { res.status(400).json({ success: false, message: 'Enter a valid test recipient email' }); return; }
    try {
      const saved = await getSaved(instituteId);
      const draft = smtpSettingsSchema.safeParse(req.body?.settings);
      let settings = saved;
      if (draft.success) settings = { ...draft.data, password: draft.data.password || saved?.password || '' };
      if (!settings?.password) { res.status(400).json({ success: false, message: 'Save SMTP settings and enter the password before testing' }); return; }
      await sendSMTPMessage(
        settings,
        recipient.data,
        'SMTP configuration test',
        'This is a test message from your class management system SMTP configuration.',
      );
      res.json({ success: true, message: `Test email sent to ${recipient.data}` });
    } catch (error) {
      res.status(400).json({ success: false, message: error instanceof Error ? error.message : 'SMTP test failed' });
    }
  },

  getTemplates: async (req: Request, res: Response): Promise<void> => {
    const instituteId = getInstituteId(req, res);
    if (!instituteId) return;
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const defaults = [
        {
          ...defaultStudentAdmissionEmailTemplate(),
          deletion_marker_key: studentAdmissionTemplateDeletionMarkerKey,
        },
        {
          ...defaultUserCredentialsEmailTemplate(),
          deletion_marker_key: userCredentialsTemplateDeletionMarkerKey,
        },
        {
          ...defaultEnquiryFollowUpReminderTemplate(),
          deletion_marker_key: enquiryFollowUpTemplateDeletionMarkerKey,
        },
      ];
      const excludedKeys = [
        studentAdmissionTemplateDeletionMarkerKey,
        userCredentialsTemplateDeletionMarkerKey,
        enquiryFollowUpTemplateDeletionMarkerKey,
      ];
      const result = await client.query<{ fn_get_all_email_templates: unknown[] }>(
        `SELECT public.fn_get_all_email_templates($1::uuid, $2::jsonb, $3::text[]) AS fn_get_all_email_templates`,
        [instituteId, JSON.stringify(defaults), excludedKeys],
      );
      res.json({ success: true, data: result.rows[0]?.fn_get_all_email_templates ?? [] });
    } catch (error) {
      console.error('Could not load email templates', error);
      res.status(500).json({ success: false, message: 'Unable to load email templates' });
    } finally {
      client?.release();
    }
  },

  saveTemplates: async (req: Request, res: Response): Promise<void> => {
    const instituteId = getInstituteId(req, res);
    if (!instituteId) return;
    const parsed = emailTemplatesPayloadSchema.safeParse({ templates: req.body?.templates });
    if (!parsed.success) { res.status(400).json({ success: false, message: parsed.error.issues[0]?.message ?? 'Invalid email templates' }); return; }
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const markerMap = {
        [studentAdmissionTemplateKey]: studentAdmissionTemplateDeletionMarkerKey,
        [userCredentialsTemplateKey]: userCredentialsTemplateDeletionMarkerKey,
        [enquiryFollowUpTemplateKey]: enquiryFollowUpTemplateDeletionMarkerKey,
      };
      await client.query('BEGIN');
      await client.query(
        `SELECT public.fn_save_email_templates($1::uuid, $2::jsonb, $3::jsonb)`,
        [instituteId, JSON.stringify(parsed.data.templates), JSON.stringify(markerMap)],
      );
      await client.query('COMMIT');
      res.json({ success: true, message: 'Email templates saved' });
    } catch (error) {
      await client?.query('ROLLBACK').catch(() => undefined);
      console.error('Could not save email templates', error);
      res.status(500).json({ success: false, message: 'Unable to save email templates' });
    } finally {
      client?.release();
    }
  },

  deleteTemplate: async (req: Request, res: Response): Promise<void> => {
    const instituteId = getInstituteId(req, res);
    if (!instituteId) return;
    const templateKey = z.string().trim().min(1).max(100).safeParse(req.params.templateKey);
    if (!templateKey.success) {
      res.status(400).json({ success: false, message: 'Invalid email template key' });
      return;
    }

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const markerMap: Record<string, string> = {
        [studentAdmissionTemplateKey]: studentAdmissionTemplateDeletionMarkerKey,
        [userCredentialsTemplateKey]: userCredentialsTemplateDeletionMarkerKey,
        [enquiryFollowUpTemplateKey]: enquiryFollowUpTemplateDeletionMarkerKey,
      };
      const markerKey = markerMap[templateKey.data] ?? null;
      await client.query('BEGIN');
      const result = await client.query<{ fn_delete_email_template: boolean }>(
        `SELECT public.fn_delete_email_template($1::uuid, $2::text, $3::text) AS fn_delete_email_template`,
        [instituteId, templateKey.data, markerKey],
      );
      await client.query('COMMIT');
      if (!result.rows[0]?.fn_delete_email_template) {
        res.status(404).json({ success: false, message: 'Email template not found' });
        return;
      }
      res.json({ success: true, message: 'Email template deleted' });
    } catch (error) {
      await client?.query('ROLLBACK').catch(() => undefined);
      console.error('Could not delete email template', error);
      res.status(500).json({ success: false, message: 'Unable to delete email template' });
    } finally {
      client?.release();
    }
  },
};

export default smtpSettingsService;
