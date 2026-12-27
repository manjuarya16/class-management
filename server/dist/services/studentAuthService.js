"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const zod_1 = require("zod");
const node_crypto_1 = require("node:crypto");
const promises_1 = require("node:fs/promises");
const node_path_1 = __importDefault(require("node:path"));
const pino_1 = __importDefault(require("pino"));
const db_1 = __importDefault(require("@src/db/db"));
const passport_1 = require("@src/passport/passport");
const paymentGatewayService_1 = require("@src/services/paymentGatewayService");
const instituteConfigHelper_1 = require("@src/services/instituteConfigHelper");
const ensureStaffTeacherSchema_1 = require("@src/db/ensureStaffTeacherSchema");
const admissionService_1 = require("@src/services/admissionService");
const feeLedgerHelper_1 = require("@src/services/feeLedgerHelper");
const studentAttendanceCardQr_1 = require("@src/utils/studentAttendanceCardQr");
const logger = (0, pino_1.default)();
const documentExtensions = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'application/pdf': 'pdf',
};
const managedDocumentTypes = new Set(['student_photo', 'identity_proof', 'academic_record', 'other_document']);
const maxOfflinePaymentProofBytes = 5 * 1024 * 1024;
const studentLeaveRequestSchema = zod_1.z.object({
    leave_type_id: zod_1.z.string().uuid(),
    start_date: zod_1.z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    end_date: zod_1.z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    reason: zod_1.z.string().trim().min(1).max(2000),
});
const isValidCalendarDate = (value) => {
    const parsedDate = new Date(`${value}T00:00:00.000Z`);
    return Number.isFinite(parsedDate.getTime()) && parsedDate.toISOString().slice(0, 10) === value;
};
const getInstallmentPlanError = (configValue, plan) => {
    if (plan.payment_option !== 'installments')
        return null;
    const config = configValue && typeof configValue === 'object'
        ? configValue
        : null;
    const cadence = plan.installment_cadence.toLowerCase();
    const configuredCadences = Array.isArray(config?.allowed_cadences)
        ? config.allowed_cadences.filter((value) => typeof value === 'string').map(value => value.toLowerCase())
        : config
            ? []
            : ['monthly'];
    const countsByCadence = config?.installment_counts_by_cadence &&
        typeof config.installment_counts_by_cadence === 'object'
        ? config.installment_counts_by_cadence
        : null;
    const configuredCounts = countsByCadence?.[cadence];
    const allowedCounts = Array.isArray(configuredCounts)
        ? configuredCounts.filter((value) => typeof value === 'number')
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
const prepareStudentInstallmentPlan = async (client, instituteId, application, plan) => {
    if (plan.payment_option !== 'installments')
        return null;
    const planError = getInstallmentPlanError(application.course_installment_config, plan);
    if (planError)
        return { error: planError };
    const instituteConfig = await (0, instituteConfigHelper_1.getInstituteConfig)(client, instituteId);
    if (!instituteConfig.fee_settings.allow_installments) {
        return { error: 'Installment payments are disabled by your institute.' };
    }
    const currentSummary = await (0, feeLedgerHelper_1.getApplicationFeeSummary)(client, instituteId, application.application_id);
    if (!currentSummary)
        return { error: 'Unable to load your course fee schedule.' };
    const matchesCurrentPlan = currentSummary.cadence.toLowerCase() === plan.installment_cadence.toLowerCase() &&
        currentSummary.installment_count === plan.installment_count &&
        currentSummary.installments.length > 0;
    if (currentSummary.net_paid > 0.005 && !matchesCurrentPlan) {
        return { error: 'The installment schedule cannot be changed after a payment has been made.' };
    }
    if (!matchesCurrentPlan) {
        await (0, feeLedgerHelper_1.upsertStudentFeePlanAndInstallments)(client, instituteId, {
            applicationId: application.application_id,
            studentId: application.student_id ?? null,
            courseId: application.course_id,
            cadence: plan.installment_cadence,
            installmentCount: plan.installment_count,
            firstDueDate: (0, feeLedgerHelper_1.formatDateIso)(new Date()),
        });
        const updatedSummary = await (0, feeLedgerHelper_1.getApplicationFeeSummary)(client, instituteId, application.application_id);
        if (!updatedSummary)
            return { error: 'Unable to create your course installment schedule.' };
        return { summary: updatedSummary };
    }
    return { summary: currentSummary };
};
const validateOfflinePaymentProof = (proof) => {
    if (!proof)
        return;
    const bytes = Buffer.from(proof.content_base64, 'base64');
    if (bytes.length === 0 ||
        bytes.length > maxOfflinePaymentProofBytes ||
        bytes.toString('base64') !== proof.content_base64) {
        throw new Error('Payment proof must be a valid file no larger than 5 MB.');
    }
    const hasValidSignature = proof.mime_type === 'image/jpeg'
        ? bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
        : proof.mime_type === 'image/png'
            ? bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
            : bytes.subarray(0, 5).toString('ascii') === '%PDF-';
    if (!hasValidSignature) {
        throw new Error('Payment proof file contents do not match the selected file type.');
    }
};
const getUploadPath = (storageKey, applicationNo) => {
    const segments = storageKey.split('/');
    const [root, storedApplicationNo, documentType, fileName] = segments;
    if (root !== 'uploads' || storedApplicationNo !== applicationNo || segments.length !== 4 ||
        !managedDocumentTypes.has(documentType || '') ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|pdf)$/i.test(fileName || ''))
        return null;
    const uploadsRoot = node_path_1.default.resolve(__dirname, '../../uploads');
    const filePath = node_path_1.default.resolve(uploadsRoot, ...segments.slice(1));
    const relativePath = node_path_1.default.relative(uploadsRoot, filePath);
    if (!relativePath || relativePath.startsWith(`..${node_path_1.default.sep}`) || node_path_1.default.isAbsolute(relativePath))
        return null;
    return filePath;
};
const getStudentIdentity = (req) => {
    const user = req.user;
    const applicantId = typeof user?.applicant_id === 'string' ? user.applicant_id : user?.id;
    if ((user?.user_type !== 'student' && user?.role_name !== 'student') ||
        typeof applicantId !== 'string' ||
        typeof user?.institute_id !== 'string')
        return null;
    return {
        applicantId,
        instituteId: user.institute_id,
        applicationId: typeof user.application_id === 'string' ? user.application_id : null,
    };
};
const getStudentProfile = async (applicantId, instituteId, applicationId) => {
    const result = await db_1.default.query(`SELECT application.id AS application_id, application.application_no,
            application.status AS application_status, application.student_name,
            application.declaration_accepted,
            application.academic_year, application.roll_number,
            to_char(application.admission_date, 'YYYY-MM-DD') AS admission_date,
            application.blood_group, application.religion, application.category,
            application.caste, application.mother_tongue, application.languages_known,
            applicant.email, applicant.phone,
            to_char(application.date_of_birth, 'YYYY-MM-DD') AS date_of_birth, application.gender,
            application.guardian_name, application.guardian_phone, application.guardian_email,
            COALESCE(application.course_id, batch.course_id) AS course_id,
            course.name AS course_name,
            course.extra->'installment_config' AS course_installment_config,
            COALESCE(batch.branch_id, application.branch_id) AS branch_id,
            branch.name AS branch_name,
            COALESCE(current_enrollment.batch_id, application.batch_id) AS batch_id,
            batch.name AS batch_name,
            COALESCE(application.answers, '{}'::jsonb) AS answers,
            institute.id AS institute_id, institute.name AS institute_name
     FROM public.applicants AS applicant
     JOIN public.applications AS application ON application.applicant_id = applicant.id
     JOIN public.institutes AS institute ON institute.id = application.institute_id
     LEFT JOIN LATERAL (
       SELECT enrolled_batch.batch_id
       FROM public.batch_students AS enrolled_batch
       WHERE enrolled_batch.application_id = application.id
         AND enrolled_batch.institute_id = application.institute_id
         AND LOWER(enrolled_batch.status) = 'active'
       ORDER BY enrolled_batch.updated_at DESC NULLS LAST, enrolled_batch.created_at DESC
       LIMIT 1
     ) AS current_enrollment ON true
     LEFT JOIN public.batches AS batch
       ON batch.id = COALESCE(current_enrollment.batch_id, application.batch_id)
       AND batch.institute_id = application.institute_id
     LEFT JOIN public.courses AS course ON course.id = COALESCE(application.course_id, batch.course_id)
       AND course.institute_id = application.institute_id
     LEFT JOIN public.branches AS branch ON branch.id = COALESCE(batch.branch_id, application.branch_id)
       AND branch.institute_id = application.institute_id
     WHERE applicant.id = $1::uuid AND institute.id = $2::uuid
       AND ($3::uuid IS NULL OR application.id = $3::uuid)
     ORDER BY application.submitted_at DESC NULLS LAST, application.created_at DESC
     LIMIT 1`, [applicantId, instituteId, applicationId]);
    const row = result.rows[0];
    if (!row)
        return null;
    const answers = row.answers && typeof row.answers === 'object' ? row.answers : {};
    const savedMode = String(answers.mode || 'offline').toLowerCase();
    const mode = savedMode.includes('online') && savedMode.includes('offline')
        ? 'hybrid'
        : savedMode.includes('online')
            ? 'online'
            : savedMode.includes('hybrid')
                ? 'hybrid'
                : 'offline';
    const [courses, branches, batches, documents, fees, payments, refunds] = await Promise.all([
        db_1.default.query(`SELECT id, name FROM public.courses WHERE institute_id = $1::uuid AND (status = 'active' OR id = $2::uuid) ORDER BY name`, [row.institute_id, row.course_id]),
        db_1.default.query(`SELECT id, name FROM public.branches WHERE institute_id = $1::uuid AND (status = 'active' OR id = $2::uuid) ORDER BY name`, [row.institute_id, row.branch_id]),
        db_1.default.query(`SELECT id, name, course_id, branch_id
       FROM public.batches
       WHERE institute_id = $1::uuid
         AND (LOWER(status) IN ('upcoming', 'ongoing') OR id = $2::uuid)
       ORDER BY name`, [row.institute_id, row.batch_id]),
        db_1.default.query(`SELECT file_name, storage_key, mime_type, verification, reviewer_note FROM public.application_documents WHERE application_id = $1::uuid AND storage_key IS NOT NULL ORDER BY file_name`, [row.application_id]),
        db_1.default.query(`SELECT id, name, component_type, amount, tax_percent,
              TO_CHAR(due_date, 'YYYY-MM-DD') AS due_date, is_payable_on_apply, is_refundable
       FROM public.fee_components
       WHERE institute_id = $1::uuid AND course_id = $2::uuid AND (branch_id IS NULL OR branch_id = $3::uuid)
       ORDER BY sort_order, name`, [row.institute_id, row.course_id, row.branch_id]),
        db_1.default.query(`SELECT payment.id, payment.receipt_no, payment.amount, payment.currency, payment.method, payment.status,
              payment.provider_payment_id AS reference, payment.payment_category, payment.notes,
              payment.cancelled_at, payment.cancellation_reason, payment.paid_at, payment.created_at,
              payment.raw_response->>'installment_count' AS installment_count,
              payment.raw_response->>'offline_payment_proof_file_name' AS proof_file_name,
              component.name AS fee_component,
              COALESCE((SELECT SUM(r.amount) FROM public.admission_refunds r WHERE r.payment_id = payment.id AND r.status = 'processed'), 0) AS refunded_amount
       FROM public.payments AS payment LEFT JOIN public.fee_components AS component ON component.id = payment.fee_component_id
       WHERE payment.application_id = $1::uuid AND payment.institute_id = $2::uuid
       ORDER BY COALESCE(payment.paid_at, payment.created_at) DESC`, [row.application_id, row.institute_id]),
        db_1.default.query(`SELECT id, amount, currency, reason, notes, mode, provider_refund_id, manual_reference, status, processed_at, created_at
       FROM public.admission_refunds
       WHERE application_id = $1::uuid AND institute_id = $2::uuid
       ORDER BY created_at DESC`, [row.application_id, row.institute_id]),
    ]);
    let razorpayAvailable = false;
    try {
        razorpayAvailable = Boolean(await (0, paymentGatewayService_1.getActiveInstituteRazorpay)(row.institute_id));
    }
    catch (error) {
        logger.warn({ error, instituteId: row.institute_id }, 'Could not check student payment gateway availability');
    }
    const feeSummary = await (0, feeLedgerHelper_1.getApplicationFeeSummary)(db_1.default, row.institute_id, row.application_id);
    const instituteConfig = await (0, instituteConfigHelper_1.getInstituteConfig)(db_1.default, row.institute_id);
    const courseInstallmentConfig = row.course_installment_config &&
        typeof row.course_installment_config === 'object'
        ? {
            ...row.course_installment_config,
            allow_installments: row.course_installment_config.allow_installments !== false &&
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
            withdrawal_requested_at: typeof answers.withdrawal_requested_at === 'string' ? answers.withdrawal_requested_at : null,
        },
        courses: courses.rows,
        branches: branches.rows,
        batches: batches.rows,
        documents: documents.rows,
        fees: fees.rows,
        payments: payments.rows,
        refunds: refunds.rows,
        fee_summary: feeSummary,
        course_installment_config: courseInstallmentConfig,
        payment_method_settings: instituteConfig.payment_method_settings,
        payment_gateway_available: razorpayAvailable,
        declaration_accepted: Boolean(row.declaration_accepted),
    };
};
const studentAuthService = {
    login: async (req, res) => {
        const { email, password, slug } = req.body;
        try {
            const result = await db_1.default.query(`SELECT applicant.id AS applicant_id, institute.id AS institute_id,
                institute.slug AS institute_slug, institute.name AS institute_name,
                COALESCE(NULLIF(institute.logo_url, ''), institute.settings::jsonb ->> 'logo_url') AS institute_logo_url,
                institute.settings::jsonb ->> 'branding_name' AS branding_name,
                institute.settings::jsonb ->> 'favicon_url' AS favicon_url,
                applicant.email, applicant.phone, applicant.name AS student_name, applicant.password_hash,
                application.id AS application_id, application.application_no, application.status AS application_status,
                course.name AS course_name, branch.name AS branch_name, batch.name AS batch_name
         FROM public.applicants AS applicant
         JOIN public.applications AS application ON application.applicant_id = applicant.id
         JOIN public.institutes AS institute ON institute.id = application.institute_id
         LEFT JOIN public.courses AS course ON course.id = application.course_id
         LEFT JOIN public.branches AS branch ON branch.id = application.branch_id
         LEFT JOIN public.batches AS batch ON batch.id = application.batch_id
         WHERE LOWER(institute.slug) = $1 AND institute.status = 'active'
           AND LOWER(applicant.email) = $2
         ORDER BY application.submitted_at DESC NULLS LAST, application.created_at DESC
         LIMIT 1`, [slug, email]);
            const student = result.rows[0];
            if (!student?.password_hash || !(await bcryptjs_1.default.compare(password, student.password_hash))) {
                res.status(401).json({ success: false, message: 'Invalid email or password' });
                return;
            }
            const instituteConfig = await (0, instituteConfigHelper_1.getInstituteConfig)(db_1.default, student.institute_id);
            if (!instituteConfig.system_wide_settings.enable_student_portal) {
                res.status(403).json({
                    success: false,
                    message: 'Student Portal login is currently disabled by your institution.',
                });
                return;
            }
            const studentStatusRes = await db_1.default.query(`SELECT status FROM public.students
         WHERE institute_id = $1::uuid
           AND (applicant_id = $2::uuid OR application_id = $3::uuid)
         ORDER BY created_at DESC
         LIMIT 1`, [student.institute_id, student.applicant_id, student.application_id]);
            const portalStudentStatus = (studentStatusRes.rows[0]?.status || '').toLowerCase();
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
            const token = jsonwebtoken_1.default.sign({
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
            }, await (0, passport_1.getJwtSecret)(), { expiresIn: '24h' });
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
        }
        catch (error) {
            logger.error({ error, slug }, 'Student login failed');
            res.status(500).json({ success: false, message: 'Unable to sign in right now' });
        }
    },
    getProfile: async (req, res) => {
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
        }
        catch (error) {
            logger.error({ error, applicantId: identity.applicantId }, 'Could not load student profile');
            res.status(500).json({ success: false, message: 'Unable to load your profile right now' });
        }
    },
    getAttendanceQrToken: async (req, res) => {
        const identity = getStudentIdentity(req);
        if (!identity) {
            res.status(403).json({ success: false, message: 'A student session is required' });
            return;
        }
        try {
            const result = await db_1.default.query(`SELECT s.id
         FROM public.students AS s
         WHERE s.institute_id = $1::uuid
           AND s.applicant_id = $2::uuid
           AND ($3::uuid IS NULL OR s.application_id = $3::uuid)
           AND LOWER(COALESCE(s.status, 'active')) = 'active'
         ORDER BY s.created_at DESC
         LIMIT 1`, [identity.instituteId, identity.applicantId, identity.applicationId]);
            const student = result.rows[0];
            if (!student) {
                res.status(404).json({ success: false, message: 'Your active student record was not found' });
                return;
            }
            const token = await (0, studentAttendanceCardQr_1.createStudentAttendanceCardQrToken)(identity.instituteId, student.id);
            res.status(200).json({
                success: true,
                data: { token },
            });
        }
        catch (error) {
            logger.error({ error, applicantId: identity.applicantId }, 'Could not issue student attendance QR token');
            res.status(500).json({ success: false, message: 'Unable to create your attendance QR code' });
        }
    },
    getAttendance: async (req, res) => {
        const identity = getStudentIdentity(req);
        if (!identity) {
            res.status(403).json({ success: false, message: 'A student session is required' });
            return;
        }
        try {
            const result = await db_1.default.query(`WITH portal_student AS (
           SELECT id
           FROM public.students
           WHERE institute_id = $1::uuid
             AND (applicant_id = $2::uuid OR application_id = $3::uuid)
           ORDER BY CASE WHEN application_id = $3::uuid THEN 0 ELSE 1 END,
                    created_at DESC
           LIMIT 1
         )
         SELECT to_char(sa.attendance_date, 'YYYY-MM-DD') AS attendance_date,
                sa.status, sa.remarks, c.name AS course_name,
                b.name AS batch_name, subject.name AS subject_name,
                slot.start_time AS lecture_start_time, slot.end_time AS lecture_end_time,
                CASE WHEN sa.timetable_slot_id IS NOT NULL
                     THEN COALESCE(marked_profile.full_name, marked_teacher.name, slot_profile.full_name, slot_teacher.name)
                END AS teacher_name
         FROM portal_student ps
         JOIN public.student_attendance sa
           ON sa.student_id = ps.id AND sa.institute_id = $1::uuid
         LEFT JOIN public.courses c ON c.id = sa.course_id
         LEFT JOIN public.batches b ON b.id = sa.batch_id
         LEFT JOIN public.subjects subject ON subject.id = sa.subject_id
         LEFT JOIN public.timetable_slots slot ON slot.id = sa.timetable_slot_id
         LEFT JOIN public.staff_profiles slot_profile
           ON slot_profile.id = slot.staff_id AND slot_profile.institute_id = sa.institute_id
         LEFT JOIN public.institute_users slot_teacher
           ON slot_teacher.id = slot.teacher_user_id AND slot_teacher.institute_id = sa.institute_id
         LEFT JOIN public.institute_users marked_teacher
           ON marked_teacher.id = sa.marked_by AND marked_teacher.institute_id = sa.institute_id
         LEFT JOIN public.staff_profiles marked_profile
           ON marked_profile.user_id = sa.marked_by AND marked_profile.institute_id = sa.institute_id
         ORDER BY sa.attendance_date DESC, sa.created_at DESC
         LIMIT 500`, [identity.instituteId, identity.applicantId, identity.applicationId]);
            const dailyResult = await db_1.default.query(`SELECT to_char(daily.attendance_date, 'YYYY-MM-DD') AS attendance_date,
                daily.status, daily.check_in_time, daily.check_out_time
         FROM public.student_daily_attendance AS daily
         WHERE daily.institute_id = $1::uuid
           AND daily.student_id = (
             SELECT id
             FROM public.students
             WHERE institute_id = $1::uuid
               AND (applicant_id = $2::uuid OR application_id = $3::uuid)
             ORDER BY CASE WHEN application_id = $3::uuid THEN 0 ELSE 1 END,
                      created_at DESC
             LIMIT 1
           )
           AND daily.attendance_date = CURRENT_DATE
         LIMIT 1`, [identity.instituteId, identity.applicantId, identity.applicationId]);
            const attendance = result.rows;
            const total = attendance.length;
            const attended = attendance.filter((entry) => entry.status === 'present' || entry.status === 'late').length;
            res.status(200).json({
                success: true,
                data: {
                    attendance,
                    daily_attendance: dailyResult.rows[0] || null,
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
        }
        catch (error) {
            logger.error({ error, applicantId: identity.applicantId }, 'Could not load student attendance');
            res.status(500).json({ success: false, message: 'Unable to load your attendance right now' });
        }
    },
    getTimetable: async (req, res) => {
        const identity = getStudentIdentity(req);
        if (!identity) {
            res.status(403).json({ success: false, message: 'A student session is required' });
            return;
        }
        try {
            await (0, ensureStaffTeacherSchema_1.ensureStaffTeacherSchema)();
            const result = await db_1.default.query(`WITH portal_student AS (
           SELECT id, application_id, batch_id, course_id
           FROM public.students
           WHERE institute_id = $1::uuid
             AND (applicant_id = $2::uuid OR application_id = $3::uuid)
           ORDER BY CASE WHEN application_id = $3::uuid THEN 0 ELSE 1 END,
                    created_at DESC
           LIMIT 1
         ),
         active_enrollments AS (
           SELECT DISTINCT enrollment.batch_id, enrollment.course_id,
                  COALESCE(enrollment.subject_ids, '[]'::jsonb) AS subject_ids,
                  enrollment.enrolled_at, enrollment.completed_at
           FROM public.student_enrollments AS enrollment
           JOIN portal_student AS student ON student.id = enrollment.student_id
           WHERE enrollment.institute_id = $1::uuid
             AND enrollment.batch_id IS NOT NULL
             AND LOWER(COALESCE(enrollment.status, 'active')) = 'active'
         ),
         batch_memberships AS (
           SELECT DISTINCT enrolled_batch.batch_id,
                  COALESCE(application.course_id, batch.course_id) AS course_id,
                  '[]'::jsonb AS subject_ids,
                  COALESCE(enrolled_batch.enrollment_date, CURRENT_DATE) AS enrolled_at,
                  NULL::date AS completed_at
           FROM public.applications AS application
           JOIN public.batch_students AS enrolled_batch
             ON enrolled_batch.application_id = application.id
            AND enrolled_batch.institute_id = application.institute_id
           JOIN public.batches AS batch
             ON batch.id = enrolled_batch.batch_id
            AND batch.institute_id = enrolled_batch.institute_id
           WHERE application.applicant_id = $2::uuid
             AND application.institute_id = $1::uuid
             AND LOWER(application.status) IN ('approved', 'admitted')
             AND LOWER(COALESCE(enrolled_batch.status, 'active')) = 'active'
             AND NOT EXISTS (
               SELECT 1
               FROM active_enrollments AS enrollment
               WHERE enrollment.batch_id = enrolled_batch.batch_id
             )
         ),
         legacy_memberships AS (
           SELECT student.batch_id, COALESCE(student.course_id, batch.course_id) AS course_id,
                  '[]'::jsonb AS subject_ids, NULL::date AS enrolled_at, NULL::date AS completed_at
           FROM portal_student AS student
           LEFT JOIN public.batches AS batch
             ON batch.id = student.batch_id AND batch.institute_id = $1::uuid
           WHERE student.batch_id IS NOT NULL
             AND NOT EXISTS (
               SELECT 1 FROM active_enrollments AS enrollment
               WHERE enrollment.batch_id = student.batch_id
             )
             AND NOT EXISTS (
               SELECT 1 FROM batch_memberships AS membership
               WHERE membership.batch_id = student.batch_id
             )
         ),
         memberships AS (
           SELECT * FROM active_enrollments
           UNION ALL
           SELECT * FROM batch_memberships
           UNION ALL
           SELECT * FROM legacy_memberships
         )
         SELECT DISTINCT ON (slot.id)
                slot.id, slot.class_date, slot.day_of_week, slot.start_time, slot.end_time, slot.room_no, slot.slot_type,
                batch.id AS batch_id, batch.name AS batch_name, batch.code AS batch_code,
                course.id AS course_id, course.name AS course_name,
                subject.id AS subject_id, subject.name AS subject_name, subject.code AS subject_code,
                COALESCE(NULLIF(profile.full_name, ''), NULLIF(teacher.name, ''), teacher.email) AS teacher_name
         FROM memberships AS membership
         JOIN public.batches AS batch
           ON batch.id = membership.batch_id AND batch.institute_id = $1::uuid
         JOIN public.timetable_slots AS slot
           ON slot.batch_id = batch.id
          AND slot.institute_id = $1::uuid
          AND slot.is_active = TRUE
          AND slot.subject_id IS NOT NULL
          AND (slot.effective_from IS NULL OR slot.effective_from <= CURRENT_DATE)
          AND (slot.effective_to IS NULL OR slot.effective_to >= CURRENT_DATE)
         JOIN public.subjects AS subject
           ON subject.id = slot.subject_id AND subject.institute_id = $1::uuid
         LEFT JOIN public.courses AS course
           ON course.id = COALESCE(slot.course_id, membership.course_id, batch.course_id)
          AND course.institute_id = $1::uuid
         LEFT JOIN public.staff_profiles AS profile
           ON profile.id = slot.staff_id AND profile.institute_id = $1::uuid
         LEFT JOIN public.institute_users AS teacher
           ON teacher.id = slot.teacher_user_id AND teacher.institute_id = $1::uuid
         WHERE LOWER(COALESCE(batch.status, 'active')) = 'active'
           AND COALESCE(membership.enrolled_at, CURRENT_DATE) <= CURRENT_DATE
           AND COALESCE(membership.completed_at, CURRENT_DATE) >= CURRENT_DATE
           AND (slot.class_date IS NULL OR slot.class_date >= CURRENT_DATE)
           AND (membership.course_id IS NULL OR slot.course_id IS NULL OR slot.course_id = membership.course_id)
           AND (
             COALESCE(membership.subject_ids, '[]'::jsonb) = '[]'::jsonb
             OR COALESCE(membership.subject_ids, '[]'::jsonb) @> jsonb_build_array(slot.subject_id::text)
           )
         ORDER BY slot.id, membership.course_id NULLS LAST
         LIMIT 500`, [identity.instituteId, identity.applicantId, identity.applicationId]);
            res.status(200).json({ success: true, data: result.rows });
        }
        catch (error) {
            logger.error({ error, applicantId: identity.applicantId }, 'Could not load student timetable');
            res.status(500).json({ success: false, message: 'Unable to load your lecture schedule' });
        }
    },
    getCalendar: async (req, res) => {
        const identity = getStudentIdentity(req);
        if (!identity) {
            res.status(403).json({ success: false, message: 'A student session is required' });
            return;
        }
        const parsedYear = zod_1.z.coerce.number().int().min(1900).max(9998).safeParse(req.query.year ?? new Date().getFullYear());
        if (!parsedYear.success) {
            res.status(400).json({ success: false, message: 'Invalid calendar year' });
            return;
        }
        const yearStart = `${parsedYear.data}-01-01`;
        const nextYearStart = `${parsedYear.data + 1}-01-01`;
        try {
            const [holidays, leaves, leaveTypes] = await Promise.all([
                db_1.default.query(`SELECT id, title,
                  to_char(holiday_date, 'YYYY-MM-DD') AS holiday_date,
                  to_char(end_date, 'YYYY-MM-DD') AS end_date,
                  holiday_type, applies_to, description
           FROM public.institute_holidays
           WHERE institute_id = $1::uuid
             AND holiday_date < $3::date
             AND COALESCE(end_date, holiday_date) >= $2::date
             AND applies_to IN ('all', 'students')
           ORDER BY holiday_date, title`, [identity.instituteId, yearStart, nextYearStart]),
                db_1.default.query(`WITH portal_student AS (
             SELECT id
             FROM public.students
             WHERE institute_id = $1::uuid
               AND (applicant_id = $2::uuid OR application_id = $3::uuid)
             ORDER BY CASE WHEN application_id = $3::uuid THEN 0 ELSE 1 END,
                      created_at DESC
             LIMIT 1
           )
           SELECT lr.id, lr.applicant_type,
                  to_char(lr.start_date, 'YYYY-MM-DD') AS start_date,
                  to_char(lr.end_date, 'YYYY-MM-DD') AS end_date,
                  lr.status, lr.reason, lr.review_remarks,
                  lt.name AS leave_type_name
           FROM public.employee_leave_requests lr
           JOIN portal_student ps ON ps.id = lr.student_id
           JOIN public.employee_leave_types lt ON lt.id = lr.leave_type_id
           WHERE lr.institute_id = $1::uuid
             AND lr.applicant_type = 'student'
             AND lr.start_date < $5::date
             AND lr.end_date >= $4::date
           ORDER BY lr.start_date, lr.created_at`, [identity.instituteId, identity.applicantId, identity.applicationId, yearStart, nextYearStart]),
                db_1.default.query(`SELECT id, name, code
           FROM public.employee_leave_types
           WHERE institute_id = $1::uuid AND is_active = TRUE
           ORDER BY name`, [identity.instituteId]),
            ]);
            res.status(200).json({
                success: true,
                data: {
                    year: parsedYear.data,
                    holidays: holidays.rows,
                    leaves: leaves.rows,
                    leave_types: leaveTypes.rows,
                },
            });
        }
        catch (error) {
            logger.error({ error, applicantId: identity.applicantId }, 'Could not load student leave and holiday calendar');
            res.status(500).json({ success: false, message: 'Unable to load your leave and holiday calendar' });
        }
    },
    submitLeaveRequest: async (req, res) => {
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
        try {
            const validStartDate = await db_1.default.query('SELECT $1::date >= CURRENT_DATE AS valid', [parsed.data.start_date]);
            if (!validStartDate.rows[0]?.valid) {
                res.status(400).json({ success: false, message: 'Leave cannot start on a past date.' });
                return;
            }
            const studentResult = await db_1.default.query(`SELECT id, branch_id
         FROM public.students
         WHERE institute_id = $1::uuid
           AND (applicant_id = $2::uuid OR application_id = $3::uuid)
           AND LOWER(COALESCE(status, 'active')) = 'active'
         ORDER BY CASE WHEN application_id = $3::uuid THEN 0 ELSE 1 END,
                  created_at DESC
         LIMIT 1`, [identity.instituteId, identity.applicantId, identity.applicationId]);
            const student = studentResult.rows[0];
            if (!student) {
                res.status(404).json({ success: false, message: 'Your active student profile was not found' });
                return;
            }
            const created = await db_1.default.query(`SELECT * FROM public.attendance_create_leave_request(
           $1::uuid, $2::uuid, 'student'::text, $3::uuid, $4::uuid,
           $5::date, $6::date, $7::text, NULL::text
         )`, [
                identity.instituteId,
                student.branch_id,
                student.id,
                parsed.data.leave_type_id,
                parsed.data.start_date,
                parsed.data.end_date,
                parsed.data.reason,
            ]);
            if (!created.rows[0]) {
                res.status(400).json({ success: false, message: 'Selected leave type is unavailable' });
                return;
            }
            res.status(201).json({ success: true, data: created.rows[0], message: 'Leave request submitted.' });
        }
        catch (error) {
            logger.error({ error, applicantId: identity.applicantId }, 'Could not submit student leave request');
            res.status(500).json({ success: false, message: 'Unable to submit your leave request' });
        }
    },
    getEnrolledCourses: async (req, res) => {
        const identity = getStudentIdentity(req);
        if (!identity) {
            res.status(403).json({ success: false, message: 'A student session is required' });
            return;
        }
        try {
            const result = await db_1.default.query(`SELECT
          application.id AS application_id,
          application.application_no,
          application.status AS application_status,
          course.id AS course_id,
          course.code AS course_code,
          course.name AS course_name,
          course.level AS course_level,
          course.description AS course_description,
          course.syllabus AS course_syllabus,
          course.brochure_url,
          course.extra ->> 'materials_resources' AS materials_resources,
          COALESCE((
            SELECT json_agg(json_build_object(
              'id', subject.id,
              'code', subject.code,
              'name', subject.name,
              'type', subject.type,
              'credits', subject.credits,
              'is_mandatory', course_subject.is_mandatory
            ) ORDER BY subject.name)
            FROM public.course_subjects AS course_subject
            JOIN public.subjects AS subject
              ON subject.id = course_subject.subject_id
             AND subject.institute_id = course_subject.institute_id
            WHERE course_subject.course_id = course.id
              AND course_subject.institute_id = application.institute_id
              AND LOWER(COALESCE(subject.status, 'active')) = 'active'
          ), '[]'::json) AS course_subjects,
          branch.name AS branch_name,
          batch.id AS batch_id,
          batch.code AS batch_code,
          batch.name AS batch_name,
          batch.start_date,
          batch.end_date,
          batch.start_time,
          batch.end_time,
          batch.days_of_week,
          batch.classroom,
          batch.teacher_name
        FROM public.applications AS application
        LEFT JOIN LATERAL (
          SELECT enrolled_batch.batch_id
          FROM public.batch_students AS enrolled_batch
          WHERE enrolled_batch.application_id = application.id
            AND enrolled_batch.institute_id = application.institute_id
            AND LOWER(enrolled_batch.status) = 'active'
          ORDER BY enrolled_batch.updated_at DESC NULLS LAST, enrolled_batch.created_at DESC
          LIMIT 1
        ) current_enrollment ON true
        LEFT JOIN public.batches AS batch
          ON batch.id = COALESCE(current_enrollment.batch_id, application.batch_id)
          AND batch.institute_id = application.institute_id
        LEFT JOIN public.courses AS course
          ON course.id = COALESCE(application.course_id, batch.course_id)
          AND course.institute_id = application.institute_id
        LEFT JOIN public.branches AS branch
          ON branch.id = COALESCE(batch.branch_id, application.branch_id)
          AND branch.institute_id = application.institute_id
        WHERE application.applicant_id = $1::uuid
          AND application.institute_id = $2::uuid
          AND LOWER(application.status) IN ('approved', 'admitted')
        ORDER BY application.created_at DESC, application.id`, [identity.applicantId, identity.instituteId]);
            if (result.rows.length === 0) {
                res.status(403).json({
                    success: false,
                    message: 'Enrolled course details are available after your application is approved.',
                });
                return;
            }
            const courseIds = Array.from(new Set(result.rows.map((r) => r.course_id).filter((id) => typeof id === 'string')));
            let materialsByCourse = {};
            if (courseIds.length > 0) {
                try {
                    const matRes = await db_1.default.query(`SELECT id, course_id, batch_id, subject_id, title, description, material_type,
               file_url, file_name, external_url, uploaded_by_name, created_at
             FROM public.study_materials
             WHERE institute_id = $1::uuid
               AND course_id = ANY($2::uuid[])
               AND is_published = TRUE
             ORDER BY created_at DESC`, [identity.instituteId, courseIds]);
                    for (const mat of matRes.rows) {
                        const cid = String(mat.course_id);
                        if (!materialsByCourse[cid])
                            materialsByCourse[cid] = [];
                        materialsByCourse[cid].push(mat);
                    }
                }
                catch {
                    // Table may not exist on fresh DB until first ensured
                }
            }
            const enriched = result.rows.map((row) => ({
                ...row,
                uploaded_materials: (materialsByCourse[String(row.course_id)] || []).filter((m) => !m.batch_id || !row.batch_id || m.batch_id === row.batch_id),
            }));
            res.json({ success: true, data: enriched });
        }
        catch (error) {
            logger.error({ error, applicantId: identity.applicantId }, 'Could not load enrolled courses');
            res.status(500).json({ success: false, message: 'Unable to load your enrolled course details' });
        }
    },
    removeDocument: async (req, res) => {
        const identity = getStudentIdentity(req);
        const documentType = req.params.documentType;
        if (!identity || typeof documentType !== 'string' || !managedDocumentTypes.has(documentType)) {
            res.status(identity ? 400 : 403).json({ success: false, message: 'Invalid document type or student session' });
            return;
        }
        const client = await db_1.default.connect();
        let applicationId = identity.applicationId;
        let applicationNo = '';
        try {
            await client.query('BEGIN');
            const application = await client.query(`SELECT id, application_no FROM public.applications
         WHERE applicant_id = $1::uuid AND institute_id = $2::uuid
           AND ($3::uuid IS NULL OR id = $3::uuid)
         ORDER BY submitted_at DESC NULLS LAST, created_at DESC LIMIT 1 FOR UPDATE`, [identity.applicantId, identity.instituteId, identity.applicationId]);
            const selected = application.rows[0];
            if (!selected) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Student admission profile was not found' });
                return;
            }
            applicationId = selected.id;
            applicationNo = selected.application_no;
            const removed = await client.query(`DELETE FROM public.application_documents
         WHERE application_id = $1::uuid AND institute_id = $2::uuid AND storage_key LIKE $3
         RETURNING storage_key`, [applicationId, identity.instituteId, `uploads/${applicationNo}/${documentType}/%`]);
            await client.query('COMMIT');
            const paths = removed.rows.map(document => getUploadPath(document.storage_key, applicationNo)).filter((value) => Boolean(value));
            await Promise.all(paths.map(filePath => (0, promises_1.unlink)(filePath).catch(error => {
                logger.warn({ error, filePath }, 'Could not remove uploaded student document file');
            })));
            const profile = await getStudentProfile(identity.applicantId, identity.instituteId, applicationId);
            res.json({ success: true, message: 'Document removed successfully', data: profile });
        }
        catch (error) {
            await client.query('ROLLBACK').catch(() => undefined);
            logger.error({ error, applicantId: identity.applicantId, documentType }, 'Could not remove student document');
            res.status(500).json({ success: false, message: 'Unable to remove the document right now' });
        }
        finally {
            client.release();
        }
    },
    updateProfile: async (req, res) => {
        const identity = getStudentIdentity(req);
        if (!identity) {
            res.status(403).json({ success: false, message: 'A student session is required' });
            return;
        }
        const data = req.body;
        const client = await db_1.default.connect();
        const savedFilePaths = [];
        const oldFilePaths = [];
        let transactionCommitted = false;
        try {
            await client.query('BEGIN');
            const application = await client.query(`SELECT application.id, application.application_no FROM public.applications AS application
         WHERE application.applicant_id = $1::uuid AND application.institute_id = $2::uuid
           AND ($3::uuid IS NULL OR application.id = $3::uuid)
         ORDER BY application.submitted_at DESC NULLS LAST, application.created_at DESC
         LIMIT 1 FOR UPDATE`, [identity.applicantId, identity.instituteId, identity.applicationId]);
            const applicationId = application.rows[0]?.id;
            if (!applicationId) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Student admission profile was not found' });
                return;
            }
            await client.query(`UPDATE public.applicants SET name = $1, phone = $2 WHERE id = $3::uuid`, [data.student_name, data.phone, identity.applicantId]);
            await client.query(`UPDATE public.applications SET
           student_name = $1, date_of_birth = $2::date, gender = $3,
           guardian_name = $4, guardian_phone = $5, guardian_email = $6,
           academic_year = $18,
           blood_group = $19, religion = $20, category = $21, caste = $22,
           mother_tongue = $23, languages_known = $24,
           answers = COALESCE(answers, '{}'::jsonb) || jsonb_build_object(
             'student_phone', $7::text,
             'address', $8::text, 'city', $9::text,
             'state', $10::text, 'pincode', $11::text,
             'previous_school', $12::text, 'previous_marks', $13::text, 'remarks', $14::text,
             'guardian_relationship', $25::text, 'guardian_occupation', $26::text,
             'father_name', $27::text, 'mother_name', $28::text,
             'permanent_address', $29::text, 'academic_records', $30::jsonb
           )
         WHERE id = $15::uuid AND applicant_id = $16::uuid AND institute_id = $17::uuid`, [
                data.student_name, data.date_of_birth, data.gender, data.guardian_name,
                data.guardian_phone, data.guardian_email, data.phone, data.address, data.city,
                data.state, data.pincode, data.previous_school, data.previous_marks, data.remarks,
                applicationId, identity.applicantId, identity.instituteId, data.academic_year,
                data.blood_group, data.religion, data.category, data.caste, data.mother_tongue,
                data.languages_known,
                data.guardian_relationship, data.guardian_occupation, data.father_name, data.mother_name,
                data.permanent_address, JSON.stringify(data.academic_records),
            ]);
            for (const document of data.documents || []) {
                const existingDocuments = await client.query(`SELECT storage_key FROM public.application_documents
           WHERE application_id = $1::uuid AND storage_key LIKE $2`, [applicationId, `uploads/${application.rows[0].application_no}/${document.document_type}/%`]);
                for (const existing of existingDocuments.rows) {
                    const oldPath = getUploadPath(existing.storage_key, application.rows[0].application_no);
                    if (oldPath)
                        oldFilePaths.push(oldPath);
                }
                await client.query(`DELETE FROM public.application_documents WHERE application_id = $1::uuid AND storage_key LIKE $2`, [applicationId, `uploads/${application.rows[0].application_no}/${document.document_type}/%`]);
                const extension = documentExtensions[document.mime_type];
                const generatedFileName = `${(0, node_crypto_1.randomUUID)()}.${extension}`;
                const storageKey = node_path_1.default.posix.join('uploads', application.rows[0].application_no, document.document_type, generatedFileName);
                const filePath = node_path_1.default.resolve(__dirname, '../../uploads', application.rows[0].application_no, document.document_type, generatedFileName);
                await (0, promises_1.mkdir)(node_path_1.default.dirname(filePath), { recursive: true });
                await (0, promises_1.writeFile)(filePath, Buffer.from(document.content_base64, 'base64'), { flag: 'wx' });
                savedFilePaths.push(filePath);
                await client.query(`INSERT INTO public.application_documents (
            institute_id, application_id, file_name, storage_key, mime_type, verification, reviewer_note
          ) VALUES ($1::uuid, $2::uuid, $3, $4, $5, 'pending', NULL)`, [identity.instituteId, applicationId, document.name, storageKey, document.mime_type]);
            }
            if ((data.documents || []).length > 0) {
                await client.query(`INSERT INTO public.application_status_history (
             institute_id, application_id, from_status, to_status, remarks, visible_to_applicant, changed_at
           )
           SELECT $1::uuid, id, status, status, 'Student uploaded/replaced admission document(s) for verification', true, CURRENT_DATE
           FROM public.applications
           WHERE id = $2::uuid`, [identity.instituteId, applicationId]);
            }
            await client.query('COMMIT');
            transactionCommitted = true;
            await Promise.all(oldFilePaths.map(filePath => (0, promises_1.unlink)(filePath).catch(() => undefined)));
            const profile = await getStudentProfile(identity.applicantId, identity.instituteId, applicationId);
            res.json({ success: true, message: 'Profile updated successfully', data: profile });
        }
        catch (error) {
            if (!transactionCommitted) {
                await client.query('ROLLBACK').catch(() => undefined);
                await Promise.all(savedFilePaths.map(filePath => (0, promises_1.unlink)(filePath).catch(() => undefined)));
            }
            logger.error({ error, applicantId: identity.applicantId }, 'Could not update student profile');
            const databaseError = error;
            if (databaseError.code === '23505') {
                res.status(409).json({ success: false, message: 'That email address is already used by another account' });
                return;
            }
            res.status(500).json({ success: false, message: 'Unable to save your profile right now' });
        }
        finally {
            client.release();
        }
    },
    createPaymentOrder: async (req, res) => {
        const identity = getStudentIdentity(req);
        if (!identity) {
            res.status(403).json({ success: false, message: 'A student session is required' });
            return;
        }
        let gateway;
        try {
            gateway = await (0, paymentGatewayService_1.getActiveInstituteRazorpay)(identity.instituteId);
        }
        catch (error) {
            logger.error({ error, applicantId: identity.applicantId }, 'Could not load student payment gateway');
            res.status(500).json({ success: false, message: 'Unable to load the payment gateway right now' });
            return;
        }
        if (!gateway) {
            res.status(400).json({ success: false, message: 'Online payments are not currently available. Please use the offline payment option.' });
            return;
        }
        const plan = req.body;
        const client = await db_1.default.connect();
        let reservedPaymentId = null;
        let paymentContext = null;
        let orderAmount = 0;
        try {
            await client.query('BEGIN');
            const applicationResult = await client.query(`SELECT application.id AS application_id, application.application_no,
                application.status AS application_status,
                application.course_id, application.branch_id,
                applicant.email, applicant.phone, application.student_name,
                course.name AS course_name,
                course.extra->'installment_config' AS course_installment_config,
                institute.name AS institute_name
         FROM public.applications AS application
         JOIN public.applicants AS applicant ON applicant.id = application.applicant_id
         JOIN public.institutes AS institute ON institute.id = application.institute_id
         LEFT JOIN public.courses AS course ON course.id = application.course_id
         WHERE application.applicant_id = $1::uuid AND application.institute_id = $2::uuid
           AND ($3::uuid IS NULL OR application.id = $3::uuid)
         ORDER BY application.submitted_at DESC NULLS LAST, application.created_at DESC
         LIMIT 1 FOR UPDATE OF application`, [identity.applicantId, identity.instituteId, identity.applicationId]);
            const application = applicationResult.rows[0];
            if (!application) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Student admission profile was not found' });
                return;
            }
            if (['withdrawn', 'rejected'].includes(String(application.application_status || '').toLowerCase())) {
                await client.query('ROLLBACK');
                res.status(400).json({ success: false, message: 'Fee payments are disabled because this admission is cancelled or rejected.' });
                return;
            }
            await client.query(`UPDATE public.payments SET status = 'failed'
         WHERE application_id = $1::uuid AND institute_id = $2::uuid
           AND provider = 'razorpay' AND status = 'pending'
           AND created_at < NOW() - INTERVAL '20 minutes'`, [application.application_id, identity.instituteId]);
            const pending = await client.query(`SELECT id FROM public.payments WHERE application_id = $1::uuid AND institute_id = $2::uuid
           AND provider = 'razorpay' AND status = 'pending' LIMIT 1`, [application.application_id, identity.instituteId]);
            if (pending.rowCount) {
                await client.query('ROLLBACK');
                res.status(409).json({ success: false, message: 'A payment is already in progress. Finish or cancel it before starting another.' });
                return;
            }
            const pendingOffline = await client.query(`SELECT id FROM public.payments WHERE application_id = $1::uuid AND institute_id = $2::uuid
           AND provider = 'manual' AND status = 'pending'
           AND raw_response->>'student_offline_submission' = 'true'
         LIMIT 1`, [application.application_id, identity.instituteId]);
            if (pendingOffline.rowCount) {
                await client.query('ROLLBACK');
                res.status(409).json({ success: false, message: 'Your offline payment details are awaiting institute confirmation. Contact the institute before starting another payment.' });
                return;
            }
            const preparedPlan = await prepareStudentInstallmentPlan(client, identity.instituteId, application, plan);
            if (preparedPlan?.error) {
                await client.query('ROLLBACK');
                res.status(400).json({ success: false, message: preparedPlan.error });
                return;
            }
            const feeSummary = preparedPlan?.summary ??
                await (0, feeLedgerHelper_1.getApplicationFeeSummary)(client, identity.instituteId, application.application_id);
            const balanceCheck = (0, feeLedgerHelper_1.validateApplicationPayableBalance)(feeSummary, application.application_status, 0.01, 'fee');
            if (!balanceCheck.ok) {
                await client.query('ROLLBACK');
                res.status(balanceCheck.status).json({ success: false, message: balanceCheck.message });
                return;
            }
            const outstanding = feeSummary.balance_due;
            if (plan.payment_option === 'full') {
                orderAmount = outstanding;
            }
            else if (feeSummary.installments && feeSummary.installments.length > 0) {
                const nextUnpaid = feeSummary.installments.find((inst) => inst.status !== 'paid' && (0, feeLedgerHelper_1.roundMoney)(inst.amount - inst.paid_amount) > 0.005);
                if (!nextUnpaid) {
                    await client.query('ROLLBACK');
                    res.status(400).json({ success: false, message: 'All installments for this course have already been paid.' });
                    return;
                }
                orderAmount = Math.min(outstanding, (0, feeLedgerHelper_1.roundMoney)(nextUnpaid.amount - nextUnpaid.paid_amount));
            }
            else {
                orderAmount = Math.min(outstanding, Math.ceil((outstanding / plan.installment_count) * 100) / 100);
            }
            orderAmount = Number(orderAmount.toFixed(2));
            const reserved = await (0, feeLedgerHelper_1.createPaymentRecord)(client, {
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
        }
        catch (error) {
            await client.query('ROLLBACK').catch(() => undefined);
            logger.error({ error, applicantId: identity.applicantId }, 'Could not reserve student payment');
            res.status(500).json({ success: false, message: 'Unable to prepare your payment right now' });
            return;
        }
        finally {
            client.release();
        }
        try {
            if (!reservedPaymentId || !paymentContext)
                throw new Error('Payment reservation is unavailable');
            const orderResponse = await fetch('https://api.razorpay.com/v1/orders', {
                method: 'POST',
                headers: {
                    Authorization: `Basic ${Buffer.from(`${gateway.key_id}:${gateway.key_secret}`).toString('base64')}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    amount: Math.round(orderAmount * 100),
                    currency: 'INR',
                    receipt: `stu_${(0, node_crypto_1.randomUUID)().replace(/-/g, '').slice(0, 24)}`,
                    notes: {
                        payment_id: reservedPaymentId,
                        application_id: paymentContext.applicationId,
                        applicant_id: identity.applicantId,
                        institute_id: identity.instituteId,
                    },
                }),
            });
            const orderData = await orderResponse.json();
            if (!orderResponse.ok || !orderData.id) {
                throw new Error(orderData.error?.description || 'Razorpay could not create the payment order');
            }
            await db_1.default.query(`UPDATE public.payments SET provider_order_id = $1, raw_response = COALESCE(raw_response, '{}'::jsonb) || $2::jsonb
         WHERE id = $3::uuid AND institute_id = $4::uuid AND status = 'pending'`, [orderData.id, JSON.stringify({ order_id: orderData.id }), reservedPaymentId, identity.instituteId]);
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
                    prefill: { name: paymentContext.studentName, email: paymentContext.email, contact: paymentContext.phone || '' },
                },
            });
        }
        catch (error) {
            await db_1.default.query(`UPDATE public.payments SET status = 'failed' WHERE id = $1::uuid AND institute_id = $2::uuid AND status = 'pending'`, [reservedPaymentId, identity.instituteId]).catch(() => undefined);
            logger.error({ error, applicantId: identity.applicantId }, 'Could not create student Razorpay order');
            res.status(502).json({ success: false, message: error instanceof Error ? error.message : 'Unable to connect to the payment gateway' });
        }
    },
    saveStudentPayLater: async (req, res) => {
        const identity = getStudentIdentity(req);
        if (!identity) {
            res.status(403).json({ success: false, message: 'A student session is required' });
            return;
        }
        const request = req.body;
        const client = await db_1.default.connect();
        try {
            await client.query('BEGIN');
            const applicationResult = await client.query(`SELECT application.id AS application_id, application.status AS application_status,
                COALESCE(application.course_id, batch.course_id) AS course_id,
                student.id AS student_id,
                course.extra->'installment_config' AS course_installment_config
         FROM public.applications AS application
         LEFT JOIN public.batches AS batch
           ON batch.id = application.batch_id AND batch.institute_id = application.institute_id
         LEFT JOIN public.courses AS course
           ON course.id = COALESCE(application.course_id, batch.course_id)
          AND course.institute_id = application.institute_id
         LEFT JOIN public.students AS student
           ON student.application_id = application.id AND student.institute_id = application.institute_id
         WHERE application.applicant_id = $1::uuid AND application.institute_id = $2::uuid
           AND ($3::uuid IS NULL OR application.id = $3::uuid)
         ORDER BY application.submitted_at DESC NULLS LAST, application.created_at DESC
         LIMIT 1 FOR UPDATE OF application`, [identity.applicantId, identity.instituteId, identity.applicationId]);
            const application = applicationResult.rows[0];
            if (!application) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Student admission profile was not found' });
                return;
            }
            if (['withdrawn', 'rejected'].includes(String(application.application_status || '').toLowerCase())) {
                await client.query('ROLLBACK');
                res.status(400).json({ success: false, message: 'Pay-later scheduling is unavailable for this admission.' });
                return;
            }
            await client.query(`UPDATE public.payments SET status = 'failed'
         WHERE application_id = $1::uuid AND institute_id = $2::uuid
           AND provider = 'razorpay' AND status = 'pending'
           AND created_at < NOW() - INTERVAL '20 minutes'`, [application.application_id, identity.instituteId]);
            const pendingPayment = await client.query(`SELECT id FROM public.payments
         WHERE application_id = $1::uuid AND institute_id = $2::uuid AND status = 'pending'
         LIMIT 1`, [application.application_id, identity.instituteId]);
            if (pendingPayment.rowCount) {
                await client.query('ROLLBACK');
                res.status(409).json({ success: false, message: 'Finish or cancel the pending payment before changing the due date.' });
                return;
            }
            const preparedPlan = await prepareStudentInstallmentPlan(client, identity.instituteId, application, request);
            if (preparedPlan?.error) {
                await client.query('ROLLBACK');
                res.status(400).json({ success: false, message: preparedPlan.error });
                return;
            }
            const nextInstallmentResult = await client.query(`SELECT installment.id, installment.title,
                TO_CHAR(COALESCE((
                  SELECT MAX(previous.due_date)
                  FROM public.student_fee_installments previous
                  WHERE previous.plan_id = installment.plan_id
                    AND previous.institute_id = installment.institute_id
                    AND previous.installment_no < installment.installment_no
                ), CURRENT_DATE), 'YYYY-MM-DD') AS earliest_pay_date
         FROM public.student_fee_installments installment
         WHERE installment.institute_id = $1::uuid
           AND installment.application_id = $2::uuid
           AND installment.status <> 'paid'
           AND installment.amount - installment.paid_amount > 0.005
         ORDER BY installment.installment_no, installment.due_date
         LIMIT 1 FOR UPDATE OF installment`, [identity.instituteId, application.application_id]);
            const nextInstallment = nextInstallmentResult.rows[0];
            if (!nextInstallment) {
                await client.query('ROLLBACK');
                res.status(400).json({ success: false, message: 'There is no unpaid installment to schedule.' });
                return;
            }
            const validPayDate = await client.query(`SELECT $1::date >= CURRENT_DATE AND $1::date >= $2::date AS valid`, [request.pay_by_date, nextInstallment.earliest_pay_date]);
            if (!validPayDate.rows[0]?.valid) {
                await client.query('ROLLBACK');
                res.status(400).json({
                    success: false,
                    message: `Choose a pay-by date on or after ${nextInstallment.earliest_pay_date}.`,
                });
                return;
            }
            const updatedInstallment = await client.query(`UPDATE public.student_fee_installments
         SET due_date = $3::date, updated_at = NOW()
         WHERE id = $1::uuid AND institute_id = $2::uuid
           AND status <> 'paid' AND amount - paid_amount > 0.005
         RETURNING id`, [nextInstallment.id, identity.instituteId, request.pay_by_date]);
            if (!updatedInstallment.rows[0]) {
                await client.query('ROLLBACK');
                res.status(409).json({ success: false, message: 'The unpaid installment changed. Refresh and try again.' });
                return;
            }
            const updatedFeeSummary = await (0, feeLedgerHelper_1.getApplicationFeeSummary)(client, identity.instituteId, application.application_id);
            if (!updatedFeeSummary)
                throw new Error('Unable to refresh the course fee schedule.');
            await client.query('COMMIT');
            const updatedProfile = await getStudentProfile(identity.applicantId, identity.instituteId, application.application_id);
            res.json({
                success: true,
                message: `Pay-by date saved for ${nextInstallment.title}. No payment has been taken.`,
                data: updatedProfile,
            });
        }
        catch (error) {
            await client.query('ROLLBACK').catch(() => undefined);
            logger.error({ error, applicantId: identity.applicantId }, 'Could not save student pay-later date');
            res.status(500).json({ success: false, message: 'Unable to save the pay-later date right now.' });
        }
        finally {
            client.release();
        }
    },
    submitOfflinePayment: async (req, res) => {
        const identity = getStudentIdentity(req);
        if (!identity) {
            res.status(403).json({ success: false, message: 'A student session is required' });
            return;
        }
        const submission = req.body;
        try {
            validateOfflinePaymentProof(submission.offline_payment_proof);
        }
        catch (error) {
            res.status(400).json({
                success: false,
                message: error instanceof Error ? error.message : 'Payment proof file is invalid.',
            });
            return;
        }
        const client = await db_1.default.connect();
        try {
            await client.query('BEGIN');
            const applicationResult = await client.query(`SELECT application.id AS application_id, application.status AS application_status,
                application.course_id, application.branch_id,
                course.extra->'installment_config' AS course_installment_config
         FROM public.applications AS application
         LEFT JOIN public.courses AS course ON course.id = application.course_id
         WHERE application.applicant_id = $1::uuid AND application.institute_id = $2::uuid
           AND ($3::uuid IS NULL OR application.id = $3::uuid)
         ORDER BY application.submitted_at DESC NULLS LAST, application.created_at DESC
         LIMIT 1 FOR UPDATE`, [identity.applicantId, identity.instituteId, identity.applicationId]);
            const application = applicationResult.rows[0];
            if (!application) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Student admission profile was not found' });
                return;
            }
            if (['withdrawn', 'rejected'].includes(String(application.application_status || '').toLowerCase())) {
                await client.query('ROLLBACK');
                res.status(400).json({ success: false, message: 'Fee payments are disabled because this admission is cancelled or rejected.' });
                return;
            }
            await client.query(`UPDATE public.payments SET status = 'failed'
         WHERE application_id = $1::uuid AND institute_id = $2::uuid
           AND provider = 'razorpay' AND status = 'pending'
           AND created_at < NOW() - INTERVAL '20 minutes'`, [application.application_id, identity.instituteId]);
            const pendingOnline = await client.query(`SELECT id FROM public.payments WHERE application_id = $1::uuid AND institute_id = $2::uuid
           AND provider = 'razorpay' AND status = 'pending' LIMIT 1`, [application.application_id, identity.instituteId]);
            if (pendingOnline.rowCount) {
                await client.query('ROLLBACK');
                res.status(409).json({ success: false, message: 'A Razorpay checkout is in progress. Finish or cancel it before saving offline payment details.' });
                return;
            }
            const preparedPlan = await prepareStudentInstallmentPlan(client, identity.instituteId, application, submission);
            if (preparedPlan?.error) {
                await client.query('ROLLBACK');
                res.status(400).json({ success: false, message: preparedPlan.error });
                return;
            }
            const totals = await client.query(`SELECT
          (SELECT COALESCE(SUM(amount * (1 + COALESCE(tax_percent, 0) / 100)), 0)
           FROM public.fee_components WHERE institute_id = $1::uuid AND course_id = $2::uuid
             AND (branch_id IS NULL OR branch_id = $3::uuid)) AS total_fees,
          ((SELECT COALESCE(SUM(amount), 0) FROM public.payments WHERE institute_id = $1::uuid
           AND application_id = $4::uuid
           AND LOWER(status) IN ('paid', 'succeeded', 'completed', 'captured', 'partially_refunded', 'refunded'))
           - (SELECT COALESCE(SUM(amount), 0) FROM public.admission_refunds WHERE institute_id = $1::uuid
              AND application_id = $4::uuid AND status = 'processed')) AS paid_amount`, [identity.instituteId, application.course_id, application.branch_id, application.application_id]);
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
                const nextInstallment = preparedPlan?.summary?.installments.find(installment => installment.status !== 'paid' &&
                    (0, feeLedgerHelper_1.roundMoney)(installment.amount - installment.paid_amount) > 0.005);
                if (!nextInstallment) {
                    await client.query('ROLLBACK');
                    res.status(400).json({ success: false, message: 'No unpaid installment is available for this plan.' });
                    return;
                }
                amount = Math.min(outstanding, (0, feeLedgerHelper_1.roundMoney)(nextInstallment.amount - nextInstallment.paid_amount));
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
            const existingSubmission = await client.query(`SELECT id FROM public.payments
         WHERE application_id = $1::uuid AND institute_id = $2::uuid
           AND provider = 'manual' AND status = 'pending'
           AND raw_response->>'student_offline_submission' = 'true'
         ORDER BY created_at DESC LIMIT 1 FOR UPDATE`, [application.application_id, identity.instituteId]);
            if (existingSubmission.rows[0]) {
                await client.query(`UPDATE public.payments
           SET amount = $2, method = $3, raw_response = COALESCE(raw_response, '{}'::jsonb) || $4::jsonb
           WHERE id = $1::uuid`, [existingSubmission.rows[0].id, amount, submission.offline_payment_method, rawResponse]);
            }
            else {
                await (0, feeLedgerHelper_1.createPaymentRecord)(client, {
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
            const updatedProfile = await getStudentProfile(identity.applicantId, identity.instituteId, application.application_id);
            res.status(201).json({
                success: true,
                message: submission.offline_payment_proof
                    ? 'Offline payment details and receipt / payment proof saved for institute confirmation. Your balance will update after the payment is verified.'
                    : 'Offline payment details saved and submitted for institute confirmation. Your balance will update after the payment is verified.',
                data: updatedProfile,
            });
        }
        catch (error) {
            await client.query('ROLLBACK').catch(() => undefined);
            logger.error({ error, applicantId: identity.applicantId }, 'Could not save student offline payment details');
            res.status(500).json({ success: false, message: 'Unable to save offline payment details right now.' });
        }
        finally {
            client.release();
        }
    },
    verifyPayment: async (req, res) => {
        const identity = getStudentIdentity(req);
        if (!identity) {
            res.status(403).json({ success: false, message: 'A student session is required' });
            return;
        }
        const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;
        try {
            const paymentResult = await db_1.default.query(`SELECT id, amount, application_id, status FROM public.payments
         WHERE provider_order_id = $1 AND institute_id = $2::uuid
           AND application_id = $3::uuid AND provider = 'razorpay' LIMIT 1`, [razorpay_order_id, identity.instituteId, identity.applicationId]);
            const payment = paymentResult.rows[0];
            if (!payment || payment.status !== 'pending') {
                res.status(404).json({ success: false, message: 'This payment order is no longer active.' });
                return;
            }
            const gateway = await (0, paymentGatewayService_1.getActiveInstituteRazorpay)(identity.instituteId);
            if (!gateway) {
                res.status(400).json({ success: false, message: 'The payment gateway is not available for verification.' });
                return;
            }
            const expectedSignature = (0, node_crypto_1.createHmac)('sha256', gateway.key_secret)
                .update(`${razorpay_order_id}|${razorpay_payment_id}`)
                .digest();
            const receivedSignature = Buffer.from(razorpay_signature, 'hex');
            if (receivedSignature.length !== expectedSignature.length || !(0, node_crypto_1.timingSafeEqual)(expectedSignature, receivedSignature)) {
                res.status(400).json({ success: false, message: 'Payment verification failed. No payment was recorded.' });
                return;
            }
            const providerResponse = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(razorpay_payment_id)}`, {
                headers: { Authorization: `Basic ${Buffer.from(`${gateway.key_id}:${gateway.key_secret}`).toString('base64')}` },
            });
            const providerPayment = await providerResponse.json();
            if (!providerResponse.ok || providerPayment.order_id !== razorpay_order_id ||
                Number(providerPayment.amount) !== Math.round(Number(payment.amount) * 100) ||
                providerPayment.currency !== 'INR' || providerPayment.status !== 'captured') {
                res.status(400).json({ success: false, message: 'Razorpay has not confirmed this payment as captured.' });
                return;
            }
            const client = await db_1.default.connect();
            let admissionAutoApproved = false;
            let shouldEnsureStudent = false;
            try {
                await client.query('BEGIN');
                const lockedApplication = await client.query(`SELECT application.id, application.course_id, application.branch_id, application.status
           FROM public.applications AS application
           WHERE application.id = $1::uuid AND application.institute_id = $2::uuid
             AND application.applicant_id = $3::uuid FOR UPDATE`, [payment.application_id, identity.instituteId, identity.applicantId]);
                const lockedPayment = await client.query(`SELECT id, amount, status FROM public.payments WHERE id = $1::uuid
           AND provider_order_id = $2 AND institute_id = $3::uuid FOR UPDATE`, [payment.id, razorpay_order_id, identity.instituteId]);
                if (!lockedApplication.rows[0] || lockedPayment.rows[0]?.status !== 'pending') {
                    await client.query('ROLLBACK');
                    res.status(409).json({ success: false, message: 'This payment has already been processed or the application is unavailable.' });
                    return;
                }
                const feeSummary = await (0, feeLedgerHelper_1.getApplicationFeeSummary)(client, identity.instituteId, payment.application_id);
                const verifyCheck = (0, feeLedgerHelper_1.validateApplicationPayableBalance)(feeSummary, lockedApplication.rows[0].status, Number(payment.amount), 'fee');
                if (!verifyCheck.ok) {
                    await client.query('ROLLBACK');
                    res.status(409).json({ success: false, message: verifyCheck.message });
                    return;
                }
                const stuRow = await client.query(`SELECT id FROM public.students WHERE application_id = $1::uuid AND institute_id = $2::uuid LIMIT 1`, [payment.application_id, identity.instituteId]);
                const currentStatus = String(lockedApplication.rows[0].status || '');
                const normalizedStatus = currentStatus.toLowerCase();
                if (!['approved', 'admitted', 'withdrawn', 'rejected'].includes(normalizedStatus)) {
                    await client.query(`UPDATE public.applications
             SET status = 'approved', updated_at = NOW()
             WHERE id = $1::uuid AND institute_id = $2::uuid`, [payment.application_id, identity.instituteId]);
                    await client.query(`INSERT INTO public.application_status_history (
              institute_id, application_id, from_status, to_status, remarks,
              visible_to_applicant, changed_at
            ) VALUES ($1::uuid, $2::uuid, $3, 'approved', $4, true, CURRENT_DATE)`, [
                        identity.instituteId,
                        payment.application_id,
                        currentStatus,
                        `Admission approved after successful student portal payment of INR ${Number(payment.amount).toFixed(2)} (Transaction ID: ${razorpay_payment_id}).`,
                    ]);
                    admissionAutoApproved = true;
                }
                shouldEnsureStudent = !['withdrawn', 'rejected'].includes(normalizedStatus);
                const receiptNo = await (0, feeLedgerHelper_1.generateNextReceiptNumber)(client, identity.instituteId);
                await client.query(`UPDATE public.payments
           SET status = 'paid',
               method = $1,
               provider_payment_id = $2,
               receipt_no = COALESCE(receipt_no, $3),
               student_id = COALESCE(student_id, $4::uuid),
               course_id = COALESCE(course_id, $5::uuid),
               paid_at = CURRENT_TIMESTAMP,
               raw_response = COALESCE(raw_response, '{}'::jsonb) || $6::jsonb
           WHERE id = $7::uuid`, [
                    providerPayment.method || 'razorpay',
                    razorpay_payment_id,
                    receiptNo,
                    stuRow.rows[0]?.id || null,
                    lockedApplication.rows[0].course_id || null,
                    JSON.stringify({
                        razorpay_payment_id,
                        razorpay_order_id,
                        razorpay_signature,
                        provider_status: providerPayment.status,
                    }),
                    payment.id,
                ]);
                await (0, feeLedgerHelper_1.recalculateApplicationPaymentStatus)(client, identity.instituteId, payment.application_id);
                await client.query('COMMIT');
                if (shouldEnsureStudent) {
                    await (0, admissionService_1.ensureStudentCreatedFromApplication)(client, identity.instituteId, payment.application_id);
                }
            }
            catch (error) {
                await client.query('ROLLBACK').catch(() => undefined);
                throw error;
            }
            finally {
                client.release();
            }
            const updatedProfile = await getStudentProfile(identity.applicantId, identity.instituteId, payment.application_id);
            res.json({
                success: true,
                message: admissionAutoApproved
                    ? 'Payment completed successfully. Your admission is now approved.'
                    : 'Payment completed successfully.',
                data: updatedProfile,
            });
        }
        catch (error) {
            logger.error({ error, applicantId: identity.applicantId }, 'Could not verify student Razorpay payment');
            res.status(502).json({ success: false, message: 'Unable to verify the payment right now. If your account was charged, contact your institute with the Razorpay payment ID.' });
        }
    },
    cancelPayment: async (req, res) => {
        const identity = getStudentIdentity(req);
        if (!identity) {
            res.status(403).json({ success: false, message: 'A student session is required' });
            return;
        }
        const { razorpay_order_id } = req.body;
        try {
            await db_1.default.query(`UPDATE public.payments SET status = 'failed'
         WHERE provider_order_id = $1 AND institute_id = $2::uuid AND application_id = $3::uuid
           AND provider = 'razorpay' AND status = 'pending'`, [razorpay_order_id, identity.instituteId, identity.applicationId]);
            res.json({ success: true });
        }
        catch (error) {
            logger.error({ error, applicantId: identity.applicantId }, 'Could not cancel student payment order');
            res.status(500).json({ success: false, message: 'Unable to close the payment order right now' });
        }
    },
    requestWithdrawal: async (req, res) => {
        const identity = getStudentIdentity(req);
        if (!identity) {
            res.status(403).json({ success: false, message: 'A student session is required' });
            return;
        }
        const reasonRaw = req.body?.reason;
        const reason = typeof reasonRaw === 'string' ? reasonRaw.trim() : '';
        if (reason.length < 5) {
            res.status(400).json({ success: false, message: 'Please enter a cancellation reason (at least 5 characters).' });
            return;
        }
        const client = await db_1.default.connect();
        try {
            await client.query('BEGIN');
            const appRes = await client.query(`SELECT id, application_no, status FROM public.applications
         WHERE applicant_id = $1::uuid AND institute_id = $2::uuid
           AND ($3::uuid IS NULL OR id = $3::uuid)
         ORDER BY submitted_at DESC NULLS LAST, created_at DESC
         LIMIT 1 FOR UPDATE`, [identity.applicantId, identity.instituteId, identity.applicationId]);
            const app = appRes.rows[0];
            if (!app) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Student admission profile was not found' });
                return;
            }
            if (['withdrawn', 'rejected'].includes(app.status.toLowerCase())) {
                await client.query('ROLLBACK');
                res.status(409).json({ success: false, message: 'This admission has already been closed.' });
                return;
            }
            const paidRes = await client.query(`SELECT
           (SELECT COALESCE(SUM(amount), 0) FROM public.payments
            WHERE application_id = $1::uuid AND institute_id = $2::uuid
              AND LOWER(status) IN ('paid', 'succeeded', 'completed', 'captured', 'partially_refunded'))
           - (SELECT COALESCE(SUM(amount), 0) FROM public.admission_refunds
              WHERE application_id = $1::uuid AND institute_id = $2::uuid AND status = 'processed') AS net_paid`, [app.id, identity.instituteId]);
            const hasNetPaid = Number(paidRes.rows[0]?.net_paid ?? 0) > 0;
            if (!hasNetPaid) {
                await client.query(`UPDATE public.applications
           SET status = 'withdrawn',
               cancelled_at = NOW(),
               cancellation_reason = $3,
               cancelled_by = 'student',
               answers = COALESCE(answers, '{}'::jsonb) || $4::jsonb
           WHERE id = $1::uuid AND institute_id = $2::uuid`, [
                    app.id,
                    identity.instituteId,
                    reason,
                    JSON.stringify({
                        withdrawal_requested: false,
                        withdrawal_reason: reason,
                        cancelled_at: new Date().toISOString(),
                    }),
                ]);
                await client.query(`UPDATE public.students SET status = 'discontinued', updated_at = NOW()
           WHERE application_id = $1::uuid AND institute_id = $2::uuid`, [app.id, identity.instituteId]);
                const deactivatedBatches = await client.query(`UPDATE public.batch_students SET status = 'withdrawn', transfer_reason = $3, updated_at = NOW()
           WHERE application_id = $1::uuid AND institute_id = $2::uuid AND LOWER(status) = 'active'
           RETURNING batch_id`, [app.id, identity.instituteId, reason]);
                for (const row of deactivatedBatches.rows) {
                    await client.query(`UPDATE public.batches SET filled_seats = GREATEST(COALESCE(filled_seats, 0) - 1, 0)
             WHERE id = $1::uuid AND institute_id = $2::uuid`, [row.batch_id, identity.instituteId]);
                }
                await client.query(`UPDATE public.institution_enquiries SET status = 'withdrawn'
           WHERE institute_id = $1::uuid AND reference_no = $2`, [identity.instituteId, app.application_no]);
                await client.query(`INSERT INTO public.application_status_history (
             institute_id, application_id, from_status, to_status, remarks, visible_to_applicant, changed_at
           ) VALUES ($1::uuid, $2::uuid, $3, 'withdrawn', $4, true, CURRENT_DATE)`, [identity.instituteId, app.id, app.status, `Withdrawn by student: ${reason}`]);
            }
            else {
                await client.query(`UPDATE public.applications
           SET answers = COALESCE(answers, '{}'::jsonb) || $3::jsonb
           WHERE id = $1::uuid AND institute_id = $2::uuid`, [
                    app.id,
                    identity.instituteId,
                    JSON.stringify({
                        withdrawal_requested: true,
                        withdrawal_reason: reason,
                        withdrawal_requested_at: new Date().toISOString(),
                    }),
                ]);
                await client.query(`INSERT INTO public.application_status_history (
             institute_id, application_id, from_status, to_status, remarks, visible_to_applicant, changed_at
           ) VALUES ($1::uuid, $2::uuid, $3, $3, $4, true, CURRENT_DATE)`, [identity.instituteId, app.id, app.status, `Student requested admission cancellation & fee refund: ${reason}`]);
            }
            await client.query('COMMIT');
            const profile = await getStudentProfile(identity.applicantId, identity.instituteId, app.id);
            res.status(200).json({
                success: true,
                message: hasNetPaid
                    ? 'Your admission cancellation & refund request has been submitted to the admissions office.'
                    : 'Your admission application has been withdrawn.',
                data: profile,
            });
        }
        catch (error) {
            await client.query('ROLLBACK').catch(() => undefined);
            logger.error({ error, applicantId: identity.applicantId }, 'Could not process student withdrawal request');
            res.status(500).json({ success: false, message: 'Unable to submit your cancellation request right now' });
        }
        finally {
            client.release();
        }
    },
};
exports.default = studentAuthService;
//# sourceMappingURL=studentAuthService.js.map