import type { Pool, PoolClient } from 'pg';
import type { InstituteConfig } from '@src/interfaces/instituteConfigInterface';

export type { InstituteConfig };

const currentYearStart = new Date().getFullYear();

export const defaultInstituteConfig: InstituteConfig = {
  academic_year: {
    current_year: `${currentYearStart}-${currentYearStart + 1}`,
    start_date: `${currentYearStart}-04-01`,
    end_date: `${currentYearStart + 1}-03-31`,
    auto_roll_no_prefix: 'ROLL-',
    allow_backdated_admissions: false,
  },
  financial_year: {
    label: `FY ${currentYearStart}-${String(currentYearStart + 1).slice(-2)}`,
    start_month: 'April',
    end_month: 'March',
    currency: 'INR',
    tax_gst_number: '',
    default_tax_percent: 0,
  },
  class_course_settings: {
    default_duration_unit: 'months',
    max_batch_capacity: 40,
    allow_waitlist: true,
    default_study_mode: 'offline',
    enable_multi_course_enrollment: true,
    auto_promote_students: false,
  },
  attendance_settings: {
    marking_mode: 'daily',
    min_attendance_percent: 75,
    late_grace_minutes: 15,
    notify_parents_on_absent: false,
    allow_past_edit_days: 7,
  },
  fee_settings: {
    allow_installments: true,
    default_installment_count: 3,
    late_fee_enabled: false,
    late_fee_amount: 0,
    late_fee_grace_days: 7,
    receipt_prefix: 'RCPT-',
    auto_receipt_on_payment: true,
    installment_frequencies: [
      { code: 'monthly', label: 'Monthly', interval_months: 1, enabled: true },
      { code: 'quarterly', label: 'Quarterly (Every 3 Mo)', interval_months: 3, enabled: true },
      { code: 'half_yearly', label: 'Half-Yearly (Every 6 Mo)', interval_months: 6, enabled: true },
      { code: 'custom', label: 'Custom Schedule', interval_months: 0, enabled: true },
    ],
  },
  payment_method_settings: {
    enabled_methods: ['razorpay', 'cash', 'upi', 'bank_transfer', 'cheque', 'card'],
    bank_name: '',
    account_name: '',
    account_number: '',
    ifsc_code: '',
    upi_id: '',
  },
  id_card_templates: {},
  receipt_template: {},
  certificate_templates: {},
  document_templates: [],
  admission_form_settings: {
    require_parent_details: true,
    require_previous_academics: false,
    require_documents: false,
    require_declaration: true,
    declaration_text:
      'I confirm that the information provided is accurate and agree to the institute admission regulations.',
    application_no_prefix: 'ADM-',
    portal_online_admission_enabled: true,
  },
  backup_settings: {
    auto_backup_frequency: 'weekly',
    retention_days: 30,
    include_documents_metadata: true,
    last_backup_at: null,
  },
  system_wide_settings: {
    timezone: 'Asia/Kolkata',
    date_format: 'DD/MM/YYYY',
    language: 'en',
    maintenance_mode: false,
    enable_student_portal: true,
    enable_email_notifications: true,
    session_timeout_minutes: 60,
  },
};

export const getInstituteConfig = async (
  dbClient: Pool | PoolClient,
  instituteId: string,
): Promise<InstituteConfig> => {
  try {
    const res = await dbClient.query<{ fn_ic_get_institute_config: Partial<InstituteConfig> | null }>(
      `SELECT public.fn_ic_get_institute_config($1::uuid) AS fn_ic_get_institute_config`,
      [instituteId],
    );
    const row = res.rows[0]?.fn_ic_get_institute_config;
    if (!row) return defaultInstituteConfig;

    return {
      academic_year: { ...defaultInstituteConfig.academic_year, ...(row.academic_year || {}) },
      financial_year: { ...defaultInstituteConfig.financial_year, ...(row.financial_year || {}) },
      class_course_settings: { ...defaultInstituteConfig.class_course_settings, ...(row.class_course_settings || {}) },
      attendance_settings: { ...defaultInstituteConfig.attendance_settings, ...(row.attendance_settings || {}) },
      fee_settings: {
        ...defaultInstituteConfig.fee_settings,
        ...(row.fee_settings || {}),
        installment_frequencies: Array.isArray(row.fee_settings?.installment_frequencies)
          ? row.fee_settings.installment_frequencies
          : defaultInstituteConfig.fee_settings.installment_frequencies,
      },
      payment_method_settings: { ...defaultInstituteConfig.payment_method_settings, ...(row.payment_method_settings || {}) },
      id_card_templates: { ...defaultInstituteConfig.id_card_templates, ...(row.id_card_templates || {}) },
      receipt_template: { ...defaultInstituteConfig.receipt_template, ...(row.receipt_template || {}) },
      certificate_templates: { ...defaultInstituteConfig.certificate_templates, ...(row.certificate_templates || {}) },
      document_templates: Array.isArray(row.document_templates) ? row.document_templates : [],
      admission_form_settings: {
        ...defaultInstituteConfig.admission_form_settings,
        ...(row.admission_form_settings || {}),
      },
      backup_settings: { ...defaultInstituteConfig.backup_settings, ...(row.backup_settings || {}) },
      system_wide_settings: {
        ...defaultInstituteConfig.system_wide_settings,
        ...(row.system_wide_settings || {}),
      },
    };
  } catch {
    return defaultInstituteConfig;
  }
};

export const normalizeCodePrefix = (
  prefix: string | undefined | null,
  fallback: string,
): string => {
  const trimmed = (prefix ?? '').trim() || fallback;
  return /[-_/]$/.test(trimmed) ? trimmed : `${trimmed}-`;
};

export const generateNextRollNumber = async (
  dbClient: Pool | PoolClient,
  instituteId: string,
  prefix = 'ROLL-',
  courseId?: string | null,
): Promise<string> => {
  const res = await dbClient.query<{ fn_ic_generate_next_roll_number: string }>(
    `SELECT public.fn_ic_generate_next_roll_number($1::uuid, $2::text, $3::uuid) AS fn_ic_generate_next_roll_number`,
    [instituteId, prefix, courseId || null],
  );
  return res.rows[0]!.fn_ic_generate_next_roll_number;
};

export const generateNextAdmissionNumber = async (
  dbClient: Pool | PoolClient,
  instituteId: string,
  prefix = 'ADM-',
): Promise<string> => {
  const res = await dbClient.query<{ fn_ic_generate_next_admission_number: string }>(
    `SELECT public.fn_ic_generate_next_admission_number($1::uuid, $2::text) AS fn_ic_generate_next_admission_number`,
    [instituteId, prefix],
  );
  return res.rows[0]!.fn_ic_generate_next_admission_number;
};

/** Returns active batch subject_ids when present, otherwise all active course_subjects IDs for the course. */
export const getDefaultEnrollmentSubjectIds = async (
  dbClient: Pool | PoolClient,
  instituteId: string,
  courseId: string,
  batchId?: string | null,
): Promise<string[]> => {
  if (batchId) {
    const batch = await dbClient.query<{ subject_ids: string[] | null }>(
      `SELECT subject_ids
       FROM public.batches
       WHERE institute_id = $1::uuid AND id = $2::uuid
       LIMIT 1`,
      [instituteId, batchId],
    );
    const batchSubjectIds = batch.rows[0]?.subject_ids;
    if (batchSubjectIds?.length) {
      const activeBatchSubjects = await dbClient.query<{ id: string }>(
        `SELECT id
         FROM public.subjects
         WHERE institute_id = $1::uuid
           AND id = ANY($2::uuid[])
           AND LOWER(COALESCE(status, 'active')) = 'active'`,
        [instituteId, batchSubjectIds],
      );
      return activeBatchSubjects.rows.map(({ id }) => id);
    }
  }

  const courseSubjects = await dbClient.query<{ subject_id: string }>(
    `SELECT course_subject.subject_id
     FROM public.course_subjects AS course_subject
     JOIN public.subjects AS subject
       ON subject.id = course_subject.subject_id
       AND subject.institute_id = course_subject.institute_id
     WHERE course_subject.institute_id = $1::uuid
       AND course_subject.course_id = $2::uuid
       AND LOWER(COALESCE(subject.status, 'active')) = 'active'`,
    [instituteId, courseId],
  );
  return courseSubjects.rows.map(({ subject_id }) => subject_id);
};
