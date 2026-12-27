"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const pino_1 = __importDefault(require("pino"));
const zod_1 = require("zod");
const db_1 = __importDefault(require("@src/db/db"));
const userScope_1 = require("@src/utils/userScope");
const assignmentSchema_1 = require("@src/schemas/assignmentSchema");
const logger = (0, pino_1.default)();
const uuidSchema = zod_1.z.string().uuid();
const maxAttachmentBytes = 5 * 1024 * 1024;
const maxTotalAttachmentBytes = 8 * 1024 * 1024;
const allowedMimeTypes = new Set([
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'image/jpeg',
    'image/png',
    'text/plain',
]);
class AssignmentRequestError extends Error {
    status;
    constructor(status, message) {
        super(message);
        this.status = status;
        this.name = 'AssignmentRequestError';
    }
}
const getStaffContext = (req) => {
    const user = req.user;
    if (user?.user_type === 'student' || String(user?.role_name || '').toLowerCase() === 'student') {
        throw new AssignmentRequestError(403, 'Staff access is required');
    }
    if (typeof user?.institute_id !== 'string' || !uuidSchema.safeParse(user.institute_id).success) {
        throw new AssignmentRequestError(user?.institute_id ? 403 : 401, 'A valid institute session is required');
    }
    const scope = (0, userScope_1.getUserScope)(req);
    if ((user?.branch_access_scope === 'assigned_branches' && scope.branchIds.length === 0) ||
        (user?.batch_access_scope === 'assigned_batches' && scope.batchIds.length === 0)) {
        throw new AssignmentRequestError(403, 'Staff assignment scope is not configured');
    }
    return {
        instituteId: user.institute_id,
        userId: typeof user.id === 'string' && uuidSchema.safeParse(user.id).success ? user.id : null,
        scope,
    };
};
const getStudentContext = (req) => {
    const user = req.user;
    const applicantId = typeof user?.applicant_id === 'string' ? user.applicant_id : user?.id;
    if ((user?.user_type !== 'student' && user?.role_name !== 'student') ||
        typeof applicantId !== 'string' ||
        !uuidSchema.safeParse(applicantId).success ||
        typeof user?.institute_id !== 'string' ||
        !uuidSchema.safeParse(user.institute_id).success) {
        return null;
    }
    return { applicantId, instituteId: user.institute_id };
};
const parseAttachments = (files) => {
    let totalBytes = 0;
    return files.map((file) => {
        const mimeType = file.mime_type.toLowerCase();
        if (!allowedMimeTypes.has(mimeType)) {
            throw new AssignmentRequestError(400, `Unsupported attachment type: ${mimeType}`);
        }
        const base64 = file.content_base64.replace(/^data:[^;]+;base64,/i, '');
        if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(base64)) {
            throw new AssignmentRequestError(400, 'An attachment is not valid base64 data');
        }
        const content = Buffer.from(base64, 'base64');
        if (!content.length || content.length > maxAttachmentBytes) {
            throw new AssignmentRequestError(400, 'Each attachment must be between 1 byte and 5 MB');
        }
        totalBytes += content.length;
        if (totalBytes > maxTotalAttachmentBytes) {
            throw new AssignmentRequestError(400, 'The total attachment size cannot exceed 8 MB');
        }
        const fileName = file.file_name.split(/[\\/]/).pop()?.replace(/[\r\n"]/g, '_').slice(0, 255) || '';
        if (!fileName)
            throw new AssignmentRequestError(400, 'An attachment file name is required');
        return { fileName, mimeType, content };
    });
};
const insertAttachments = async (client, instituteId, assignmentId, submissionId, uploadedBy, files) => {
    for (const file of files) {
        await client.query(`SELECT public.fn_insert_assignment_file($1::uuid, $2::uuid, $3::uuid, $4, $5, $6, $7)`, [instituteId, assignmentId, submissionId, uploadedBy, file.fileName, file.mimeType, file.content]);
    }
};
const respondWithError = (res, error, logMessage, context) => {
    logger.error({ error, ...context }, logMessage);
    if (error instanceof AssignmentRequestError) {
        res.status(error.status).json({ success: false, message: error.message });
        return;
    }
    res.status(500).json({ success: false, message: 'Unable to process assignment request' });
};
const parseId = (value, label) => {
    const parsed = assignmentSchema_1.assignmentIdSchema.safeParse(value);
    if (!parsed.success)
        throw new AssignmentRequestError(400, `Invalid ${label}`);
    return parsed.data;
};
const assertAssignmentScope = async (client, instituteId, assignmentId, scope) => {
    const result = await client.query(`SELECT public.fn_assert_assignment_scope(
      $1::uuid, $2::uuid, $3::boolean, $4::uuid[], $5::boolean, $6::uuid[], $7::boolean, $8::uuid[]
    ) AS fn_assert_assignment_scope`, [
        instituteId,
        assignmentId,
        scope.isBranchRestricted,
        scope.branchIds,
        scope.isBatchRestricted,
        scope.batchIds,
        scope.isCourseRestricted,
        scope.courseIds,
    ]);
    const row = result.rows[0]?.fn_assert_assignment_scope;
    if (!row)
        throw new AssignmentRequestError(404, 'Assignment not found');
    return row;
};
const assertAssignmentCanBeChanged = (assignment, scope) => {
    const targetBranchId = assignment.branch_id || assignment.batch_branch_id;
    if (scope.isCourseRestricted && !scope.courseIds.includes(assignment.course_id)) {
        throw new AssignmentRequestError(403, 'You cannot change an assignment outside your assigned courses');
    }
    if (scope.isBranchRestricted && (!targetBranchId || !scope.branchIds.includes(targetBranchId))) {
        throw new AssignmentRequestError(403, 'You cannot change an assignment outside your assigned branch');
    }
    if (scope.isBatchRestricted && (!assignment.batch_id || !scope.batchIds.includes(assignment.batch_id))) {
        throw new AssignmentRequestError(403, 'You cannot change an assignment outside your assigned batches');
    }
};
const validateTarget = async (client, instituteId, courseId, subjectId, branchId, batchId, scope) => {
    if (scope.isCourseRestricted && !scope.courseIds.includes(courseId)) {
        throw new AssignmentRequestError(403, 'Choose a course assigned to your staff account');
    }
    if (scope.isBatchRestricted && (!batchId || !scope.batchIds.includes(batchId))) {
        throw new AssignmentRequestError(403, 'Choose a batch assigned to your staff account');
    }
    if (branchId && scope.isBranchRestricted && !scope.branchIds.includes(branchId)) {
        throw new AssignmentRequestError(403, 'Choose a branch assigned to your staff account');
    }
    const res = await client.query(`SELECT public.fn_validate_assignment_target($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6::boolean, $7::uuid[]) AS fn_validate_assignment_target`, [instituteId, courseId, subjectId, branchId, batchId, scope.isBranchRestricted, scope.branchIds]);
    const outcome = res.rows[0]?.fn_validate_assignment_target;
    if (!outcome?.ok) {
        throw new AssignmentRequestError(outcome?.status || 400, outcome?.message || 'Invalid target selection');
    }
    if (scope.isBranchRestricted && !branchId) {
        throw new AssignmentRequestError(403, 'Choose an assigned branch before creating an assignment');
    }
};
const downloadFile = (res, file) => {
    const safeName = file.file_name.replace(/[\r\n"]/g, '_');
    res.setHeader('Content-Type', file.mime_type);
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(file.content);
};
const assignmentService = {
    options: async (req, res) => {
        let client;
        try {
            const { instituteId, scope } = getStaffContext(req);
            client = await db_1.default.connect();
            const result = await client.query(`SELECT public.fn_get_assignment_options($1::uuid, $2::boolean, $3::uuid[], $4::boolean, $5::uuid[], $6::boolean, $7::uuid[]) AS fn_get_assignment_options`, [
                instituteId,
                scope.isCourseRestricted,
                scope.courseIds,
                scope.isBranchRestricted,
                scope.branchIds,
                scope.isBatchRestricted,
                scope.batchIds,
            ]);
            res.json({ success: true, data: result.rows[0]?.fn_get_assignment_options ?? {} });
        }
        catch (error) {
            respondWithError(res, error, 'Could not load assignment options');
        }
        finally {
            client?.release();
        }
    },
    list: async (req, res) => {
        let client;
        try {
            const { instituteId, scope } = getStaffContext(req);
            client = await db_1.default.connect();
            const result = await client.query(`SELECT public.fn_list_assignments($1::uuid, $2::boolean, $3::uuid[], $4::boolean, $5::uuid[], $6::boolean, $7::uuid[]) AS fn_list_assignments`, [
                instituteId,
                scope.isBranchRestricted,
                scope.branchIds,
                scope.isBatchRestricted,
                scope.batchIds,
                scope.isCourseRestricted,
                scope.courseIds,
            ]);
            res.json({ success: true, data: result.rows[0]?.fn_list_assignments ?? [] });
        }
        catch (error) {
            respondWithError(res, error, 'Could not load assignments');
        }
        finally {
            client?.release();
        }
    },
    create: async (req, res) => {
        const parsed = assignmentSchema_1.assignmentInputSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ success: false, message: parsed.error?.issues[0]?.message || 'Invalid assignment details' });
            return;
        }
        let client;
        try {
            const files = parseAttachments(parsed.data.attachments);
            const { instituteId, userId, scope } = getStaffContext(req);
            client = await db_1.default.connect();
            await validateTarget(client, instituteId, parsed.data.course_id, parsed.data.subject_id, parsed.data.branch_id, parsed.data.batch_id, scope);
            await client.query('BEGIN');
            const result = await client.query(`SELECT public.fn_create_assignment(
          $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6::uuid, $7, $8, $9, $10::timestamptz, $11, $12
        ) AS id`, [
                instituteId,
                parsed.data.course_id,
                parsed.data.subject_id,
                parsed.data.branch_id,
                parsed.data.batch_id,
                userId,
                parsed.data.title,
                parsed.data.description,
                parsed.data.question,
                parsed.data.due_at,
                parsed.data.max_score,
                parsed.data.status,
            ]);
            const createdId = result.rows[0].id;
            await insertAttachments(client, instituteId, createdId, null, 'staff', files);
            await client.query('COMMIT');
            res.status(201).json({ success: true, data: { id: createdId } });
        }
        catch (error) {
            await client?.query('ROLLBACK').catch((rollbackError) => logger.error({ rollbackError }, 'Could not roll back assignment creation'));
            respondWithError(res, error, 'Could not create assignment');
        }
        finally {
            client?.release();
        }
    },
    update: async (req, res) => {
        const id = assignmentSchema_1.assignmentIdSchema.safeParse(req.params.id);
        const parsed = assignmentSchema_1.assignmentInputSchema.safeParse(req.body);
        if (!id.success) {
            res.status(400).json({ success: false, message: 'Invalid assignment id' });
            return;
        }
        if (!parsed.success) {
            res.status(400).json({ success: false, message: parsed.error?.issues[0]?.message || 'Invalid assignment details' });
            return;
        }
        let client;
        try {
            const files = parseAttachments(parsed.data.attachments);
            const { instituteId, scope } = getStaffContext(req);
            client = await db_1.default.connect();
            const target = await assertAssignmentScope(client, instituteId, id.data, scope);
            assertAssignmentCanBeChanged(target, scope);
            await validateTarget(client, instituteId, parsed.data.course_id, parsed.data.subject_id, parsed.data.branch_id, parsed.data.batch_id, scope);
            await client.query('BEGIN');
            const newBytes = files.reduce((total, file) => total + file.content.length, 0);
            const updateRes = await client.query(`SELECT public.fn_update_assignment(
          $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6::uuid,
          $7, $8, $9, $10::timestamptz, $11, $12, $13, $14
        ) AS fn_update_assignment`, [
                instituteId,
                id.data,
                parsed.data.course_id,
                parsed.data.subject_id,
                parsed.data.branch_id,
                parsed.data.batch_id,
                parsed.data.title,
                parsed.data.description,
                parsed.data.question,
                parsed.data.due_at,
                parsed.data.max_score,
                parsed.data.status,
                files.length,
                newBytes,
            ]);
            const outcome = updateRes.rows[0]?.fn_update_assignment;
            if (!outcome?.ok) {
                throw new AssignmentRequestError(outcome?.status || 400, outcome?.message || 'Could not update assignment');
            }
            await insertAttachments(client, instituteId, id.data, null, 'staff', files);
            await client.query('COMMIT');
            res.json({ success: true, message: 'Assignment updated successfully' });
        }
        catch (error) {
            await client?.query('ROLLBACK').catch((rollbackError) => logger.error({ rollbackError }, 'Could not roll back assignment update'));
            respondWithError(res, error, 'Could not update assignment', { assignmentId: id.data });
        }
        finally {
            client?.release();
        }
    },
    publish: async (req, res) => {
        let client;
        try {
            const { instituteId, scope } = getStaffContext(req);
            const id = parseId(req.params.id, 'assignment id');
            client = await db_1.default.connect();
            const target = await assertAssignmentScope(client, instituteId, id, scope);
            assertAssignmentCanBeChanged(target, scope);
            const result = await client.query(`SELECT public.fn_update_assignment_status($1::uuid, $2::uuid, 'active') AS fn_update_assignment_status`, [instituteId, id]);
            if (!result.rows[0]?.fn_update_assignment_status)
                throw new AssignmentRequestError(404, 'Assignment not found');
            res.json({ success: true, message: 'Assignment published successfully' });
        }
        catch (error) {
            respondWithError(res, error, 'Could not publish assignment');
        }
        finally {
            client?.release();
        }
    },
    updateStatus: async (req, res) => {
        const id = assignmentSchema_1.assignmentIdSchema.safeParse(req.params.id);
        const parsed = assignmentSchema_1.assignmentStatusSchema.safeParse(req.body);
        if (!id.success || !parsed.success) {
            res.status(400).json({
                success: false,
                message: !id.success ? 'Invalid assignment id' : parsed.error?.issues[0]?.message || 'Invalid status',
            });
            return;
        }
        let client;
        try {
            const { instituteId, scope } = getStaffContext(req);
            client = await db_1.default.connect();
            const target = await assertAssignmentScope(client, instituteId, id.data, scope);
            assertAssignmentCanBeChanged(target, scope);
            const result = await client.query(`SELECT public.fn_update_assignment_status($1::uuid, $2::uuid, $3) AS fn_update_assignment_status`, [instituteId, id.data, parsed.data.status]);
            if (!result.rows[0]?.fn_update_assignment_status)
                throw new AssignmentRequestError(404, 'Assignment not found');
            res.json({ success: true, message: 'Assignment status updated' });
        }
        catch (error) {
            respondWithError(res, error, 'Could not update assignment status', { assignmentId: id.data });
        }
        finally {
            client?.release();
        }
    },
    remove: async (req, res) => {
        let client;
        try {
            const { instituteId, scope } = getStaffContext(req);
            const id = parseId(req.params.id, 'assignment id');
            client = await db_1.default.connect();
            const target = await assertAssignmentScope(client, instituteId, id, scope);
            assertAssignmentCanBeChanged(target, scope);
            const result = await client.query(`SELECT public.fn_delete_assignment($1::uuid, $2::uuid) AS fn_delete_assignment`, [instituteId, id]);
            if (!result.rows[0]?.fn_delete_assignment)
                throw new AssignmentRequestError(404, 'Assignment not found');
            res.json({ success: true, message: 'Assignment deleted successfully' });
        }
        catch (error) {
            respondWithError(res, error, 'Could not delete assignment');
        }
        finally {
            client?.release();
        }
    },
    listSubmissions: async (req, res) => {
        let client;
        try {
            const { instituteId, scope } = getStaffContext(req);
            const assignmentId = parseId(req.params.id, 'assignment id');
            client = await db_1.default.connect();
            await assertAssignmentScope(client, instituteId, assignmentId, scope);
            const result = await client.query(`SELECT public.fn_list_assignment_submissions(
          $1::uuid, $2::uuid, $3::boolean, $4::uuid[], $5::boolean, $6::uuid[], $7::boolean, $8::uuid[]
        ) AS fn_list_assignment_submissions`, [
                instituteId,
                assignmentId,
                scope.isBranchRestricted,
                scope.branchIds,
                scope.isBatchRestricted,
                scope.batchIds,
                scope.isCourseRestricted,
                scope.courseIds,
            ]);
            res.json({ success: true, data: result.rows[0]?.fn_list_assignment_submissions ?? [] });
        }
        catch (error) {
            respondWithError(res, error, 'Could not load assignment submissions');
        }
        finally {
            client?.release();
        }
    },
    gradeSubmission: async (req, res) => {
        const grade = assignmentSchema_1.assignmentGradeSchema.safeParse(req.body);
        const assignmentId = assignmentSchema_1.assignmentIdSchema.safeParse(req.params.id);
        const submissionId = assignmentSchema_1.assignmentIdSchema.safeParse(req.params.submissionId);
        if (!grade.success || !assignmentId.success || !submissionId.success) {
            res.status(400).json({
                success: false,
                message: !grade.success ? grade.error.issues[0]?.message || 'Invalid grade' : 'Invalid assignment or submission id',
            });
            return;
        }
        let client;
        try {
            const { instituteId, userId, scope } = getStaffContext(req);
            client = await db_1.default.connect();
            await assertAssignmentScope(client, instituteId, assignmentId.data, scope);
            const result = await client.query(`SELECT public.fn_grade_assignment_submission(
          $1::uuid, $2::uuid, $3::uuid, $4, $5, $6::uuid,
          $7::boolean, $8::uuid[], $9::boolean, $10::uuid[], $11::boolean, $12::uuid[]
        ) AS fn_grade_assignment_submission`, [
                instituteId,
                assignmentId.data,
                submissionId.data,
                grade.data.score,
                grade.data.feedback,
                userId,
                scope.isBranchRestricted,
                scope.branchIds,
                scope.isBatchRestricted,
                scope.batchIds,
                scope.isCourseRestricted,
                scope.courseIds,
            ]);
            if (!result.rows[0]?.fn_grade_assignment_submission) {
                throw new AssignmentRequestError(400, 'Grade exceeds the maximum score or submission was not found');
            }
            res.json({ success: true, message: 'Grade and feedback saved' });
        }
        catch (error) {
            respondWithError(res, error, 'Could not save assignment grade', { assignmentId: assignmentId.data });
        }
        finally {
            client?.release();
        }
    },
    downloadStaffFile: async (req, res) => {
        let client;
        try {
            const { instituteId, scope } = getStaffContext(req);
            const assignmentId = parseId(req.params.id, 'assignment id');
            const fileId = parseId(req.params.fileId, 'file id');
            client = await db_1.default.connect();
            await assertAssignmentScope(client, instituteId, assignmentId, scope);
            const result = await client.query(`SELECT * FROM public.fn_get_staff_assignment_file(
          $1::uuid, $2::uuid, $3::uuid, $4::boolean, $5::uuid[], $6::boolean, $7::uuid[], $8::boolean, $9::uuid[]
        )`, [
                instituteId,
                assignmentId,
                fileId,
                scope.isBranchRestricted,
                scope.branchIds,
                scope.isBatchRestricted,
                scope.batchIds,
                scope.isCourseRestricted,
                scope.courseIds,
            ]);
            if (!result.rows[0])
                throw new AssignmentRequestError(404, 'Assignment file not found');
            downloadFile(res, result.rows[0]);
        }
        catch (error) {
            respondWithError(res, error, 'Could not download assignment file');
        }
        finally {
            client?.release();
        }
    },
    studentList: async (req, res) => {
        const identity = getStudentContext(req);
        if (!identity) {
            res.status(403).json({ success: false, message: 'A student session is required' });
            return;
        }
        let client;
        try {
            client = await db_1.default.connect();
            const result = await client.query(`SELECT public.fn_list_student_assignments($1::uuid, $2::uuid) AS fn_list_student_assignments`, [identity.instituteId, identity.applicantId]);
            res.json({ success: true, data: result.rows[0]?.fn_list_student_assignments ?? [] });
        }
        catch (error) {
            respondWithError(res, error, 'Could not load student assignments', { applicantId: identity.applicantId });
        }
        finally {
            client?.release();
        }
    },
    studentSaveDraft: async (req, res) => {
        const identity = getStudentContext(req);
        if (!identity) {
            res.status(403).json({ success: false, message: 'A student session is required' });
            return;
        }
        const assignmentId = assignmentSchema_1.assignmentIdSchema.safeParse(req.params.id);
        const parsed = assignmentSchema_1.studentAssignmentDraftSchema.safeParse(req.body);
        if (!assignmentId.success) {
            res.status(400).json({ success: false, message: 'Invalid assignment id' });
            return;
        }
        if (!parsed.success) {
            res.status(400).json({
                success: false,
                message: parsed.error.issues[0]?.message || 'Invalid assignment draft',
            });
            return;
        }
        let client;
        try {
            const files = parseAttachments(parsed.data.attachments);
            client = await db_1.default.connect();
            await client.query('BEGIN');
            const upsertRes = await client.query(`SELECT public.fn_upsert_student_assignment_submission($1::uuid, $2::uuid, $3::uuid, $4, 'draft', $5) AS fn_upsert_student_assignment_submission`, [identity.instituteId, assignmentId.data, identity.applicantId, parsed.data.answer, files.length]);
            const outcome = upsertRes.rows[0]?.fn_upsert_student_assignment_submission;
            if (!outcome?.ok || !outcome.id) {
                throw new AssignmentRequestError(outcome?.status || 400, outcome?.message || 'Could not save assignment draft');
            }
            if (files.length > 0) {
                await insertAttachments(client, identity.instituteId, assignmentId.data, outcome.id, 'student', files);
            }
            await client.query('COMMIT');
            res.json({ success: true, message: 'Assignment draft saved' });
        }
        catch (error) {
            await client?.query('ROLLBACK').catch((rollbackError) => logger.error({ rollbackError }, 'Could not roll back assignment draft'));
            respondWithError(res, error, 'Could not save assignment draft', {
                applicantId: identity.applicantId,
                assignmentId: assignmentId.data,
            });
        }
        finally {
            client?.release();
        }
    },
    studentSubmit: async (req, res) => {
        const identity = getStudentContext(req);
        if (!identity) {
            res.status(403).json({ success: false, message: 'A student session is required' });
            return;
        }
        const assignmentId = assignmentSchema_1.assignmentIdSchema.safeParse(req.params.id);
        const parsed = assignmentSchema_1.studentSubmissionSchema.safeParse(req.body);
        if (!assignmentId.success) {
            res.status(400).json({ success: false, message: 'Invalid assignment id' });
            return;
        }
        if (!parsed.success) {
            res.status(400).json({
                success: false,
                message: parsed.error?.issues[0]?.message || 'Invalid submission',
            });
            return;
        }
        let client;
        try {
            const files = parseAttachments(parsed.data.attachments);
            client = await db_1.default.connect();
            await client.query('BEGIN');
            const upsertRes = await client.query(`SELECT public.fn_upsert_student_assignment_submission($1::uuid, $2::uuid, $3::uuid, $4, 'submitted', $5) AS fn_upsert_student_assignment_submission`, [identity.instituteId, assignmentId.data, identity.applicantId, parsed.data.answer, files.length]);
            const outcome = upsertRes.rows[0]?.fn_upsert_student_assignment_submission;
            if (!outcome?.ok || !outcome.id) {
                throw new AssignmentRequestError(outcome?.status || 400, outcome?.message || 'Could not submit assignment');
            }
            if (files.length > 0) {
                await insertAttachments(client, identity.instituteId, assignmentId.data, outcome.id, 'student', files);
            }
            await client.query('COMMIT');
            res.status(200).json({ success: true, message: 'Assignment submitted successfully' });
        }
        catch (error) {
            await client?.query('ROLLBACK').catch((rollbackError) => logger.error({ rollbackError }, 'Could not roll back assignment submission'));
            respondWithError(res, error, 'Could not submit assignment', {
                applicantId: identity.applicantId,
                assignmentId: assignmentId.data,
            });
        }
        finally {
            client?.release();
        }
    },
    downloadStudentFile: async (req, res) => {
        const identity = getStudentContext(req);
        if (!identity) {
            res.status(403).json({ success: false, message: 'A student session is required' });
            return;
        }
        let client;
        try {
            const assignmentId = parseId(req.params.id, 'assignment id');
            const fileId = parseId(req.params.fileId, 'file id');
            client = await db_1.default.connect();
            const result = await client.query(`SELECT * FROM public.fn_get_student_assignment_file($1::uuid, $2::uuid, $3::uuid, $4::uuid)`, [identity.instituteId, assignmentId, fileId, identity.applicantId]);
            if (!result.rows[0])
                throw new AssignmentRequestError(404, 'Assignment file not found');
            downloadFile(res, result.rows[0]);
        }
        catch (error) {
            respondWithError(res, error, 'Could not download student assignment file', { applicantId: identity.applicantId });
        }
        finally {
            client?.release();
        }
    },
};
exports.default = assignmentService;
//# sourceMappingURL=assignmentService.js.map