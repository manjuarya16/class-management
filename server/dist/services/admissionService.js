"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setAdmissionEmailSenderForTest = exports.ensureStudentCreatedFromApplication = void 0;
const node_crypto_1 = require("node:crypto");
const promises_1 = require("node:fs/promises");
const node_path_1 = __importDefault(require("node:path"));
const pino_1 = __importDefault(require("pino"));
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const zod_1 = require("zod");
const db_1 = __importDefault(require("@src/db/db"));
const ensureFeeSchema_1 = require("@src/db/ensureFeeSchema");
const publicInstitutionService_1 = require("@src/services/publicInstitutionService");
const paymentGatewayService_1 = require("@src/services/paymentGatewayService");
const smtpSettingsService_1 = require("@src/services/smtpSettingsService");
const studentCredentials_1 = require("@src/services/studentCredentials");
const userScope_1 = require("@src/utils/userScope");
const instituteConfigHelper_1 = require("@src/services/instituteConfigHelper");
const feeLedgerHelper_1 = require("@src/services/feeLedgerHelper");
const logger = (0, pino_1.default)();
const uuidSchema = zod_1.z.string().uuid();
const managedDocumentTypes = new Set([
    'student_photo',
    'identity_proof',
    'academic_record',
    'other_document',
]);
const getManagedUploadPath = (storageKey, applicationNo) => {
    const segments = storageKey.split('/');
    const [root, storedApplicationNo, documentType, filename] = segments;
    if (storageKey.includes('\\') ||
        segments.length !== 4 ||
        root !== 'uploads' ||
        storedApplicationNo !== applicationNo ||
        !documentType ||
        !managedDocumentTypes.has(documentType) ||
        !filename ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|pdf)$/i.test(filename)) {
        return null;
    }
    const uploadsRoot = node_path_1.default.resolve(__dirname, '../../uploads');
    const filePath = node_path_1.default.resolve(uploadsRoot, ...segments.slice(1));
    const relativePath = node_path_1.default.relative(uploadsRoot, filePath);
    if (!relativePath || relativePath.startsWith(`..${node_path_1.default.sep}`) || node_path_1.default.isAbsolute(relativePath)) {
        return null;
    }
    return filePath;
};
const normalizeStatusToDb = (rawStatus) => {
    if (typeof rawStatus !== 'string' || !rawStatus.trim())
        return null;
    const s = rawStatus.trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (s === 'application_submitted' || s === 'submitted' || s === 'draft')
        return 'submitted';
    if (s === 'under_review' ||
        s === 'documents_verification' ||
        s === 'documents_pending' ||
        s === 'under_verification' ||
        s === 'information_requested') {
        return 'under_review';
    }
    if (s === 'approved' || s === 'pending_approval' || s === 'shortlisted' || s === 'fee_pending' || s === 'fee_paid') {
        return 'approved';
    }
    if (s === 'rejected')
        return 'rejected';
    if (s === 'withdrawn' || s === 'cancelled' || s === 'canceled')
        return 'withdrawn';
    if (s === 'admission_confirmed' || s === 'admitted' || s === 'admission_completed' || s === 'confirmed')
        return 'admitted';
    return ['draft', 'submitted', 'under_review', 'documents_pending', 'shortlisted', 'approved', 'rejected', 'fee_paid', 'admitted', 'withdrawn'].includes(s) ? s : null;
};
const canonicalStageForTransition = (status) => {
    const s = status.toLowerCase();
    if (s === 'draft')
        return 'submitted';
    if (s === 'documents_pending' || s === 'under_verification' || s === 'information_requested')
        return 'under_review';
    if (s === 'fee_paid' || s === 'shortlisted' || s === 'pending_approval' || s === 'fee_pending')
        return 'approved';
    return s;
};
const ALLOWED_MANUAL_TRANSITIONS = {
    submitted: ['submitted', 'under_review', 'approved', 'rejected', 'withdrawn'],
    under_review: ['under_review', 'approved', 'rejected', 'withdrawn'],
    approved: ['approved', 'under_review', 'admitted', 'rejected', 'withdrawn'],
    admitted: ['admitted', 'approved', 'rejected', 'withdrawn'],
    rejected: ['rejected'],
    withdrawn: ['withdrawn'],
};
const validateManualAdmissionTransition = (currentStatus, targetStatus, paymentStatus) => {
    const from = canonicalStageForTransition(currentStatus);
    const to = canonicalStageForTransition(targetStatus);
    if (from === to)
        return { ok: true };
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
const deactivateStudentAndReleaseSeat = async (dbClient, instituteId, applicationId, applicationNo, targetStatus, reasonNote) => {
    await dbClient.query(`UPDATE public.students
     SET status = 'discontinued', updated_at = NOW()
     WHERE application_id = $1::uuid AND institute_id = $2::uuid AND LOWER(status) <> 'discontinued'`, [applicationId, instituteId]);
    await dbClient.query(`UPDATE public.student_enrollments
     SET status = 'discontinued', updated_at = NOW()
     WHERE application_id = $1::uuid AND institute_id = $2::uuid AND LOWER(status) = 'active'`, [applicationId, instituteId]);
    const deactivatedBatches = await dbClient.query(`UPDATE public.batch_students
     SET status = 'withdrawn', transfer_reason = $3, updated_at = NOW()
     WHERE application_id = $1::uuid AND institute_id = $2::uuid AND LOWER(status) = 'active'
     RETURNING batch_id`, [applicationId, instituteId, reasonNote]);
    if (deactivatedBatches.rows.length > 0) {
        const countsByBatch = new Map();
        for (const row of deactivatedBatches.rows) {
            countsByBatch.set(row.batch_id, (countsByBatch.get(row.batch_id) ?? 0) + 1);
        }
        for (const [batchId, count] of countsByBatch.entries()) {
            await dbClient.query(`UPDATE public.batches
         SET filled_seats = GREATEST(COALESCE(filled_seats, 0) - $3, 0)
         WHERE id = $1::uuid AND institute_id = $2::uuid`, [batchId, instituteId, count]);
        }
    }
    await dbClient.query(`UPDATE public.institution_enquiries
     SET status = $3
     WHERE institute_id = $1::uuid AND reference_no = $2`, [instituteId, applicationNo, targetStatus]);
};
const getApplicationPaymentFinancials = async (dbClient, instituteId, applicationId) => {
    const summary = await (0, feeLedgerHelper_1.getApplicationFeeSummary)(dbClient, instituteId, applicationId);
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
const ensureStudentCreatedFromApplication = async (dbClient, instituteId, applicationId) => {
    try {
        await dbClient.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`${instituteId}:${applicationId}`]);
        const appRes = await dbClient.query(`SELECT * FROM public.applications WHERE id = $1::uuid AND institute_id = $2::uuid`, [applicationId, instituteId]);
        const app = appRes.rows[0];
        if (!app)
            return;
        const answers = (app.answers || {});
        const phone = answers.student_phone || app.guardian_phone || '0000000000';
        const email = answers.student_email || app.guardian_email || null;
        const studentName = (app.student_name || '').trim();
        const { totalFees, totalRefunded, netPaid } = await getApplicationPaymentFinancials(dbClient, instituteId, applicationId);
        const derivedFeeStatus = totalRefunded > 0 && netPaid <= 0
            ? 'refunded'
            : netPaid > 0 && totalFees > 0 && netPaid + 0.005 < totalFees
                ? 'partial'
                : netPaid > 0
                    ? 'paid'
                    : 'due';
        const instituteConfig = await (0, instituteConfigHelper_1.getInstituteConfig)(dbClient, instituteId);
        const resolvedAcademicYear = app.academic_year || instituteConfig.academic_year.current_year || null;
        const resolvedRollNumber = app.roll_number ||
            (await (0, instituteConfigHelper_1.generateNextRollNumber)(dbClient, instituteId, instituteConfig.academic_year.auto_roll_no_prefix, app.course_id));
        if (!app.roll_number || !app.academic_year) {
            await dbClient.query(`UPDATE public.applications
         SET roll_number = COALESCE(NULLIF(roll_number, ''), $2),
             academic_year = COALESCE(NULLIF(academic_year, ''), $3)
         WHERE id = $1::uuid`, [app.id, resolvedRollNumber, resolvedAcademicYear]);
        }
        const explicitExistingStudentId = typeof answers.existing_student_id === 'string' && uuidSchema.safeParse(answers.existing_student_id).success
            ? answers.existing_student_id
            : null;
        // Reuse existing student profile only for the same application, explicit multi-course enrollment, or same person (name + applicant/phone)
        const existing = await dbClient.query(`SELECT id, application_id, status, fee_status
       FROM public.students
       WHERE institute_id = $1::uuid
         AND (
           application_id = $2::uuid
           OR ($6::uuid IS NOT NULL AND id = $6::uuid)
           OR (
             LOWER(BTRIM(name)) = LOWER(BTRIM($5::text))
             AND (
               ($3::uuid IS NOT NULL AND applicant_id = $3::uuid)
               OR ($4::text <> '' AND phone = $4::text)
             )
           )
         )
       ORDER BY CASE WHEN application_id = $2::uuid THEN 0 WHEN $6::uuid IS NOT NULL AND id = $6::uuid THEN 1 ELSE 2 END, created_at ASC
       LIMIT 1`, [instituteId, applicationId, app.applicant_id || null, String(phone || '').trim(), studentName, explicitExistingStudentId]);
        let ensuredStudentId = existing.rows[0]?.id ?? null;
        if (existing.rows.length > 0) {
            const isPrimaryApp = existing.rows[0].application_id === applicationId;
            const nameParts = studentName.split(' ').filter(Boolean);
            const firstName = nameParts[0] || studentName;
            const lastName = nameParts.slice(1).join(' ') || '';
            await dbClient.query(`UPDATE public.students
         SET status = 'active',
             fee_status = CASE WHEN $2::boolean THEN $3 ELSE fee_status END,
             course_id = CASE WHEN $2::boolean THEN COALESCE($4::uuid, course_id) ELSE COALESCE(course_id, $4::uuid) END,
             branch_id = CASE WHEN $2::boolean THEN $5::uuid ELSE COALESCE(branch_id, $5::uuid) END,
             batch_id = CASE WHEN $2::boolean THEN $6::uuid ELSE COALESCE(batch_id, $6::uuid) END,
             roll_number = CASE WHEN $2::boolean THEN COALESCE(NULLIF($7, ''), roll_number) ELSE COALESCE(NULLIF(roll_number, ''), $7) END,
             academic_year = CASE WHEN $2::boolean THEN COALESCE(NULLIF($8, ''), academic_year) ELSE COALESCE(NULLIF(academic_year, ''), $8) END,
             first_name = CASE WHEN $2::boolean AND $9::text <> '' THEN $9 ELSE first_name END,
             last_name = CASE WHEN $2::boolean AND $9::text <> '' THEN $10 ELSE last_name END,
             name = CASE WHEN $2::boolean AND $11::text <> '' THEN $11 ELSE name END,
             phone = CASE WHEN $2::boolean AND $12::text <> '' THEN $12 ELSE phone END,
             email = CASE WHEN $2::boolean AND $13::text IS NOT NULL THEN $13 ELSE email END,
             photo_url = CASE WHEN $2::boolean AND $14::text IS NOT NULL THEN $14 ELSE photo_url END,
             updated_at = NOW()
         WHERE id = $1::uuid`, [
                existing.rows[0].id,
                isPrimaryApp,
                derivedFeeStatus,
                app.course_id || null,
                app.branch_id || null,
                app.batch_id || null,
                resolvedRollNumber,
                resolvedAcademicYear,
                firstName,
                lastName,
                studentName,
                String(phone || '').trim(),
                email ? String(email).trim().toLowerCase() : null,
                app.photo_url || null,
            ]);
        }
        else {
            const nameParts = studentName.split(' ');
            const firstName = nameParts[0] || studentName;
            const lastName = nameParts.slice(1).join(' ') || '';
            const studentId = `STU-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
            const address = answers.address || null;
            const city = answers.city || null;
            const state = answers.state || null;
            const pincode = answers.pincode || null;
            const insertedStudent = await dbClient.query(`INSERT INTO public.students (
          institute_id, student_id, application_id, applicant_id,
          first_name, last_name, name, date_of_birth, gender,
          phone, email, guardian_name, guardian_phone, guardian_email,
          address, city, state, pincode,
          course_id, branch_id, batch_id,
          status, admission_date, fee_status,
          academic_year, admission_no, roll_number, blood_group, religion, category, caste, mother_tongue, languages_known, photo_url
        ) VALUES (
          $1, $2, $3, $4,
          $5, $6, $7, $8, $9,
          $10, $11, $12, $13, $14,
          $15, $16, $17, $18,
          $19, $20, $21,
          'active', COALESCE($22, CURRENT_DATE), $23,
          $24, $25, $26, $27, $28, $29, $30, $31, $32, $33
        ) ON CONFLICT (institute_id, student_id) DO NOTHING RETURNING id`, [
                instituteId,
                studentId,
                app.id,
                app.applicant_id,
                firstName,
                lastName,
                studentName,
                app.date_of_birth || null,
                app.gender || null,
                phone,
                email,
                app.guardian_name || null,
                app.guardian_phone || null,
                app.guardian_email || null,
                address,
                city,
                state,
                pincode,
                app.course_id || null,
                app.branch_id || null,
                app.batch_id || null,
                app.admission_date || null,
                derivedFeeStatus,
                resolvedAcademicYear,
                app.application_no || null,
                resolvedRollNumber,
                app.blood_group || null,
                app.religion || null,
                app.category || null,
                app.caste || null,
                app.mother_tongue || null,
                app.languages_known || null,
                app.photo_url || null,
            ]);
            ensuredStudentId = insertedStudent.rows[0]?.id ?? null;
        }
        if (ensuredStudentId && app.course_id) {
            await dbClient.query(`UPDATE public.student_enrollments
         SET status = 'discontinued', updated_at = NOW()
         WHERE institute_id = $1::uuid
           AND student_id = $2::uuid
           AND application_id = $3::uuid
           AND course_id <> $4::uuid
           AND LOWER(status) = 'active'`, [instituteId, ensuredStudentId, applicationId, app.course_id]);
            const defaultSubjectIds = await (0, instituteConfigHelper_1.getDefaultEnrollmentSubjectIds)(dbClient, instituteId, app.course_id, app.batch_id || null);
            const existingEnrollment = await dbClient.query(`SELECT id FROM public.student_enrollments
         WHERE institute_id = $1::uuid AND student_id = $2::uuid AND course_id = $3::uuid
           AND (application_id = $4::uuid OR application_id IS NULL)
         LIMIT 1`, [instituteId, ensuredStudentId, app.course_id, applicationId]);
            if (existingEnrollment.rows.length > 0) {
                await dbClient.query(`UPDATE public.student_enrollments
           SET status = 'active',
               application_id = COALESCE(application_id, $2::uuid),
               branch_id = COALESCE($3::uuid, branch_id),
               batch_id = COALESCE($4::uuid, batch_id),
               roll_number = COALESCE(NULLIF(roll_number, ''), $5),
               subject_ids = CASE
                 WHEN jsonb_array_length(COALESCE(subject_ids, '[]'::jsonb)) = 0 THEN $6::jsonb
                 ELSE subject_ids
               END,
               updated_at = NOW()
           WHERE id = $1::uuid`, [
                    existingEnrollment.rows[0].id,
                    applicationId,
                    app.branch_id || null,
                    app.batch_id || null,
                    resolvedRollNumber,
                    JSON.stringify(defaultSubjectIds),
                ]);
            }
            else {
                await dbClient.query(`INSERT INTO public.student_enrollments (
             institute_id, student_id, application_id, course_id, branch_id, batch_id, roll_number, subject_ids, status, enrolled_at
           ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6::uuid, $7, $8::jsonb, 'active', COALESCE($9::date, CURRENT_DATE))`, [
                    instituteId,
                    ensuredStudentId,
                    applicationId,
                    app.course_id,
                    app.branch_id || null,
                    app.batch_id || null,
                    resolvedRollNumber,
                    JSON.stringify(defaultSubjectIds),
                    app.admission_date || null,
                ]);
            }
        }
        const releasedBatches = await dbClient.query(`UPDATE public.batch_students
       SET status = 'withdrawn',
           transfer_reason = COALESCE(NULLIF(transfer_reason, ''), 'Batch updated / re-admission'),
           updated_at = NOW()
       WHERE institute_id = $1::uuid
         AND application_id = $2::uuid
         AND LOWER(status) = 'active'
         AND ($3::uuid IS NULL OR batch_id <> $3::uuid)
       RETURNING batch_id`, [instituteId, app.id, app.batch_id || null]);
        if (releasedBatches.rows.length > 0) {
            const countsByBatch = new Map();
            for (const row of releasedBatches.rows) {
                countsByBatch.set(row.batch_id, (countsByBatch.get(row.batch_id) ?? 0) + 1);
            }
            for (const [oldBatchId, count] of countsByBatch.entries()) {
                await dbClient.query(`UPDATE public.batches
           SET filled_seats = GREATEST(COALESCE(filled_seats, 0) - $3, 0)
           WHERE id = $1::uuid AND institute_id = $2::uuid`, [oldBatchId, instituteId, count]);
            }
        }
        if (app.batch_id) {
            const existingBatch = await dbClient.query(`SELECT 1 FROM public.batch_students
         WHERE institute_id = $1::uuid AND batch_id = $2::uuid AND application_id = $3::uuid AND LOWER(status) = 'active'
         LIMIT 1`, [instituteId, app.batch_id, app.id]);
            if (existingBatch.rows.length === 0) {
                await dbClient.query(`INSERT INTO public.batch_students (
            institute_id, batch_id, student_name, student_email, student_phone,
            application_id, enrollment_date, status, roll_number, created_at, updated_at
          ) VALUES (
            $1, $2, $3, $4, $5,
            $6, CURRENT_DATE, 'active', $7, NOW(), NOW()
          )`, [
                    instituteId,
                    app.batch_id,
                    studentName,
                    email,
                    phone,
                    app.id,
                    resolvedRollNumber,
                ]);
                await dbClient.query(`UPDATE public.batches
           SET filled_seats = COALESCE(filled_seats, 0) + 1
           WHERE id = $1::uuid AND institute_id = $2::uuid`, [app.batch_id, instituteId]);
            }
        }
        if (ensuredStudentId) {
            await dbClient.query(`UPDATE public.payments
         SET student_id = COALESCE(student_id, $3::uuid),
             course_id = COALESCE(course_id, $4::uuid)
         WHERE institute_id = $1::uuid
           AND application_id = $2::uuid
           AND (student_id IS NULL OR course_id IS NULL)`, [instituteId, applicationId, ensuredStudentId, app.course_id || null]);
        }
    }
    catch (err) {
        logger.warn({ err, applicationId }, 'Non-blocking student creation note:');
    }
};
exports.ensureStudentCreatedFromApplication = ensureStudentCreatedFromApplication;
const admissionSelect = `
  SELECT
    application.id,
    application.application_no,
    application.student_name,
    application.date_of_birth,
    application.gender,
    application.status,
    COALESCE(application.submitted_at, application.created_at) AS applied_at,
    application.guardian_name,
    application.guardian_phone,
    application.guardian_email,
    COALESCE(application.answers ->> 'student_phone', applicant.phone) AS student_phone,
    COALESCE(application.answers ->> 'student_email', applicant.email) AS student_email,
    applicant.name AS applicant_name,
    course.id AS course_id,
    course.name AS course_name,
    course.level AS course_level,
    course.eligibility AS course_eligibility,
    course.prerequisites AS course_prerequisites,
    branch.id AS branch_id,
    branch.name AS branch_name,
    batch.id AS batch_id,
    batch.name AS batch_name,
    application.academic_year,
    application.roll_number,
    application.admission_date,
    application.blood_group,
    application.religion,
    application.category,
    application.caste,
    application.mother_tongue,
    application.languages_known,
    COALESCE(application.photo_url, application.answers ->> 'photo_url', application.answers ->> 'photo_base64') AS photo_url,
    (
      SELECT student.id
      FROM public.students AS student
      WHERE student.institute_id = application.institute_id
        AND LOWER(student.status) = 'active'
        AND (
          student.application_id = application.id
          OR student.id::text = (application.answers ->> 'existing_student_id')
          OR (
            LOWER(BTRIM(student.name)) = LOWER(BTRIM(application.student_name))
            AND (
              (application.applicant_id IS NOT NULL AND student.applicant_id = application.applicant_id)
              OR (
                COALESCE(application.answers ->> 'student_phone', application.guardian_phone, '') <> ''
                AND student.phone = COALESCE(application.answers ->> 'student_phone', application.guardian_phone)
              )
            )
          )
        )
      ORDER BY
        CASE
          WHEN student.application_id = application.id THEN 0
          WHEN student.id::text = (application.answers ->> 'existing_student_id') THEN 1
          ELSE 2
        END,
        student.created_at
      LIMIT 1
    ) AS linked_student_id,
    application.answers,
    application.admin_remarks,
    application.cancelled_at,
    application.cancellation_reason,
    application.cancelled_by
  FROM public.applications AS application
  LEFT JOIN public.applicants AS applicant
    ON applicant.id = application.applicant_id
  LEFT JOIN public.courses AS course
    ON course.id = application.course_id
    AND course.institute_id = application.institute_id
  LEFT JOIN public.branches AS branch
    ON branch.id = application.branch_id
    AND branch.institute_id = application.institute_id
  LEFT JOIN public.batches AS batch
    ON batch.id = application.batch_id
    AND batch.institute_id = application.institute_id
  WHERE application.institute_id = $1::uuid
`;
const emailDeps = {
    sendAdmissionEmail: smtpSettingsService_1.sendInstituteAdmissionEmail,
};
const setAdmissionEmailSenderForTest = (fn) => {
    emailDeps.sendAdmissionEmail = fn || smtpSettingsService_1.sendInstituteAdmissionEmail;
};
exports.setAdmissionEmailSenderForTest = setAdmissionEmailSenderForTest;
const resendEmailRateBuckets = new Map();
const checkResendEmailRateLimit = (key) => {
    const now = Date.now();
    const bucket = resendEmailRateBuckets.get(key);
    if (!bucket || now > bucket.resetAt) {
        resendEmailRateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
        return true;
    }
    if (bucket.count >= 5)
        return false;
    bucket.count += 1;
    return true;
};
const fetchAllocationEmailContext = async (instituteId, applicationId) => {
    const infoRes = await db_1.default.query(`SELECT a.application_no,
            a.student_name,
            a.applicant_id::text,
            EXISTS (
              SELECT 1 FROM public.students AS st
              WHERE st.institute_id = a.institute_id
                AND (st.application_id = a.id OR (a.applicant_id IS NOT NULL AND st.applicant_id = a.applicant_id))
                AND LOWER(COALESCE(st.status, 'active')) = 'active'
            ) AS has_active_student,
            a.course_id::text,
            a.branch_id::text,
            a.batch_id::text,
            c.name AS course_name,
            br.name AS branch_name,
            ba.name AS batch_name,
            ba.start_time::text AS batch_start_time,
            ba.end_time::text AS batch_end_time,
            COALESCE(a.answers->>'mode', 'offline') AS study_mode,
            inst.name AS institute_name,
            inst.slug AS institute_slug,
            COALESCE(
              NULLIF(BTRIM(a.answers->>'student_email'), ''),
              NULLIF(BTRIM(s.email), ''),
              NULLIF(BTRIM(ap.email), '')
            ) AS email
     FROM public.applications AS a
     JOIN public.institutes AS inst ON inst.id = a.institute_id
     LEFT JOIN public.applicants AS ap ON ap.id = a.applicant_id
     LEFT JOIN public.students AS s ON s.application_id = a.id AND s.institute_id = a.institute_id
     LEFT JOIN public.courses AS c ON c.id = a.course_id AND c.institute_id = a.institute_id
     LEFT JOIN public.branches AS br ON br.id = a.branch_id AND br.institute_id = a.institute_id
     LEFT JOIN public.batches AS ba ON ba.id = a.batch_id AND ba.institute_id = a.institute_id
     WHERE a.id = $1::uuid AND a.institute_id = $2::uuid
     LIMIT 1`, [applicationId, instituteId]);
    return infoRes.rows[0] ?? null;
};
const dispatchAllocationEmailForRow = async (req, instituteId, row, rawEmail) => {
    const timings = row.batch_start_time && row.batch_end_time
        ? `${row.batch_start_time.slice(0, 5)} - ${row.batch_end_time.slice(0, 5)}`
        : null;
    let temporaryPassword = null;
    if (!row.has_active_student) {
        temporaryPassword = (0, studentCredentials_1.createStudentPassword)();
        if (row.applicant_id) {
            const passwordHash = await bcryptjs_1.default.hash(temporaryPassword, 12);
            await db_1.default.query(`UPDATE public.applicants SET password_hash = $2 WHERE id = $1::uuid`, [row.applicant_id, passwordHash]);
        }
    }
    const loginUrl = (0, studentCredentials_1.getStudentLoginUrl)(req, String(row.institute_slug || ''));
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
        intro: row.has_active_student
            ? `Welcome! Your course and batch have been assigned at ${row.institute_name}.`
            : `Your course and batch have been assigned at ${row.institute_name}.`,
    });
};
const recordAllocationEmailFailureAudit = async (req, instituteId, applicationId, errMessage) => {
    const actorName = typeof req.user?.name === 'string'
        ? String(req.user.name)
        : 'System';
    await db_1.default
        .query(`INSERT INTO public.audit_logs (institute_id, user_name, module, action, description, ip_address)
       VALUES ($1::uuid, $2, 'Admissions', 'Allocation Email Failed', $3, $4)`, [
        instituteId,
        actorName,
        `Allocation email not sent for application ${applicationId}: ${errMessage}`.slice(0, 500),
        req.ip || null,
    ])
        .catch(() => undefined);
};
const sendAdmissionEmailIfCourseAndBatchAssigned = async (req, instituteId, applicationId, prevAllocation) => {
    let claimedKey = null;
    try {
        const row = await fetchAllocationEmailContext(instituteId, applicationId);
        if (!row)
            return;
        if (!row.course_id || !row.batch_id)
            return;
        if (prevAllocation.course_id && prevAllocation.batch_id)
            return;
        const rawEmail = row.email ? row.email.trim().toLowerCase() : '';
        if (!rawEmail || rawEmail.endsWith('@student.local')) {
            logger.info({ instituteId, applicationId, applicationNo: row.application_no }, 'Skipping allocation email: applicant has no email address');
            return;
        }
        const assignmentKey = `${row.course_id}:${row.branch_id || ''}:${row.batch_id}`;
        const claimRes = await db_1.default.query(`UPDATE public.applications
       SET answers = COALESCE(answers, '{}'::jsonb) || jsonb_build_object('allocation_email_key', $3::text)
       WHERE id = $1::uuid
         AND institute_id = $2::uuid
         AND COALESCE(answers->>'allocation_email_key', '') <> $3::text
       RETURNING id`, [applicationId, instituteId, assignmentKey]);
        if (claimRes.rows.length === 0)
            return;
        claimedKey = assignmentKey;
        await dispatchAllocationEmailForRow(req, instituteId, row, rawEmail);
    }
    catch (emailError) {
        if (claimedKey) {
            await db_1.default
                .query(`UPDATE public.applications
           SET answers = COALESCE(answers, '{}'::jsonb) - 'allocation_email_key'
           WHERE id = $1::uuid
             AND institute_id = $2::uuid
             AND COALESCE(answers->>'allocation_email_key', '') = $3::text`, [applicationId, instituteId, claimedKey])
                .catch(() => undefined);
        }
        const errMessage = emailError instanceof Error ? emailError.message : String(emailError);
        const isDisabledOrUnconfigured = errMessage.includes('template is missing or disabled') ||
            errMessage.includes('Email delivery is not enabled');
        if (isDisabledOrUnconfigured) {
            logger.info({ instituteId, applicationId, reason: errMessage }, 'Skipping allocation email: SMTP not configured or template disabled');
        }
        else {
            logger.error({ error: emailError, instituteId, applicationId }, 'Allocation saved but student admission email failed');
        }
        await recordAllocationEmailFailureAudit(req, instituteId, applicationId, errMessage);
    }
};
const admissionService = {
    createFromAdmin: async (req, res) => {
        const user = req.user;
        const instituteId = user?.institute_id;
        if (typeof instituteId !== 'string' || !uuidSchema.safeParse(instituteId).success) {
            res.status(instituteId ? 403 : 401).json({ success: false, message: 'A valid institution session is required' });
            return;
        }
        try {
            const institution = await db_1.default.query(`SELECT slug FROM public.institutes WHERE id = $1::uuid AND status = 'active'`, [instituteId]);
            const slug = institution.rows[0]?.slug;
            if (!slug) {
                res.status(404).json({ success: false, message: 'Institution not found' });
                return;
            }
            const scope = (0, userScope_1.getUserScope)(req);
            if (scope.isBranchRestricted) {
                if (scope.branchIds.length === 0) {
                    res.status(403).json({ success: false, message: 'Permission denied: no branches assigned to your account.' });
                    return;
                }
                const bodyObj = (req.body || {});
                const requestedBranchId = typeof bodyObj.branch_id === 'string' && uuidSchema.safeParse(bodyObj.branch_id).success
                    ? bodyObj.branch_id
                    : null;
                if (requestedBranchId && !scope.branchIds.includes(requestedBranchId)) {
                    res.status(403).json({ success: false, message: 'Permission denied: cannot submit admission for another branch.' });
                    return;
                }
                const requestedBranchName = typeof bodyObj.branch_name === 'string' ? bodyObj.branch_name.trim() : '';
                if (!requestedBranchId && requestedBranchName) {
                    const bCheck = await db_1.default.query(`SELECT id FROM public.branches WHERE institute_id = $1::uuid AND LOWER(name) = LOWER($2) LIMIT 1`, [instituteId, requestedBranchName]);
                    if (bCheck.rows[0] && !scope.branchIds.includes(bCheck.rows[0].id)) {
                        res.status(403).json({ success: false, message: 'Permission denied: cannot submit admission for another branch.' });
                        return;
                    }
                }
                if (!requestedBranchId && !requestedBranchName) {
                    const defaultBranch = await db_1.default.query(`SELECT id, name FROM public.branches WHERE institute_id = $1::uuid AND id = ANY($2::uuid[]) ORDER BY is_main DESC, name ASC LIMIT 1`, [instituteId, scope.branchIds]);
                    if (defaultBranch.rows[0]) {
                        bodyObj.branch_id = defaultBranch.rows[0].id;
                        bodyObj.branch_name = defaultBranch.rows[0].name;
                    }
                }
            }
            const bodyObj = (req.body || {});
            const reqCourseId = typeof bodyObj.course_id === 'string' && uuidSchema.safeParse(bodyObj.course_id).success
                ? bodyObj.course_id
                : null;
            const reqBatchId = typeof bodyObj.batch_id === 'string' && uuidSchema.safeParse(bodyObj.batch_id).success
                ? bodyObj.batch_id
                : null;
            const reqBranchId = typeof bodyObj.branch_id === 'string' && uuidSchema.safeParse(bodyObj.branch_id).success
                ? bodyObj.branch_id
                : null;
            if (scope.isCourseRestricted && (!reqCourseId || !scope.courseIds.includes(reqCourseId))) {
                res.status(403).json({ success: false, message: 'Permission denied: cannot submit admission for an unassigned course.' });
                return;
            }
            if (scope.isBatchRestricted) {
                if (!(await (0, userScope_1.canAccessScopedRecord)(db_1.default, instituteId, scope, reqBranchId, reqBatchId, {
                    recordCourseId: reqCourseId,
                }))) {
                    res.status(403).json({ success: false, message: 'Permission denied: selected batch or course is outside your assigned batch scope.' });
                    return;
                }
            }
            const delegatedReq = Object.assign(Object.create(req), {
                params: { ...req.params, slug },
            });
            await (0, publicInstitutionService_1.submitAdmission)(delegatedReq, res);
        }
        catch (error) {
            logger.error({ error, instituteId }, 'Could not create admission from admin form');
            res.status(500).json({ success: false, message: 'Unable to create admission application' });
        }
    },
    createPaymentOrder: async (req, res) => {
        const user = req.user;
        const instituteId = user?.institute_id;
        if (typeof instituteId !== 'string' || !uuidSchema.safeParse(instituteId).success) {
            res.status(instituteId ? 403 : 401).json({ success: false, message: 'A valid institution session is required' });
            return;
        }
        try {
            const instRes = await db_1.default.query(`SELECT id, name FROM public.institutes WHERE id = $1::uuid AND status = 'active' LIMIT 1`, [instituteId]);
            const institute = instRes.rows[0];
            if (!institute) {
                res.status(404).json({ success: false, message: 'Institution not found or inactive' });
                return;
            }
            const { amount, course_id, student_name, student_email, student_phone, existing_student_id, application_id, } = req.body;
            const scope = (0, userScope_1.getUserScope)(req);
            if (typeof application_id === 'string' && uuidSchema.safeParse(application_id).success) {
                const appRow = await db_1.default.query(`SELECT branch_id, batch_id, course_id FROM public.applications WHERE id = $1::uuid AND institute_id = $2::uuid LIMIT 1`, [application_id, instituteId]);
                if (!appRow.rows[0]) {
                    res.status(404).json({ success: false, message: 'Admission application not found' });
                    return;
                }
                if (!(await (0, userScope_1.canAccessScopedRecord)(db_1.default, instituteId, scope, appRow.rows[0].branch_id, appRow.rows[0].batch_id, {
                    recordCourseId: appRow.rows[0].course_id,
                }))) {
                    res.status(403).json({ success: false, message: 'Permission denied for this admission application.' });
                    return;
                }
            }
            else if (scope.isCourseRestricted) {
                if (typeof course_id !== 'string' || !uuidSchema.safeParse(course_id).success || !scope.courseIds.includes(course_id)) {
                    res.status(403).json({ success: false, message: 'Permission denied: course is outside your assigned scope.' });
                    return;
                }
            }
            const orderResult = await (0, publicInstitutionService_1.createRazorpayOrderForInstitute)(institute.id, institute.name, {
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
        }
        catch (error) {
            logger.error({ error, instituteId }, 'Could not create Razorpay order for admin admission');
            res.status(500).json({ success: false, message: 'Failed to initiate payment gateway order' });
        }
    },
    list: async (req, res) => {
        const user = req.user;
        const instituteId = user?.institute_id;
        if (typeof instituteId !== 'string' || !uuidSchema.safeParse(instituteId).success) {
            res.status(instituteId ? 403 : 401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            let filterSql = '';
            const params = [instituteId];
            filterSql += await (0, userScope_1.buildBranchScopeCondition)(db_1.default, instituteId, scope, 'application.branch_id', params);
            filterSql += (0, userScope_1.buildCourseDirectScopeCondition)(scope, 'application.course_id', params);
            filterSql += (0, userScope_1.buildBatchScopeCondition)(scope, 'application.batch_id', params, {
                courseColumnExpr: 'application.course_id',
            });
            const requestedBranchId = typeof req.query.branch_id === 'string' && uuidSchema.safeParse(req.query.branch_id).success
                ? req.query.branch_id
                : null;
            if (requestedBranchId) {
                params.push(requestedBranchId);
                filterSql += ` AND application.branch_id = $${params.length}::uuid`;
            }
            const result = await db_1.default.query(`${admissionSelect}
        ${filterSql}
        ORDER BY COALESCE(application.submitted_at, application.created_at) DESC,
          application.id DESC`, params);
            res.status(200).json({ success: true, data: result.rows });
        }
        catch (error) {
            logger.error({ error, instituteId }, 'Could not retrieve admission applications');
            res.status(500).json({ success: false, message: 'Unable to retrieve admission applications' });
        }
    },
    getById: async (req, res) => {
        const user = req.user;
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
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            let scopeSql = '';
            const params = [instituteId, parsedId.data];
            scopeSql += await (0, userScope_1.buildBranchScopeCondition)(db_1.default, instituteId, scope, 'application.branch_id', params);
            scopeSql += (0, userScope_1.buildBatchScopeCondition)(scope, 'application.batch_id', params, {
                courseColumnExpr: 'application.course_id',
            });
            const result = await db_1.default.query(`${admissionSelect} AND application.id = $2::uuid ${scopeSql}`, params);
            if (!result.rows[0]) {
                res.status(404).json({ success: false, message: 'Admission application not found' });
                return;
            }
            res.status(200).json({ success: true, data: result.rows[0] });
        }
        catch (error) {
            logger.error({ error, instituteId, applicationId: parsedId.data }, 'Could not retrieve admission application');
            res.status(500).json({ success: false, message: 'Unable to retrieve admission application' });
        }
    },
    listFees: async (req, res) => {
        const user = req.user;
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
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            const applicationResult = await db_1.default.query(`SELECT id, branch_id, batch_id, course_id FROM public.applications WHERE id = $2::uuid AND institute_id = $1::uuid`, [instituteId, parsedId.data]);
            const appRow = applicationResult.rows[0];
            if (!appRow) {
                res.status(404).json({ success: false, message: 'Admission application not found' });
                return;
            }
            if (!(await (0, userScope_1.canAccessScopedRecord)(db_1.default, instituteId, scope, appRow.branch_id, appRow.batch_id, {
                recordCourseId: appRow.course_id,
            }))) {
                res.status(403).json({ success: false, message: 'Permission denied for this admission application.' });
                return;
            }
            const result = await db_1.default.query(`SELECT component.id, component.component_type, component.name,
          component.amount, component.is_payable_on_apply, component.is_refundable,
          component.tax_percent, component.sort_order,
          TO_CHAR(component.due_date, 'YYYY-MM-DD') AS due_date
        FROM public.applications AS application
        JOIN public.fee_components AS component
          ON component.institute_id = application.institute_id
          AND component.course_id = application.course_id
          AND (component.branch_id IS NULL OR component.branch_id = application.branch_id)
        WHERE application.id = $2::uuid
          AND application.institute_id = $1::uuid
        ORDER BY component.sort_order, component.name`, [instituteId, parsedId.data]);
            res.status(200).json({ success: true, data: result.rows });
        }
        catch (error) {
            logger.error({ error, instituteId, applicationId: parsedId.data }, 'Could not retrieve admission fees');
            res.status(500).json({ success: false, message: 'Unable to retrieve admission fees' });
        }
    },
    getWorkflowSummary: async (req, res) => {
        const user = req.user;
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
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            const appCheckRes = await db_1.default.query(`SELECT id, branch_id, batch_id, course_id FROM public.applications WHERE id = $2::uuid AND institute_id = $1::uuid`, [instituteId, parsedId.data]);
            const appCheck = appCheckRes.rows[0];
            if (!appCheck) {
                res.status(404).json({ success: false, message: 'Admission application not found' });
                return;
            }
            if (!(await (0, userScope_1.canAccessScopedRecord)(db_1.default, instituteId, scope, appCheck.branch_id, appCheck.batch_id, {
                recordCourseId: appCheck.course_id,
            }))) {
                res.status(403).json({ success: false, message: 'Permission denied for this admission application.' });
                return;
            }
            const result = await db_1.default.query(`SELECT application.status,
          (SELECT COUNT(*)::int FROM public.application_documents AS document
            WHERE document.application_id = application.id AND document.institute_id = application.institute_id) AS document_count,
          (SELECT COUNT(*)::int FROM public.application_documents AS document
            WHERE document.application_id = application.id AND document.institute_id = application.institute_id
              AND LOWER(COALESCE(document.verification, 'pending')) = 'verified') AS verified_document_count,
          (SELECT COALESCE(SUM(component.amount * (1 + COALESCE(component.tax_percent, 0) / 100)), 0)
            FROM public.fee_components AS component
            WHERE component.institute_id = application.institute_id
              AND component.course_id = application.course_id
              AND (component.branch_id IS NULL OR component.branch_id = application.branch_id)) AS total_fees,
          (SELECT COALESCE(SUM(payment.amount), 0) FROM public.payments AS payment
            WHERE payment.application_id = application.id AND payment.institute_id = application.institute_id
              AND payment.cancelled_at IS NULL
              AND LOWER(payment.status) IN ('paid', 'succeeded', 'completed', 'captured', 'partially_refunded', 'refunded'))
          - (SELECT COALESCE(SUM(refund.amount), 0) FROM public.admission_refunds AS refund
            WHERE refund.application_id = application.id AND refund.institute_id = application.institute_id
              AND refund.status = 'processed') AS paid_amount,
          (SELECT COALESCE(SUM(refund.amount), 0) FROM public.admission_refunds AS refund
            WHERE refund.application_id = application.id AND refund.institute_id = application.institute_id
              AND refund.status = 'processed') AS refunded_amount,
          COALESCE((SELECT json_agg(json_build_object(
              'status', history.to_status, 'remarks', history.remarks, 'date', history.changed_at
            ) ORDER BY history.changed_at, history.id)
            FROM public.application_status_history AS history
            WHERE history.application_id = application.id AND history.institute_id = application.institute_id), '[]'::json) AS activity
        FROM public.applications AS application
        WHERE application.id = $2::uuid AND application.institute_id = $1::uuid`, [instituteId, parsedId.data]);
            if (!result.rows[0]) {
                res.status(404).json({ success: false, message: 'Admission application not found' });
                return;
            }
            const feeSummary = await (0, feeLedgerHelper_1.getApplicationFeeSummary)(db_1.default, instituteId, parsedId.data);
            res.status(200).json({
                success: true,
                data: {
                    ...result.rows[0],
                    total_fees: feeSummary ? feeSummary.net_payable : result.rows[0].total_fees,
                    paid_amount: feeSummary ? feeSummary.net_paid : result.rows[0].paid_amount,
                    refunded_amount: feeSummary ? feeSummary.refunded_total : result.rows[0].refunded_amount,
                    fee_summary: feeSummary,
                },
            });
        }
        catch (error) {
            logger.error({ error, instituteId, applicationId: parsedId.data }, 'Could not retrieve admission workflow summary');
            res.status(500).json({ success: false, message: 'Unable to retrieve admission workflow summary' });
        }
    },
    listPayments: async (req, res) => {
        const user = req.user;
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
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            const appCheckRes = await db_1.default.query(`SELECT id, branch_id, batch_id, course_id FROM public.applications WHERE id = $2::uuid AND institute_id = $1::uuid`, [instituteId, parsedId.data]);
            const appCheck = appCheckRes.rows[0];
            if (!appCheck) {
                res.status(404).json({ success: false, message: 'Admission application not found' });
                return;
            }
            if (!(await (0, userScope_1.canAccessScopedRecord)(db_1.default, instituteId, scope, appCheck.branch_id, appCheck.batch_id, {
                recordCourseId: appCheck.course_id,
            }))) {
                res.status(403).json({ success: false, message: 'Permission denied for this admission application.' });
                return;
            }
            const result = await db_1.default.query(`SELECT payment.id, payment.receipt_no, payment.amount, payment.currency, payment.provider,
          payment.method, payment.provider_payment_id AS reference, payment.provider_order_id,
          payment.payment_category, payment.notes, payment.cancelled_at, payment.cancellation_reason,
          payment.status, payment.paid_at, payment.created_at, component.name AS fee_component,
          payment.raw_response->>'offline_payment_proof_file_name' AS proof_file_name,
          payment.raw_response->>'offline_payment_review_status' AS proof_review_status,
          payment.raw_response->>'offline_payment_review_note' AS proof_review_note,
          COALESCE((SELECT SUM(refund.amount) FROM public.admission_refunds AS refund
            WHERE refund.payment_id = payment.id AND refund.status = 'processed'), 0) AS refunded_amount
        FROM public.applications AS application
        JOIN public.payments AS payment
          ON payment.application_id = application.id AND payment.institute_id = application.institute_id
        LEFT JOIN public.fee_components AS component ON component.id = payment.fee_component_id
        WHERE application.id = $2::uuid AND application.institute_id = $1::uuid
        ORDER BY COALESCE(payment.paid_at, payment.created_at) DESC, payment.id DESC`, [instituteId, parsedId.data]);
            const exists = await db_1.default.query('SELECT 1 FROM public.applications WHERE id = $1::uuid AND institute_id = $2::uuid', [parsedId.data, instituteId]);
            if (!exists.rowCount) {
                res.status(404).json({ success: false, message: 'Admission application not found' });
                return;
            }
            res.status(200).json({ success: true, data: result.rows });
        }
        catch (error) {
            logger.error({ error, instituteId, applicationId: parsedId.data }, 'Could not retrieve admission payments');
            res.status(500).json({ success: false, message: 'Unable to retrieve admission payments' });
        }
    },
    getPaymentProof: async (req, res) => {
        const user = req.user;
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
        try {
            const result = await db_1.default.query(`SELECT payment.raw_response->>'offline_payment_proof_file_name' AS file_name,
                payment.raw_response->>'offline_payment_proof_mime_type' AS mime_type,
                payment.raw_response->>'offline_payment_proof_base64' AS content_base64
         FROM public.applications AS application
         JOIN public.payments AS payment
           ON payment.application_id = application.id AND payment.institute_id = application.institute_id
         WHERE application.id = $1::uuid AND application.institute_id = $2::uuid
           AND payment.id = $3::uuid
           AND payment.raw_response->>'student_offline_submission' = 'true'`, [parsedApplicationId.data, instituteId, parsedPaymentId.data]);
            const proof = result.rows[0];
            if (!proof?.content_base64 || !proof.file_name || !proof.mime_type) {
                res.status(404).json({ success: false, message: 'Payment proof not found' });
                return;
            }
            res.status(200).json({ success: true, data: proof });
        }
        catch (error) {
            logger.error({ error, instituteId, applicationId: parsedApplicationId.data, paymentId: parsedPaymentId.data }, 'Could not retrieve student payment proof');
            res.status(500).json({ success: false, message: 'Unable to retrieve payment proof' });
        }
    },
    reviewPaymentProof: async (req, res) => {
        const user = req.user;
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
        const { decision, review_note: reviewNote } = req.body;
        const userId = user?.id;
        const reviewedBy = typeof userId === 'string' && uuidSchema.safeParse(userId).success ? userId : null;
        const client = await db_1.default.connect();
        try {
            await client.query('BEGIN');
            const result = await client.query(`SELECT application.id AS application_id, application.status AS application_status,
                application.course_id, application.branch_id,
                payment.amount::text, payment.method, payment.status
         FROM public.applications AS application
         JOIN public.payments AS payment
           ON payment.application_id = application.id AND payment.institute_id = application.institute_id
         WHERE application.id = $1::uuid AND application.institute_id = $2::uuid
           AND payment.id = $3::uuid AND payment.provider = 'manual'
           AND payment.raw_response->>'student_offline_submission' = 'true'
           AND NULLIF(payment.raw_response->>'offline_payment_proof_base64', '') IS NOT NULL
         FOR UPDATE OF application, payment`, [parsedApplicationId.data, instituteId, parsedPaymentId.data]);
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
                await client.query(`UPDATE public.payments
           SET status = 'failed',
               raw_response = COALESCE(raw_response, '{}'::jsonb) || $2::jsonb
           WHERE id = $1::uuid`, [parsedPaymentId.data, reviewData]);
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
                res.status(409).json({ success: false, message: 'Payment cannot be approved for a withdrawn or rejected application' });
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
            const proofMode = (0, feeLedgerHelper_1.normalizePaymentMode)(payment.method || 'cash');
            const approvedProofStatus = (0, feeLedgerHelper_1.derivePaymentStatusForMode)(proofMode, { gatewayVerified: false });
            await client.query(`UPDATE public.payments
         SET status = $3::varchar,
             paid_at = CASE WHEN $3 = 'paid' THEN CURRENT_TIMESTAMP ELSE paid_at END,
             raw_response = COALESCE(raw_response, '{}'::jsonb) || $2::jsonb
         WHERE id = $1::uuid`, [parsedPaymentId.data, reviewData, approvedProofStatus]);
            const changedById = typeof user?.id === 'string'
                ? (user.id)
                : null;
            await (0, feeLedgerHelper_1.recalculateApplicationPaymentStatus)(client, instituteId, payment.application_id, {
                changedBy: changedById,
                reason: `Offline payment proof approved (INR ${amount.toFixed(2)})`,
            });
            await (0, exports.ensureStudentCreatedFromApplication)(client, instituteId, payment.application_id);
            await client.query(`INSERT INTO public.audit_logs (institute_id, user_name, module, action, description, ip_address)
         VALUES ($1::uuid, $2, 'fees', 'approve_payment_proof', $3, $4)`, [
                instituteId,
                String(user?.name || user?.email || 'System User'),
                `Approved offline payment proof ${parsedPaymentId.data} (INR ${amount.toFixed(2)}) for application ${payment.application_id}`,
                req.ip || null,
            ]);
            await client.query('COMMIT');
            res.status(200).json({
                success: true,
                message: 'Offline payment approved and verified.',
            });
        }
        catch (error) {
            await client.query('ROLLBACK').catch(() => undefined);
            logger.error({
                error,
                instituteId,
                applicationId: parsedApplicationId.data,
                paymentId: parsedPaymentId.data,
            }, 'Could not review student offline payment proof');
            res.status(500).json({ success: false, message: 'Unable to review offline payment proof' });
        }
        finally {
            client.release();
        }
    },
    recordPayment: async (req, res) => {
        const user = req.user;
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
        const { amount, method, reference, fee_component_id: feeComponentId, payment_category: paymentCategory = 'fee', notes = '', paid_at: paidAt, razorpay_order_id: razorpayOrderId, razorpay_payment_id: razorpayPaymentId, razorpay_signature: razorpaySignature, idempotency_key: bodyIdempotencyKey, } = req.body;
        const headerIdempotencyKey = typeof req.headers?.['idempotency-key'] === 'string' ? req.headers['idempotency-key'].trim() : '';
        const idempotencyKey = (bodyIdempotencyKey || headerIdempotencyKey || '').slice(0, 128) || null;
        await (0, ensureFeeSchema_1.ensureFeeSchema)();
        let client = null;
        try {
            client = await db_1.default.connect();
            await client.query('BEGIN');
            const app = await client.query(`SELECT status, course_id, branch_id, batch_id FROM public.applications
        WHERE id = $1::uuid AND institute_id = $2::uuid FOR UPDATE`, [parsedId.data, instituteId]);
            if (!app.rows[0]) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Admission application not found' });
                return;
            }
            const applicationRow = app.rows[0];
            const scope = (0, userScope_1.getUserScope)(req);
            const canRecord = await (0, userScope_1.canAccessScopedRecord)(client, instituteId, scope, applicationRow.branch_id, applicationRow.batch_id, { recordCourseId: applicationRow.course_id });
            if (!canRecord) {
                await client.query('ROLLBACK');
                res.status(403).json({
                    success: false,
                    message: 'Permission denied: cannot record payment outside your assigned branch, course, or batch scope.',
                });
                return;
            }
            const stuLookup = await client.query(`SELECT id FROM public.students WHERE application_id = $1::uuid AND institute_id = $2::uuid LIMIT 1`, [parsedId.data, instituteId]);
            const linkedStudentId = stuLookup.rows[0]?.id ?? null;
            const effectiveMethodForCheck = razorpayPaymentId || razorpayOrderId || razorpaySignature ? 'online' : method;
            if (idempotencyKey) {
                const replay = await (0, feeLedgerHelper_1.verifyIdempotentPaymentReplay)(client, instituteId, idempotencyKey, scope, {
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
                    const replayList = await db_1.default.query(`SELECT payment.id, payment.receipt_no, payment.amount, payment.currency, payment.provider, payment.method,
              payment.provider_payment_id AS reference, payment.provider_order_id,
              payment.payment_category, payment.notes, payment.cancelled_at, payment.cancellation_reason,
              payment.status, payment.paid_at, payment.created_at, component.name AS fee_component,
              COALESCE((SELECT SUM(refund.amount) FROM public.admission_refunds AS refund
                WHERE refund.payment_id = payment.id AND refund.status = 'processed'), 0) AS refunded_amount
            FROM public.payments AS payment
            LEFT JOIN public.fee_components AS component ON component.id = payment.fee_component_id
            WHERE payment.application_id = $1::uuid AND payment.institute_id = $2::uuid
            ORDER BY COALESCE(payment.paid_at, payment.created_at) DESC, payment.id DESC`, [parsedId.data, instituteId]);
                    res.status(200).json({ success: true, data: replayList.rows, idempotent_replay: true });
                    return;
                }
            }
            if (feeComponentId) {
                const component = await client.query(`SELECT 1 FROM public.fee_components WHERE id = $1::uuid
          AND institute_id = $2::uuid AND course_id = $3::uuid
          AND (branch_id IS NULL OR branch_id = $4::uuid)`, [feeComponentId, instituteId, applicationRow.course_id, applicationRow.branch_id]);
                if (!component.rowCount) {
                    await client.query('ROLLBACK');
                    res.status(400).json({ success: false, message: 'The selected fee component is not part of this application' });
                    return;
                }
            }
            const instConfig = await (0, instituteConfigHelper_1.getInstituteConfig)(client, instituteId);
            const enabledMethods = instConfig.payment_method_settings.enabled_methods || [];
            const normalizedMethod = String(method || '').trim().toLowerCase();
            if (enabledMethods.length > 0 && normalizedMethod !== 'other') {
                const mapped = normalizedMethod === 'online'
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
            const feeSummary = await (0, feeLedgerHelper_1.getApplicationFeeSummary)(client, instituteId, parsedId.data);
            const balanceValidation = (0, feeLedgerHelper_1.validateApplicationPayableBalance)(feeSummary, applicationRow.status, amount, paymentCategory);
            if (!balanceValidation.ok) {
                await client.query('ROLLBACK');
                res.status(balanceValidation.status).json({ success: false, message: balanceValidation.message });
                return;
            }
            const outstanding = feeSummary?.balance_due ?? 0;
            let effectiveProvider = 'manual';
            let effectiveMethod = method;
            let effectiveProviderOrderId = null;
            let effectiveProviderPaymentId = reference;
            let effectiveRawResponse = null;
            const hasAnyRazorpayParam = Boolean(razorpayPaymentId || razorpayOrderId || razorpaySignature);
            if (hasAnyRazorpayParam) {
                if (!razorpayPaymentId || !razorpayOrderId || !razorpaySignature) {
                    await client.query('ROLLBACK');
                    res.status(400).json({ success: false, message: 'Incomplete Razorpay payment verification details.' });
                    return;
                }
                const rzpCreds = await (0, paymentGatewayService_1.getActiveInstituteRazorpay)(instituteId);
                if (!rzpCreds) {
                    await client.query('ROLLBACK');
                    res.status(400).json({ success: false, message: 'Online payment gateway is not active for this institution.' });
                    return;
                }
                const expectedSignature = (0, node_crypto_1.createHmac)('sha256', rzpCreds.key_secret)
                    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
                    .digest();
                const receivedSignature = Buffer.from(String(razorpaySignature), 'hex');
                if (receivedSignature.length !== expectedSignature.length ||
                    !(0, node_crypto_1.timingSafeEqual)(expectedSignature, receivedSignature)) {
                    await client.query('ROLLBACK');
                    res.status(400).json({ success: false, message: 'Razorpay payment signature verification failed.' });
                    return;
                }
                const dupRzp = await client.query(`SELECT id FROM public.payments WHERE institute_id = $1::uuid AND provider = 'razorpay' AND provider_payment_id = $2 LIMIT 1`, [instituteId, razorpayPaymentId]);
                if (dupRzp.rows.length > 0) {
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
            const receiptNo = await (0, feeLedgerHelper_1.generateNextReceiptNumber)(client, instituteId);
            let createdPayment;
            try {
                createdPayment = await (0, feeLedgerHelper_1.createPaymentRecord)(client, {
                    instituteId,
                    applicationId: parsedId.data,
                    studentId: linkedStudentId,
                    courseId: applicationRow.course_id,
                    feeComponentId: feeComponentId || null,
                    amount,
                    provider: effectiveProvider,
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
            }
            catch (modeErr) {
                if (modeErr instanceof feeLedgerHelper_1.InvalidPaymentModeError) {
                    await client.query('ROLLBACK');
                    res.status(400).json({ success: false, message: modeErr.message });
                    return;
                }
                throw modeErr;
            }
            const changedByUserId = typeof user?.id === 'string'
                ? (user.id)
                : null;
            await (0, feeLedgerHelper_1.recalculateApplicationPaymentStatus)(client, instituteId, parsedId.data, {
                changedBy: changedByUserId,
                reason: `Payment recorded: INR ${amount.toFixed(2)} via ${createdPayment.method} (${createdPayment.status})`,
            });
            const postAppRes = await client.query(`SELECT status FROM public.applications WHERE id = $1::uuid AND institute_id = $2::uuid LIMIT 1`, [parsedId.data, instituteId]);
            const postStatus = String(postAppRes.rows[0]?.status || applicationRow.status).toLowerCase();
            if (createdPayment.status === 'paid' &&
                !['rejected', 'withdrawn'].includes(postStatus) &&
                (amount > 0 || postStatus === 'admitted' || postStatus === 'approved')) {
                await (0, exports.ensureStudentCreatedFromApplication)(client, instituteId, parsedId.data);
            }
            await client.query('COMMIT');
            const result = await db_1.default.query(`SELECT payment.id, payment.receipt_no, payment.amount, payment.currency, payment.provider, payment.method,
          payment.provider_payment_id AS reference, payment.provider_order_id,
          payment.payment_category, payment.notes, payment.cancelled_at, payment.cancellation_reason,
          payment.status, payment.paid_at, payment.created_at, component.name AS fee_component,
          COALESCE((SELECT SUM(refund.amount) FROM public.admission_refunds AS refund
            WHERE refund.payment_id = payment.id AND refund.status = 'processed'), 0) AS refunded_amount
        FROM public.payments AS payment
        LEFT JOIN public.fee_components AS component ON component.id = payment.fee_component_id
        WHERE payment.application_id = $1::uuid AND payment.institute_id = $2::uuid
        ORDER BY COALESCE(payment.paid_at, payment.created_at) DESC, payment.id DESC`, [parsedId.data, instituteId]);
            res.status(201).json({ success: true, data: result.rows });
        }
        catch (error) {
            if (client)
                await client.query('ROLLBACK').catch(() => undefined);
            logger.error({ error, instituteId, applicationId: parsedId.data }, 'Could not record admission payment');
            res.status(500).json({ success: false, message: 'Unable to record admission payment' });
        }
        finally {
            client?.release();
        }
    },
    updateEligibility: async (req, res) => {
        const user = req.user;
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
        const { decision, remarks } = req.body;
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            const appCheckRes = await db_1.default.query(`SELECT id, branch_id, batch_id, course_id FROM public.applications WHERE id = $2::uuid AND institute_id = $1::uuid`, [instituteId, parsedId.data]);
            const appCheck = appCheckRes.rows[0];
            if (!appCheck) {
                res.status(404).json({ success: false, message: 'Admission application not found' });
                return;
            }
            if (!(await (0, userScope_1.canAccessScopedRecord)(db_1.default, instituteId, scope, appCheck.branch_id, appCheck.batch_id, {
                recordCourseId: appCheck.course_id,
            }))) {
                res.status(403).json({ success: false, message: 'Permission denied for this admission application.' });
                return;
            }
            const result = await db_1.default.query(`UPDATE public.applications AS application
        SET answers = COALESCE(application.answers, '{}'::jsonb) || $3::jsonb
        WHERE application.id = $1::uuid AND application.institute_id = $2::uuid
        RETURNING application.status`, [parsedId.data, instituteId, JSON.stringify({ eligibility_status: decision, eligibility_remarks: remarks })]);
            if (!result.rows[0]) {
                res.status(404).json({ success: false, message: 'Admission application not found' });
                return;
            }
            await db_1.default.query(`INSERT INTO public.application_status_history (
          institute_id, application_id, from_status, to_status, remarks, visible_to_applicant, changed_at
        ) VALUES ($1::uuid, $2::uuid, $3, $3, $4, false, CURRENT_DATE)`, [instituteId, parsedId.data, result.rows[0].status, `Eligibility decision updated: ${decision}${remarks ? ` — ${remarks}` : ''}`]);
            const updated = await db_1.default.query(`${admissionSelect} AND application.id = $2::uuid`, [instituteId, parsedId.data]);
            res.status(200).json({ success: true, data: updated.rows[0] });
        }
        catch (error) {
            logger.error({ error, instituteId, applicationId: parsedId.data }, 'Could not update admission eligibility');
            res.status(500).json({ success: false, message: 'Unable to update admission eligibility' });
        }
    },
    updateAllocation: async (req, res) => {
        const user = req.user;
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
        const allocation = req.body;
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            if (!(await (0, userScope_1.canAccessScopedRecord)(db_1.default, instituteId, scope, allocation.branch_id, allocation.batch_id, {
                recordCourseId: allocation.course_id,
            }))) {
                res.status(403).json({
                    success: false,
                    message: 'Permission denied: target course, branch, or batch is outside your assigned scope.',
                });
                return;
            }
            const selection = await db_1.default.query(`SELECT
          EXISTS (
            SELECT 1 FROM public.courses
            WHERE id = $2::uuid AND institute_id = $1::uuid AND LOWER(COALESCE(status, 'active')) = 'active'
          )
          AND ($3::uuid IS NULL OR EXISTS (SELECT 1 FROM public.branches WHERE id = $3::uuid AND institute_id = $1::uuid))
          AND ($4::uuid IS NULL OR EXISTS (
            SELECT 1 FROM public.batches WHERE id = $4::uuid AND institute_id = $1::uuid
              AND course_id = $2::uuid
              AND LOWER(COALESCE(status, 'upcoming')) NOT IN ('cancelled', 'canceled', 'suspended', 'inactive', 'discontinued', 'completed')
              AND ($3::uuid IS NULL OR branch_id IS NULL OR branch_id = $3::uuid)
          )) AS valid`, [instituteId, allocation.course_id, allocation.branch_id, allocation.batch_id]);
            if (!selection.rows[0]?.valid) {
                res.status(400).json({
                    success: false,
                    message: 'Selected course, branch, or batch is inactive, cancelled, suspended, discontinued, or invalid.',
                });
                return;
            }
            const prevRow = await db_1.default.query(`SELECT course_id::text, branch_id::text, batch_id::text FROM public.applications WHERE id = $1::uuid AND institute_id = $2::uuid LIMIT 1`, [parsedId.data, instituteId]);
            const prevAllocation = {
                course_id: prevRow.rows[0]?.course_id ?? null,
                branch_id: prevRow.rows[0]?.branch_id ?? null,
                batch_id: prevRow.rows[0]?.batch_id ?? null,
            };
            const result = await db_1.default.query(`UPDATE public.applications AS application
        SET course_id = $3::uuid, branch_id = $4::uuid, batch_id = $5::uuid,
          answers = COALESCE(application.answers, '{}'::jsonb) || jsonb_build_object('mode', $6::text)
        WHERE application.id = $1::uuid AND application.institute_id = $2::uuid
        RETURNING application.status`, [parsedId.data, instituteId, allocation.course_id, allocation.branch_id, allocation.batch_id, allocation.mode]);
            if (!result.rows[0]) {
                res.status(404).json({ success: false, message: 'Admission application not found' });
                return;
            }
            await db_1.default.query(`INSERT INTO public.application_status_history (
          institute_id, application_id, from_status, to_status, remarks, visible_to_applicant, changed_at
        ) VALUES ($1::uuid, $2::uuid, $3, $3, 'Course, branch, study mode, and batch selection updated', false, CURRENT_DATE)`, [instituteId, parsedId.data, result.rows[0].status]);
            await sendAdmissionEmailIfCourseAndBatchAssigned(req, instituteId, parsedId.data, prevAllocation);
            const updated = await db_1.default.query(`${admissionSelect} AND application.id = $2::uuid`, [instituteId, parsedId.data]);
            res.status(200).json({ success: true, data: updated.rows[0] });
        }
        catch (error) {
            logger.error({ error, instituteId, applicationId: parsedId.data }, 'Could not update admission allocation');
            res.status(500).json({ success: false, message: 'Unable to update admission allocation' });
        }
    },
    resendAllocationEmail: async (req, res) => {
        const user = req.user;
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
        try {
            const row = await fetchAllocationEmailContext(instituteId, parsedId.data);
            if (!row) {
                res.status(404).json({ success: false, message: 'Admission application not found' });
                return;
            }
            const scope = (0, userScope_1.getUserScope)(req);
            if (!(await (0, userScope_1.canAccessScopedRecord)(db_1.default, instituteId, scope, row.branch_id, row.batch_id, {
                recordCourseId: row.course_id,
            }))) {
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
            }
            catch (emailError) {
                const errMessage = emailError instanceof Error ? emailError.message : String(emailError);
                await recordAllocationEmailFailureAudit(req, instituteId, parsedId.data, errMessage);
                res.status(502).json({
                    success: false,
                    message: errMessage || 'Unable to send admission email.',
                });
                return;
            }
            const assignmentKey = `${row.course_id}:${row.branch_id || ''}:${row.batch_id}`;
            await db_1.default.query(`UPDATE public.applications
         SET answers = COALESCE(answers, '{}'::jsonb) || jsonb_build_object('allocation_email_key', $3::text)
         WHERE id = $1::uuid AND institute_id = $2::uuid`, [parsedId.data, instituteId, assignmentKey]);
            res.status(200).json({
                success: true,
                message: `Admission email sent to ${rawEmail}.`,
            });
        }
        catch (error) {
            logger.error({ error, instituteId, applicationId: parsedId.data }, 'Could not resend admission email');
            res.status(500).json({ success: false, message: 'Unable to resend admission email' });
        }
    },
    updateStatus: async (req, res) => {
        const user = req.user;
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
        const { status, notes } = req.body;
        const normalizedStatus = normalizeStatusToDb(status) || 'under_review';
        const client = await db_1.default.connect();
        try {
            await client.query('BEGIN');
            const current = await client.query(`SELECT status, application_no FROM public.applications
        WHERE id = $1::uuid AND institute_id = $2::uuid FOR UPDATE`, [parsedId.data, instituteId]);
            if (!current.rows[0]) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Admission application not found' });
                return;
            }
            const currentStatusLower = current.rows[0].status.toLowerCase();
            const feeSummary = await (0, feeLedgerHelper_1.getApplicationFeeSummary)(client, instituteId, parsedId.data);
            const currentPaymentStatus = feeSummary?.payment_status ?? 'pending';
            const transitionCheck = validateManualAdmissionTransition(currentStatusLower, normalizedStatus, currentPaymentStatus);
            if (!transitionCheck.ok) {
                await client.query('ROLLBACK');
                res.status(400).json({
                    success: false,
                    message: transitionCheck.message,
                });
                return;
            }
            const changedById = typeof user?.id === 'string'
                ? (user.id)
                : null;
            await client.query(`UPDATE public.applications
        SET status = $3,
            admin_remarks = $4
        WHERE id = $1::uuid AND institute_id = $2::uuid`, [parsedId.data, instituteId, normalizedStatus, notes]);
            if (normalizedStatus !== currentStatusLower || Boolean(notes)) {
                await client.query(`INSERT INTO public.application_status_history (
            institute_id, application_id, from_status, to_status, remarks,
            changed_by, visible_to_applicant, changed_at
          ) VALUES (
            $1::uuid, $2::uuid, $3, $4, $5,
            (SELECT id FROM public.staff_users WHERE id = $6::uuid LIMIT 1),
            true, CURRENT_DATE
          )`, [instituteId, parsedId.data, current.rows[0].status, normalizedStatus, notes || null, changedById]);
            }
            const syncRes = await (0, feeLedgerHelper_1.syncAdmissionStatus)(client, instituteId, parsedId.data, {
                paymentStatus: currentPaymentStatus,
                trigger: 'manual',
                changedBy: changedById,
            });
            const finalStatusAfterSync = syncRes?.current_status ?? normalizedStatus;
            if (finalStatusAfterSync === 'admitted' || (finalStatusAfterSync === 'approved' && currentPaymentStatus !== 'refunded')) {
                await (0, exports.ensureStudentCreatedFromApplication)(client, instituteId, parsedId.data);
            }
            else if (finalStatusAfterSync === 'rejected' || finalStatusAfterSync === 'withdrawn') {
                await deactivateStudentAndReleaseSeat(client, instituteId, parsedId.data, current.rows[0].application_no, finalStatusAfterSync, notes || `Application marked ${finalStatusAfterSync}`);
            }
            await client.query('COMMIT');
            const result = await db_1.default.query(`${admissionSelect} AND application.id = $2::uuid`, [instituteId, parsedId.data]);
            res.status(200).json({ success: true, data: result.rows[0] });
        }
        catch (error) {
            await client.query('ROLLBACK').catch(() => undefined);
            logger.error({ error, instituteId, applicationId: parsedId.data }, 'Could not update admission status');
            res.status(500).json({ success: false, message: 'Unable to update admission status' });
        }
        finally {
            client.release();
        }
    },
    listDocuments: async (req, res) => {
        const user = req.user;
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
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            const appCheckRes = await db_1.default.query(`SELECT id, branch_id, batch_id, course_id FROM public.applications WHERE id = $2::uuid AND institute_id = $1::uuid`, [instituteId, parsedId.data]);
            const appCheck = appCheckRes.rows[0];
            if (!appCheck) {
                res.status(404).json({ success: false, message: 'Admission application not found' });
                return;
            }
            if (!(await (0, userScope_1.canAccessScopedRecord)(db_1.default, instituteId, scope, appCheck.branch_id, appCheck.batch_id, {
                recordCourseId: appCheck.course_id,
            }))) {
                res.status(403).json({ success: false, message: 'Permission denied for this admission application.' });
                return;
            }
            const result = await db_1.default.query(`SELECT
          document.id,
          document.file_name,
          document.storage_key,
          document.mime_type,
          document.verification,
          document.reviewer_note,
          COALESCE(application.submitted_at, application.created_at) AS uploaded_at
        FROM public.applications AS application
        LEFT JOIN public.application_documents AS document
          ON document.application_id = application.id
          AND document.institute_id = application.institute_id
        WHERE application.id = $2::uuid
          AND application.institute_id = $1::uuid
        ORDER BY document.file_name NULLS LAST`, [instituteId, parsedId.data]);
            if (!result.rows[0]) {
                res.status(404).json({ success: false, message: 'Admission application not found' });
                return;
            }
            const documents = result.rows.filter((row) => row.storage_key);
            res.status(200).json({ success: true, data: documents });
        }
        catch (error) {
            logger.error({ error, instituteId, applicationId: parsedId.data }, 'Could not retrieve admission documents');
            res.status(500).json({ success: false, message: 'Unable to retrieve admission documents' });
        }
    },
    downloadDocument: async (req, res) => {
        const user = req.user;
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
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            const docRes = await db_1.default.query(`SELECT d.id, d.file_name, d.storage_key, d.mime_type,
                a.branch_id, a.batch_id, a.course_id
         FROM public.application_documents d
         JOIN public.applications a
           ON a.id = d.application_id AND a.institute_id = d.institute_id
         WHERE d.id = $1::uuid AND d.application_id = $2::uuid AND d.institute_id = $3::uuid
         LIMIT 1`, [parsedDocId.data, parsedAppId.data, instituteId]);
            const doc = docRes.rows[0];
            if (!doc || !doc.storage_key) {
                res.status(404).json({ success: false, message: 'Document not found' });
                return;
            }
            if (!(await (0, userScope_1.canAccessScopedRecord)(db_1.default, instituteId, scope, doc.branch_id, doc.batch_id, {
                recordCourseId: doc.course_id,
            }))) {
                res.status(403).json({ success: false, message: 'Permission denied for this admission document.' });
                return;
            }
            const relativeKey = doc.storage_key.replace(/^\/+/, '');
            const uploadsRoot = node_path_1.default.resolve(process.cwd(), 'uploads');
            const fullPath = node_path_1.default.resolve(process.cwd(), relativeKey);
            if (!fullPath.startsWith(uploadsRoot + node_path_1.default.sep)) {
                res.status(400).json({ success: false, message: 'Invalid document path' });
                return;
            }
            await (0, promises_1.access)(fullPath, promises_1.constants.R_OK);
            res.download(fullPath, doc.file_name || node_path_1.default.basename(fullPath));
        }
        catch (error) {
            logger.error({ error, instituteId }, 'Could not download admission document');
            res.status(404).json({ success: false, message: 'Document file not found' });
        }
    },
    verifyDocuments: async (req, res) => {
        const user = req.user;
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
        const { storage_key, mark_all, status = 'verified', reviewer_note = '' } = req.body;
        const targetVerification = mark_all === true ? 'verified' : status;
        const cleanedNote = targetVerification === 'rejected' ? reviewer_note.trim() : reviewer_note.trim() || null;
        const client = await db_1.default.connect();
        try {
            await client.query('BEGIN');
            const applicationResult = await client.query(`SELECT application.id, application.application_no, application.status, application.student_name,
                COALESCE(NULLIF(BTRIM(application.answers ->> 'student_email'), ''), applicant.email, application.guardian_email) AS student_email,
                institute.name AS institute_name
         FROM public.applications AS application
         JOIN public.institutes AS institute ON institute.id = application.institute_id
         LEFT JOIN public.applicants AS applicant ON applicant.id = application.applicant_id
         WHERE application.id = $2::uuid AND application.institute_id = $1::uuid
         FOR UPDATE OF application`, [instituteId, parsedId.data]);
            const appRow = applicationResult.rows[0];
            if (!appRow) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Admission application not found' });
                return;
            }
            const result = await client.query(`UPDATE public.application_documents AS document
         SET verification = $5::varchar,
             reviewer_note = $6::varchar
         WHERE document.application_id = $2::uuid
           AND document.institute_id = $1::uuid
           AND ($3::boolean OR document.storage_key = $4::text)
         RETURNING document.storage_key, document.file_name`, [instituteId, parsedId.data, mark_all === true, storage_key ?? null, targetVerification, cleanedNote]);
            if (!mark_all && result.rows.length === 0) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Admission document not found' });
                return;
            }
            let nextAppStatus = appRow.status;
            const changedById = typeof user?.id === 'string'
                ? (user.id)
                : null;
            if (targetVerification === 'rejected' && !['rejected', 'withdrawn'].includes(appRow.status.toLowerCase())) {
                nextAppStatus = 'under_review';
                await client.query(`UPDATE public.applications
           SET status = 'under_review',
               admin_remarks = COALESCE(NULLIF($3::text, ''), admin_remarks)
           WHERE id = $1::uuid AND institute_id = $2::uuid`, [parsedId.data, instituteId, cleanedNote || '']);
            }
            else if (appRow.status.toLowerCase() === 'submitted') {
                const reviewSync = await (0, feeLedgerHelper_1.syncAdmissionStatus)(client, instituteId, parsedId.data, {
                    trigger: 'review',
                    changedBy: changedById,
                    reason: 'Document review started',
                });
                if (reviewSync?.current_status)
                    nextAppStatus = reviewSync.current_status;
            }
            const historyRemark = mark_all === true
                ? 'All admission documents verified'
                : targetVerification === 'rejected'
                    ? `Document rejected (${result.rows[0]?.file_name}): ${cleanedNote}`
                    : `Document ${targetVerification}: ${result.rows[0]?.file_name}`;
            if (nextAppStatus === appRow.status || targetVerification === 'rejected') {
                await client.query(`INSERT INTO public.application_status_history (
             institute_id, application_id, from_status, to_status, remarks, changed_by, visible_to_applicant, changed_at
           ) VALUES (
             $1::uuid, $2::uuid, $3, $4, $5,
             (SELECT id FROM public.staff_users WHERE id = $6::uuid LIMIT 1),
             true, CURRENT_DATE
           )`, [instituteId, parsedId.data, appRow.status, nextAppStatus, historyRemark, changedById]);
            }
            await client.query('COMMIT');
            if (targetVerification === 'rejected' && appRow.student_email) {
                const docName = result.rows[0]?.file_name || 'Admission document';
                void (0, smtpSettingsService_1.sendInstituteEmail)(instituteId, appRow.student_email, `Action Required: Re-upload document for ${appRow.application_no}`, {
                    text: `Hello ${appRow.student_name},\n\nDuring document verification at ${appRow.institute_name}, "${docName}" for application ${appRow.application_no} could not be verified.\nReason: ${cleanedNote}\n\nPlease sign in to your Student Portal to upload a corrected document, or contact the admissions office if you wish to withdraw and request a refund.\n\nRegards,\n${appRow.institute_name}`,
                    html: `<p>Hello <strong>${appRow.student_name}</strong>,</p><p>During document verification at <strong>${appRow.institute_name}</strong>, <strong>${docName}</strong> for application <strong>${appRow.application_no}</strong> could not be verified.</p><p><strong>Reason:</strong> ${cleanedNote}</p><p>Please sign in to your Student Portal to upload a corrected document, or contact the admissions office if you wish to cancel your admission and request a refund.</p>`,
                }).catch((emailErr) => {
                    logger.warn({ emailErr, applicationId: parsedId.data }, 'Could not send document rejection notice');
                });
            }
            res.status(200).json({
                success: true,
                data: { updated: result.rows.length, verification: targetVerification, reviewer_note: cleanedNote },
                message: result.rows.length
                    ? targetVerification === 'rejected'
                        ? 'Document rejected and applicant notified for re-upload'
                        : 'Document verification updated'
                    : 'No documents to verify',
            });
        }
        catch (error) {
            await client.query('ROLLBACK').catch(() => undefined);
            logger.error({ error, instituteId, applicationId: parsedId.data }, 'Could not update admission document verification');
            res.status(500).json({ success: false, message: 'Unable to update document verification' });
        }
        finally {
            client.release();
        }
    },
    update: async (req, res) => {
        const user = req.user;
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
        const reqBody = req.body;
        const { student_name, date_of_birth, gender, phone, email, guardian_name, guardian_phone, guardian_email, answers = {}, photo_url, academic_year, roll_number, admission_date, status: reqStatus, blood_group, religion, category, caste, mother_tongue, languages_known, course_id, branch_id, batch_id, fee_plan, fee_cadence, first_due_date, installment_count, installment_amount, total_fee_amount, payment_type, paid_amount, offline_payment_method, offline_payment_reference, razorpay_payment_id, razorpay_order_id, razorpay_signature, } = reqBody;
        const hasBranchField = Object.prototype.hasOwnProperty.call(reqBody, 'branch_id');
        const hasBatchField = Object.prototype.hasOwnProperty.call(reqBody, 'batch_id');
        const cleanUuid = (val) => {
            if (typeof val === 'string' && val.trim() !== '') {
                return uuidSchema.safeParse(val.trim()).success ? val.trim() : null;
            }
            return null;
        };
        const cleanDate = (val) => {
            if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.trim())) {
                return val.trim();
            }
            return null;
        };
        const normalizedStatus = normalizeStatusToDb(reqStatus);
        const client = await db_1.default.connect();
        try {
            await client.query('BEGIN');
            const existingAppRes = await client.query(`SELECT id, status, application_no, course_id, branch_id, batch_id,
                applicant_id, student_name, guardian_phone, answers, admission_date::text
         FROM public.applications
         WHERE id = $1::uuid AND institute_id = $2::uuid FOR UPDATE`, [parsedId.data, instituteId]);
            const existingApp = existingAppRes.rows[0];
            if (!existingApp) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Admission application not found' });
                return;
            }
            const resolvedCourseId = cleanUuid(course_id) || existingApp.course_id;
            const resolvedBranchId = hasBranchField ? cleanUuid(branch_id) : existingApp.branch_id;
            const resolvedBatchId = hasBatchField ? cleanUuid(batch_id) : existingApp.batch_id;
            const scope = (0, userScope_1.getUserScope)(req);
            if (!(await (0, userScope_1.canAccessScopedRecord)(client, instituteId, scope, resolvedBranchId, resolvedBatchId, {
                recordCourseId: resolvedCourseId,
            }))) {
                await client.query('ROLLBACK');
                res.status(403).json({
                    success: false,
                    message: 'Permission denied: target course, branch, or batch is outside your assigned scope.',
                });
                return;
            }
            const isReopeningClosedInput = ['withdrawn', 'rejected'].includes(existingApp.status.toLowerCase());
            const isChangingCourseOrClosed = isReopeningClosedInput || Boolean(cleanUuid(course_id) && cleanUuid(course_id) !== existingApp.course_id);
            const isChangingBatchOrClosed = isReopeningClosedInput || (hasBatchField && resolvedBatchId !== existingApp.batch_id);
            if (resolvedCourseId) {
                const selectionCheck = await client.query(`SELECT
            EXISTS (
              SELECT 1 FROM public.courses
              WHERE id = $2::uuid AND institute_id = $1::uuid
                AND (NOT $5::boolean OR LOWER(COALESCE(status, 'active')) = 'active')
            )
            AND ($3::uuid IS NULL OR EXISTS (SELECT 1 FROM public.branches WHERE id = $3::uuid AND institute_id = $1::uuid))
            AND ($4::uuid IS NULL OR EXISTS (
              SELECT 1 FROM public.batches
              WHERE id = $4::uuid AND institute_id = $1::uuid AND course_id = $2::uuid
                AND (NOT $6::boolean OR LOWER(COALESCE(status, 'upcoming')) NOT IN ('cancelled', 'canceled', 'suspended', 'inactive', 'discontinued', 'completed'))
            )) AS valid`, [instituteId, resolvedCourseId, resolvedBranchId, resolvedBatchId, isChangingCourseOrClosed, isChangingBatchOrClosed]);
                if (!selectionCheck.rows[0]?.valid) {
                    await client.query('ROLLBACK');
                    res.status(400).json({
                        success: false,
                        message: 'Selected course or batch is inactive, cancelled, suspended, discontinued, or invalid for this institution.',
                    });
                    return;
                }
            }
            const courseChanged = Boolean(resolvedCourseId && existingApp.course_id && resolvedCourseId !== existingApp.course_id);
            const branchChanged = resolvedBranchId !== existingApp.branch_id;
            const financials = await getApplicationPaymentFinancials(client, instituteId, parsedId.data);
            const currentFeeSummary = await (0, feeLedgerHelper_1.getApplicationFeeSummary)(client, instituteId, parsedId.data);
            const hasRefundedZeroBalance = financials.totalRefunded > 0 && financials.netPaid <= 0 && financials.totalFees > 0;
            let isPaymentVerified = false;
            let verifiedPaidAmount = 0;
            let verifiedPaymentMethod = 'razorpay';
            let verifiedProviderPayload = null;
            const hasAnyRazorpayParam = Boolean(razorpay_payment_id || razorpay_order_id || razorpay_signature);
            if (hasAnyRazorpayParam) {
                if (!razorpay_payment_id || !razorpay_order_id || !razorpay_signature) {
                    await client.query('ROLLBACK');
                    res.status(400).json({ success: false, message: 'Incomplete Razorpay payment verification details' });
                    return;
                }
                const rzpCreds = await (0, paymentGatewayService_1.getActiveInstituteRazorpay)(instituteId);
                if (!rzpCreds) {
                    await client.query('ROLLBACK');
                    res.status(400).json({ success: false, message: 'Online payment gateway is not active for this institution' });
                    return;
                }
                const expectedSignature = (0, node_crypto_1.createHmac)('sha256', rzpCreds.key_secret)
                    .update(`${razorpay_order_id}|${razorpay_payment_id}`)
                    .digest();
                const receivedSignature = Buffer.from(String(razorpay_signature), 'hex');
                if (receivedSignature.length !== expectedSignature.length || !(0, node_crypto_1.timingSafeEqual)(expectedSignature, receivedSignature)) {
                    await client.query('ROLLBACK');
                    res.status(400).json({ success: false, message: 'Payment signature verification failed' });
                    return;
                }
                const existingPayment = await client.query(`SELECT id FROM public.payments WHERE institute_id = $1::uuid AND provider = 'razorpay' AND provider_payment_id = $2 LIMIT 1`, [instituteId, String(razorpay_payment_id)]);
                if (existingPayment.rows.length > 0) {
                    await client.query('ROLLBACK');
                    res.status(409).json({ success: false, message: 'This Razorpay payment has already been recorded for an application' });
                    return;
                }
                const providerResponse = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(String(razorpay_payment_id))}`, {
                    headers: {
                        Authorization: `Basic ${Buffer.from(`${rzpCreds.key_id}:${rzpCreds.key_secret}`).toString('base64')}`,
                    },
                });
                const providerPayment = (await providerResponse.json().catch(() => null));
                if (!providerResponse.ok ||
                    !providerPayment ||
                    providerPayment.order_id !== razorpay_order_id ||
                    providerPayment.currency !== 'INR' ||
                    providerPayment.status !== 'captured' ||
                    !providerPayment.amount ||
                    providerPayment.amount <= 0) {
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
            const offlineCollectedAmount = !hasAnyRazorpayParam && payment_type === 'offline' && Number(paid_amount) > 0
                ? Number(Number(paid_amount).toFixed(2))
                : 0;
            const effectiveCollectedAmount = isPaymentVerified ? verifiedPaidAmount : offlineCollectedAmount;
            const effectiveOfflineMethod = typeof offline_payment_method === 'string' && offline_payment_method.trim()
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
                const balanceCheck = (0, feeLedgerHelper_1.validateApplicationPayableBalance)(currentFeeSummary, finalStatus, effectiveCollectedAmount);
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
                const dupCourseCheck = await (0, publicInstitutionService_1.checkStudentAlreadyEnrolledOrPaidCourse)(client, instituteId, resolvedCourseId, {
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
                const courseFeeRes = await client.query(`SELECT COALESCE(SUM(amount * (1 + COALESCE(tax_percent, 0) / 100)), 0)::text AS course_total
           FROM public.fee_components
           WHERE institute_id = $1::uuid AND course_id = $2::uuid
             AND (branch_id IS NULL OR $3::uuid IS NULL OR branch_id = $3::uuid)`, [instituteId, resolvedCourseId, resolvedBranchId]);
                dbCourseTotal = Number(courseFeeRes.rows[0]?.course_total || 0);
            }
            if (normalizedStatus && normalizedStatus !== currentStatusLower) {
                const projectedPaymentStatus = effectiveCollectedAmount > 0
                    ? (dbCourseTotal > 0 && financials.netPaid + effectiveCollectedAmount + 0.005 < dbCourseTotal
                        ? 'partial'
                        : 'paid')
                    : (currentFeeSummary?.payment_status ?? 'pending');
                const transitionCheck = validateManualAdmissionTransition(currentStatusLower, finalStatus, projectedPaymentStatus);
                if (!transitionCheck.ok) {
                    await client.query('ROLLBACK');
                    res.status(400).json({ success: false, message: transitionCheck.message });
                    return;
                }
            }
            if (effectiveCollectedAmount > 0) {
                if (!courseChanged && !branchChanged && currentFeeSummary) {
                    const payCheck = (0, feeLedgerHelper_1.validateApplicationPayableBalance)(currentFeeSummary, finalStatus, effectiveCollectedAmount, 'fee');
                    if (!payCheck.ok) {
                        await client.query('ROLLBACK');
                        res.status(payCheck.status).json({ success: false, message: payCheck.message });
                        return;
                    }
                }
                else if (dbCourseTotal > 0) {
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
            const stillRefundedZeroBalance = financials.totalRefunded > 0 && projectedNetPaid <= 0 && dbCourseTotal > 0;
            if (finalStatus === 'admitted' && stillRefundedZeroBalance) {
                await client.query('ROLLBACK');
                res.status(400).json({
                    success: false,
                    message: 'Cannot confirm admission because previously paid fees were refunded (Net Paid: INR 0.00). Record or collect a fee payment before confirming admission.',
                });
                return;
            }
            const reopeningClosed = wasClosedStatus && finalStatus.toLowerCase() !== 'withdrawn' && finalStatus.toLowerCase() !== 'rejected';
            if (courseChanged || branchChanged) {
                await client.query(`DELETE FROM public.student_fee_items
           WHERE institute_id = $1::uuid AND application_id = $2::uuid`, [instituteId, parsedId.data]);
            }
            const answersMerge = {
                ...answers,
                student_phone: phone,
                student_email: email ?? '',
                photo_url: photo_url || answers?.photo_url || null,
                ...(fee_plan ? { fee_plan } : {}),
                ...(installment_count !== undefined && installment_count !== null
                    ? { installment_count: Number(installment_count) }
                    : {}),
                ...(installment_amount !== undefined && installment_amount !== null
                    ? { installment_amount: Number(installment_amount) }
                    : {}),
                ...(total_fee_amount !== undefined && total_fee_amount !== null
                    ? { total_fee_amount: Number(total_fee_amount) }
                    : {}),
                ...(payment_type || isPaymentVerified ? { payment_type: payment_type || 'online' } : {}),
                ...(isPaymentVerified ? { razorpay_payment_id, razorpay_order_id } : {}),
            };
            await client.query(`UPDATE public.applications AS application
        SET
          student_name = COALESCE($3, application.student_name),
          date_of_birth = CASE WHEN $4::text IS NOT NULL AND BTRIM($4::text) != '' THEN $4::date ELSE application.date_of_birth END,
          gender = COALESCE($5, application.gender),
          guardian_name = COALESCE(NULLIF(BTRIM($6), ''), application.guardian_name),
          guardian_phone = COALESCE(NULLIF(BTRIM($7), ''), application.guardian_phone),
          guardian_email = COALESCE(NULLIF(LOWER(BTRIM($8)), ''), application.guardian_email),
          photo_url = COALESCE($10, application.photo_url),
          academic_year = COALESCE($11, application.academic_year),
          roll_number = COALESCE($12, application.roll_number),
          admission_date = CASE WHEN $13::text IS NOT NULL AND BTRIM($13::text) != '' THEN $13::date ELSE application.admission_date END,
          status = COALESCE($14, application.status),
          blood_group = COALESCE($15, application.blood_group),
          religion = COALESCE($16, application.religion),
          category = COALESCE($17, application.category),
          caste = COALESCE($18, application.caste),
          mother_tongue = COALESCE($19, application.mother_tongue),
          languages_known = COALESCE($20, application.languages_known),
          course_id = CASE WHEN $21::text IS NOT NULL AND BTRIM($21::text) != '' THEN $21::uuid ELSE application.course_id END,
          branch_id = CASE WHEN $24::boolean THEN $22::uuid ELSE application.branch_id END,
          batch_id = CASE WHEN $25::boolean THEN $23::uuid ELSE application.batch_id END,
          cancelled_at = CASE WHEN $26::boolean THEN NULL ELSE application.cancelled_at END,
          cancellation_reason = CASE WHEN $26::boolean THEN NULL ELSE application.cancellation_reason END,
          cancelled_by = CASE WHEN $26::boolean THEN NULL ELSE application.cancelled_by END,
          answers = CASE
            WHEN $26::boolean
              THEN (COALESCE(application.answers, '{}'::jsonb) - 'withdrawal_requested' - 'withdrawal_reason' - 'withdrawal_requested_at') || $9::jsonb
            ELSE COALESCE(application.answers, '{}'::jsonb) || $9::jsonb
          END
        WHERE application.id = $1::uuid
          AND application.institute_id = $2::uuid`, [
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
            ]);
            if (effectiveCollectedAmount > 0) {
                const instituteConfig = await (0, instituteConfigHelper_1.getInstituteConfig)(client, instituteId);
                const receiptNo = await (0, feeLedgerHelper_1.generateNextReceiptNumber)(client, instituteId, instituteConfig.fee_settings.receipt_prefix);
                const linkedStuRes = await client.query(`SELECT id FROM public.students WHERE application_id = $1::uuid AND institute_id = $2::uuid LIMIT 1`, [parsedId.data, instituteId]);
                const linkedStuId = linkedStuRes.rows[0]?.id ?? null;
                if (isPaymentVerified && verifiedPaidAmount > 0) {
                    await (0, feeLedgerHelper_1.createPaymentRecord)(client, {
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
                }
                else if (offlineCollectedAmount > 0) {
                    const refValue = typeof offline_payment_reference === 'string' && offline_payment_reference.trim()
                        ? offline_payment_reference.trim()
                        : '';
                    await (0, feeLedgerHelper_1.createPaymentRecord)(client, {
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
                const shouldRebuildPlan = Boolean(fee_plan || fee_cadence || courseChanged || branchChanged || reopeningClosed || effectiveCollectedAmount > 0);
                if (shouldRebuildPlan) {
                    const normalizedCadence = typeof fee_cadence === 'string' && fee_cadence.trim()
                        ? fee_cadence.trim().toLowerCase().slice(0, 30)
                        : fee_plan === 'installment'
                            ? 'monthly'
                            : currentFeeSummary?.cadence || 'one_time';
                    const planCount = normalizedCadence === 'one_time'
                        ? 1
                        : Number(installment_count || currentFeeSummary?.installment_count || 3);
                    const resolvedDue = cleanDate(first_due_date) ||
                        currentFeeSummary?.first_due_date ||
                        cleanDate(admission_date) ||
                        existingApp.admission_date ||
                        null;
                    const linkedStuRes = await client.query(`SELECT id FROM public.students WHERE application_id = $1::uuid AND institute_id = $2::uuid LIMIT 1`, [parsedId.data, instituteId]);
                    await (0, feeLedgerHelper_1.upsertStudentFeePlanAndInstallments)(client, instituteId, {
                        applicationId: parsedId.data,
                        studentId: linkedStuRes.rows[0]?.id ?? null,
                        courseId: resolvedCourseId,
                        cadence: normalizedCadence,
                        installmentCount: planCount,
                        firstDueDate: resolvedDue,
                    });
                }
                await (0, feeLedgerHelper_1.recalculateApplicationPaymentStatus)(client, instituteId, parsedId.data);
            }
            const changedById = typeof user?.id === 'string'
                ? (user.id)
                : null;
            if (reopeningClosed || effectiveCollectedAmount > 0 || courseChanged || finalStatus !== existingApp.status) {
                const parts = [];
                if (reopeningClosed)
                    parts.push('Closed admission re-opened for re-admission');
                if (courseChanged)
                    parts.push('Course / batch allocation updated');
                if (effectiveCollectedAmount > 0) {
                    parts.push(`Collected ₹${effectiveCollectedAmount.toFixed(2)} via ${isPaymentVerified ? verifiedPaymentMethod : effectiveOfflineMethod}`);
                }
                if (parts.length === 0)
                    parts.push(`Admission updated (${finalStatus})`);
                await client.query(`INSERT INTO public.application_status_history (
             institute_id, application_id, from_status, to_status, remarks, changed_by, visible_to_applicant, changed_at
           ) VALUES (
             $1::uuid, $2::uuid, $3, $4, $5,
             (SELECT id FROM public.staff_users WHERE id = $6::uuid LIMIT 1),
             true, CURRENT_DATE
           )`, [instituteId, parsedId.data, existingApp.status, finalStatus, parts.join(' — '), changedById]);
            }
            if (effectiveCollectedAmount > 0 || finalStatus.toLowerCase() === 'approved') {
                await (0, feeLedgerHelper_1.recalculateApplicationPaymentStatus)(client, instituteId, parsedId.data, {
                    changedBy: changedById,
                });
            }
            const postUpdateRes = await client.query(`SELECT status FROM public.applications WHERE id = $1::uuid AND institute_id = $2::uuid LIMIT 1`, [parsedId.data, instituteId]);
            const finalStatusLower = String(postUpdateRes.rows[0]?.status || finalStatus).toLowerCase();
            if (finalStatusLower === 'rejected' || finalStatusLower === 'withdrawn') {
                await deactivateStudentAndReleaseSeat(client, instituteId, parsedId.data, existingApp.application_no, finalStatusLower, `Application marked ${finalStatusLower}`);
            }
            else if (finalStatusLower === 'admitted' ||
                effectiveCollectedAmount > 0 ||
                (finalStatusLower === 'approved' && !stillRefundedZeroBalance) ||
                (!wasClosedStatus && !['submitted', 'draft', 'under_review', 'documents_pending'].includes(finalStatusLower))) {
                await (0, exports.ensureStudentCreatedFromApplication)(client, instituteId, parsedId.data);
            }
            await client.query('COMMIT');
            await sendAdmissionEmailIfCourseAndBatchAssigned(req, instituteId, parsedId.data, {
                course_id: existingApp.course_id,
                branch_id: existingApp.branch_id,
                batch_id: existingApp.batch_id,
            });
            const result = await db_1.default.query(`${admissionSelect} AND application.id = $2::uuid`, [instituteId, parsedId.data]);
            if (!result.rows[0]) {
                res.status(404).json({ success: false, message: 'Admission application not found' });
                return;
            }
            res.status(200).json({ success: true, data: result.rows[0] });
        }
        catch (error) {
            await client.query('ROLLBACK').catch(() => undefined);
            logger.error({ error, instituteId, applicationId: parsedId.data }, 'Could not update admission application');
            res.status(500).json({ success: false, message: 'Unable to update admission application' });
        }
        finally {
            client.release();
        }
    },
    delete: async (req, res) => {
        const user = req.user;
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
        let client = null;
        let transactionOpen = false;
        let applicationNo = '';
        let storageKeys = [];
        try {
            client = await db_1.default.connect();
            await client.query('BEGIN');
            transactionOpen = true;
            const applicationResult = await client.query(`SELECT application_no
        FROM public.applications
        WHERE id = $1::uuid AND institute_id = $2::uuid
        FOR UPDATE`, [parsedId.data, instituteId]);
            if (!applicationResult.rows[0]) {
                await client.query('ROLLBACK');
                transactionOpen = false;
                res.status(404).json({ success: false, message: 'Admission application not found' });
                return;
            }
            applicationNo = applicationResult.rows[0].application_no;
            const paymentResult = await client.query(`SELECT 1 FROM public.payments
        WHERE application_id = $1::uuid
        LIMIT 1`, [parsedId.data]);
            if (paymentResult.rows.length > 0) {
                await client.query('ROLLBACK');
                transactionOpen = false;
                res.status(409).json({
                    success: false,
                    message: 'This admission cannot be deleted because it has recorded payments.',
                });
                return;
            }
            const documentsResult = await client.query(`SELECT storage_key
        FROM public.application_documents
        WHERE application_id = $1::uuid AND institute_id = $2::uuid`, [parsedId.data, instituteId]);
            storageKeys = documentsResult.rows.map(document => document.storage_key);
            await client.query(`DELETE FROM public.applications
        WHERE id = $1::uuid AND institute_id = $2::uuid`, [parsedId.data, instituteId]);
            await client.query('COMMIT');
            transactionOpen = false;
            let cleanupFailed = false;
            for (const storageKey of storageKeys) {
                const filePath = getManagedUploadPath(storageKey, applicationNo);
                if (!filePath)
                    continue;
                try {
                    await (0, promises_1.unlink)(filePath);
                }
                catch (error) {
                    if (typeof error === 'object' &&
                        error !== null &&
                        'code' in error &&
                        error.code === 'ENOENT') {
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
        }
        catch (error) {
            if (client && transactionOpen) {
                try {
                    await client.query('ROLLBACK');
                }
                catch (rollbackError) {
                    logger.error({ rollbackError }, 'Failed to roll back admission deletion');
                }
            }
            logger.error({ error, instituteId, applicationId: parsedId.data }, 'Could not delete admission application');
            res.status(500).json({ success: false, message: 'Unable to delete admission application' });
        }
        finally {
            client?.release();
        }
    },
    cancel: async (req, res) => {
        const user = req.user;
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
        const { reason, notes, target_status = 'withdrawn' } = req.body;
        const client = await db_1.default.connect();
        try {
            await client.query('BEGIN');
            const currentRes = await client.query(`SELECT application.id, application.application_no, application.status, application.student_name,
                COALESCE(NULLIF(BTRIM(application.answers ->> 'student_email'), ''), applicant.email, application.guardian_email) AS student_email,
                institute.name AS institute_name, application.answers
         FROM public.applications AS application
         JOIN public.institutes AS institute ON institute.id = application.institute_id
         LEFT JOIN public.applicants AS applicant ON applicant.id = application.applicant_id
         WHERE application.id = $1::uuid AND application.institute_id = $2::uuid
         FOR UPDATE OF application`, [parsedId.data, instituteId]);
            const appRow = currentRes.rows[0];
            if (!appRow) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Admission application not found' });
                return;
            }
            if (['withdrawn', 'rejected'].includes(appRow.status.toLowerCase())) {
                await client.query('ROLLBACK');
                res.status(409).json({
                    success: false,
                    message: `This admission is already marked as ${appRow.status}.`,
                });
                return;
            }
            await client.query(`UPDATE public.applications
         SET status = $3::varchar,
             cancelled_at = NOW(),
             cancellation_reason = $4::text,
             cancelled_by = 'admin',
             admin_remarks = LEFT($4::text, 2000),
             answers = COALESCE(answers, '{}'::jsonb) || $5::jsonb
         WHERE id = $1::uuid AND institute_id = $2::uuid`, [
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
            ]);
            await deactivateStudentAndReleaseSeat(client, instituteId, parsedId.data, appRow.application_no, target_status, notes);
            await client.query(`INSERT INTO public.application_status_history (
           institute_id, application_id, from_status, to_status, remarks, visible_to_applicant, changed_at
         ) VALUES ($1::uuid, $2::uuid, $3, $4, $5, true, CURRENT_DATE)`, [
                instituteId,
                parsedId.data,
                appRow.status,
                target_status,
                `Admission ${target_status === 'withdrawn' ? 'cancelled / withdrawn' : 'rejected'} (${reason.replace(/_/g, ' ')}): ${notes}`,
            ]);
            await client.query('COMMIT');
            if (appRow.student_email) {
                void (0, smtpSettingsService_1.sendInstituteEmail)(instituteId, appRow.student_email, `Admission ${target_status === 'withdrawn' ? 'Cancelled' : 'Rejected'} - ${appRow.application_no}`, {
                    text: `Hello ${appRow.student_name},\n\nYour admission application ${appRow.application_no} at ${appRow.institute_name} has been ${target_status === 'withdrawn' ? 'cancelled / withdrawn' : 'rejected'}.\nReason: ${notes}\n\nIf you paid any refundable fees, our admissions team will process your refund shortly.\n\nRegards,\n${appRow.institute_name}`,
                    html: `<p>Hello <strong>${appRow.student_name}</strong>,</p><p>Your admission application <strong>${appRow.application_no}</strong> at <strong>${appRow.institute_name}</strong> has been ${target_status === 'withdrawn' ? 'cancelled / withdrawn' : 'rejected'}.</p><p><strong>Reason:</strong> ${notes}</p><p>If you paid any refundable fees, our admissions team will process your refund and send a confirmation.</p>`,
                }).catch((emailErr) => {
                    logger.warn({ emailErr, applicationId: parsedId.data }, 'Could not send cancellation email');
                });
            }
            const updated = await db_1.default.query(`${admissionSelect} AND application.id = $2::uuid`, [instituteId, parsedId.data]);
            res.status(200).json({
                success: true,
                data: updated.rows[0],
                message: 'Admission cancelled, student deactivated, and batch seat released.',
            });
        }
        catch (error) {
            await client.query('ROLLBACK').catch(() => undefined);
            logger.error({ error, instituteId, applicationId: parsedId.data }, 'Could not cancel admission');
            res.status(500).json({ success: false, message: 'Unable to cancel admission application' });
        }
        finally {
            client.release();
        }
    },
    listRefunds: async (req, res) => {
        const user = req.user;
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
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            const appRes = await db_1.default.query(`SELECT course_id, branch_id, batch_id FROM public.applications WHERE id = $1::uuid AND institute_id = $2::uuid`, [parsedId.data, instituteId]);
            const appRow = appRes.rows[0];
            if (!appRow) {
                res.status(404).json({ success: false, message: 'Admission application not found' });
                return;
            }
            if (!(await (0, userScope_1.canAccessScopedRecord)(db_1.default, instituteId, scope, appRow.branch_id, appRow.batch_id, {
                recordCourseId: appRow.course_id,
            }))) {
                res.status(403).json({ success: false, message: 'Permission denied for this admission application.' });
                return;
            }
            const [refundsRes, totalsRes] = await Promise.all([
                db_1.default.query(`SELECT r.id, r.payment_id, r.amount, r.currency, r.reason, r.notes, r.mode, r.provider,
                  r.provider_refund_id, r.manual_reference, r.status, r.non_refundable_retained,
                  r.processed_at, r.created_at,
                  p.provider_payment_id AS payment_reference, p.method AS payment_method, p.amount AS payment_amount
           FROM public.admission_refunds AS r
           JOIN public.payments AS p ON p.id = r.payment_id
           WHERE r.application_id = $1::uuid AND r.institute_id = $2::uuid
           ORDER BY r.created_at DESC`, [parsedId.data, instituteId]),
                db_1.default.query(`SELECT
             (SELECT COALESCE(SUM(amount), 0)
              FROM public.payments
              WHERE application_id = $1::uuid AND institute_id = $2::uuid
                AND LOWER(status) IN ('paid', 'succeeded', 'completed', 'captured', 'partially_refunded', 'refunded')) AS total_paid,
             (SELECT COALESCE(SUM(amount), 0)
              FROM public.admission_refunds
              WHERE application_id = $1::uuid AND institute_id = $2::uuid
                AND status = 'processed') AS total_refunded,
             (SELECT COALESCE(SUM(amount * (1 + COALESCE(tax_percent, 0) / 100)), 0)
              FROM public.fee_components
              WHERE institute_id = $2::uuid AND course_id = $3::uuid
                AND (branch_id IS NULL OR branch_id = $4::uuid)
                AND is_refundable = true) AS refundable_fee_cap,
             (SELECT COALESCE(SUM(amount * (1 + COALESCE(tax_percent, 0) / 100)), 0)
              FROM public.fee_components
              WHERE institute_id = $2::uuid AND course_id = $3::uuid
                AND (branch_id IS NULL OR branch_id = $4::uuid)
                AND is_refundable = false) AS non_refundable_fee_total`, [parsedId.data, instituteId, appRow.course_id, appRow.branch_id]),
            ]);
            const t = totalsRes.rows[0];
            const totalPaid = Number(t?.total_paid ?? 0);
            const totalRefunded = Number(t?.total_refunded ?? 0);
            const refundableFeeCap = Number(t?.refundable_fee_cap ?? 0);
            const nonRefundableFeeTotal = Number(t?.non_refundable_fee_total ?? 0);
            const maxRefundableFromPayments = Math.max(0, Number((totalPaid - totalRefunded).toFixed(2)));
            const recommendedRefundable = refundableFeeCap > 0 || nonRefundableFeeTotal > 0
                ? Math.max(0, Number((Math.max(0, totalPaid - nonRefundableFeeTotal) - totalRefunded).toFixed(2)))
                : maxRefundableFromPayments;
            res.status(200).json({
                success: true,
                data: {
                    refunds: refundsRes.rows,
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
        }
        catch (error) {
            logger.error({ error, instituteId, applicationId: parsedId.data }, 'Could not retrieve admission refunds');
            res.status(500).json({ success: false, message: 'Unable to retrieve admission refunds' });
        }
    },
    createRefund: async (req, res) => {
        const user = req.user;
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
        const { payment_id: paymentId, amount, reason, notes = '', mode, manual_reference: manualReference = '', non_refundable_retained: nonRefundableRetained = 0, } = req.body;
        let reservedRefundId = null;
        let paymentContext = null;
        let refundMode = mode;
        const reserveClient = await db_1.default.connect();
        try {
            await reserveClient.query('BEGIN');
            const payRes = await reserveClient.query(`SELECT p.id, p.amount, p.currency, p.provider, p.provider_payment_id, p.status, p.cancelled_at::text,
                a.status AS application_status, a.application_no, a.student_name,
                COALESCE(NULLIF(BTRIM(a.answers ->> 'student_email'), ''), ap.email, a.guardian_email) AS student_email,
                i.name AS institute_name
         FROM public.payments AS p
         JOIN public.applications AS a ON a.id = p.application_id AND a.institute_id = p.institute_id
         JOIN public.institutes AS i ON i.id = p.institute_id
         LEFT JOIN public.applicants AS ap ON ap.id = a.applicant_id
         WHERE p.id = $1::uuid AND p.application_id = $2::uuid AND p.institute_id = $3::uuid
         FOR UPDATE OF p`, [paymentId, parsedId.data, instituteId]);
            const payRow = payRes.rows[0];
            if (!payRow) {
                await reserveClient.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Payment record not found for this application' });
                return;
            }
            if (payRow.cancelled_at || !['paid', 'captured', 'completed', 'succeeded', 'partially_refunded'].includes(payRow.status.toLowerCase())) {
                await reserveClient.query('ROLLBACK');
                res.status(400).json({ success: false, message: `Payment with status "${payRow.status}" cannot be refunded` });
                return;
            }
            const pendingRefund = await reserveClient.query(`SELECT 1 FROM public.admission_refunds WHERE payment_id = $1::uuid AND status = 'pending' LIMIT 1`, [paymentId]);
            if (pendingRefund.rows.length > 0) {
                await reserveClient.query('ROLLBACK');
                res.status(409).json({ success: false, message: 'A refund is already in progress for this payment' });
                return;
            }
            const refundedRes = await reserveClient.query(`SELECT COALESCE(SUM(amount), 0) AS refunded_total
         FROM public.admission_refunds
         WHERE payment_id = $1::uuid AND status = 'processed'`, [paymentId]);
            const alreadyRefunded = Number(refundedRes.rows[0]?.refunded_total ?? 0);
            const paymentAmount = Number(payRow.amount);
            const remainingRefundable = Number((paymentAmount - alreadyRefunded).toFixed(2));
            if (amount > remainingRefundable + 0.005) {
                await reserveClient.query('ROLLBACK');
                res.status(400).json({
                    success: false,
                    message: `Refund amount exceeds the remaining refundable balance of INR ${remainingRefundable.toFixed(2)}`,
                });
                return;
            }
            const isRazorpayOnline = payRow.provider === 'razorpay' && Boolean(payRow.provider_payment_id);
            refundMode = refundMode || (isRazorpayOnline ? 'razorpay' : 'bank_transfer');
            const refundProvider = refundMode === 'razorpay' && isRazorpayOnline ? 'razorpay' : 'manual';
            const insertRefund = await reserveClient.query(`INSERT INTO public.admission_refunds (
           institute_id, application_id, payment_id, amount, currency, reason, notes,
           mode, provider, manual_reference, status, non_refundable_retained, processed_by
         ) VALUES (
           $1::uuid, $2::uuid, $3::uuid, $4, $5, $6, NULLIF($7, ''),
           $8, $9, NULLIF($10, ''), 'pending', $11, $12::uuid
         ) RETURNING id`, [
                instituteId,
                parsedId.data,
                paymentId,
                amount,
                payRow.currency || 'INR',
                reason,
                notes,
                refundMode,
                refundProvider,
                manualReference,
                nonRefundableRetained,
                staffUserId,
            ]);
            reservedRefundId = insertRefund.rows[0].id;
            paymentContext = {
                provider: refundProvider,
                provider_payment_id: payRow.provider_payment_id,
                payment_amount: paymentAmount,
                already_refunded: alreadyRefunded,
                application_status: payRow.application_status,
                application_no: payRow.application_no,
                student_name: payRow.student_name,
                student_email: payRow.student_email,
                institute_name: payRow.institute_name,
            };
            await reserveClient.query('COMMIT');
        }
        catch (error) {
            await reserveClient.query('ROLLBACK').catch(() => undefined);
            logger.error({ error, instituteId, applicationId: parsedId.data }, 'Could not reserve refund');
            res.status(500).json({ success: false, message: 'Unable to initiate refund right now' });
            return;
        }
        finally {
            reserveClient.release();
        }
        if (!reservedRefundId || !paymentContext)
            return;
        let providerRefundId = null;
        let rawResponse = null;
        if (paymentContext.provider === 'razorpay' && paymentContext.provider_payment_id) {
            try {
                const gateway = await (0, paymentGatewayService_1.getActiveInstituteRazorpay)(instituteId);
                if (!gateway) {
                    throw new Error('Razorpay gateway is not active for this institution');
                }
                const rzpRes = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentContext.provider_payment_id)}/refund`, {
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
                });
                const rzpBody = (await rzpRes.json().catch(() => null));
                if (!rzpRes.ok || !rzpBody?.id) {
                    throw new Error(rzpBody?.error?.description || 'Razorpay rejected the refund request');
                }
                providerRefundId = rzpBody.id;
                rawResponse = rzpBody;
            }
            catch (rzpErr) {
                const errMessage = rzpErr instanceof Error ? rzpErr.message : 'Razorpay refund failed';
                await db_1.default.query(`UPDATE public.admission_refunds
           SET status = 'failed', raw_response = $2::jsonb, updated_at = NOW()
           WHERE id = $1::uuid`, [reservedRefundId, JSON.stringify({ error: errMessage })]).catch(() => undefined);
                res.status(502).json({ success: false, message: errMessage });
                return;
            }
        }
        const finalizeClient = await db_1.default.connect();
        try {
            await finalizeClient.query('BEGIN');
            await finalizeClient.query(`UPDATE public.admission_refunds
         SET status = 'processed',
             provider_refund_id = COALESCE($2, provider_refund_id),
             raw_response = COALESCE($3::jsonb, raw_response),
             processed_at = NOW(),
             updated_at = NOW()
         WHERE id = $1::uuid`, [reservedRefundId, providerRefundId, rawResponse ? JSON.stringify(rawResponse) : null]);
            const newRefundedTotal = paymentContext.already_refunded + amount;
            const nextPaymentStatus = newRefundedTotal + 0.005 >= paymentContext.payment_amount ? 'refunded' : 'partially_refunded';
            await finalizeClient.query(`UPDATE public.payments SET status = $2 WHERE id = $1::uuid`, [paymentId, nextPaymentStatus]);
            await finalizeClient.query(`UPDATE public.students
         SET fee_status = $3, updated_at = NOW()
         WHERE application_id = $1::uuid AND institute_id = $2::uuid`, [parsedId.data, instituteId, nextPaymentStatus === 'refunded' ? 'refunded' : 'partial']);
            const postRefundFinancials = await getApplicationPaymentFinancials(finalizeClient, instituteId, parsedId.data);
            const nextAppPaymentStatus = postRefundFinancials.netPaid <= 0 ? 'refunded' : 'partially_refunded';
            await finalizeClient.query(`UPDATE public.applications
         SET answers = COALESCE(answers, '{}'::jsonb) || jsonb_build_object(
           'payment_status', $3::text,
           'paid_amount', $4::numeric
         )
         WHERE id = $1::uuid AND institute_id = $2::uuid`, [parsedId.data, instituteId, nextAppPaymentStatus, postRefundFinancials.netPaid]);
            await (0, feeLedgerHelper_1.recalculateApplicationPaymentStatus)(finalizeClient, instituteId, parsedId.data);
            await finalizeClient.query(`INSERT INTO public.application_status_history (
           institute_id, application_id, from_status, to_status, remarks, visible_to_applicant, changed_at
         ) VALUES ($1::uuid, $2::uuid, $3, $3, $4, true, CURRENT_DATE)`, [
                instituteId,
                parsedId.data,
                paymentContext.application_status,
                `Refund processed: INR ${amount.toFixed(2)} via ${refundMode}${providerRefundId ? ` (Refund ID: ${providerRefundId})` : manualReference ? ` (Ref: ${manualReference})` : ''}`,
            ]);
            await finalizeClient.query(`INSERT INTO public.audit_logs (institute_id, user_name, module, action, description, ip_address)
         VALUES ($1::uuid, $2, 'fees', 'create_refund', $3, $4)`, [
                instituteId,
                String(user?.name || user?.email || 'System User'),
                `Processed refund of INR ${amount.toFixed(2)} (${refundMode}) for application ${parsedId.data}`,
                req.ip || null,
            ]);
            await finalizeClient.query('COMMIT');
        }
        catch (error) {
            await finalizeClient.query('ROLLBACK').catch(() => undefined);
            logger.error({ error, reservedRefundId }, 'Failed to finalize refund record');
            res.status(500).json({ success: false, message: 'Refund processed at gateway, but failed to update local records' });
            return;
        }
        finally {
            finalizeClient.release();
        }
        if (paymentContext.student_email) {
            void (0, smtpSettingsService_1.sendInstituteEmail)(instituteId, paymentContext.student_email, `Fee Refund Processed - ${paymentContext.application_no}`, {
                text: `Hello ${paymentContext.student_name},\n\nA refund of INR ${amount.toFixed(2)} for application ${paymentContext.application_no} at ${paymentContext.institute_name} has been processed via ${refundMode}.${providerRefundId ? `\nRefund ID: ${providerRefundId}` : ''}\nReason: ${reason.replace(/_/g, ' ')}${notes ? ` — ${notes}` : ''}\n\nRegards,\n${paymentContext.institute_name}`,
                html: `<p>Hello <strong>${paymentContext.student_name}</strong>,</p><p>A refund of <strong>INR ${amount.toFixed(2)}</strong> for application <strong>${paymentContext.application_no}</strong> at <strong>${paymentContext.institute_name}</strong> has been processed via <strong>${refundMode}</strong>.</p>${providerRefundId ? `<p><strong>Refund ID:</strong> ${providerRefundId}</p>` : ''}<p><strong>Reason:</strong> ${reason.replace(/_/g, ' ')}${notes ? ` — ${notes}` : ''}</p>`,
            }).catch((emailErr) => {
                logger.warn({ emailErr, reservedRefundId }, 'Could not send refund confirmation email');
            });
        }
        res.status(201).json({
            success: true,
            message: `Refund of INR ${amount.toFixed(2)} processed successfully.`,
            data: { id: reservedRefundId, provider_refund_id: providerRefundId },
        });
    },
    razorpayWebhook: async (req, res) => {
        const signature = req.get('x-razorpay-signature');
        const rawBody = req.rawBody;
        if (!signature || !rawBody) {
            res.status(400).json({ success: false, message: 'Missing Razorpay signature or payload' });
            return;
        }
        const event = req.body;
        try {
            const paymentEntity = event.payload?.payment?.entity;
            const refundEntity = event.payload?.refund?.entity;
            let instituteId = (typeof paymentEntity?.notes?.institute_id === 'string' && uuidSchema.safeParse(paymentEntity.notes.institute_id).success
                ? paymentEntity.notes.institute_id
                : null) ||
                (typeof refundEntity?.notes?.institute_id === 'string' && uuidSchema.safeParse(refundEntity.notes.institute_id).success
                    ? refundEntity.notes.institute_id
                    : null);
            if (!instituteId && (paymentEntity?.order_id || paymentEntity?.id || refundEntity?.payment_id)) {
                const lookup = await db_1.default.query(`SELECT institute_id FROM public.payments
           WHERE provider = 'razorpay'
             AND (provider_order_id = $1 OR provider_payment_id = $2)
           LIMIT 1`, [paymentEntity?.order_id || null, paymentEntity?.id || refundEntity?.payment_id || null]);
                instituteId = lookup.rows[0]?.institute_id ?? null;
            }
            if (!instituteId) {
                res.status(200).json({ success: true, ignored: true });
                return;
            }
            const gateway = await (0, paymentGatewayService_1.getActiveInstituteRazorpay)(instituteId);
            if (!gateway?.webhook_secret) {
                res.status(400).json({ success: false, message: 'Webhook secret not configured for institute' });
                return;
            }
            const expectedSig = (0, node_crypto_1.createHmac)('sha256', gateway.webhook_secret).update(rawBody).digest();
            const receivedSig = Buffer.from(signature, 'hex');
            if (receivedSig.length !== expectedSig.length || !(0, node_crypto_1.timingSafeEqual)(expectedSig, receivedSig)) {
                res.status(400).json({ success: false, message: 'Invalid webhook signature' });
                return;
            }
            if (event.event === 'payment.captured' && paymentEntity?.order_id && paymentEntity?.id) {
                const capturedRes = await db_1.default.query(`UPDATE public.payments
           SET status = 'paid',
               provider_payment_id = COALESCE(provider_payment_id, $2),
               method = COALESCE($3, method),
               paid_at = COALESCE(paid_at, CURRENT_DATE),
               raw_response = COALESCE(raw_response, '{}'::jsonb) || $4::jsonb
           WHERE institute_id = $1::uuid AND provider = 'razorpay'
             AND provider_order_id = $5 AND status IN ('created', 'pending')
             AND NOT EXISTS (
               SELECT 1 FROM public.payments p_dup
               WHERE p_dup.institute_id = $1::uuid
                 AND p_dup.provider = 'razorpay'
                 AND p_dup.provider_payment_id = $2
                 AND p_dup.status = 'paid'
             )
           RETURNING application_id`, [
                    instituteId,
                    paymentEntity.id,
                    paymentEntity.method || 'razorpay',
                    JSON.stringify({ webhook_event: 'payment.captured', razorpay_payment_id: paymentEntity.id }),
                    paymentEntity.order_id,
                ]);
                const appIdsToSync = Array.from(new Set(capturedRes.rows.map((r) => r.application_id).filter((id) => Boolean(id))));
                if (appIdsToSync.length > 0) {
                    const syncClient = await db_1.default.connect();
                    try {
                        await syncClient.query('BEGIN');
                        for (const appId of appIdsToSync) {
                            await (0, feeLedgerHelper_1.recalculateApplicationPaymentStatus)(syncClient, instituteId, appId);
                            const appRow = await syncClient.query(`SELECT status FROM public.applications WHERE id = $1::uuid AND institute_id = $2::uuid LIMIT 1`, [appId, instituteId]);
                            const appStatus = (appRow.rows[0]?.status || '').toLowerCase();
                            if (appRow.rows[0] && !['rejected', 'withdrawn'].includes(appStatus)) {
                                await (0, exports.ensureStudentCreatedFromApplication)(syncClient, instituteId, appId);
                            }
                        }
                        await syncClient.query('COMMIT');
                    }
                    catch (syncErr) {
                        await syncClient.query('ROLLBACK').catch(() => undefined);
                        logger.warn({ syncErr, instituteId }, 'Webhook student sync note');
                    }
                    finally {
                        syncClient.release();
                    }
                }
            }
            else if (event.event === 'payment.failed' && paymentEntity?.order_id) {
                await db_1.default.query(`UPDATE public.payments
           SET status = 'failed',
               failure_reason = COALESCE($2, failure_reason),
               raw_response = COALESCE(raw_response, '{}'::jsonb) || $3::jsonb
           WHERE institute_id = $1::uuid AND provider = 'razorpay'
             AND provider_order_id = $4 AND status IN ('created', 'pending')`, [
                    instituteId,
                    paymentEntity.error_description || 'Payment failed at gateway',
                    JSON.stringify({ webhook_event: 'payment.failed' }),
                    paymentEntity.order_id,
                ]);
            }
            else if (event.event === 'refund.processed' && refundEntity?.id && refundEntity?.payment_id) {
                const payRes = await db_1.default.query(`SELECT id, application_id, amount FROM public.payments
           WHERE institute_id = $1::uuid AND provider = 'razorpay' AND provider_payment_id = $2 LIMIT 1`, [instituteId, refundEntity.payment_id]);
                const payRow = payRes.rows[0];
                if (payRow) {
                    const refundAmount = Number(((refundEntity.amount ?? 0) / 100).toFixed(2));
                    if (refundAmount > 0) {
                        await db_1.default.query(`INSERT INTO public.admission_refunds (
                 institute_id, application_id, payment_id, amount, currency, reason, notes,
                 mode, provider, provider_refund_id, status, processed_at, raw_response
               ) VALUES (
                 $1::uuid, $2::uuid, $3::uuid, $4, 'INR', 'other', 'Synced via Razorpay webhook',
                 'razorpay', 'razorpay', $5, 'processed', NOW(), $6::jsonb
               )
               ON CONFLICT (provider, provider_refund_id) WHERE provider_refund_id IS NOT NULL DO UPDATE
                 SET status = 'processed', processed_at = COALESCE(admission_refunds.processed_at, NOW()), updated_at = NOW()`, [instituteId, payRow.application_id, payRow.id, refundAmount, refundEntity.id, JSON.stringify(refundEntity)]);
                        const sumRes = await db_1.default.query(`SELECT COALESCE(SUM(amount), 0) AS total FROM public.admission_refunds
               WHERE payment_id = $1::uuid AND status = 'processed'`, [payRow.id]);
                        const totalRefunded = Number(sumRes.rows[0]?.total ?? 0);
                        const nextPayStatus = totalRefunded + 0.005 >= Number(payRow.amount) ? 'refunded' : 'partially_refunded';
                        await db_1.default.query(`UPDATE public.payments SET status = $2 WHERE id = $1::uuid`, [payRow.id, nextPayStatus]);
                        await (0, feeLedgerHelper_1.recalculateApplicationPaymentStatus)(db_1.default, instituteId, payRow.application_id, {
                            reason: 'Synced via Razorpay refund webhook',
                        });
                    }
                }
            }
            res.status(200).json({ success: true });
        }
        catch (error) {
            logger.error({ error }, 'Razorpay webhook processing failed');
            res.status(500).json({ success: false, message: 'Webhook processing error' });
        }
    },
    getNextRollNumber: async (req, res) => {
        const user = req.user;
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
        let client = null;
        try {
            client = await db_1.default.connect();
            const instituteConfig = await (0, instituteConfigHelper_1.getInstituteConfig)(client, instituteId);
            const rollNumber = await (0, instituteConfigHelper_1.generateNextRollNumber)(client, instituteId, instituteConfig.academic_year.auto_roll_no_prefix, courseId);
            res.status(200).json({ success: true, data: { roll_number: rollNumber } });
        }
        catch (error) {
            logger.error({ err: error, instituteId, courseId }, 'Failed to generate next roll number');
            res.status(500).json({ success: false, message: 'Unable to generate roll number' });
        }
        finally {
            if (client)
                client.release();
        }
    },
    uploadDocument: async (req, res) => {
        const user = req.user;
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
        const documentTypeRaw = typeof req.body?.document_type === 'string' && req.body.document_type.trim()
            ? req.body.document_type.trim().slice(0, 80)
            : 'other_document';
        const safeDocType = documentTypeRaw
            .toLowerCase()
            .replace(/[^a-z0-9_-]+/g, '_')
            .replace(/^_+|_+$/g, '') || 'other_document';
        const fileName = typeof req.body?.title === 'string' && req.body.title.trim()
            ? req.body.title.trim().slice(0, 180)
            : req.file.originalname;
        const targetDir = node_path_1.default.resolve(process.cwd(), 'uploads', 'admission_documents', safeDocType);
        const targetPath = node_path_1.default.resolve(targetDir, req.file.filename);
        const storageKey = `/uploads/admission_documents/${safeDocType}/${req.file.filename}`;
        let client = null;
        try {
            client = await db_1.default.connect();
            const appCheck = await client.query(`SELECT id FROM public.applications WHERE id = $1::uuid AND institute_id = $2::uuid LIMIT 1`, [parsedId.data, instituteId]);
            if (!appCheck.rows[0]) {
                await (0, promises_1.unlink)(req.file.path).catch(() => undefined);
                res.status(404).json({ success: false, message: 'Admission application not found' });
                return;
            }
            if (safeDocType !== 'other_document') {
                const existingByType = await client.query(`SELECT id, storage_key, verification
           FROM public.application_documents
           WHERE application_id = $1::uuid
             AND institute_id = $2::uuid
             AND (
               storage_key LIKE $3
               OR storage_key LIKE $4
             )`, [
                    parsedId.data,
                    instituteId,
                    `/uploads/admission_documents/${safeDocType}/%`,
                    `uploads/%/${safeDocType}/%`,
                ]);
                const activeExisting = existingByType.rows.find(row => (row.verification || 'pending').toLowerCase() !== 'rejected');
                if (activeExisting) {
                    await (0, promises_1.unlink)(req.file.path).catch(() => undefined);
                    res.status(409).json({
                        success: false,
                        message: 'A document for this document type is already uploaded.',
                    });
                    return;
                }
                const rejectedIds = existingByType.rows
                    .filter(row => (row.verification || 'pending').toLowerCase() === 'rejected')
                    .map(row => row.id);
                if (rejectedIds.length > 0) {
                    await client.query(`DELETE FROM public.application_documents
             WHERE institute_id = $1::uuid
               AND application_id = $2::uuid
               AND id = ANY($3::uuid[])`, [instituteId, parsedId.data, rejectedIds]);
                }
            }
            const duplicateFileCheck = await client.query(`SELECT id
         FROM public.application_documents
         WHERE application_id = $1::uuid
           AND institute_id = $2::uuid
           AND LOWER(BTRIM(file_name)) = LOWER(BTRIM($3))
           AND LOWER(COALESCE(verification, 'pending')) <> 'rejected'
         LIMIT 1`, [parsedId.data, instituteId, fileName]);
            if (duplicateFileCheck.rows[0]) {
                await (0, promises_1.unlink)(req.file.path).catch(() => undefined);
                res.status(409).json({
                    success: false,
                    message: 'A document with this file name is already uploaded.',
                });
                return;
            }
            await (0, promises_1.mkdir)(targetDir, { recursive: true });
            await (0, promises_1.rename)(req.file.path, targetPath);
            const inserted = await client.query(`INSERT INTO public.application_documents (
           institute_id, application_id, file_name, storage_key, mime_type, verification
         )
         VALUES ($1::uuid, $2::uuid, $3, $4, $5, 'pending')
         RETURNING id, file_name, storage_key, mime_type, verification, reviewer_note, CURRENT_TIMESTAMP AS uploaded_at`, [
                instituteId,
                parsedId.data,
                fileName,
                storageKey,
                req.file.mimetype || null,
            ]);
            res.status(201).json({
                success: true,
                message: 'Document uploaded successfully',
                data: inserted.rows[0],
            });
        }
        catch (error) {
            await (0, promises_1.unlink)(req.file.path).catch(() => undefined);
            await (0, promises_1.unlink)(targetPath).catch(() => undefined);
            logger.error({ err: error, instituteId, applicationId: parsedId.data }, 'Failed to upload admission document');
            res.status(500).json({ success: false, message: 'Unable to upload admission document' });
        }
        finally {
            if (client)
                client.release();
        }
    },
};
exports.default = admissionService;
//# sourceMappingURL=admissionService.js.map