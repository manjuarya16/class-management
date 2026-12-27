"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_crypto_1 = require("node:crypto");
const pino_1 = __importDefault(require("pino"));
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const db_1 = __importDefault(require("@src/db/db"));
const smtpSettingsService_1 = require("@src/services/smtpSettingsService");
const studentCredentials_1 = require("@src/services/studentCredentials");
const userScope_1 = require("@src/utils/userScope");
const instituteConfigHelper_1 = require("@src/services/instituteConfigHelper");
const enquirySchema_1 = require("@src/schemas/enquirySchema");
const logger = (0, pino_1.default)();
const parseJsonUuidList = (val) => {
    if (!Array.isArray(val))
        return [];
    return val.filter((v) => typeof v === 'string' && enquirySchema_1.enquiryUuidSchema.safeParse(v).success);
};
const loadStaffUserScope = async (dbClient, instituteId, staffUserId) => {
    const res = await dbClient.query(`SELECT public.fn_enq_load_staff_user_scope($1::uuid, $2::uuid) AS data`, [instituteId, staffUserId]);
    const u = res.rows[0]?.data;
    if (!u || u.is_active === false || (u.status && u.status.toLowerCase() !== 'active')) {
        return null;
    }
    const roleLower = String(u.role_name || '').toLowerCase();
    const isFullAdmin = roleLower === 'institution admin' || roleLower === 'institute admin' || roleLower === 'super admin';
    const branchScope = (u.branch_access_scope || 'assigned_branches').toLowerCase() === 'all' ? 'all' : 'assigned_branches';
    const batchScope = (u.batch_access_scope || 'assigned_batches').toLowerCase() === 'all' ? 'all' : 'assigned_batches';
    const courseScope = (u.course_access_scope || 'assigned_courses').toLowerCase() === 'all' ? 'all' : 'assigned_courses';
    return {
        branchIds: parseJsonUuidList(u.branch_ids),
        isBranchRestricted: !isFullAdmin && branchScope === 'assigned_branches',
        batchIds: parseJsonUuidList(u.batch_ids),
        isBatchRestricted: !isFullAdmin && batchScope === 'assigned_batches',
        courseIds: Array.isArray(u.course_ids) ? u.course_ids : [],
        isCourseRestricted: !isFullAdmin && courseScope === 'assigned_courses',
    };
};
const canStaffAccessEnquiry = async (dbClient, instituteId, staffUserId, branchId, courseId, batchId) => {
    const staffScope = await loadStaffUserScope(dbClient, instituteId, staffUserId);
    if (!staffScope)
        return { active: false, allowed: false };
    const allowed = await (0, userScope_1.canAccessScopedRecord)(dbClient, instituteId, staffScope, branchId, batchId, {
        recordCourseId: courseId,
    });
    return { active: true, allowed };
};
const getInstituteId = (req) => {
    const user = req.user;
    return typeof user?.institute_id === 'string' ? user.institute_id : null;
};
const setEnquiryActivityActor = async (connection, req) => {
    const user = req.user;
    const actorName = (typeof user?.name === 'string' && user.name.trim()) ||
        (typeof user?.email === 'string' && user.email.trim());
    if (actorName) {
        await connection.query(`SELECT public.fn_enq_set_actor($1::text)`, [actorName]);
    }
};
const enquiryService = {
    convertToAdmission: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId || !enquirySchema_1.enquiryUuidSchema.safeParse(instituteId).success) {
            res.status(instituteId ? 403 : 401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        const parsedId = enquirySchema_1.enquiryUuidSchema.safeParse(req.params.id);
        if (!parsedId.success) {
            res.status(400).json({ success: false, message: 'Invalid enquiry ID' });
            return;
        }
        const parsedBody = enquirySchema_1.enquiryConvertSchema.safeParse(req.body ?? {});
        const course_id = parsedBody.success ? parsedBody.data.course_id : req.body?.course_id;
        const submittedEmail = parsedBody.success ? parsedBody.data.email : req.body?.email;
        const dateNow = new Date();
        const yearStart = dateNow.getMonth() >= 3 ? dateNow.getFullYear() : dateNow.getFullYear() - 1;
        const academicYear = `${yearStart}-${yearStart + 1}`;
        let connection;
        let transactionOpen = false;
        try {
            connection = await db_1.default.connect();
            await connection.query('BEGIN');
            transactionOpen = true;
            await setEnquiryActivityActor(connection, req);
            const ctxRes = await connection.query(`SELECT public.fn_enq_get_convert_context($1::uuid, $2::uuid, $3::uuid) AS data`, [instituteId, parsedId.data, course_id ?? null]);
            const ctx = ctxRes.rows[0]?.data;
            const enquiry = ctx?.enquiry;
            if (!enquiry) {
                await connection.query('ROLLBACK');
                transactionOpen = false;
                res.status(404).json({ success: false, message: 'Enquiry not found' });
                return;
            }
            const studentEmail = String(submittedEmail || enquiry.email || '').trim().toLowerCase();
            if (!studentEmail) {
                await connection.query('ROLLBACK');
                transactionOpen = false;
                res.status(400).json({
                    success: false,
                    message: 'A student email address is required to create the login and send admission details.',
                });
                return;
            }
            const institution = ctx.institution;
            if (!institution)
                throw new Error('Institution not found for enquiry conversion');
            const linkedApplication = ctx.linked_application;
            if (linkedApplication) {
                await connection.query('ROLLBACK');
                transactionOpen = false;
                res.status(409).json({
                    success: false,
                    message: 'This enquiry has already been converted to an admission.',
                    data: {
                        id: linkedApplication.id,
                        applicationNo: linkedApplication.application_no,
                    },
                });
                return;
            }
            if (enquiry.status.toLowerCase() === 'lost') {
                await connection.query('ROLLBACK');
                transactionOpen = false;
                res.status(409).json({
                    success: false,
                    message: 'A closed enquiry cannot be converted to an admission.',
                });
                return;
            }
            const course = ctx.course;
            if (!course) {
                await connection.query('ROLLBACK');
                transactionOpen = false;
                res.status(400).json({ success: false, message: 'The selected program is unavailable or discontinued' });
                return;
            }
            const scope = (0, userScope_1.getUserScope)(req);
            if (!(await (0, userScope_1.canAccessScopedRecord)(connection, instituteId, scope, enquiry.branch_id, enquiry.batch_id, {
                recordCourseId: course.id,
            }))) {
                await connection.query('ROLLBACK');
                transactionOpen = false;
                res.status(403).json({
                    success: false,
                    message: 'Permission denied: target course, branch, or batch is outside your assigned scope.',
                });
                return;
            }
            const batchId = enquiry.batch_id;
            let batchName = enquiry.batch_name;
            if (batchId) {
                if (!ctx.batch) {
                    await connection.query('ROLLBACK');
                    transactionOpen = false;
                    res.status(400).json({
                        success: false,
                        message: 'The selected batch is unavailable for this program and branch',
                    });
                    return;
                }
                batchName = ctx.batch.name;
            }
            const branchName = ctx.branch_name || null;
            const temporaryPassword = (0, studentCredentials_1.createStudentPassword)();
            const passwordHash = await bcryptjs_1.default.hash(temporaryPassword, 12);
            const instituteConfig = await (0, instituteConfigHelper_1.getInstituteConfig)(connection, instituteId);
            const configuredAcademicYear = instituteConfig.academic_year.current_year?.trim() || academicYear;
            const appPrefix = instituteConfig.admission_form_settings.application_no_prefix?.trim() || 'ADM-';
            const applicationNo = `${appPrefix}${new Date().getFullYear()}-${(0, node_crypto_1.randomUUID)()
                .replace(/-/g, '')
                .slice(0, 8)
                .toUpperCase()}`;
            const generatedRollNo = await (0, instituteConfigHelper_1.generateNextRollNumber)(connection, instituteId, instituteConfig.academic_year.auto_roll_no_prefix || 'ROLL-');
            const answers = {
                academic_year: configuredAcademicYear,
                enquiry_reference: enquiry.inquiry_id,
                enquiry_source: enquiry.source,
                city: enquiry.city,
                message: enquiry.message,
                preferred_contact_time: enquiry.preferred_contact_time,
                consent_given: enquiry.consent_given,
            };
            const appRes = await connection.query(`SELECT public.fn_enq_convert_to_admission(
          $1::uuid, $2::uuid, $3::text, $4::uuid, $5::uuid, $6::text, $7::uuid,
          $8::text, $9::date, $10::text, $11::text, $12::text, $13::text, $14::text,
          $15::text, $16::text, $17::text, $18::text, $19::text, $20::text,
          $21::jsonb, $22::jsonb
        ) AS id`, [
                instituteId,
                enquiry.id,
                enquiry.inquiry_id,
                enquiry.branch_id,
                course.id,
                course.name,
                batchId,
                enquiry.student_name,
                enquiry.date_of_birth,
                enquiry.gender,
                enquiry.parent_name,
                enquiry.phone,
                studentEmail,
                enquiry.guardian_phone,
                enquiry.guardian_email,
                passwordHash,
                applicationNo,
                configuredAcademicYear,
                generatedRollNo,
                enquiry.city,
                JSON.stringify(answers),
                JSON.stringify({ ...answers, guardian_name: enquiry.parent_name }),
            ]);
            const applicationId = appRes.rows[0]?.id;
            if (!applicationId)
                throw new Error('Admission application was not created');
            await connection.query('COMMIT');
            transactionOpen = false;
            const loginUrl = (0, studentCredentials_1.getStudentLoginUrl)(req, institution.slug);
            const credentialEmail = {
                studentName: enquiry.student_name,
                institutionName: institution.name,
                applicationNo,
                academicYear,
                courseName: course.name,
                branchName,
                batchName,
                email: studentEmail,
                temporaryPassword,
                loginUrl,
                intro: `Your enquiry has been converted to an admission at ${institution.name}.`,
            };
            let emailSent = false;
            try {
                await (0, smtpSettingsService_1.sendInstituteAdmissionEmail)(instituteId, studentEmail, credentialEmail);
                emailSent = true;
            }
            catch (emailError) {
                logger.error({ error: emailError, instituteId, applicationId, studentEmail }, 'Enquiry converted but student login email could not be sent');
            }
            res.status(201).json({
                success: true,
                data: { id: applicationId, applicationNo, emailSent },
                message: emailSent
                    ? 'Enquiry converted to admission. Student login details were emailed.'
                    : 'Enquiry converted to admission, but the login email could not be sent. Check SMTP settings.',
            });
        }
        catch (error) {
            if (connection && transactionOpen) {
                try {
                    await connection.query('ROLLBACK');
                }
                catch (rollbackError) {
                    logger.error({ rollbackError, instituteId, enquiryId: parsedId.data }, 'Could not roll back enquiry conversion');
                }
            }
            logger.error({ error, instituteId, enquiryId: parsedId.data }, 'Could not convert enquiry to admission');
            res.status(500).json({
                success: false,
                message: 'Unable to convert enquiry to admission',
            });
        }
        finally {
            connection?.release();
        }
    },
    create: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId || !enquirySchema_1.enquiryUuidSchema.safeParse(instituteId).success) {
            res.status(instituteId ? 403 : 401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        const { student_name, date_of_birth, gender, source, parent_name, guardian_phone, guardian_email, phone, email, course_id, branch_name, preferred_contact_time, message, assigned_to, next_followup_at, city, } = req.body;
        let connection;
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            let branchNameToUse = typeof branch_name === 'string' ? branch_name.trim() : '';
            let forcedBranchId = null;
            if (scope.isBranchRestricted) {
                if (scope.branchIds.length === 0) {
                    res.status(403).json({ success: false, message: 'Permission denied: no branches assigned to your account.' });
                    return;
                }
                const branchRes = await db_1.default.query(`SELECT public.fn_enq_resolve_create_branch($1::uuid, $2::text, $3::uuid[]) AS data`, [instituteId, branchNameToUse || null, scope.branchIds]);
                const resolved = branchRes.rows[0]?.data;
                if (branchNameToUse) {
                    if (resolved?.found && resolved.id && !scope.branchIds.includes(resolved.id)) {
                        res.status(403).json({ success: false, message: 'Permission denied: cannot create enquiry for another branch.' });
                        return;
                    }
                    forcedBranchId = resolved?.id ?? scope.branchIds[0] ?? null;
                }
                else if (resolved?.found && resolved.id) {
                    forcedBranchId = resolved.id;
                    branchNameToUse = resolved.name || '';
                }
            }
            if (scope.isCourseRestricted) {
                if (!course_id || !enquirySchema_1.enquiryUuidSchema.safeParse(course_id).success || !scope.courseIds.includes(course_id)) {
                    res.status(403).json({ success: false, message: 'Permission denied: cannot create enquiry for an unassigned course.' });
                    return;
                }
            }
            if (scope.isBatchRestricted) {
                if (!(await (0, userScope_1.canAccessScopedRecord)(db_1.default, instituteId, scope, forcedBranchId, null, {
                    recordCourseId: course_id || null,
                }))) {
                    res.status(403).json({ success: false, message: 'Permission denied: selected course or branch is outside your assigned batch scope.' });
                    return;
                }
            }
            connection = await db_1.default.connect();
            await connection.query('BEGIN');
            await setEnquiryActivityActor(connection, req);
            const createRes = await connection.query(`SELECT public.fn_enq_create(
          $1::uuid, $2::text, $3::date, $4::text, $5::text, $6::text, $7::text,
          $8::text, $9::text, $10::uuid, $11::text, $12::text, $13::text,
          $14::uuid, $15::text, $16::uuid, $17::date, $18::text
        ) AS data`, [
                instituteId,
                student_name,
                date_of_birth,
                gender,
                parent_name ?? null,
                guardian_phone ?? null,
                guardian_email ?? null,
                phone,
                email ?? null,
                course_id,
                branchNameToUse || null,
                preferred_contact_time ?? null,
                message ?? null,
                forcedBranchId,
                source ?? null,
                assigned_to ?? null,
                next_followup_at ?? null,
                city ?? null,
            ]);
            const out = createRes.rows[0]?.data;
            if (out?.error === 'course_unavailable') {
                await connection.query('ROLLBACK');
                res.status(400).json({
                    success: false,
                    message: 'Selected course is inactive, cancelled, discontinued, or unavailable.',
                });
                return;
            }
            const enquiry = out?.enquiry;
            if (!enquiry) {
                throw new Error('The saved enquiry could not be retrieved');
            }
            await connection.query('COMMIT');
            res.status(201).json({ success: true, data: enquiry });
        }
        catch (error) {
            if (connection) {
                try {
                    await connection.query('ROLLBACK');
                }
                catch (rollbackError) {
                    logger.error({ rollbackError, instituteId }, 'Could not roll back enquiry creation');
                }
            }
            const errorCode = typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
            if (errorCode === '22023') {
                res.status(400).json({
                    success: false,
                    message: error instanceof Error ? error.message : 'Invalid course or branch selection',
                });
                return;
            }
            logger.error({ error, instituteId }, 'Could not create enquiry');
            res.status(500).json({ success: false, message: 'Unable to save enquiry' });
        }
        finally {
            connection?.release();
        }
    },
    update: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId || !enquirySchema_1.enquiryUuidSchema.safeParse(instituteId).success) {
            res.status(instituteId ? 403 : 401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        const parsedId = enquirySchema_1.enquiryUuidSchema.safeParse(req.params.id);
        if (!parsedId.success) {
            res.status(400).json({ success: false, message: 'Invalid enquiry ID' });
            return;
        }
        const { student_name, date_of_birth, gender, source, parent_name, guardian_phone, guardian_email, phone, email, course_id, branch_name, preferred_contact_time, message, assigned_to, next_followup_at, city, } = req.body;
        let connection;
        try {
            connection = await db_1.default.connect();
            await connection.query('BEGIN');
            await setEnquiryActivityActor(connection, req);
            const ctxRes = await connection.query(`SELECT public.fn_enq_get_update_context($1::uuid, $2::uuid, $3::uuid, $4::text) AS data`, [instituteId, parsedId.data, course_id, branch_name ?? null]);
            const ctx = ctxRes.rows[0]?.data;
            if (!ctx || ctx.status === 'not_found') {
                await connection.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Enquiry not found' });
                return;
            }
            if (ctx.status === 'course_unavailable') {
                await connection.query('ROLLBACK');
                res.status(400).json({
                    success: false,
                    message: 'Selected course is inactive, cancelled, discontinued, or no longer available',
                });
                return;
            }
            if (ctx.status === 'branch_unavailable') {
                await connection.query('ROLLBACK');
                res.status(400).json({
                    success: false,
                    message: 'Selected branch is no longer available',
                });
                return;
            }
            const branchId = ctx.branch_id ?? null;
            const scope = (0, userScope_1.getUserScope)(req);
            if (!(await (0, userScope_1.canAccessScopedRecord)(connection, instituteId, scope, branchId, ctx.batch_id ?? null, { recordCourseId: course_id }))) {
                await connection.query('ROLLBACK');
                res.status(403).json({
                    success: false,
                    message: 'Permission denied: target branch, course, or batch is outside your assigned scope.',
                });
                return;
            }
            const updRes = await connection.query(`SELECT public.fn_enq_apply_update(
          $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::text, $6::text, $7::text, $8::text,
          $9::text, $10::text, $11::date, $12::text, $13::text, $14::text, $15::text,
          $16::boolean, $17::uuid, $18::boolean, $19::date, $20::text
        ) AS data`, [
                instituteId,
                parsedId.data,
                branchId,
                course_id,
                student_name,
                parent_name ?? null,
                phone,
                email ?? null,
                message ?? null,
                preferred_contact_time ?? null,
                date_of_birth,
                gender,
                guardian_phone ?? null,
                guardian_email ?? null,
                source ?? null,
                assigned_to !== undefined,
                assigned_to ?? null,
                next_followup_at !== undefined,
                next_followup_at ?? null,
                city ?? null,
            ]);
            const enquiry = updRes.rows[0]?.data;
            if (!enquiry) {
                throw new Error('The updated enquiry could not be retrieved');
            }
            await connection.query('COMMIT');
            res.status(200).json({ success: true, data: enquiry });
        }
        catch (error) {
            if (connection) {
                try {
                    await connection.query('ROLLBACK');
                }
                catch (rollbackError) {
                    logger.error({ rollbackError, instituteId, enquiryId: parsedId.data }, 'Could not roll back enquiry update');
                }
            }
            logger.error({ error, instituteId, enquiryId: parsedId.data }, 'Could not update enquiry');
            res.status(500).json({ success: false, message: 'Unable to update enquiry' });
        }
        finally {
            connection?.release();
        }
    },
    markContacted: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId || !enquirySchema_1.enquiryUuidSchema.safeParse(instituteId).success) {
            res.status(instituteId ? 403 : 401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        const parsedId = enquirySchema_1.enquiryUuidSchema.safeParse(req.params.id);
        if (!parsedId.success) {
            res.status(400).json({ success: false, message: 'Invalid enquiry ID' });
            return;
        }
        let connection;
        try {
            connection = await db_1.default.connect();
            await connection.query('BEGIN');
            await setEnquiryActivityActor(connection, req);
            const resMark = await connection.query(`SELECT public.fn_enq_mark_contacted($1::uuid, $2::uuid) AS data`, [instituteId, parsedId.data]);
            const out = resMark.rows[0]?.data;
            if (!out || out.outcome === 'not_found') {
                await connection.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Enquiry not found' });
                return;
            }
            if (out.outcome === 'already_contacted') {
                await connection.query('COMMIT');
                res.status(200).json({ success: true, data: out.data });
                return;
            }
            if (out.outcome === 'invalid_status') {
                await connection.query('ROLLBACK');
                res.status(409).json({
                    success: false,
                    message: 'Only new enquiries can be marked as contacted',
                });
                return;
            }
            await connection.query('COMMIT');
            res.status(200).json({ success: true, data: out.data });
        }
        catch (error) {
            if (connection) {
                try {
                    await connection.query('ROLLBACK');
                }
                catch (rollbackError) {
                    logger.error({ rollbackError, instituteId, enquiryId: parsedId.data }, 'Could not roll back enquiry contact status');
                }
            }
            logger.error({ error, instituteId, enquiryId: parsedId.data }, 'Could not mark enquiry as contacted');
            res.status(500).json({ success: false, message: 'Unable to update enquiry status' });
        }
        finally {
            connection?.release();
        }
    },
    assign: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId || !enquirySchema_1.enquiryUuidSchema.safeParse(instituteId).success) {
            res.status(instituteId ? 403 : 401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        const parsedId = enquirySchema_1.enquiryUuidSchema.safeParse(req.params.id);
        if (!parsedId.success) {
            res.status(400).json({ success: false, message: 'Invalid enquiry ID' });
            return;
        }
        const parsedBody = enquirySchema_1.enquiryAssignSchema.safeParse(req.body ?? {});
        const assignedTo = parsedBody.success ? (parsedBody.data.assigned_to ?? null) : req.body.assigned_to;
        let connection;
        try {
            if (assignedTo) {
                const targetRes = await db_1.default.query(`SELECT public.fn_enq_get_scope_target($1::uuid, $2::uuid) AS data`, [instituteId, parsedId.data]);
                const enqRow = targetRes.rows[0]?.data;
                if (!enqRow) {
                    res.status(404).json({ success: false, message: 'Enquiry not found' });
                    return;
                }
                const staffAccess = await canStaffAccessEnquiry(db_1.default, instituteId, assignedTo, enqRow.branch_id, enqRow.course_id, enqRow.batch_id);
                if (!staffAccess.active) {
                    res.status(400).json({
                        success: false,
                        message: 'Selected staff member is not active or unavailable',
                    });
                    return;
                }
                if (!staffAccess.allowed) {
                    res.status(403).json({
                        success: false,
                        message: 'Selected staff member does not have access to this enquiry branch, course, or batch.',
                    });
                    return;
                }
            }
            connection = await db_1.default.connect();
            await connection.query('BEGIN');
            await setEnquiryActivityActor(connection, req);
            const assignRes = await connection.query(`SELECT public.fn_enq_assign($1::uuid, $2::uuid, $3::uuid) AS data`, [instituteId, parsedId.data, assignedTo]);
            const saved = assignRes.rows[0]?.data;
            if (!saved) {
                await connection.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Enquiry not found' });
                return;
            }
            await connection.query('COMMIT');
            res.status(200).json({ success: true, data: saved });
        }
        catch (error) {
            if (connection) {
                try {
                    await connection.query('ROLLBACK');
                }
                catch (rollbackError) {
                    logger.error({ rollbackError, instituteId, enquiryId: parsedId.data }, 'Could not roll back enquiry assignment');
                }
            }
            logger.error({ error, instituteId, enquiryId: parsedId.data }, 'Could not assign enquiry');
            res.status(500).json({ success: false, message: 'Unable to assign enquiry' });
        }
        finally {
            connection?.release();
        }
    },
    list: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId || !enquirySchema_1.enquiryUuidSchema.safeParse(instituteId).success) {
            res.status(instituteId ? 403 : 401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            const parsedQuery = enquirySchema_1.enquiryListQuerySchema.safeParse(req.query ?? {});
            const requestedBranchId = parsedQuery.success ? (parsedQuery.data.branch_id ?? null) : null;
            const result = await db_1.default.query(`SELECT public.fn_enq_list(
          $1::uuid, $2::boolean, $3::uuid[], $4::boolean, $5::uuid[],
          $6::boolean, $7::uuid[], $8::uuid, NULL::uuid
        ) AS data`, [
                instituteId,
                scope.isBranchRestricted,
                scope.branchIds,
                scope.isCourseRestricted,
                scope.courseIds,
                scope.isBatchRestricted,
                scope.batchIds,
                requestedBranchId,
            ]);
            res.status(200).json({ success: true, data: result.rows[0]?.data ?? [] });
        }
        catch (error) {
            logger.error({ error, instituteId }, 'Could not retrieve enquiries');
            res.status(500).json({ success: false, message: 'Unable to retrieve enquiries' });
        }
    },
    getById: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId || !enquirySchema_1.enquiryUuidSchema.safeParse(instituteId).success) {
            res.status(instituteId ? 403 : 401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        const parsedId = enquirySchema_1.enquiryUuidSchema.safeParse(req.params.id);
        if (!parsedId.success) {
            res.status(400).json({ success: false, message: 'Invalid enquiry ID' });
            return;
        }
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            const result = await db_1.default.query(`SELECT public.fn_enq_list(
          $1::uuid, $2::boolean, $3::uuid[], FALSE, ARRAY[]::uuid[],
          $4::boolean, $5::uuid[], NULL::uuid, $6::uuid
        ) AS data`, [
                instituteId,
                scope.isBranchRestricted,
                scope.branchIds,
                scope.isBatchRestricted,
                scope.batchIds,
                parsedId.data,
            ]);
            const rows = result.rows[0]?.data ?? [];
            const enquiry = rows[0];
            if (!enquiry) {
                res.status(404).json({ success: false, message: 'Enquiry not found' });
                return;
            }
            res.status(200).json({ success: true, data: enquiry });
        }
        catch (error) {
            logger.error({ error, instituteId, enquiryId: parsedId.data }, 'Could not retrieve enquiry');
            res.status(500).json({ success: false, message: 'Unable to retrieve enquiry' });
        }
    },
    listActivities: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId || !enquirySchema_1.enquiryUuidSchema.safeParse(instituteId).success) {
            res.status(instituteId ? 403 : 401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        const parsedId = enquirySchema_1.enquiryUuidSchema.safeParse(req.params.id);
        if (!parsedId.success) {
            res.status(400).json({ success: false, message: 'Invalid enquiry ID' });
            return;
        }
        try {
            const result = await db_1.default.query(`SELECT public.fn_enq_list_activities($1::uuid, $2::uuid) AS data`, [instituteId, parsedId.data]);
            const payload = result.rows[0]?.data;
            if (!payload?.found) {
                res.status(404).json({ success: false, message: 'Enquiry not found' });
                return;
            }
            res.status(200).json({ success: true, data: payload.rows ?? [] });
        }
        catch (error) {
            logger.error({ error, instituteId, enquiryId: parsedId.data }, 'Could not retrieve enquiry activities');
            res.status(500).json({ success: false, message: 'Unable to retrieve enquiry activities' });
        }
    },
    listFollowUps: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId || !enquirySchema_1.enquiryUuidSchema.safeParse(instituteId).success) {
            res.status(instituteId ? 403 : 401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        const parsedId = enquirySchema_1.enquiryUuidSchema.safeParse(req.params.id);
        if (!parsedId.success) {
            res.status(400).json({ success: false, message: 'Invalid enquiry ID' });
            return;
        }
        try {
            const result = await db_1.default.query(`SELECT public.fn_enq_list_followups($1::uuid, $2::uuid) AS data`, [instituteId, parsedId.data]);
            res.status(200).json({ success: true, data: result.rows[0]?.data ?? [] });
        }
        catch (error) {
            logger.error({ error, instituteId, enquiryId: parsedId.data }, 'Could not retrieve enquiry follow-ups');
            res.status(500).json({ success: false, message: 'Unable to retrieve follow-ups' });
        }
    },
    createFollowUp: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId || !enquirySchema_1.enquiryUuidSchema.safeParse(instituteId).success) {
            res.status(instituteId ? 403 : 401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        const parsedId = enquirySchema_1.enquiryUuidSchema.safeParse(req.params.id);
        if (!parsedId.success) {
            res.status(400).json({ success: false, message: 'Invalid enquiry ID' });
            return;
        }
        const { contact_method, outcome, next_followup_at, notes } = req.body;
        let connection;
        try {
            connection = await db_1.default.connect();
            await connection.query('BEGIN');
            await setEnquiryActivityActor(connection, req);
            const result = await connection.query(`SELECT public.fn_enq_create_followup(
          $1::uuid, $2::uuid, $3::text, $4::text, $5::date, $6::text
        ) AS data`, [instituteId, parsedId.data, contact_method, outcome, next_followup_at ?? null, notes ?? null]);
            const saved = result.rows[0]?.data;
            if (!saved) {
                await connection.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Enquiry not found' });
                return;
            }
            await connection.query('COMMIT');
            res.status(201).json({ success: true, data: saved });
        }
        catch (error) {
            if (connection) {
                try {
                    await connection.query('ROLLBACK');
                }
                catch (rollbackError) {
                    logger.error({ rollbackError, instituteId, enquiryId: parsedId.data }, 'Could not roll back enquiry follow-up creation');
                }
            }
            logger.error({ error, instituteId, enquiryId: parsedId.data }, 'Could not create enquiry follow-up');
            res.status(500).json({ success: false, message: 'Unable to save follow-up' });
        }
        finally {
            connection?.release();
        }
    },
    sendFollowUpReminderEmail: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId || !enquirySchema_1.enquiryUuidSchema.safeParse(instituteId).success) {
            res.status(instituteId ? 403 : 401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        const parsedId = enquirySchema_1.enquiryUuidSchema.safeParse(req.params.id);
        if (!parsedId.success) {
            res.status(400).json({ success: false, message: 'Invalid enquiry ID' });
            return;
        }
        try {
            const result = await db_1.default.query(`SELECT public.fn_enq_get_reminder_context($1::uuid, $2::uuid) AS data`, [instituteId, parsedId.data]);
            const enquiry = result.rows[0]?.data;
            if (!enquiry) {
                res.status(404).json({ success: false, message: 'Enquiry not found' });
                return;
            }
            const recipient = enquiry.email?.trim() || enquiry.guardian_email?.trim();
            if (!recipient) {
                res.status(400).json({
                    success: false,
                    message: 'A student or parent/guardian email address is required to send a reminder',
                });
                return;
            }
            if (!enquiry.next_followup_at) {
                res.status(400).json({
                    success: false,
                    message: 'Schedule a next follow-up before sending its reminder',
                });
                return;
            }
            const followUpDate = new Date(enquiry.next_followup_at);
            const formattedDate = Number.isNaN(followUpDate.getTime())
                ? String(enquiry.next_followup_at)
                : new Intl.DateTimeFormat('en-GB', {
                    day: '2-digit',
                    month: 'long',
                    year: 'numeric',
                    timeZone: 'UTC',
                }).format(followUpDate);
            await (0, smtpSettingsService_1.sendEnquiryFollowUpReminderEmail)(instituteId, recipient, {
                greetingName: enquiry.student_name,
                institutionName: enquiry.institution_name,
                followUpDate: formattedDate,
                enquiryReference: enquiry.inquiry_id,
                courseName: enquiry.course_name,
            });
            res.status(200).json({ success: true, message: `Reminder email sent to ${recipient}` });
        }
        catch (error) {
            logger.error({ error, instituteId, enquiryId: parsedId.data }, 'Could not send enquiry follow-up reminder email');
            res.status(500).json({
                success: false,
                message: error instanceof Error ? error.message : 'Unable to send reminder email',
            });
        }
    },
    close: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId || !enquirySchema_1.enquiryUuidSchema.safeParse(instituteId).success) {
            res.status(instituteId ? 403 : 401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        const parsedId = enquirySchema_1.enquiryUuidSchema.safeParse(req.params.id);
        if (!parsedId.success) {
            res.status(400).json({ success: false, message: 'Invalid enquiry ID' });
            return;
        }
        const parsedBody = enquirySchema_1.enquiryCloseSchema.safeParse(req.body ?? {});
        const lostReason = parsedBody.success
            ? (parsedBody.data.lost_reason ?? null)
            : (typeof req.body?.lost_reason === 'string' && req.body.lost_reason.trim()
                ? req.body.lost_reason.trim().slice(0, 300)
                : null);
        let connection;
        try {
            connection = await db_1.default.connect();
            await connection.query('BEGIN');
            await setEnquiryActivityActor(connection, req);
            const result = await connection.query(`SELECT public.fn_enq_close($1::uuid, $2::uuid, $3::text) AS data`, [instituteId, parsedId.data, lostReason]);
            const closed = result.rows[0]?.data;
            if (!closed) {
                throw new Error('The close enquiry procedure did not confirm the status update');
            }
            await connection.query('COMMIT');
            res.status(200).json({
                success: true,
                data: closed,
            });
        }
        catch (error) {
            if (connection) {
                try {
                    await connection.query('ROLLBACK');
                }
                catch (rollbackError) {
                    logger.error({ rollbackError, instituteId, enquiryId: parsedId.data }, 'Could not roll back enquiry closure');
                }
            }
            const errorCode = typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
            if (errorCode === 'P0002') {
                res.status(404).json({ success: false, message: 'Enquiry not found' });
                return;
            }
            if (errorCode === '22023') {
                res.status(409).json({
                    success: false,
                    message: error instanceof Error ? error.message : 'This enquiry cannot be closed',
                });
                return;
            }
            logger.error({ error, instituteId, enquiryId: parsedId.data }, 'Could not close enquiry');
            res.status(500).json({ success: false, message: 'Unable to close enquiry' });
        }
        finally {
            connection?.release();
        }
    },
    reopen: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId || !enquirySchema_1.enquiryUuidSchema.safeParse(instituteId).success) {
            res.status(instituteId ? 403 : 401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        const parsedId = enquirySchema_1.enquiryUuidSchema.safeParse(req.params.id);
        if (!parsedId.success) {
            res.status(400).json({ success: false, message: 'Invalid enquiry ID' });
            return;
        }
        let connection;
        try {
            connection = await db_1.default.connect();
            await connection.query('BEGIN');
            await setEnquiryActivityActor(connection, req);
            const resReopen = await connection.query(`SELECT public.fn_enq_reopen($1::uuid, $2::uuid) AS data`, [instituteId, parsedId.data]);
            const out = resReopen.rows[0]?.data;
            if (!out || out.outcome === 'not_found') {
                await connection.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Enquiry not found' });
                return;
            }
            if (out.outcome === 'invalid_status') {
                await connection.query('ROLLBACK');
                res.status(409).json({
                    success: false,
                    message: 'Only closed enquiries can be reopened',
                });
                return;
            }
            await connection.query('COMMIT');
            res.status(200).json({
                success: true,
                data: out.data,
            });
        }
        catch (error) {
            if (connection) {
                try {
                    await connection.query('ROLLBACK');
                }
                catch (rollbackError) {
                    logger.error({ rollbackError, instituteId, enquiryId: parsedId.data }, 'Could not roll back enquiry reopen');
                }
            }
            logger.error({ error, instituteId, enquiryId: parsedId.data }, 'Could not reopen enquiry');
            res.status(500).json({ success: false, message: 'Unable to reopen enquiry' });
        }
        finally {
            connection?.release();
        }
    },
    remove: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId || !enquirySchema_1.enquiryUuidSchema.safeParse(instituteId).success) {
            res.status(instituteId ? 403 : 401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        const parsedId = enquirySchema_1.enquiryUuidSchema.safeParse(req.params.id);
        if (!parsedId.success) {
            res.status(400).json({ success: false, message: 'Invalid enquiry ID' });
            return;
        }
        try {
            const result = await db_1.default.query(`SELECT public.fn_enq_remove($1::uuid, $2::uuid) AS id`, [instituteId, parsedId.data]);
            const deletedId = result.rows[0]?.id;
            if (!deletedId) {
                res.status(404).json({ success: false, message: 'Enquiry not found' });
                return;
            }
            res.status(200).json({ success: true, data: { id: deletedId } });
        }
        catch (error) {
            logger.error({ error, instituteId, enquiryId: parsedId.data }, 'Could not delete enquiry');
            res.status(500).json({ success: false, message: 'Unable to delete enquiry' });
        }
    },
    listStaffOptions: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId || !enquirySchema_1.enquiryUuidSchema.safeParse(instituteId).success) {
            res.status(instituteId ? 403 : 401).json({ success: false, message: 'A valid institution session is required' });
            return;
        }
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            const result = await db_1.default.query(`SELECT public.fn_enq_list_staff_options(
          $1::uuid, $2::boolean, $3::uuid[], $4::boolean, $5::uuid[], $6::boolean, $7::uuid[]
        ) AS data`, [
                instituteId,
                scope.isBranchRestricted,
                scope.branchIds,
                scope.isCourseRestricted,
                scope.courseIds,
                scope.isBatchRestricted,
                scope.batchIds,
            ]);
            const rows = result.rows[0]?.data ?? [];
            const parsedQuery = enquirySchema_1.enquiryStaffOptionsQuerySchema.safeParse(req.query ?? {});
            const enquiryIdParam = parsedQuery.success ? (parsedQuery.data.enquiry_id ?? null) : null;
            if (enquiryIdParam) {
                const enqRes = await db_1.default.query(`SELECT public.fn_enq_get_scope_target($1::uuid, $2::uuid) AS data`, [instituteId, enquiryIdParam]);
                const enq = enqRes.rows[0]?.data;
                if (!enq) {
                    res.status(404).json({ success: false, message: 'Enquiry not found' });
                    return;
                }
                const filteredRows = [];
                for (const row of rows) {
                    const check = await canStaffAccessEnquiry(db_1.default, instituteId, row.id, enq.branch_id, enq.course_id, enq.batch_id);
                    if (check.active && check.allowed)
                        filteredRows.push(row);
                }
                res.status(200).json({ success: true, data: filteredRows });
                return;
            }
            res.status(200).json({ success: true, data: rows });
        }
        catch (error) {
            logger.error({ error, instituteId }, 'Could not retrieve staff options');
            res.status(500).json({ success: false, message: 'Unable to retrieve counsellor list' });
        }
    },
    assignStaff: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId || !enquirySchema_1.enquiryUuidSchema.safeParse(instituteId).success) {
            res.status(instituteId ? 403 : 401).json({ success: false, message: 'A valid institution session is required' });
            return;
        }
        const parsedId = enquirySchema_1.enquiryUuidSchema.safeParse(req.params.id);
        if (!parsedId.success) {
            res.status(400).json({ success: false, message: 'Invalid enquiry ID' });
            return;
        }
        const assignedToRaw = req.body?.assigned_to;
        const assignedTo = typeof assignedToRaw === 'string' && enquirySchema_1.enquiryUuidSchema.safeParse(assignedToRaw).success
            ? assignedToRaw
            : null;
        try {
            if (assignedTo) {
                const enqRes = await db_1.default.query(`SELECT public.fn_enq_get_scope_target($1::uuid, $2::uuid) AS data`, [instituteId, parsedId.data]);
                const enqRow = enqRes.rows[0]?.data;
                if (!enqRow) {
                    res.status(404).json({ success: false, message: 'Enquiry not found' });
                    return;
                }
                const staffAccess = await canStaffAccessEnquiry(db_1.default, instituteId, assignedTo, enqRow.branch_id, enqRow.course_id, enqRow.batch_id);
                if (!staffAccess.active) {
                    res.status(400).json({ success: false, message: 'Selected staff member is not active or unavailable' });
                    return;
                }
                if (!staffAccess.allowed) {
                    res.status(403).json({
                        success: false,
                        message: 'Selected staff member does not have access to this enquiry branch, course, or batch.',
                    });
                    return;
                }
            }
            const assignRes = await db_1.default.query(`SELECT public.fn_enq_assign($1::uuid, $2::uuid, $3::uuid) AS data`, [instituteId, parsedId.data, assignedTo]);
            const fetched = assignRes.rows[0]?.data;
            if (!fetched) {
                res.status(404).json({ success: false, message: 'Enquiry not found' });
                return;
            }
            res.status(200).json({ success: true, data: fetched });
        }
        catch (error) {
            logger.error({ error, instituteId }, 'Could not assign counsellor to enquiry');
            res.status(500).json({ success: false, message: 'Unable to assign counsellor' });
        }
    },
    getReports: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId || !enquirySchema_1.enquiryUuidSchema.safeParse(instituteId).success) {
            res.status(instituteId ? 403 : 401).json({ success: false, message: 'A valid institution session is required' });
            return;
        }
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            const reportRes = await db_1.default.query(`SELECT public.fn_enq_get_reports(
          $1::uuid, $2::boolean, $3::uuid[], $4::boolean, $5::uuid[], $6::boolean, $7::uuid[]
        ) AS data`, [
                instituteId,
                scope.isBranchRestricted,
                scope.branchIds,
                scope.isCourseRestricted,
                scope.courseIds,
                scope.isBatchRestricted,
                scope.batchIds,
            ]);
            const payload = reportRes.rows[0]?.data;
            const s = payload?.summary;
            const total = Number(s?.total_enquiries ?? 0);
            const converted = Number(s?.converted_count ?? 0);
            const conversionRate = total > 0 ? Number(((converted / total) * 100).toFixed(1)) : 0;
            res.status(200).json({
                success: true,
                data: {
                    summary: {
                        ...s,
                        conversion_rate: conversionRate,
                    },
                    by_source: (payload?.by_source ?? []).map((r) => ({
                        ...r,
                        conversion_rate: Number(r.total_enquiries) > 0
                            ? Number(((Number(r.converted_enquiries) / Number(r.total_enquiries)) * 100).toFixed(1))
                            : 0,
                    })),
                    by_counsellor: (payload?.by_counsellor ?? []).map((r) => ({
                        ...r,
                        conversion_rate: Number(r.total_assigned) > 0
                            ? Number(((Number(r.converted_count) / Number(r.total_assigned)) * 100).toFixed(1))
                            : 0,
                    })),
                    lost_reasons: payload?.lost_reasons ?? [],
                    reminders: payload?.reminders ?? [],
                },
            });
        }
        catch (error) {
            logger.error({ error, instituteId }, 'Could not generate enquiry reports');
            res.status(500).json({ success: false, message: 'Unable to retrieve enquiry reports' });
        }
    },
};
exports.default = enquiryService;
//# sourceMappingURL=enquiryService.js.map