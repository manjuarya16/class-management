import type { Request, Response } from 'express';
import pino from 'pino';
import type { PoolClient } from 'pg';
import pool from '@src/db/db';
import { canAccessScopedRecord, getUserScope } from '@src/utils/userScope';
import { getInstituteConfig } from '@src/services/instituteConfigHelper';
import { getActiveInstituteRazorpay } from '@src/services/paymentGatewayService';
import { sendInstituteEmail } from '@src/services/smtpSettingsService';
import { ensureStudentCreatedFromApplication } from '@src/services/admissionService';
import type {
  AutoDueInstallmentRow,
  CollectionReportSqlData,
  FeeSessionAuth,
  FeeSummaryBatchBucket,
  FeeSummaryBranchBucket,
  FeeSummaryStudentSqlRow,
  InstallmentCadence,
  LateFeeApplyResult,
  LockedApplicationRow,
  OutstandingDueSqlRow,
  PaymentForCancelRow,
  PaymentForClearanceRow,
  PaymentForStatusCheckRow,
  PaymentForUpdateRow,
  PendingOnlinePaymentRow,
  ReminderTargetRow,
  ResolvedStudentAndApp,
  StaleOnlinePaymentRow,
  StudentOverviewContext,
} from '@src/interfaces/feeInterface';
import {
  adjustmentSchema,
  cancelPaymentSchema,
  clearOrBounceSchema,
  collectPaymentSchema,
  feeUuidSchema,
  sendRemindersSchema,
  studentFeeItemsSchema,
  studentFeePlanSchema,
  updatePaymentSchema,
} from '@src/schemas/feeSchema';
import {
  createPaymentRecord,
  generateNextReceiptNumber,
  getApplicationFeeSummary,
  InvalidPaymentModeError,
  normalizePaymentMode,
  recalculateApplicationPaymentStatus,
  roundMoney,
  upsertStudentFeePlanAndInstallments,
  validateApplicationPayableBalance,
  verifyIdempotentPaymentReplay,
} from '@src/services/feeLedgerHelper';

const logger = pino();

const getSessionAuth = (req: Request): FeeSessionAuth => {
  const user = req.user as { id?: unknown; institute_id?: unknown } | undefined;
  const instituteId =
    typeof user?.institute_id === 'string' && feeUuidSchema.safeParse(user.institute_id).success
      ? user.institute_id
      : null;
  const staffId =
    typeof user?.id === 'string' && feeUuidSchema.safeParse(user.id).success ? user.id : null;
  return { instituteId, staffId };
};

const getActorName = (req: Request): string => {
  const user = req.user as { name?: unknown; email?: unknown } | undefined;
  if (typeof user?.name === 'string' && user.name.trim()) return user.name.trim();
  if (typeof user?.email === 'string' && user.email.trim()) return user.email.trim();
  return 'System User';
};

const insertFeeAuditLog = async (
  dbClient: { query: typeof pool.query },
  req: Request,
  instituteId: string,
  action: string,
  description: string,
): Promise<void> => {
  try {
    await dbClient.query(
      `SELECT public.fn_fm_insert_audit_log($1::uuid, $2::text, $3::text, $4::text, $5::text)`,
      [instituteId, getActorName(req), action, description, req.ip || null],
    );
  } catch (err) {
    logger.warn({ err, instituteId, action }, 'Non-blocking fee audit log note');
  }
};

const resolveStudentAndApp = async (
  dbClient: PoolClient | typeof pool,
  instituteId: string,
  studentOrAppId: string,
): Promise<ResolvedStudentAndApp> => {
  try {
    const res = await dbClient.query<{ data: { student_id: string | null; application_id: string | null } }>(
      `SELECT public.fn_fm_resolve_student_and_app($1::uuid, $2::uuid) AS data`,
      [instituteId, studentOrAppId],
    );
    const data = res.rows[0]?.data;
    return {
      studentId: data?.student_id ?? null,
      applicationId: data?.application_id ?? null,
    };
  } catch (err) {
    throw err;
  }
};

export const runDailyAutoFeeRemindersJob = async (
  instituteId?: string,
): Promise<{ checked: number; sent: number; failed: number }> => {
  let sent = 0;
  let failed = 0;
  try {
    const dueRes = await pool.query<{ rows_json: AutoDueInstallmentRow[] | null }>(
      `SELECT public.fn_fm_list_auto_due_installments($1::uuid) AS rows_json`,
      [instituteId ?? null],
    );
    const dueRows = Array.isArray(dueRes.rows[0]?.rows_json) ? dueRes.rows[0].rows_json : [];

    for (const row of dueRows) {
      const dueLeft = roundMoney(Number(row.amount) - Number(row.paid_amount));
      if (!row.recipient_email) continue;
      const isOverdue = row.due_date < new Date().toISOString().slice(0, 10);
      const subject = `${isOverdue ? 'Overdue' : 'Upcoming'} Fee Reminder: ${row.title} (${row.course_name || 'Course'})`;
      const text = `Dear ${row.student_name},\n\nThis is a friendly reminder from ${row.institute_name} that ₹${dueLeft.toLocaleString('en-IN')} for ${row.title}${row.course_name ? ` (${row.course_name})` : ''} is ${isOverdue ? 'overdue since' : 'due on'} ${row.due_date}.\n\nPlease clear the pending dues at your earliest convenience.\n\nRegards,\n${row.institute_name}`;
      const html = `<div style="font-family:Arial,sans-serif;color:#1e293b;max-width:600px;margin:0 auto;padding:20px;border:1px solid #e2e8f0;border-radius:8px;"><h2 style="margin:0 0 12px;color:#0f172a;">${isOverdue ? 'Overdue' : 'Upcoming'} Fee Payment Reminder</h2><p>Dear <strong>${row.student_name}</strong>,</p><p>This is a reminder from <strong>${row.institute_name}</strong> regarding your pending fee installment:</p><ul><li><strong>Course:</strong> ${row.course_name || 'Course'}</li><li><strong>Installment:</strong> ${row.title}</li><li><strong>Due Amount:</strong> ₹${dueLeft.toLocaleString('en-IN')}</li><li><strong>Due Date:</strong> ${row.due_date}</li></ul><p>Please pay via the Student Portal or at the institute office.</p><p style="margin-top:20px;font-size:12px;color:#64748b;">Regards,<br/>${row.institute_name}</p></div>`;

      try {
        await sendInstituteEmail(row.institute_id, row.recipient_email, subject, { text, html });
        await pool.query(
          `SELECT public.fn_fm_mark_installment_reminded($1::uuid)`,
          [row.installment_id],
        );
        await pool.query(
          `SELECT public.fn_fm_insert_reminder_log($1::uuid, $2::uuid, $3::uuid, $4::uuid, 'email', $5::text, $6::text, $7::text, 'sent', 'auto')`,
          [row.institute_id, row.student_id, row.application_id, row.installment_id, row.recipient_email, subject, text],
        );
        sent += 1;
      } catch (err) {
        failed += 1;
        await pool.query(
          `SELECT public.fn_fm_insert_reminder_log($1::uuid, $2::uuid, $3::uuid, $4::uuid, 'email', $5::text, $6::text, $7::text, 'failed', 'auto')`,
          [
            row.institute_id,
            row.student_id,
            row.application_id,
            row.installment_id,
            row.recipient_email,
            subject,
            err instanceof Error ? err.message : 'SMTP error',
          ],
        ).catch(() => undefined);
      }
    }

    return { checked: dueRows.length, sent, failed };
  } catch (err) {
    logger.error({ err, instituteId }, 'Failed running daily auto fee reminders job');
    throw err;
  }
};

const feeManagementService = {
  // --- STUDENT FEE OVERVIEW, CUSTOM ITEMS, INSTALLMENT PLAN & ADJUSTMENTS ---
  getStudentFeeOverview: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getSessionAuth(req);
    const studentId = String(req.params.studentId || '');
    if (!instituteId || !feeUuidSchema.safeParse(studentId).success) {
      res.status(400).json({ success: false, message: 'Invalid student identifier' });
      return;
    }
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const scope = getUserScope(req);
      const resolved = await resolveStudentAndApp(client, instituteId, studentId);
      if (!resolved.studentId && !resolved.applicationId) {
        res.status(404).json({ success: false, message: 'Student not found' });
        return;
      }

      const ctxRes = await client.query<{ ctx: StudentOverviewContext }>(
        `SELECT public.fn_fm_get_student_overview_context($1::uuid, $2::uuid, $3::uuid, $4::uuid[]) AS ctx`,
        [instituteId, resolved.studentId, resolved.applicationId, scope.batchIds],
      );
      const ctx = ctxRes.rows[0]?.ctx;

      if (scope.isBranchRestricted || scope.isBatchRestricted) {
        const rec = ctx?.primary_rec ?? null;
        let allowed = Boolean(rec);
        if (rec) {
          allowed = await canAccessScopedRecord(client, instituteId, scope, rec.branch_id, rec.batch_id, {
            recordCourseId: rec.course_id,
          });
          if (!allowed && resolved.studentId && scope.isBatchRestricted) {
            for (const row of ctx?.enrollment_rows ?? []) {
              if (await canAccessScopedRecord(client, instituteId, scope, row.eff_branch_id, row.batch_id)) {
                allowed = true;
                break;
              }
            }
          }
        }
        if (!allowed) {
          res.status(403).json({ success: false, message: 'Permission denied for this student fee record.' });
          return;
        }
      }

      const appIds = Array.isArray(ctx?.app_ids) ? ctx.app_ids : [];
      const summariesRaw = await Promise.all(
        appIds.map((aid) => getApplicationFeeSummary(pool, instituteId, aid)),
      );
      const summaries = summariesRaw.filter((s): s is NonNullable<typeof s> => Boolean(s));

      const aggregate = {
        base_fee: roundMoney(summaries.reduce((acc, s) => acc + s.base_fee, 0)),
        discount_total: roundMoney(summaries.reduce((acc, s) => acc + s.discount_total, 0)),
        waiver_total: roundMoney(summaries.reduce((acc, s) => acc + s.waiver_total, 0)),
        late_fee_total: roundMoney(summaries.reduce((acc, s) => acc + s.late_fee_total, 0)),
        net_payable: roundMoney(summaries.reduce((acc, s) => acc + s.net_payable, 0)),
        net_paid: roundMoney(summaries.reduce((acc, s) => acc + s.net_paid, 0)),
        balance_due: roundMoney(summaries.reduce((acc, s) => acc + s.balance_due, 0)),
        advance_credit: roundMoney(summaries.reduce((acc, s) => acc + s.advance_credit, 0)),
        overdue_amount: roundMoney(summaries.reduce((acc, s) => acc + s.overdue_amount, 0)),
      };

      res.json({ success: true, data: { summaries, aggregate } });
    } catch (err) {
      logger.error({ err, instituteId, studentId }, 'Failed to fetch student fee overview');
      res.status(500).json({ success: false, message: 'Failed to load student fee details' });
    } finally {
      client?.release();
    }
  },

  saveStudentFeeItems: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getSessionAuth(req);
    const studentId = String(req.params.studentId || '');
    if (!instituteId || !feeUuidSchema.safeParse(studentId).success) {
      res.status(400).json({ success: false, message: 'Invalid identifier' });
      return;
    }
    const parsed = studentFeeItemsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, message: parsed.error.issues[0]?.message || 'Invalid fee items' });
      return;
    }
    const { application_id: applicationId, items } = parsed.data;
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const resolved = await resolveStudentAndApp(client, instituteId, studentId);
      await client.query('BEGIN');
      await client.query(
        `SELECT public.fn_fm_replace_student_fee_items($1::uuid, $2::uuid, $3::uuid, $4::jsonb)`,
        [instituteId, resolved.studentId, applicationId, JSON.stringify(items)],
      );
      const summary = await recalculateApplicationPaymentStatus(client, instituteId, applicationId);
      if (summary?.plan_id) {
        await upsertStudentFeePlanAndInstallments(client, instituteId, {
          applicationId,
          studentId: resolved.studentId,
          courseId: summary.course_id,
          cadence: summary.cadence,
          installmentCount: summary.installment_count,
          firstDueDate: summary.first_due_date,
        });
      }
      await client.query('COMMIT');
      res.json({ success: true, data: summary, message: 'Student fee structure saved' });
    } catch (err) {
      await client?.query('ROLLBACK').catch(() => undefined);
      logger.error({ err, instituteId, studentId }, 'Failed to save student fee items');
      res.status(500).json({ success: false, message: 'Unable to update student fee structure' });
    } finally {
      client?.release();
    }
  },

  saveStudentFeePlan: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getSessionAuth(req);
    const studentId = String(req.params.studentId || '');
    if (!instituteId || !feeUuidSchema.safeParse(studentId).success) {
      res.status(400).json({ success: false, message: 'Invalid identifier' });
      return;
    }
    const parsed = studentFeePlanSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, message: parsed.error.issues[0]?.message || 'Invalid installment plan' });
      return;
    }
    const d = parsed.data;
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const resolved = await resolveStudentAndApp(client, instituteId, studentId);
      await client.query('BEGIN');
      const instConfig = await getInstituteConfig(client, instituteId);
      const isInstallmentRequest = d.cadence.toLowerCase() !== 'one_time' || (d.installment_count ?? 1) > 1;
      if (isInstallmentRequest && !instConfig.fee_settings.allow_installments) {
        await client.query('ROLLBACK');
        res.status(400).json({
          success: false,
          message: 'Installment plans are disabled in System Settings > Fee & Payment Configuration.',
        });
        return;
      }
      await upsertStudentFeePlanAndInstallments(client, instituteId, {
        applicationId: d.application_id,
        studentId: resolved.studentId,
        cadence: d.cadence as InstallmentCadence,
        installmentCount: d.installment_count,
        firstDueDate: d.first_due_date || null,
        notes: d.notes,
        customInstallments: d.custom_installments,
      });
      const summary = await recalculateApplicationPaymentStatus(client, instituteId, d.application_id);
      await client.query('COMMIT');
      res.json({ success: true, data: summary, message: 'Installment schedule saved' });
    } catch (err) {
      await client?.query('ROLLBACK').catch(() => undefined);
      logger.error({ err, instituteId, studentId }, 'Failed to save installment plan');
      res.status(500).json({ success: false, message: 'Unable to save installment schedule' });
    } finally {
      client?.release();
    }
  },

  addAdjustment: async (req: Request, res: Response): Promise<void> => {
    const { instituteId, staffId } = getSessionAuth(req);
    const studentId = String(req.params.studentId || '');
    if (!instituteId || !feeUuidSchema.safeParse(studentId).success) {
      res.status(400).json({ success: false, message: 'Invalid identifier' });
      return;
    }
    const parsed = adjustmentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, message: parsed.error.issues[0]?.message || 'Invalid adjustment details' });
      return;
    }
    const d = parsed.data;
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const resolved = await resolveStudentAndApp(client, instituteId, studentId);
      const applicationId = d.application_id || resolved.applicationId;
      if (!applicationId) {
        res.status(400).json({ success: false, message: 'Student has no linked application for fee adjustment' });
        return;
      }

      await client.query('BEGIN');
      const appLockRes = await client.query<{ row: LockedApplicationRow | null }>(
        `SELECT public.fn_fm_lock_application($1::uuid, $2::uuid) AS row`,
        [instituteId, applicationId],
      );
      const lockedApp = appLockRes.rows[0]?.row;
      if (!lockedApp) {
        await client.query('ROLLBACK');
        res.status(404).json({ success: false, message: 'Fee ledger not found for application' });
        return;
      }
      const curSummary = await getApplicationFeeSummary(client, instituteId, applicationId);
      if (!curSummary) {
        await client.query('ROLLBACK');
        res.status(404).json({ success: false, message: 'Fee ledger not found for application' });
        return;
      }

      let finalAmount = roundMoney(d.amount ?? 0);
      const pctValue: number | null = d.percentage_value ?? null;
      const calcMode: 'fixed' | 'percentage' = d.calculation_mode;
      const title = d.title;

      if (calcMode === 'percentage' && pctValue) {
        finalAmount = roundMoney((curSummary.base_fee * pctValue) / 100);
      }

      if (finalAmount <= 0) {
        await client.query('ROLLBACK');
        res.status(400).json({ success: false, message: 'Calculated adjustment amount must be greater than zero' });
        return;
      }

      if (['discount', 'scholarship', 'waiver'].includes(d.adjustment_type) && finalAmount > curSummary.balance_due + 0.005) {
        await client.query('ROLLBACK');
        res.status(400).json({
          success: false,
          message: `Adjustment amount (₹${finalAmount.toFixed(2)}) exceeds the remaining payable balance of ₹${curSummary.balance_due.toFixed(2)}.`,
        });
        return;
      }

      await client.query(
        `SELECT public.fn_fm_insert_adjustment(
           $1::uuid, $2::uuid, $3::uuid, $4::text, $5::text,
           $6::text, $7::numeric, $8::numeric, $9::text, $10::uuid
         )`,
        [
          instituteId,
          resolved.studentId,
          applicationId,
          d.adjustment_type,
          title,
          calcMode,
          pctValue,
          finalAmount,
          d.reason,
          staffId,
        ],
      );

      const summary = await recalculateApplicationPaymentStatus(client, instituteId, applicationId);
      if (summary?.plan_id && summary.cadence !== 'custom') {
        await upsertStudentFeePlanAndInstallments(client, instituteId, {
          applicationId,
          studentId: resolved.studentId,
          courseId: summary.course_id,
          cadence: summary.cadence,
          installmentCount: summary.installment_count,
          firstDueDate: summary.first_due_date,
        });
      }
      const appLabel = [
        lockedApp.student_name,
        lockedApp.application_no ? `(${lockedApp.application_no})` : null,
      ]
        .filter(Boolean)
        .join(' ') || applicationId;
      await insertFeeAuditLog(
        client,
        req,
        instituteId,
        'add_fee_adjustment',
        `Applied ${d.adjustment_type} "${title}" of ₹${finalAmount.toFixed(2)} for ${appLabel}`,
      );
      await client.query('COMMIT');
      res.status(201).json({ success: true, data: summary, message: 'Fee adjustment applied' });
    } catch (err) {
      await client?.query('ROLLBACK').catch(() => undefined);
      logger.error({ err, instituteId, studentId }, 'Failed to add fee adjustment');
      res.status(500).json({ success: false, message: 'Failed to apply fee adjustment' });
    } finally {
      client?.release();
    }
  },

  voidAdjustment: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getSessionAuth(req);
    const { id } = req.params;
    if (!instituteId || !feeUuidSchema.safeParse(id).success) {
      res.status(400).json({ success: false, message: 'Invalid identifier' });
      return;
    }
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const upd = await client.query<{ res: { found: boolean; application_id: string | null } }>(
        `SELECT public.fn_fm_void_adjustment($1::uuid, $2::uuid) AS res`,
        [instituteId, id],
      );
      const result = upd.rows[0]?.res;
      if (!result?.found) {
        await client.query('ROLLBACK');
        res.status(404).json({ success: false, message: 'Adjustment not found' });
        return;
      }
      const appId = result.application_id;
      let summary = null;
      if (appId) {
        summary = await recalculateApplicationPaymentStatus(client, instituteId, appId);
        if (summary?.plan_id && summary.cadence !== 'custom') {
          await upsertStudentFeePlanAndInstallments(client, instituteId, {
            applicationId: appId,
            studentId: summary.student_id,
            courseId: summary.course_id,
            cadence: summary.cadence,
            installmentCount: summary.installment_count,
            firstDueDate: summary.first_due_date,
          });
        }
      }
      await insertFeeAuditLog(client, req, instituteId, 'void_fee_adjustment', `Voided fee adjustment ${id}`);
      await client.query('COMMIT');
      res.json({ success: true, data: summary, message: 'Adjustment voided' });
    } catch (err) {
      await client?.query('ROLLBACK').catch(() => undefined);
      logger.error({ err, instituteId }, 'Failed to void fee adjustment');
      res.status(500).json({ success: false, message: 'Failed to void adjustment' });
    } finally {
      client?.release();
    }
  },

  // --- PAYMENT COLLECTION, EDIT, CANCEL & LATE FEE SCAN ---
  collectPayment: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }
    let normalizedBody = req.body;
    try {
      if (req.body && typeof req.body === 'object' && 'method' in req.body) {
        normalizedBody = {
          ...req.body,
          method: normalizePaymentMode((req.body as { method?: unknown }).method),
        };
      }
    } catch (modeErr) {
      if (modeErr instanceof InvalidPaymentModeError) {
        res.status(400).json({ success: false, message: modeErr.message });
        return;
      }
      throw modeErr;
    }
    const parsed = collectPaymentSchema.safeParse(normalizedBody);
    if (!parsed.success) {
      res.status(400).json({ success: false, message: parsed.error.issues[0]?.message || 'Invalid payment request' });
      return;
    }
    const d = parsed.data;
    const headerIdempotencyKey =
      typeof req.headers?.['idempotency-key'] === 'string' ? req.headers['idempotency-key'].trim() : '';
    const idempotencyKey = (d.idempotency_key || headerIdempotencyKey || '').slice(0, 128) || null;
    let client: PoolClient | undefined;
    let resolvedAppIdForCatch: string | null = d.application_id || null;
    let resolvedStudentIdForCatch: string | null = d.student_id || null;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      let targetAppId = d.application_id || null;
      let targetStudentId = d.student_id || null;

      if (!targetAppId && targetStudentId) {
        const stuRes = await client.query<{ application_id: string | null }>(
          `SELECT public.fn_fm_get_student_app_id($1::uuid, $2::uuid) AS application_id`,
          [instituteId, targetStudentId],
        );
        targetAppId = stuRes.rows[0]?.application_id ?? null;
      }
      if (!targetAppId) {
        await client.query('ROLLBACK');
        res.status(400).json({ success: false, message: 'Select a valid student enrollment / application' });
        return;
      }
      resolvedAppIdForCatch = targetAppId;

      const appRes = await client.query<{ row: LockedApplicationRow | null }>(
        `SELECT public.fn_fm_lock_application($1::uuid, $2::uuid) AS row`,
        [instituteId, targetAppId],
      );
      const lockedApp = appRes.rows[0]?.row;
      if (!lockedApp) {
        await client.query('ROLLBACK');
        res.status(404).json({ success: false, message: 'Application not found' });
        return;
      }
      const scope = getUserScope(req);
      const canCollect = await canAccessScopedRecord(
        client,
        instituteId,
        scope,
        lockedApp.branch_id,
        lockedApp.batch_id,
        { recordCourseId: lockedApp.course_id },
      );
      if (!canCollect) {
        await client.query('ROLLBACK');
        res.status(403).json({
          success: false,
          message: 'Permission denied: cannot collect payment outside your assigned branch, course, or batch scope.',
        });
        return;
      }
      if (!targetStudentId) {
        const sLookup = await client.query<{ id: string | null }>(
          `SELECT public.fn_fm_get_student_id_by_app($1::uuid, $2::uuid) AS id`,
          [instituteId, targetAppId],
        );
        targetStudentId = sLookup.rows[0]?.id ?? null;
      }
      resolvedStudentIdForCatch = targetStudentId;
      if (idempotencyKey) {
        const replay = await verifyIdempotentPaymentReplay(client, instituteId, idempotencyKey, scope, {
          applicationId: targetAppId,
          explicitStudentId: d.student_id || null,
          resolvedStudentId: targetStudentId,
          amount: d.amount,
          method: d.method,
          paymentCategory: d.payment_category,
        });
        if (replay.found) {
          await client.query('ROLLBACK');
          if (!replay.ok) {
            res.status(replay.status).json({ success: false, message: replay.message });
            return;
          }
          res.status(200).json({
            success: true,
            data: replay.payment,
            idempotent_replay: true,
            message: `Payment already recorded (${replay.payment.receipt_no || replay.payment.id})`,
          });
          return;
        }
      }
      if (d.reference) {
        const dupRef = await client.query<{ row: { id: string; receipt_no: string | null } | null }>(
          `SELECT public.fn_fm_check_duplicate_reference($1::uuid, $2::text) AS row`,
          [instituteId, d.reference],
        );
        if (dupRef.rows[0]?.row) {
          await client.query('ROLLBACK');
          res.status(409).json({
            success: false,
            message: `Duplicate cheque/UTR reference "${d.reference}" already exists (${dupRef.rows[0].row.receipt_no || dupRef.rows[0].row.id}).`,
          });
          return;
        }
      }

      const instConfig = await getInstituteConfig(client, instituteId);
      const enabledMethods = instConfig.payment_method_settings.enabled_methods || [];
      if (enabledMethods.length > 0 && d.method !== 'other') {
        const normalizedMethod =
          d.method === 'online'
            ? 'razorpay'
            : d.method === 'dd'
              ? 'cheque'
              : d.method === 'pos'
                ? 'card'
                : d.method;
        if (!enabledMethods.includes(d.method) && !enabledMethods.includes(normalizedMethod)) {
          await client.query('ROLLBACK');
          res.status(400).json({
            success: false,
            message: `Payment method "${d.method}" is disabled in System Settings > Payment Methods.`,
          });
          return;
        }
      }

      const summary = await getApplicationFeeSummary(client, instituteId, targetAppId);
      const balanceValidation = validateApplicationPayableBalance(
        summary,
        lockedApp.status,
        d.amount,
        d.payment_category,
      );
      if (!balanceValidation.ok) {
        await client.query('ROLLBACK');
        res.status(balanceValidation.status).json({
          success: false,
          message: balanceValidation.message,
        });
        return;
      }

      const { staffId } = getSessionAuth(req);
      const userObj = req.user as { name?: unknown; email?: unknown } | undefined;
      const receivedByName = String(userObj?.name || userObj?.email || 'Staff');
      const effectiveRemarks = (d.remarks || d.notes || '').trim();
      const offlineMetadata = {
        source: d.method === 'online' ? 'online' : 'offline',
        received_by: staffId,
        received_by_name: receivedByName,
        remarks: effectiveRemarks || null,
      };

      const receiptNo = await generateNextReceiptNumber(client, instituteId);
      const created = await createPaymentRecord(client, {
        instituteId,
        applicationId: targetAppId,
        studentId: targetStudentId,
        courseId: lockedApp.course_id,
        feeComponentId: d.fee_component_id || null,
        amount: d.amount,
        provider: 'manual',
        method: d.method,
        providerPaymentId: d.reference || '',
        paymentCategory: d.payment_category,
        notes: effectiveRemarks,
        receiptNo,
        rawResponse: offlineMetadata,
        paidAt: d.paid_at || '',
        idempotencyKey,
        gatewayVerified: false,
      });
      const initialPaymentStatus = created.status;

      await recalculateApplicationPaymentStatus(client, instituteId, targetAppId, {
        changedBy: staffId,
        reason: `Offline payment (${created.method}): ${receiptNo}`,
      });
      if (initialPaymentStatus === 'paid' && Number(d.amount) > 0 && !['rejected', 'withdrawn'].includes(lockedApp.status.toLowerCase())) {
        await ensureStudentCreatedFromApplication(client, instituteId, targetAppId);
      }
      const appLabel = [
        lockedApp.student_name,
        lockedApp.application_no ? `(${lockedApp.application_no})` : null,
      ]
        .filter(Boolean)
        .join(' ') || targetAppId;
      await insertFeeAuditLog(
        client,
        req,
        instituteId,
        'collect_payment',
        `Collected ₹${Number(d.amount).toFixed(2)} via ${created.method} (${receiptNo}, status: ${initialPaymentStatus}) for ${appLabel}`,
      );
      await client.query('COMMIT');
      res.status(201).json({
        success: true,
        data: created.payment,
        message: initialPaymentStatus === 'pending'
          ? `Cheque/DD recorded (${receiptNo}) — awaiting clearance`
          : `Payment collected (${receiptNo})`,
      });
    } catch (err) {
      await client?.query('ROLLBACK').catch(() => undefined);
      const pgErr = err as { code?: string };
      if (pgErr?.code === '23505' && idempotencyKey && resolvedAppIdForCatch) {
        const replay = await verifyIdempotentPaymentReplay(
          pool,
          instituteId,
          idempotencyKey,
          getUserScope(req),
          {
            applicationId: resolvedAppIdForCatch,
            explicitStudentId: d.student_id || null,
            resolvedStudentId: resolvedStudentIdForCatch,
            amount: d.amount,
            method: d.method,
            paymentCategory: d.payment_category,
          },
        ).catch(() => ({ found: false as const }));
        if (replay.found) {
          if (!replay.ok) {
            res.status(replay.status).json({ success: false, message: replay.message });
            return;
          }
          res.status(200).json({
            success: true,
            data: replay.payment,
            idempotent_replay: true,
            message: `Payment already recorded (${replay.payment.receipt_no || replay.payment.id})`,
          });
          return;
        }
      }
      logger.error({ err, instituteId }, 'Failed to collect payment');
      res.status(500).json({ success: false, message: 'Unable to record fee payment' });
    } finally {
      client?.release();
    }
  },

  updatePayment: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getSessionAuth(req);
    const { paymentId } = req.params;
    if (!instituteId || !feeUuidSchema.safeParse(paymentId).success) {
      res.status(400).json({ success: false, message: 'Invalid payment ID' });
      return;
    }
    const parsed = updatePaymentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, message: parsed.error.issues[0]?.message || 'Invalid correction payload' });
      return;
    }
    const d = parsed.data;
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const existingRes = await client.query<{ row: PaymentForUpdateRow | null }>(
        `SELECT public.fn_fm_get_payment_for_update($1::uuid, $2::uuid) AS row`,
        [instituteId, paymentId],
      );
      const existingRow = existingRes.rows[0]?.row;
      if (!existingRow) {
        await client.query('ROLLBACK');
        res.status(404).json({ success: false, message: 'Payment not found' });
        return;
      }
      if (existingRow.cancelled_at) {
        await client.query('ROLLBACK');
        res.status(400).json({ success: false, message: 'Cancelled payments cannot be edited' });
        return;
      }

      if (d.amount !== undefined && existingRow.application_id) {
        const currentSummary = await getApplicationFeeSummary(client, instituteId, existingRow.application_id);
        if (currentSummary) {
          const delta = roundMoney(Number(d.amount) - Number(existingRow.amount || 0));
          if (delta > currentSummary.balance_due + 0.005) {
            await client.query('ROLLBACK');
            res.status(400).json({
              success: false,
              message: `Corrected amount exceeds remaining course balance due (₹${roundMoney(currentSummary.balance_due + Number(existingRow.amount || 0)).toFixed(2)}).`,
            });
            return;
          }
        }
      }

      const updated = await client.query<{ payment: Record<string, unknown> }>(
        `SELECT public.fn_fm_update_payment(
           $1::uuid, $2::uuid, $3::numeric, $4::text,
           $5::text, $6::text, $7::text, $8::text
         ) AS payment`,
        [
          instituteId,
          paymentId,
          d.amount ?? null,
          d.method ?? null,
          d.reference ?? null,
          d.paid_at ?? null,
          d.payment_category ?? null,
          d.notes ?? null,
        ],
      );

      if (existingRow.application_id) {
        await recalculateApplicationPaymentStatus(client, instituteId, existingRow.application_id);
      }
      await insertFeeAuditLog(client, req, instituteId, 'update_payment', `Updated payment ${paymentId}`);
      await client.query('COMMIT');
      res.json({ success: true, data: updated.rows[0]?.payment ?? null, message: 'Payment record updated' });
    } catch (err) {
      await client?.query('ROLLBACK').catch(() => undefined);
      logger.error({ err, instituteId, paymentId }, 'Failed to update payment');
      res.status(500).json({ success: false, message: 'Unable to update payment record' });
    } finally {
      client?.release();
    }
  },

  clearOrBouncePayment: async (req: Request, res: Response): Promise<void> => {
    const { instituteId, staffId } = getSessionAuth(req);
    const { paymentId } = req.params;
    if (!instituteId || !feeUuidSchema.safeParse(paymentId).success) {
      res.status(400).json({ success: false, message: 'Invalid payment ID' });
      return;
    }
    const parsed = clearOrBounceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, message: parsed.error.issues[0]?.message || 'Invalid clearance action' });
      return;
    }
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const payRes = await client.query<{ row: PaymentForClearanceRow | null }>(
        `SELECT public.fn_fm_get_payment_for_clearance($1::uuid, $2::uuid) AS row`,
        [instituteId, paymentId],
      );
      const row = payRes.rows[0]?.row;
      if (!row) {
        await client.query('ROLLBACK');
        res.status(404).json({ success: false, message: 'Payment record not found' });
        return;
      }
      const isOnlineRow =
        String(row.provider || '').toLowerCase() === 'razorpay' ||
        ['razorpay', 'online'].includes(String(row.method || '').toLowerCase());
      const isChequeOrDd = ['cheque', 'dd'].includes(String(row.method || '').toLowerCase());
      if (isOnlineRow || !isChequeOrDd) {
        await client.query('ROLLBACK');
        res.status(400).json({
          success: false,
          message: 'Clearance is only supported for offline Cheque or DD receipts.',
        });
        return;
      }
      if (row.cancelled_at || String(row.status || '').toLowerCase() !== 'pending') {
        await client.query('ROLLBACK');
        res.status(409).json({
          success: false,
          message: 'This cheque/DD receipt has already been processed.',
        });
        return;
      }

      const nextStatus = parsed.data.action === 'clear' ? 'paid' : 'failed';
      const receiptLabel = row.receipt_no || paymentId;
      const reasonText = parsed.data.notes || (parsed.data.action === 'clear' ? 'Cheque/DD cleared' : 'Cheque/DD bounced');

      await client.query(
        `SELECT public.fn_fm_apply_clearance($1::uuid, $2::uuid, $3::text, $4::text, $5::text, $6::uuid)`,
        [instituteId, paymentId, nextStatus, reasonText, parsed.data.action, staffId || null],
      );

      let summary = null;
      if (row.application_id) {
        summary = await recalculateApplicationPaymentStatus(client, instituteId, row.application_id, {
          changedBy: staffId,
          reason: `Receipt ${receiptLabel} ${parsed.data.action === 'clear' ? 'cleared' : 'bounced'}`,
        });
        await client.query(
          `SELECT public.fn_fm_record_application_history($1::uuid, $2::uuid, $3::text, $4::uuid)`,
          [
            instituteId,
            row.application_id,
            `Receipt ${receiptLabel} ${parsed.data.action === 'clear' ? 'cleared' : 'bounced'}: ${reasonText}`,
            staffId,
          ],
        );
      }

      await insertFeeAuditLog(
        client,
        req,
        instituteId,
        parsed.data.action === 'clear' ? 'clear_cheque_payment' : 'bounce_cheque_payment',
        `Receipt ${receiptLabel} (${row.method}) marked ${nextStatus}: ${reasonText}`,
      );
      await client.query('COMMIT');
      res.json({
        success: true,
        message: parsed.data.action === 'clear'
          ? `Receipt ${receiptLabel} cleared and balance updated`
          : `Receipt ${receiptLabel} marked as bounced/failed`,
        data: summary,
      });
    } catch (err) {
      await client?.query('ROLLBACK').catch(() => undefined);
      logger.error({ err, instituteId, paymentId }, 'Failed to update cheque clearance');
      res.status(500).json({ success: false, message: 'Unable to update cheque clearance' });
    } finally {
      client?.release();
    }
  },

  checkOnlinePaymentStatus: async (req: Request, res: Response): Promise<void> => {
    const { instituteId, staffId } = getSessionAuth(req);
    const { paymentId } = req.params;
    if (!instituteId || !feeUuidSchema.safeParse(paymentId).success) {
      res.status(400).json({ success: false, message: 'Invalid payment ID' });
      return;
    }
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const payRes = await client.query<{ row: PaymentForStatusCheckRow | null }>(
        `SELECT public.fn_fm_get_payment_for_status_check($1::uuid, $2::uuid) AS row`,
        [instituteId, paymentId],
      );
      const row = payRes.rows[0]?.row;
      if (!row) {
        await client.query('ROLLBACK');
        res.status(404).json({ success: false, message: 'Payment record not found' });
        return;
      }
      const isOnlineRow =
        String(row.provider || '').toLowerCase() === 'razorpay' ||
        ['razorpay', 'online'].includes(String(row.method || '').toLowerCase());
      if (!isOnlineRow) {
        await client.query('ROLLBACK');
        res.status(400).json({ success: false, message: 'Status check is only available for online Razorpay payments.' });
        return;
      }
      if (row.cancelled_at || !['pending', 'created'].includes(String(row.status || '').toLowerCase())) {
        await client.query('ROLLBACK');
        res.status(409).json({ success: false, message: 'This payment has already been finalized.' });
        return;
      }

      const result = await reconcileSingleOnlinePendingPayment(client, instituteId, row, {
        changedBy: staffId,
        markExpiredIfUnpaid: false,
      });
      await client.query('COMMIT');
      res.json({
        success: true,
        status: result.status,
        message: result.message,
      });
    } catch (err) {
      await client?.query('ROLLBACK').catch(() => undefined);
      logger.error({ err, instituteId, paymentId }, 'Failed to check online payment status');
      res.status(500).json({ success: false, message: 'Unable to check online payment status' });
    } finally {
      client?.release();
    }
  },

  cancelPayment: async (req: Request, res: Response): Promise<void> => {
    const { instituteId, staffId } = getSessionAuth(req);
    const { paymentId } = req.params;
    if (!instituteId || !feeUuidSchema.safeParse(paymentId).success) {
      res.status(400).json({ success: false, message: 'Invalid payment ID' });
      return;
    }
    const parsed = cancelPaymentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, message: parsed.error.issues[0]?.message || 'Cancellation reason required' });
      return;
    }
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const payRes = await client.query<{ row: PaymentForCancelRow | null }>(
        `SELECT public.fn_fm_get_payment_for_cancel($1::uuid, $2::uuid) AS row`,
        [instituteId, paymentId],
      );
      const row = payRes.rows[0]?.row;
      if (!row) {
        await client.query('ROLLBACK');
        res.status(404).json({ success: false, message: 'Payment record not found' });
        return;
      }
      if (row.cancelled_at || String(row.status || '').toLowerCase() === 'cancelled') {
        await client.query('ROLLBACK');
        res.status(400).json({ success: false, message: 'Payment is already cancelled' });
        return;
      }
      if (Number(row.refunded) > 0 || row.has_active_refund) {
        await client.query('ROLLBACK');
        res.status(400).json({ success: false, message: 'Payments with a pending or processed refund cannot be cancelled' });
        return;
      }

      await client.query(
        `SELECT public.fn_fm_cancel_payment($1::uuid, $2::uuid, $3::uuid, $4::text)`,
        [instituteId, paymentId, staffId, parsed.data.reason],
      );

      const receiptLabel = row.receipt_no || paymentId;
      let summary = null;
      if (row.application_id) {
        summary = await recalculateApplicationPaymentStatus(client, instituteId, row.application_id, {
          changedBy: staffId,
          reason: `Receipt ${receiptLabel} voided`,
          trigger: 'void',
        });
        await client.query(
          `SELECT public.fn_fm_record_application_history($1::uuid, $2::uuid, $3::text, $4::uuid)`,
          [instituteId, row.application_id, `Receipt ${receiptLabel} voided`, staffId],
        );
      }
      await insertFeeAuditLog(
        client,
        req,
        instituteId,
        'cancel_payment',
        `Cancelled payment ${receiptLabel}: ${parsed.data.reason}`,
      );
      await client.query('COMMIT');
      res.json({
        success: true,
        message: 'Payment cancelled and fee balance recalculated',
        data: summary
          ? {
              ...summary,
              fee_due: summary.balance_due > 0.005,
              voided_by: staffId,
              void_reason: parsed.data.reason,
            }
          : null,
      });
    } catch (err) {
      await client?.query('ROLLBACK').catch(() => undefined);
      logger.error({ err, instituteId, paymentId }, 'Failed to cancel payment');
      res.status(500).json({ success: false, message: 'Unable to cancel payment' });
    } finally {
      client?.release();
    }
  },

  applyLateFees: async (req: Request, res: Response): Promise<void> => {
    const { instituteId, staffId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const config = await getInstituteConfig(client, instituteId);
      const lateFeeAmount = roundMoney(config.fee_settings.late_fee_amount);
      const graceDays = Math.max(0, Math.floor(Number(config.fee_settings.late_fee_grace_days) || 0));
      if (!config.fee_settings.late_fee_enabled || lateFeeAmount <= 0) {
        await client.query('ROLLBACK');
        res.status(400).json({
          success: false,
          message: 'Late fee penalty is disabled or set to ₹0 in System Settings > Fee & Payment Configuration.',
        });
        return;
      }

      const scope = getUserScope(req);
      const lateRes = await client.query<{ res: LateFeeApplyResult }>(
        `SELECT public.fn_fm_apply_late_fees_scoped(
           $1::uuid, $2::uuid, $3::numeric, $4::int,
           $5::boolean, $6::uuid[], $7::boolean, $8::uuid[], $9::boolean, $10::uuid[]
         ) AS res`,
        [
          instituteId,
          staffId,
          lateFeeAmount,
          graceDays,
          scope.isBranchRestricted,
          scope.branchIds,
          scope.isCourseRestricted,
          scope.courseIds,
          scope.isBatchRestricted,
          scope.batchIds,
        ],
      );
      const appliedCount = Number(lateRes.rows[0]?.res?.applied_count ?? 0);
      const touchedApps = Array.isArray(lateRes.rows[0]?.res?.touched_application_ids)
        ? lateRes.rows[0].res.touched_application_ids
        : [];

      for (const appId of touchedApps) {
        await recalculateApplicationPaymentStatus(client, instituteId, appId);
      }

      await client.query('COMMIT');
      res.json({
        success: true,
        applied_count: appliedCount,
        amount_per_installment: lateFeeAmount,
        message: appliedCount > 0
          ? `Applied ₹${lateFeeAmount} late fee to ${appliedCount} overdue installment(s).`
          : 'No eligible overdue installments past grace period found.',
      });
    } catch (err) {
      await client?.query('ROLLBACK').catch(() => undefined);
      logger.error({ err, instituteId }, 'Failed to apply late fees');
      res.status(500).json({ success: false, message: 'Failed to apply late fees' });
    } finally {
      client?.release();
    }
  },

  // --- PHASE 3: CENTRAL LEDGER, OUTSTANDING DUES, REMINDERS & REPORTS ---
  listLedger: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }
    const scope = getUserScope(req);
    const search = String(req.query.search || '').trim();
    const method = String(req.query.method || '').trim().toLowerCase();
    const status = String(req.query.status || '').trim().toLowerCase();
    const source = String(req.query.source || '').trim().toLowerCase();
    const category = String(req.query.category || '').trim().toLowerCase();
    const dateFromRaw = String(req.query.date_from || '').trim();
    const dateToRaw = String(req.query.date_to || '').trim();
    const courseIdRaw = String(req.query.course_id || '').trim();
    const requestedBranchIdRaw = String(req.query.branch_id || '').trim();

    const branchId = requestedBranchIdRaw && feeUuidSchema.safeParse(requestedBranchIdRaw).success ? requestedBranchIdRaw : null;
    const courseId = courseIdRaw && feeUuidSchema.safeParse(courseIdRaw).success ? courseIdRaw : null;
    const dateFrom = /^\d{4}-\d{2}-\d{2}$/.test(dateFromRaw) ? dateFromRaw : null;
    const dateTo = /^\d{4}-\d{2}-\d{2}$/.test(dateToRaw) ? dateToRaw : null;

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const rowsRes = await client.query<{ rows_json: Array<Record<string, any>> | null }>(
        `SELECT public.fn_fm_list_ledger(
           $1::uuid,
           $2::boolean, $3::uuid[],
           $4::boolean, $5::uuid[],
           $6::boolean, $7::uuid[],
           $8::uuid, $9::text, $10::text, $11::text, $12::text, $13::text,
           $14::date, $15::date, $16::uuid
         ) AS rows_json`,
        [
          instituteId,
          scope.isBranchRestricted,
          scope.branchIds,
          scope.isCourseRestricted,
          scope.courseIds,
          scope.isBatchRestricted,
          scope.batchIds,
          branchId,
          search || null,
          method || null,
          category || null,
          status || null,
          source || null,
          dateFrom,
          dateTo,
          courseId,
        ],
      );

      const rows = Array.isArray(rowsRes.rows[0]?.rows_json) ? rowsRes.rows[0].rows_json : [];
      const validRows = rows.filter(
        (r) =>
          !r.cancelled_at &&
          ['paid', 'captured', 'succeeded', 'completed', 'partially_refunded', 'refunded'].includes(
            String(r.status || '').toLowerCase(),
          ),
      );
      const pendingRows = rows.filter(
        (r) =>
          !r.cancelled_at &&
          r.source === 'offline' &&
          String(r.status || '').toLowerCase() === 'pending' &&
          ['cheque', 'dd'].includes(String(r.method || '').toLowerCase()),
      );
      const summary = {
        total_collected: roundMoney(validRows.reduce((acc, r) => acc + Number(r.amount || 0), 0)),
        online_total: roundMoney(
          validRows.filter((r) => r.source === 'online').reduce((acc, r) => acc + Number(r.amount || 0), 0),
        ),
        offline_total: roundMoney(
          validRows.filter((r) => r.source === 'offline').reduce((acc, r) => acc + Number(r.amount || 0), 0),
        ),
        pending_clearance_total: roundMoney(
          pendingRows.reduce((acc, r) => acc + Number(r.amount || 0), 0),
        ),
        advance_collected: roundMoney(
          validRows.filter((r) => r.payment_category === 'advance').reduce((acc, r) => acc + Number(r.amount || 0), 0),
        ),
        refunded_total: roundMoney(validRows.reduce((acc, r) => acc + Number(r.refunded_amount || 0), 0)),
        cancelled_count: rows.filter((r) => Boolean(r.cancelled_at)).length,
        transaction_count: rows.length,
      };

      res.json({ success: true, data: rows, summary });
    } catch (err) {
      logger.error({ err, instituteId }, 'Failed to load payment ledger');
      res.status(500).json({ success: false, message: 'Failed to retrieve payment ledger' });
    } finally {
      client?.release();
    }
  },

  listOutstandingDues: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }
    const scope = getUserScope(req);
    const search = String(req.query.search || '').trim().toLowerCase();
    const courseIdRaw = String(req.query.course_id || '').trim();
    const duesBranchIdRaw = String(req.query.branch_id || '').trim();
    const overdueOnly = String(req.query.overdue_only || '') === 'true';

    const duesBranchId = duesBranchIdRaw && feeUuidSchema.safeParse(duesBranchIdRaw).success ? duesBranchIdRaw : null;
    const courseId = courseIdRaw && feeUuidSchema.safeParse(courseIdRaw).success ? courseIdRaw : null;

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const baseRes = await client.query<{ rows_json: OutstandingDueSqlRow[] | null }>(
        `SELECT public.fn_fm_list_outstanding_dues(
           $1::uuid,
           $2::boolean, $3::uuid[],
           $4::boolean, $5::uuid[],
           $6::boolean, $7::uuid[],
           $8::uuid, $9::uuid
         ) AS rows_json`,
        [
          instituteId,
          scope.isBranchRestricted,
          scope.branchIds,
          scope.isCourseRestricted,
          scope.courseIds,
          scope.isBatchRestricted,
          scope.batchIds,
          duesBranchId,
          courseId,
        ],
      );

      const baseRows = Array.isArray(baseRes.rows[0]?.rows_json) ? baseRes.rows[0].rows_json : [];
      const todayIso = new Date().toISOString().slice(0, 10);
      const todayMs = new Date(todayIso).getTime();
      const dues = baseRows
        .map((r) => {
          const netPayable = roundMoney(Math.max(0, Number(r.base_fee) - Number(r.discount_total) - Number(r.waiver_total) + Number(r.late_fee_total)));
          const netPaid = roundMoney(r.net_paid);
          const balanceDue = roundMoney(Math.max(0, netPayable - netPaid));
          const overdueAmt = roundMoney(r.overdue_amount);
          const daysOverdue =
            r.next_due_date && r.next_due_date < todayIso
              ? Math.max(0, Math.floor((todayMs - new Date(`${r.next_due_date}T00:00:00`).getTime()) / 86400000))
              : 0;
          return {
            application_id: r.application_id,
            application_no: r.application_no,
            student_id: r.student_id,
            student_code: r.student_code,
            student_name: r.student_name,
            email: r.email,
            phone: r.phone,
            course_id: r.course_id,
            course_name: r.course_name,
            batch_id: r.batch_id,
            batch_name: r.batch_name,
            cadence: r.cadence || 'one_time',
            net_payable: netPayable,
            net_paid: netPaid,
            balance_due: balanceDue,
            overdue_amount: overdueAmt > 0 ? overdueAmt : daysOverdue > 0 ? balanceDue : 0,
            next_due_date: r.next_due_date,
            days_overdue: daysOverdue,
            last_reminder_sent_at: r.last_reminder_sent_at,
          };
        })
        .filter((d) => d.balance_due > 0.01)
        .filter((d) => (!overdueOnly || d.overdue_amount > 0.01 || d.days_overdue > 0))
        .filter((d) => {
          if (!search) return true;
          return (
            d.student_name.toLowerCase().includes(search) ||
            (d.student_code || '').toLowerCase().includes(search) ||
            d.application_no.toLowerCase().includes(search) ||
            (d.course_name || '').toLowerCase().includes(search)
          );
        });

      const summary = {
        total_due_students: dues.length,
        total_outstanding: roundMoney(dues.reduce((acc, d) => acc + d.balance_due, 0)),
        total_overdue: roundMoney(dues.reduce((acc, d) => acc + d.overdue_amount, 0)),
        overdue_students_count: dues.filter((d) => d.overdue_amount > 0 || d.days_overdue > 0).length,
      };

      res.json({ success: true, data: dues, summary });
    } catch (err) {
      logger.error({ err, instituteId }, 'Failed to fetch outstanding dues');
      res.status(500).json({ success: false, message: 'Failed to retrieve outstanding dues' });
    } finally {
      client?.release();
    }
  },

  sendReminders: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }
    const parsed = sendRemindersSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, message: 'Invalid reminder request' });
      return;
    }
    const { student_ids: studentIds, application_ids: applicationIds, send_to_all_overdue: sendToAllOverdue, custom_message: customMessage } = parsed.data;

    try {
      const scope = getUserScope(req);

      if (sendToAllOverdue && !scope.isBranchRestricted && !scope.isCourseRestricted && !scope.isBatchRestricted) {
        const autoRes = await runDailyAutoFeeRemindersJob(instituteId);
        res.json({
          success: true,
          sent: autoRes.sent,
          failed: autoRes.failed,
          message: `Processed ${autoRes.checked} due installment(s): ${autoRes.sent} reminder(s) sent, ${autoRes.failed} failed.`,
        });
        return;
      }

      const targetsRes = await pool.query<{ rows_json: ReminderTargetRow[] | null }>(
        `SELECT public.fn_fm_list_reminder_targets(
           $1::uuid, $2::uuid[], $3::uuid[],
           $4::boolean, $5::uuid[],
           $6::boolean, $7::uuid[],
           $8::boolean, $9::uuid[]
         ) AS rows_json`,
        [
          instituteId,
          applicationIds,
          studentIds,
          scope.isBranchRestricted,
          scope.branchIds,
          scope.isCourseRestricted,
          scope.courseIds,
          scope.isBatchRestricted,
          scope.batchIds,
        ],
      );
      const targets = Array.isArray(targetsRes.rows[0]?.rows_json) ? targetsRes.rows[0].rows_json : [];

      let sent = 0;
      let failed = 0;
      for (const target of targets) {
        const feeSum = await getApplicationFeeSummary(pool, instituteId, target.application_id);
        const dueAmount = feeSum?.balance_due ?? 0;
        if (dueAmount <= 0.01) continue;

        if (!target.email) {
          failed += 1;
          await pool.query(
            `SELECT public.fn_fm_insert_reminder_log($1::uuid, $2::uuid, $3::uuid, NULL::uuid, 'email', 'No email on file', 'Fee Reminder', 'Student email missing', 'skipped', 'manual')`,
            [instituteId, target.student_id, target.application_id],
          );
          continue;
        }

        const subject = `Fee Payment Reminder — ${target.course_name || 'Course Fees'}`;
        const bodyText =
          customMessage ||
          `Dear ${target.student_name},\n\nYour pending fee balance for ${target.course_name || 'your course'} at ${target.institute_name} is ₹${dueAmount.toLocaleString('en-IN')}.\nPlease settle the payment via the Student Portal or institute desk.\n\nRegards,\n${target.institute_name}`;
        const bodyHtml = `<div style="font-family:Arial,sans-serif;padding:20px;border:1px solid #e2e8f0;border-radius:8px;max-width:600px;"><h2 style="margin:0 0 12px;">Fee Payment Reminder</h2><p>Dear <strong>${target.student_name}</strong>,</p><p>${customMessage ? customMessage.replace(/\n/g, '<br/>') : `This is a reminder that your outstanding fee balance for <strong>${target.course_name || 'your course'}</strong> is <strong>₹${dueAmount.toLocaleString('en-IN')}</strong>.`}</p><p>Regards,<br/><strong>${target.institute_name}</strong></p></div>`;

        try {
          await sendInstituteEmail(instituteId, target.email, subject, { text: bodyText, html: bodyHtml });
          await pool.query(
            `SELECT public.fn_fm_insert_reminder_log($1::uuid, $2::uuid, $3::uuid, NULL::uuid, 'email', $4::text, $5::text, $6::text, 'sent', 'manual')`,
            [instituteId, target.student_id, target.application_id, target.email, subject, bodyText],
          );
          sent += 1;
        } catch (sendErr) {
          failed += 1;
          await pool.query(
            `SELECT public.fn_fm_insert_reminder_log($1::uuid, $2::uuid, $3::uuid, NULL::uuid, 'email', $4::text, $5::text, $6::text, 'failed', 'manual')`,
            [
              instituteId,
              target.student_id,
              target.application_id,
              target.email,
              subject,
              sendErr instanceof Error ? sendErr.message : 'SMTP send error',
            ],
          ).catch(() => undefined);
        }
      }

      res.json({
        success: true,
        sent,
        failed,
        message: `Reminders processed: ${sent} sent, ${failed} failed/skipped.`,
      });
    } catch (err) {
      logger.error({ err, instituteId }, 'Failed to send fee reminders');
      res.status(500).json({ success: false, message: 'Failed to send fee reminders' });
    }
  },

  listReminderLogs: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const scope = getUserScope(req);
      const logsRes = await client.query<{ rows_json: Array<Record<string, unknown>> | null }>(
        `SELECT public.fn_fm_list_reminder_logs(
           $1::uuid,
           $2::boolean, $3::uuid[],
           $4::boolean, $5::uuid[],
           $6::boolean, $7::uuid[]
         ) AS rows_json`,
        [
          instituteId,
          scope.isBranchRestricted,
          scope.branchIds,
          scope.isCourseRestricted,
          scope.courseIds,
          scope.isBatchRestricted,
          scope.batchIds,
        ],
      );
      res.json({ success: true, data: Array.isArray(logsRes.rows[0]?.rows_json) ? logsRes.rows[0].rows_json : [] });
    } catch (err) {
      logger.error({ err, instituteId }, 'Failed to fetch reminder logs');
      res.status(500).json({ success: false, message: 'Failed to retrieve reminder logs' });
    } finally {
      client?.release();
    }
  },

  getCollectionReport: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }
    const scope = getUserScope(req);
    const dateFrom = String(req.query.date_from || '').trim() || new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10);
    const dateTo = String(req.query.date_to || '').trim() || new Date().toISOString().slice(0, 10);
    const requestedBranchIdRaw = String(req.query.branch_id || '').trim();
    const branchId = requestedBranchIdRaw && feeUuidSchema.safeParse(requestedBranchIdRaw).success ? requestedBranchIdRaw : null;

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const repRes = await client.query<{ rep: CollectionReportSqlData }>(
        `SELECT public.fn_fm_collection_report(
           $1::uuid, $2::date, $3::date,
           $4::boolean, $5::uuid[],
           $6::boolean, $7::uuid[],
           $8::boolean, $9::uuid[],
           $10::uuid
         ) AS rep`,
        [
          instituteId,
          dateFrom,
          dateTo,
          scope.isBranchRestricted,
          scope.branchIds,
          scope.isCourseRestricted,
          scope.courseIds,
          scope.isBatchRestricted,
          scope.batchIds,
          branchId,
        ],
      );
      const rep = repRes.rows[0]?.rep;
      const dailyRows = Array.isArray(rep?.daily) ? rep.daily : [];
      const monthlyRows = Array.isArray(rep?.monthly) ? rep.monthly : [];
      const modeRows = Array.isArray(rep?.by_mode) ? rep.by_mode : [];
      const staffRows = Array.isArray(rep?.by_staff) ? rep.by_staff : [];

      const grossRange = roundMoney(dailyRows.reduce((acc, r) => acc + Number(r.total_collected || 0), 0));
      const refundsRange = roundMoney(rep?.total_refunded ?? 0);

      res.json({
        success: true,
        data: {
          range: { date_from: dateFrom, date_to: dateTo, gross_collected: grossRange, refunded: refundsRange, net_collected: roundMoney(Math.max(0, grossRange - refundsRange)) },
          daily: dailyRows,
          monthly: monthlyRows,
          by_mode: modeRows,
          by_staff: staffRows,
        },
      });
    } catch (err) {
      logger.error({ err, instituteId }, 'Failed to build fee collection report');
      res.status(500).json({ success: false, message: 'Failed to generate fee collection report' });
    } finally {
      client?.release();
    }
  },

  getSummaryReport: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getSessionAuth(req);
    if (!instituteId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }
    const scope = getUserScope(req);
    const requestedBranchIdRaw = String(req.query.branch_id || '').trim();
    const branchId = requestedBranchIdRaw && feeUuidSchema.safeParse(requestedBranchIdRaw).success ? requestedBranchIdRaw : null;

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const studentRowsRes = await client.query<{ rows_json: FeeSummaryStudentSqlRow[] | null }>(
        `SELECT public.fn_fm_summary_report(
           $1::uuid,
           $2::boolean, $3::uuid[],
           $4::boolean, $5::uuid[],
           $6::boolean, $7::uuid[],
           $8::uuid
         ) AS rows_json`,
        [
          instituteId,
          scope.isBranchRestricted,
          scope.branchIds,
          scope.isCourseRestricted,
          scope.courseIds,
          scope.isBatchRestricted,
          scope.batchIds,
          branchId,
        ],
      );

      const rawRows = Array.isArray(studentRowsRes.rows[0]?.rows_json) ? studentRowsRes.rows[0].rows_json : [];
      const studentWise = rawRows.map((r) => {
        const base = roundMoney(r.base_fee);
        const discount = roundMoney(r.discount_total);
        const waiver = roundMoney(r.waiver_total);
        const lateFee = roundMoney(r.late_fee_total);
        const netPayable = roundMoney(Math.max(0, base - discount - waiver + lateFee));
        const netPaid = roundMoney(Math.max(0, Number(r.gross_paid) - Number(r.refunded_total)));
        const balanceDue = roundMoney(Math.max(0, netPayable - netPaid));
        const advanceCredit = roundMoney(Math.max(0, netPaid - netPayable));
        const status = balanceDue <= 0.01 && netPayable > 0 ? 'paid' : netPaid > 0.01 ? 'partial' : 'unpaid';
        return {
          application_id: r.application_id,
          student_id: r.student_id,
          student_code: r.student_code,
          student_name: r.student_name,
          course_id: r.course_id,
          course_name: r.course_name || 'Unassigned',
          batch_id: r.batch_id,
          batch_name: r.batch_name || 'Unallocated',
          batch_code: r.batch_code,
          branch_id: r.branch_id,
          branch_name: r.branch_name || 'Main / Unassigned',
          branch_code: r.branch_code,
          base_fee: base,
          discount_total: discount,
          waiver_total: waiver,
          late_fee_total: lateFee,
          net_payable: netPayable,
          net_paid: netPaid,
          refunded_total: roundMoney(r.refunded_total),
          balance_due: balanceDue,
          advance_credit: advanceCredit,
          status,
        };
      });

      const batchMap = new Map<string, FeeSummaryBatchBucket>();
      const branchMap = new Map<string, FeeSummaryBranchBucket>();

      for (const st of studentWise) {
        const key = `${st.batch_id || 'none'}::${st.course_name}`;
        const existing = batchMap.get(key) || {
          batch_id: st.batch_id,
          batch_name: st.batch_name,
          batch_code: st.batch_code,
          course_name: st.course_name,
          student_count: 0,
          total_expected: 0,
          total_discounts: 0,
          total_late_fees: 0,
          total_collected: 0,
          total_refunded: 0,
          total_outstanding: 0,
        };
        existing.student_count += 1;
        existing.total_expected = roundMoney(existing.total_expected + st.net_payable);
        existing.total_discounts = roundMoney(existing.total_discounts + st.discount_total + st.waiver_total);
        existing.total_late_fees = roundMoney(existing.total_late_fees + st.late_fee_total);
        existing.total_collected = roundMoney(existing.total_collected + st.net_paid);
        existing.total_refunded = roundMoney(existing.total_refunded + st.refunded_total);
        existing.total_outstanding = roundMoney(existing.total_outstanding + st.balance_due);
        batchMap.set(key, existing);

        const bKey = st.branch_id || 'unassigned';
        const bExisting = branchMap.get(bKey) || {
          branch_id: st.branch_id,
          branch_name: st.branch_name,
          branch_code: st.branch_code,
          student_count: 0,
          total_expected: 0,
          total_discounts: 0,
          total_late_fees: 0,
          total_collected: 0,
          total_refunded: 0,
          total_outstanding: 0,
        };
        bExisting.student_count += 1;
        bExisting.total_expected = roundMoney(bExisting.total_expected + st.net_payable);
        bExisting.total_discounts = roundMoney(bExisting.total_discounts + st.discount_total + st.waiver_total);
        bExisting.total_late_fees = roundMoney(bExisting.total_late_fees + st.late_fee_total);
        bExisting.total_collected = roundMoney(bExisting.total_collected + st.net_paid);
        bExisting.total_refunded = roundMoney(bExisting.total_refunded + st.refunded_total);
        bExisting.total_outstanding = roundMoney(bExisting.total_outstanding + st.balance_due);
        branchMap.set(bKey, bExisting);
      }

      const batchWise = Array.from(batchMap.values()).map((b) => ({
        ...b,
        collection_rate: b.total_expected > 0 ? Math.min(100, Math.round((b.total_collected / b.total_expected) * 1000) / 10) : 0,
      }));
      const branchWise = Array.from(branchMap.values()).map((b) => ({
        ...b,
        collection_rate: b.total_expected > 0 ? Math.min(100, Math.round((b.total_collected / b.total_expected) * 1000) / 10) : 0,
      }));

      res.json({ success: true, data: { student_wise: studentWise, batch_wise: batchWise, branch_wise: branchWise } });
    } catch (err) {
      logger.error({ err, instituteId }, 'Failed to build student/batch fee report');
      res.status(500).json({ success: false, message: 'Failed to retrieve student & batch fee reports' });
    } finally {
      client?.release();
    }
  },
};

export const reconcileSingleOnlinePendingPayment = async (
  dbClient: PoolClient | typeof pool,
  instituteId: string,
  row: PendingOnlinePaymentRow,
  options?: { changedBy?: string | null; markExpiredIfUnpaid?: boolean },
): Promise<{ status: 'paid' | 'failed' | 'pending'; message: string }> => {
  try {
    const gateway = await getActiveInstituteRazorpay(instituteId).catch(() => null);
    let resolvedStatus: 'paid' | 'failed' | 'pending' = 'pending';
    let capturedPaymentId: string | null = row.provider_payment_id;
    let capturedMethod = 'razorpay';
    let failureReason = 'Payment failed at gateway';

    if (gateway && (row.provider_order_id || row.provider_payment_id)) {
      const authHeader = `Basic ${Buffer.from(`${gateway.key_id}:${gateway.key_secret}`).toString('base64')}`;
      if (row.provider_order_id) {
        const resp = await fetch(
          `https://api.razorpay.com/v1/orders/${encodeURIComponent(row.provider_order_id)}/payments`,
          { headers: { Authorization: authHeader } },
        ).catch(() => null);
        if (resp?.ok) {
          const payload = (await resp.json().catch(() => null)) as {
            items?: Array<{ id?: string; status?: string; method?: string; error_description?: string }>;
          } | null;
          const items = Array.isArray(payload?.items) ? payload.items : [];
          const captured = items.find((item) => String(item.status || '').toLowerCase() === 'captured');
          if (captured?.id) {
            resolvedStatus = 'paid';
            capturedPaymentId = captured.id;
            capturedMethod = captured.method || 'razorpay';
          } else if (items.length > 0 && items.every((item) => String(item.status || '').toLowerCase() === 'failed')) {
            resolvedStatus = 'failed';
            failureReason = items[0]?.error_description || 'Payment failed at Razorpay';
          }
        }
      } else if (row.provider_payment_id) {
        const resp = await fetch(
          `https://api.razorpay.com/v1/payments/${encodeURIComponent(row.provider_payment_id)}`,
          { headers: { Authorization: authHeader } },
        ).catch(() => null);
        if (resp?.ok) {
          const pay = (await resp.json().catch(() => null)) as {
            id?: string;
            status?: string;
            method?: string;
            error_description?: string;
          } | null;
          const st = String(pay?.status || '').toLowerCase();
          if (st === 'captured') {
            resolvedStatus = 'paid';
            capturedPaymentId = pay?.id || row.provider_payment_id;
            capturedMethod = pay?.method || 'razorpay';
          } else if (st === 'failed') {
            resolvedStatus = 'failed';
            failureReason = pay?.error_description || 'Payment failed at Razorpay';
          }
        }
      }
    }

    if (resolvedStatus === 'paid') {
      await dbClient.query(
        `SELECT public.fn_fm_mark_payment_reconciled($1::uuid, 'paid', $2::text, $3::text, NULL::text)`,
        [row.id, capturedPaymentId, capturedMethod],
      );
      if (row.application_id) {
        await recalculateApplicationPaymentStatus(dbClient, instituteId, row.application_id, {
          changedBy: options?.changedBy ?? null,
          reason: 'Online Razorpay payment confirmed via status check',
        });
        await ensureStudentCreatedFromApplication(dbClient as PoolClient, instituteId, row.application_id);
      }
      return { status: 'paid', message: 'Payment confirmed as Paid from Razorpay.' };
    }

    if (resolvedStatus === 'failed' || options?.markExpiredIfUnpaid) {
      const reason =
        resolvedStatus === 'failed'
          ? failureReason
          : 'Expired after 24 hours without payment completion';
      await dbClient.query(
        `SELECT public.fn_fm_mark_payment_reconciled($1::uuid, 'failed', NULL::text, NULL::text, $2::text)`,
        [row.id, reason],
      );
      if (row.application_id) {
        await recalculateApplicationPaymentStatus(dbClient, instituteId, row.application_id, {
          changedBy: options?.changedBy ?? null,
          reason,
        });
      }
      return {
        status: 'failed',
        message: resolvedStatus === 'failed' ? 'Payment marked Failed based on Razorpay status.' : 'Pending payment expired after 24 hours.',
      };
    }

    return { status: 'pending', message: 'Still awaiting payment confirmation from Razorpay.' };
  } catch (err) {
    throw err;
  }
};

export const reconcileStaleOnlinePendingPayments = async (
  targetInstituteId?: string,
): Promise<{ checked: number; markedPaid: number; markedFailed: number }> => {
  try {
    const staleRes = await pool.query<{ rows_json: StaleOnlinePaymentRow[] | null }>(
      `SELECT public.fn_fm_list_stale_online_payments($1::uuid) AS rows_json`,
      [targetInstituteId ?? null],
    );
    const staleRows = Array.isArray(staleRes.rows[0]?.rows_json) ? staleRes.rows[0].rows_json : [];

    let markedPaid = 0;
    let markedFailed = 0;
    for (const row of staleRows) {
      let client: PoolClient | undefined;
      try {
        client = await pool.connect();
        await client.query('BEGIN');
        const res = await reconcileSingleOnlinePendingPayment(client, row.institute_id, row, {
          markExpiredIfUnpaid: true,
        });
        await client.query('COMMIT');
        if (res.status === 'paid') markedPaid += 1;
        else if (res.status === 'failed') markedFailed += 1;
      } catch (err) {
        await client?.query('ROLLBACK').catch(() => undefined);
        logger.warn({ err, paymentId: row.id }, 'Failed to reconcile stale online payment');
      } finally {
        client?.release();
      }
    }
    return { checked: staleRows.length, markedPaid, markedFailed };
  } catch (err) {
    logger.error({ err, targetInstituteId }, 'Failed reconciling stale online pending payments');
    throw err;
  }
};

export default feeManagementService;
