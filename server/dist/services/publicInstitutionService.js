"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createAdmissionPaymentOrder = exports.createRazorpayOrderForInstitute = exports.checkStudentAlreadyEnrolledOrPaidCourse = exports.trackApplication = exports.submitAdmission = exports.submitEnquiry = exports.getPublicInstitution = exports.getPublicSiteConfig = exports.getPublicInstitutionBranding = void 0;
const node_crypto_1 = require("node:crypto");
const promises_1 = require("node:fs/promises");
const node_path_1 = __importDefault(require("node:path"));
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const pino_1 = __importDefault(require("pino"));
const db_1 = __importDefault(require("@src/db/db"));
const smtpSettingsService_1 = require("@src/services/smtpSettingsService");
const studentCredentials_1 = require("@src/services/studentCredentials");
const paymentGatewayService_1 = require("@src/services/paymentGatewayService");
const instituteConfigHelper_1 = require("@src/services/instituteConfigHelper");
const feeLedgerHelper_1 = require("@src/services/feeLedgerHelper");
const logger = (0, pino_1.default)();
const documentExtensions = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'application/pdf': 'pdf',
};
const getParamString = (param) => {
    if (typeof param === 'string')
        return param.trim();
    if (Array.isArray(param) && typeof param[0] === 'string')
        return param[0].trim();
    return '';
};
const getInstitutionSlugFromHostname = (value) => {
    try {
        const url = new URL(value.includes('://') ? value : `http://${value}`);
        const hostname = url.hostname.toLowerCase();
        const slug = hostname.endsWith('.localhost')
            ? hostname.slice(0, -'.localhost'.length)
            : hostname.split('.').length > 2
                ? hostname.split('.')[0] || ''
                : '';
        return /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(slug) ? slug : '';
    }
    catch {
        return '';
    }
};
const getActiveInstitutionBranding = (slug) => db_1.default.query(`SELECT i.slug,
          i.name,
          COALESCE(NULLIF(i.logo_url, ''), i.settings::jsonb ->> 'logo_url') AS logo_url,
          COALESCE(NULLIF(BTRIM(i.settings::jsonb ->> 'branding_name'), ''), i.name) AS branding_name,
          i.settings::jsonb ->> 'favicon_url' AS favicon_url
   FROM public.institutes i
   WHERE LOWER(i.slug) = LOWER($1::text) AND i.status = 'active'`, [slug]);
const getPublicInstitutionBranding = async (req, res) => {
    const slug = getParamString(req.params.slug);
    if (!slug) {
        res.status(400).json({ success: false, message: 'Institution slug is required' });
        return;
    }
    try {
        const result = await getActiveInstitutionBranding(slug);
        if (!result.rows[0]) {
            res.status(404).json({ success: false, message: 'Institution not found' });
            return;
        }
        res.status(200).json({ success: true, data: result.rows[0] });
    }
    catch (error) {
        logger.error({ error, slug }, 'Failed to load public institution branding');
        res.status(500).json({ success: false, message: 'Unable to load institution branding' });
    }
};
exports.getPublicInstitutionBranding = getPublicInstitutionBranding;
const getPublicSiteConfig = async (req, res) => {
    const hostname = getParamString(req.query.hostname) || getParamString(req.get('origin'));
    const slug = getInstitutionSlugFromHostname(hostname);
    if (!slug) {
        res.status(400).json({ success: false, message: 'Institute subdomain could not be determined' });
        return;
    }
    try {
        const result = await getActiveInstitutionBranding(slug);
        if (!result.rows[0]) {
            res.status(404).json({ success: false, message: 'Institution not found for this subdomain' });
            return;
        }
        res.status(200).json({ success: true, data: result.rows[0] });
    }
    catch (error) {
        logger.error({ error, hostname, slug }, 'Failed to load public site configuration');
        res.status(500).json({ success: false, message: 'Unable to load site configuration' });
    }
};
exports.getPublicSiteConfig = getPublicSiteConfig;
const getPublicInstitution = async (req, res) => {
    const slug = getParamString(req.params.slug);
    if (!slug) {
        res.status(400).json({ success: false, message: 'Institution slug is required' });
        return;
    }
    try {
        const instResult = await db_1.default.query(`SELECT id, slug, name, institute_type, logo_url, banner_url, tagline,
              about, vision_mission, head_name, head_message, established_year,
              registration_no, email, phone, website, social_links, facilities,
              gallery, achievements, status
       FROM public.institutes
       WHERE LOWER(slug) = LOWER($1::text)`, [slug]);
        const institution = instResult.rows[0];
        if (!institution) {
            res.status(404).json({ success: false, message: 'Institution not found' });
            return;
        }
        if (institution.status !== 'active') {
            res.status(403).json({ success: false, message: 'This institution is not currently active' });
            return;
        }
        // Fetch branches for this institute
        const branchesResult = await db_1.default.query(`SELECT id, name, city, state, address_line, phone, is_main
       FROM public.branches
       WHERE institute_id = $1 AND status = 'active'
       ORDER BY is_main DESC, name ASC`, [institution.id]);
        // Fetch courses with fee components for this institute
        const coursesResult = await db_1.default.query(`SELECT c.id, c.code, c.name, c.category, c.level, c.mode, c.description, c.syllabus, 
              c.eligibility, c.prerequisites, c.brochure_url, c.extra, c.duration_value, c.duration_unit,
              COALESCE(
                (SELECT json_agg(json_build_object(
                  'id', fc.id,
                  'name', fc.name,
                  'component_type', fc.component_type,
                  'amount', fc.amount,
                  'is_payable_on_apply', fc.is_payable_on_apply,
                  'tax_percent', fc.tax_percent
                ) ORDER BY fc.sort_order ASC)
                FROM public.fee_components fc
                WHERE fc.course_id = c.id),
                '[]'::json
              ) AS fee_components,
              COALESCE((SELECT SUM(fc.amount * (1 + COALESCE(fc.tax_percent, 0) / 100)) FROM public.fee_components fc WHERE fc.course_id = c.id), 0)::numeric AS total_fees,
              COALESCE((SELECT SUM(fc.amount * (1 + COALESCE(fc.tax_percent, 0) / 100)) FROM public.fee_components fc WHERE fc.course_id = c.id AND fc.is_payable_on_apply = true), 0)::numeric AS payable_on_apply_fees
               FROM public.courses c
               WHERE c.institute_id = $1 AND c.is_public = true AND LOWER(COALESCE(c.status, 'active')) = 'active'
               ORDER BY c.name ASC`, [institution.id]);
        // Fetch batches for this institute
        const batchesResult = await db_1.default.query(`SELECT b.id, b.course_id, b.branch_id, b.code, b.name, b.start_time, b.end_time, b.status
       FROM public.batches b
       JOIN public.courses c ON c.id = b.course_id AND c.institute_id = b.institute_id
       WHERE b.institute_id = $1
         AND b.admission_open = true
         AND LOWER(COALESCE(c.status, 'active')) = 'active'
         AND c.is_public = true
         AND LOWER(COALESCE(b.status, 'upcoming')) IN ('upcoming', 'ongoing')
       ORDER BY b.name ASC`, [institution.id]);
        // Fetch active Razorpay configuration (public key only)
        const gatewayResult = await db_1.default.query(`SELECT key_id, is_active FROM public.payment_gateway_accounts
       WHERE institute_id = $1 AND provider = 'razorpay' AND is_active = true
       LIMIT 1`, [institution.id]);
        const paymentGateway = gatewayResult.rows[0] ? {
            provider: 'razorpay',
            key_id: gatewayResult.rows[0].key_id,
            is_active: gatewayResult.rows[0].is_active,
        } : null;
        const [instituteConfig, docReqsRes] = await Promise.all([
            (0, instituteConfigHelper_1.getInstituteConfig)(db_1.default, institution.id),
            db_1.default.query(`SELECT id, course_id, name, is_mandatory, allowed_types, max_size_mb, sort_order
         FROM public.document_requirements
         WHERE institute_id = $1::uuid
           AND COALESCE(applies_to, 'admission') = 'admission'
         ORDER BY sort_order ASC, name ASC`, [institution.id]),
        ]);
        const [nextAdmissionNo, nextRollNumber] = await Promise.all([
            (0, instituteConfigHelper_1.generateNextAdmissionNumber)(db_1.default, institution.id, instituteConfig.admission_form_settings.application_no_prefix),
            (0, instituteConfigHelper_1.generateNextRollNumber)(db_1.default, institution.id, instituteConfig.academic_year.auto_roll_no_prefix),
        ]);
        res.status(200).json({
            success: true,
            data: {
                ...institution,
                branches: branchesResult.rows,
                courses: coursesResult.rows,
                batches: batchesResult.rows,
                payment_gateway: paymentGateway,
                document_requirements: docReqsRes.rows,
                next_numbers: {
                    admission_no: nextAdmissionNo,
                    roll_number: nextRollNumber,
                },
                system_settings: {
                    academic_year: instituteConfig.academic_year,
                    financial_year: instituteConfig.financial_year,
                    class_course_settings: instituteConfig.class_course_settings,
                    fee_settings: instituteConfig.fee_settings,
                    payment_method_settings: instituteConfig.payment_method_settings,
                    admission_form_settings: instituteConfig.admission_form_settings,
                    system_wide_settings: instituteConfig.system_wide_settings,
                },
            },
        });
    }
    catch (error) {
        logger.error({ error }, 'Failed to fetch public institution');
        res.status(500).json({ success: false, message: 'Unable to load institution details' });
    }
};
exports.getPublicInstitution = getPublicInstitution;
const submitEnquiry = async (req, res) => {
    const slug = getParamString(req.params.slug);
    if (!slug) {
        res.status(400).json({ success: false, message: 'Institution slug is required' });
        return;
    }
    const { student_name, date_of_birth, gender, parent_name, guardian_phone, guardian_email, phone, email, city, course_id, branch_id, batch_id, preferred_contact_time, message, consent_given = true, } = req.body;
    if (!student_name || !phone) {
        res.status(400).json({ success: false, message: 'Student name and phone number are required' });
        return;
    }
    try {
        const instResult = await db_1.default.query(`SELECT id, name, slug FROM public.institutes WHERE LOWER(slug) = LOWER($1::text) AND status = 'active'`, [slug]);
        const institution = instResult.rows[0];
        if (!institution) {
            res.status(404).json({ success: false, message: 'Institution not found' });
            return;
        }
        const instituteConfig = await (0, instituteConfigHelper_1.getInstituteConfig)(db_1.default, institution.id);
        if (!instituteConfig.admission_form_settings.portal_online_admission_enabled) {
            res.status(403).json({
                success: false,
                message: 'Online enquiries are currently closed by this institution.',
            });
            return;
        }
        const year = new Date().getFullYear();
        const randomSuffix = Math.floor(1000 + Math.random() * 9000);
        const referenceNo = `ENQ-${year}-${randomSuffix}`;
        // Resolve course_id (can be UUID or name) and validate it is active for enquiries
        let resolvedCourseId = null;
        let courseName = null;
        if (course_id) {
            const courseRes = await db_1.default.query(`SELECT id, name, status, is_public FROM public.courses WHERE institute_id = $1 AND (id::text = $2 OR LOWER(name) = LOWER($2) OR LOWER(code) = LOWER($2)) LIMIT 1`, [institution.id, String(course_id).trim()]);
            if (courseRes.rows.length > 0) {
                const matchedCourse = courseRes.rows[0];
                if (String(matchedCourse.status || 'active').trim().toLowerCase() !== 'active' ||
                    matchedCourse.is_public === false) {
                    res.status(400).json({
                        success: false,
                        message: 'The selected course is currently inactive, cancelled, discontinued, or unavailable for enquiry.',
                    });
                    return;
                }
                resolvedCourseId = matchedCourse.id;
                courseName = matchedCourse.name;
            }
            else {
                res.status(400).json({ success: false, message: 'Selected course was not found for this institution.' });
                return;
            }
        }
        // Resolve branch_id
        let resolvedBranchId = null;
        if (branch_id) {
            const branchRes = await db_1.default.query(`SELECT id FROM public.branches WHERE institute_id = $1 AND (id::text = $2 OR LOWER(name) = LOWER($2)) LIMIT 1`, [institution.id, String(branch_id).trim()]);
            if (branchRes.rows.length > 0) {
                resolvedBranchId = branchRes.rows[0].id;
            }
        }
        let resolvedBatchId = null;
        if (batch_id) {
            const batchRes = await db_1.default.query(`SELECT id FROM public.batches
         WHERE institute_id = $1 AND course_id = $2 AND id::text = $3
           AND admission_open = true AND LOWER(COALESCE(status, 'upcoming')) IN ('upcoming', 'ongoing')
           AND ($4::uuid IS NULL OR branch_id IS NULL OR branch_id = $4::uuid)
         LIMIT 1`, [institution.id, resolvedCourseId, String(batch_id).trim(), resolvedBranchId]);
            if (!batchRes.rows[0]) {
                res.status(400).json({ success: false, message: 'The selected batch is unavailable for this course and branch' });
                return;
            }
            resolvedBatchId = batchRes.rows[0].id;
        }
        // Insert into core `enquiries` table
        await db_1.default.query(`INSERT INTO public.enquiries (
        institute_id, branch_id, course_id, batch_id, source, student_name, date_of_birth, gender,
        parent_name, guardian_phone, guardian_email,
        phone, email, city, message, preferred_contact_time, consent_given, status
      ) VALUES ($1, $2, $3, $4, 'website', $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, 'new')`, [
            institution.id,
            resolvedBranchId,
            resolvedCourseId,
            resolvedBatchId,
            student_name.trim(),
            date_of_birth ? String(date_of_birth).trim() : null,
            gender ? String(gender).trim() : null,
            parent_name ? String(parent_name).trim() : null,
            guardian_phone ? String(guardian_phone).trim() : null,
            guardian_email ? String(guardian_email).trim().toLowerCase() : null,
            phone.trim(),
            email ? String(email).trim().toLowerCase() : null,
            city ? String(city).trim() : null,
            message ? String(message).trim() : null,
            preferred_contact_time || null,
            Boolean(consent_given),
        ]);
        // Also insert into unified institution_enquiries for tracking
        await db_1.default.query(`INSERT INTO public.institution_enquiries
        (institute_id, type, reference_no, student_name, email, phone, program, city, message, details, status)
       VALUES ($1, 'enquiry', $2, $3, $4, $5, $6, $7, $8, $9, 'pending')`, [
            institution.id,
            referenceNo,
            student_name.trim(),
            email ? String(email).trim().toLowerCase() : null,
            phone.trim(),
            courseName,
            city || null,
            message || null,
            JSON.stringify({
                preferred_contact_time,
                parent_name,
                branch_id,
                date_of_birth,
                gender,
                guardian_phone,
                guardian_email,
            }),
        ]);
        res.status(201).json({
            success: true,
            message: 'Enquiry submitted successfully',
            reference_no: referenceNo,
        });
    }
    catch (error) {
        logger.error({ error }, 'Failed to submit enquiry');
        res.status(500).json({ success: false, message: 'Unable to submit enquiry right now' });
    }
};
exports.submitEnquiry = submitEnquiry;
const submitAdmission = async (req, res) => {
    const slug = getParamString(req.params.slug);
    if (!slug) {
        res.status(400).json({ success: false, message: 'Institution slug is required' });
        return;
    }
    const { student_name, date_of_birth, gender, phone, email, course_id, branch_id, batch_id, mode = 'offline', guardian_name, guardian_phone, guardian_email, address, city, state, pincode, previous_school, previous_marks, remarks, declaration_accepted = true, documents = [], academic_year, admission_no, roll_number, admission_date, status: requestedStatus, blood_group, religion, category, caste, mother_tongue, languages_known, photo_url: inputPhotoUrl, } = req.body;
    if (!student_name || !phone) {
        res.status(400).json({ success: false, message: 'Student name and phone are required' });
        return;
    }
    let client = null;
    let transactionCommitted = false;
    const savedDocumentPaths = [];
    try {
        const instResult = await db_1.default.query(`SELECT id, name, slug FROM public.institutes WHERE LOWER(slug) = LOWER($1::text) AND status = 'active'`, [slug]);
        const institution = instResult.rows[0];
        if (!institution) {
            res.status(404).json({ success: false, message: 'Institution not found' });
            return;
        }
        client = await db_1.default.connect();
        await client.query('BEGIN');
        const instituteConfig = await (0, instituteConfigHelper_1.getInstituteConfig)(client, institution.id);
        const isAdminRequest = Boolean(req.user?.institute_id);
        if (!isAdminRequest) {
            if (instituteConfig.system_wide_settings.maintenance_mode) {
                await client.query('ROLLBACK');
                res.status(503).json({
                    success: false,
                    message: 'Portal is currently under maintenance. Please try again later.',
                });
                return;
            }
            if (!instituteConfig.admission_form_settings.portal_online_admission_enabled) {
                await client.query('ROLLBACK');
                res.status(403).json({
                    success: false,
                    message: 'Online admissions are currently closed by this institution.',
                });
                return;
            }
        }
        // Create a short-lived initial credential and store only its bcrypt hash (for brand-new accounts).
        const temporaryPassword = (0, studentCredentials_1.createStudentPassword)();
        const passwordHash = await bcryptjs_1.default.hash(temporaryPassword, 12);
        // 1. Upsert applicant by phone in `applicants`
        const existingApplicantStudent = await client.query(`SELECT st.id FROM public.students st
       JOIN public.applicants ap ON ap.id = st.applicant_id
       WHERE st.institute_id = $1::uuid AND ap.phone = $2
       LIMIT 1`, [institution.id, phone.trim()]);
        const applicantRes = await client.query(existingApplicantStudent.rows.length > 0
            ? `INSERT INTO public.applicants (phone, email, name, password_hash)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (phone) DO UPDATE SET
             email = COALESCE(EXCLUDED.email, applicants.email),
             name = COALESCE(EXCLUDED.name, applicants.name)
           RETURNING id`
            : `INSERT INTO public.applicants (phone, email, name, password_hash)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (phone) DO UPDATE SET
             email = COALESCE(EXCLUDED.email, applicants.email),
             name = COALESCE(EXCLUDED.name, applicants.name),
             password_hash = EXCLUDED.password_hash
           RETURNING id`, [
            phone.trim(),
            email ? String(email).trim().toLowerCase() : null,
            student_name.trim(),
            passwordHash,
        ]);
        const applicantId = applicantRes.rows[0].id;
        // 2. Resolve course_id and enforce active status validation if provided
        let resolvedCourseId = null;
        let courseName = null;
        if (course_id && String(course_id).trim()) {
            const courseRes = await client.query(`SELECT id, name, status, is_public FROM public.courses WHERE institute_id = $1 AND (id::text = $2 OR LOWER(name) = LOWER($2) OR LOWER(code) = LOWER($2)) LIMIT 1`, [institution.id, String(course_id).trim()]);
            if (courseRes.rows.length === 0) {
                await client.query('ROLLBACK');
                res.status(400).json({
                    success: false,
                    message: 'Selected course was not found for this institution.',
                });
                return;
            }
            const matchedCourse = courseRes.rows[0];
            if (String(matchedCourse.status || 'active').trim().toLowerCase() !== 'active') {
                await client.query('ROLLBACK');
                res.status(400).json({
                    success: false,
                    message: 'Selected course is currently inactive, cancelled, or discontinued and cannot accept admissions.',
                });
                return;
            }
            if (!isAdminRequest && matchedCourse.is_public === false) {
                await client.query('ROLLBACK');
                res.status(400).json({
                    success: false,
                    message: 'Selected course is not open for public online admission.',
                });
                return;
            }
            resolvedCourseId = matchedCourse.id;
            courseName = matchedCourse.name;
        }
        // 3. Resolve branch_id & batch_id if provided
        let resolvedBranchId = null;
        let resolvedBranchName = null;
        if (branch_id) {
            const bRes = await client.query(`SELECT id, name FROM public.branches WHERE institute_id = $1 AND (id::text = $2 OR LOWER(name) = LOWER($2)) LIMIT 1`, [institution.id, String(branch_id).trim()]);
            if (bRes.rows.length > 0) {
                resolvedBranchId = bRes.rows[0].id;
                resolvedBranchName = bRes.rows[0].name;
            }
        }
        let resolvedBatchId = null;
        let resolvedBatchName = null;
        if (batch_id) {
            const batchRes = await client.query(`SELECT id, name, status, admission_open FROM public.batches
         WHERE institute_id = $1
           AND ($2::uuid IS NULL OR course_id = $2::uuid)
           AND (id::text = $3 OR LOWER(code) = LOWER($3) OR LOWER(name) = LOWER($3))
         LIMIT 1`, [institution.id, resolvedCourseId, String(batch_id).trim()]);
            const matchedBatch = batchRes.rows[0];
            const batchStatus = String(matchedBatch?.status || '').trim().toLowerCase();
            if (!matchedBatch ||
                !['upcoming', 'ongoing'].includes(batchStatus) ||
                (!isAdminRequest && matchedBatch.admission_open === false)) {
                await client.query('ROLLBACK');
                res.status(400).json({
                    success: false,
                    message: 'Selected batch is cancelled, suspended, completed, or unavailable for admission.',
                });
                return;
            }
            resolvedBatchId = matchedBatch.id;
            resolvedBatchName = matchedBatch.name;
        }
        // 4. Generate unique application_no & roll_number
        const year = new Date().getFullYear();
        const appPrefix = instituteConfig.admission_form_settings.application_no_prefix?.trim() || 'ADM-';
        const applicationNo = admission_no?.trim() ||
            (await (0, instituteConfigHelper_1.generateNextAdmissionNumber)(client, institution.id, appPrefix));
        const defaultAcademicYear = instituteConfig.academic_year.current_year?.trim() || `${year}-${year + 1}`;
        const resolvedAcademicYear = academic_year?.trim() || defaultAcademicYear;
        const resolvedRollNumber = roll_number?.trim() ||
            (await (0, instituteConfigHelper_1.generateNextRollNumber)(client, institution.id, instituteConfig.academic_year.auto_roll_no_prefix || 'ROLL-'));
        const resolvedAdmissionDate = admission_date?.trim() || new Date().toISOString().split('T')[0];
        let resolvedPhotoUrl = inputPhotoUrl?.trim() || null;
        // Verify online payment if provided, or record admin offline payment if collected at desk
        const { razorpay_order_id, razorpay_payment_id, razorpay_signature, paid_amount, fee_plan, fee_cadence, first_due_date, installment_count, installment_amount, total_fee_amount, payment_type, offline_payment_method, offline_payment_reference, existing_student_id, } = req.body;
        const explicitExistingStudentId = typeof existing_student_id === 'string' &&
            /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(existing_student_id.trim())
            ? existing_student_id.trim()
            : null;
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
            const rzpCreds = await (0, paymentGatewayService_1.getActiveInstituteRazorpay)(institution.id);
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
                logger.warn({ razorpay_payment_id, razorpay_order_id }, 'Razorpay signature mismatch in admission');
                await client.query('ROLLBACK');
                res.status(400).json({ success: false, message: 'Payment signature verification failed' });
                return;
            }
            const existingPayment = await client.query(`SELECT id FROM public.payments WHERE institute_id = $1::uuid AND provider = 'razorpay' AND provider_payment_id = $2 LIMIT 1`, [institution.id, String(razorpay_payment_id)]);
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
                logger.warn({ razorpay_payment_id, razorpay_order_id, providerPayment }, 'Razorpay payment capture check failed in admission');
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
            };
        }
        // Paid admin-created admissions default to approved; portal payments remain provisional.
        const offlineCollectedAmount = isAdminRequest && !isPaymentVerified && payment_type === 'offline' && Number(paid_amount) > 0
            ? Number(Number(paid_amount).toFixed(2))
            : 0;
        const hasCollectedPayment = isPaymentVerified || offlineCollectedAmount > 0;
        const effectivePaidAmount = isPaymentVerified ? verifiedPaidAmount : offlineCollectedAmount;
        if (Number(paid_amount) < 0) {
            await client.query('ROLLBACK');
            res.status(400).json({
                success: false,
                message: 'Payment amount cannot be negative.',
            });
            return;
        }
        if (resolvedCourseId) {
            const feeTotalsRes = await client.query(`SELECT
           COALESCE((
             SELECT SUM(fc.amount * (1 + COALESCE(fc.tax_percent, 0) / 100))
             FROM public.fee_components fc
             WHERE fc.institute_id = $1::uuid
               AND fc.course_id = $2::uuid
               AND (fc.branch_id IS NULL OR fc.branch_id = $3::uuid)
           ), 0)::text AS component_total`, [institution.id, resolvedCourseId, resolvedBranchId]);
            const maxCourseFee = Number(feeTotalsRes.rows[0]?.component_total || 0);
            if (hasCollectedPayment && maxCourseFee > 0 && effectivePaidAmount > maxCourseFee + 0.01) {
                await client.query('ROLLBACK');
                res.status(400).json({
                    success: false,
                    message: `Payment amount (₹${effectivePaidAmount}) cannot exceed total course fee (₹${maxCourseFee}).`,
                });
                return;
            }
        }
        const effectiveOfflineMethod = typeof offline_payment_method === 'string' && offline_payment_method.trim()
            ? offline_payment_method.trim()
            : 'cash';
        const requestedInstallment = String(fee_plan || '').toLowerCase() === 'installment' ||
            (typeof fee_cadence === 'string' && fee_cadence.trim() && fee_cadence.trim().toLowerCase() !== 'one_time');
        if (requestedInstallment) {
            if (installment_count !== undefined &&
                installment_count !== null &&
                (!Number.isInteger(Number(installment_count)) || Number(installment_count) < 1 || Number(installment_count) > 24)) {
                await client.query('ROLLBACK');
                res.status(400).json({
                    success: false,
                    message: 'Installment count must be between 1 and 24.',
                });
                return;
            }
            if (!instituteConfig.fee_settings.allow_installments) {
                await client.query('ROLLBACK');
                res.status(400).json({
                    success: false,
                    message: 'Installment plans are disabled in System Settings > Fee & Payment Configuration.',
                });
                return;
            }
            if (resolvedCourseId) {
                const cInstRes = await client.query(`SELECT COALESCE((extra->'installment_config'->>'allow_installments')::boolean, true) AS allow_inst
           FROM public.courses WHERE id = $1::uuid AND institute_id = $2::uuid LIMIT 1`, [resolvedCourseId, institution.id]);
                if (cInstRes.rows[0]?.allow_inst === false) {
                    await client.query('ROLLBACK');
                    res.status(400).json({
                        success: false,
                        message: 'Installment plans are disabled for the selected course.',
                    });
                    return;
                }
            }
        }
        const enabledMethods = instituteConfig.payment_method_settings.enabled_methods || [];
        if (offlineCollectedAmount > 0 && enabledMethods.length > 0 && effectiveOfflineMethod !== 'other') {
            const normalizedOffline = effectiveOfflineMethod.toLowerCase();
            if (!enabledMethods.includes(normalizedOffline)) {
                await client.query('ROLLBACK');
                res.status(400).json({
                    success: false,
                    message: `Payment method "${effectiveOfflineMethod}" is disabled in System Settings > Payment Methods.`,
                });
                return;
            }
        }
        if (resolvedCourseId) {
            const dupCourseCheck = await (0, exports.checkStudentAlreadyEnrolledOrPaidCourse)(client, institution.id, resolvedCourseId, {
                existingStudentId: explicitExistingStudentId,
                applicantId,
                studentName: student_name,
                studentPhone: phone,
            });
            if (dupCourseCheck.blocked) {
                await client.query('ROLLBACK');
                res.status(dupCourseCheck.status).json({ success: false, message: dupCourseCheck.message });
                return;
            }
        }
        if (effectivePaidAmount > 0 && resolvedCourseId) {
            const courseFeeRes = await client.query(`SELECT COALESCE(SUM(amount * (1 + COALESCE(tax_percent, 0) / 100)), 0)::text AS course_total
         FROM public.fee_components
         WHERE institute_id = $1::uuid AND course_id = $2::uuid
           AND (branch_id IS NULL OR $3::uuid IS NULL OR branch_id = $3::uuid)`, [institution.id, resolvedCourseId, resolvedBranchId]);
            const dbCourseTotal = Number(courseFeeRes.rows[0]?.course_total || 0);
            if (dbCourseTotal > 0 && effectivePaidAmount > dbCourseTotal + 0.005) {
                await client.query('ROLLBACK');
                res.status(400).json({
                    success: false,
                    message: `Collected payment (₹${effectivePaidAmount.toFixed(2)}) exceeds the total course fee (₹${dbCourseTotal.toFixed(2)}).`,
                });
                return;
            }
        }
        const applicationStatus = isAdminRequest && requestedStatus?.trim()
            ? requestedStatus.trim()
            : 'submitted';
        // 5. Build structured answers JSON
        const answersData = {
            address: address || null,
            city: city || null,
            state: state || null,
            pincode: pincode || null,
            previous_school: previous_school || null,
            previous_marks: previous_marks || null,
            mode: mode || 'offline',
            remarks: remarks || null,
            academic_year: resolvedAcademicYear,
            admission_no: applicationNo,
            roll_number: resolvedRollNumber,
            admission_date: resolvedAdmissionDate,
            blood_group: blood_group?.trim() || null,
            religion: religion?.trim() || null,
            category: category?.trim() || null,
            caste: caste?.trim() || null,
            mother_tongue: mother_tongue?.trim() || null,
            languages_known: languages_known?.trim() || null,
            photo_url: resolvedPhotoUrl,
            fee_plan: fee_plan || 'one_time',
            installment_count: installment_count ? Number(installment_count) : 1,
            installment_amount: installment_amount ? Number(installment_amount) : null,
            total_fee_amount: total_fee_amount ? Number(total_fee_amount) : null,
            payment_type: payment_type || (isPaymentVerified ? 'online' : 'offline'),
            paid_amount: effectivePaidAmount,
            payment_status: hasCollectedPayment ? 'paid' : 'pending',
            razorpay_payment_id: isPaymentVerified ? razorpay_payment_id : null,
            razorpay_order_id: isPaymentVerified ? razorpay_order_id : null,
            existing_student_id: explicitExistingStudentId,
            ...(resolvedCourseId && resolvedBatchId
                ? { allocation_email_key: `${resolvedCourseId}:${resolvedBranchId || ''}:${resolvedBatchId}` }
                : {}),
        };
        // 6. Insert into `applications`
        const appResult = await client.query(`INSERT INTO public.applications (
        institute_id, application_no, applicant_id, branch_id, course_id, batch_id,
        student_name, date_of_birth, gender, guardian_name, guardian_phone, guardian_email,
        answers, status, declaration_accepted, submitted_at,
        academic_year, roll_number, admission_date, blood_group, religion, category, caste, mother_tongue, languages_known, photo_url
      ) VALUES (
        $1, $2, $3, $4, $5, $6,
        $7, $8, $9, $10, $11, $12,
        $13, $14, $15, CURRENT_DATE,
        $16, $17, $18, $19, $20, $21, $22, $23, $24, $25
      )
      RETURNING id, application_no, status, created_at`, [
            institution.id,
            applicationNo,
            applicantId,
            resolvedBranchId,
            resolvedCourseId,
            resolvedBatchId,
            student_name.trim(),
            date_of_birth || null,
            gender || null,
            guardian_name ? String(guardian_name).trim() : null,
            guardian_phone ? String(guardian_phone).trim() : null,
            guardian_email ? String(guardian_email).trim().toLowerCase() : null,
            JSON.stringify(answersData),
            applicationStatus,
            Boolean(declaration_accepted),
            resolvedAcademicYear,
            resolvedRollNumber,
            resolvedAdmissionDate,
            blood_group?.trim() || null,
            religion?.trim() || null,
            category?.trim() || null,
            caste?.trim() || null,
            mother_tongue?.trim() || null,
            languages_known?.trim() || null,
            resolvedPhotoUrl,
        ]);
        const applicationId = appResult.rows[0].id;
        // Record verified payment in payments table (online Razorpay or admin desk offline payment)
        if (isPaymentVerified && verifiedPaidAmount > 0) {
            const receiptNo = await (0, feeLedgerHelper_1.generateNextReceiptNumber)(client, institution.id, instituteConfig.fee_settings.receipt_prefix);
            await (0, feeLedgerHelper_1.createPaymentRecord)(client, {
                instituteId: institution.id,
                applicationId,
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
            const receiptNo = await (0, feeLedgerHelper_1.generateNextReceiptNumber)(client, institution.id, instituteConfig.fee_settings.receipt_prefix);
            await (0, feeLedgerHelper_1.createPaymentRecord)(client, {
                instituteId: institution.id,
                applicationId,
                courseId: resolvedCourseId,
                receiptNo,
                amount: offlineCollectedAmount,
                provider: 'manual',
                method: effectiveOfflineMethod,
                providerPaymentId: refValue,
                rawResponse: {
                    fee_plan,
                    fee_cadence: fee_cadence || (fee_plan === 'installment' ? 'monthly' : 'one_time'),
                    installment_count,
                    collected_at_desk: true,
                },
                gatewayVerified: false,
            });
        }
        // 7. Insert status history timeline
        const historyRemarks = isPaymentVerified
            ? `Online admission fee of ₹${verifiedPaidAmount} paid via Razorpay (Txn ID: ${razorpay_payment_id}); ${isAdminRequest ? `application status set to ${applicationStatus.replace(/_/g, ' ')}` : 'pending document verification'}`
            : offlineCollectedAmount > 0
                ? `Admission fee of ₹${offlineCollectedAmount} collected via ${effectiveOfflineMethod}; application status set to ${applicationStatus.replace(/_/g, ' ')}`
                : isAdminRequest
                    ? 'Application created via Admin Portal'
                    : 'Application submitted online via Admission Portal';
        await client.query(`INSERT INTO public.application_status_history (
        institute_id, application_id, to_status, remarks, visible_to_applicant, changed_at
      ) VALUES ($1, $2, $3, $4, true, CURRENT_DATE)`, [institution.id, applicationId, applicationStatus, historyRemarks]);
        // Match existing student only by explicit existing_student_id OR same applicant/phone AND matching student name
        const existingStudentRes = await client.query(`SELECT id, course_id, roll_number
       FROM public.students
       WHERE institute_id = $1::uuid
         AND (
           ($4::uuid IS NOT NULL AND id = $4::uuid)
           OR (
             LOWER(BTRIM(name)) = LOWER(BTRIM($5::text))
             AND (applicant_id = $2::uuid OR ($3::text <> '' AND phone = $3::text))
           )
         )
       ORDER BY CASE WHEN $4::uuid IS NOT NULL AND id = $4::uuid THEN 0 ELSE 1 END, created_at ASC
       LIMIT 1`, [institution.id, applicantId, phone.trim(), explicitExistingStudentId, student_name.trim()]);
        const existingStudentRow = existingStudentRes.rows[0] || null;
        if (existingStudentRow &&
            resolvedCourseId &&
            existingStudentRow.course_id !== resolvedCourseId &&
            !instituteConfig.class_course_settings.enable_multi_course_enrollment) {
            await client.query('ROLLBACK');
            res.status(400).json({
                success: false,
                message: 'Multiple course enrollments are disabled in System Settings for this institute.',
            });
            return;
        }
        if (existingStudentRow && resolvedCourseId) {
            const duplicateCourseEnrollment = await client.query(`SELECT 1 FROM public.student_enrollments
         WHERE institute_id = $1::uuid
           AND student_id = $2::uuid
           AND course_id = $3::uuid
           AND status = 'active'
         LIMIT 1`, [institution.id, existingStudentRow.id, resolvedCourseId]);
            if (duplicateCourseEnrollment.rows.length > 0) {
                await client.query('ROLLBACK');
                res.status(409).json({
                    success: false,
                    message: 'Student is already actively enrolled in this course. Please choose another course.',
                });
                return;
            }
        }
        // Create/update student & course enrollment immediately when fee is paid (full or partial/installment), approved, or admitted
        const isClosedApplication = applicationStatus === 'rejected' || applicationStatus === 'withdrawn';
        if (!isClosedApplication &&
            (applicationStatus === 'approved' ||
                applicationStatus === 'admitted' ||
                applicationStatus === 'fee_paid' ||
                applicationStatus === 'fee_pending' ||
                hasCollectedPayment)) {
            let targetStudentId = existingStudentRow?.id || null;
            const expectedCourseTotal = Number(total_fee_amount || 0);
            const derivedStudentFeeStatus = !hasCollectedPayment
                ? 'pending'
                : expectedCourseTotal > 0 && effectivePaidAmount + 0.005 < expectedCourseTotal
                    ? 'partial'
                    : 'paid';
            if (!targetStudentId) {
                const studentId = `STU-${year}-${Math.floor(1000 + Math.random() * 9000)}`;
                const nameParts = student_name.trim().split(' ');
                const firstName = nameParts[0] || student_name.trim();
                const lastName = nameParts.slice(1).join(' ') || '';
                const insertedStudent = await client.query(`INSERT INTO public.students (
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
            'active', $22, $23,
            $24, $25, $26, $27, $28, $29, $30, $31, $32, $33
          ) ON CONFLICT (institute_id, student_id) DO NOTHING RETURNING id`, [
                    institution.id,
                    studentId,
                    applicationId,
                    applicantId,
                    firstName,
                    lastName,
                    student_name.trim(),
                    date_of_birth || null,
                    gender || null,
                    phone.trim(),
                    email ? String(email).trim().toLowerCase() : null,
                    guardian_name ? String(guardian_name).trim() : null,
                    guardian_phone ? String(guardian_phone).trim() : null,
                    guardian_email ? String(guardian_email).trim().toLowerCase() : null,
                    address || null,
                    city || null,
                    state || null,
                    pincode || null,
                    resolvedCourseId,
                    resolvedBranchId,
                    resolvedBatchId,
                    resolvedAdmissionDate,
                    derivedStudentFeeStatus,
                    resolvedAcademicYear,
                    applicationNo,
                    resolvedRollNumber,
                    blood_group?.trim() || null,
                    religion?.trim() || null,
                    category?.trim() || null,
                    caste?.trim() || null,
                    mother_tongue?.trim() || null,
                    languages_known?.trim() || null,
                    resolvedPhotoUrl,
                ]);
                targetStudentId = insertedStudent.rows[0]?.id || null;
            }
            if (targetStudentId && resolvedCourseId) {
                const defaultSubjectIds = await (0, instituteConfigHelper_1.getDefaultEnrollmentSubjectIds)(client, institution.id, resolvedCourseId, resolvedBatchId);
                const existingEnrollment = await client.query(`SELECT id FROM public.student_enrollments
           WHERE institute_id = $1::uuid AND student_id = $2::uuid AND course_id = $3::uuid
             AND COALESCE(batch_id::text, '') = COALESCE($4::text, '') AND status = 'active'
           LIMIT 1`, [institution.id, targetStudentId, resolvedCourseId, resolvedBatchId]);
                if (existingEnrollment.rows.length > 0) {
                    await client.query(`UPDATE public.student_enrollments
             SET application_id = COALESCE(application_id, $2::uuid),
                 branch_id = COALESCE($3::uuid, branch_id),
                 roll_number = COALESCE(NULLIF(roll_number, ''), $4),
                 subject_ids = CASE
                   WHEN jsonb_array_length(COALESCE(subject_ids, '[]'::jsonb)) = 0 THEN $5::jsonb
                   ELSE subject_ids
                 END,
                 updated_at = NOW()
             WHERE id = $1::uuid`, [
                        existingEnrollment.rows[0].id,
                        applicationId,
                        resolvedBranchId,
                        existingStudentRow?.roll_number || resolvedRollNumber,
                        JSON.stringify(defaultSubjectIds),
                    ]);
                }
                else {
                    await client.query(`INSERT INTO public.student_enrollments (
               institute_id, student_id, application_id, course_id, branch_id, batch_id, roll_number, subject_ids, status, enrolled_at
             ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6::uuid, $7, $8::jsonb, 'active', $9::date)`, [
                        institution.id,
                        targetStudentId,
                        applicationId,
                        resolvedCourseId,
                        resolvedBranchId,
                        resolvedBatchId,
                        existingStudentRow?.roll_number || resolvedRollNumber,
                        JSON.stringify(defaultSubjectIds),
                        resolvedAdmissionDate,
                    ]);
                }
            }
            // Also register into batch_students if batch is allocated and increment filled_seats
            if (resolvedBatchId) {
                const alreadyInBatch = await client.query(`SELECT 1 FROM public.batch_students
           WHERE institute_id = $1::uuid AND batch_id = $2::uuid
             AND LOWER(status) = 'active'
             AND (application_id = $3::uuid OR ($4::text <> '' AND student_phone = $4::text))
           LIMIT 1`, [institution.id, resolvedBatchId, applicationId, phone.trim()]);
                if (alreadyInBatch.rows.length === 0) {
                    await client.query(`INSERT INTO public.batch_students (
              institute_id, batch_id, student_name, student_email, student_phone,
              application_id, enrollment_date, status, roll_number, created_at, updated_at
            ) VALUES (
              $1, $2, $3, $4, $5,
              $6, $7, 'active', $8, NOW(), NOW()
            )`, [
                        institution.id,
                        resolvedBatchId,
                        student_name.trim(),
                        email ? String(email).trim().toLowerCase() : null,
                        phone.trim(),
                        applicationId,
                        resolvedAdmissionDate,
                        existingStudentRow?.roll_number || resolvedRollNumber,
                    ]);
                    await client.query(`UPDATE public.batches SET filled_seats = COALESCE(filled_seats, 0) + 1 WHERE id = $1::uuid AND institute_id = $2::uuid`, [resolvedBatchId, institution.id]);
                }
            }
            if (targetStudentId) {
                await client.query(`UPDATE public.payments
           SET student_id = COALESCE(student_id, $3::uuid),
               course_id = COALESCE(course_id, $4::uuid)
           WHERE institute_id = $1::uuid AND application_id = $2::uuid`, [institution.id, applicationId, targetStudentId, resolvedCourseId]);
            }
        }
        // Create structured fee plan & installments schedule if course has fee components
        if (resolvedCourseId) {
            const normalizedCadence = typeof fee_cadence === 'string' && fee_cadence.trim()
                ? fee_cadence.trim().toLowerCase().slice(0, 30)
                : fee_plan === 'installment'
                    ? 'monthly'
                    : 'one_time';
            const linkedStuRes = await client.query(`SELECT id FROM public.students WHERE application_id = $1::uuid AND institute_id = $2::uuid LIMIT 1`, [applicationId, institution.id]);
            await (0, feeLedgerHelper_1.upsertStudentFeePlanAndInstallments)(client, institution.id, {
                applicationId,
                studentId: linkedStuRes.rows[0]?.id ?? null,
                courseId: resolvedCourseId,
                cadence: normalizedCadence,
                installmentCount: normalizedCadence === 'one_time' ? 1 : Number(installment_count || 3),
                firstDueDate: typeof first_due_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(first_due_date)
                    ? first_due_date
                    : resolvedAdmissionDate,
                firstPaidAmount: effectivePaidAmount,
            });
            await (0, feeLedgerHelper_1.recalculateApplicationPaymentStatus)(client, institution.id, applicationId);
        }
        // 8. Insert document metadata if provided
        if (Array.isArray(documents) && documents.length > 0) {
            for (const doc of documents) {
                if (doc && doc.name) {
                    const documentType = [
                        'student_photo',
                        'identity_proof',
                        'academic_record',
                        'other_document',
                    ].includes(doc.document_type)
                        ? doc.document_type
                        : 'other_document';
                    const extension = documentExtensions[doc.mime_type] || 'bin';
                    const generatedFileName = `${(0, node_crypto_1.randomUUID)()}.${extension}`;
                    const storageKey = node_path_1.default.posix.join('uploads', applicationNo, documentType, generatedFileName);
                    const mimeType = doc.mime_type || 'application/octet-stream';
                    if (doc.content_base64) {
                        const filePath = node_path_1.default.resolve(__dirname, '../../uploads', applicationNo, documentType, generatedFileName);
                        const fileBytes = Buffer.from(doc.content_base64, 'base64');
                        if (fileBytes.length > 4 * 1024 * 1024) {
                            throw new Error('Admission document exceeds the 4 MB size limit');
                        }
                        await (0, promises_1.mkdir)(node_path_1.default.dirname(filePath), { recursive: true });
                        await (0, promises_1.writeFile)(filePath, fileBytes, { flag: 'wx' });
                        savedDocumentPaths.push(filePath);
                    }
                    await client.query(`INSERT INTO public.application_documents (
              institute_id, application_id, file_name, storage_key, mime_type, verification
            ) VALUES ($1, $2, $3, $4, $5, 'pending')`, [
                        institution.id,
                        applicationId,
                        doc.name,
                        storageKey,
                        mimeType,
                    ]);
                    if (documentType === 'student_photo') {
                        resolvedPhotoUrl = `/${storageKey}`;
                        await client.query(`UPDATE public.applications SET photo_url = $1 WHERE id = $2`, [resolvedPhotoUrl, applicationId]);
                        await client.query(`UPDATE public.students SET photo_url = $1 WHERE application_id = $2`, [resolvedPhotoUrl, applicationId]);
                    }
                }
            }
        }
        // 9. Sync into institution_enquiries for unified status lookup
        await client.query(`INSERT INTO public.institution_enquiries
        (institute_id, type, reference_no, student_name, email, phone, program, city, details, status)
       VALUES ($1, 'admission', $2, $3, $4, $5, $6, $7, $8, $9)`, [
            institution.id,
            applicationNo,
            student_name.trim(),
            email ? String(email).trim().toLowerCase() : null,
            phone.trim(),
            courseName,
            city || null,
            JSON.stringify({ ...answersData, guardian_name, guardian_phone, branch_id: resolvedBranchId }),
            applicationStatus,
        ]);
        await client.query('COMMIT');
        transactionCommitted = true;
        const studentEmail = email ? String(email).trim().toLowerCase() : '';
        let emailSent = false;
        if (studentEmail && resolvedCourseId && resolvedBatchId) {
            try {
                const loginUrl = (0, studentCredentials_1.getStudentLoginUrl)(req, String(institution.slug || slug));
                const credentialEmail = {
                    studentName: student_name.trim(),
                    institutionName: institution.name,
                    applicationNo,
                    courseName: courseName || 'Not Assigned',
                    branchName: resolvedBranchName,
                    batchName: resolvedBatchName,
                    studyMode: String(mode || 'offline'),
                    email: studentEmail,
                    temporaryPassword,
                    loginUrl,
                    intro: `Your admission application to ${institution.name} has been received.`,
                };
                await (0, smtpSettingsService_1.sendInstituteAdmissionEmail)(institution.id, studentEmail, credentialEmail);
                emailSent = true;
            }
            catch (emailError) {
                logger.error({ error: emailError, instituteId: institution.id, applicationId, studentEmail }, 'Admission saved but student login email could not be sent');
            }
        }
        res.status(201).json({
            success: true,
            message: emailSent
                ? 'Admission submitted. Student login details were sent by email.'
                : 'Admission submitted, but the login email could not be sent. Please contact the institution.',
            reference_no: applicationNo,
            application_id: applicationId,
            email_sent: emailSent,
        });
    }
    catch (error) {
        if (client && !transactionCommitted) {
            try {
                await client.query('ROLLBACK');
            }
            catch (rollbackError) {
                logger.error({ rollbackError }, 'Failed to roll back admission submission');
            }
        }
        if (!transactionCommitted) {
            for (const filePath of savedDocumentPaths) {
                try {
                    await (0, promises_1.unlink)(filePath);
                }
                catch (cleanupError) {
                    logger.error({ cleanupError, filePath }, 'Failed to remove an uncommitted admission document');
                }
            }
        }
        const pgError = error;
        if (pgError?.code === '23505' && pgError.constraint === 'applications_institute_id_application_no_key') {
            res.status(409).json({
                success: false,
                message: 'An admission application with this admission number already exists.',
            });
            return;
        }
        logger.error({ error }, 'Failed to submit admission application');
        res.status(500).json({ success: false, message: 'Unable to submit admission application right now' });
    }
    finally {
        client?.release();
    }
};
exports.submitAdmission = submitAdmission;
const trackRateBuckets = new Map();
const checkTrackRateLimit = (ip) => {
    const now = Date.now();
    const key = ip || 'unknown';
    const bucket = trackRateBuckets.get(key);
    if (!bucket || now > bucket.resetAt) {
        trackRateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
        return true;
    }
    if (bucket.count >= 20)
        return false;
    bucket.count += 1;
    return true;
};
const trackApplication = async (req, res) => {
    const clientIp = req.ip || req.socket?.remoteAddress || 'unknown';
    if (!checkTrackRateLimit(clientIp)) {
        res.status(429).json({
            success: false,
            message: 'Too many tracking requests. Please wait a minute and try again.',
        });
        return;
    }
    const slug = getParamString(req.params.slug);
    const reference = getParamString(req.params.reference);
    const emailParam = req.query.email;
    const phoneParam = req.query.phone;
    const email = typeof emailParam === 'string' ? emailParam.trim() : '';
    const phone = typeof phoneParam === 'string' ? phoneParam.trim().replace(/\s+/g, '') : '';
    if (!slug || !reference) {
        res.status(400).json({ success: false, message: 'Slug and reference number are required' });
        return;
    }
    if (!email && !phone) {
        res.status(400).json({ success: false, message: 'Email or phone number is required to track an application' });
        return;
    }
    try {
        // 1. Check applications table first
        const appParams = [slug, reference];
        let matchSql = '';
        if (email) {
            appParams.push(email);
            matchSql += ` AND (LOWER(ap.email) = LOWER($${appParams.length}::text) OR LOWER(a.guardian_email) = LOWER($${appParams.length}::text) OR LOWER(a.answers->>'student_email') = LOWER($${appParams.length}::text))`;
        }
        if (phone) {
            appParams.push(phone);
            matchSql += ` AND (REGEXP_REPLACE(COALESCE(ap.phone, ''), '\\s+', '', 'g') = $${appParams.length}::text OR REGEXP_REPLACE(COALESCE(a.guardian_phone, ''), '\\s+', '', 'g') = $${appParams.length}::text OR REGEXP_REPLACE(COALESCE(a.answers->>'student_phone', ''), '\\s+', '', 'g') = $${appParams.length}::text)`;
        }
        const appQuery = `
      SELECT a.id, 'admission' as type, a.application_no as reference_no, a.student_name,
             c.name as program, b.name as branch_name, a.status, a.submitted_at as created_at,
             i.name as institution_name
      FROM public.applications a
      JOIN public.institutes i ON a.institute_id = i.id
      LEFT JOIN public.courses c ON a.course_id = c.id
      LEFT JOIN public.branches b ON a.branch_id = b.id
      LEFT JOIN public.applicants ap ON a.applicant_id = ap.id
      WHERE LOWER(i.slug) = LOWER($1::text) AND LOWER(a.application_no) = LOWER($2::text)
      ${matchSql}
    `;
        const appResult = await db_1.default.query(appQuery, appParams);
        if (appResult.rows.length > 0) {
            const app = appResult.rows[0];
            const historyRes = await db_1.default.query(`SELECT to_status, changed_at
         FROM public.application_status_history
         WHERE application_id = $1 AND visible_to_applicant = true
         ORDER BY id ASC`, [app.id]);
            res.status(200).json({
                success: true,
                data: {
                    type: app.type,
                    reference_no: app.reference_no,
                    student_name: app.student_name,
                    program: app.program,
                    branch_name: app.branch_name,
                    status: app.status,
                    created_at: app.created_at,
                    institution_name: app.institution_name,
                    history: historyRes.rows,
                },
            });
            return;
        }
        // 2. Fallback to institution_enquiries
        const enqParams = [slug, reference];
        let enqMatchSql = '';
        if (email) {
            enqParams.push(email);
            enqMatchSql += ` AND LOWER(e.email) = LOWER($${enqParams.length}::text)`;
        }
        if (phone) {
            enqParams.push(phone);
            enqMatchSql += ` AND REGEXP_REPLACE(COALESCE(e.phone, ''), '\\s+', '', 'g') = $${enqParams.length}::text`;
        }
        const query = `
      SELECT e.type, e.reference_no, e.student_name,
             e.program, e.status, e.created_at, i.name as institution_name
      FROM public.institution_enquiries e
      JOIN public.institutes i ON e.institute_id = i.id
      WHERE LOWER(i.slug) = LOWER($1::text) AND LOWER(e.reference_no) = LOWER($2::text)
      ${enqMatchSql}
    `;
        const result = await db_1.default.query(query, enqParams);
        const enquiry = result.rows[0];
        if (!enquiry) {
            res
                .status(404)
                .json({ success: false, message: 'No application or enquiry found with this reference number.' });
            return;
        }
        res.status(200).json({
            success: true,
            data: enquiry,
        });
    }
    catch (error) {
        logger.error({ error }, 'Failed to track application');
        res.status(500).json({ success: false, message: 'Unable to check application status' });
    }
};
exports.trackApplication = trackApplication;
const checkStudentAlreadyEnrolledOrPaidCourse = async (dbClient, instituteId, courseIdRaw, opts) => {
    const courseInput = typeof courseIdRaw === 'string' ? courseIdRaw.trim() : '';
    if (!courseInput)
        return { blocked: false };
    const cRes = await dbClient.query(`SELECT id, name FROM public.courses
     WHERE institute_id = $1::uuid AND (id::text = $2 OR LOWER(name) = LOWER($2) OR LOWER(code) = LOWER($2))
     LIMIT 1`, [instituteId, courseInput]);
    const resolvedCourseId = cRes.rows[0]?.id;
    if (!resolvedCourseId)
        return { blocked: false };
    const existingStudentId = typeof opts.existingStudentId === 'string' &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(opts.existingStudentId.trim())
        ? opts.existingStudentId.trim()
        : null;
    const excludeApplicationId = typeof opts.excludeApplicationId === 'string' &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(opts.excludeApplicationId.trim())
        ? opts.excludeApplicationId.trim()
        : null;
    const studentName = typeof opts.studentName === 'string' ? opts.studentName.trim() : '';
    const studentPhone = typeof opts.studentPhone === 'string' ? opts.studentPhone.trim() : '';
    const applicantId = opts.applicantId || null;
    if (!existingStudentId && (!studentName || (!studentPhone && !applicantId))) {
        return { blocked: false };
    }
    const matchedStudents = await dbClient.query(`SELECT id, application_id, course_id, status, fee_status FROM public.students
     WHERE institute_id = $1::uuid
       AND (
         ($2::uuid IS NOT NULL AND id = $2::uuid)
         OR (
           $3::text <> '' AND LOWER(BTRIM(name)) = LOWER(BTRIM($3::text))
           AND (
             ($4::uuid IS NOT NULL AND applicant_id = $4::uuid)
             OR ($5::text <> '' AND phone = $5::text)
           )
         )
       )`, [instituteId, existingStudentId, studentName, applicantId, studentPhone]);
    const studentIds = matchedStudents.rows.map((r) => r.id);
    if (matchedStudents.rows.some((r) => r.course_id === resolvedCourseId &&
        String(r.status || 'active').toLowerCase() === 'active' &&
        (!excludeApplicationId || r.application_id !== excludeApplicationId))) {
        return {
            blocked: true,
            status: 409,
            message: 'Student is already actively enrolled in this course and cannot pay fees again for the same course.',
        };
    }
    if (studentIds.length > 0) {
        const activeEnr = await dbClient.query(`SELECT 1 FROM public.student_enrollments
       WHERE institute_id = $1::uuid
         AND student_id = ANY($2::uuid[])
         AND course_id = $3::uuid
         AND status = 'active'
         AND ($4::uuid IS NULL OR application_id IS DISTINCT FROM $4::uuid)
       LIMIT 1`, [instituteId, studentIds, resolvedCourseId, excludeApplicationId]);
        if (activeEnr.rows.length > 0) {
            return {
                blocked: true,
                status: 409,
                message: 'Student is already actively enrolled in this course and cannot pay fees again for the same course.',
            };
        }
    }
    // Also block if a non-closed application for the same person & course already has full course fees paid
    if (studentName && (studentPhone || applicantId)) {
        const paidApp = await dbClient.query(`SELECT a.id, a.application_no
       FROM public.applications a
       WHERE a.institute_id = $1::uuid
         AND a.course_id = $2::uuid
         AND ($6::uuid IS NULL OR a.id <> $6::uuid)
         AND LOWER(COALESCE(a.status, '')) NOT IN ('rejected', 'withdrawn')
         AND LOWER(BTRIM(a.student_name)) = LOWER(BTRIM($3::text))
         AND (
           ($4::uuid IS NOT NULL AND a.applicant_id = $4::uuid)
           OR ($5::text <> '' AND (COALESCE(a.answers->>'student_phone', a.guardian_phone) = $5::text))
         )
         AND (a.answers->>'payment_status') = 'paid'
       LIMIT 1`, [instituteId, resolvedCourseId, studentName, applicantId, studentPhone, excludeApplicationId]);
        if (paidApp.rows.length > 0) {
            return {
                blocked: true,
                status: 409,
                message: `All fees for this course have already been paid under admission ${paidApp.rows[0].application_no}. Duplicate course fee payments are not allowed.`,
            };
        }
    }
    return { blocked: false };
};
exports.checkStudentAlreadyEnrolledOrPaidCourse = checkStudentAlreadyEnrolledOrPaidCourse;
const createRazorpayOrderForInstitute = async (instituteId, instituteName, params) => {
    const dupCheck = await (0, exports.checkStudentAlreadyEnrolledOrPaidCourse)(db_1.default, instituteId, params.course_id, {
        existingStudentId: params.existing_student_id,
        studentName: params.student_name,
        studentPhone: params.student_phone,
        excludeApplicationId: params.application_id,
    });
    if (dupCheck.blocked) {
        return { ok: false, status: dupCheck.status, message: dupCheck.message };
    }
    let serverCalculatedAmount = 0;
    let maxPayableAmount = 0;
    let resolvedCourseId = typeof params.course_id === 'string' &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(params.course_id.trim())
        ? params.course_id.trim()
        : null;
    if (typeof params.application_id === 'string' &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(params.application_id.trim())) {
        const appId = params.application_id.trim();
        const appRes = await db_1.default.query(`SELECT course_id, status FROM public.applications WHERE id = $1::uuid AND institute_id = $2::uuid LIMIT 1`, [appId, instituteId]);
        const appRow = appRes.rows[0];
        if (appRow) {
            if (!resolvedCourseId && appRow.course_id)
                resolvedCourseId = appRow.course_id;
            const sameCourse = !params.course_id || String(params.course_id).trim() === appRow.course_id;
            const appSummary = await (0, feeLedgerHelper_1.getApplicationFeeSummary)(db_1.default, instituteId, appId);
            if (sameCourse &&
                !['rejected', 'withdrawn'].includes(appRow.status.toLowerCase()) &&
                appSummary &&
                appSummary.net_payable > 0 &&
                appSummary.balance_due <= 0.005) {
                return {
                    ok: false,
                    status: 409,
                    message: 'All fees for this admission have already been paid in full.',
                };
            }
            if (sameCourse && appSummary && appSummary.balance_due > 0) {
                maxPayableAmount = Number(appSummary.balance_due);
                serverCalculatedAmount = maxPayableAmount;
            }
        }
    }
    if (serverCalculatedAmount <= 0 && resolvedCourseId) {
        const feeCompRes = await db_1.default.query(`SELECT
         COALESCE(SUM(CASE WHEN is_payable_on_apply THEN amount * (1 + COALESCE(tax_percent, 0) / 100.0) ELSE 0 END), 0) AS payable_on_apply_total,
         COALESCE(SUM(amount * (1 + COALESCE(tax_percent, 0) / 100.0)), 0) AS full_course_total
       FROM public.fee_components
       WHERE institute_id = $1::uuid AND course_id = $2::uuid`, [instituteId, resolvedCourseId]);
        const onApply = Number(feeCompRes.rows[0]?.payable_on_apply_total ?? 0);
        const fullTotal = Number(feeCompRes.rows[0]?.full_course_total ?? 0);
        maxPayableAmount = fullTotal;
        const reqPaymentType = typeof params.payment_type === 'string' ? params.payment_type.trim().toLowerCase() : '';
        if (reqPaymentType === 'full') {
            serverCalculatedAmount = fullTotal;
        }
        else {
            serverCalculatedAmount = onApply > 0 ? onApply : fullTotal;
        }
    }
    if (maxPayableAmount <= 0) {
        return { ok: false, status: 400, message: 'No payable fee amount is configured for the selected course or application' };
    }
    let chosenAmount = serverCalculatedAmount;
    if (params.amount !== undefined && params.amount !== null && !Number.isNaN(Number(params.amount))) {
        const requestedAmount = Math.round(Number(params.amount) * 100) / 100;
        if (!Number.isFinite(requestedAmount) || requestedAmount < 1) {
            return { ok: false, status: 400, message: 'Payment amount must be at least ₹1.' };
        }
        if (requestedAmount > maxPayableAmount + 0.005) {
            return {
                ok: false,
                status: 400,
                message: `Payment amount (₹${requestedAmount}) cannot exceed balance due (₹${maxPayableAmount}).`,
            };
        }
        chosenAmount = requestedAmount;
    }
    const numAmount = Math.round(chosenAmount * 100) / 100;
    if (!numAmount || numAmount <= 0) {
        return { ok: false, status: 400, message: 'No payable fee amount is configured for the selected course or application' };
    }
    const rzpCreds = await (0, paymentGatewayService_1.getActiveInstituteRazorpay)(instituteId);
    if (!rzpCreds) {
        return {
            ok: false,
            status: 400,
            message: 'Online payment gateway is not configured or active for this institution',
        };
    }
    const authHeader = 'Basic ' + Buffer.from(`${rzpCreds.key_id}:${rzpCreds.key_secret}`).toString('base64');
    const rzpAmountInPaise = Math.round(numAmount * 100);
    const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
            Authorization: authHeader,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({
            amount: rzpAmountInPaise,
            currency: 'INR',
            receipt: `adm_${Date.now().toString().slice(-8)}`,
            notes: {
                student_name: String(params.student_name || '').trim(),
                student_phone: String(params.student_phone || '').trim(),
                student_email: String(params.student_email || '').trim(),
                course_id: String(params.course_id || ''),
                institute_id: instituteId,
            },
        }),
    });
    if (!rzpRes.ok) {
        const errData = (await rzpRes.json().catch(() => null));
        return {
            ok: false,
            status: 400,
            message: errData?.error?.description || 'Failed to create payment order with Razorpay',
        };
    }
    const orderData = (await rzpRes.json());
    return {
        ok: true,
        data: {
            order_id: orderData.id,
            amount: orderData.amount,
            currency: orderData.currency,
            key_id: rzpCreds.key_id,
            institution_name: instituteName,
        },
    };
};
exports.createRazorpayOrderForInstitute = createRazorpayOrderForInstitute;
const createAdmissionPaymentOrder = async (req, res) => {
    const slug = getParamString(req.params.slug);
    if (!slug) {
        res.status(400).json({ success: false, message: 'Institution slug is required' });
        return;
    }
    const { course_id, student_name, student_email, student_phone, payment_type } = req.body;
    try {
        const instRes = await db_1.default.query(`SELECT id, name FROM public.institutes WHERE LOWER(slug) = LOWER($1) AND status = 'active' LIMIT 1`, [slug]);
        if (instRes.rows.length === 0) {
            res.status(404).json({ success: false, message: 'Institution not found or inactive' });
            return;
        }
        const institute = instRes.rows[0];
        const orderResult = await (0, exports.createRazorpayOrderForInstitute)(institute.id, institute.name, {
            course_id,
            student_name,
            student_email,
            student_phone,
            payment_type,
        });
        if (!orderResult.ok) {
            res.status(orderResult.status).json({ success: false, message: orderResult.message });
            return;
        }
        res.json({ success: true, data: orderResult.data });
    }
    catch (error) {
        logger.error({ error }, 'Failed to create Razorpay order for admission');
        res.status(500).json({ success: false, message: 'Failed to initiate payment gateway order' });
    }
};
exports.createAdmissionPaymentOrder = createAdmissionPaymentOrder;
exports.default = {
    getPublicInstitutionBranding: exports.getPublicInstitutionBranding,
    getPublicSiteConfig: exports.getPublicSiteConfig,
    getPublicInstitution: exports.getPublicInstitution,
    submitEnquiry: exports.submitEnquiry,
    submitAdmission: exports.submitAdmission,
    trackApplication: exports.trackApplication,
    createAdmissionPaymentOrder: exports.createAdmissionPaymentOrder,
};
//# sourceMappingURL=publicInstitutionService.js.map