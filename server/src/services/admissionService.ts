import type { Request, Response } from 'express';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { access, constants, mkdir, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import pino from 'pino';
import type { PoolClient } from 'pg';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import pool from '@src/db/db';
import { doesScopeIncludeMainBranch } from '@src/utils/userScope';
import {
  checkStudentAlreadyEnrolledOrPaidCourse,
  createRazorpayOrderForInstitute,
  submitAdmission,
} from '@src/services/publicInstitutionService';
import { getActiveInstituteRazorpay } from '@src/services/paymentGatewayService';
import { sendInstituteAdmissionEmail, sendInstituteEmail } from '@src/services/smtpSettingsService';
import { createStudentPassword, getStudentLoginUrl } from '@src/services/studentCredentials';
import { canAccessScopedRecord, getUserScope } from '@src/utils/userScope';
import {
  getInstituteConfig,
  generateNextRollNumber,
  getDefaultEnrollmentSubjectIds,
} from '@src/services/instituteConfigHelper';
import {
  createPaymentRecord,
  derivePaymentStatusForMode,
  generateNextReceiptNumber,
  getApplicationFeeSummary,
  InvalidPaymentModeError,
  normalizePaymentMode,
  recalculateApplicationPaymentStatus,
  syncAdmissionStatus,
  upsertStudentFeePlanAndInstallments,
  validateApplicationPayableBalance,
  verifyIdempotentPaymentReplay,
  type InstallmentCadence,
} from '@src/services/feeLedgerHelper';
import type { AdmissionCancelInput } from '@src/schemas/admissionCancelSchema';
import type { AdmissionRefundInput } from '@src/schemas/admissionRefundSchema';
import type {
  AdmissionManualTransitionValidationResult,
  AllocationEmailApplicationRow,
  ApplicationFinancialsSummary,
} from '@src/interfaces/admissionInterface';

const logger = pino();
const uuidSchema = z.string().uuid();
const managedDocumentTypes = new Set([
  'student_photo',
  'identity_proof',
  'academic_record',
  'other_document',
]);

const getManagedUploadPath = (storageKey: string, applicationNo: string): string | null => {
  const segments = storageKey.split('/');
  const [root, storedApplicationNo, documentType, filename] = segments;
  if (
    storageKey.includes('\\') ||
    segments.length !== 4 ||
    root !== 'uploads' ||
    storedApplicationNo !== applicationNo ||
    !documentType ||
    !managedDocumentTypes.has(documentType) ||
    !filename ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|pdf)$/i.test(filename)
  ) {
    return null;
  }

  const uploadsRoot = path.resolve(__dirname, '../../uploads');
  const filePath = path.resolve(uploadsRoot, ...segments.slice(1));
  const relativePath = path.relative(uploadsRoot, filePath);
  if (!relativePath || relativePath.startsWith(`..${path.sep}`) || path.isAbsolute(relativePath)) {
    return null;
  }
  return filePath;
};

const normalizeStatusToDb = (rawStatus: unknown): string | null => {
  if (typeof rawStatus !== 'string' || !rawStatus.trim()) return null;
  const s = rawStatus.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (s === 'application_submitted' || s === 'submitted' || s === 'draft') return 'submitted';
  if (
    s === 'under_review' ||
    s === 'documents_verification' ||
    s === 'documents_pending' ||
    s === 'under_verification' ||
    s === 'information_requested'
  ) {
    return 'under_review';
  }
  if (s === 'approved' || s === 'pending_approval' || s === 'shortlisted' || s === 'fee_pending' || s === 'fee_paid') {
    return 'approved';
  }
  if (s === 'rejected') return 'rejected';
  if (s === 'withdrawn' || s === 'cancelled' || s === 'canceled') return 'withdrawn';
  if (s === 'admission_confirmed' || s === 'admitted' || s === 'admission_completed' || s === 'confirmed') return 'admitted';
  return ['draft', 'submitted', 'under_review', 'documents_pending', 'shortlisted', 'approved', 'rejected', 'fee_paid', 'admitted', 'withdrawn'].includes(s)
    ? s
    : null;
};

const canonicalStageForTransition = (status: string): string => {
  const s = status.toLowerCase();
  if (s === 'draft') return 'submitted';
  if (s === 'documents_pending' || s === 'under_verification' || s === 'information_requested') return 'under_review';
  if (s === 'fee_paid' || s === 'shortlisted' || s === 'pending_approval' || s === 'fee_pending') return 'approved';
  return s;
};

const ALLOWED_MANUAL_TRANSITIONS: Record<string, string[]> = {
  submitted: ['submitted', 'under_review', 'approved', 'rejected', 'withdrawn'],
  under_review: ['under_review', 'approved', 'rejected', 'withdrawn'],
  approved: ['approved', 'under_review', 'admitted', 'rejected', 'withdrawn'],
  admitted: ['admitted', 'approved', 'rejected', 'withdrawn'],
  rejected: ['rejected'],
  withdrawn: ['withdrawn'],
};

const validateManualAdmissionTransition = (
  currentStatus: string,
  targetStatus: string,
  paymentStatus: 'pending' | 'partial' | 'paid' | 'refunded',
): AdmissionManualTransitionValidationResult => {
  const from = canonicalStageForTransition(currentStatus);
  const to = canonicalStageForTransition(targetStatus);
  if (from === to) return { ok: true };

  if (from === 'rejected' || from === 'withdrawn') {
    return {
      ok: false,
      message: `Cannot change status from ${from} because it is terminal.`,
    };
  }

  const allowed = ALLOWED_MANUAL_TRANSITIONS[from] ?? [];
  if (!allowed.includes(to)) {
    return {
      ok: false,
      message: `Invalid status transition from "${from}" to "${to}". Application must be approved and fully paid before confirming admission.`,
    };
  }

  if (to === 'admitted' && paymentStatus !== 'paid') {
    return {
      ok: false,
      message: `Cannot confirm admission because payment status is "${paymentStatus}". Full fee payment is required.`,
    };
  }

  return { ok: true };
};

const deactivateStudentAndReleaseSeat = async (
  dbClient: PoolClient,
  instituteId: string,
  applicationId: string,
  applicationNo: string,
  targetStatus: string,
  reasonNote: string,
): Promise<void> => {
  await dbClient.query(
    `SELECT public.fn_adm_deactivate_student_and_release_seat($1::uuid, $2::uuid, $3::text, $4::text, $5::text)`,
    [instituteId, applicationId, applicationNo, targetStatus, reasonNote],
  );
};

const getApplicationPaymentFinancials = async (
  dbClient: PoolClient | typeof pool,
  instituteId: string,
  applicationId: string,
): Promise<ApplicationFinancialsSummary> => {
  const summary = await getApplicationFeeSummary(dbClient, instituteId, applicationId);
  if (summary) {
    return {
      totalFees: summary.net_payable,
      totalPaid: summary.gross_paid,
      totalRefunded: summary.refunded_total,
      netPaid: summary.net_paid,
    };
  }
  return { totalFees: 0, totalPaid: 0, totalRefunded: 0, netPaid: 0 };
};

export const ensureStudentCreatedFromApplication = async (
  dbClient: PoolClient,
  instituteId: string,
  applicationId: string,
): Promise<void> => {
  try {
    const appRes = await dbClient.query<{ app: Record<string, any> | null }>(
      `SELECT public.fn_adm_lock_app_for_student($1::uuid, $2::uuid) AS app`,
      [instituteId, applicationId],
    );
    const app = appRes.rows[0]?.app;
    if (!app) return;

    const answers = (app.answers || {}) as Record<string, any>;
    const phone = String(answers.student_phone || app.guardian_phone || '0000000000');
    const email = (answers.student_email || app.guardian_email || null) as string | null;
    const studentName = String(app.student_name || '').trim();

    const { totalFees, totalRefunded, netPaid } = await getApplicationPaymentFinancials(
      dbClient,
      instituteId,
      applicationId,
    );
    const derivedFeeStatus =
      totalRefunded > 0 && netPaid <= 0
        ? 'refunded'
        : netPaid > 0 && totalFees > 0 && netPaid + 0.005 < totalFees
          ? 'partial'
          : netPaid > 0
            ? 'paid'
            : 'due';

    const instituteConfig = await getInstituteConfig(dbClient, instituteId);
    const resolvedAcademicYear = (app.academic_year || instituteConfig.academic_year.current_year || null) as
      | string
      | null;
    const resolvedRollNumber =
      (app.roll_number as string | null) ||
      (await generateNextRollNumber(
        dbClient,
        instituteId,
        instituteConfig.academic_year.auto_roll_no_prefix,
        app.course_id || null,
      ));

    if (!app.roll_number || !app.academic_year) {
      await dbClient.query(
        `SELECT public.fn_adm_sync_app_roll_year($1::uuid, $2::text, $3::text)`,
        [app.id, resolvedRollNumber, resolvedAcademicYear],
      );
    }

    const explicitExistingStudentId =
      typeof answers.existing_student_id === 'string' && uuidSchema.safeParse(answers.existing_student_id).success
        ? answers.existing_student_id
        : null;

    const defaultSubjectIds = app.course_id
      ? await getDefaultEnrollmentSubjectIds(dbClient, instituteId, app.course_id, app.batch_id || null)
      : [];

    const nameParts = studentName.split(' ').filter(Boolean);
    const firstName = nameParts[0] || studentName;
    const lastName = nameParts.slice(1).join(' ') || '';
    const generatedStudentCode = `STU-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;

    await dbClient.query(
      `SELECT public.fn_adm_upsert_student_enrollment_batch(
         $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::text, $6::text, $7::text,
         $8::text, $9::text, $10::text, $11::uuid, $12::uuid, $13::uuid,
         $14::text, $15::text, $16::date, $17::text, $18::date, $19::text,
         $20::text, $21::text, $22::text, $23::text, $24::text, $25::text, $26::text,
         $27::text, $28::text, $29::text, $30::text, $31::text, $32::text,
         $33::text, $34::text, $35::jsonb
       )`,
      [
        instituteId,
        applicationId,
        app.applicant_id || null,
        explicitExistingStudentId,
        studentName,
        firstName,
        lastName,
        phone,
        email,
        derivedFeeStatus,
        app.course_id || null,
        app.branch_id || null,
        app.batch_id || null,
        resolvedRollNumber,
        resolvedAcademicYear,
        app.admission_date || null,
        app.application_no || null,
        app.date_of_birth || null,
        app.gender || null,
        app.guardian_name || null,
        app.guardian_phone || null,
        app.guardian_email || null,
        answers.address || null,
        answers.city || null,
        answers.state || null,
        answers.pincode || null,
        app.blood_group || null,
        app.religion || null,
        app.category || null,
        app.caste || null,
        app.mother_tongue || null,
        app.languages_known || null,
        app.photo_url || null,
        generatedStudentCode,
        JSON.stringify(defaultSubjectIds),
      ],
    );
  } catch (err) {
    logger.warn({ err, applicationId }, 'Non-blocking student creation note:');
  }
};

const emailDeps = {
  sendAdmissionEmail: sendInstituteAdmissionEmail,
};

export const setAdmissionEmailSenderForTest = (fn?: typeof sendInstituteAdmissionEmail): void => {
  emailDeps.sendAdmissionEmail = fn || sendInstituteAdmissionEmail;
};

const resendEmailRateBuckets = new Map<string, { count: number; resetAt: number }>();

const checkResendEmailRateLimit = (key: string): boolean => {
  const now = Date.now();
  const bucket = resendEmailRateBuckets.get(key);
  if (!bucket || now > bucket.resetAt) {
    resendEmailRateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (bucket.count >= 5) return false;
  bucket.count += 1;
  return true;
};

const fetchAllocationEmailContext = async (
  instituteId: string,
  applicationId: string,
): Promise<AllocationEmailApplicationRow | null> => {
  let client: PoolClient | undefined;
  try {
    client = await pool.connect();
    const infoRes = await client.query<{ row: AllocationEmailApplicationRow | null }>(
      `SELECT public.fn_adm_fetch_allocation_email_context($1::uuid, $2::uuid) AS row`,
      [instituteId, applicationId],
    );
    return infoRes.rows[0]?.row ?? null;
  } finally {
    client?.release();
  }
};

const dispatchAllocationEmailForRow = async (
  req: Request,
  instituteId: string,
  row: AllocationEmailApplicationRow,
  rawEmail: string,
): Promise<void> => {
  const timings =
    row.batch_start_time && row.batch_end_time
      ? `${row.batch_start_time.slice(0, 5)} - ${row.batch_end_time.slice(0, 5)}`
      : null;

  let client: PoolClient | undefined;
  try {
    client = await pool.connect();
    let temporaryPassword: string | null = null;
    if (row.credentials_email_pending || !row.has_active_student) {
      if (!row.applicant_id) {
        throw new Error('Cannot send student credentials because this admission has no linked applicant account.');
      }

      temporaryPassword = createStudentPassword();
      const passwordHash = await bcrypt.hash(temporaryPassword, 12);
      const updateApplicant = await client.query<{ updated: boolean }>(
        `SELECT public.fn_adm_update_applicant_password($1::uuid, $2::text) AS updated`,
        [row.applicant_id, passwordHash],
      );
      if (!updateApplicant.rows[0]?.updated) {
        throw new Error('Cannot send student credentials because the linked applicant account was not found.');
      }
    }

    const loginUrl = getStudentLoginUrl(req, String(row.institute_slug || ''));
    await emailDeps.sendAdmissionEmail(instituteId, rawEmail, {
      studentName: row.student_name,
      institutionName: row.institute_name,
      applicationNo: row.application_no,
      courseName: row.course_name || 'Assigned Course',
      branchName: row.branch_name,
      batchName: row.batch_name,
      timings,
      studyMode: row.study_mode || 'offline',
      email: rawEmail,
      temporaryPassword,
      loginUrl,
      intro: temporaryPassword
        ? `Your course and batch have been assigned at ${row.institute_name}.`
        : `Your course and batch have been assigned at ${row.institute_name}. Please continue using your existing student portal password.`,
    });
    await client.query(
      `SELECT public.fn_adm_clear_credentials_pending($1::uuid, $2::uuid)`,
      [row.application_id, instituteId],
    );
  } finally {
    client?.release();
  }
};

const recordAllocationEmailFailureAudit = async (
  req: Request,
  instituteId: string,
  applicationId: string,
  errMessage: string,
): Promise<void> => {
  const actorName =
    typeof (req.user as { name?: unknown } | undefined)?.name === 'string'
      ? String((req.user as { name: string }).name)
      : 'System';
  let client: PoolClient | undefined;
  try {
    client = await pool.connect();
    await client.query(
      `SELECT public.fn_adm_record_audit_log($1::uuid, $2::text, 'Admissions', 'Allocation Email Failed', $3::text, $4::text)`,
      [
        instituteId,
        actorName,
        `Allocation email not sent for application ${applicationId}: ${errMessage}`.slice(0, 500),
        req.ip || null,
      ],
    );
  } catch {
    // Non-blocking audit note
  } finally {
    client?.release();
  }
};

const sendAdmissionEmailIfCourseAndBatchAssigned = async (
  req: Request,
  instituteId: string,
  applicationId: string,
  prevAllocation: { course_id: string | null; branch_id: string | null; batch_id: string | null },
): Promise<void> => {
  let claimedKey: string | null = null;
  let client: PoolClient | undefined;
  try {
    const row = await fetchAllocationEmailContext(instituteId, applicationId);
    if (!row) return;
    if (!row.course_id || !row.batch_id) return;
    if (prevAllocation.course_id && prevAllocation.batch_id) return;

    const rawEmail = row.email ? row.email.trim().toLowerCase() : '';
    if (!rawEmail || rawEmail.endsWith('@student.local')) {
      logger.info(
        { instituteId, applicationId, applicationNo: row.application_no },
        'Skipping allocation email: applicant has no email address',
      );
      return;
    }

    const assignmentKey = `${row.course_id}:${row.branch_id || ''}:${row.batch_id}`;
    client = await pool.connect();
    const claimRes = await client.query<{ claimed: boolean }>(
      `SELECT public.fn_adm_claim_allocation_email_key($1::uuid, $2::uuid, $3::text) AS claimed`,
      [applicationId, instituteId, assignmentKey],
    );
    if (!claimRes.rows[0]?.claimed) return;
    claimedKey = assignmentKey;

    await dispatchAllocationEmailForRow(req, instituteId, row, rawEmail);
  } catch (err: unknown) {
    const errMessage = err instanceof Error ? err.message : String(err);
    if (claimedKey) {
      let releaseClient: PoolClient | undefined;
      try {
        releaseClient = await pool.connect();
        await releaseClient.query(
          `SELECT public.fn_adm_release_allocation_email_key($1::uuid, $2::uuid, $3::text)`,
          [applicationId, instituteId, claimedKey],
        );
      } catch {
        // Non-blocking cleanup
      } finally {
        releaseClient?.release();
      }
    }
    logger.error({ err, instituteId, applicationId }, 'Allocation saved but student admission email failed');
    await recordAllocationEmailFailureAudit(req, instituteId, applicationId, errMessage);
  } finally {
    client?.release();
  }
};

const fetchApplicationDetailById = async (
  client: PoolClient,
  instituteId: string,
  applicationId: string,
  scopeOptions?: {
    isBranchRestricted: boolean;
    branchIds: string[];
    includeMainBranch: boolean;
    isBatchRestricted: boolean;
    batchIds: string[];
  },
): Promise<unknown | null> => {
  const res = await client.query<{ data: unknown | null }>(
    `SELECT public.fn_adm_get_application_by_id(
       $1::uuid, $2::uuid, $3::boolean, $4::boolean, $5::uuid[], $6::boolean, $7::boolean, $8::uuid[]
     ) AS data`,
    [
      instituteId,
      applicationId,
      Boolean(scopeOptions),
      scopeOptions?.isBranchRestricted ?? false,
      scopeOptions?.branchIds ?? [],
      scopeOptions?.includeMainBranch ?? false,
      scopeOptions?.isBatchRestricted ?? false,
      scopeOptions?.batchIds ?? [],
    ],
  );
  return res.rows[0]?.data ?? null;
};

const admissionService = {
  createFromAdmin: async (req: Request, res: Response): Promise<void> => {
    const user = req.user as { institute_id?: unknown } | undefined;
    const instituteId = user?.institute_id;
    if (typeof instituteId !== 'string' || !uuidSchema.safeParse(instituteId).success) {
      res.status(instituteId ? 403 : 401).json({ success: false, message: 'A valid institution session is required' });
      return;
    }
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const institution = await client.query<{ slug: string }>(
        `SELECT slug FROM public.fn_adm_get_active_institute($1::uuid)`,
        [instituteId],
      );
      const slug = institution.rows[0]?.slug;
      if (!slug) {
        res.status(404).json({ success: false, message: 'Institution not found' });
        return;
      }

      const scope = getUserScope(req);
      if (scope.isBranchRestricted) {
        if (scope.branchIds.length === 0) {
          res.status(403).json({ success: false, message: 'Permission denied: no branches assigned to your account.' });
          return;
        }
        const bodyObj = (req.body || {}) as Record<string, unknown>;
        const requestedBranchId =
          typeof bodyObj.branch_id === 'string' && uuidSchema.safeParse(bodyObj.branch_id).success
            ? bodyObj.branch_id
            : null;
        if (requestedBranchId && !scope.branchIds.includes(requestedBranchId)) {
          res.status(403).json({
            success: false,
            message: 'Permission denied: cannot submit admission for another branch.',
          });
          return;
        }
        const requestedBranchName = typeof bodyObj.branch_name === 'string' ? bodyObj.branch_name.trim() : '';
        if (!requestedBranchId && requestedBranchName) {
          const bCheck = await client.query<{ branch_id: string | null }>(
            `SELECT public.fn_adm_resolve_branch_id_by_name($1::uuid, $2::text) AS branch_id`,
            [instituteId, requestedBranchName],
          );
          const resolvedBranch = bCheck.rows[0]?.branch_id;
          if (resolvedBranch && !scope.branchIds.includes(resolvedBranch)) {
            res.status(403).json({
              success: false,
              message: 'Permission denied: cannot submit admission for another branch.',
            });
            return;
          }
        }
        if (!requestedBranchId && !requestedBranchName) {
          const defaultBranch = await client.query<{ id: string; name: string }>(
            `SELECT id, name FROM public.fn_adm_get_default_scoped_branch($1::uuid, $2::uuid[])`,
            [instituteId, scope.branchIds],
          );
          if (defaultBranch.rows[0]) {
            bodyObj.branch_id = defaultBranch.rows[0].id;
            bodyObj.branch_name = defaultBranch.rows[0].name;
          }
        }
      }

      const bodyObj = (req.body || {}) as Record<string, unknown>;
      const reqCourseId =
        typeof bodyObj.course_id === 'string' && uuidSchema.safeParse(bodyObj.course_id).success
          ? bodyObj.course_id
          : null;
      const reqBatchId =
        typeof bodyObj.batch_id === 'string' && uuidSchema.safeParse(bodyObj.batch_id).success
          ? bodyObj.batch_id
          : null;
      const reqBranchId =
        typeof bodyObj.branch_id === 'string' && uuidSchema.safeParse(bodyObj.branch_id).success
          ? bodyObj.branch_id
          : null;

      if (scope.isCourseRestricted && (!reqCourseId || !scope.courseIds.includes(reqCourseId))) {
        res.status(403).json({
          success: false,
          message: 'Permission denied: cannot submit admission for an unassigned course.',
        });
        return;
      }
      if (scope.isBatchRestricted) {
        if (
          !(await canAccessScopedRecord(client, instituteId, scope, reqBranchId, reqBatchId, {
            recordCourseId: reqCourseId,
          }))
        ) {
          res.status(403).json({
            success: false,
            message: 'Permission denied: selected batch or course is outside your assigned batch scope.',
          });
          return;
        }
      }

      client.release();
      client = undefined;

      const delegatedReq = Object.assign(Object.create(req) as Request, {
        params: { ...req.params, slug },
      });
      await submitAdmission(delegatedReq, res);
    } catch (error: unknown) {
      logger.error({ error, instituteId }, 'Could not create admission from admin form');
      res.status(500).json({ success: false, message: 'Unable to create admission application' });
    } finally {
      client?.release();
    }
  },

  createPaymentOrder: async (req: Request, res: Response): Promise<void> => {
    const user = req.user as { institute_id?: unknown } | undefined;
    const instituteId = user?.institute_id;
    if (typeof instituteId !== 'string' || !uuidSchema.safeParse(instituteId).success) {
      res.status(instituteId ? 403 : 401).json({ success: false, message: 'A valid institution session is required' });
      return;
    }
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const instRes = await client.query<{ id: string; name: string }>(
        `SELECT id, name FROM public.fn_adm_get_active_institute($1::uuid)`,
        [instituteId],
      );
      const institute = instRes.rows[0];
      if (!institute) {
        res.status(404).json({ success: false, message: 'Institution not found or inactive' });
        return;
      }
      const {
        amount,
        course_id,
        student_name,
        student_email,
        student_phone,
        existing_student_id,
        application_id,
      } = req.body as Record<string, unknown>;
      const scope = getUserScope(req);
      if (typeof application_id === 'string' && uuidSchema.safeParse(application_id).success) {
        const appRow = await client.query<{
          branch_id: string | null;
          batch_id: string | null;
          course_id: string | null;
        }>(`SELECT branch_id, batch_id, course_id FROM public.fn_adm_get_application_scope($1::uuid, $2::uuid)`, [
          instituteId,
          application_id,
        ]);
        if (!appRow.rows[0]) {
          res.status(404).json({ success: false, message: 'Admission application not found' });
          return;
        }
        if (
          !(await canAccessScopedRecord(client, instituteId, scope, appRow.rows[0].branch_id, appRow.rows[0].batch_id, {
            recordCourseId: appRow.rows[0].course_id,
          }))
        ) {
          res.status(403).json({ success: false, message: 'Permission denied for this admission application.' });
          return;
        }
      } else if (scope.isCourseRestricted) {
        if (typeof course_id !== 'string' || !uuidSchema.safeParse(course_id).success || !scope.courseIds.includes(course_id)) {
          res.status(403).json({ success: false, message: 'Permission denied: course is outside your assigned scope.' });
          return;
        }
      }
      client.release();
      client = undefined;

      const orderResult = await createRazorpayOrderForInstitute(institute.id, institute.name, {
        amount: Number(amount),
        course_id,
        student_name,
        student_email,
        student_phone,
        existing_student_id,
        application_id,
      });
      if (!orderResult.ok) {
        res.status(orderResult.status).json({ success: false, message: orderResult.message });
        return;
      }
      res.json({ success: true, data: orderResult.data });
    } catch (error: unknown) {
      logger.error({ error, instituteId }, 'Could not create Razorpay order for admin admission');
      res.status(500).json({ success: false, message: 'Failed to initiate payment gateway order' });
    } finally {
      client?.release();
    }
  },

  list: async (req: Request, res: Response): Promise<void> => {
    const user = req.user as { institute_id?: unknown } | undefined;
    const instituteId = user?.institute_id;
    if (typeof instituteId !== 'string' || !uuidSchema.safeParse(instituteId).success) {
      res.status(instituteId ? 403 : 401).json({
        success: false,
        message: 'A valid institution session is required',
      });
      return;
    }

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const scope = getUserScope(req);
      const includeMainBranch =
        scope.isBranchRestricted && scope.branchIds.length > 0
          ? await doesScopeIncludeMainBranch(client, instituteId, scope.branchIds)
          : false;
      const requestedBranchId =
        typeof req.query.branch_id === 'string' && uuidSchema.safeParse(req.query.branch_id).success
          ? req.query.branch_id
          : null;

      const result = await client.query<{ data: unknown[] }>(
        `SELECT public.fn_adm_list_applications(
           $1::uuid, $2::boolean, $3::uuid[], $4::boolean,
           $5::boolean, $6::uuid[], $7::boolean, $8::uuid[], $9::uuid
         ) AS data`,
        [
          instituteId,
          scope.isBranchRestricted,
          scope.branchIds,
          includeMainBranch,
          scope.isCourseRestricted,
          scope.courseIds,
          scope.isBatchRestricted,
          scope.batchIds,
          requestedBranchId,
        ],
      );
      res.status(200).json({ success: true, data: result.rows[0]?.data ?? [] });
    } catch (error: unknown) {
      logger.error({ error, instituteId }, 'Could not retrieve admission applications');
      res.status(500).json({ success: false, message: 'Unable to retrieve admission applications' });
    } finally {
      client?.release();
    }
  },

  getById: async (req: Request, res: Response): Promise<void> => {
    const user = req.user as { institute_id?: unknown } | undefined;
    const instituteId = user?.institute_id;
    if (typeof instituteId !== 'string' || !uuidSchema.safeParse(instituteId).success) {
      res.status(instituteId ? 403 : 401).json({
        success: false,
        message: 'A valid institution session is required',
      });
      return;
    }

    const parsedId = uuidSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      res.status(400).json({ success: false, message: 'Invalid application ID' });
      return;
    }

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const scope = getUserScope(req);
      const includeMainBranch =
        scope.isBranchRestricted && scope.branchIds.length > 0
          ? await doesScopeIncludeMainBranch(client, instituteId, scope.branchIds)
          : false;

      const record = await fetchApplicationDetailById(client, instituteId, parsedId.data, {
        isBranchRestricted: scope.isBranchRestricted,
        branchIds: scope.branchIds,
        includeMainBranch,
        isBatchRestricted: scope.isBatchRestricted,
        batchIds: scope.batchIds,
      });
      if (!record) {
        res.status(404).json({ success: false, message: 'Admission application not found' });
        return;
      }
      res.status(200).json({ success: true, data: record });
    } catch (error: unknown) {
      logger.error(
        { error, instituteId, applicationId: parsedId.data },
        'Could not retrieve admission application',
      );
      res.status(500).json({ success: false, message: 'Unable to retrieve admission application' });
    } finally {
      client?.release();
    }
  },

  listFees: async (req: Request, res: Response): Promise<void> => {
    const user = req.user as { institute_id?: unknown } | undefined;
    const instituteId = user?.institute_id;
    if (typeof instituteId !== 'string' || !uuidSchema.safeParse(instituteId).success) {
      res.status(instituteId ? 403 : 401).json({ success: false, message: 'A valid institution session is required' });
      return;
    }

    const parsedId = uuidSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      res.status(400).json({ success: false, message: 'Invalid application ID' });
      return;
    }

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const scope = getUserScope(req);
      const applicationResult = await client.query<{
        id: string;
        branch_id: string | null;
        batch_id: string | null;
        course_id: string | null;
      }>(`SELECT * FROM public.fn_adm_get_application_scope($1::uuid, $2::uuid)`, [instituteId, parsedId.data]);
      const appRow = applicationResult.rows[0];
      if (!appRow) {
        res.status(404).json({ success: false, message: 'Admission application not found' });
        return;
      }
      if (
        !(await canAccessScopedRecord(client, instituteId, scope, appRow.branch_id, appRow.batch_id, {
          recordCourseId: appRow.course_id,
        }))
      ) {
        res.status(403).json({ success: false, message: 'Permission denied for this admission application.' });
        return;
      }
      const result = await client.query<{ data: unknown[] }>(
        `SELECT public.fn_adm_list_fees($1::uuid, $2::uuid) AS data`,
        [instituteId, parsedId.data],
      );
      res.status(200).json({ success: true, data: result.rows[0]?.data ?? [] });
    } catch (error: unknown) {
      logger.error({ error, instituteId, applicationId: parsedId.data }, 'Could not retrieve admission fees');
      res.status(500).json({ success: false, message: 'Unable to retrieve admission fees' });
    } finally {
      client?.release();
    }
  },

  getWorkflowSummary: async (req: Request, res: Response): Promise<void> => {
    const user = req.user as { institute_id?: unknown } | undefined;
    const instituteId = user?.institute_id;
    if (typeof instituteId !== 'string' || !uuidSchema.safeParse(instituteId).success) {
      res.status(instituteId ? 403 : 401).json({ success: false, message: 'A valid institution session is required' });
      return;
    }
    const parsedId = uuidSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      res.status(400).json({ success: false, message: 'Invalid application ID' });
      return;
    }

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const scope = getUserScope(req);
      const appCheckRes = await client.query<{
        id: string;
        branch_id: string | null;
        batch_id: string | null;
        course_id: string | null;
      }>(`SELECT * FROM public.fn_adm_get_application_scope($1::uuid, $2::uuid)`, [instituteId, parsedId.data]);
      const appCheck = appCheckRes.rows[0];
      if (!appCheck) {
        res.status(404).json({ success: false, message: 'Admission application not found' });
        return;
      }
      if (
        !(await canAccessScopedRecord(client, instituteId, scope, appCheck.branch_id, appCheck.batch_id, {
          recordCourseId: appCheck.course_id,
        }))
      ) {
        res.status(403).json({ success: false, message: 'Permission denied for this admission application.' });
        return;
      }
      const result = await client.query<{ data: Record<string, any> | null }>(
        `SELECT public.fn_adm_get_workflow_summary($1::uuid, $2::uuid) AS data`,
        [instituteId, parsedId.data],
      );
      const summaryRow = result.rows[0]?.data;
      if (!summaryRow) {
        res.status(404).json({ success: false, message: 'Admission application not found' });
        return;
      }
      const feeSummary = await getApplicationFeeSummary(client, instituteId, parsedId.data);
      res.status(200).json({
        success: true,
        data: {
          ...summaryRow,
          total_fees: feeSummary ? feeSummary.net_payable : summaryRow.total_fees,
          paid_amount: feeSummary ? feeSummary.net_paid : summaryRow.paid_amount,
          refunded_amount: feeSummary ? feeSummary.refunded_total : summaryRow.refunded_amount,
          fee_summary: feeSummary,
        },
      });
    } catch (error: unknown) {
      logger.error({ error, instituteId, applicationId: parsedId.data }, 'Could not retrieve admission workflow summary');
      res.status(500).json({ success: false, message: 'Unable to retrieve admission workflow summary' });
    } finally {
      client?.release();
    }
  },

  listPayments: async (req: Request, res: Response): Promise<void> => {
    const user = req.user as { institute_id?: unknown } | undefined;
    const instituteId = user?.institute_id;
    if (typeof instituteId !== 'string' || !uuidSchema.safeParse(instituteId).success) {
      res.status(instituteId ? 403 : 401).json({ success: false, message: 'A valid institution session is required' });
      return;
    }
    const parsedId = uuidSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      res.status(400).json({ success: false, message: 'Invalid application ID' });
      return;
    }
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const scope = getUserScope(req);
      const appCheckRes = await client.query<{
        id: string;
        branch_id: string | null;
        batch_id: string | null;
        course_id: string | null;
      }>(`SELECT * FROM public.fn_adm_get_application_scope($1::uuid, $2::uuid)`, [instituteId, parsedId.data]);
      const appCheck = appCheckRes.rows[0];
      if (!appCheck) {
        res.status(404).json({ success: false, message: 'Admission application not found' });
        return;
      }
      if (
        !(await canAccessScopedRecord(client, instituteId, scope, appCheck.branch_id, appCheck.batch_id, {
          recordCourseId: appCheck.course_id,
        }))
      ) {
        res.status(403).json({ success: false, message: 'Permission denied for this admission application.' });
        return;
      }
      const result = await client.query<{ data: unknown[] }>(
        `SELECT public.fn_adm_list_payments($1::uuid, $2::uuid) AS data`,
        [instituteId, parsedId.data],
      );
      res.status(200).json({ success: true, data: result.rows[0]?.data ?? [] });
    } catch (error: unknown) {
      logger.error({ error, instituteId, applicationId: parsedId.data }, 'Could not retrieve admission payments');
      res.status(500).json({ success: false, message: 'Unable to retrieve admission payments' });
    } finally {
      client?.release();
    }
  },

  getPaymentProof: async (req: Request, res: Response): Promise<void> => {
    const user = req.user as { institute_id?: unknown } | undefined;
    const instituteId = user?.institute_id;
    if (typeof instituteId !== 'string' || !uuidSchema.safeParse(instituteId).success) {
      res.status(instituteId ? 403 : 401).json({ success: false, message: 'A valid institution session is required' });
      return;
    }
    const parsedApplicationId = uuidSchema.safeParse(req.params.id);
    const parsedPaymentId = uuidSchema.safeParse(req.params.paymentId);
    if (!parsedApplicationId.success || !parsedPaymentId.success) {
      res.status(400).json({ success: false, message: 'Invalid application or payment ID' });
      return;
    }
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const result = await client.query<{
        file_name: string | null;
        mime_type: string | null;
        content_base64: string | null;
      }>(`SELECT * FROM public.fn_adm_get_payment_proof($1::uuid, $2::uuid, $3::uuid)`, [
        parsedApplicationId.data,
        instituteId,
        parsedPaymentId.data,
      ]);
      const proof = result.rows[0];
      if (!proof?.content_base64 || !proof.file_name || !proof.mime_type) {
        res.status(404).json({ success: false, message: 'Payment proof not found' });
        return;
      }
      res.status(200).json({ success: true, data: proof });
    } catch (error: unknown) {
      logger.error(
        { error, instituteId, applicationId: parsedApplicationId.data, paymentId: parsedPaymentId.data },
        'Could not retrieve student payment proof',
      );
      res.status(500).json({ success: false, message: 'Unable to retrieve payment proof' });
    } finally {
      client?.release();
    }
  },

  reviewPaymentProof: async (req: Request, res: Response): Promise<void> => {
    const user = req.user as { institute_id?: unknown; id?: unknown; name?: unknown; email?: unknown } | undefined;
    const instituteId = user?.institute_id;
    if (typeof instituteId !== 'string' || !uuidSchema.safeParse(instituteId).success) {
      res.status(instituteId ? 403 : 401).json({ success: false, message: 'A valid institution session is required' });
      return;
    }
    const parsedApplicationId = uuidSchema.safeParse(req.params.id);
    const parsedPaymentId = uuidSchema.safeParse(req.params.paymentId);
    if (!parsedApplicationId.success || !parsedPaymentId.success) {
      res.status(400).json({ success: false, message: 'Invalid application or payment ID' });
      return;
    }

    const { decision, review_note: reviewNote } = req.body as {
      decision: 'approved' | 'rejected';
      review_note?: string;
    };
    const userId = user?.id;
    const reviewedBy = typeof userId === 'string' && uuidSchema.safeParse(userId).success ? userId : null;
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const result = await client.query<{
        application_id: string;
        application_status: string;
        course_id: string;
        branch_id: string | null;
        amount: string;
        method: string | null;
        status: string;
      }>(`SELECT * FROM public.fn_adm_lock_payment_proof_for_review($1::uuid, $2::uuid, $3::uuid)`, [
        parsedApplicationId.data,
        instituteId,
        parsedPaymentId.data,
      ]);
      const payment = result.rows[0];
      if (!payment) {
        await client.query('ROLLBACK');
        res.status(404).json({ success: false, message: 'Offline payment proof not found' });
        return;
      }
      if (payment.status !== 'pending') {
        await client.query('ROLLBACK');
        res.status(409).json({ success: false, message: 'This payment proof has already been reviewed' });
        return;
      }

      const reviewData = JSON.stringify({
        offline_payment_review_status: decision,
        offline_payment_review_note: reviewNote || null,
        offline_payment_reviewed_at: new Date().toISOString(),
        offline_payment_reviewed_by: reviewedBy,
      });
      if (decision === 'rejected') {
        await client.query(`SELECT public.fn_adm_reject_payment_proof($1::uuid, $2::jsonb)`, [
          parsedPaymentId.data,
          reviewData,
        ]);
        await client.query('COMMIT');
        res.status(200).json({
          success: true,
          message: 'Payment proof rejected. The student can submit corrected payment details.',
        });
        return;
      }

      const currentStatus = payment.application_status.toLowerCase();
      if (['withdrawn', 'rejected'].includes(currentStatus)) {
        await client.query('ROLLBACK');
        res.status(409).json({
          success: false,
          message: 'Payment cannot be approved for a withdrawn or rejected application',
        });
        return;
      }
      const financials = await getApplicationPaymentFinancials(client, instituteId, payment.application_id);
      const outstanding = Math.max(0, financials.totalFees - financials.netPaid);
      const amount = Number(payment.amount);
      if (amount > outstanding + 0.005) {
        await client.query('ROLLBACK');
        res.status(409).json({
          success: false,
          message: 'The outstanding balance changed after this proof was submitted. Reconcile the payment before approving it.',
        });
        return;
      }

      const proofMode = normalizePaymentMode(payment.method || 'cash');
      const approvedProofStatus = derivePaymentStatusForMode(proofMode, { gatewayVerified: false });
      await client.query(`SELECT public.fn_adm_approve_payment_proof($1::uuid, $2::text, $3::jsonb)`, [
        parsedPaymentId.data,
        approvedProofStatus,
        reviewData,
      ]);

      const changedById = typeof user?.id === 'string' ? user.id : null;
      await recalculateApplicationPaymentStatus(client, instituteId, payment.application_id, {
        changedBy: changedById,
        reason: `Offline payment proof approved (INR ${amount.toFixed(2)})`,
      });
      await ensureStudentCreatedFromApplication(client, instituteId, payment.application_id);
      await client.query(
        `SELECT public.fn_adm_record_audit_log($1::uuid, $2::text, 'fees', 'approve_payment_proof', $3::text, $4::text)`,
        [
          instituteId,
          String(user?.name || user?.email || 'System User'),
          `Approved offline payment proof ${parsedPaymentId.data} (INR ${amount.toFixed(2)}) for application ${payment.application_id}`,
          req.ip || null,
        ],
      );
      await client.query('COMMIT');
      res.status(200).json({
        success: true,
        message: 'Offline payment approved and verified.',
      });
    } catch (error: unknown) {
      await client?.query('ROLLBACK').catch(() => undefined);
      logger.error(
        {
          error,
          instituteId,
          applicationId: parsedApplicationId.data,
          paymentId: parsedPaymentId.data,
        },
        'Could not review student offline payment proof',
      );
      res.status(500).json({ success: false, message: 'Unable to review offline payment proof' });
    } finally {
      client?.release();
    }
  },

  recordPayment: async (req: Request, res: Response): Promise<void> => {
    const user = req.user as { institute_id?: unknown; id?: unknown } | undefined;
    const instituteId = user?.institute_id;
    if (typeof instituteId !== 'string' || !uuidSchema.safeParse(instituteId).success) {
      res.status(instituteId ? 403 : 401).json({ success: false, message: 'A valid institution session is required' });
      return;
    }
    const parsedId = uuidSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      res.status(400).json({ success: false, message: 'Invalid application ID' });
      return;
    }
    const {
      amount,
      method,
      reference,
      fee_component_id: feeComponentId,
      payment_category: paymentCategory = 'fee',
      notes = '',
      paid_at: paidAt,
      razorpay_order_id: razorpayOrderId,
      razorpay_payment_id: razorpayPaymentId,
      razorpay_signature: razorpaySignature,
      idempotency_key: bodyIdempotencyKey,
    } = req.body as {
      amount: number;
      method: string;
      reference: string;
      fee_component_id?: string | null;
      payment_category?: 'fee' | 'advance' | 'late_fee';
      notes?: string;
      paid_at?: string;
      razorpay_order_id?: string;
      razorpay_payment_id?: string;
      razorpay_signature?: string;
      idempotency_key?: string | null;
    };
    const headerIdempotencyKey =
      typeof req.headers?.['idempotency-key'] === 'string' ? req.headers['idempotency-key'].trim() : '';
    const idempotencyKey = (bodyIdempotencyKey || headerIdempotencyKey || '').slice(0, 128) || null;
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const lockRes = await client.query<{
        data: {
          application: { status: string; course_id: string; branch_id: string | null; batch_id: string | null };
          linked_student_id: string | null;
        } | null;
      }>(`SELECT public.fn_adm_lock_application_for_payment($1::uuid, $2::uuid) AS data`, [parsedId.data, instituteId]);
      const lockData = lockRes.rows[0]?.data;
      if (!lockData?.application) {
        await client.query('ROLLBACK');
        res.status(404).json({ success: false, message: 'Admission application not found' });
        return;
      }
      const applicationRow = lockData.application;
      const scope = getUserScope(req);
      const canRecord = await canAccessScopedRecord(
        client,
        instituteId,
        scope,
        applicationRow.branch_id,
        applicationRow.batch_id,
        { recordCourseId: applicationRow.course_id },
      );
      if (!canRecord) {
        await client.query('ROLLBACK');
        res.status(403).json({
          success: false,
          message: 'Permission denied: cannot record payment outside your assigned branch, course, or batch scope.',
        });
        return;
      }
      const linkedStudentId = lockData.linked_student_id;
      const effectiveMethodForCheck =
        razorpayPaymentId || razorpayOrderId || razorpaySignature ? 'online' : method;
      if (idempotencyKey) {
        const replay = await verifyIdempotentPaymentReplay(client, instituteId, idempotencyKey, scope, {
          applicationId: parsedId.data,
          resolvedStudentId: linkedStudentId,
          amount,
          method: effectiveMethodForCheck,
          paymentCategory,
        });
        if (replay.found) {
          await client.query('ROLLBACK');
          if (!replay.ok) {
            res.status(replay.status).json({ success: false, message: replay.message });
            return;
          }
          const replayList = await client.query<{ data: unknown[] }>(
            `SELECT public.fn_adm_list_payments($1::uuid, $2::uuid) AS data`,
            [instituteId, parsedId.data],
          );
          res.status(200).json({ success: true, data: replayList.rows[0]?.data ?? [], idempotent_replay: true });
          return;
        }
      }
      if (feeComponentId) {
        const component = await client.query<{ valid: boolean }>(
          `SELECT public.fn_adm_check_fee_component($1::uuid, $2::uuid, $3::uuid, $4::uuid) AS valid`,
          [feeComponentId, instituteId, applicationRow.course_id, applicationRow.branch_id],
        );
        if (!component.rows[0]?.valid) {
          await client.query('ROLLBACK');
          res.status(400).json({ success: false, message: 'The selected fee component is not part of this application' });
          return;
        }
      }
      const instConfig = await getInstituteConfig(client, instituteId);
      const enabledMethods = instConfig.payment_method_settings.enabled_methods || [];
      const normalizedMethod = String(method || '').trim().toLowerCase();
      if (enabledMethods.length > 0 && normalizedMethod !== 'other') {
        const mapped =
          normalizedMethod === 'online'
            ? 'razorpay'
            : normalizedMethod === 'dd'
              ? 'cheque'
              : normalizedMethod === 'pos'
                ? 'card'
                : normalizedMethod;
        if (!enabledMethods.includes(normalizedMethod) && !enabledMethods.includes(mapped)) {
          await client.query('ROLLBACK');
          res.status(400).json({
            success: false,
            message: `Payment method "${method}" is disabled in System Settings > Payment Methods.`,
          });
          return;
        }
      }
      const feeSummary = await getApplicationFeeSummary(client, instituteId, parsedId.data);
      const balanceValidation = validateApplicationPayableBalance(
        feeSummary,
        applicationRow.status,
        amount,
        paymentCategory,
      );
      if (!balanceValidation.ok) {
        await client.query('ROLLBACK');
        res.status(balanceValidation.status).json({ success: false, message: balanceValidation.message });
        return;
      }

      let effectiveProvider = 'manual';
      let effectiveMethod = method;
      let effectiveProviderOrderId: string | null = null;
      let effectiveProviderPaymentId = reference;
      let effectiveRawResponse: string | null = null;

      const hasAnyRazorpayParam = Boolean(razorpayPaymentId || razorpayOrderId || razorpaySignature);
      if (hasAnyRazorpayParam) {
        if (!razorpayPaymentId || !razorpayOrderId || !razorpaySignature) {
          await client.query('ROLLBACK');
          res.status(400).json({ success: false, message: 'Incomplete Razorpay payment verification details.' });
          return;
        }
        const rzpCreds = await getActiveInstituteRazorpay(instituteId);
        if (!rzpCreds) {
          await client.query('ROLLBACK');
          res.status(400).json({ success: false, message: 'Online payment gateway is not active for this institution.' });
          return;
        }
        const expectedSignature = createHmac('sha256', rzpCreds.key_secret)
          .update(`${razorpayOrderId}|${razorpayPaymentId}`)
          .digest();
        const receivedSignature = Buffer.from(String(razorpaySignature), 'hex');
        if (
          receivedSignature.length !== expectedSignature.length ||
          !timingSafeEqual(expectedSignature, receivedSignature)
        ) {
          await client.query('ROLLBACK');
          res.status(400).json({ success: false, message: 'Razorpay payment signature verification failed.' });
          return;
        }
        const dupRzp = await client.query<{ dup: boolean }>(
          `SELECT public.fn_adm_has_duplicate_razorpay_payment($1::uuid, $2::text) AS dup`,
          [instituteId, razorpayPaymentId],
        );
        if (dupRzp.rows[0]?.dup) {
          await client.query('ROLLBACK');
          res.status(409).json({ success: false, message: 'This Razorpay payment has already been recorded.' });
          return;
        }
        effectiveProvider = 'razorpay';
        effectiveMethod = 'online';
        effectiveProviderOrderId = razorpayOrderId;
        effectiveProviderPaymentId = razorpayPaymentId;
        effectiveRawResponse = JSON.stringify({
          razorpay_order_id: razorpayOrderId,
          razorpay_payment_id: razorpayPaymentId,
          razorpay_signature: razorpaySignature,
          verified_via: 'admission_details_checkout',
        });
      }

      const receiptNo = await generateNextReceiptNumber(client, instituteId);
      let createdPayment: { status: 'paid' | 'pending'; method: string };
      try {
        createdPayment = await createPaymentRecord(client, {
          instituteId,
          applicationId: parsedId.data,
          studentId: linkedStudentId,
          courseId: applicationRow.course_id,
          feeComponentId: feeComponentId || null,
          amount,
          provider: effectiveProvider as 'manual' | 'razorpay',
          method: effectiveMethod,
          providerOrderId: effectiveProviderOrderId,
          providerPaymentId: effectiveProviderPaymentId,
          paymentCategory,
          notes: notes || '',
          receiptNo,
          rawResponse: effectiveRawResponse,
          paidAt: paidAt || '',
          idempotencyKey,
          gatewayVerified: effectiveProvider === 'razorpay',
        });
      } catch (modeErr) {
        if (modeErr instanceof InvalidPaymentModeError) {
          await client.query('ROLLBACK');
          res.status(400).json({ success: false, message: modeErr.message });
          return;
        }
        throw modeErr;
      }
      const changedByUserId = typeof user?.id === 'string' ? user.id : null;
      await recalculateApplicationPaymentStatus(client, instituteId, parsedId.data, {
        changedBy: changedByUserId,
        reason: `Payment recorded: INR ${amount.toFixed(2)} via ${createdPayment.method} (${createdPayment.status})`,
      });
      if (createdPayment.status === 'paid' && amount > 0) {
        const nextCollectionMode = effectiveProvider === 'razorpay' ? 'razorpay' : 'offline_now';
        const nextPaymentType = effectiveProvider === 'razorpay' ? 'online' : 'offline';
        await client.query(
          `SELECT public.fn_adm_update_app_collection_mode_if_unset($1::uuid, $2::uuid, $3::jsonb)`,
          [
            parsedId.data,
            instituteId,
            JSON.stringify({
              payment_collection_mode: nextCollectionMode,
              payment_type: nextPaymentType,
              ...(effectiveProvider === 'razorpay'
                ? {}
                : {
                    offline_payment_method: createdPayment.method,
                    ...(effectiveProviderPaymentId ? { offline_payment_reference: effectiveProviderPaymentId } : {}),
                  }),
            }),
          ],
        );
      }
      const postAppRes = await client.query<{ status: string | null }>(
        `SELECT public.fn_adm_get_application_status($1::uuid, $2::uuid) AS status`,
        [parsedId.data, instituteId],
      );
      const postStatus = String(postAppRes.rows[0]?.status || applicationRow.status).toLowerCase();
      if (
        createdPayment.status === 'paid' &&
        !['rejected', 'withdrawn'].includes(postStatus) &&
        (amount > 0 || postStatus === 'admitted' || postStatus === 'approved')
      ) {
        await ensureStudentCreatedFromApplication(client, instituteId, parsedId.data);
      }
      await client.query('COMMIT');
      const result = await client.query<{ data: unknown[] }>(
        `SELECT public.fn_adm_list_payments($1::uuid, $2::uuid) AS data`,
        [instituteId, parsedId.data],
      );
      res.status(201).json({ success: true, data: result.rows[0]?.data ?? [] });
    } catch (error: unknown) {
      await client?.query('ROLLBACK').catch(() => undefined);
      logger.error({ error, instituteId, applicationId: parsedId.data }, 'Could not record admission payment');
      res.status(500).json({ success: false, message: 'Unable to record admission payment' });
    } finally {
      client?.release();
    }
  },

  updateEligibility: async (req: Request, res: Response): Promise<void> => {
    const user = req.user as { institute_id?: unknown } | undefined;
    const instituteId = user?.institute_id;
    if (typeof instituteId !== 'string' || !uuidSchema.safeParse(instituteId).success) {
      res.status(instituteId ? 403 : 401).json({ success: false, message: 'A valid institution session is required' });
      return;
    }
    const parsedId = uuidSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      res.status(400).json({ success: false, message: 'Invalid application ID' });
      return;
    }
    const { decision, remarks } = req.body as { decision: string; remarks: string };
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const scope = getUserScope(req);
      const appCheckRes = await client.query<{
        id: string;
        branch_id: string | null;
        batch_id: string | null;
        course_id: string | null;
      }>(`SELECT * FROM public.fn_adm_get_application_scope($1::uuid, $2::uuid)`, [instituteId, parsedId.data]);
      const appCheck = appCheckRes.rows[0];
      if (!appCheck) {
        res.status(404).json({ success: false, message: 'Admission application not found' });
        return;
      }
      if (
        !(await canAccessScopedRecord(client, instituteId, scope, appCheck.branch_id, appCheck.batch_id, {
          recordCourseId: appCheck.course_id,
        }))
      ) {
        res.status(403).json({ success: false, message: 'Permission denied for this admission application.' });
        return;
      }
      const updatedRes = await client.query<{ ok: boolean }>(
        `SELECT public.fn_adm_update_eligibility($1::uuid, $2::uuid, $3::jsonb, $4::text) AS ok`,
        [
          parsedId.data,
          instituteId,
          JSON.stringify({ eligibility_status: decision, eligibility_remarks: remarks }),
          `Eligibility decision updated: ${decision}${remarks ? ` — ${remarks}` : ''}`,
        ],
      );
      if (!updatedRes.rows[0]?.ok) {
        res.status(404).json({ success: false, message: 'Admission application not found' });
        return;
      }
      const updated = await fetchApplicationDetailById(client, instituteId, parsedId.data);
      res.status(200).json({ success: true, data: updated });
    } catch (error: unknown) {
      logger.error({ error, instituteId, applicationId: parsedId.data }, 'Could not update admission eligibility');
      res.status(500).json({ success: false, message: 'Unable to update admission eligibility' });
    } finally {
      client?.release();
    }
  },

  updateAllocation: async (req: Request, res: Response): Promise<void> => {
    const user = req.user as { institute_id?: unknown } | undefined;
    const instituteId = user?.institute_id;
    if (typeof instituteId !== 'string' || !uuidSchema.safeParse(instituteId).success) {
      res.status(instituteId ? 403 : 401).json({ success: false, message: 'A valid institution session is required' });
      return;
    }
    const parsedId = uuidSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      res.status(400).json({ success: false, message: 'Invalid application ID' });
      return;
    }
    const allocation = req.body as {
      course_id: string;
      branch_id: string | null;
      mode: 'offline' | 'online' | 'hybrid';
      batch_id: string | null;
    };
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const scope = getUserScope(req);
      if (
        !(await canAccessScopedRecord(client, instituteId, scope, allocation.branch_id, allocation.batch_id, {
          recordCourseId: allocation.course_id,
        }))
      ) {
        res.status(403).json({
          success: false,
          message: 'Permission denied: target course, branch, or batch is outside your assigned scope.',
        });
        return;
      }
      const updateRes = await client.query<{
        data: {
          valid: boolean;
          found: boolean;
          prev_course_id?: string | null;
          prev_branch_id?: string | null;
          prev_batch_id?: string | null;
        };
      }>(
        `SELECT public.fn_adm_update_allocation($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6::text) AS data`,
        [parsedId.data, instituteId, allocation.course_id, allocation.branch_id, allocation.batch_id, allocation.mode],
      );
      const outcome = updateRes.rows[0]?.data;
      if (!outcome?.valid) {
        res.status(400).json({
          success: false,
          message: 'Selected course, branch, or batch is inactive, cancelled, suspended, discontinued, or invalid.',
        });
        return;
      }
      if (!outcome.found) {
        res.status(404).json({ success: false, message: 'Admission application not found' });
        return;
      }

      const prevAllocation = {
        course_id: outcome.prev_course_id ?? null,
        branch_id: outcome.prev_branch_id ?? null,
        batch_id: outcome.prev_batch_id ?? null,
      };
      await sendAdmissionEmailIfCourseAndBatchAssigned(req, instituteId, parsedId.data, prevAllocation);
      const updated = await fetchApplicationDetailById(client, instituteId, parsedId.data);
      res.status(200).json({ success: true, data: updated });
    } catch (error: unknown) {
      logger.error({ error, instituteId, applicationId: parsedId.data }, 'Could not update admission allocation');
      res.status(500).json({ success: false, message: 'Unable to update admission allocation' });
    } finally {
      client?.release();
    }
  },

  resendAllocationEmail: async (req: Request, res: Response): Promise<void> => {
    const user = req.user as { institute_id?: unknown } | undefined;
    const instituteId = user?.institute_id;
    if (typeof instituteId !== 'string' || !uuidSchema.safeParse(instituteId).success) {
      res.status(instituteId ? 403 : 401).json({ success: false, message: 'A valid institution session is required' });
      return;
    }
    const parsedId = uuidSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      res.status(400).json({ success: false, message: 'Invalid application ID' });
      return;
    }

    const clientIp = req.ip || req.socket?.remoteAddress || 'unknown';
    if (!checkResendEmailRateLimit(`${instituteId}:${parsedId.data}:${clientIp}`)) {
      res.status(429).json({
        success: false,
        message: 'Too many resend email attempts. Please wait a minute and try again.',
      });
      return;
    }

    let client: PoolClient | undefined;
    try {
      const row = await fetchAllocationEmailContext(instituteId, parsedId.data);
      if (!row) {
        res.status(404).json({ success: false, message: 'Admission application not found' });
        return;
      }

      client = await pool.connect();
      const scope = getUserScope(req);
      if (
        !(await canAccessScopedRecord(client, instituteId, scope, row.branch_id, row.batch_id, {
          recordCourseId: row.course_id,
        }))
      ) {
        res.status(403).json({
          success: false,
          message: 'Permission denied: this application is outside your assigned scope.',
        });
        return;
      }

      if (!row.course_id || !row.batch_id) {
        res.status(400).json({
          success: false,
          message: 'Assign both a course and a batch before resending the admission email.',
        });
        return;
      }

      const rawEmail = row.email ? row.email.trim().toLowerCase() : '';
      if (!rawEmail || rawEmail.endsWith('@student.local')) {
        res.status(400).json({
          success: false,
          message: 'Applicant does not have a valid email address.',
        });
        return;
      }

      try {
        await dispatchAllocationEmailForRow(req, instituteId, row, rawEmail);
      } catch (emailError: unknown) {
        const errMessage = emailError instanceof Error ? emailError.message : String(emailError);
        await recordAllocationEmailFailureAudit(req, instituteId, parsedId.data, errMessage);
        res.status(502).json({
          success: false,
          message: errMessage || 'Unable to send admission email.',
        });
        return;
      }

      const assignmentKey = `${row.course_id}:${row.branch_id || ''}:${row.batch_id}`;
      await client.query(
        `SELECT public.fn_adm_set_allocation_email_key($1::uuid, $2::uuid, $3::text)`,
        [parsedId.data, instituteId, assignmentKey],
      );

      res.status(200).json({
        success: true,
        message: `Admission email sent to ${rawEmail}.`,
      });
    } catch (error: unknown) {
      logger.error({ error, instituteId, applicationId: parsedId.data }, 'Could not resend admission email');
      res.status(500).json({ success: false, message: 'Unable to resend admission email' });
    } finally {
      client?.release();
    }
  },

  updateStatus: async (req: Request, res: Response): Promise<void> => {
    const user = req.user as { institute_id?: unknown; id?: unknown } | undefined;
    const instituteId = user?.institute_id;
    if (typeof instituteId !== 'string' || !uuidSchema.safeParse(instituteId).success) {
      res.status(instituteId ? 403 : 401).json({
        success: false,
        message: 'A valid institution session is required',
      });
      return;
    }

    const parsedId = uuidSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      res.status(400).json({ success: false, message: 'Invalid application ID' });
      return;
    }

    const { status, notes } = req.body as { status: string; notes: string };
    const normalizedStatus = normalizeStatusToDb(status) || 'under_review';
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const current = await client.query<{ status: string; application_no: string }>(
        `SELECT * FROM public.fn_adm_lock_app_for_status_update($1::uuid, $2::uuid)`,
        [parsedId.data, instituteId],
      );
      if (!current.rows[0]) {
        await client.query('ROLLBACK');
        res.status(404).json({ success: false, message: 'Admission application not found' });
        return;
      }

      const currentStatusLower = current.rows[0].status.toLowerCase();
      const feeSummary = await getApplicationFeeSummary(client, instituteId, parsedId.data);
      const currentPaymentStatus = feeSummary?.payment_status ?? 'pending';
      const transitionCheck = validateManualAdmissionTransition(
        currentStatusLower,
        normalizedStatus,
        currentPaymentStatus,
      );
      if (!transitionCheck.ok) {
        await client.query('ROLLBACK');
        res.status(400).json({
          success: false,
          message: transitionCheck.message,
        });
        return;
      }

      const changedById = typeof user?.id === 'string' ? user.id : null;

      await client.query(
        `SELECT public.fn_adm_apply_manual_status_update($1::uuid, $2::uuid, $3::text, $4::text, $5::text, $6::uuid, $7::boolean)`,
        [
          parsedId.data,
          instituteId,
          current.rows[0].status,
          normalizedStatus,
          notes || '',
          changedById,
          normalizedStatus !== currentStatusLower || Boolean(notes),
        ],
      );

      const syncRes = await syncAdmissionStatus(client, instituteId, parsedId.data, {
        paymentStatus: currentPaymentStatus,
        trigger: 'manual',
        changedBy: changedById,
      });
      const finalStatusAfterSync = syncRes?.current_status ?? normalizedStatus;

      if (finalStatusAfterSync === 'admitted' || (finalStatusAfterSync === 'approved' && currentPaymentStatus !== 'refunded')) {
        await ensureStudentCreatedFromApplication(client, instituteId, parsedId.data);
      } else if (finalStatusAfterSync === 'rejected' || finalStatusAfterSync === 'withdrawn') {
        await deactivateStudentAndReleaseSeat(
          client,
          instituteId,
          parsedId.data,
          current.rows[0].application_no,
          finalStatusAfterSync,
          notes || `Application marked ${finalStatusAfterSync}`,
        );
      }

      await client.query('COMMIT');

      const record = await fetchApplicationDetailById(client, instituteId, parsedId.data);
      res.status(200).json({ success: true, data: record });
    } catch (error: unknown) {
      await client?.query('ROLLBACK').catch(() => undefined);
      logger.error({ error, instituteId, applicationId: parsedId.data }, 'Could not update admission status');
      res.status(500).json({ success: false, message: 'Unable to update admission status' });
    } finally {
      client?.release();
    }
  },

  listDocuments: async (req: Request, res: Response): Promise<void> => {
    const user = req.user as { institute_id?: unknown } | undefined;
    const instituteId = user?.institute_id;
    if (typeof instituteId !== 'string' || !uuidSchema.safeParse(instituteId).success) {
      res.status(instituteId ? 403 : 401).json({
        success: false,
        message: 'A valid institution session is required',
      });
      return;
    }

    const parsedId = uuidSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      res.status(400).json({ success: false, message: 'Invalid application ID' });
      return;
    }

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const scope = getUserScope(req);
      const appCheckRes = await client.query<{
        id: string;
        branch_id: string | null;
        batch_id: string | null;
        course_id: string | null;
      }>(`SELECT * FROM public.fn_adm_get_application_scope($1::uuid, $2::uuid)`, [instituteId, parsedId.data]);
      const appCheck = appCheckRes.rows[0];
      if (!appCheck) {
        res.status(404).json({ success: false, message: 'Admission application not found' });
        return;
      }
      if (
        !(await canAccessScopedRecord(client, instituteId, scope, appCheck.branch_id, appCheck.batch_id, {
          recordCourseId: appCheck.course_id,
        }))
      ) {
        res.status(403).json({ success: false, message: 'Permission denied for this admission application.' });
        return;
      }
      const result = await client.query<{ data: { found: boolean; documents: unknown[] } }>(
        `SELECT public.fn_adm_list_documents($1::uuid, $2::uuid) AS data`,
        [instituteId, parsedId.data],
      );
      if (!result.rows[0]?.data?.found) {
        res.status(404).json({ success: false, message: 'Admission application not found' });
        return;
      }

      res.status(200).json({ success: true, data: result.rows[0].data.documents ?? [] });
    } catch (error: unknown) {
      logger.error(
        { error, instituteId, applicationId: parsedId.data },
        'Could not retrieve admission documents',
      );
      res.status(500).json({ success: false, message: 'Unable to retrieve admission documents' });
    } finally {
      client?.release();
    }
  },

  downloadDocument: async (req: Request, res: Response): Promise<void> => {
    const user = req.user as { institute_id?: unknown } | undefined;
    const instituteId = user?.institute_id;
    if (typeof instituteId !== 'string' || !uuidSchema.safeParse(instituteId).success) {
      res.status(instituteId ? 403 : 401).json({ success: false, message: 'A valid institution session is required' });
      return;
    }
    const parsedAppId = uuidSchema.safeParse(req.params.id);
    const parsedDocId = uuidSchema.safeParse(req.params.docId);
    if (!parsedAppId.success || !parsedDocId.success) {
      res.status(400).json({ success: false, message: 'Invalid application or document ID' });
      return;
    }
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const scope = getUserScope(req);
      const docRes = await client.query<{
        id: string;
        file_name: string | null;
        storage_key: string | null;
        mime_type: string | null;
        branch_id: string | null;
        batch_id: string | null;
        course_id: string | null;
      }>(`SELECT * FROM public.fn_adm_get_document_for_download($1::uuid, $2::uuid, $3::uuid)`, [
        parsedDocId.data,
        parsedAppId.data,
        instituteId,
      ]);
      const doc = docRes.rows[0];
      if (!doc || !doc.storage_key) {
        res.status(404).json({ success: false, message: 'Document not found' });
        return;
      }
      if (
        !(await canAccessScopedRecord(client, instituteId, scope, doc.branch_id, doc.batch_id, {
          recordCourseId: doc.course_id,
        }))
      ) {
        res.status(403).json({ success: false, message: 'Permission denied for this admission document.' });
        return;
      }
      const relativeKey = doc.storage_key.replace(/^\/+/, '');
      const uploadsRoot = path.resolve(process.cwd(), 'uploads');
      const fullPath = path.resolve(process.cwd(), relativeKey);
      if (!fullPath.startsWith(uploadsRoot + path.sep)) {
        res.status(400).json({ success: false, message: 'Invalid document path' });
        return;
      }
      await access(fullPath, constants.R_OK);
      res.download(fullPath, doc.file_name || path.basename(fullPath));
    } catch (error: unknown) {
      logger.error({ error, instituteId }, 'Could not download admission document');
      res.status(404).json({ success: false, message: 'Document file not found' });
    } finally {
      client?.release();
    }
  },

  verifyDocuments: async (req: Request, res: Response): Promise<void> => {
    const user = req.user as { institute_id?: unknown; id?: unknown } | undefined;
    const instituteId = user?.institute_id;
    if (typeof instituteId !== 'string' || !uuidSchema.safeParse(instituteId).success) {
      res.status(instituteId ? 403 : 401).json({
        success: false,
        message: 'A valid institution session is required',
      });
      return;
    }

    const parsedId = uuidSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      res.status(400).json({ success: false, message: 'Invalid application ID' });
      return;
    }

    const { storage_key, mark_all, status = 'verified', reviewer_note = '' } = req.body as {
      storage_key?: string;
      mark_all?: true;
      status?: 'pending' | 'verified' | 'rejected';
      reviewer_note?: string;
    };
    const targetVerification = mark_all === true ? 'verified' : status;
    const cleanedNote = targetVerification === 'rejected' ? reviewer_note.trim() : reviewer_note.trim() || null;

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const lockRes = await client.query<{
        data: {
          found_app: boolean;
          found_docs?: boolean;
          app?: {
            id: string;
            application_no: string;
            status: string;
            student_name: string;
            student_email: string | null;
            institute_name: string;
          };
          updated_docs?: Array<{ storage_key: string; file_name: string }>;
        };
      }>(
        `SELECT public.fn_adm_verify_documents_lock_and_update($1::uuid, $2::uuid, $3::boolean, $4::text, $5::text, $6::text) AS data`,
        [instituteId, parsedId.data, mark_all === true, storage_key ?? null, targetVerification, cleanedNote],
      );
      const outcome = lockRes.rows[0]?.data;
      if (!outcome?.found_app || !outcome.app) {
        await client.query('ROLLBACK');
        res.status(404).json({ success: false, message: 'Admission application not found' });
        return;
      }
      if (outcome.found_docs === false) {
        await client.query('ROLLBACK');
        res.status(404).json({ success: false, message: 'Admission document not found' });
        return;
      }

      const appRow = outcome.app;
      const updatedDocs = outcome.updated_docs ?? [];
      let nextAppStatus = appRow.status;
      const changedById = typeof user?.id === 'string' ? user.id : null;

      if (targetVerification === 'rejected' && !['rejected', 'withdrawn'].includes(appRow.status.toLowerCase())) {
        nextAppStatus = 'under_review';
      } else if (appRow.status.toLowerCase() === 'submitted') {
        const reviewSync = await syncAdmissionStatus(client, instituteId, parsedId.data, {
          trigger: 'review',
          changedBy: changedById,
          reason: 'Document review started',
        });
        if (reviewSync?.current_status) nextAppStatus = reviewSync.current_status;
      }

      const historyRemark =
        mark_all === true
          ? 'All admission documents verified'
          : targetVerification === 'rejected'
            ? `Document rejected (${updatedDocs[0]?.file_name}): ${cleanedNote}`
            : `Document ${targetVerification}: ${updatedDocs[0]?.file_name}`;

      if (nextAppStatus === appRow.status || targetVerification === 'rejected') {
        await client.query(
          `SELECT public.fn_adm_insert_status_history($1::uuid, $2::uuid, $3::text, $4::text, $5::text, $6::uuid, true)`,
          [instituteId, parsedId.data, appRow.status, nextAppStatus, historyRemark, changedById],
        );
      }

      await client.query('COMMIT');

      if (targetVerification === 'rejected' && appRow.student_email) {
        const docName = updatedDocs[0]?.file_name || 'Admission document';
        void sendInstituteEmail(
          instituteId,
          appRow.student_email,
          `Action Required: Re-upload document for ${appRow.application_no}`,
          {
            text: `Hello ${appRow.student_name},\n\nDuring document verification at ${appRow.institute_name}, "${docName}" for application ${appRow.application_no} could not be verified.\nReason: ${cleanedNote}\n\nPlease sign in to your Student Portal to upload a corrected document, or contact the admissions office if you wish to withdraw and request a refund.\n\nRegards,\n${appRow.institute_name}`,
            html: `<p>Hello <strong>${appRow.student_name}</strong>,</p><p>During document verification at <strong>${appRow.institute_name}</strong>, <strong>${docName}</strong> for application <strong>${appRow.application_no}</strong> could not be verified.</p><p><strong>Reason:</strong> ${cleanedNote}</p><p>Please sign in to your Student Portal to upload a corrected document, or contact the admissions office if you wish to cancel your admission and request a refund.</p>`,
          },
        ).catch((emailErr) => {
          logger.warn({ emailErr, applicationId: parsedId.data }, 'Could not send document rejection notice');
        });
      }

      res.status(200).json({
        success: true,
        data: { updated: updatedDocs.length, verification: targetVerification, reviewer_note: cleanedNote },
        message: updatedDocs.length
          ? targetVerification === 'rejected'
            ? 'Document rejected and applicant notified for re-upload'
            : 'Document verification updated'
          : 'No documents to verify',
      });
    } catch (error: unknown) {
      await client?.query('ROLLBACK').catch(() => undefined);
      logger.error(
        { error, instituteId, applicationId: parsedId.data },
        'Could not update admission document verification',
      );
      res.status(500).json({ success: false, message: 'Unable to update document verification' });
    } finally {
      client?.release();
    }
  },

  update: async (req: Request, res: Response): Promise<void> => {
    const user = req.user as { institute_id?: unknown; id?: unknown } | undefined;
    const instituteId = user?.institute_id;
    if (typeof instituteId !== 'string' || !uuidSchema.safeParse(instituteId).success) {
      res.status(instituteId ? 403 : 401).json({
        success: false,
        message: 'A valid institution session is required',
      });
      return;
    }

    const parsedId = uuidSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      res.status(400).json({ success: false, message: 'Invalid application ID' });
      return;
    }

    const reqBody = req.body as Record<string, any>;
    const {
      student_name,
      date_of_birth,
      gender,
      phone,
      email,
      guardian_name,
      guardian_phone,
      guardian_email,
      answers = {},
      photo_url,
      academic_year,
      roll_number,
      admission_date,
      status: reqStatus,
      blood_group,
      religion,
      category,
      caste,
      mother_tongue,
      languages_known,
      course_id,
      branch_id,
      batch_id,
      documents,
      fee_plan,
      fee_cadence,
      first_due_date,
      installment_count,
      installment_amount,
      total_fee_amount,
      payment_type,
      payment_collection_mode,
      paid_amount,
      offline_payment_method,
      offline_payment_reference,
      razorpay_payment_id,
      razorpay_order_id,
      razorpay_signature,
    } = reqBody;

    const hasBranchField = Object.prototype.hasOwnProperty.call(reqBody, 'branch_id');
    const hasBatchField = Object.prototype.hasOwnProperty.call(reqBody, 'batch_id');

    const cleanUuid = (val: unknown): string | null => {
      if (typeof val === 'string' && val.trim() !== '') {
        return uuidSchema.safeParse(val.trim()).success ? val.trim() : null;
      }
      return null;
    };

    const cleanDate = (val: unknown): string | null => {
      if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.trim())) {
        return val.trim();
      }
      return null;
    };

    const normalizedStatus = normalizeStatusToDb(reqStatus);

    let client: PoolClient | undefined;
    const savedEditDocPaths: string[] = [];
    const oldReplacedDocPaths: string[] = [];
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const existingAppRes = await client.query<{
        app: {
          id: string;
          status: string;
          application_no: string;
          course_id: string | null;
          branch_id: string | null;
          batch_id: string | null;
          applicant_id: string | null;
          student_name: string;
          guardian_phone: string | null;
          answers: Record<string, any> | null;
          admission_date: string | null;
        } | null;
      }>(`SELECT public.fn_adm_lock_app_for_update($1::uuid, $2::uuid) AS app`, [parsedId.data, instituteId]);
      const existingApp = existingAppRes.rows[0]?.app;
      if (!existingApp) {
        await client.query('ROLLBACK');
        res.status(404).json({ success: false, message: 'Admission application not found' });
        return;
      }

      const resolvedCourseId = cleanUuid(course_id) || existingApp.course_id;
      const resolvedBranchId = hasBranchField ? cleanUuid(branch_id) : existingApp.branch_id;
      const resolvedBatchId = hasBatchField ? cleanUuid(batch_id) : existingApp.batch_id;

      const scope = getUserScope(req);
      if (
        !(await canAccessScopedRecord(client, instituteId, scope, resolvedBranchId, resolvedBatchId, {
          recordCourseId: resolvedCourseId,
        }))
      ) {
        await client.query('ROLLBACK');
        res.status(403).json({
          success: false,
          message: 'Permission denied: target course, branch, or batch is outside your assigned scope.',
        });
        return;
      }

      const isReopeningClosedInput = ['withdrawn', 'rejected'].includes(existingApp.status.toLowerCase());
      const isChangingCourseOrClosed =
        isReopeningClosedInput || Boolean(cleanUuid(course_id) && cleanUuid(course_id) !== existingApp.course_id);
      const isChangingBatchOrClosed =
        isReopeningClosedInput || (hasBatchField && resolvedBatchId !== existingApp.batch_id);

      if (resolvedCourseId) {
        const selectionCheck = await client.query<{ valid: boolean }>(
          `SELECT public.fn_adm_validate_update_selection($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::boolean, $6::boolean) AS valid`,
          [
            instituteId,
            resolvedCourseId,
            resolvedBranchId,
            resolvedBatchId,
            isChangingCourseOrClosed,
            isChangingBatchOrClosed,
          ],
        );
        if (!selectionCheck.rows[0]?.valid) {
          await client.query('ROLLBACK');
          res.status(400).json({
            success: false,
            message: 'Selected course or batch is inactive, cancelled, suspended, discontinued, or invalid for this institution.',
          });
          return;
        }
      }

      const courseChanged = Boolean(resolvedCourseId && resolvedCourseId !== existingApp.course_id);
      const branchChanged = resolvedBranchId !== existingApp.branch_id;

      const financials = await getApplicationPaymentFinancials(client, instituteId, parsedId.data);
      const currentFeeSummary = await getApplicationFeeSummary(client, instituteId, parsedId.data);

      let isPaymentVerified = false;
      let verifiedPaidAmount = 0;
      let verifiedPaymentMethod = 'razorpay';
      let verifiedProviderPayload: Record<string, unknown> | null = null;
      const hasAnyRazorpayParam = Boolean(razorpay_payment_id || razorpay_order_id || razorpay_signature);

      if (hasAnyRazorpayParam) {
        if (!razorpay_payment_id || !razorpay_order_id || !razorpay_signature) {
          await client.query('ROLLBACK');
          res.status(400).json({ success: false, message: 'Incomplete Razorpay payment verification details' });
          return;
        }

        const rzpCreds = await getActiveInstituteRazorpay(instituteId);
        if (!rzpCreds) {
          await client.query('ROLLBACK');
          res.status(400).json({ success: false, message: 'Online payment gateway is not active for this institution' });
          return;
        }

        const expectedSignature = createHmac('sha256', rzpCreds.key_secret)
          .update(`${razorpay_order_id}|${razorpay_payment_id}`)
          .digest();
        const receivedSignature = Buffer.from(String(razorpay_signature), 'hex');
        if (receivedSignature.length !== expectedSignature.length || !timingSafeEqual(expectedSignature, receivedSignature)) {
          await client.query('ROLLBACK');
          res.status(400).json({ success: false, message: 'Payment signature verification failed' });
          return;
        }

        const existingPayment = await client.query<{ dup: boolean }>(
          `SELECT public.fn_adm_has_duplicate_razorpay_payment($1::uuid, $2::text) AS dup`,
          [instituteId, String(razorpay_payment_id)],
        );
        if (existingPayment.rows[0]?.dup) {
          await client.query('ROLLBACK');
          res.status(409).json({
            success: false,
            message: 'This Razorpay payment has already been recorded for an application',
          });
          return;
        }

        const providerResponse = await fetch(
          `https://api.razorpay.com/v1/payments/${encodeURIComponent(String(razorpay_payment_id))}`,
          {
            headers: {
              Authorization: `Basic ${Buffer.from(`${rzpCreds.key_id}:${rzpCreds.key_secret}`).toString('base64')}`,
            },
          },
        );
        const providerPayment = (await providerResponse.json().catch(() => null)) as {
          id?: string;
          order_id?: string;
          amount?: number;
          currency?: string;
          status?: string;
          method?: string;
        } | null;

        if (
          !providerResponse.ok ||
          !providerPayment ||
          providerPayment.order_id !== razorpay_order_id ||
          providerPayment.currency !== 'INR' ||
          providerPayment.status !== 'captured' ||
          !providerPayment.amount ||
          providerPayment.amount <= 0
        ) {
          await client.query('ROLLBACK');
          res.status(400).json({ success: false, message: 'Razorpay has not confirmed this payment as captured' });
          return;
        }

        isPaymentVerified = true;
        verifiedPaidAmount = Number((providerPayment.amount / 100).toFixed(2));
        verifiedPaymentMethod = providerPayment.method || 'razorpay';
        verifiedProviderPayload = {
          razorpay_payment_id,
          razorpay_order_id,
          provider_status: providerPayment.status,
          provider_method: verifiedPaymentMethod,
          fee_plan,
          installment_count,
          readmission_payment: true,
        };
      }

      const offlineCollectedAmount =
        !hasAnyRazorpayParam && payment_type === 'offline' && Number(paid_amount) > 0
          ? Number(Number(paid_amount).toFixed(2))
          : 0;
      const effectiveCollectedAmount = isPaymentVerified ? verifiedPaidAmount : offlineCollectedAmount;
      const effectiveOfflineMethod =
        typeof offline_payment_method === 'string' && offline_payment_method.trim()
          ? offline_payment_method.trim()
          : 'cash';

      const currentStatusLower = existingApp.status.toLowerCase();
      const wasClosedStatus = currentStatusLower === 'withdrawn' || currentStatusLower === 'rejected';
      const finalStatus = normalizedStatus || existingApp.status;

      if (effectiveCollectedAmount > 0 && (finalStatus === 'rejected' || finalStatus === 'withdrawn')) {
        await client.query('ROLLBACK');
        res.status(400).json({
          success: false,
          message: 'Cannot collect or record fee payments for a withdrawn or rejected admission.',
        });
        return;
      }

      if (effectiveCollectedAmount > 0 && !courseChanged && currentFeeSummary) {
        const balanceCheck = validateApplicationPayableBalance(
          currentFeeSummary,
          finalStatus,
          effectiveCollectedAmount,
        );
        if (!balanceCheck.ok) {
          await client.query('ROLLBACK');
          res.status(balanceCheck.status).json({
            success: false,
            message: balanceCheck.message,
          });
          return;
        }
      }

      if (resolvedCourseId && (courseChanged || wasClosedStatus || effectiveCollectedAmount > 0)) {
        const dupCourseCheck = await checkStudentAlreadyEnrolledOrPaidCourse(client, instituteId, resolvedCourseId, {
          existingStudentId: existingApp.answers?.existing_student_id,
          applicantId: existingApp.applicant_id,
          studentName: student_name || existingApp.student_name,
          studentPhone: phone || existingApp.answers?.student_phone || existingApp.guardian_phone,
          excludeApplicationId: parsedId.data,
        });
        if (dupCourseCheck.blocked) {
          await client.query('ROLLBACK');
          res.status(dupCourseCheck.status).json({ success: false, message: dupCourseCheck.message });
          return;
        }
      }

      let dbCourseTotal = financials.totalFees;
      if (resolvedCourseId && (courseChanged || branchChanged || dbCourseTotal <= 0)) {
        const courseFeeRes = await client.query<{ course_total: string }>(
          `SELECT public.fn_adm_get_course_fee_total($1::uuid, $2::uuid, $3::uuid)::text AS course_total`,
          [instituteId, resolvedCourseId, resolvedBranchId],
        );
        dbCourseTotal = Number(courseFeeRes.rows[0]?.course_total || 0);
      }

      if (normalizedStatus && normalizedStatus !== currentStatusLower) {
        const projectedPaymentStatus: 'pending' | 'partial' | 'paid' | 'refunded' =
          effectiveCollectedAmount > 0
            ? dbCourseTotal > 0 && financials.netPaid + effectiveCollectedAmount + 0.005 < dbCourseTotal
              ? 'partial'
              : 'paid'
            : currentFeeSummary?.payment_status ?? 'pending';
        const transitionCheck = validateManualAdmissionTransition(
          currentStatusLower,
          finalStatus,
          projectedPaymentStatus,
        );
        if (!transitionCheck.ok) {
          await client.query('ROLLBACK');
          res.status(400).json({ success: false, message: transitionCheck.message });
          return;
        }
      }

      if (effectiveCollectedAmount > 0) {
        if (!courseChanged && !branchChanged && currentFeeSummary) {
          const payCheck = validateApplicationPayableBalance(
            currentFeeSummary,
            finalStatus,
            effectiveCollectedAmount,
            'fee',
          );
          if (!payCheck.ok) {
            await client.query('ROLLBACK');
            res.status(payCheck.status).json({ success: false, message: payCheck.message });
            return;
          }
        } else if (dbCourseTotal > 0) {
          const remainingAllowed = Math.max(0, Number((dbCourseTotal - financials.netPaid).toFixed(2)));
          if (remainingAllowed <= 0.005) {
            await client.query('ROLLBACK');
            res.status(409).json({
              success: false,
              message: 'All fees for this course have already been paid in full. Duplicate fee collection is not allowed.',
            });
            return;
          }
          if (effectiveCollectedAmount > remainingAllowed + 0.005) {
            await client.query('ROLLBACK');
            res.status(400).json({
              success: false,
              message: `Collected payment (₹${effectiveCollectedAmount.toFixed(2)}) exceeds the remaining balance due (₹${remainingAllowed.toFixed(2)}).`,
            });
            return;
          }
        }
      }

      const projectedNetPaid = Number((financials.netPaid + effectiveCollectedAmount).toFixed(2));
      const stillRefundedZeroBalance =
        financials.totalRefunded > 0 && projectedNetPaid <= 0 && dbCourseTotal > 0;

      if (finalStatus === 'admitted' && stillRefundedZeroBalance) {
        await client.query('ROLLBACK');
        res.status(400).json({
          success: false,
          message:
            'Cannot confirm admission because previously paid fees were refunded (Net Paid: INR 0.00). Record or collect a fee payment before confirming admission.',
        });
        return;
      }

      const reopeningClosed =
        wasClosedStatus && finalStatus.toLowerCase() !== 'withdrawn' && finalStatus.toLowerCase() !== 'rejected';

      if (courseChanged || branchChanged) {
        await client.query(`SELECT public.fn_adm_clear_fee_items($1::uuid, $2::uuid)`, [instituteId, parsedId.data]);
      }

      const resolvedEditCollectionMode: 'razorpay' | 'offline_now' | 'pay_later' | null =
        effectiveCollectedAmount > 0
          ? isPaymentVerified
            ? 'razorpay'
            : 'offline_now'
          : financials.netPaid <= 0 &&
              (payment_collection_mode === 'pay_later' ||
                payment_collection_mode === 'offline_now' ||
                payment_collection_mode === 'razorpay')
            ? payment_collection_mode
            : null;
      const existingInitialCollectionMode = existingApp.answers?.payment_collection_mode;

      const answersMerge: Record<string, unknown> = {
        ...answers,
        student_phone: phone,
        student_email: email ?? '',
        photo_url: photo_url || answers?.photo_url || null,
        ...(fee_plan ? { fee_plan } : {}),
        ...(fee_cadence ? { fee_cadence } : {}),
        ...(first_due_date ? { first_due_date } : {}),
        ...(installment_count !== undefined && installment_count !== null
          ? { installment_count: Number(installment_count) }
          : {}),
        ...(installment_amount !== undefined && installment_amount !== null
          ? { installment_amount: Number(installment_amount) }
          : {}),
        ...(total_fee_amount !== undefined && total_fee_amount !== null
          ? { total_fee_amount: Number(total_fee_amount) }
          : {}),
        ...(effectiveCollectedAmount > 0
          ? {
              payment_type: isPaymentVerified ? 'online' : 'offline',
              payment_collection_mode: resolvedEditCollectionMode || existingInitialCollectionMode,
              ...(isPaymentVerified
                ? {}
                : {
                    offline_payment_method: effectiveOfflineMethod,
                    ...(typeof offline_payment_reference === 'string' && offline_payment_reference.trim()
                      ? { offline_payment_reference: offline_payment_reference.trim() }
                      : {}),
                  }),
            }
          : financials.netPaid <= 0 && (payment_type || resolvedEditCollectionMode)
            ? {
                ...(payment_type ? { payment_type } : {}),
                ...(resolvedEditCollectionMode ? { payment_collection_mode: resolvedEditCollectionMode } : {}),
              }
            : {}),
        ...(isPaymentVerified ? { razorpay_payment_id, razorpay_order_id } : {}),
      };

      await client.query(
        `SELECT public.fn_adm_apply_application_update(
           $1::uuid, $2::uuid, $3::text, $4::date, $5::text, $6::text, $7::text, $8::text,
           $9::jsonb, $10::text, $11::text, $12::text, $13::date, $14::text, $15::text, $16::text,
           $17::text, $18::text, $19::text, $20::text, $21::uuid, $22::uuid, $23::uuid,
           $24::boolean, $25::boolean, $26::boolean
         )`,
        [
          parsedId.data,
          instituteId,
          student_name || null,
          cleanDate(date_of_birth),
          gender || null,
          guardian_name || null,
          guardian_phone || null,
          guardian_email || null,
          JSON.stringify(answersMerge),
          photo_url || null,
          academic_year || null,
          roll_number || null,
          cleanDate(admission_date),
          finalStatus,
          blood_group || null,
          religion || null,
          category || null,
          caste || null,
          mother_tongue || null,
          languages_known || null,
          resolvedCourseId,
          resolvedBranchId,
          resolvedBatchId,
          hasBranchField,
          hasBatchField,
          reopeningClosed,
        ],
      );

      if (effectiveCollectedAmount > 0) {
        const instituteConfig = await getInstituteConfig(client, instituteId);
        const receiptNo = await generateNextReceiptNumber(
          client,
          instituteId,
          instituteConfig.fee_settings.receipt_prefix,
        );
        const linkedStuRes = await client.query<{ student_id: string | null }>(
          `SELECT public.fn_adm_get_linked_student_id($1::uuid, $2::uuid) AS student_id`,
          [parsedId.data, instituteId],
        );
        const linkedStuId = linkedStuRes.rows[0]?.student_id ?? null;

        if (isPaymentVerified && verifiedPaidAmount > 0) {
          await createPaymentRecord(client, {
            instituteId,
            applicationId: parsedId.data,
            studentId: linkedStuId,
            courseId: resolvedCourseId,
            receiptNo,
            amount: verifiedPaidAmount,
            provider: 'razorpay',
            method: verifiedPaymentMethod,
            providerPaymentId: razorpay_payment_id,
            providerOrderId: razorpay_order_id,
            rawResponse: verifiedProviderPayload,
            gatewayVerified: true,
          });
        } else if (offlineCollectedAmount > 0) {
          const refValue =
            typeof offline_payment_reference === 'string' && offline_payment_reference.trim()
              ? offline_payment_reference.trim()
              : '';
          await createPaymentRecord(client, {
            instituteId,
            applicationId: parsedId.data,
            studentId: linkedStuId,
            courseId: resolvedCourseId,
            receiptNo,
            amount: offlineCollectedAmount,
            provider: 'manual',
            method: effectiveOfflineMethod,
            providerPaymentId: refValue,
            rawResponse: {
              fee_plan: fee_plan || 'one_time',
              fee_cadence: fee_cadence || (fee_plan === 'installment' ? 'monthly' : 'one_time'),
              installment_count,
              collected_at_desk: true,
              readmission_payment: true,
            },
            gatewayVerified: false,
          });
        }
      }

      if (resolvedCourseId) {
        const requestedDueDate = cleanDate(first_due_date);
        const planConfigChanged = Boolean(
          courseChanged ||
            branchChanged ||
            reopeningClosed ||
            !currentFeeSummary?.plan_id ||
            (fee_cadence && fee_cadence !== currentFeeSummary.cadence) ||
            (fee_plan === 'one_time' && currentFeeSummary.cadence !== 'one_time') ||
            (fee_plan === 'installment' && currentFeeSummary.cadence === 'one_time') ||
            (installment_count !== undefined &&
              installment_count !== null &&
              currentFeeSummary.cadence !== 'one_time' &&
              Number(installment_count) !== Number(currentFeeSummary.installment_count)) ||
            (requestedDueDate && requestedDueDate !== currentFeeSummary.first_due_date),
        );
        const isFirstPaymentOnPlan = financials.netPaid <= 0.005 && effectiveCollectedAmount > 0;
        const shouldRebuildPlan = planConfigChanged || isFirstPaymentOnPlan;
        if (shouldRebuildPlan) {
          const normalizedCadence: InstallmentCadence =
            typeof fee_cadence === 'string' && fee_cadence.trim()
              ? fee_cadence.trim().toLowerCase().slice(0, 30)
              : fee_plan === 'installment'
                ? 'monthly'
                : currentFeeSummary?.cadence || 'one_time';
          const planCount =
            normalizedCadence === 'one_time'
              ? 1
              : Number(installment_count || currentFeeSummary?.installment_count || 3);
          const resolvedDue =
            requestedDueDate ||
            currentFeeSummary?.first_due_date ||
            cleanDate(admission_date) ||
            existingApp.admission_date ||
            null;
          const linkedStuRes = await client.query<{ student_id: string | null }>(
            `SELECT public.fn_adm_get_linked_student_id($1::uuid, $2::uuid) AS student_id`,
            [parsedId.data, instituteId],
          );
          await upsertStudentFeePlanAndInstallments(client, instituteId, {
            applicationId: parsedId.data,
            studentId: linkedStuRes.rows[0]?.student_id ?? null,
            courseId: resolvedCourseId,
            cadence: normalizedCadence,
            installmentCount: planCount,
            firstDueDate: resolvedDue,
            ...(isFirstPaymentOnPlan ? { firstPaidAmount: effectiveCollectedAmount } : {}),
          });
        }
        await recalculateApplicationPaymentStatus(client, instituteId, parsedId.data);
      }

      const changedById = typeof user?.id === 'string' ? user.id : null;

      if (reopeningClosed || effectiveCollectedAmount > 0 || courseChanged || finalStatus !== existingApp.status) {
        const parts: string[] = [];
        if (reopeningClosed) parts.push('Closed admission re-opened for re-admission');
        if (courseChanged) parts.push('Course / batch allocation updated');
        if (effectiveCollectedAmount > 0) {
          parts.push(
            `Collected ₹${effectiveCollectedAmount.toFixed(2)} via ${isPaymentVerified ? verifiedPaymentMethod : effectiveOfflineMethod}`,
          );
        }
        if (parts.length === 0) parts.push(`Admission updated (${finalStatus})`);
        await client.query(
          `SELECT public.fn_adm_insert_status_history($1::uuid, $2::uuid, $3::text, $4::text, $5::text, $6::uuid, true)`,
          [instituteId, parsedId.data, existingApp.status, finalStatus, parts.join(' — '), changedById],
        );
      }

      if (effectiveCollectedAmount > 0 || finalStatus.toLowerCase() === 'approved') {
        await recalculateApplicationPaymentStatus(client, instituteId, parsedId.data, {
          changedBy: changedById,
        });
      }

      if (Array.isArray(documents) && documents.length > 0) {
        const docExts: Record<string, string> = {
          'image/jpeg': 'jpg',
          'image/jpg': 'jpg',
          'image/png': 'png',
          'image/webp': 'webp',
          'application/pdf': 'pdf',
        };
        for (const doc of documents) {
          if (!doc || typeof doc.name !== 'string' || !doc.name.trim()) continue;
          if (typeof doc.content_base64 !== 'string' || !doc.content_base64.trim()) continue;

          const documentType = [
            'student_photo',
            'identity_proof',
            'academic_record',
            'other_document',
          ].includes(String(doc.document_type || ''))
            ? String(doc.document_type)
            : 'other_document';
          const mimeType =
            typeof doc.mime_type === 'string' && doc.mime_type.trim()
              ? doc.mime_type.trim()
              : 'application/octet-stream';
          const extFromName = doc.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || '';
          const extension =
            docExts[mimeType] || (['jpg', 'jpeg', 'png', 'webp', 'pdf'].includes(extFromName) ? extFromName : 'bin');
          const generatedFileName = `${randomUUID()}.${extension}`;
          const storageKey = path.posix.join(
            'uploads',
            existingApp.application_no,
            documentType,
            generatedFileName,
          );
          const filePath = path.resolve(
            __dirname,
            '../../uploads',
            existingApp.application_no,
            documentType,
            generatedFileName,
          );
          const fileBytes = Buffer.from(doc.content_base64, 'base64');
          if (fileBytes.length > 4 * 1024 * 1024) {
            throw Object.assign(new Error('Admission document exceeds the 4 MB size limit'), { statusCode: 400 });
          }

          await mkdir(path.dirname(filePath), { recursive: true });
          await writeFile(filePath, fileBytes, { flag: 'wx' });
          savedEditDocPaths.push(filePath);

          const nextPhotoUrl = `/${storageKey}`;
          const updatePhotoUrl = documentType === 'student_photo' && !photo_url;
          const deletedOldRes = await client.query<{ keys: string[] }>(
            `SELECT public.fn_adm_replace_and_insert_document(
               $1::uuid, $2::uuid, $3::text, $4::text, $5::text, $6::text, $7::boolean, $8::text
             ) AS keys`,
            [
              instituteId,
              parsedId.data,
              typeof doc.replace_storage_key === 'string' ? doc.replace_storage_key.trim() : null,
              doc.name.trim().slice(0, 255),
              storageKey,
              mimeType,
              updatePhotoUrl,
              nextPhotoUrl,
            ],
          );
          for (const deletedKey of deletedOldRes.rows[0]?.keys ?? []) {
            const rel = deletedKey.replace(/^\/+/, '');
            const uploadsRoot = path.resolve(__dirname, '../../uploads');
            const candidate = path.resolve(__dirname, '../..', rel);
            if (candidate.startsWith(uploadsRoot + path.sep)) {
              oldReplacedDocPaths.push(candidate);
            }
          }
        }
      }

      const postUpdateRes = await client.query<{ status: string | null }>(
        `SELECT public.fn_adm_get_application_status($1::uuid, $2::uuid) AS status`,
        [parsedId.data, instituteId],
      );
      const finalStatusLower = String(postUpdateRes.rows[0]?.status || finalStatus).toLowerCase();
      if (finalStatusLower === 'rejected' || finalStatusLower === 'withdrawn') {
        await deactivateStudentAndReleaseSeat(
          client,
          instituteId,
          parsedId.data,
          existingApp.application_no,
          finalStatusLower,
          `Application marked ${finalStatusLower}`,
        );
      } else if (
        finalStatusLower === 'admitted' ||
        effectiveCollectedAmount > 0 ||
        (finalStatusLower === 'approved' && !stillRefundedZeroBalance) ||
        (!wasClosedStatus && !['submitted', 'draft', 'under_review', 'documents_pending'].includes(finalStatusLower))
      ) {
        await ensureStudentCreatedFromApplication(client, instituteId, parsedId.data);
      }

      await client.query('COMMIT');
      for (const oldPath of oldReplacedDocPaths) {
        await unlink(oldPath).catch(() => undefined);
      }
      await sendAdmissionEmailIfCourseAndBatchAssigned(req, instituteId, parsedId.data, {
        course_id: existingApp.course_id,
        branch_id: existingApp.branch_id,
        batch_id: existingApp.batch_id,
      });

      const updated = await fetchApplicationDetailById(client, instituteId, parsedId.data);
      if (!updated) {
        res.status(404).json({ success: false, message: 'Admission application not found' });
        return;
      }
      res.status(200).json({ success: true, data: updated });
    } catch (error: unknown) {
      await client?.query('ROLLBACK').catch(() => undefined);
      for (const newPath of savedEditDocPaths) {
        await unlink(newPath).catch(() => undefined);
      }
      logger.error({ error, instituteId, applicationId: parsedId.data }, 'Could not update admission application');
      const statusCode =
        typeof (error as { statusCode?: unknown })?.statusCode === 'number'
          ? (error as { statusCode: number }).statusCode
          : 500;
      const msg =
        statusCode === 400 && error instanceof Error ? error.message : 'Unable to update admission application';
      res.status(statusCode).json({ success: false, message: msg });
    } finally {
      client?.release();
    }
  },

  delete: async (req: Request, res: Response): Promise<void> => {
    const user = req.user as { institute_id?: unknown } | undefined;
    const instituteId = user?.institute_id;
    if (typeof instituteId !== 'string' || !uuidSchema.safeParse(instituteId).success) {
      res.status(instituteId ? 403 : 401).json({
        success: false,
        message: 'A valid institution session is required',
      });
      return;
    }

    const parsedId = uuidSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      res.status(400).json({ success: false, message: 'Invalid application ID' });
      return;
    }

    let client: PoolClient | undefined;
    let transactionOpen = false;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      transactionOpen = true;

      const deleteRes = await client.query<{
        data: { status: string; application_no?: string; storage_keys?: string[] };
      }>(`SELECT public.fn_adm_delete_application($1::uuid, $2::uuid) AS data`, [parsedId.data, instituteId]);
      const outcome = deleteRes.rows[0]?.data;
      if (!outcome || outcome.status === 'not_found') {
        await client.query('ROLLBACK');
        transactionOpen = false;
        res.status(404).json({ success: false, message: 'Admission application not found' });
        return;
      }
      if (outcome.status === 'has_payments') {
        await client.query('ROLLBACK');
        transactionOpen = false;
        res.status(409).json({
          success: false,
          message: 'This admission cannot be deleted because it has recorded payments.',
        });
        return;
      }

      await client.query('COMMIT');
      transactionOpen = false;

      const applicationNo = outcome.application_no ?? '';
      const storageKeys = outcome.storage_keys ?? [];
      let cleanupFailed = false;
      for (const storageKey of storageKeys) {
        const filePath = getManagedUploadPath(storageKey, applicationNo);
        if (!filePath) continue;

        try {
          await unlink(filePath);
        } catch (error: unknown) {
          if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT') {
            continue;
          }
          cleanupFailed = true;
          logger.error({ error, applicationId: parsedId.data, filePath }, 'Could not remove admission document');
        }
      }

      res.status(200).json({
        success: true,
        data: { id: parsedId.data },
        message: cleanupFailed
          ? 'Admission deleted, but one or more uploaded files could not be removed.'
          : 'Admission deleted successfully.',
      });
    } catch (error: unknown) {
      if (client && transactionOpen) {
        try {
          await client.query('ROLLBACK');
        } catch (rollbackError: unknown) {
          logger.error({ rollbackError }, 'Failed to roll back admission deletion');
        }
      }

      logger.error({ error, instituteId, applicationId: parsedId.data }, 'Could not delete admission application');
      res.status(500).json({ success: false, message: 'Unable to delete admission application' });
    } finally {
      client?.release();
    }
  },

  cancel: async (req: Request, res: Response): Promise<void> => {
    const user = req.user as { institute_id?: unknown } | undefined;
    const instituteId = user?.institute_id;
    if (typeof instituteId !== 'string' || !uuidSchema.safeParse(instituteId).success) {
      res.status(instituteId ? 403 : 401).json({
        success: false,
        message: 'A valid institution session is required',
      });
      return;
    }

    const parsedId = uuidSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      res.status(400).json({ success: false, message: 'Invalid application ID' });
      return;
    }

    const { reason, notes, target_status = 'withdrawn' } = req.body as AdmissionCancelInput;
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const cancelRes = await client.query<{
        data: {
          result: string;
          current_status?: string;
          app?: {
            id: string;
            application_no: string;
            status: string;
            student_name: string;
            student_email: string | null;
            institute_name: string;
          };
        };
      }>(
        `SELECT public.fn_adm_cancel_application($1::uuid, $2::uuid, $3::text, $4::text, $5::jsonb, $6::text) AS data`,
        [
          parsedId.data,
          instituteId,
          target_status,
          notes,
          JSON.stringify({
            cancellation_reason_code: reason,
            cancellation_notes: notes,
            cancelled_at: new Date().toISOString(),
            withdrawal_requested: false,
          }),
          `Admission ${target_status === 'withdrawn' ? 'cancelled / withdrawn' : 'rejected'} (${reason.replace(/_/g, ' ')}): ${notes}`,
        ],
      );
      const outcome = cancelRes.rows[0]?.data;
      if (!outcome || outcome.result === 'not_found' || !outcome.app) {
        await client.query('ROLLBACK');
        res.status(404).json({ success: false, message: 'Admission application not found' });
        return;
      }
      if (outcome.result === 'already_closed') {
        await client.query('ROLLBACK');
        res.status(409).json({
          success: false,
          message: `This admission is already marked as ${outcome.current_status}.`,
        });
        return;
      }

      await client.query('COMMIT');
      const appRow = outcome.app;
      if (appRow.student_email) {
        void sendInstituteEmail(
          instituteId,
          appRow.student_email,
          `Admission ${target_status === 'withdrawn' ? 'Cancelled' : 'Rejected'} - ${appRow.application_no}`,
          {
            text: `Hello ${appRow.student_name},\n\nYour admission application ${appRow.application_no} at ${appRow.institute_name} has been ${target_status === 'withdrawn' ? 'cancelled / withdrawn' : 'rejected'}.\nReason: ${notes}\n\nIf you paid any refundable fees, our admissions team will process your refund shortly.\n\nRegards,\n${appRow.institute_name}`,
            html: `<p>Hello <strong>${appRow.student_name}</strong>,</p><p>Your admission application <strong>${appRow.application_no}</strong> at <strong>${appRow.institute_name}</strong> has been ${target_status === 'withdrawn' ? 'cancelled / withdrawn' : 'rejected'}.</p><p><strong>Reason:</strong> ${notes}</p><p>If you paid any refundable fees, our admissions team will process your refund and send a confirmation.</p>`,
          },
        ).catch((emailErr) => {
          logger.warn({ emailErr, applicationId: parsedId.data }, 'Could not send cancellation email');
        });
      }

      const updated = await fetchApplicationDetailById(client, instituteId, parsedId.data);
      res.status(200).json({
        success: true,
        data: updated,
        message: 'Admission cancelled, student deactivated, and batch seat released.',
      });
    } catch (error: unknown) {
      await client?.query('ROLLBACK').catch(() => undefined);
      logger.error({ error, instituteId, applicationId: parsedId.data }, 'Could not cancel admission');
      res.status(500).json({ success: false, message: 'Unable to cancel admission application' });
    } finally {
      client?.release();
    }
  },

  listRefunds: async (req: Request, res: Response): Promise<void> => {
    const user = req.user as { institute_id?: unknown } | undefined;
    const instituteId = user?.institute_id;
    if (typeof instituteId !== 'string' || !uuidSchema.safeParse(instituteId).success) {
      res.status(instituteId ? 403 : 401).json({ success: false, message: 'A valid institution session is required' });
      return;
    }

    const parsedId = uuidSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      res.status(400).json({ success: false, message: 'Invalid application ID' });
      return;
    }

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const scope = getUserScope(req);
      const appRes = await client.query<{
        id: string;
        course_id: string;
        branch_id: string | null;
        batch_id: string | null;
      }>(`SELECT * FROM public.fn_adm_get_application_scope($1::uuid, $2::uuid)`, [instituteId, parsedId.data]);
      const appRow = appRes.rows[0];
      if (!appRow) {
        res.status(404).json({ success: false, message: 'Admission application not found' });
        return;
      }
      if (
        !(await canAccessScopedRecord(client, instituteId, scope, appRow.branch_id, appRow.batch_id, {
          recordCourseId: appRow.course_id,
        }))
      ) {
        res.status(403).json({ success: false, message: 'Permission denied for this admission application.' });
        return;
      }

      const refundSummaryRes = await client.query<{
        data: {
          refunds: unknown[];
          total_paid: string | number;
          total_refunded: string | number;
          refundable_fee_cap: string | number;
          non_refundable_fee_total: string | number;
        };
      }>(
        `SELECT public.fn_adm_list_refunds_summary($1::uuid, $2::uuid, $3::uuid, $4::uuid) AS data`,
        [parsedId.data, instituteId, appRow.course_id, appRow.branch_id],
      );

      const t = refundSummaryRes.rows[0]?.data;
      const totalPaid = Number(t?.total_paid ?? 0);
      const totalRefunded = Number(t?.total_refunded ?? 0);
      const refundableFeeCap = Number(t?.refundable_fee_cap ?? 0);
      const nonRefundableFeeTotal = Number(t?.non_refundable_fee_total ?? 0);
      const maxRefundableFromPayments = Math.max(0, Number((totalPaid - totalRefunded).toFixed(2)));
      const recommendedRefundable =
        refundableFeeCap > 0 || nonRefundableFeeTotal > 0
          ? Math.max(0, Number((Math.max(0, totalPaid - nonRefundableFeeTotal) - totalRefunded).toFixed(2)))
          : maxRefundableFromPayments;

      res.status(200).json({
        success: true,
        data: {
          refunds: t?.refunds ?? [],
          summary: {
            total_paid: totalPaid,
            total_refunded: totalRefunded,
            refundable_fee_cap: refundableFeeCap,
            non_refundable_fee_total: nonRefundableFeeTotal,
            max_refundable_from_payments: maxRefundableFromPayments,
            recommended_refundable: recommendedRefundable,
          },
        },
      });
    } catch (error: unknown) {
      logger.error({ error, instituteId, applicationId: parsedId.data }, 'Could not retrieve admission refunds');
      res.status(500).json({ success: false, message: 'Unable to retrieve admission refunds' });
    } finally {
      client?.release();
    }
  },

  createRefund: async (req: Request, res: Response): Promise<void> => {
    const user = req.user as { id?: unknown; institute_id?: unknown; name?: unknown; email?: unknown } | undefined;
    const instituteId = user?.institute_id;
    const staffUserId = typeof user?.id === 'string' && uuidSchema.safeParse(user.id).success ? user.id : null;
    if (typeof instituteId !== 'string' || !uuidSchema.safeParse(instituteId).success) {
      res.status(instituteId ? 403 : 401).json({ success: false, message: 'A valid institution session is required' });
      return;
    }

    const parsedId = uuidSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      res.status(400).json({ success: false, message: 'Invalid application ID' });
      return;
    }

    const {
      payment_id: paymentId,
      amount,
      reason,
      notes = '',
      mode,
      manual_reference: manualReference = '',
      non_refundable_retained: nonRefundableRetained = 0,
    } = req.body as AdmissionRefundInput;

    let reservedRefundId: string | null = null;
    let paymentContext: {
      provider: string;
      provider_payment_id: string | null;
      payment_amount: number;
      already_refunded: number;
      application_status: string;
      application_no: string;
      student_name: string;
      student_email: string | null;
      institute_name: string;
    } | null = null;
    let refundMode = mode;

    let reserveClient: PoolClient | undefined;
    try {
      reserveClient = await pool.connect();
      await reserveClient.query('BEGIN');
      const reserveRes = await reserveClient.query<{
        data: {
          result: string;
          payment_status?: string;
          remaining?: number;
          refund_id?: string;
          refund_mode?: string;
          context?: {
            provider: string;
            provider_payment_id: string | null;
            payment_amount: number;
            already_refunded: number;
            application_status: string;
            application_no: string;
            student_name: string;
            student_email: string | null;
            institute_name: string;
          };
        };
      }>(
        `SELECT public.fn_adm_reserve_refund(
           $1::uuid, $2::uuid, $3::uuid, $4::numeric, $5::text, $6::text,
           $7::text, $8::text, $9::numeric, $10::uuid
         ) AS data`,
        [
          instituteId,
          parsedId.data,
          paymentId,
          amount,
          reason,
          notes,
          mode || null,
          manualReference,
          nonRefundableRetained,
          staffUserId,
        ],
      );
      const reserveData = reserveRes.rows[0]?.data;
      if (!reserveData || reserveData.result === 'not_found') {
        await reserveClient.query('ROLLBACK');
        res.status(404).json({ success: false, message: 'Payment record not found for this application' });
        return;
      }
      if (reserveData.result === 'invalid_status') {
        await reserveClient.query('ROLLBACK');
        res.status(400).json({
          success: false,
          message: `Payment with status "${reserveData.payment_status}" cannot be refunded`,
        });
        return;
      }
      if (reserveData.result === 'pending_exists') {
        await reserveClient.query('ROLLBACK');
        res.status(409).json({ success: false, message: 'A refund is already in progress for this payment' });
        return;
      }
      if (reserveData.result === 'exceeds_balance') {
        await reserveClient.query('ROLLBACK');
        res.status(400).json({
          success: false,
          message: `Refund amount exceeds the remaining refundable balance of INR ${Number(reserveData.remaining ?? 0).toFixed(2)}`,
        });
        return;
      }

      reservedRefundId = reserveData.refund_id ?? null;
      refundMode = (reserveData.refund_mode as typeof refundMode) || refundMode;
      paymentContext = reserveData.context
        ? {
            ...reserveData.context,
            payment_amount: Number(reserveData.context.payment_amount),
            already_refunded: Number(reserveData.context.already_refunded),
          }
        : null;
      await reserveClient.query('COMMIT');
    } catch (error: unknown) {
      await reserveClient?.query('ROLLBACK').catch(() => undefined);
      logger.error({ error, instituteId, applicationId: parsedId.data }, 'Could not reserve refund');
      res.status(500).json({ success: false, message: 'Unable to initiate refund right now' });
      return;
    } finally {
      reserveClient?.release();
    }

    if (!reservedRefundId || !paymentContext) return;

    let providerRefundId: string | null = null;
    let rawResponse: Record<string, unknown> | null = null;

    if (paymentContext.provider === 'razorpay' && paymentContext.provider_payment_id) {
      try {
        const gateway = await getActiveInstituteRazorpay(instituteId);
        if (!gateway) {
          throw new Error('Razorpay gateway is not active for this institution');
        }

        const rzpRes = await fetch(
          `https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentContext.provider_payment_id)}/refund`,
          {
            method: 'POST',
            headers: {
              Authorization: `Basic ${Buffer.from(`${gateway.key_id}:${gateway.key_secret}`).toString('base64')}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              amount: Math.round(amount * 100),
              notes: {
                application_id: parsedId.data,
                application_no: paymentContext.application_no,
                reason,
                notes: notes.slice(0, 200),
              },
            }),
          },
        );
        const rzpBody = (await rzpRes.json().catch(() => null)) as {
          id?: string;
          status?: string;
          error?: { description?: string };
        } | null;
        if (!rzpRes.ok || !rzpBody?.id) {
          throw new Error(rzpBody?.error?.description || 'Razorpay rejected the refund request');
        }
        providerRefundId = rzpBody.id;
        rawResponse = rzpBody as unknown as Record<string, unknown>;
      } catch (rzpErr: unknown) {
        const errMessage = rzpErr instanceof Error ? rzpErr.message : 'Razorpay refund failed';
        let failClient: PoolClient | undefined;
        try {
          failClient = await pool.connect();
          await failClient.query(
            `SELECT public.fn_adm_mark_refund_failed($1::uuid, $2::jsonb)`,
            [reservedRefundId, JSON.stringify({ error: errMessage })],
          );
        } catch {
          // Non-blocking error status persistence
        } finally {
          failClient?.release();
        }
        res.status(502).json({ success: false, message: errMessage });
        return;
      }
    }

    let finalizeClient: PoolClient | undefined;
    try {
      finalizeClient = await pool.connect();
      await finalizeClient.query('BEGIN');
      const newRefundedTotal = paymentContext.already_refunded + amount;
      const nextPaymentStatus =
        newRefundedTotal + 0.005 >= paymentContext.payment_amount ? 'refunded' : 'partially_refunded';
      const studentFeeStatus = nextPaymentStatus === 'refunded' ? 'refunded' : 'partial';

      await finalizeClient.query(
        `SELECT public.fn_adm_finalize_refund(
           $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::text, $6::jsonb, $7::text, $8::text
         )`,
        [
          instituteId,
          parsedId.data,
          paymentId,
          reservedRefundId,
          providerRefundId,
          rawResponse ? JSON.stringify(rawResponse) : null,
          nextPaymentStatus,
          studentFeeStatus,
        ],
      );

      const postRefundFinancials = await getApplicationPaymentFinancials(finalizeClient, instituteId, parsedId.data);
      const nextAppPaymentStatus = postRefundFinancials.netPaid <= 0 ? 'refunded' : 'partially_refunded';
      await finalizeClient.query(
        `SELECT public.fn_adm_update_app_payment_summary_answers($1::uuid, $2::uuid, $3::text, $4::numeric)`,
        [parsedId.data, instituteId, nextAppPaymentStatus, postRefundFinancials.netPaid],
      );
      await recalculateApplicationPaymentStatus(finalizeClient, instituteId, parsedId.data);

      await finalizeClient.query(
        `SELECT public.fn_adm_insert_status_history($1::uuid, $2::uuid, $3::text, $3::text, $4::text, NULL::uuid, true)`,
        [
          instituteId,
          parsedId.data,
          paymentContext.application_status,
          `Refund processed: INR ${amount.toFixed(2)} via ${refundMode}${providerRefundId ? ` (Refund ID: ${providerRefundId})` : manualReference ? ` (Ref: ${manualReference})` : ''}`,
        ],
      );

      await finalizeClient.query(
        `SELECT public.fn_adm_record_audit_log($1::uuid, $2::text, 'fees', 'create_refund', $3::text, $4::text)`,
        [
          instituteId,
          String(user?.name || user?.email || 'System User'),
          `Processed refund of INR ${amount.toFixed(2)} (${refundMode}) for application ${parsedId.data}`,
          req.ip || null,
        ],
      );

      await finalizeClient.query('COMMIT');
    } catch (error: unknown) {
      await finalizeClient?.query('ROLLBACK').catch(() => undefined);
      logger.error({ error, reservedRefundId }, 'Failed to finalize refund record');
      res.status(500).json({
        success: false,
        message: 'Refund processed at gateway, but failed to update local records',
      });
      return;
    } finally {
      finalizeClient?.release();
    }

    if (paymentContext.student_email) {
      void sendInstituteEmail(
        instituteId,
        paymentContext.student_email,
        `Fee Refund Processed - ${paymentContext.application_no}`,
        {
          text: `Hello ${paymentContext.student_name},\n\nA refund of INR ${amount.toFixed(2)} for application ${paymentContext.application_no} at ${paymentContext.institute_name} has been processed via ${refundMode}.${providerRefundId ? `\nRefund ID: ${providerRefundId}` : ''}\nReason: ${reason.replace(/_/g, ' ')}${notes ? ` — ${notes}` : ''}\n\nRegards,\n${paymentContext.institute_name}`,
          html: `<p>Hello <strong>${paymentContext.student_name}</strong>,</p><p>A refund of <strong>INR ${amount.toFixed(2)}</strong> for application <strong>${paymentContext.application_no}</strong> at <strong>${paymentContext.institute_name}</strong> has been processed via <strong>${refundMode}</strong>.</p>${providerRefundId ? `<p><strong>Refund ID:</strong> ${providerRefundId}</p>` : ''}<p><strong>Reason:</strong> ${reason.replace(/_/g, ' ')}${notes ? ` — ${notes}` : ''}</p>`,
        },
      ).catch((emailErr) => {
        logger.warn({ emailErr, reservedRefundId }, 'Could not send refund confirmation email');
      });
    }

    res.status(201).json({
      success: true,
      message: `Refund of INR ${amount.toFixed(2)} processed successfully.`,
      data: { id: reservedRefundId, provider_refund_id: providerRefundId },
    });
  },

  razorpayWebhook: async (req: Request, res: Response): Promise<void> => {
    const signature = req.get('x-razorpay-signature');
    const rawBody = (req as unknown as { rawBody?: Buffer }).rawBody;
    if (!signature || !rawBody) {
      res.status(400).json({ success: false, message: 'Missing Razorpay signature or payload' });
      return;
    }

    const event = req.body as {
      event?: string;
      payload?: {
        payment?: {
          entity?: {
            id?: string;
            order_id?: string;
            amount?: number;
            method?: string;
            error_description?: string;
            notes?: Record<string, unknown>;
          };
        };
        refund?: {
          entity?: {
            id?: string;
            payment_id?: string;
            amount?: number;
            status?: string;
            notes?: Record<string, unknown>;
          };
        };
      };
    };

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const paymentEntity = event.payload?.payment?.entity;
      const refundEntity = event.payload?.refund?.entity;
      let instituteId =
        (typeof paymentEntity?.notes?.institute_id === 'string' && uuidSchema.safeParse(paymentEntity.notes.institute_id).success
          ? paymentEntity.notes.institute_id
          : null) ||
        (typeof refundEntity?.notes?.institute_id === 'string' && uuidSchema.safeParse(refundEntity.notes.institute_id).success
          ? refundEntity.notes.institute_id
          : null);

      if (!instituteId && (paymentEntity?.order_id || paymentEntity?.id || refundEntity?.payment_id)) {
        const lookup = await client.query<{ institute_id: string | null }>(
          `SELECT public.fn_adm_webhook_lookup_institute($1::text, $2::text) AS institute_id`,
          [paymentEntity?.order_id || null, paymentEntity?.id || refundEntity?.payment_id || null],
        );
        instituteId = lookup.rows[0]?.institute_id ?? null;
      }

      if (!instituteId) {
        res.status(200).json({ success: true, ignored: true });
        return;
      }

      const gateway = await getActiveInstituteRazorpay(instituteId);
      if (!gateway?.webhook_secret) {
        res.status(400).json({ success: false, message: 'Webhook secret not configured for institute' });
        return;
      }

      const expectedSig = createHmac('sha256', gateway.webhook_secret).update(rawBody).digest();
      const receivedSig = Buffer.from(signature, 'hex');
      if (receivedSig.length !== expectedSig.length || !timingSafeEqual(expectedSig, receivedSig)) {
        res.status(400).json({ success: false, message: 'Invalid webhook signature' });
        return;
      }

      if (event.event === 'payment.captured' && paymentEntity?.order_id && paymentEntity?.id) {
        const capturedRes = await client.query<{ app_ids: string[] }>(
          `SELECT public.fn_adm_webhook_capture_payment($1::uuid, $2::text, $3::text, $4::jsonb, $5::text) AS app_ids`,
          [
            instituteId,
            paymentEntity.id,
            paymentEntity.method || 'razorpay',
            JSON.stringify({ webhook_event: 'payment.captured', razorpay_payment_id: paymentEntity.id }),
            paymentEntity.order_id,
          ],
        );
        const appIdsToSync = capturedRes.rows[0]?.app_ids ?? [];
        if (appIdsToSync.length > 0) {
          let syncClient: PoolClient | undefined;
          try {
            syncClient = await pool.connect();
            await syncClient.query('BEGIN');
            for (const appId of appIdsToSync) {
              await recalculateApplicationPaymentStatus(syncClient, instituteId, appId);
              const appRow = await syncClient.query<{ status: string | null }>(
                `SELECT public.fn_adm_get_application_status($1::uuid, $2::uuid) AS status`,
                [appId, instituteId],
              );
              const appStatus = (appRow.rows[0]?.status || '').toLowerCase();
              if (appRow.rows[0]?.status && !['rejected', 'withdrawn'].includes(appStatus)) {
                await ensureStudentCreatedFromApplication(syncClient, instituteId, appId);
              }
            }
            await syncClient.query('COMMIT');
          } catch (syncErr) {
            await syncClient?.query('ROLLBACK').catch(() => undefined);
            logger.warn({ syncErr, instituteId }, 'Webhook student sync note');
          } finally {
            syncClient?.release();
          }
        }
      } else if (event.event === 'payment.failed' && paymentEntity?.order_id) {
        await client.query(
          `SELECT public.fn_adm_webhook_fail_payment($1::uuid, $2::text, $3::jsonb, $4::text)`,
          [
            instituteId,
            paymentEntity.error_description || 'Payment failed at gateway',
            JSON.stringify({ webhook_event: 'payment.failed' }),
            paymentEntity.order_id,
          ],
        );
      } else if (event.event === 'refund.processed' && refundEntity?.id && refundEntity?.payment_id) {
        const refundAmount = Number(((refundEntity.amount ?? 0) / 100).toFixed(2));
        if (refundAmount > 0) {
          const refundAppRes = await client.query<{ application_id: string | null }>(
            `SELECT public.fn_adm_webhook_process_refund($1::uuid, $2::text, $3::text, $4::numeric, $5::jsonb) AS application_id`,
            [
              instituteId,
              refundEntity.payment_id,
              refundEntity.id,
              refundAmount,
              JSON.stringify(refundEntity),
            ],
          );
          const applicationId = refundAppRes.rows[0]?.application_id;
          if (applicationId) {
            await recalculateApplicationPaymentStatus(client, instituteId, applicationId, {
              reason: 'Synced via Razorpay refund webhook',
            });
          }
        }
      }

      res.status(200).json({ success: true });
    } catch (error: unknown) {
      logger.error({ error }, 'Razorpay webhook processing failed');
      res.status(500).json({ success: false, message: 'Webhook processing error' });
    } finally {
      client?.release();
    }
  },

  getNextRollNumber: async (req: Request, res: Response): Promise<void> => {
    const user = req.user as { institute_id?: unknown } | undefined;
    const instituteId = user?.institute_id;
    if (typeof instituteId !== 'string' || !uuidSchema.safeParse(instituteId).success) {
      res.status(instituteId ? 403 : 401).json({
        success: false,
        message: 'A valid institution session is required',
      });
      return;
    }

    const rawCourseId = typeof req.query.course_id === 'string' ? req.query.course_id.trim() : '';
    const courseId = rawCourseId && uuidSchema.safeParse(rawCourseId).success ? rawCourseId : null;

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const instituteConfig = await getInstituteConfig(client, instituteId);
      const rollNumber = await generateNextRollNumber(
        client,
        instituteId,
        instituteConfig.academic_year.auto_roll_no_prefix,
        courseId,
      );
      res.status(200).json({ success: true, data: { roll_number: rollNumber } });
    } catch (error: unknown) {
      logger.error({ err: error, instituteId, courseId }, 'Failed to generate next roll number');
      res.status(500).json({ success: false, message: 'Unable to generate roll number' });
    } finally {
      client?.release();
    }
  },

  uploadDocument: async (req: Request, res: Response): Promise<void> => {
    const user = req.user as { institute_id?: unknown } | undefined;
    const instituteId = user?.institute_id;
    if (typeof instituteId !== 'string' || !uuidSchema.safeParse(instituteId).success) {
      res.status(instituteId ? 403 : 401).json({
        success: false,
        message: 'A valid institution session is required',
      });
      return;
    }

    const parsedId = uuidSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      res.status(400).json({ success: false, message: 'Invalid application ID' });
      return;
    }

    if (!req.file) {
      res.status(400).json({ success: false, message: 'No document file uploaded' });
      return;
    }

    const documentTypeRaw =
      typeof req.body?.document_type === 'string' && req.body.document_type.trim()
        ? req.body.document_type.trim().slice(0, 80)
        : 'other_document';
    const safeDocType =
      documentTypeRaw
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '_')
        .replace(/^_+|_+$/g, '') || 'other_document';
    const fileName =
      typeof req.body?.title === 'string' && req.body.title.trim()
        ? req.body.title.trim().slice(0, 180)
        : req.file.originalname;
    const targetDir = path.resolve(process.cwd(), 'uploads', 'admission_documents', safeDocType);
    const targetPath = path.resolve(targetDir, req.file.filename);
    const storageKey = `/uploads/admission_documents/${safeDocType}/${req.file.filename}`;

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const prepRes = await client.query<{ status: string }>(
        `SELECT public.fn_adm_prepare_upload_document($1::uuid, $2::uuid, $3::text, $4::text) AS status`,
        [instituteId, parsedId.data, safeDocType, fileName],
      );
      const status = prepRes.rows[0]?.status;
      if (status === 'not_found') {
        await client.query('ROLLBACK');
        await unlink(req.file.path).catch(() => undefined);
        res.status(404).json({ success: false, message: 'Admission application not found' });
        return;
      }
      if (status === 'duplicate_type') {
        await client.query('ROLLBACK');
        await unlink(req.file.path).catch(() => undefined);
        res.status(409).json({
          success: false,
          message: 'A document for this document type is already uploaded.',
        });
        return;
      }
      if (status === 'duplicate_file') {
        await client.query('ROLLBACK');
        await unlink(req.file.path).catch(() => undefined);
        res.status(409).json({
          success: false,
          message: 'A document with this file name is already uploaded.',
        });
        return;
      }

      await mkdir(targetDir, { recursive: true });
      await rename(req.file.path, targetPath);

      const inserted = await client.query<{ doc: unknown }>(
        `SELECT public.fn_adm_insert_uploaded_document($1::uuid, $2::uuid, $3::text, $4::text, $5::text) AS doc`,
        [instituteId, parsedId.data, fileName, storageKey, req.file.mimetype || null],
      );
      await client.query('COMMIT');

      res.status(201).json({
        success: true,
        message: 'Document uploaded successfully',
        data: inserted.rows[0]?.doc,
      });
    } catch (error: unknown) {
      await client?.query('ROLLBACK').catch(() => undefined);
      await unlink(req.file.path).catch(() => undefined);
      await unlink(targetPath).catch(() => undefined);
      logger.error({ err: error, instituteId, applicationId: parsedId.data }, 'Failed to upload admission document');
      res.status(500).json({ success: false, message: 'Unable to upload admission document' });
    } finally {
      client?.release();
    }
  },
};

export default admissionService;
