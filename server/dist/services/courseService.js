"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.courseService = exports.normalizeStatusForDb = exports.normalizeDurationUnitForDb = exports.normalizeModeForDb = exports.normalizeFeeComponentType = void 0;
const pino_1 = __importDefault(require("pino"));
const zod_1 = require("zod");
const db_1 = __importDefault(require("@src/db/db"));
const courseSchema_1 = require("@src/schemas/courseSchema");
const userScope_1 = require("@src/utils/userScope");
const logger = (0, pino_1.default)();
const uuidSchema = zod_1.z.string().uuid();
const getInstituteId = (req) => {
    const user = req.user;
    return typeof user?.institute_id === 'string' ? user.institute_id : null;
};
const VALID_FEE_COMPONENT_TYPES = [
    'registration',
    'admission',
    'tuition',
    'exam',
    'hostel',
    'transport',
    'material',
    'other',
];
const normalizeFeeComponentType = (type) => {
    if (!type)
        return 'tuition';
    const lower = type.trim().toLowerCase();
    if (VALID_FEE_COMPONENT_TYPES.includes(lower))
        return lower;
    if (lower === 'tuition fee' || lower === 'tuition')
        return 'tuition';
    if (lower === 'registration fee' || lower === 'registration')
        return 'registration';
    if (lower === 'admission fee' || lower === 'admission')
        return 'admission';
    if (lower === 'examination fee' || lower === 'exam fee' || lower === 'exam')
        return 'exam';
    if (lower === 'hostel fee' || lower === 'hostel')
        return 'hostel';
    if (lower === 'transport fee' || lower === 'transport')
        return 'transport';
    if (lower === 'lab / books / material' || lower === 'material' || lower === 'lab' || lower === 'library')
        return 'material';
    if (lower === 'other / misc fee' || lower === 'other')
        return 'other';
    const slug = lower.replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 60);
    return slug || 'other';
};
exports.normalizeFeeComponentType = normalizeFeeComponentType;
const normalizeModeForDb = (mode) => {
    if (!mode)
        return 'offline';
    const lower = mode.trim().toLowerCase();
    if (lower.includes('online'))
        return 'online';
    if (lower.includes('hybrid'))
        return 'hybrid';
    return 'offline';
};
exports.normalizeModeForDb = normalizeModeForDb;
const normalizeDurationUnitForDb = (unit) => {
    if (!unit)
        return 'months';
    const lower = unit.trim().toLowerCase();
    if (lower.startsWith('day'))
        return 'days';
    if (lower.startsWith('week'))
        return 'weeks';
    if (lower.startsWith('year'))
        return 'years';
    return 'months';
};
exports.normalizeDurationUnitForDb = normalizeDurationUnitForDb;
const normalizeStatusForDb = (status) => {
    if (!status)
        return 'active';
    const lower = status.trim().toLowerCase();
    if (lower === 'inactive')
        return 'inactive';
    if (lower === 'discontinued')
        return 'discontinued';
    return 'active';
};
exports.normalizeStatusForDb = normalizeStatusForDb;
const assertCourseModifiable = async (client, instituteId, courseId, scope) => {
    const res = await client.query(`SELECT public.fn_assert_course_modifiable($1::uuid, $2::uuid, $3::boolean, $4::uuid[], $5::boolean, $6::uuid[], $7::boolean, $8::uuid[]) AS fn_assert_course_modifiable`, [
        instituteId,
        courseId,
        scope.isBranchRestricted,
        scope.branchIds,
        scope.isCourseRestricted,
        scope.courseIds,
        scope.isBatchRestricted,
        scope.batchIds,
    ]);
    return res.rows[0]?.fn_assert_course_modifiable ?? { ok: false, status: 404, message: 'Course not found' };
};
const assertSubjectsInScope = async (client, instituteId, subjectIds, scope) => {
    const validIds = subjectIds.filter((sid) => Boolean(sid) && uuidSchema.safeParse(sid).success);
    if (validIds.length === 0)
        return { ok: true, status: 200 };
    const res = await client.query(`SELECT public.fn_assert_subjects_in_scope($1::uuid, $2::uuid[], $3::boolean, $4::uuid[], $5::boolean, $6::uuid[], $7::boolean, $8::uuid[]) AS fn_assert_subjects_in_scope`, [
        instituteId,
        validIds,
        scope.isCourseRestricted,
        scope.courseIds,
        scope.isBatchRestricted,
        scope.batchIds,
        scope.isBranchRestricted,
        scope.branchIds,
    ]);
    return res.rows[0]?.fn_assert_subjects_in_scope ?? { ok: false, status: 403, message: 'Permission denied' };
};
const assertSubjectModifiable = async (client, instituteId, subjectId, scope) => {
    const res = await client.query(`SELECT public.fn_assert_subject_modifiable($1::uuid, $2::uuid, $3::boolean, $4::uuid[], $5::boolean, $6::uuid[], $7::boolean, $8::uuid[]) AS fn_assert_subject_modifiable`, [
        instituteId,
        subjectId,
        scope.isCourseRestricted,
        scope.courseIds,
        scope.isBatchRestricted,
        scope.batchIds,
        scope.isBranchRestricted,
        scope.branchIds,
    ]);
    return res.rows[0]?.fn_assert_subject_modifiable ?? { ok: false, status: 404, message: 'Subject not found' };
};
const normalizeFeeComponentsPayload = (feeComponents, scope, fallbackBranchId) => feeComponents.map((fc) => ({
    id: fc.id || null,
    branch_id: fc.branch_id && (!scope.isBranchRestricted || scope.branchIds.includes(fc.branch_id))
        ? fc.branch_id
        : fallbackBranchId,
    name: fc.name?.trim() || 'Course Fee',
    component_type: (0, exports.normalizeFeeComponentType)(fc.component_type),
    amount: Math.max(0, Number(fc.amount) || 0),
    due_date: fc.due_date ? String(fc.due_date).slice(0, 10) : '',
    is_payable_on_apply: Boolean(fc.is_payable_on_apply),
    is_refundable: Boolean(fc.is_refundable),
    tax_percent: Math.max(0, Number(fc.tax_percent) || 0),
}));
exports.courseService = {
    list: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId || !uuidSchema.safeParse(instituteId).success) {
            res.status(instituteId ? 403 : 401).json({ success: false, message: 'Valid institution session required' });
            return;
        }
        let client;
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            const isForAdmission = String(req.query.for_admission || req.query.active_only || '').toLowerCase() === 'true';
            const reqBranchId = typeof req.query.branch_id === 'string' && uuidSchema.safeParse(req.query.branch_id).success
                ? req.query.branch_id
                : null;
            if (reqBranchId && scope.isBranchRestricted && !scope.branchIds.includes(reqBranchId)) {
                res.status(403).json({ success: false, message: 'Permission denied for selected branch.' });
                return;
            }
            client = await db_1.default.connect();
            const result = await client.query(`SELECT public.fn_list_courses(
          $1::uuid, $2::boolean, $3::uuid, $4::boolean, $5::uuid[], $6::boolean, $7::uuid[], $8::boolean, $9::uuid[]
        ) AS fn_list_courses`, [
                instituteId,
                isForAdmission,
                reqBranchId,
                scope.isBranchRestricted,
                scope.branchIds,
                scope.isCourseRestricted,
                scope.courseIds,
                scope.isBatchRestricted,
                scope.batchIds,
            ]);
            res.json({ success: true, data: result.rows[0]?.fn_list_courses ?? [] });
        }
        catch (err) {
            logger.error({ err }, 'Error fetching courses');
            res.status(500).json({ success: false, message: 'Failed to retrieve courses' });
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
            const result = await client.query(`SELECT public.fn_get_course_by_id(
          $1::uuid, $2::uuid, $3::boolean, $4::uuid[], $5::boolean, $6::uuid[], $7::boolean, $8::uuid[]
        ) AS fn_get_course_by_id`, [
                instituteId,
                id,
                scope.isBranchRestricted,
                scope.branchIds,
                scope.isCourseRestricted,
                scope.courseIds,
                scope.isBatchRestricted,
                scope.batchIds,
            ]);
            const course = result.rows[0]?.fn_get_course_by_id;
            if (!course) {
                res.status(404).json({ success: false, message: 'Course not found' });
                return;
            }
            res.json({ success: true, data: course });
        }
        catch (err) {
            logger.error({ err }, 'Error getting course by id');
            res.status(500).json({ success: false, message: 'Failed to retrieve course details' });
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
        const parsed = courseSchema_1.createCourseSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ success: false, message: 'Validation error', errors: parsed.error.issues });
            return;
        }
        let client;
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            const data = parsed.data;
            let resolvedBranchIds = Array.isArray(data.branch_ids)
                ? Array.from(new Set(data.branch_ids.filter(Boolean)))
                : data.branch_id
                    ? [data.branch_id]
                    : [];
            if (scope.isBranchRestricted) {
                if (scope.branchIds.length === 0) {
                    res.status(403).json({ success: false, message: 'Permission denied: no branch assigned.' });
                    return;
                }
                if (resolvedBranchIds.some((bId) => !scope.branchIds.includes(bId))) {
                    res.status(403).json({ success: false, message: 'Permission denied: cannot create course for another branch.' });
                    return;
                }
                if (resolvedBranchIds.length === 0) {
                    resolvedBranchIds = scope.branchIds[0] ? [scope.branchIds[0]] : [];
                }
            }
            const resolvedCourseBranchId = resolvedBranchIds.length === 1 ? resolvedBranchIds[0] : null;
            client = await db_1.default.connect();
            if (Array.isArray(data.subject_ids) && data.subject_ids.length > 0) {
                const subScope = await assertSubjectsInScope(client, instituteId, data.subject_ids, scope);
                if (!subScope.ok) {
                    res.status(subScope.status).json({ success: false, message: subScope.message });
                    return;
                }
            }
            let code = data.code?.trim().toUpperCase();
            if (!code) {
                const words = data.name.split(/\s+/).filter(Boolean);
                const prefix = words.length > 1
                    ? words.map((w) => (w.charAt(0) || '').toUpperCase()).join('').slice(0, 4)
                    : data.name.slice(0, 4).toUpperCase();
                code = `${prefix}-${Math.floor(100 + Math.random() * 900)}`;
            }
            const validSubjectIds = (data.subject_ids || []).filter((sid) => Boolean(sid) && uuidSchema.safeParse(sid).success);
            const fcPayload = normalizeFeeComponentsPayload(data.fee_components || [], scope, scope.isBranchRestricted ? resolvedCourseBranchId : null);
            const creatorId = req.user?.id;
            const validCreatorId = typeof creatorId === 'string' && uuidSchema.safeParse(creatorId).success ? creatorId : null;
            await client.query('BEGIN');
            const courseRes = await client.query(`SELECT public.fn_create_course(
          $1::uuid, $2::uuid, $3::uuid[], $4, $5, $6, $7, $8, $9,
          $10, $11, $12, $13, $14, $15, $16::boolean, $17, $18::jsonb,
          $19::uuid[], $20::jsonb, $21::uuid, $22::boolean
        ) AS fn_create_course`, [
                instituteId,
                resolvedCourseBranchId,
                resolvedBranchIds,
                code,
                data.name.trim(),
                data.category || 'General',
                data.level || 'Undergraduate',
                data.description || '',
                data.syllabus || '',
                data.duration_value || 1,
                (0, exports.normalizeDurationUnitForDb)(data.duration_unit),
                (0, exports.normalizeModeForDb)(data.mode),
                data.eligibility || '',
                data.prerequisites || '',
                data.brochure_url || null,
                data.is_public ?? true,
                (0, exports.normalizeStatusForDb)(data.status),
                JSON.stringify(data.extra || {}),
                validSubjectIds,
                JSON.stringify(fcPayload),
                validCreatorId,
                scope.isCourseRestricted,
            ]);
            await client.query('COMMIT');
            res.status(201).json({
                success: true,
                data: courseRes.rows[0]?.fn_create_course,
                message: 'Course created successfully',
            });
        }
        catch (err) {
            await client?.query('ROLLBACK').catch(() => undefined);
            logger.error({ err }, 'Error creating course');
            res.status(500).json({ success: false, message: 'Failed to create course' });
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
        const parsed = courseSchema_1.updateCourseSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ success: false, message: 'Validation error', errors: parsed.error.issues });
            return;
        }
        let client;
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            const data = parsed.data;
            const hasBranchUpdate = data.branch_ids !== undefined || data.branch_id !== undefined;
            const resolvedBranchIds = Array.isArray(data.branch_ids)
                ? Array.from(new Set(data.branch_ids.filter(Boolean)))
                : data.branch_id
                    ? [data.branch_id]
                    : [];
            if (scope.isBranchRestricted && hasBranchUpdate) {
                if (resolvedBranchIds.length === 0 || resolvedBranchIds.some((bId) => !scope.branchIds.includes(bId))) {
                    res.status(403).json({ success: false, message: 'Permission denied: cannot assign course to another branch.' });
                    return;
                }
            }
            const resolvedCourseBranchId = resolvedBranchIds.length === 1 ? resolvedBranchIds[0] : null;
            client = await db_1.default.connect();
            const modCheck = await assertCourseModifiable(client, instituteId, String(id), scope);
            if (!modCheck.ok) {
                res.status(modCheck.status).json({ success: false, message: modCheck.message });
                return;
            }
            if (Array.isArray(data.subject_ids) && data.subject_ids.length > 0) {
                const subScope = await assertSubjectsInScope(client, instituteId, data.subject_ids, scope);
                if (!subScope.ok) {
                    res.status(subScope.status).json({ success: false, message: subScope.message });
                    return;
                }
            }
            const validSubjectIds = Array.isArray(data.subject_ids)
                ? data.subject_ids.filter((sid) => Boolean(sid) && uuidSchema.safeParse(sid).success)
                : [];
            const fcPayload = Array.isArray(data.fee_components)
                ? normalizeFeeComponentsPayload(data.fee_components, scope, null)
                : [];
            await client.query('BEGIN');
            const result = await client.query(`SELECT public.fn_update_course(
          $1::uuid, $2::uuid, $3::boolean, $4::uuid, $5::uuid[],
          $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18::boolean, $19, $20::jsonb,
          $21::boolean, $22::uuid[], $23::boolean, $24::jsonb
        ) AS fn_update_course`, [
                instituteId,
                id,
                hasBranchUpdate,
                resolvedCourseBranchId,
                resolvedBranchIds,
                data.name?.trim() ?? null,
                data.code?.trim().toUpperCase() ?? null,
                data.category ?? null,
                data.level ?? null,
                data.description ?? null,
                data.syllabus ?? null,
                data.duration_value ?? null,
                data.duration_unit !== undefined ? (0, exports.normalizeDurationUnitForDb)(data.duration_unit) : null,
                data.mode !== undefined ? (0, exports.normalizeModeForDb)(data.mode) : null,
                data.eligibility ?? null,
                data.prerequisites ?? null,
                data.brochure_url ?? null,
                data.is_public ?? null,
                data.status !== undefined ? (0, exports.normalizeStatusForDb)(data.status) : null,
                data.extra ? JSON.stringify(data.extra) : null,
                Array.isArray(data.subject_ids),
                validSubjectIds,
                Array.isArray(data.fee_components),
                JSON.stringify(fcPayload),
            ]);
            const updated = result.rows[0]?.fn_update_course;
            if (!updated) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Course not found' });
                return;
            }
            await client.query('COMMIT');
            res.json({ success: true, data: updated, message: 'Course updated successfully' });
        }
        catch (err) {
            await client?.query('ROLLBACK').catch(() => undefined);
            logger.error({ err }, 'Error updating course');
            res.status(500).json({ success: false, message: 'Failed to update course' });
        }
        finally {
            client?.release();
        }
    },
    updateStatus: async (req, res) => {
        const instituteId = getInstituteId(req);
        const { id } = req.params;
        const { status } = req.body;
        if (!instituteId || !uuidSchema.safeParse(id).success || !status) {
            res.status(400).json({ success: false, message: 'Invalid parameters' });
            return;
        }
        let client;
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            client = await db_1.default.connect();
            const modCheck = await assertCourseModifiable(client, instituteId, String(id), scope);
            if (!modCheck.ok) {
                res.status(modCheck.status).json({ success: false, message: modCheck.message });
                return;
            }
            const result = await client.query(`SELECT public.fn_update_course_status($1::uuid, $2::uuid, $3) AS fn_update_course_status`, [instituteId, id, status]);
            const updated = result.rows[0]?.fn_update_course_status;
            if (!updated) {
                res.status(404).json({ success: false, message: 'Course not found' });
                return;
            }
            res.json({ success: true, data: updated, message: 'Course status updated' });
        }
        catch (err) {
            logger.error({ err }, 'Error updating course status');
            res.status(500).json({ success: false, message: 'Failed to update course status' });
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
            const modCheck = await assertCourseModifiable(client, instituteId, String(id), scope);
            if (!modCheck.ok) {
                res.status(modCheck.status).json({ success: false, message: modCheck.message });
                return;
            }
            const result = await client.query(`SELECT public.fn_delete_course($1::uuid, $2::uuid) AS fn_delete_course`, [instituteId, id]);
            const outcome = result.rows[0]?.fn_delete_course;
            if (!outcome?.ok) {
                res.status(outcome?.status || 400).json({ success: false, message: outcome?.message || 'Failed to delete course' });
                return;
            }
            res.json({ success: true, message: outcome.message || 'Course deleted successfully' });
        }
        catch (err) {
            logger.error({ err }, 'Error deleting course');
            res.status(500).json({ success: false, message: 'Failed to delete course' });
        }
        finally {
            client?.release();
        }
    },
    listCategories: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        let client;
        try {
            client = await db_1.default.connect();
            const result = await client.query(`SELECT public.fn_list_course_categories($1::uuid) AS fn_list_course_categories`, [instituteId]);
            res.json({ success: true, data: result.rows[0]?.fn_list_course_categories ?? [] });
        }
        catch (err) {
            logger.error({ err }, 'Error listing course categories');
            res.status(500).json({ success: false, message: 'Failed to retrieve categories' });
        }
        finally {
            client?.release();
        }
    },
    createCategory: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        const scope = (0, userScope_1.getUserScope)(req);
        if (scope.isBranchRestricted || scope.isCourseRestricted || scope.isBatchRestricted) {
            res.status(403).json({ success: false, message: 'Permission denied: institute-wide categories require unrestricted access.' });
            return;
        }
        const parsed = courseSchema_1.categorySchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ success: false, message: 'Validation error', errors: parsed.error.issues });
            return;
        }
        let client;
        try {
            const { name, code, description, status } = parsed.data;
            const genCode = code?.trim().toUpperCase() || `CAT-${name.slice(0, 4).toUpperCase()}`;
            client = await db_1.default.connect();
            const result = await client.query(`SELECT public.fn_create_course_category($1::uuid, $2, $3, $4, $5) AS fn_create_course_category`, [instituteId, genCode, name.trim(), description, status]);
            res.status(201).json({
                success: true,
                data: result.rows[0]?.fn_create_course_category,
                message: 'Category saved successfully',
            });
        }
        catch (err) {
            logger.error({ err }, 'Error creating category');
            res.status(500).json({ success: false, message: 'Failed to create category' });
        }
        finally {
            client?.release();
        }
    },
    updateCategory: async (req, res) => {
        const instituteId = getInstituteId(req);
        const { id } = req.params;
        if (!instituteId || !uuidSchema.safeParse(id).success) {
            res.status(400).json({ success: false, message: 'Invalid identifier' });
            return;
        }
        const scope = (0, userScope_1.getUserScope)(req);
        if (scope.isBranchRestricted || scope.isCourseRestricted || scope.isBatchRestricted) {
            res.status(403).json({ success: false, message: 'Permission denied: institute-wide categories require unrestricted access.' });
            return;
        }
        const parsed = courseSchema_1.categorySchema.partial().safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ success: false, message: 'Validation error', errors: parsed.error.issues });
            return;
        }
        let client;
        try {
            const { name, code, description, status } = parsed.data;
            client = await db_1.default.connect();
            await client.query('BEGIN');
            const result = await client.query(`SELECT public.fn_update_course_category($1::uuid, $2::uuid, $3, $4, $5, $6) AS fn_update_course_category`, [instituteId, id, name?.trim() ?? null, code?.trim().toUpperCase() ?? null, description ?? null, status ?? null]);
            const updated = result.rows[0]?.fn_update_course_category;
            if (!updated) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Category not found' });
                return;
            }
            await client.query('COMMIT');
            res.json({ success: true, data: updated, message: 'Category updated successfully' });
        }
        catch (err) {
            await client?.query('ROLLBACK').catch(() => undefined);
            logger.error({ err }, 'Error updating category');
            res.status(500).json({ success: false, message: 'Failed to update category' });
        }
        finally {
            client?.release();
        }
    },
    deleteCategory: async (req, res) => {
        const instituteId = getInstituteId(req);
        const { id } = req.params;
        if (!instituteId || !uuidSchema.safeParse(id).success) {
            res.status(400).json({ success: false, message: 'Invalid identifier' });
            return;
        }
        const scope = (0, userScope_1.getUserScope)(req);
        if (scope.isBranchRestricted || scope.isCourseRestricted || scope.isBatchRestricted) {
            res.status(403).json({ success: false, message: 'Permission denied: institute-wide categories require unrestricted access.' });
            return;
        }
        let client;
        try {
            client = await db_1.default.connect();
            const result = await client.query(`SELECT public.fn_delete_course_category($1::uuid, $2::uuid) AS fn_delete_course_category`, [instituteId, id]);
            const outcome = result.rows[0]?.fn_delete_course_category;
            if (!outcome?.ok) {
                res.status(outcome?.status || 400).json({ success: false, message: outcome?.message || 'Failed to delete category' });
                return;
            }
            res.json({ success: true, message: outcome.message || 'Category deleted' });
        }
        catch (err) {
            logger.error({ err }, 'Error deleting category');
            res.status(500).json({ success: false, message: 'Failed to delete category' });
        }
        finally {
            client?.release();
        }
    },
    listSubjects: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        let client;
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            const activeOnly = String(req.query.active_only || req.query.for_admission || '').toLowerCase() === 'true';
            client = await db_1.default.connect();
            const result = await client.query(`SELECT public.fn_list_subjects(
          $1::uuid, $2::boolean, $3::boolean, $4::uuid[], $5::boolean, $6::uuid[], $7::boolean, $8::uuid[]
        ) AS fn_list_subjects`, [
                instituteId,
                activeOnly,
                scope.isCourseRestricted,
                scope.courseIds,
                scope.isBatchRestricted,
                scope.batchIds,
                scope.isBranchRestricted,
                scope.branchIds,
            ]);
            res.json({ success: true, data: result.rows[0]?.fn_list_subjects ?? [] });
        }
        catch (err) {
            logger.error({ err }, 'Error listing subjects');
            res.status(500).json({ success: false, message: 'Failed to retrieve subjects' });
        }
        finally {
            client?.release();
        }
    },
    updateSubjectCourses: async (req, res) => {
        const instituteId = getInstituteId(req);
        const { id } = req.params;
        if (!instituteId || !uuidSchema.safeParse(id).success) {
            res.status(400).json({ success: false, message: 'Invalid subject identifier' });
            return;
        }
        const parsed = courseSchema_1.updateSubjectCoursesSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ success: false, message: 'Validation error', errors: parsed.error.issues });
            return;
        }
        let client;
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            client = await db_1.default.connect();
            const subMod = await assertSubjectModifiable(client, instituteId, String(id), scope);
            if (!subMod.ok) {
                res.status(subMod.status).json({ success: false, message: subMod.message });
                return;
            }
            const uniqueCourseIds = Array.from(new Set(parsed.data.course_ids));
            if (uniqueCourseIds.length > 0) {
                const courseCheck = await client.query(`SELECT public.fn_assert_courses_in_scope($1::uuid, $2::uuid[], $3::boolean, $4::uuid[], $5::boolean, $6::uuid[]) AS fn_assert_courses_in_scope`, [instituteId, uniqueCourseIds, scope.isBranchRestricted, scope.branchIds, scope.isCourseRestricted, scope.courseIds]);
                if (!courseCheck.rows[0]?.fn_assert_courses_in_scope) {
                    res.status(403).json({ success: false, message: 'Permission denied or invalid course in selection.' });
                    return;
                }
            }
            await client.query('BEGIN');
            await client.query(`SELECT public.fn_set_subject_courses($1::uuid, $2::uuid, $3::uuid[])`, [instituteId, id, uniqueCourseIds]);
            await client.query('COMMIT');
            res.json({ success: true, message: 'Subject course assignments updated' });
        }
        catch (err) {
            await client?.query('ROLLBACK').catch(() => undefined);
            logger.error({ err }, 'Error updating subject courses');
            res.status(500).json({ success: false, message: 'Failed to update subject course assignments' });
        }
        finally {
            client?.release();
        }
    },
    createSubject: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        const parsed = courseSchema_1.subjectSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ success: false, message: 'Validation error', errors: parsed.error.issues });
            return;
        }
        let client;
        try {
            const { code, name, type, credits, description, status } = parsed.data;
            const scope = (0, userScope_1.getUserScope)(req);
            const normalizedCode = code.trim().toUpperCase();
            client = await db_1.default.connect();
            const existingSub = await client.query(`SELECT public.fn_get_subject_id_by_code($1::uuid, $2) AS fn_get_subject_id_by_code`, [instituteId, normalizedCode]);
            const existingId = existingSub.rows[0]?.fn_get_subject_id_by_code;
            if (existingId) {
                const modCheck = await assertSubjectModifiable(client, instituteId, existingId, scope);
                if (!modCheck.ok) {
                    res.status(modCheck.status).json({ success: false, message: modCheck.message });
                    return;
                }
            }
            const result = await client.query(`SELECT public.fn_upsert_subject($1::uuid, NULL::uuid, $2, $3, $4, $5, $6, $7) AS fn_upsert_subject`, [instituteId, normalizedCode, name.trim(), type, credits, description, status]);
            res.status(201).json({
                success: true,
                data: result.rows[0]?.fn_upsert_subject,
                message: 'Subject created successfully',
            });
        }
        catch (err) {
            logger.error({ err }, 'Error creating subject');
            res.status(500).json({ success: false, message: 'Failed to create subject' });
        }
        finally {
            client?.release();
        }
    },
    updateSubject: async (req, res) => {
        const instituteId = getInstituteId(req);
        const { id } = req.params;
        if (!instituteId || !uuidSchema.safeParse(id).success) {
            res.status(400).json({ success: false, message: 'Invalid identifier' });
            return;
        }
        const parsed = courseSchema_1.subjectSchema.partial().safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ success: false, message: 'Validation error', errors: parsed.error.issues });
            return;
        }
        let client;
        try {
            const { code, name, type, credits, description, status } = parsed.data;
            const scope = (0, userScope_1.getUserScope)(req);
            client = await db_1.default.connect();
            const modCheck = await assertSubjectModifiable(client, instituteId, String(id), scope);
            if (!modCheck.ok) {
                res.status(modCheck.status).json({ success: false, message: modCheck.message });
                return;
            }
            const result = await client.query(`SELECT public.fn_upsert_subject($1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8) AS fn_upsert_subject`, [
                instituteId,
                id,
                code?.trim().toUpperCase() ?? null,
                name?.trim() ?? null,
                type ?? null,
                credits ?? null,
                description ?? null,
                status ?? null,
            ]);
            const updated = result.rows[0]?.fn_upsert_subject;
            if (!updated) {
                res.status(404).json({ success: false, message: 'Subject not found' });
                return;
            }
            res.json({ success: true, data: updated, message: 'Subject updated' });
        }
        catch (err) {
            logger.error({ err }, 'Error updating subject');
            res.status(500).json({ success: false, message: 'Failed to update subject' });
        }
        finally {
            client?.release();
        }
    },
    deleteSubject: async (req, res) => {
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
            const modCheck = await assertSubjectModifiable(client, instituteId, String(id), scope);
            if (!modCheck.ok) {
                res.status(modCheck.status).json({ success: false, message: modCheck.message });
                return;
            }
            const result = await client.query(`SELECT public.fn_delete_subject($1::uuid, $2::uuid) AS fn_delete_subject`, [instituteId, id]);
            const outcome = result.rows[0]?.fn_delete_subject;
            if (!outcome?.ok) {
                res.status(outcome?.status || 400).json({ success: false, message: outcome?.message || 'Failed to delete subject' });
                return;
            }
            res.json({ success: true, message: outcome.message || 'Subject deleted' });
        }
        catch (err) {
            logger.error({ err }, 'Error deleting subject');
            res.status(500).json({ success: false, message: 'Failed to delete subject' });
        }
        finally {
            client?.release();
        }
    },
    assignSubjectsToCourse: async (req, res) => {
        const instituteId = getInstituteId(req);
        const { id: courseId } = req.params;
        const { subject_ids } = req.body;
        if (!instituteId || !uuidSchema.safeParse(courseId).success || !Array.isArray(subject_ids)) {
            res.status(400).json({ success: false, message: 'Invalid parameters' });
            return;
        }
        let client;
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            client = await db_1.default.connect();
            const modCheck = await assertCourseModifiable(client, instituteId, String(courseId), scope);
            if (!modCheck.ok) {
                res.status(modCheck.status).json({ success: false, message: modCheck.message });
                return;
            }
            const subScope = await assertSubjectsInScope(client, instituteId, subject_ids, scope);
            if (!subScope.ok) {
                res.status(subScope.status).json({ success: false, message: subScope.message });
                return;
            }
            await client.query('BEGIN');
            await client.query(`SELECT public.fn_set_course_subjects($1::uuid, $2::uuid, $3::uuid[])`, [instituteId, courseId, subject_ids]);
            await client.query('COMMIT');
            res.json({ success: true, message: 'Subjects assigned to course successfully' });
        }
        catch (err) {
            await client?.query('ROLLBACK').catch(() => undefined);
            logger.error({ err }, 'Error assigning subjects');
            res.status(500).json({ success: false, message: 'Failed to assign subjects' });
        }
        finally {
            client?.release();
        }
    },
    getCourseFees: async (req, res) => {
        const instituteId = getInstituteId(req);
        const { id: courseId } = req.params;
        if (!instituteId || !uuidSchema.safeParse(courseId).success) {
            res.status(400).json({ success: false, message: 'Invalid identifier' });
            return;
        }
        let client;
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            client = await db_1.default.connect();
            const accessCheck = await client.query(`SELECT public.fn_assert_courses_in_scope($1::uuid, $2::uuid[], $3::boolean, $4::uuid[], $5::boolean, $6::uuid[]) AS fn_assert_courses_in_scope`, [instituteId, [courseId], scope.isBranchRestricted, scope.branchIds, scope.isCourseRestricted, scope.courseIds]);
            if (!accessCheck.rows[0]?.fn_assert_courses_in_scope) {
                res.status(404).json({ success: false, message: 'Course not found' });
                return;
            }
            const result = await client.query(`SELECT public.fn_get_course_fees($1::uuid, $2::uuid, $3::boolean, $4::uuid[]) AS fn_get_course_fees`, [instituteId, courseId, scope.isBranchRestricted, scope.branchIds]);
            res.json({ success: true, data: result.rows[0]?.fn_get_course_fees ?? [] });
        }
        catch (err) {
            logger.error({ err }, 'Error fetching course fees');
            res.status(500).json({ success: false, message: 'Failed to fetch course fees' });
        }
        finally {
            client?.release();
        }
    },
    getCourseStudentReport: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        let client;
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            client = await db_1.default.connect();
            const result = await client.query(`SELECT public.fn_get_course_student_report(
          $1::uuid, $2::boolean, $3::uuid[], $4::boolean, $5::uuid[], $6::boolean, $7::uuid[]
        ) AS fn_get_course_student_report`, [
                instituteId,
                scope.isBranchRestricted,
                scope.branchIds,
                scope.isCourseRestricted,
                scope.courseIds,
                scope.isBatchRestricted,
                scope.batchIds,
            ]);
            res.json({ success: true, data: result.rows[0]?.fn_get_course_student_report ?? {} });
        }
        catch (err) {
            logger.error({ err }, 'Error generating course student report');
            res.status(500).json({ success: false, message: 'Failed to generate course student report' });
        }
        finally {
            client?.release();
        }
    },
    getCourseStudents: async (req, res) => {
        const instituteId = getInstituteId(req);
        const { id: courseId } = req.params;
        if (!instituteId || !uuidSchema.safeParse(courseId).success) {
            res.status(400).json({ success: false, message: 'Invalid identifier' });
            return;
        }
        let client;
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            client = await db_1.default.connect();
            const result = await client.query(`SELECT public.fn_get_course_students(
          $1::uuid, $2::uuid, $3::boolean, $4::uuid[], $5::boolean, $6::uuid[], $7::boolean, $8::uuid[]
        ) AS fn_get_course_students`, [
                instituteId,
                courseId,
                scope.isBranchRestricted,
                scope.branchIds,
                scope.isCourseRestricted,
                scope.courseIds,
                scope.isBatchRestricted,
                scope.batchIds,
            ]);
            res.json({ success: true, data: result.rows[0]?.fn_get_course_students ?? [] });
        }
        catch (err) {
            logger.error({ err }, 'Error fetching course students');
            res.status(500).json({ success: false, message: 'Failed to fetch enrolled students for course' });
        }
        finally {
            client?.release();
        }
    },
    listLevels: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        let client;
        try {
            client = await db_1.default.connect();
            const result = await client.query(`SELECT public.fn_list_academic_levels($1::uuid) AS fn_list_academic_levels`, [instituteId]);
            res.json({ success: true, data: result.rows[0]?.fn_list_academic_levels ?? [] });
        }
        catch (err) {
            logger.error({ err }, 'Error listing academic levels');
            res.status(500).json({ success: false, message: 'Failed to retrieve academic levels' });
        }
        finally {
            client?.release();
        }
    },
    createLevel: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        const scope = (0, userScope_1.getUserScope)(req);
        if (scope.isBranchRestricted || scope.isCourseRestricted || scope.isBatchRestricted) {
            res.status(403).json({ success: false, message: 'Permission denied: institute-wide academic levels require unrestricted access.' });
            return;
        }
        const parsed = courseSchema_1.academicLevelSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ success: false, message: 'Validation error', errors: parsed.error.issues });
            return;
        }
        let client;
        try {
            const { name, code, description, status } = parsed.data;
            const cleanName = name.trim();
            const slug = cleanName.replace(/[^A-Za-z0-9]+/g, '').toUpperCase().slice(0, 8) || 'CUSTOM';
            const genCode = code?.trim().toUpperCase() || `LVL-${slug}-${Math.floor(10 + Math.random() * 90)}`;
            client = await db_1.default.connect();
            const result = await client.query(`SELECT public.fn_create_academic_level($1::uuid, $2, $3, $4, $5) AS fn_create_academic_level`, [instituteId, genCode, cleanName, description, status]);
            const outcome = result.rows[0]?.fn_create_academic_level;
            if (!outcome?.ok) {
                res.status(outcome?.status || 400).json({ success: false, message: outcome?.message || 'Failed to create academic level' });
                return;
            }
            res.status(201).json({ success: true, data: outcome.data, message: 'Academic level created successfully' });
        }
        catch (err) {
            logger.error({ err }, 'Error creating academic level');
            res.status(500).json({ success: false, message: 'Failed to create academic level' });
        }
        finally {
            client?.release();
        }
    },
    updateLevel: async (req, res) => {
        const instituteId = getInstituteId(req);
        const { id } = req.params;
        if (!instituteId || !uuidSchema.safeParse(id).success) {
            res.status(400).json({ success: false, message: 'Invalid identifier' });
            return;
        }
        const scope = (0, userScope_1.getUserScope)(req);
        if (scope.isBranchRestricted || scope.isCourseRestricted || scope.isBatchRestricted) {
            res.status(403).json({ success: false, message: 'Permission denied: institute-wide academic levels require unrestricted access.' });
            return;
        }
        const parsed = courseSchema_1.academicLevelSchema.partial().safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ success: false, message: 'Validation error', errors: parsed.error.issues });
            return;
        }
        let client;
        try {
            const { name, code, description, status } = parsed.data;
            client = await db_1.default.connect();
            await client.query('BEGIN');
            const result = await client.query(`SELECT public.fn_update_academic_level($1::uuid, $2::uuid, $3, $4, $5, $6) AS fn_update_academic_level`, [instituteId, id, name?.trim() ?? null, code?.trim().toUpperCase() ?? null, description ?? null, status ?? null]);
            const updated = result.rows[0]?.fn_update_academic_level;
            if (!updated) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Academic level not found' });
                return;
            }
            await client.query('COMMIT');
            res.json({ success: true, data: updated, message: 'Academic level updated successfully' });
        }
        catch (err) {
            await client?.query('ROLLBACK').catch(() => undefined);
            logger.error({ err }, 'Error updating academic level');
            res.status(500).json({ success: false, message: 'Failed to update academic level' });
        }
        finally {
            client?.release();
        }
    },
    deleteLevel: async (req, res) => {
        const instituteId = getInstituteId(req);
        const { id } = req.params;
        if (!instituteId || !uuidSchema.safeParse(id).success) {
            res.status(400).json({ success: false, message: 'Invalid identifier' });
            return;
        }
        const scope = (0, userScope_1.getUserScope)(req);
        if (scope.isBranchRestricted || scope.isCourseRestricted || scope.isBatchRestricted) {
            res.status(403).json({ success: false, message: 'Permission denied: institute-wide academic levels require unrestricted access.' });
            return;
        }
        let client;
        try {
            client = await db_1.default.connect();
            const result = await client.query(`SELECT public.fn_delete_academic_level($1::uuid, $2::uuid) AS fn_delete_academic_level`, [instituteId, id]);
            const outcome = result.rows[0]?.fn_delete_academic_level;
            if (!outcome?.ok) {
                res.status(outcome?.status || 400).json({ success: false, message: outcome?.message || 'Failed to delete academic level' });
                return;
            }
            res.json({ success: true, message: outcome.message || 'Academic level deleted' });
        }
        catch (err) {
            logger.error({ err }, 'Error deleting academic level');
            res.status(500).json({ success: false, message: 'Failed to delete academic level' });
        }
        finally {
            client?.release();
        }
    },
    listFeeTypes: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        let client;
        try {
            client = await db_1.default.connect();
            const result = await client.query(`SELECT public.fn_list_fee_types($1::uuid) AS fn_list_fee_types`, [instituteId]);
            res.json({ success: true, data: result.rows[0]?.fn_list_fee_types ?? [] });
        }
        catch (err) {
            logger.error({ err }, 'Error listing fee types');
            res.status(500).json({ success: false, message: 'Failed to retrieve fee types' });
        }
        finally {
            client?.release();
        }
    },
    createFeeType: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        const scope = (0, userScope_1.getUserScope)(req);
        if (scope.isBranchRestricted || scope.isCourseRestricted || scope.isBatchRestricted) {
            res.status(403).json({ success: false, message: 'Permission denied: institute-wide fee types require unrestricted access.' });
            return;
        }
        const parsed = courseSchema_1.feeTypeSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ success: false, message: 'Validation error', errors: parsed.error.issues });
            return;
        }
        let client;
        try {
            const { name, code, description, status } = parsed.data;
            const cleanName = name.trim();
            const baseSlug = (code?.trim() || cleanName)
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '_')
                .replace(/^_|_$/g, '')
                .slice(0, 60) || 'custom_fee';
            client = await db_1.default.connect();
            const result = await client.query(`SELECT public.fn_create_fee_type($1::uuid, $2, $3, $4, $5) AS fn_create_fee_type`, [instituteId, baseSlug, cleanName, description, status]);
            const outcome = result.rows[0]?.fn_create_fee_type;
            if (!outcome?.ok) {
                res.status(outcome?.status || 400).json({ success: false, message: outcome?.message || 'Failed to create fee type' });
                return;
            }
            res.status(201).json({ success: true, data: outcome.data, message: 'Fee type created successfully' });
        }
        catch (err) {
            logger.error({ err }, 'Error creating fee type');
            res.status(500).json({ success: false, message: 'Failed to create fee type' });
        }
        finally {
            client?.release();
        }
    },
    updateFeeType: async (req, res) => {
        const instituteId = getInstituteId(req);
        const { id } = req.params;
        if (!instituteId || !uuidSchema.safeParse(id).success) {
            res.status(400).json({ success: false, message: 'Invalid identifier' });
            return;
        }
        const scope = (0, userScope_1.getUserScope)(req);
        if (scope.isBranchRestricted || scope.isCourseRestricted || scope.isBatchRestricted) {
            res.status(403).json({ success: false, message: 'Permission denied: institute-wide fee types require unrestricted access.' });
            return;
        }
        const parsed = courseSchema_1.feeTypeSchema.partial().safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ success: false, message: 'Validation error', errors: parsed.error.issues });
            return;
        }
        let client;
        try {
            const { name, description, status } = parsed.data;
            client = await db_1.default.connect();
            const result = await client.query(`SELECT public.fn_update_fee_type($1::uuid, $2::uuid, $3, $4, $5) AS fn_update_fee_type`, [instituteId, id, name?.trim() ?? null, description ?? null, status ?? null]);
            const updated = result.rows[0]?.fn_update_fee_type;
            if (!updated) {
                res.status(404).json({ success: false, message: 'Fee type not found' });
                return;
            }
            res.json({ success: true, data: updated, message: 'Fee type updated successfully' });
        }
        catch (err) {
            logger.error({ err }, 'Error updating fee type');
            res.status(500).json({ success: false, message: 'Failed to update fee type' });
        }
        finally {
            client?.release();
        }
    },
    deleteFeeType: async (req, res) => {
        const instituteId = getInstituteId(req);
        const { id } = req.params;
        if (!instituteId || !uuidSchema.safeParse(id).success) {
            res.status(400).json({ success: false, message: 'Invalid identifier' });
            return;
        }
        const scope = (0, userScope_1.getUserScope)(req);
        if (scope.isBranchRestricted || scope.isCourseRestricted || scope.isBatchRestricted) {
            res.status(403).json({ success: false, message: 'Permission denied: institute-wide fee types require unrestricted access.' });
            return;
        }
        let client;
        try {
            client = await db_1.default.connect();
            const result = await client.query(`SELECT public.fn_delete_fee_type($1::uuid, $2::uuid) AS fn_delete_fee_type`, [instituteId, id]);
            const outcome = result.rows[0]?.fn_delete_fee_type;
            if (!outcome?.ok) {
                res.status(outcome?.status || 400).json({ success: false, message: outcome?.message || 'Failed to delete fee type' });
                return;
            }
            res.json({ success: true, message: outcome.message || 'Fee type deleted' });
        }
        catch (err) {
            logger.error({ err }, 'Error deleting fee type');
            res.status(500).json({ success: false, message: 'Failed to delete fee type' });
        }
        finally {
            client?.release();
        }
    },
};
exports.default = exports.courseService;
//# sourceMappingURL=courseService.js.map