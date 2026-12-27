"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.batchService = void 0;
const pino_1 = __importDefault(require("pino"));
const zod_1 = require("zod");
const db_1 = __importDefault(require("@src/db/db"));
const batchSchema_1 = require("@src/schemas/batchSchema");
const userScope_1 = require("@src/utils/userScope");
const instituteConfigHelper_1 = require("@src/services/instituteConfigHelper");
const logger = (0, pino_1.default)();
const uuidSchema = zod_1.z.string().uuid();
const getInstituteId = (req) => {
    const user = req.user;
    return typeof user?.institute_id === 'string' ? user.institute_id : null;
};
exports.batchService = {
    list: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId || !uuidSchema.safeParse(instituteId).success) {
            res.status(instituteId ? 403 : 401).json({ success: false, message: 'Valid institution session required' });
            return;
        }
        const { course_id, branch_id, status, search, for_admission } = req.query;
        const isForAdmission = String(for_admission || '').toLowerCase() === 'true';
        let client;
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            const userId = req.user?.id;
            const validUserId = typeof userId === 'string' && uuidSchema.safeParse(userId).success ? userId : null;
            const validBranchId = branch_id && uuidSchema.safeParse(branch_id).success ? String(branch_id) : null;
            if (validBranchId && scope.isBranchRestricted && !scope.branchIds.includes(validBranchId)) {
                res.status(403).json({ success: false, message: 'Permission denied for selected branch.' });
                return;
            }
            const validCourseId = course_id && uuidSchema.safeParse(course_id).success ? String(course_id) : null;
            client = await db_1.default.connect();
            const result = await client.query(`SELECT public.fn_list_batches(
          $1::uuid, $2::uuid, $3::uuid, $4::text, $5::text, $6::boolean, $7::uuid,
          $8::boolean, $9::uuid[], $10::boolean, $11::uuid[]
        ) AS fn_list_batches`, [
                instituteId,
                validCourseId,
                validBranchId,
                typeof status === 'string' ? status : null,
                typeof search === 'string' ? search : null,
                isForAdmission,
                validUserId,
                scope.isBranchRestricted,
                scope.branchIds,
                scope.isBatchRestricted,
                scope.batchIds,
            ]);
            res.json({ success: true, data: result.rows[0]?.fn_list_batches ?? [] });
        }
        catch (err) {
            logger.error({ err }, 'Error listing batches');
            res.status(500).json({ success: false, message: 'Failed to retrieve batches' });
        }
        finally {
            client?.release();
        }
    },
    getById: async (req, res) => {
        const instituteId = getInstituteId(req);
        const { id } = req.params;
        if (!instituteId || !uuidSchema.safeParse(id).success) {
            res.status(400).json({ success: false, message: 'Invalid identifier' });
            return;
        }
        let client;
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            client = await db_1.default.connect();
            const result = await client.query(`SELECT public.fn_get_batch_by_id($1::uuid, $2::uuid, $3::boolean, $4::uuid[], $5::boolean, $6::uuid[]) AS fn_get_batch_by_id`, [instituteId, id, scope.isBranchRestricted, scope.branchIds, scope.isBatchRestricted, scope.batchIds]);
            const batch = result.rows[0]?.fn_get_batch_by_id;
            if (!batch) {
                res.status(404).json({ success: false, message: 'Batch not found' });
                return;
            }
            res.json({ success: true, data: batch });
        }
        catch (err) {
            logger.error({ err }, 'Error getting batch by id');
            res.status(500).json({ success: false, message: 'Failed to retrieve batch details' });
        }
        finally {
            client?.release();
        }
    },
    create: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        const parsed = batchSchema_1.createBatchSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ success: false, message: 'Validation error', errors: parsed.error.issues });
            return;
        }
        let client;
        try {
            const data = parsed.data;
            const scope = (0, userScope_1.getUserScope)(req);
            let resolvedBranchId = data.branch_id || null;
            if (scope.isBranchRestricted) {
                if (scope.branchIds.length === 0) {
                    res.status(403).json({ success: false, message: 'Permission denied: no branch assigned to your account.' });
                    return;
                }
                if (resolvedBranchId && !scope.branchIds.includes(resolvedBranchId)) {
                    res.status(403).json({ success: false, message: 'Permission denied: cannot create batch for another branch.' });
                    return;
                }
                if (!resolvedBranchId) {
                    resolvedBranchId = scope.branchIds[0] || null;
                }
            }
            client = await db_1.default.connect();
            if (!(await (0, userScope_1.canAccessScopedRecord)(client, instituteId, scope, resolvedBranchId, null, { recordCourseId: data.course_id }))) {
                res.status(403).json({ success: false, message: 'Permission denied: cannot create batch for an out-of-scope course or branch.' });
                return;
            }
            const creatorId = req.user?.id;
            const validCreatorId = typeof creatorId === 'string' && uuidSchema.safeParse(creatorId).success ? creatorId : null;
            const result = await client.query(`SELECT public.fn_create_batch(
          $1::uuid, $2::uuid, $3::uuid, $4, $5, $6::date, $7::date, $8, $9, $10::int[],
          $11, $12, $13, $14, $15::uuid, $16::uuid[], $17, $18, $19::uuid, $20::boolean, $21::uuid[]
        ) AS fn_create_batch`, [
                instituteId,
                data.course_id,
                resolvedBranchId,
                data.code || null,
                data.name.trim(),
                data.start_date || null,
                data.end_date || null,
                data.start_time || null,
                data.end_time || null,
                data.days_of_week,
                data.capacity,
                data.admission_open,
                data.classroom || '',
                data.teacher_name || '',
                data.teacher_id || null,
                data.subject_ids || [],
                data.remarks || '',
                data.status.toLowerCase(),
                validCreatorId,
                false,
                [],
            ]);
            const outcome = result.rows[0]?.fn_create_batch;
            if (!outcome?.ok) {
                res.status(outcome?.status || 400).json({ success: false, message: outcome?.message || 'Failed to create batch' });
                return;
            }
            res.status(201).json({ success: true, data: outcome.data, message: 'Batch created successfully' });
        }
        catch (err) {
            logger.error({ err }, 'Error creating batch');
            res.status(500).json({ success: false, message: 'Failed to create batch' });
        }
        finally {
            client?.release();
        }
    },
    update: async (req, res) => {
        const instituteId = getInstituteId(req);
        const { id } = req.params;
        if (!instituteId || !uuidSchema.safeParse(id).success) {
            res.status(400).json({ success: false, message: 'Invalid identifier' });
            return;
        }
        const parsed = batchSchema_1.updateBatchSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ success: false, message: 'Validation error', errors: parsed.error.issues });
            return;
        }
        let client;
        try {
            const data = parsed.data;
            const scope = (0, userScope_1.getUserScope)(req);
            if (scope.isBranchRestricted && data.branch_id && !scope.branchIds.includes(data.branch_id)) {
                res.status(403).json({ success: false, message: 'Permission denied: cannot move batch to another branch.' });
                return;
            }
            client = await db_1.default.connect();
            const existingRes = await client.query(`SELECT public.fn_get_batch_scope_meta($1::uuid, $2::uuid) AS fn_get_batch_scope_meta`, [instituteId, id]);
            const existing = existingRes.rows[0]?.fn_get_batch_scope_meta;
            if (!existing) {
                res.status(404).json({ success: false, message: 'Batch not found' });
                return;
            }
            if (!(await (0, userScope_1.canAccessScopedRecord)(client, instituteId, scope, existing.branch_id, String(id), { recordCourseId: existing.course_id }))) {
                res.status(403).json({ success: false, message: 'Permission denied for this batch.' });
                return;
            }
            if (data.course_id && data.course_id !== existing.course_id) {
                if (!(await (0, userScope_1.canAccessScopedRecord)(client, instituteId, scope, data.branch_id ?? existing.branch_id, String(id), { recordCourseId: data.course_id }))) {
                    res.status(403).json({ success: false, message: 'Permission denied: cannot move batch to an out-of-scope course.' });
                    return;
                }
            }
            const result = await client.query(`SELECT public.fn_update_batch(
          $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5, $6, $7::date, $8::date, $9, $10, $11::int[],
          $12, $13, $14, $15, $16::uuid, $17::uuid[], $18, $19
        ) AS fn_update_batch`, [
                instituteId,
                id,
                data.course_id ?? null,
                data.branch_id ?? null,
                data.code?.trim().toUpperCase() ?? null,
                data.name?.trim() ?? null,
                data.start_date ?? null,
                data.end_date ?? null,
                data.start_time ?? null,
                data.end_time ?? null,
                data.days_of_week ?? null,
                data.capacity ?? null,
                data.admission_open ?? null,
                data.classroom ?? null,
                data.teacher_name ?? null,
                data.teacher_id ?? null,
                data.subject_ids ?? null,
                data.remarks ?? null,
                data.status ? data.status.toLowerCase() : null,
            ]);
            const updated = result.rows[0]?.fn_update_batch;
            if (!updated) {
                res.status(404).json({ success: false, message: 'Batch not found' });
                return;
            }
            res.json({ success: true, data: updated, message: 'Batch updated successfully' });
        }
        catch (err) {
            logger.error({ err }, 'Error updating batch');
            res.status(500).json({ success: false, message: 'Failed to update batch' });
        }
        finally {
            client?.release();
        }
    },
    updateStatus: async (req, res) => {
        const instituteId = getInstituteId(req);
        const { id } = req.params;
        const { status, admission_open } = req.body;
        if (!instituteId || !uuidSchema.safeParse(id).success || !status) {
            res.status(400).json({ success: false, message: 'Invalid parameters' });
            return;
        }
        let client;
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            client = await db_1.default.connect();
            const existingRes = await client.query(`SELECT public.fn_get_batch_scope_meta($1::uuid, $2::uuid) AS fn_get_batch_scope_meta`, [instituteId, id]);
            const existing = existingRes.rows[0]?.fn_get_batch_scope_meta;
            if (!existing) {
                res.status(404).json({ success: false, message: 'Batch not found' });
                return;
            }
            if (!(await (0, userScope_1.canAccessScopedRecord)(client, instituteId, scope, existing.branch_id, String(id), { recordCourseId: existing.course_id }))) {
                res.status(403).json({ success: false, message: 'Permission denied for this batch.' });
                return;
            }
            const result = await client.query(`SELECT public.fn_update_batch_status($1::uuid, $2::uuid, $3, $4::boolean) AS fn_update_batch_status`, [instituteId, id, status.toLowerCase(), admission_open ?? null]);
            const updated = result.rows[0]?.fn_update_batch_status;
            if (!updated) {
                res.status(404).json({ success: false, message: 'Batch not found' });
                return;
            }
            res.json({ success: true, data: updated, message: `Batch status changed to ${status}` });
        }
        catch (err) {
            logger.error({ err }, 'Error updating batch status');
            res.status(500).json({ success: false, message: 'Failed to update batch status' });
        }
        finally {
            client?.release();
        }
    },
    delete: async (req, res) => {
        const instituteId = getInstituteId(req);
        const { id } = req.params;
        if (!instituteId || !uuidSchema.safeParse(id).success) {
            res.status(400).json({ success: false, message: 'Invalid identifier' });
            return;
        }
        let client;
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            client = await db_1.default.connect();
            const existingRes = await client.query(`SELECT public.fn_get_batch_scope_meta($1::uuid, $2::uuid) AS fn_get_batch_scope_meta`, [instituteId, id]);
            const existing = existingRes.rows[0]?.fn_get_batch_scope_meta;
            if (!existing) {
                res.status(404).json({ success: false, message: 'Batch not found' });
                return;
            }
            if (!(await (0, userScope_1.canAccessScopedRecord)(client, instituteId, scope, existing.branch_id, String(id), { recordCourseId: existing.course_id }))) {
                res.status(403).json({ success: false, message: 'Permission denied for this batch.' });
                return;
            }
            const result = await client.query(`SELECT public.fn_delete_batch($1::uuid, $2::uuid) AS fn_delete_batch`, [instituteId, id]);
            const outcome = result.rows[0]?.fn_delete_batch;
            if (!outcome?.ok) {
                res.status(outcome?.status || 400).json({ success: false, message: outcome?.message || 'Failed to delete batch' });
                return;
            }
            res.json({ success: true, message: outcome.message || 'Batch deleted successfully' });
        }
        catch (err) {
            logger.error({ err }, 'Error deleting batch');
            res.status(500).json({ success: false, message: 'Failed to delete batch' });
        }
        finally {
            client?.release();
        }
    },
    listStudents: async (req, res) => {
        const instituteId = getInstituteId(req);
        const { id: batchId } = req.params;
        if (!instituteId || !uuidSchema.safeParse(batchId).success) {
            res.status(400).json({ success: false, message: 'Invalid identifier' });
            return;
        }
        let client;
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            client = await db_1.default.connect();
            const result = await client.query(`SELECT public.fn_list_batch_students($1::uuid, $2::uuid, $3::boolean, $4::uuid[], $5::boolean, $6::uuid[]) AS fn_list_batch_students`, [instituteId, batchId, scope.isBranchRestricted, scope.branchIds, scope.isBatchRestricted, scope.batchIds]);
            res.json({ success: true, data: result.rows[0]?.fn_list_batch_students ?? [] });
        }
        catch (err) {
            logger.error({ err }, 'Error listing batch students');
            res.status(500).json({ success: false, message: 'Failed to retrieve enrolled students' });
        }
        finally {
            client?.release();
        }
    },
    enrollStudent: async (req, res) => {
        const instituteId = getInstituteId(req);
        const { id: batchId } = req.params;
        if (!instituteId || !uuidSchema.safeParse(batchId).success) {
            res.status(400).json({ success: false, message: 'Invalid batch identifier' });
            return;
        }
        const parsed = batchSchema_1.enrollStudentSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ success: false, message: 'Validation error', errors: parsed.error.issues });
            return;
        }
        let client;
        try {
            client = await db_1.default.connect();
            await client.query('BEGIN');
            const { student_name, roll_number, student_email, student_phone, enquiry_id, application_id } = parsed.data;
            const scope = (0, userScope_1.getUserScope)(req);
            const metaRes = await client.query(`SELECT public.fn_get_batch_scope_meta($1::uuid, $2::uuid) AS fn_get_batch_scope_meta`, [instituteId, batchId]);
            const meta = metaRes.rows[0]?.fn_get_batch_scope_meta;
            if (!meta) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Batch not found' });
                return;
            }
            const instituteConfig = await (0, instituteConfigHelper_1.getInstituteConfig)(client, instituteId);
            const defaultSubjectIds = meta.course_id
                ? await (0, instituteConfigHelper_1.getDefaultEnrollmentSubjectIds)(client, instituteId, meta.course_id, String(batchId))
                : [];
            const result = await client.query(`SELECT public.fn_enroll_student_in_batch(
          $1::uuid, $2::uuid, $3, $4, $5, $6, $7::uuid, $8::uuid, $9::boolean, $10::uuid[],
          $11::boolean, $12::uuid[], $13::boolean, $14::uuid[], $15::boolean, $16::uuid[]
        ) AS fn_enroll_student_in_batch`, [
                instituteId,
                batchId,
                student_name.trim(),
                roll_number || '',
                student_email || null,
                student_phone || '',
                enquiry_id || null,
                application_id || null,
                instituteConfig.class_course_settings.enable_multi_course_enrollment,
                defaultSubjectIds,
                scope.isBranchRestricted,
                scope.branchIds,
                scope.isCourseRestricted,
                scope.courseIds,
                scope.isBatchRestricted,
                scope.batchIds,
            ]);
            const outcome = result.rows[0]?.fn_enroll_student_in_batch;
            if (!outcome?.ok) {
                await client.query('ROLLBACK');
                res.status(outcome?.status || 400).json({ success: false, message: outcome?.message || 'Failed to enroll student' });
                return;
            }
            await client.query('COMMIT');
            res.status(201).json({ success: true, data: outcome.data, message: outcome.message });
        }
        catch (err) {
            await client?.query('ROLLBACK').catch(() => undefined);
            logger.error({ err }, 'Error enrolling student');
            res.status(500).json({ success: false, message: 'Failed to enroll student' });
        }
        finally {
            client?.release();
        }
    },
    transferStudent: async (req, res) => {
        const instituteId = getInstituteId(req);
        const { id: sourceBatchId } = req.params;
        if (!instituteId || !uuidSchema.safeParse(sourceBatchId).success) {
            res.status(400).json({ success: false, message: 'Invalid batch identifier' });
            return;
        }
        const parsed = batchSchema_1.transferStudentSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ success: false, message: 'Validation error', errors: parsed.error.issues });
            return;
        }
        let client;
        try {
            client = await db_1.default.connect();
            await client.query('BEGIN');
            const { student_id, target_batch_id, transfer_reason } = parsed.data;
            const scope = (0, userScope_1.getUserScope)(req);
            const result = await client.query(`SELECT public.fn_transfer_student_between_batches(
          $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5, $6::boolean, $7::uuid[], $8::boolean, $9::uuid[], $10::boolean, $11::uuid[]
        ) AS fn_transfer_student_between_batches`, [
                instituteId,
                sourceBatchId,
                student_id,
                target_batch_id,
                transfer_reason,
                scope.isBranchRestricted,
                scope.branchIds,
                scope.isCourseRestricted,
                scope.courseIds,
                scope.isBatchRestricted,
                scope.batchIds,
            ]);
            const outcome = result.rows[0]?.fn_transfer_student_between_batches;
            if (!outcome?.ok) {
                await client.query('ROLLBACK');
                res.status(outcome?.status || 400).json({ success: false, message: outcome?.message || 'Failed to transfer student' });
                return;
            }
            await client.query('COMMIT');
            res.json({ success: true, data: outcome.data, message: outcome.message });
        }
        catch (err) {
            await client?.query('ROLLBACK').catch(() => undefined);
            logger.error({ err }, 'Error transferring student');
            res.status(500).json({ success: false, message: 'Failed to transfer student' });
        }
        finally {
            client?.release();
        }
    },
    getUtilizationReport: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        let client;
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            client = await db_1.default.connect();
            const result = await client.query(`SELECT public.fn_get_batch_utilization_report(
          $1::uuid, $2::boolean, $3::uuid[], $4::boolean, $5::uuid[], $6::boolean, $7::uuid[]
        ) AS fn_get_batch_utilization_report`, [
                instituteId,
                scope.isBranchRestricted,
                scope.branchIds,
                scope.isBatchRestricted,
                scope.batchIds,
                scope.isCourseRestricted,
                scope.courseIds,
            ]);
            res.json({ success: true, data: result.rows[0]?.fn_get_batch_utilization_report ?? {} });
        }
        catch (err) {
            logger.error({ err }, 'Error calculating utilization reports');
            res.status(500).json({ success: false, message: 'Failed to generate utilization report' });
        }
        finally {
            client?.release();
        }
    },
    listAllStudents: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        let client;
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            client = await db_1.default.connect();
            const result = await client.query(`SELECT public.fn_list_all_batch_students($1::uuid, $2::boolean, $3::uuid[], $4::boolean, $5::uuid[]) AS fn_list_all_batch_students`, [instituteId, scope.isBranchRestricted, scope.branchIds, scope.isBatchRestricted, scope.batchIds]);
            res.json({ success: true, data: result.rows[0]?.fn_list_all_batch_students ?? [] });
        }
        catch (err) {
            logger.error({ err }, 'Error fetching institute all students');
            res.status(500).json({ success: false, message: 'Failed to retrieve students' });
        }
        finally {
            client?.release();
        }
    },
    getEligibleStudentsForEnrollment: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        let client;
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            const parsedCourseFilter = typeof req.query.course_id === 'string' && uuidSchema.safeParse(req.query.course_id).success
                ? req.query.course_id
                : null;
            const parsedBatchFilter = typeof req.query.batch_id === 'string' && uuidSchema.safeParse(req.query.batch_id).success
                ? req.query.batch_id
                : null;
            client = await db_1.default.connect();
            const result = await client.query(`SELECT public.fn_get_eligible_students_for_enrollment(
          $1::uuid, $2::uuid, $3::uuid, $4::boolean, $5::uuid[], $6::boolean, $7::uuid[]
        ) AS fn_get_eligible_students_for_enrollment`, [
                instituteId,
                parsedCourseFilter,
                parsedBatchFilter,
                scope.isBranchRestricted,
                scope.branchIds,
                scope.isBatchRestricted,
                scope.batchIds,
            ]);
            res.json({
                success: true,
                data: result.rows[0]?.fn_get_eligible_students_for_enrollment ?? { applications: [], enquiries: [] },
            });
        }
        catch (err) {
            logger.error({ err }, 'Error fetching eligible students for enrollment');
            res.status(500).json({ success: false, message: 'Failed to retrieve eligible students' });
        }
        finally {
            client?.release();
        }
    },
};
exports.default = exports.batchService;
//# sourceMappingURL=batchService.js.map