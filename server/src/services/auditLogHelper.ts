import type { NextFunction, Request, Response } from 'express';
import pino from 'pino';
import pool from '@src/db/db';
import type { AuditLogInput } from '@src/interfaces/auditLogInterface';

export type { AuditLogInput };

const logger = pino();

export const getAuditActorName = (req?: Request): string => {
  const user = req?.user as { name?: string; email?: string } | undefined;
  return String(user?.name || user?.email || 'System User').trim() || 'System User';
};

export const getAuditClientIp = (req?: Request): string | null => {
  if (!req) return null;
  const forwarded = req.headers?.['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0]?.trim() || null;
  }
  return req.ip || req.socket?.remoteAddress || null;
};

export const recordAuditLog = async ({
  instituteId,
  req,
  userName,
  ipAddress,
  module,
  action,
  description,
  dbClient,
}: AuditLogInput): Promise<void> => {
  if (!instituteId || !module || !action || !description) return;
  const client = dbClient || pool;
  try {
    await client.query(
      `SELECT public.fn_record_audit_log($1::uuid, $2::text, $3::text, $4::text, $5::text, $6::text)`,
      [
        instituteId,
        (userName || getAuditActorName(req)).slice(0, 150),
        module.slice(0, 80),
        action.slice(0, 80),
        description.slice(0, 500),
        ipAddress !== undefined ? ipAddress : getAuditClientIp(req),
      ],
    );
  } catch (err) {
    logger.warn({ err, instituteId, module, action }, 'Failed to record audit log');
  }
};

const SKIP_PREFIXES = ['/auth', '/public', '/health', '/common', '/admin', '/organization', '/dashboard'];

const ALREADY_AUDITED_PATTERNS: RegExp[] = [
  /^\/users-roles\/users(\/|$)/,
  /^\/users-roles\/roles(\/|$)/,
  /^\/branches(\/|$)/,
  /^\/admissions\/[^/]+\/payments\/[^/]+\/proof\/review$/,
  /^\/admissions\/[^/]+\/refunds$/,
  /^\/fees\/collect$/,
  /^\/fees\/payments(\/|$)/,
  /^\/fees\/adjustments(\/|$)/,
  /^\/fees\/student\/[^/]+\/adjustments$/,
];

const resolveModuleFromPath = (path: string): string | null => {
  if (/^\/admissions\/([^/]+\/(payments|refunds)|create-order)/.test(path)) return 'fees';
  if (path.startsWith('/admissions')) return 'admissions';
  if (path.startsWith('/enquiries')) return 'enquiries';
  if (path.startsWith('/students')) return 'students';
  if (path.startsWith('/fees')) return 'fees';
  if (path.startsWith('/courses/subjects')) return 'subjects';
  if (path.startsWith('/courses')) return 'courses';
  if (path.startsWith('/batches')) return 'batches';
  if (path.startsWith('/classrooms')) return 'batches';
  if (path.startsWith('/users-roles')) return 'users_roles';
  if (path.startsWith('/branches')) return 'branches';
  if (path.startsWith('/staff')) return 'staff';
  if (path.startsWith('/attendance')) return 'attendance';
  if (path.startsWith('/exam-types') || path.startsWith('/exam-formats') || path.startsWith('/exam-configurations') || path.startsWith('/grades') || path.startsWith('/ranking-systems')) {
    return 'examinations';
  }
  if (path.startsWith('/assignments')) return 'learning';
  if (path.startsWith('/announcements')) return 'communication';
  if (path.startsWith('/system-settings') || path.startsWith('/payment-gateway') || path.startsWith('/smtp-settings')) {
    return 'settings';
  }
  return null;
};

const resolveActionFromRequest = (method: string, path: string): string => {
  const lower = path.toLowerCase();
  if (lower.includes('/cancel')) return 'cancel';
  if (lower.includes('/refund')) return 'refund';
  if (lower.includes('/convert')) return 'convert';
  if (lower.includes('/transfer')) return 'transfer';
  if (lower.includes('/enroll')) return 'enroll';
  if (lower.includes('/status')) return 'status_change';
  if (lower.includes('/payments') || lower.includes('/collect')) return 'payment';
  if (lower.includes('/close')) return 'close';
  if (lower.includes('/reopen')) return 'reopen';
  if (method === 'POST') return 'create';
  if (method === 'PUT' || method === 'PATCH') return 'update';
  if (method === 'DELETE') return 'delete';
  return method.toLowerCase();
};

const extractEntityLabel = (req: Request, responseBody: unknown): string => {
  const resData =
    responseBody && typeof responseBody === 'object' && 'data' in responseBody
      ? (responseBody as { data?: Record<string, unknown> }).data
      : undefined;
  const reqBody = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const source = resData && typeof resData === 'object' ? { ...reqBody, ...resData } : reqBody;

  const labelCandidates = [
    source.student_name,
    source.full_name,
    source.name,
    source.title,
    source.subject_name,
    source.course_name,
    source.batch_name,
    source.application_no,
    source.roll_no,
    source.receipt_no,
    source.code,
  ];
  const label = labelCandidates.find((v) => typeof v === 'string' && v.trim().length > 0);
  const amount = source.amount !== undefined && source.amount !== null && source.amount !== '' ? Number(source.amount) : null;
  const parts: string[] = [];
  if (typeof label === 'string') parts.push(label.trim());
  if (amount !== null && Number.isFinite(amount) && amount > 0) parts.push(`INR ${amount.toFixed(2)}`);
  if (parts.length > 0) return parts.join(' - ');
  if (req.params?.id) return `ID ${req.params.id}`;
  return '';
};

const formatSettingKey = (key: string): string =>
  key
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());

const buildSettingsDescription = (
  action: string,
  req: Request,
  capturedPath: string,
): string => {
  const reqPath = capturedPath.toLowerCase();
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;

  if (reqPath.startsWith('/system-settings/holidays')) {
    const title = typeof body.name === 'string' ? body.name : typeof body.title === 'string' ? body.title : '';
    const date = typeof body.holiday_date === 'string' ? body.holiday_date : '';
    const detail = [title, date].filter(Boolean).join(' on ');
    if (action === 'create') return detail ? `Added holiday "${detail}" in System Settings` : 'Added holiday in System Settings';
    if (action === 'delete') return 'Deleted holiday from System Settings';
    return detail ? `Updated holiday "${detail}" in System Settings` : 'Updated holiday in System Settings';
  }

  if (reqPath.startsWith('/system-settings/import/holidays')) {
    return 'Imported holidays in System Settings';
  }

  if (reqPath.startsWith('/system-settings/document-requirements')) {
    const docName = typeof body.name === 'string' ? body.name : '';
    if (action === 'create') return docName ? `Added document requirement "${docName}" in System Settings` : 'Added document requirement in System Settings';
    if (action === 'delete') return 'Deleted document requirement from System Settings';
    return docName ? `Updated document requirement "${docName}" in System Settings` : 'Updated document requirement in System Settings';
  }

  if (reqPath.startsWith('/system-settings/')) {
    const sectionRaw = decodeURIComponent(reqPath.replace('/system-settings/', '').split('/')[0] || 'general');
    const sectionLabel = formatSettingKey(sectionRaw);
    const fieldNames = Object.keys(body)
      .filter((k) => body[k] !== undefined)
      .slice(0, 6)
      .map(formatSettingKey);
    return fieldNames.length > 0
      ? `Updated System Settings (${sectionLabel}): ${fieldNames.join(', ')}`
      : `Updated System Settings (${sectionLabel})`;
  }

  if (reqPath.startsWith('/payment-gateway')) {
    if (reqPath.includes('/test')) return 'Tested Payment Gateway connection';
    if (reqPath.includes('/package/')) return `Updated Platform Package payment (${formatSettingKey(reqPath.split('/').pop() || 'action')})`;
    const provider = typeof body.provider === 'string' ? formatSettingKey(body.provider) : 'Payment Gateway';
    return `Updated ${provider} configuration in Settings`;
  }

  if (reqPath.startsWith('/smtp-settings/templates')) {
    if (action === 'delete') {
      const tplKey = decodeURIComponent(reqPath.split('/').pop() || '');
      return tplKey ? `Deleted email template "${formatSettingKey(tplKey)}"` : 'Deleted email template';
    }
    return 'Updated Email Templates in Settings';
  }

  if (reqPath.startsWith('/smtp-settings')) {
    if (reqPath.includes('/test')) return 'Sent test email via SMTP Settings';
    const host = typeof body.host === 'string' && body.host.trim() ? ` (${body.host.trim()})` : '';
    return `Updated SMTP Configuration${host} in Settings`;
  }

  return 'Updated System Settings';
};

const buildDescription = (
  module: string,
  action: string,
  req: Request,
  responseBody: unknown,
  capturedPath: string,
): string => {
  if (module === 'settings') {
    return buildSettingsDescription(action, req, capturedPath);
  }
  const resObj = responseBody && typeof responseBody === 'object'
    ? (responseBody as { message?: unknown })
    : undefined;
  const msg = typeof resObj?.message === 'string' ? resObj.message.trim() : '';
  const entityLabel = extractEntityLabel(req, responseBody);
  const moduleLabel = module.replace(/_/g, ' ');
  if (msg && entityLabel && !msg.toLowerCase().includes(entityLabel.toLowerCase())) {
    return `${msg} (${entityLabel})`;
  }
  if (msg) return msg;
  const verb = action.replace(/_/g, ' ');
  return entityLabel
    ? `${verb.charAt(0).toUpperCase() + verb.slice(1)} ${moduleLabel}: ${entityLabel}`
    : `${verb.charAt(0).toUpperCase() + verb.slice(1)} ${moduleLabel}`;
};

export const auditTrailMiddleware = (req: Request, res: Response, next: NextFunction): void => {
  const method = req.method.toUpperCase();
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    next();
    return;
  }

  const reqPath = req.path || '';
  if (SKIP_PREFIXES.some((prefix) => reqPath.startsWith(prefix))) {
    next();
    return;
  }
  if (ALREADY_AUDITED_PATTERNS.some((pattern) => pattern.test(reqPath))) {
    next();
    return;
  }

  const module = resolveModuleFromPath(reqPath);
  if (!module) {
    next();
    return;
  }

  const originalJson = res.json.bind(res);
  res.json = ((body?: unknown) => {
    if (!res.locals.auditRecorded && res.statusCode >= 200 && res.statusCode < 300) {
      const user = req.user as { institute_id?: unknown } | undefined;
      const instituteId = typeof user?.institute_id === 'string' ? user.institute_id : '';
      if (instituteId) {
        res.locals.auditRecorded = true;
        const action = resolveActionFromRequest(method, reqPath);
        const description = buildDescription(module, action, req, body, reqPath);
        void recordAuditLog({
          instituteId,
          req,
          module,
          action,
          description,
        });
      }
    }
    return originalJson(body);
  }) as Response['json'];

  next();
};
