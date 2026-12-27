"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getDefaultEnrollmentSubjectIds = exports.generateNextAdmissionNumber = exports.generateNextRollNumber = exports.normalizeCodePrefix = exports.getInstituteConfig = exports.defaultInstituteConfig = void 0;
const currentYearStart = new Date().getFullYear();
exports.defaultInstituteConfig = {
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
        declaration_text: 'I confirm that the information provided is accurate and agree to the institute admission regulations.',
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
const getInstituteConfig = async (dbClient, instituteId) => {
    try {
        const res = await dbClient.query(`SELECT public.fn_ic_get_institute_config($1::uuid) AS fn_ic_get_institute_config`, [instituteId]);
        const row = res.rows[0]?.fn_ic_get_institute_config;
        if (!row)
            return exports.defaultInstituteConfig;
        return {
            academic_year: { ...exports.defaultInstituteConfig.academic_year, ...(row.academic_year || {}) },
            financial_year: { ...exports.defaultInstituteConfig.financial_year, ...(row.financial_year || {}) },
            class_course_settings: { ...exports.defaultInstituteConfig.class_course_settings, ...(row.class_course_settings || {}) },
            attendance_settings: { ...exports.defaultInstituteConfig.attendance_settings, ...(row.attendance_settings || {}) },
            fee_settings: {
                ...exports.defaultInstituteConfig.fee_settings,
                ...(row.fee_settings || {}),
                installment_frequencies: Array.isArray(row.fee_settings?.installment_frequencies)
                    ? row.fee_settings.installment_frequencies
                    : exports.defaultInstituteConfig.fee_settings.installment_frequencies,
            },
            payment_method_settings: { ...exports.defaultInstituteConfig.payment_method_settings, ...(row.payment_method_settings || {}) },
            id_card_templates: { ...exports.defaultInstituteConfig.id_card_templates, ...(row.id_card_templates || {}) },
            receipt_template: { ...exports.defaultInstituteConfig.receipt_template, ...(row.receipt_template || {}) },
            certificate_templates: { ...exports.defaultInstituteConfig.certificate_templates, ...(row.certificate_templates || {}) },
            document_templates: Array.isArray(row.document_templates) ? row.document_templates : [],
            admission_form_settings: {
                ...exports.defaultInstituteConfig.admission_form_settings,
                ...(row.admission_form_settings || {}),
            },
            backup_settings: { ...exports.defaultInstituteConfig.backup_settings, ...(row.backup_settings || {}) },
            system_wide_settings: {
                ...exports.defaultInstituteConfig.system_wide_settings,
                ...(row.system_wide_settings || {}),
            },
        };
    }
    catch {
        return exports.defaultInstituteConfig;
    }
};
exports.getInstituteConfig = getInstituteConfig;
const normalizeCodePrefix = (prefix, fallback) => {
    const trimmed = (prefix ?? '').trim() || fallback;
    return /[-_/]$/.test(trimmed) ? trimmed : `${trimmed}-`;
};
exports.normalizeCodePrefix = normalizeCodePrefix;
const generateNextRollNumber = async (dbClient, instituteId, prefix = 'ROLL-', courseId) => {
    const res = await dbClient.query(`SELECT public.fn_ic_generate_next_roll_number($1::uuid, $2::text, $3::uuid) AS fn_ic_generate_next_roll_number`, [instituteId, prefix, courseId || null]);
    return res.rows[0].fn_ic_generate_next_roll_number;
};
exports.generateNextRollNumber = generateNextRollNumber;
const generateNextAdmissionNumber = async (dbClient, instituteId, prefix = 'ADM-') => {
    const res = await dbClient.query(`SELECT public.fn_ic_generate_next_admission_number($1::uuid, $2::text) AS fn_ic_generate_next_admission_number`, [instituteId, prefix]);
    return res.rows[0].fn_ic_generate_next_admission_number;
};
exports.generateNextAdmissionNumber = generateNextAdmissionNumber;
/** Returns active batch subject_ids when present, otherwise all active course_subjects IDs for the course. */
const getDefaultEnrollmentSubjectIds = async (dbClient, instituteId, courseId, batchId) => {
    const res = await dbClient.query(`SELECT public.fn_ic_get_default_enrollment_subject_ids($1::uuid, $2::uuid, $3::uuid) AS fn_ic_get_default_enrollment_subject_ids`, [instituteId, courseId, batchId || null]);
    return res.rows[0]?.fn_ic_get_default_enrollment_subject_ids ?? [];
};
exports.getDefaultEnrollmentSubjectIds = getDefaultEnrollmentSubjectIds;
//# sourceMappingURL=instituteConfigHelper.js.map