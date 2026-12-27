import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Request, Response } from 'express';
import type { PoolClient } from 'pg';
import pino from 'pino';
import pool from '@src/db/db';
import { getJwtSecret } from '@src/passport/passport';
import { getActiveInstituteRazorpay } from '@src/services/paymentGatewayService';
import { getInstituteConfig } from '@src/services/instituteConfigHelper';
import { ensureStudentCreatedFromApplication } from '@src/services/admissionService';
import {
  createPaymentRecord,
  generateNextReceiptNumber,
  formatDateIso,
  getApplicationFeeSummary,
  type InstallmentCadence,
  recalculateApplicationPaymentStatus,
  roundMoney,
  upsertStudentFeePlanAndInstallments,
  validateApplicationPayableBalance,
} from '@src/services/feeLedgerHelper';
import { createStudentAttendanceCardQrToken } from '@src/utils/studentAttendanceCardQr';
import type { StudentProfileInput } from '@src/schemas/studentProfileSchema';
import type {
  StudentOfflinePaymentInput,
  StudentPayLaterInput,
  StudentPaymentPlanInput,
} from '@src/schemas/studentPaymentSchema';
import { studentLeaveRequestSchema } from '@src/schemas/studentLeaveSchema';
import type { StudentIdentityContext, StudentLoginRow } from '@src/interfaces/studentInterface';

const logger = pino();
const documentExtensions: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'application/pdf': 'pdf',
};
const managedDocumentTypes = new Set(['student_photo', 'identity_proof', 'academic_record', 'other_document']);
const maxOfflinePaymentProofBytes = 5 * 1024 * 1024;

const isValidCalendarDate = (value: string) => {
  const parsedDate = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsedDate.getTime()) && parsedDate.toISOString().slice(0, 10) === value;
};

const getInstallmentPlanError = (
  configValue: unknown,
  plan: StudentPaymentPlanInput,
): string | null => {
  if (plan.payment_option !== 'installments') return null;

  const config =
    configValue && typeof configValue === 'object'
      ? (configValue as {
          allow_installments?: unknown;
          allowed_cadences?: unknown;
          installment_counts_by_cadence?: unknown;
        })
      : null;
  const cadence = plan.installment_cadence.toLowerCase();
  const configuredCadences = Array.isArray(config?.allowed_cadences)
    ? config.allowed_cadences
        .filter((value): value is string => typeof value === 'string')
        .map((value) => value.toLowerCase())
    : config
      ? []
      : ['monthly'];
  const countsByCadence =
    config?.installment_counts_by_cadence && typeof config.installment_counts_by_cadence === 'object'
      ? (config.installment_counts_by_cadence as Record<string, unknown>)
      : null;
  const configuredCounts = countsByCadence?.[cadence];
  const allowedCounts = Array.isArray(configuredCounts)
    ? configuredCounts.filter((value): value is number => typeof value === 'number')
    : config
      ? []
      : [3, 6, 12];

  if (config?.allow_installments === false) {
    return 'Installment payments are not available for this course.';
  }
  if (!configuredCadences.includes(cadence) || !allowedCounts.includes(plan.installment_count)) {
    return 'Choose an installment plan configured for your course.';
  }
  return null;
};

const prepareStudentInstallmentPlan = async (
  client: PoolClient,
  instituteId: string,
  application: {
    application_id: string;
    student_id?: string | null;
    course_id: string | null;
    course_installment_config: unknown;
  },
  plan: StudentPaymentPlanInput,
): Promise<{ summary?: Awaited<ReturnType<typeof getApplicationFeeSummary>>; error?: string } | null> => {
  if (plan.payment_option !== 'installments') return null;
  const planError = getInstallmentPlanError(application.course_installment_config, plan);
  if (planError) return { error: planError };
  const instituteConfig = await getInstituteConfig(client, instituteId);
  if (!instituteConfig.fee_settings.allow_installments) {
    return { error: 'Installment payments are disabled by your institute.' };
  }

  const currentSummary = await getApplicationFeeSummary(client, instituteId, application.application_id);
  if (!currentSummary) return { error: 'Unable to load your course fee schedule.' };
  const matchesCurrentPlan =
    currentSummary.cadence.toLowerCase() === plan.installment_cadence.toLowerCase() &&
    currentSummary.installment_count === plan.installment_count &&
    currentSummary.installments.length > 0;
  if (currentSummary.net_paid > 0.005 && !matchesCurrentPlan) {
    return { error: 'The installment schedule cannot be changed after a payment has been made.' };
  }

  if (!matchesCurrentPlan) {
    await upsertStudentFeePlanAndInstallments(client, instituteId, {
      applicationId: application.application_id,
      studentId: application.student_id ?? null,
      courseId: application.course_id,
      cadence: plan.installment_cadence as InstallmentCadence,
      installmentCount: plan.installment_count,
      firstDueDate: formatDateIso(new Date()),
    });
    const updatedSummary = await getApplicationFeeSummary(client, instituteId, application.application_id);
    if (!updatedSummary) return { error: 'Unable to create your course installment schedule.' };
    return { summary: updatedSummary };
  }

  return { summary: currentSummary };
};

const validateOfflinePaymentProof = (proof: StudentOfflinePaymentInput['offline_payment_proof']): void => {
  if (!proof) return;
  const bytes = Buffer.from(proof.content_base64, 'base64');
  if (
    bytes.length === 0 ||
    bytes.length > maxOfflinePaymentProofBytes ||
    bytes.toString('base64') !== proof.content_base64
  ) {
    throw new Error('Payment proof must be a valid file no larger than 5 MB.');
  }
  const hasValidSignature =
    proof.mime_type === 'image/jpeg'
      ? bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
      : proof.mime_type === 'image/png'
        ? bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
        : bytes.subarray(0, 5).toString('ascii') === '%PDF-';
  if (!hasValidSignature) {
    throw new Error('Payment proof file contents do not match the selected file type.');
  }
};

const getUploadPath = (storageKey: string, applicationNo: string): string | null => {
  const segments = storageKey.split('/');
  const [root, storedApplicationNo, documentType, fileName] = segments;
  if (
    root !== 'uploads' ||
    storedApplicationNo !== applicationNo ||
    segments.length !== 4 ||
    !managedDocumentTypes.has(documentType || '') ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|pdf)$/i.test(fileName || '')
  ) {
    return null;
  }
  const uploadsRoot = path.resolve(__dirname, '../../uploads');
  const filePath = path.resolve(uploadsRoot, ...segments.slice(1));
  const relativePath = path.relative(uploadsRoot, filePath);
  if (!relativePath || relativePath.startsWith(`..${path.sep}`) || path.isAbsolute(relativePath)) return null;
  return filePath;
};

const getStudentIdentity = (req: Request): StudentIdentityContext | null => {
  const user = req.user as
    | {
        id?: unknown;
        applicant_id?: unknown;
        application_id?: unknown;
        institute_id?: unknown;
        user_type?: unknown;
        role_name?: unknown;
      }
    | undefined;
  const applicantId = typeof user?.applicant_id === 'string' ? user.applicant_id : user?.id;
  if (
    (user?.user_type !== 'student' && user?.role_name !== 'student') ||
    typeof applicantId !== 'string' ||
    typeof user?.institute_id !== 'string'
  ) {
    return null;
  }
  return {
    applicantId,
    instituteId: user.institute_id,
    applicationId: typeof user.application_id === 'string' ? user.application_id : null,
  };
};

const getStudentProfile = async (
  applicantId: string,
  instituteId: string,
  applicationId: string | null,
) => {
  let client: PoolClient | undefined;
  try {
    client = await pool.connect();
    const res = await client.query<{
      data: {
        application: Record<string, any>;
        courses: unknown[];
        branches: unknown[];
        batches: unknown[];
        documents: unknown[];
        fees: unknown[];
        payments: unknown[];
        refunds: unknown[];
      } | null;
    }>(
      `SELECT public.fn_stu_auth_get_profile_context($1::uuid, $2::uuid, $3::uuid) AS data`,
      [applicantId, instituteId, applicationId],
    );
    const context = res.rows[0]?.data;
    if (!context?.application) return null;

    const row = context.application;
    const answers = row.answers && typeof row.answers === 'object' ? (row.answers as Record<string, unknown>) : {};
    const savedMode = String(answers.mode || 'offline').toLowerCase();
    const mode =
      savedMode.includes('online') && savedMode.includes('offline')
        ? 'hybrid'
        : savedMode.includes('online')
          ? 'online'
          : savedMode.includes('hybrid')
            ? 'hybrid'
            : 'offline';

    let razorpayAvailable = false;
    try {
      razorpayAvailable = Boolean(await getActiveInstituteRazorpay(row.institute_id));
    } catch (error: unknown) {
      logger.warn({ error, instituteId: row.institute_id }, 'Could not check student payment gateway availability');
    }
    const feeSummary = await getApplicationFeeSummary(client, row.institute_id, row.application_id);
    const instituteConfig = await getInstituteConfig(client, row.institute_id);
    const courseInstallmentConfig =
      row.course_installment_config && typeof row.course_installment_config === 'object'
        ? {
            ...(row.course_installment_config as Record<string, unknown>),
            allow_installments:
              (row.course_installment_config as { allow_installments?: unknown }).allow_installments !== false &&
              instituteConfig.fee_settings.allow_installments,
          }
        : null;

    return {
      student: {
        name: row.student_name,
        email: row.email,
        phone: row.phone,
        institute_name: row.institute_name,
        application_id: row.application_id,
        application_no: row.application_no,
        application_status: row.application_status,
        academic_year: row.academic_year || answers.academic_year || '',
        admission_date: row.admission_date || answers.admission_date || '',
        roll_number: row.roll_number || answers.roll_number || '',
        blood_group: row.blood_group || answers.blood_group || '',
        religion: row.religion || answers.religion || '',
        category: row.category || answers.category || '',
        caste: row.caste || answers.caste || '',
        mother_tongue: row.mother_tongue || answers.mother_tongue || '',
        languages_known: row.languages_known || answers.languages_known || '',
        date_of_birth: row.date_of_birth,
        gender: row.gender,
        course_id: row.course_id,
        course_name: row.course_name,
        branch_id: row.branch_id,
        branch_name: row.branch_name,
        batch_id: row.batch_id,
        batch_name: row.batch_name,
        guardian_name: row.guardian_name,
        guardian_phone: row.guardian_phone,
        guardian_email: row.guardian_email,
        guardian_relationship: answers.guardian_relationship || '',
        guardian_occupation: answers.guardian_occupation || '',
        father_name: answers.father_name || '',
        mother_name: answers.mother_name || '',
        permanent_address: answers.permanent_address || '',
        academic_records: Array.isArray(answers.academic_records) ? answers.academic_records : [],
        mode,
        address: answers.address || '',
        city: answers.city || '',
        state: answers.state || '',
        pincode: answers.pincode || '',
        previous_school: answers.previous_school || '',
        previous_marks: answers.previous_marks || '',
        remarks: answers.remarks || '',
        withdrawal_requested: Boolean(answers.withdrawal_requested),
        withdrawal_reason: typeof answers.withdrawal_reason === 'string' ? answers.withdrawal_reason : '',
        withdrawal_requested_at:
          typeof answers.withdrawal_requested_at === 'string' ? answers.withdrawal_requested_at : null,
      },
      courses: context.courses ?? [],
      branches: context.branches ?? [],
      batches: context.batches ?? [],
      documents: context.documents ?? [],
      fees: context.fees ?? [],
      payments: context.payments ?? [],
      refunds: context.refunds ?? [],
      fee_summary: feeSummary,
      course_installment_config: courseInstallmentConfig,
      payment_method_settings: instituteConfig.payment_method_settings,
      payment_gateway_available: razorpayAvailable,
      declaration_accepted: Boolean(row.declaration_accepted),
    };
  } finally {
    client?.release();
  }
};

const studentAuthService = {
  login: async (req: Request, res: Response): Promise<void> => {
    const { email, password, slug } = req.body as { email: string; password: string; slug: string };
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const result = await client.query<{
        data: { student: StudentLoginRow; portal_student_status: string } | null;
      }>(`SELECT public.fn_stu_auth_login_lookup($1::text, $2::text) AS data`, [slug, email]);
      const lookup = result.rows[0]?.data;
      const student = lookup?.student;
      if (!student?.password_hash || !(await bcrypt.compare(password, student.password_hash))) {
        res.status(401).json({ success: false, message: 'Invalid email or password' });
        return;
      }

      const instituteConfig = await getInstituteConfig(client, student.institute_id);
      if (!instituteConfig.system_wide_settings.enable_student_portal) {
        res.status(403).json({
          success: false,
          message: 'Student Portal login is currently disabled by your institution.',
        });
        return;
      }

      const portalStudentStatus = (lookup?.portal_student_status || '').toLowerCase();
      if (portalStudentStatus === 'inactive') {
        res.status(403).json({
          success: false,
          message: 'Your student account is currently Inactive. Please contact your institution.',
        });
        return;
      }
      if (portalStudentStatus === 'discontinued') {
        res.status(403).json({
          success: false,
          message: 'Your student enrollment has been Discontinued. Please contact administration.',
        });
        return;
      }

      const token = jwt.sign(
        {
          id: student.applicant_id,
          applicant_id: student.applicant_id,
          application_id: student.application_id,
          email: student.email,
          name: student.student_name,
          role_name: 'student',
          user_type: 'student',
          institute_id: student.institute_id,
          institute_slug: student.institute_slug,
          institute_name: student.institute_name,
        },
        await getJwtSecret(),
        { expiresIn: '24h' },
      );
      res.json({
        success: true,
        message: 'Student login successful',
        token,
        student: {
          name: student.student_name,
          email: student.email,
          phone: student.phone,
          application_id: student.application_id,
          institute_name: student.institute_name,
          institute_slug: student.institute_slug,
          logo_url: student.institute_logo_url,
          branding_name: student.branding_name?.trim() || student.institute_name,
          favicon_url: student.favicon_url,
          application_no: student.application_no,
          application_status: student.application_status,
          course_name: student.course_name,
          branch_name: student.branch_name,
          batch_name: student.batch_name,
        },
      });
    } catch (error: unknown) {
      logger.error({ error, slug }, 'Student login failed');
      res.status(500).json({ success: false, message: 'Unable to sign in right now' });
    } finally {
      client?.release();
    }
  },

  getProfile: async (req: Request, res: Response): Promise<void> => {
    const identity = getStudentIdentity(req);
    if (!identity) {
      res.status(403).json({ success: false, message: 'A student session is required' });
      return;
    }
    try {
      const data = await getStudentProfile(identity.applicantId, identity.instituteId, identity.applicationId);
      if (!data) {
        res.status(404).json({ success: false, message: 'Student admission profile was not found' });
        return;
      }
      res.json({ success: true, data });
    } catch (error: unknown) {
      logger.error({ error, applicantId: identity.applicantId }, 'Could not load student profile');
      res.status(500).json({ success: false, message: 'Unable to load your profile right now' });
    } finally {
      // Request handled
    }
  },

  getAttendanceQrToken: async (req: Request, res: Response): Promise<void> => {
    const identity = getStudentIdentity(req);
    if (!identity) {
      res.status(403).json({ success: false, message: 'A student session is required' });
      return;
    }
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const result = await client.query<{ student_id: string | null }>(
        `SELECT public.fn_stu_auth_get_active_student_id($1::uuid, $2::uuid, $3::uuid) AS student_id`,
        [identity.instituteId, identity.applicantId, identity.applicationId],
      );
      const studentId = result.rows[0]?.student_id;
      if (!studentId) {
        res.status(404).json({ success: false, message: 'Your active student record was not found' });
        return;
      }
      const token = await createStudentAttendanceCardQrToken(identity.instituteId, studentId);
      res.status(200).json({
        success: true,
        data: { token },
      });
    } catch (error: unknown) {
      logger.error({ error, applicantId: identity.applicantId }, 'Could not issue student attendance QR token');
      res.status(500).json({ success: false, message: 'Unable to create your attendance QR code' });
    } finally {
      client?.release();
    }
  },

  getAttendance: async (req: Request, res: Response): Promise<void> => {
    const identity = getStudentIdentity(req);
    if (!identity) {
      res.status(403).json({ success: false, message: 'A student session is required' });
      return;
    }
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const result = await client.query<{
        data: {
          attendance: Array<{ status?: string }>;
          daily_attendance: Record<string, unknown> | null;
        };
      }>(
        `SELECT public.fn_stu_auth_get_attendance($1::uuid, $2::uuid, $3::uuid) AS data`,
        [identity.instituteId, identity.applicantId, identity.applicationId],
      );
      const attendance = result.rows[0]?.data?.attendance ?? [];
      const dailyAttendance = result.rows[0]?.data?.daily_attendance ?? null;
      const total = attendance.length;
      const attended = attendance.filter((entry) => entry.status === 'present' || entry.status === 'late').length;
      res.status(200).json({
        success: true,
        data: {
          attendance,
          daily_attendance: dailyAttendance,
          summary: {
            total,
            present: attendance.filter((entry) => entry.status === 'present').length,
            absent: attendance.filter((entry) => entry.status === 'absent').length,
            late: attendance.filter((entry) => entry.status === 'late').length,
            leave: attendance.filter((entry) => entry.status === 'leave').length,
            excused: attendance.filter((entry) => entry.status === 'excused').length,
            attendance_percentage: total === 0 ? 0 : Math.round((attended / total) * 100),
          },
        },
      });
    } catch (error: unknown) {
      logger.error({ error, applicantId: identity.applicantId }, 'Could not load student attendance');
      res.status(500).json({ success: false, message: 'Unable to load your attendance right now' });
    } finally {
      client?.release();
    }
  },

  getTimetable: async (req: Request, res: Response): Promise<void> => {
    const identity = getStudentIdentity(req);
    if (!identity) {
      res.status(403).json({ success: false, message: 'A student session is required' });
      return;
    }
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const result = await client.query<{ data: unknown[] }>(
        `SELECT public.fn_stu_auth_get_timetable($1::uuid, $2::uuid, $3::uuid) AS data`,
        [identity.instituteId, identity.applicantId, identity.applicationId],
      );
      res.status(200).json({ success: true, data: result.rows[0]?.data ?? [] });
    } catch (error: unknown) {
      logger.error({ error, applicantId: identity.applicantId }, 'Could not load student timetable');
      res.status(500).json({ success: false, message: 'Unable to load your lecture schedule' });
    } finally {
      client?.release();
    }
  },

  getCalendar: async (req: Request, res: Response): Promise<void> => {
    const identity = getStudentIdentity(req);
    if (!identity) {
      res.status(403).json({ success: false, message: 'A student session is required' });
      return;
    }
    const parsedYear = z.coerce.number().int().min(1900).max(9998).safeParse(
      req.query.year ?? new Date().getFullYear(),
    );
    if (!parsedYear.success) {
      res.status(400).json({ success: false, message: 'Invalid calendar year' });
      return;
    }
    const yearStart = `${parsedYear.data}-01-01`;
    const nextYearStart = `${parsedYear.data + 1}-01-01`;
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const calendarRes = await client.query<{
        data: { holidays: unknown[]; leaves: unknown[]; leave_types: unknown[] };
      }>(
        `SELECT public.fn_stu_auth_get_calendar($1::uuid, $2::uuid, $3::uuid, $4::date, $5::date) AS data`,
        [identity.instituteId, identity.applicantId, identity.applicationId, yearStart, nextYearStart],
      );
      const payload = calendarRes.rows[0]?.data;
      res.status(200).json({
        success: true,
        data: {
          year: parsedYear.data,
          holidays: payload?.holidays ?? [],
          leaves: payload?.leaves ?? [],
          leave_types: payload?.leave_types ?? [],
        },
      });
    } catch (error: unknown) {
      logger.error({ error, applicantId: identity.applicantId }, 'Could not load student leave and holiday calendar');
      res.status(500).json({ success: false, message: 'Unable to load your leave and holiday calendar' });
    } finally {
      client?.release();
    }
  },

  submitLeaveRequest: async (req: Request, res: Response): Promise<void> => {
    const identity = getStudentIdentity(req);
    if (!identity) {
      res.status(403).json({ success: false, message: 'A student session is required' });
      return;
    }
    const parsed = studentLeaveRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, message: parsed.error.issues[0]?.message || 'Invalid leave request' });
      return;
    }
    if (!isValidCalendarDate(parsed.data.start_date) || !isValidCalendarDate(parsed.data.end_date)) {
      res.status(400).json({ success: false, message: 'Enter valid leave dates' });
      return;
    }
    if (parsed.data.end_date < parsed.data.start_date) {
      res.status(400).json({ success: false, message: 'End date cannot be before start date' });
      return;
    }
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const result = await client.query<{
        data: { status: string; record?: unknown };
      }>(
        `SELECT public.fn_stu_auth_submit_leave(
           $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::date, $6::date, $7::text
         ) AS data`,
        [
          identity.instituteId,
          identity.applicantId,
          identity.applicationId,
          parsed.data.leave_type_id,
          parsed.data.start_date,
          parsed.data.end_date,
          parsed.data.reason,
        ],
      );
      const outcome = result.rows[0]?.data;
      if (outcome?.status === 'past_date') {
        res.status(400).json({ success: false, message: 'Leave cannot start on a past date.' });
        return;
      }
      if (outcome?.status === 'no_student') {
        res.status(404).json({ success: false, message: 'Your active student profile was not found' });
        return;
      }
      if (outcome?.status !== 'ok' || !outcome.record) {
        res.status(400).json({ success: false, message: 'Selected leave type is unavailable' });
        return;
      }
      res.status(201).json({ success: true, data: outcome.record, message: 'Leave request submitted.' });
    } catch (error: unknown) {
      logger.error({ error, applicantId: identity.applicantId }, 'Could not submit student leave request');
      res.status(500).json({ success: false, message: 'Unable to submit your leave request' });
    } finally {
      client?.release();
    }
  },

  getEnrolledCourses: async (req: Request, res: Response): Promise<void> => {
    const identity = getStudentIdentity(req);
    if (!identity) {
      res.status(403).json({ success: false, message: 'A student session is required' });
      return;
    }
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const result = await client.query<{
        data: { courses: Array<Record<string, any>>; materials: Array<Record<string, any>> };
      }>(
        `SELECT public.fn_stu_auth_get_enrolled_courses($1::uuid, $2::uuid) AS data`,
        [identity.applicantId, identity.instituteId],
      );
      const courses = result.rows[0]?.data?.courses ?? [];
      if (courses.length === 0) {
        res.status(403).json({
          success: false,
          message: 'Enrolled course details are available after your application is approved.',
        });
        return;
      }

      const materialsByCourse: Record<string, Array<Record<string, any>>> = {};
      for (const mat of result.rows[0]?.data?.materials ?? []) {
        const cid = String(mat.course_id);
        if (!materialsByCourse[cid]) materialsByCourse[cid] = [];
        materialsByCourse[cid]!.push(mat);
      }

      const enriched = courses.map((row) => ({
        ...row,
        uploaded_materials: (materialsByCourse[String(row.course_id)] || []).filter(
          (m) => !m.batch_id || !row.batch_id || m.batch_id === row.batch_id,
        ),
      }));

      res.json({ success: true, data: enriched });
    } catch (error: unknown) {
      logger.error({ error, applicantId: identity.applicantId }, 'Could not load enrolled courses');
      res.status(500).json({ success: false, message: 'Unable to load your enrolled course details' });
    } finally {
      client?.release();
    }
  },

  removeDocument: async (req: Request, res: Response): Promise<void> => {
    const identity = getStudentIdentity(req);
    const documentType = req.params.documentType;
    if (!identity || typeof documentType !== 'string' || !managedDocumentTypes.has(documentType)) {
      res.status(identity ? 400 : 403).json({ success: false, message: 'Invalid document type or student session' });
      return;
    }
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const removedRes = await client.query<{
        data: {
          found: boolean;
          application_id?: string;
          application_no?: string;
          storage_keys?: string[];
        };
      }>(
        `SELECT public.fn_stu_auth_remove_document($1::uuid, $2::uuid, $3::uuid, $4::text) AS data`,
        [identity.applicantId, identity.instituteId, identity.applicationId, documentType],
      );
      const removedData = removedRes.rows[0]?.data;
      if (!removedData?.found || !removedData.application_id || !removedData.application_no) {
        await client.query('ROLLBACK');
        res.status(404).json({ success: false, message: 'Student admission profile was not found' });
        return;
      }
      await client.query('COMMIT');
      const appNo = removedData.application_no;
      const paths = (removedData.storage_keys ?? [])
        .map((key) => getUploadPath(key, appNo))
        .filter((value): value is string => Boolean(value));
      await Promise.all(
        paths.map((filePath) =>
          unlink(filePath).catch((error) => {
            logger.warn({ error, filePath }, 'Could not remove uploaded student document file');
          }),
        ),
      );
      const profile = await getStudentProfile(
        identity.applicantId,
        identity.instituteId,
        removedData.application_id,
      );
      res.json({ success: true, message: 'Document removed successfully', data: profile });
    } catch (error: unknown) {
      await client?.query('ROLLBACK').catch(() => undefined);
      logger.error({ error, applicantId: identity.applicantId, documentType }, 'Could not remove student document');
      res.status(500).json({ success: false, message: 'Unable to remove the document right now' });
    } finally {
      client?.release();
    }
  },

  updateProfile: async (req: Request, res: Response): Promise<void> => {
    const identity = getStudentIdentity(req);
    if (!identity) {
      res.status(403).json({ success: false, message: 'A student session is required' });
      return;
    }

    const data = req.body as StudentProfileInput;
    let client: PoolClient | undefined;
    const savedFilePaths: string[] = [];
    const oldFilePaths: string[] = [];
    let transactionCommitted = false;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const application = await client.query<{ id: string; application_no: string }>(
        `SELECT * FROM public.fn_stu_auth_lock_application($1::uuid, $2::uuid, $3::uuid)`,
        [identity.applicantId, identity.instituteId, identity.applicationId],
      );
      const lockedApp = application.rows[0];
      if (!lockedApp) {
        await client.query('ROLLBACK');
        res.status(404).json({ success: false, message: 'Student admission profile was not found' });
        return;
      }

      const answersPatch = JSON.stringify({
        student_phone: data.phone,
        address: data.address,
        city: data.city,
        state: data.state,
        pincode: data.pincode,
        previous_school: data.previous_school,
        previous_marks: data.previous_marks,
        remarks: data.remarks,
        guardian_relationship: data.guardian_relationship,
        guardian_occupation: data.guardian_occupation,
        father_name: data.father_name,
        mother_name: data.mother_name,
        permanent_address: data.permanent_address,
        academic_records: data.academic_records,
      });

      await client.query(
        `SELECT public.fn_stu_auth_update_profile_base(
           $1::uuid, $2::uuid, $3::uuid, $4::text, $5::text, $6::date, $7::text,
           $8::text, $9::text, $10::text, $11::text, $12::text, $13::text, $14::text,
           $15::text, $16::text, $17::text, $18::jsonb
         )`,
        [
          identity.instituteId,
          identity.applicantId,
          lockedApp.id,
          data.student_name,
          data.phone,
          data.date_of_birth,
          data.gender,
          data.guardian_name,
          data.guardian_phone,
          data.guardian_email,
          data.academic_year,
          data.blood_group,
          data.religion,
          data.category,
          data.caste,
          data.mother_tongue,
          data.languages_known,
          answersPatch,
        ],
      );

      for (const document of data.documents || []) {
        const storagePrefix = `uploads/${lockedApp.application_no}/${document.document_type}/%`;
        const oldDocsRes = await client.query<{ keys: string[] }>(
          `SELECT public.fn_stu_auth_prepare_replace_document($1::uuid, $2::text) AS keys`,
          [lockedApp.id, storagePrefix],
        );
        for (const existingKey of oldDocsRes.rows[0]?.keys ?? []) {
          const oldPath = getUploadPath(existingKey, lockedApp.application_no);
          if (oldPath) oldFilePaths.push(oldPath);
        }

        const extension = documentExtensions[document.mime_type];
        const generatedFileName = `${randomUUID()}.${extension}`;
        const storageKey = path.posix.join(
          'uploads',
          lockedApp.application_no,
          document.document_type,
          generatedFileName,
        );
        const filePath = path.resolve(
          __dirname,
          '../../uploads',
          lockedApp.application_no,
          document.document_type,
          generatedFileName,
        );
        await mkdir(path.dirname(filePath), { recursive: true });
        await writeFile(filePath, Buffer.from(document.content_base64, 'base64'), { flag: 'wx' });
        savedFilePaths.push(filePath);
        await client.query(
          `SELECT public.fn_stu_auth_insert_document($1::uuid, $2::uuid, $3::text, $4::text, $5::text)`,
          [identity.instituteId, lockedApp.id, document.name, storageKey, document.mime_type],
        );
      }
      if ((data.documents || []).length > 0) {
        await client.query(
          `SELECT public.fn_stu_auth_log_doc_upload_history($1::uuid, $2::uuid)`,
          [identity.instituteId, lockedApp.id],
        );
      }
      await client.query('COMMIT');
      transactionCommitted = true;
      await Promise.all(oldFilePaths.map((filePath) => unlink(filePath).catch(() => undefined)));
      const profile = await getStudentProfile(identity.applicantId, identity.instituteId, lockedApp.id);
      res.json({ success: true, message: 'Profile updated successfully', data: profile });
    } catch (error: unknown) {
      if (!transactionCommitted) {
        await client?.query('ROLLBACK').catch(() => undefined);
        await Promise.all(savedFilePaths.map((filePath) => unlink(filePath).catch(() => undefined)));
      }
      logger.error({ error, applicantId: identity.applicantId }, 'Could not update student profile');
      const databaseError = error as { code?: string };
      if (databaseError.code === '23505') {
        res.status(409).json({ success: false, message: 'That email address is already used by another account' });
        return;
      }
      res.status(500).json({ success: false, message: 'Unable to save your profile right now' });
    } finally {
      client?.release();
    }
  },

  createPaymentOrder: async (req: Request, res: Response): Promise<void> => {
    const identity = getStudentIdentity(req);
    if (!identity) {
      res.status(403).json({ success: false, message: 'A student session is required' });
      return;
    }

    let gateway: Awaited<ReturnType<typeof getActiveInstituteRazorpay>>;
    try {
      gateway = await getActiveInstituteRazorpay(identity.instituteId);
    } catch (error: unknown) {
      logger.error({ error, applicantId: identity.applicantId }, 'Could not load student payment gateway');
      res.status(500).json({ success: false, message: 'Unable to load the payment gateway right now' });
      return;
    } finally {
      // Gateway lookup finished
    }
    if (!gateway) {
      res.status(400).json({
        success: false,
        message: 'Online payments are not currently available. Please use the offline payment option.',
      });
      return;
    }

    const plan = req.body as StudentPaymentPlanInput;
    let client: PoolClient | undefined;
    let reservedPaymentId: string | null = null;
    let paymentContext: {
      applicationId: string;
      applicationNo: string;
      courseName: string | null;
      instituteName: string;
      studentName: string;
      email: string;
      phone: string | null;
    } | null = null;
    let orderAmount = 0;

    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const lockRes = await client.query<{
        data: { status: string; application?: Record<string, any> };
      }>(
        `SELECT public.fn_stu_auth_lock_payment_application($1::uuid, $2::uuid, $3::uuid, 'create_order') AS data`,
        [identity.applicantId, identity.instituteId, identity.applicationId],
      );
      const lockData = lockRes.rows[0]?.data;
      if (!lockData || lockData.status === 'not_found' || !lockData.application) {
        await client.query('ROLLBACK');
        res.status(404).json({ success: false, message: 'Student admission profile was not found' });
        return;
      }
      if (lockData.status === 'closed') {
        await client.query('ROLLBACK');
        res.status(400).json({
          success: false,
          message: 'Fee payments are disabled because this admission is cancelled or rejected.',
        });
        return;
      }
      if (lockData.status === 'pending_online') {
        await client.query('ROLLBACK');
        res.status(409).json({
          success: false,
          message: 'A payment is already in progress. Finish or cancel it before starting another.',
        });
        return;
      }
      if (lockData.status === 'pending_offline') {
        await client.query('ROLLBACK');
        res.status(409).json({
          success: false,
          message:
            'Your offline payment details are awaiting institute confirmation. Contact the institute before starting another payment.',
        });
        return;
      }

      const application = lockData.application as {
        application_id: string;
        application_no: string;
        application_status: string;
        course_id: string | null;
        course_name: string | null;
        course_installment_config: unknown;
        institute_name: string;
        student_name: string;
        email: string;
        phone: string | null;
      };

      const preparedPlan = await prepareStudentInstallmentPlan(client, identity.instituteId, application, plan);
      if (preparedPlan?.error) {
        await client.query('ROLLBACK');
        res.status(400).json({ success: false, message: preparedPlan.error });
        return;
      }
      const feeSummary =
        preparedPlan?.summary ?? (await getApplicationFeeSummary(client, identity.instituteId, application.application_id));
      const balanceCheck = validateApplicationPayableBalance(feeSummary, application.application_status, 0.01, 'fee');
      if (!balanceCheck.ok) {
        await client.query('ROLLBACK');
        res.status(balanceCheck.status).json({ success: false, message: balanceCheck.message });
        return;
      }
      const outstanding = feeSummary!.balance_due;
      if (plan.payment_option === 'full') {
        orderAmount = outstanding;
      } else if (feeSummary!.installments && feeSummary!.installments.length > 0) {
        const nextUnpaid = feeSummary!.installments.find(
          (inst) => inst.status !== 'paid' && roundMoney(inst.amount - inst.paid_amount) > 0.005,
        );
        if (!nextUnpaid) {
          await client.query('ROLLBACK');
          res.status(400).json({ success: false, message: 'All installments for this course have already been paid.' });
          return;
        }
        orderAmount = Math.min(outstanding, roundMoney(nextUnpaid.amount - nextUnpaid.paid_amount));
      } else {
        orderAmount = Math.min(outstanding, Math.ceil((outstanding / plan.installment_count) * 100) / 100);
      }
      orderAmount = Number(orderAmount.toFixed(2));

      const reserved = await createPaymentRecord(client, {
        instituteId: identity.instituteId,
        applicationId: application.application_id,
        amount: orderAmount,
        provider: 'razorpay',
        method: 'razorpay',
        rawResponse: {
          payment_option: plan.payment_option,
          installment_count: plan.payment_option === 'installments' ? plan.installment_count : 1,
          installment_cadence: plan.payment_option === 'installments' ? plan.installment_cadence : 'one_time',
        },
        gatewayVerified: false,
      });
      reservedPaymentId = reserved.payment.id;
      paymentContext = {
        applicationId: application.application_id,
        applicationNo: application.application_no,
        courseName: application.course_name,
        instituteName: application.institute_name,
        studentName: application.student_name,
        email: application.email,
        phone: application.phone,
      };
      await client.query('COMMIT');
    } catch (error: unknown) {
      await client?.query('ROLLBACK').catch(() => undefined);
      logger.error({ error, applicantId: identity.applicantId }, 'Could not reserve student payment');
      res.status(500).json({ success: false, message: 'Unable to prepare your payment right now' });
      return;
    } finally {
      client?.release();
      client = undefined;
    }

    let orderClient: PoolClient | undefined;
    try {
      if (!reservedPaymentId || !paymentContext) throw new Error('Payment reservation is unavailable');
      const orderResponse = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${gateway.key_id}:${gateway.key_secret}`).toString('base64')}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: Math.round(orderAmount * 100),
          currency: 'INR',
          receipt: `stu_${randomUUID().replace(/-/g, '').slice(0, 24)}`,
          notes: {
            payment_id: reservedPaymentId,
            application_id: paymentContext.applicationId,
            applicant_id: identity.applicantId,
            institute_id: identity.instituteId,
          },
        }),
      });
      const orderData = (await orderResponse.json()) as {
        id?: string;
        amount?: number;
        currency?: string;
        error?: { description?: string };
      };
      if (!orderResponse.ok || !orderData.id) {
        throw new Error(orderData.error?.description || 'Razorpay could not create the payment order');
      }
      orderClient = await pool.connect();
      await orderClient.query(
        `SELECT public.fn_stu_auth_set_payment_order_id($1::uuid, $2::uuid, $3::text)`,
        [reservedPaymentId, identity.instituteId, orderData.id],
      );
      res.status(201).json({
        success: true,
        data: {
          payment_id: reservedPaymentId,
          order_id: orderData.id,
          amount: orderData.amount ?? Math.round(orderAmount * 100),
          currency: orderData.currency || 'INR',
          key_id: gateway.key_id,
          institute_name: paymentContext.instituteName,
          description: `Course fee - ${paymentContext.courseName || paymentContext.applicationNo}`,
          prefill: {
            name: paymentContext.studentName,
            email: paymentContext.email,
            contact: paymentContext.phone || '',
          },
        },
      });
    } catch (error: unknown) {
      if (reservedPaymentId) {
        let failClient: PoolClient | undefined;
        try {
          failClient = await pool.connect();
          await failClient.query(
            `SELECT public.fn_stu_auth_fail_pending_payment($1::uuid, $2::uuid)`,
            [reservedPaymentId, identity.instituteId],
          );
        } catch {
          // Non-blocking cleanup
        } finally {
          failClient?.release();
        }
      }
      logger.error({ error, applicantId: identity.applicantId }, 'Could not create student Razorpay order');
      res.status(502).json({
        success: false,
        message: error instanceof Error ? error.message : 'Unable to connect to the payment gateway',
      });
    } finally {
      orderClient?.release();
    }
  },

  saveStudentPayLater: async (req: Request, res: Response): Promise<void> => {
    const identity = getStudentIdentity(req);
    if (!identity) {
      res.status(403).json({ success: false, message: 'A student session is required' });
      return;
    }

    const request = req.body as StudentPayLaterInput;
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const lockRes = await client.query<{
        data: { status: string; application?: Record<string, any> };
      }>(
        `SELECT public.fn_stu_auth_lock_payment_application($1::uuid, $2::uuid, $3::uuid, 'pay_later') AS data`,
        [identity.applicantId, identity.instituteId, identity.applicationId],
      );
      const lockData = lockRes.rows[0]?.data;
      if (!lockData || lockData.status === 'not_found' || !lockData.application) {
        await client.query('ROLLBACK');
        res.status(404).json({ success: false, message: 'Student admission profile was not found' });
        return;
      }
      if (lockData.status === 'closed') {
        await client.query('ROLLBACK');
        res.status(400).json({ success: false, message: 'Pay-later scheduling is unavailable for this admission.' });
        return;
      }
      if (lockData.status === 'pending_any') {
        await client.query('ROLLBACK');
        res.status(409).json({
          success: false,
          message: 'Finish or cancel the pending payment before changing the due date.',
        });
        return;
      }

      const application = lockData.application as {
        application_id: string;
        application_status: string;
        student_id: string | null;
        course_id: string | null;
        course_installment_config: unknown;
      };

      const preparedPlan = await prepareStudentInstallmentPlan(client, identity.instituteId, application, request);
      if (preparedPlan?.error) {
        await client.query('ROLLBACK');
        res.status(400).json({ success: false, message: preparedPlan.error });
        return;
      }

      const scheduleRes = await client.query<{
        data: { status: string; earliest_pay_date?: string; title?: string };
      }>(
        `SELECT public.fn_stu_auth_reschedule_next_installment($1::uuid, $2::uuid, $3::date) AS data`,
        [identity.instituteId, application.application_id, request.pay_by_date],
      );
      const schedule = scheduleRes.rows[0]?.data;
      if (schedule?.status === 'no_unpaid') {
        await client.query('ROLLBACK');
        res.status(400).json({ success: false, message: 'There is no unpaid installment to schedule.' });
        return;
      }
      if (schedule?.status === 'invalid_date') {
        await client.query('ROLLBACK');
        res.status(400).json({
          success: false,
          message: `Choose a pay-by date on or after ${schedule.earliest_pay_date}.`,
        });
        return;
      }
      if (schedule?.status !== 'ok') {
        await client.query('ROLLBACK');
        res.status(409).json({ success: false, message: 'The unpaid installment changed. Refresh and try again.' });
        return;
      }

      const updatedFeeSummary = await getApplicationFeeSummary(client, identity.instituteId, application.application_id);
      if (!updatedFeeSummary) throw new Error('Unable to refresh the course fee schedule.');
      await client.query('COMMIT');
      const updatedProfile = await getStudentProfile(
        identity.applicantId,
        identity.instituteId,
        application.application_id,
      );
      res.json({
        success: true,
        message: `Pay-by date saved for ${schedule.title}. No payment has been taken.`,
        data: updatedProfile,
      });
    } catch (error: unknown) {
      await client?.query('ROLLBACK').catch(() => undefined);
      logger.error({ error, applicantId: identity.applicantId }, 'Could not save student pay-later date');
      res.status(500).json({ success: false, message: 'Unable to save the pay-later date right now.' });
    } finally {
      client?.release();
    }
  },

  submitOfflinePayment: async (req: Request, res: Response): Promise<void> => {
    const identity = getStudentIdentity(req);
    if (!identity) {
      res.status(403).json({ success: false, message: 'A student session is required' });
      return;
    }

    const submission = req.body as StudentOfflinePaymentInput;
    try {
      validateOfflinePaymentProof(submission.offline_payment_proof);
    } catch (error: unknown) {
      res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : 'Payment proof file is invalid.',
      });
      return;
    }

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const lockRes = await client.query<{
        data: { status: string; application?: Record<string, any> };
      }>(
        `SELECT public.fn_stu_auth_lock_payment_application($1::uuid, $2::uuid, $3::uuid, 'offline') AS data`,
        [identity.applicantId, identity.instituteId, identity.applicationId],
      );
      const lockData = lockRes.rows[0]?.data;
      if (!lockData || lockData.status === 'not_found' || !lockData.application) {
        await client.query('ROLLBACK');
        res.status(404).json({ success: false, message: 'Student admission profile was not found' });
        return;
      }
      if (lockData.status === 'closed') {
        await client.query('ROLLBACK');
        res.status(400).json({
          success: false,
          message: 'Fee payments are disabled because this admission is cancelled or rejected.',
        });
        return;
      }
      if (lockData.status === 'pending_online') {
        await client.query('ROLLBACK');
        res.status(409).json({
          success: false,
          message: 'A Razorpay checkout is in progress. Finish or cancel it before saving offline payment details.',
        });
        return;
      }

      const application = lockData.application as {
        application_id: string;
        application_status: string;
        course_id: string | null;
        branch_id: string | null;
        course_installment_config: unknown;
      };

      const preparedPlan = await prepareStudentInstallmentPlan(client, identity.instituteId, application, submission);
      if (preparedPlan?.error) {
        await client.query('ROLLBACK');
        res.status(400).json({ success: false, message: preparedPlan.error });
        return;
      }

      const totals = await client.query<{ total_fees: string; paid_amount: string }>(
        `SELECT * FROM public.fn_stu_auth_get_offline_payment_totals($1::uuid, $2::uuid, $3::uuid, $4::uuid)`,
        [identity.instituteId, application.course_id, application.branch_id, application.application_id],
      );
      const outstanding = preparedPlan?.summary
        ? preparedPlan.summary.balance_due
        : Math.max(0, Number(totals.rows[0]?.total_fees || 0) - Number(totals.rows[0]?.paid_amount || 0));
      if (outstanding <= 0) {
        await client.query('ROLLBACK');
        res.status(400).json({ success: false, message: 'There is no outstanding course fee to pay.' });
        return;
      }

      let amount = outstanding;
      if (submission.payment_option === 'installments') {
        const nextInstallment = preparedPlan?.summary?.installments.find(
          (installment) =>
            installment.status !== 'paid' && roundMoney(installment.amount - installment.paid_amount) > 0.005,
        );
        if (!nextInstallment) {
          await client.query('ROLLBACK');
          res.status(400).json({ success: false, message: 'No unpaid installment is available for this plan.' });
          return;
        }
        amount = Math.min(outstanding, roundMoney(nextInstallment.amount - nextInstallment.paid_amount));
      }
      const reference = submission.offline_payment_reference?.trim() || null;
      const rawResponse = JSON.stringify({
        student_offline_submission: true,
        payment_option: submission.payment_option,
        installment_count: submission.payment_option === 'installments' ? submission.installment_count : 1,
        installment_cadence: submission.payment_option === 'installments' ? submission.installment_cadence : 'one_time',
        offline_payment_reference: reference,
        offline_payment_proof_file_name: submission.offline_payment_proof?.file_name || null,
        offline_payment_proof_mime_type: submission.offline_payment_proof?.mime_type || null,
        offline_payment_proof_base64: submission.offline_payment_proof?.content_base64 || null,
      });

      const updatedExistingRes = await client.query<{ updated: boolean }>(
        `SELECT public.fn_stu_auth_update_existing_offline_submission(
           $1::uuid, $2::uuid, $3::numeric, $4::text, $5::jsonb
         ) AS updated`,
        [
          application.application_id,
          identity.instituteId,
          amount,
          submission.offline_payment_method,
          rawResponse,
        ],
      );
      if (!updatedExistingRes.rows[0]?.updated) {
        await createPaymentRecord(client, {
          instituteId: identity.instituteId,
          applicationId: application.application_id,
          amount,
          provider: 'manual',
          method: submission.offline_payment_method,
          rawResponse,
          awaitingProofReview: true,
        });
      }
      await client.query('COMMIT');

      const updatedProfile = await getStudentProfile(
        identity.applicantId,
        identity.instituteId,
        application.application_id,
      );
      res.status(201).json({
        success: true,
        message: submission.offline_payment_proof
          ? 'Offline payment details and receipt / payment proof saved for institute confirmation. Your balance will update after the payment is verified.'
          : 'Offline payment details saved and submitted for institute confirmation. Your balance will update after the payment is verified.',
        data: updatedProfile,
      });
    } catch (error: unknown) {
      await client?.query('ROLLBACK').catch(() => undefined);
      logger.error({ error, applicantId: identity.applicantId }, 'Could not save student offline payment details');
      res.status(500).json({ success: false, message: 'Unable to save offline payment details right now.' });
    } finally {
      client?.release();
    }
  },

  verifyPayment: async (req: Request, res: Response): Promise<void> => {
    const identity = getStudentIdentity(req);
    if (!identity) {
      res.status(403).json({ success: false, message: 'A student session is required' });
      return;
    }
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body as {
      razorpay_order_id: string;
      razorpay_payment_id: string;
      razorpay_signature: string;
    };
    let lookupClient: PoolClient | undefined;
    let client: PoolClient | undefined;
    try {
      lookupClient = await pool.connect();
      const paymentResult = await lookupClient.query<{
        id: string;
        amount: string;
        application_id: string;
        status: string;
      }>(
        `SELECT * FROM public.fn_stu_auth_get_pending_razorpay_payment($1::text, $2::uuid, $3::uuid)`,
        [razorpay_order_id, identity.instituteId, identity.applicationId],
      );
      lookupClient.release();
      lookupClient = undefined;

      const payment = paymentResult.rows[0];
      if (!payment || payment.status !== 'pending') {
        res.status(404).json({ success: false, message: 'This payment order is no longer active.' });
        return;
      }
      const gateway = await getActiveInstituteRazorpay(identity.instituteId);
      if (!gateway) {
        res.status(400).json({ success: false, message: 'The payment gateway is not available for verification.' });
        return;
      }
      const expectedSignature = createHmac('sha256', gateway.key_secret)
        .update(`${razorpay_order_id}|${razorpay_payment_id}`)
        .digest();
      const receivedSignature = Buffer.from(razorpay_signature, 'hex');
      if (receivedSignature.length !== expectedSignature.length || !timingSafeEqual(expectedSignature, receivedSignature)) {
        res.status(400).json({ success: false, message: 'Payment verification failed. No payment was recorded.' });
        return;
      }

      const providerResponse = await fetch(
        `https://api.razorpay.com/v1/payments/${encodeURIComponent(razorpay_payment_id)}`,
        {
          headers: {
            Authorization: `Basic ${Buffer.from(`${gateway.key_id}:${gateway.key_secret}`).toString('base64')}`,
          },
        },
      );
      const providerPayment = (await providerResponse.json()) as {
        id?: string;
        order_id?: string;
        amount?: number;
        currency?: string;
        status?: string;
        method?: string;
      };
      if (
        !providerResponse.ok ||
        providerPayment.order_id !== razorpay_order_id ||
        Number(providerPayment.amount) !== Math.round(Number(payment.amount) * 100) ||
        providerPayment.currency !== 'INR' ||
        providerPayment.status !== 'captured'
      ) {
        res.status(400).json({ success: false, message: 'Razorpay has not confirmed this payment as captured.' });
        return;
      }

      client = await pool.connect();
      let admissionAutoApproved = false;
      let shouldEnsureStudent = false;
      await client.query('BEGIN');
      const lockRes = await client.query<{
        data: { ok: boolean; status?: string; course_id?: string | null };
      }>(
        `SELECT public.fn_stu_auth_lock_verify_payment_context(
           $1::uuid, $2::text, $3::uuid, $4::uuid, $5::uuid
         ) AS data`,
        [payment.id, razorpay_order_id, identity.instituteId, identity.applicantId, payment.application_id],
      );
      const lockData = lockRes.rows[0]?.data;
      if (!lockData?.ok || !lockData.status) {
        await client.query('ROLLBACK');
        res.status(409).json({
          success: false,
          message: 'This payment has already been processed or the application is unavailable.',
        });
        return;
      }
      const feeSummary = await getApplicationFeeSummary(client, identity.instituteId, payment.application_id);
      const verifyCheck = validateApplicationPayableBalance(
        feeSummary,
        lockData.status,
        Number(payment.amount),
        'fee',
      );
      if (!verifyCheck.ok) {
        await client.query('ROLLBACK');
        res.status(409).json({ success: false, message: verifyCheck.message });
        return;
      }

      const normalizedStatus = String(lockData.status || '').toLowerCase();
      shouldEnsureStudent = !['withdrawn', 'rejected'].includes(normalizedStatus);
      const receiptNo = await generateNextReceiptNumber(client, identity.instituteId);
      const finalizeRes = await client.query<{ auto_approved: boolean }>(
        `SELECT public.fn_stu_auth_finalize_razorpay_verification(
           $1::uuid, $2::uuid, $3::uuid, $4::text, $5::uuid, $6::text,
           $7::text, $8::text, $9::jsonb, $10::text
         ) AS auto_approved`,
        [
          identity.instituteId,
          payment.application_id,
          payment.id,
          lockData.status,
          lockData.course_id || null,
          providerPayment.method || 'razorpay',
          razorpay_payment_id,
          receiptNo,
          JSON.stringify({
            razorpay_payment_id,
            razorpay_order_id,
            razorpay_signature,
            provider_status: providerPayment.status,
          }),
          `Admission approved after successful student portal payment of INR ${Number(payment.amount).toFixed(2)} (Transaction ID: ${razorpay_payment_id}).`,
        ],
      );
      admissionAutoApproved = Boolean(finalizeRes.rows[0]?.auto_approved);
      await recalculateApplicationPaymentStatus(client, identity.instituteId, payment.application_id);
      await client.query('COMMIT');
      if (shouldEnsureStudent) {
        await ensureStudentCreatedFromApplication(client, identity.instituteId, payment.application_id);
      }

      const updatedProfile = await getStudentProfile(
        identity.applicantId,
        identity.instituteId,
        payment.application_id,
      );
      res.json({
        success: true,
        message: admissionAutoApproved
          ? 'Payment completed successfully. Your admission is now approved.'
          : 'Payment completed successfully.',
        data: updatedProfile,
      });
    } catch (error: unknown) {
      await client?.query('ROLLBACK').catch(() => undefined);
      logger.error({ error, applicantId: identity.applicantId }, 'Could not verify student Razorpay payment');
      res.status(502).json({
        success: false,
        message:
          'Unable to verify the payment right now. If your account was charged, contact your institute with the Razorpay payment ID.',
      });
    } finally {
      lookupClient?.release();
      client?.release();
    }
  },

  cancelPayment: async (req: Request, res: Response): Promise<void> => {
    const identity = getStudentIdentity(req);
    if (!identity) {
      res.status(403).json({ success: false, message: 'A student session is required' });
      return;
    }
    const { razorpay_order_id } = req.body as { razorpay_order_id: string };
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query(
        `SELECT public.fn_stu_auth_cancel_pending_order($1::text, $2::uuid, $3::uuid)`,
        [razorpay_order_id, identity.instituteId, identity.applicationId],
      );
      res.json({ success: true });
    } catch (error: unknown) {
      logger.error({ error, applicantId: identity.applicantId }, 'Could not cancel student payment order');
      res.status(500).json({ success: false, message: 'Unable to close the payment order right now' });
    } finally {
      client?.release();
    }
  },

  requestWithdrawal: async (req: Request, res: Response): Promise<void> => {
    const identity = getStudentIdentity(req);
    if (!identity) {
      res.status(403).json({ success: false, message: 'A student session is required' });
      return;
    }

    const reasonRaw = (req.body as { reason?: unknown })?.reason;
    const reason = typeof reasonRaw === 'string' ? reasonRaw.trim() : '';
    if (reason.length < 5) {
      res.status(400).json({ success: false, message: 'Please enter a cancellation reason (at least 5 characters).' });
      return;
    }

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const withdrawRes = await client.query<{
        data: { status: string; application_id?: string };
      }>(
        `SELECT public.fn_stu_auth_request_withdrawal($1::uuid, $2::uuid, $3::uuid, $4::text) AS data`,
        [identity.applicantId, identity.instituteId, identity.applicationId, reason],
      );
      const outcome = withdrawRes.rows[0]?.data;
      if (!outcome || outcome.status === 'not_found' || !outcome.application_id) {
        await client.query('ROLLBACK');
        res.status(404).json({ success: false, message: 'Student admission profile was not found' });
        return;
      }
      if (outcome.status === 'already_closed') {
        await client.query('ROLLBACK');
        res.status(409).json({ success: false, message: 'This admission has already been closed.' });
        return;
      }

      await client.query('COMMIT');
      const profile = await getStudentProfile(identity.applicantId, identity.instituteId, outcome.application_id);
      res.status(200).json({
        success: true,
        message:
          outcome.status === 'requested'
            ? 'Your admission cancellation & refund request has been submitted to the admissions office.'
            : 'Your admission application has been withdrawn.',
        data: profile,
      });
    } catch (error: unknown) {
      await client?.query('ROLLBACK').catch(() => undefined);
      logger.error({ error, applicantId: identity.applicantId }, 'Could not process student withdrawal request');
      res.status(500).json({ success: false, message: 'Unable to submit your cancellation request right now' });
    } finally {
      client?.release();
    }
  },
};

export default studentAuthService;
