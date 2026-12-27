"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ensureExamTypeTable = void 0;
const pino_1 = __importDefault(require("pino"));
const zod_1 = require("zod");
const db_1 = __importDefault(require("@src/db/db"));
const userScope_1 = require("@src/utils/userScope");
const logger = (0, pino_1.default)();
const uuidSchema = zod_1.z.string().uuid();
let tableReady = null;
const ensureExamTypeTable = async () => {
    if (!tableReady) {
        tableReady = db_1.default.query(`
      CREATE TABLE IF NOT EXISTS public.institute_exam_types (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        institute_id UUID NOT NULL,
        name VARCHAR(150) NOT NULL,
        short_code VARCHAR(30) NOT NULL,
        assessment_category VARCHAR(30) NOT NULL CHECK (assessment_category IN ('Formative', 'Summative')),
        academic_year VARCHAR(20) NOT NULL,
        total_marks NUMERIC(8, 2) NOT NULL CHECK (total_marks > 0),
        pass_marks NUMERIC(8, 2) NOT NULL CHECK (pass_marks >= 0 AND pass_marks <= total_marks),
        duration VARCHAR(50) NOT NULL,
        weightage NUMERIC(5, 2) NOT NULL CHECK (weightage >= 0 AND weightage <= 100),
        status VARCHAR(10) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
        description TEXT NOT NULL DEFAULT '',
        created_by UUID,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS institute_exam_types_code_unique
        ON public.institute_exam_types (institute_id, academic_year, lower(short_code));
      CREATE INDEX IF NOT EXISTS institute_exam_types_list
        ON public.institute_exam_types (institute_id, academic_year, created_at DESC);
    `).then(() => undefined).catch(error => {
            tableReady = null;
            throw error;
        });
    }
    await tableReady;
};
exports.ensureExamTypeTable = ensureExamTypeTable;
const getStaffContext = (req) => {
    const user = req.user;
    if (user?.user_type === 'student' ||
        String(user?.role_name || '').toLowerCase() === 'student' ||
        typeof user?.institute_id !== 'string' ||
        !uuidSchema.safeParse(user.institute_id).success)
        return null;
    return {
        instituteId: user.institute_id,
        createdBy: typeof user.id === 'string' && uuidSchema.safeParse(user.id).success ? user.id : null,
    };
};
const sendError = (res, error, message) => {
    logger.error({ error }, message);
    res.status(500).json({ success: false, message });
};
const examTypeService = {
    list: async (req, res) => {
        const context = getStaffContext(req);
        if (!context) {
            res.status(403).json({ success: false, message: 'Institute staff access is required' });
            return;
        }
        try {
            await (0, exports.ensureExamTypeTable)();
            const result = await db_1.default.query(`SELECT id, name, short_code, assessment_category, academic_year,
                total_marks, pass_marks, duration, weightage, status, description, created_at
         FROM public.institute_exam_types
         WHERE institute_id = $1::uuid
         ORDER BY academic_year DESC, created_at DESC`, [context.instituteId]);
            res.json({ success: true, data: result.rows });
        }
        catch (error) {
            sendError(res, error, 'Unable to load exam categories');
        }
    },
    create: async (req, res) => {
        const context = getStaffContext(req);
        if (!context) {
            res.status(403).json({ success: false, message: 'Institute staff access is required' });
            return;
        }
        if ((0, userScope_1.isUserScopeRestricted)(req)) {
            res.status(403).json({ success: false, message: 'Permission denied: institute-wide exam categories require unrestricted access.' });
            return;
        }
        try {
            const input = req.body;
            await (0, exports.ensureExamTypeTable)();
            const result = await db_1.default.query(`INSERT INTO public.institute_exam_types
           (institute_id, name, short_code, assessment_category, academic_year,
            total_marks, pass_marks, duration, weightage, status, description, created_by)
         VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::uuid)
         RETURNING id, name, short_code, assessment_category, academic_year,
                   total_marks, pass_marks, duration, weightage, status, description, created_at`, [
                context.instituteId,
                input.name,
                input.short_code,
                input.assessment_category,
                input.academic_year,
                input.total_marks,
                input.pass_marks,
                input.duration,
                input.weightage,
                input.status,
                input.description || '',
                context.createdBy,
            ]);
            res.status(201).json({ success: true, data: result.rows[0] });
        }
        catch (error) {
            if (typeof error === 'object' &&
                error !== null &&
                'code' in error &&
                error.code === '23505') {
                res.status(409).json({
                    success: false,
                    message: 'That short code is already in use for this academic year.',
                });
                return;
            }
            sendError(res, error, 'Unable to create exam category');
        }
    },
    update: async (req, res) => {
        const context = getStaffContext(req);
        if (!context) {
            res.status(403).json({ success: false, message: 'Institute staff access is required' });
            return;
        }
        if ((0, userScope_1.isUserScopeRestricted)(req)) {
            res.status(403).json({ success: false, message: 'Permission denied: institute-wide exam categories require unrestricted access.' });
            return;
        }
        if (!uuidSchema.safeParse(req.params.id).success) {
            res.status(400).json({ success: false, message: 'A valid exam category ID is required' });
            return;
        }
        try {
            const input = req.body;
            await (0, exports.ensureExamTypeTable)();
            const result = await db_1.default.query(`UPDATE public.institute_exam_types
         SET name = $3, short_code = $4, assessment_category = $5, academic_year = $6,
             total_marks = $7, pass_marks = $8, duration = $9, weightage = $10,
             status = $11, description = $12, updated_at = now()
         WHERE id = $1::uuid AND institute_id = $2::uuid
         RETURNING id, name, short_code, assessment_category, academic_year,
                   total_marks, pass_marks, duration, weightage, status, description, created_at`, [
                req.params.id,
                context.instituteId,
                input.name,
                input.short_code,
                input.assessment_category,
                input.academic_year,
                input.total_marks,
                input.pass_marks,
                input.duration,
                input.weightage,
                input.status,
                input.description || '',
            ]);
            if (result.rows.length === 0) {
                res.status(404).json({ success: false, message: 'Exam category not found' });
                return;
            }
            res.json({ success: true, data: result.rows[0] });
        }
        catch (error) {
            if (typeof error === 'object' &&
                error !== null &&
                'code' in error &&
                error.code === '23505') {
                res.status(409).json({
                    success: false,
                    message: 'That short code is already in use for this academic year.',
                });
                return;
            }
            sendError(res, error, 'Unable to update exam category');
        }
    },
    remove: async (req, res) => {
        const context = getStaffContext(req);
        if (!context) {
            res.status(403).json({ success: false, message: 'Institute staff access is required' });
            return;
        }
        if ((0, userScope_1.isUserScopeRestricted)(req)) {
            res.status(403).json({ success: false, message: 'Permission denied: institute-wide exam categories require unrestricted access.' });
            return;
        }
        if (!uuidSchema.safeParse(req.params.id).success) {
            res.status(400).json({ success: false, message: 'A valid exam category ID is required' });
            return;
        }
        try {
            await (0, exports.ensureExamTypeTable)();
            const result = await db_1.default.query(`DELETE FROM public.institute_exam_types
         WHERE id = $1::uuid AND institute_id = $2::uuid
         RETURNING id`, [req.params.id, context.instituteId]);
            if (result.rows.length === 0) {
                res.status(404).json({ success: false, message: 'Exam category not found' });
                return;
            }
            res.json({
                success: true,
                data: { id: result.rows[0].id },
                message: 'Exam category deleted successfully.',
            });
        }
        catch (error) {
            if (typeof error === 'object' &&
                error !== null &&
                'code' in error &&
                error.code === '23503') {
                res.status(409).json({
                    success: false,
                    message: 'This category is used by an exam or exam draft and cannot be deleted.',
                });
                return;
            }
            sendError(res, error, 'Unable to delete exam category');
        }
    },
};
exports.default = examTypeService;
//# sourceMappingURL=examTypeService.js.map