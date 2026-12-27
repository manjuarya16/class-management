"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const pino_1 = __importDefault(require("pino"));
const zod_1 = require("zod");
const db_1 = __importDefault(require("@src/db/db"));
const userScope_1 = require("@src/utils/userScope");
const admitCardAllocationService_1 = require("@src/services/admitCardAllocationService");
const logger = (0, pino_1.default)();
const uuidSchema = zod_1.z.string().uuid();
const templateKeySchema = zod_1.z.enum(["classic", "modern", "formal", "compact", "custom"]);
const themeColorsSchema = zod_1.z.object({
    accent: zod_1.z.string().regex(/^#[0-9a-fA-F]{6}$/),
    surface: zod_1.z.string().regex(/^#[0-9a-fA-F]{6}$/),
});
const textConfigSchema = zod_1.z.object({
    reportTitle: zod_1.z.string().trim().max(100),
    summaryHeading: zod_1.z.string().trim().max(100),
    subjectTableHeading: zod_1.z.string().trim().max(100),
    totalMarksLabel: zod_1.z.string().trim().max(100),
    percentageLabel: zod_1.z.string().trim().max(100),
    gradeLabel: zod_1.z.string().trim().max(100),
    rankLabel: zod_1.z.string().trim().max(100),
    attendanceLabel: zod_1.z.string().trim().max(100),
    resultLabel: zod_1.z.string().trim().max(100),
    showRank: zod_1.z.boolean(),
    showAttendance: zod_1.z.boolean(),
});
const templateInputSchema = zod_1.z.object({
    name: zod_1.z.string().trim().min(1).max(100),
    template_key: templateKeySchema,
    text_config: textConfigSchema.partial().optional(),
    custom_theme_colors: themeColorsSchema,
});
const allocationInputSchema = zod_1.z.object({ template_id: uuidSchema });
let tablesReady = null;
const ensureTables = async () => {
    if (!tablesReady) {
        tablesReady = db_1.default
            .query(`
        CREATE TABLE IF NOT EXISTS public.student_exam_result_report_templates (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          institute_id UUID NOT NULL,
          name VARCHAR(100) NOT NULL,
          template_key VARCHAR(20) NOT NULL
            CHECK (template_key IN ('classic', 'modern', 'formal', 'compact', 'custom')),
          text_config JSONB NOT NULL DEFAULT '{}'::jsonb,
          custom_theme_colors JSONB NOT NULL
            DEFAULT '{"accent":"#4f46e5","surface":"#eef2ff"}'::jsonb,
          created_by UUID,
          updated_by UUID,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE UNIQUE INDEX IF NOT EXISTS student_exam_result_report_templates_name_idx
          ON public.student_exam_result_report_templates (institute_id, lower(name));
        CREATE TABLE IF NOT EXISTS public.student_exam_result_report_allocations (
          institute_id UUID NOT NULL,
          exam_group_key TEXT NOT NULL,
          template_id UUID REFERENCES public.student_exam_result_report_templates(id)
            ON DELETE SET NULL,
          updated_by UUID,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          PRIMARY KEY (institute_id, exam_group_key)
        );
      `)
            .then(() => undefined)
            .catch((error) => {
            tablesReady = null;
            throw error;
        });
    }
    await tablesReady;
};
const getUserContext = (req) => {
    const user = req.user;
    if (user?.user_type === "student" ||
        String(user?.role_name || "").toLowerCase() === "student" ||
        typeof user?.institute_id !== "string" ||
        !uuidSchema.safeParse(user.institute_id).success) {
        return null;
    }
    return {
        instituteId: user.institute_id,
        staffId: typeof user.id === "string" && uuidSchema.safeParse(user.id).success
            ? user.id
            : null,
    };
};
const getExamIdentity = async (examId, instituteId, batchId) => {
    const scheduled = await db_1.default.query(`SELECT exam.title,
            exam.course_id::text AS course_id,
            exam.batch_id::text AS batch_id,
            exam.exam_type_id::text AS exam_type_id,
            COALESCE(exam_type.academic_year, '') AS academic_year
     FROM public.student_exams AS exam
     LEFT JOIN public.institute_exam_types AS exam_type
       ON exam_type.id = exam.exam_type_id
      AND exam_type.institute_id = exam.institute_id
     WHERE exam.id = $1::uuid
       AND exam.institute_id = $2::uuid
       AND exam.course_id IS NOT NULL
       AND exam.exam_type_id IS NOT NULL`, [examId, instituteId]);
    if (scheduled.rows[0])
        return scheduled.rows[0];
    const draft = await db_1.default.query(`SELECT draft.title,
            draft.course_id::text AS course_id,
            configuration.batch_id::text AS batch_id,
            draft.exam_type_id::text AS exam_type_id,
            exam_type.academic_year
     FROM public.student_exam_drafts AS draft
     JOIN public.institute_exam_types AS exam_type
       ON exam_type.id = draft.exam_type_id
      AND exam_type.institute_id = draft.institute_id
     JOIN public.institute_exam_configurations AS configuration
       ON configuration.institute_id = draft.institute_id
      AND configuration.course_id = draft.course_id
      AND configuration.exam_type_id = draft.exam_type_id
      AND configuration.academic_year = exam_type.academic_year
      AND configuration.batch_id IS NOT DISTINCT FROM $3::uuid
     WHERE draft.id = $1::uuid
       AND draft.institute_id = $2::uuid`, [examId, instituteId, batchId]);
    return draft.rows[0] || null;
};
const getRequestedBatchId = (req) => {
    const rawBatchId = req.query.batch_id;
    if (rawBatchId === undefined || rawBatchId === "")
        return { value: null, invalid: false };
    const parsedBatchId = uuidSchema.safeParse(rawBatchId);
    return parsedBatchId.success
        ? { value: parsedBatchId.data, invalid: false }
        : { value: null, invalid: true };
};
const isUniqueViolation = (error) => typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "23505";
const examResultReportTemplateService = {
    listTemplates: async (req, res) => {
        const context = getUserContext(req);
        if (!context) {
            res.status(401).json({ success: false, message: "A valid institution session is required" });
            return;
        }
        try {
            await ensureTables();
            const result = await db_1.default.query(`SELECT id::text, name, template_key, text_config, custom_theme_colors,
                created_at, updated_at
         FROM public.student_exam_result_report_templates
         WHERE institute_id = $1::uuid
         ORDER BY updated_at DESC, name ASC`, [context.instituteId]);
            res.status(200).json({ success: true, data: result.rows });
        }
        catch (error) {
            logger.error({ error }, "Could not load result report templates");
            res.status(500).json({ success: false, message: "Unable to load result report templates" });
        }
    },
    getTemplate: async (req, res) => {
        const context = getUserContext(req);
        const parsedId = uuidSchema.safeParse(req.params.templateId);
        if (!context) {
            res.status(401).json({ success: false, message: "A valid institution session is required" });
            return;
        }
        if (!parsedId.success) {
            res.status(400).json({ success: false, message: "Invalid template ID" });
            return;
        }
        try {
            await ensureTables();
            const result = await db_1.default.query(`SELECT id::text, name, template_key, text_config, custom_theme_colors,
                created_at, updated_at
         FROM public.student_exam_result_report_templates
         WHERE id = $1::uuid AND institute_id = $2::uuid`, [parsedId.data, context.instituteId]);
            if (!result.rows[0]) {
                res.status(404).json({ success: false, message: "Template not found" });
                return;
            }
            res.status(200).json({ success: true, data: result.rows[0] });
        }
        catch (error) {
            logger.error({ error }, "Could not load result report template");
            res.status(500).json({ success: false, message: "Unable to load result report template" });
        }
    },
    createTemplate: async (req, res) => {
        const context = getUserContext(req);
        const parsedTemplate = templateInputSchema.safeParse(req.body);
        if (!context) {
            res.status(401).json({ success: false, message: "A valid institution session is required" });
            return;
        }
        if ((0, userScope_1.isUserScopeRestricted)(req)) {
            res.status(403).json({ success: false, message: "Permission denied: institute-wide result report templates require unrestricted access." });
            return;
        }
        if (!parsedTemplate.success) {
            res.status(400).json({
                success: false,
                message: "Enter a template name and choose a valid result report design",
            });
            return;
        }
        try {
            await ensureTables();
            const result = await db_1.default.query(`INSERT INTO public.student_exam_result_report_templates (
           institute_id, name, template_key, text_config, custom_theme_colors,
           created_by, updated_by
         )
         VALUES ($1::uuid, $2, $3, $4::jsonb, $5::jsonb, $6::uuid, $6::uuid)
         RETURNING id::text, name, template_key, text_config, custom_theme_colors,
                   created_at, updated_at`, [
                context.instituteId,
                parsedTemplate.data.name,
                parsedTemplate.data.template_key,
                JSON.stringify(parsedTemplate.data.text_config || {}),
                JSON.stringify(parsedTemplate.data.custom_theme_colors),
                context.staffId,
            ]);
            res.status(201).json({
                success: true,
                data: result.rows[0],
                message: "Result report template created.",
            });
        }
        catch (error) {
            if (isUniqueViolation(error)) {
                res.status(409).json({ success: false, message: "A template with this name already exists." });
                return;
            }
            logger.error({ error }, "Could not create result report template");
            res.status(500).json({ success: false, message: "Unable to create result report template" });
        }
    },
    updateTemplate: async (req, res) => {
        const context = getUserContext(req);
        const parsedId = uuidSchema.safeParse(req.params.templateId);
        const parsedTemplate = templateInputSchema.safeParse(req.body);
        if (!context) {
            res.status(401).json({ success: false, message: "A valid institution session is required" });
            return;
        }
        if ((0, userScope_1.isUserScopeRestricted)(req)) {
            res.status(403).json({ success: false, message: "Permission denied: institute-wide result report templates require unrestricted access." });
            return;
        }
        if (!parsedId.success || !parsedTemplate.success) {
            res.status(400).json({
                success: false,
                message: "Enter a template name and choose a valid result report design",
            });
            return;
        }
        try {
            await ensureTables();
            const result = await db_1.default.query(`UPDATE public.student_exam_result_report_templates
         SET name = $3,
             template_key = $4,
             text_config = $5::jsonb,
             custom_theme_colors = $6::jsonb,
             updated_by = $7::uuid,
             updated_at = now()
         WHERE id = $1::uuid AND institute_id = $2::uuid
         RETURNING id::text, name, template_key, text_config, custom_theme_colors,
                   created_at, updated_at`, [
                parsedId.data,
                context.instituteId,
                parsedTemplate.data.name,
                parsedTemplate.data.template_key,
                JSON.stringify(parsedTemplate.data.text_config || {}),
                JSON.stringify(parsedTemplate.data.custom_theme_colors),
                context.staffId,
            ]);
            if (!result.rows[0]) {
                res.status(404).json({ success: false, message: "Template not found" });
                return;
            }
            res.status(200).json({
                success: true,
                data: result.rows[0],
                message: "Result report template updated.",
            });
        }
        catch (error) {
            if (isUniqueViolation(error)) {
                res.status(409).json({ success: false, message: "A template with this name already exists." });
                return;
            }
            logger.error({ error }, "Could not update result report template");
            res.status(500).json({ success: false, message: "Unable to update result report template" });
        }
    },
    deleteTemplate: async (req, res) => {
        const context = getUserContext(req);
        const parsedId = uuidSchema.safeParse(req.params.templateId);
        if (!context) {
            res.status(401).json({ success: false, message: "A valid institution session is required" });
            return;
        }
        if ((0, userScope_1.isUserScopeRestricted)(req)) {
            res.status(403).json({ success: false, message: "Permission denied: institute-wide result report templates require unrestricted access." });
            return;
        }
        if (!parsedId.success) {
            res.status(400).json({ success: false, message: "Invalid template ID" });
            return;
        }
        try {
            await ensureTables();
            const result = await db_1.default.query(`DELETE FROM public.student_exam_result_report_templates
         WHERE id = $1::uuid AND institute_id = $2::uuid
         RETURNING id::text`, [parsedId.data, context.instituteId]);
            if (!result.rows[0]) {
                res.status(404).json({ success: false, message: "Template not found" });
                return;
            }
            res.status(200).json({
                success: true,
                data: { id: result.rows[0].id },
                message: "Result report template deleted.",
            });
        }
        catch (error) {
            logger.error({ error }, "Could not delete result report template");
            res.status(500).json({ success: false, message: "Unable to delete result report template" });
        }
    },
    getAllocation: async (req, res) => {
        const context = getUserContext(req);
        const parsedExamId = uuidSchema.safeParse(req.params.examId);
        if (!context) {
            res.status(401).json({ success: false, message: "A valid institution session is required" });
            return;
        }
        if (!parsedExamId.success) {
            res.status(400).json({ success: false, message: "Invalid exam ID" });
            return;
        }
        const requestedBatch = getRequestedBatchId(req);
        if (requestedBatch.invalid) {
            res.status(400).json({ success: false, message: "Invalid batch ID" });
            return;
        }
        try {
            await ensureTables();
            const identity = await getExamIdentity(parsedExamId.data, context.instituteId, requestedBatch.value);
            if (!identity) {
                res.status(404).json({ success: false, message: "Exam or exam draft not found" });
                return;
            }
            const scope = (0, userScope_1.getUserScope)(req);
            const branchRes = identity.batch_id
                ? await db_1.default.query(`SELECT COALESCE(b.branch_id, c.branch_id) AS branch_id FROM public.batches b JOIN public.courses c ON c.id = b.course_id WHERE b.id = $1::uuid AND b.institute_id = $2::uuid LIMIT 1`, [identity.batch_id, context.instituteId])
                : await db_1.default.query(`SELECT branch_id FROM public.courses WHERE id = $1::uuid AND institute_id = $2::uuid LIMIT 1`, [identity.course_id, context.instituteId]);
            if (!(await (0, userScope_1.canAccessScopedRecord)(db_1.default, context.instituteId, scope, branchRes.rows[0]?.branch_id ?? null, identity.batch_id, { recordCourseId: identity.course_id }))) {
                res.status(403).json({ success: false, message: "Permission denied: this exam is outside your assigned scope." });
                return;
            }
            const result = await db_1.default.query(`SELECT template.id::text AS id, template.name, template.template_key,
                template.text_config, template.custom_theme_colors,
                allocation.updated_at
         FROM public.student_exam_result_report_allocations AS allocation
         JOIN public.student_exam_result_report_templates AS template
           ON template.id = allocation.template_id
          AND template.institute_id = allocation.institute_id
         WHERE allocation.institute_id = $1::uuid
           AND allocation.exam_group_key = $2`, [context.instituteId, (0, admitCardAllocationService_1.getExamGroupKey)(identity)]);
            res.status(200).json({ success: true, data: result.rows[0] || null });
        }
        catch (error) {
            logger.error({ error }, "Could not load result report template allocation");
            res.status(500).json({
                success: false,
                message: "Unable to load result report template allocation",
            });
        }
    },
    saveAllocation: async (req, res) => {
        const context = getUserContext(req);
        const parsedExamId = uuidSchema.safeParse(req.params.examId);
        const parsedBody = allocationInputSchema.safeParse(req.body);
        if (!context) {
            res.status(401).json({ success: false, message: "A valid institution session is required" });
            return;
        }
        if (!parsedExamId.success || !parsedBody.success) {
            res.status(400).json({ success: false, message: "Select a valid result report template" });
            return;
        }
        const requestedBatch = getRequestedBatchId(req);
        if (requestedBatch.invalid) {
            res.status(400).json({ success: false, message: "Invalid batch ID" });
            return;
        }
        try {
            await ensureTables();
            const identity = await getExamIdentity(parsedExamId.data, context.instituteId, requestedBatch.value);
            if (!identity) {
                res.status(404).json({ success: false, message: "Exam or exam draft not found" });
                return;
            }
            const scope = (0, userScope_1.getUserScope)(req);
            const branchRes = identity.batch_id
                ? await db_1.default.query(`SELECT COALESCE(b.branch_id, c.branch_id) AS branch_id FROM public.batches b JOIN public.courses c ON c.id = b.course_id WHERE b.id = $1::uuid AND b.institute_id = $2::uuid LIMIT 1`, [identity.batch_id, context.instituteId])
                : await db_1.default.query(`SELECT branch_id FROM public.courses WHERE id = $1::uuid AND institute_id = $2::uuid LIMIT 1`, [identity.course_id, context.instituteId]);
            if (!(await (0, userScope_1.canAccessScopedRecord)(db_1.default, context.instituteId, scope, branchRes.rows[0]?.branch_id ?? null, identity.batch_id, { recordCourseId: identity.course_id }))) {
                res.status(403).json({ success: false, message: "Permission denied: this exam is outside your assigned scope." });
                return;
            }
            if (!identity.batch_id && (0, userScope_1.isUserScopeRestricted)(req)) {
                const batchParams = [context.instituteId, identity.course_id];
                const outConds = [];
                if (scope.isBatchRestricted) {
                    batchParams.push(scope.batchIds);
                    outConds.push(`NOT (id = ANY($${batchParams.length}::uuid[]))`);
                }
                if (scope.isBranchRestricted) {
                    batchParams.push(scope.branchIds);
                    outConds.push(`(branch_id IS NOT NULL AND NOT (branch_id = ANY($${batchParams.length}::uuid[])))`);
                }
                if (outConds.length > 0) {
                    const outRes = await db_1.default.query(`SELECT EXISTS (
               SELECT 1 FROM public.batches
               WHERE institute_id = $1::uuid AND course_id = $2::uuid AND (${outConds.join(' OR ')})
             ) AS has_other`, batchParams);
                    if (outRes.rows[0]?.has_other) {
                        res.status(403).json({
                            success: false,
                            message: "Permission denied: cannot modify result report allocation for a course-wide exam shared outside your scope.",
                        });
                        return;
                    }
                }
            }
            const template = await db_1.default.query(`SELECT id
         FROM public.student_exam_result_report_templates
         WHERE id = $1::uuid AND institute_id = $2::uuid`, [parsedBody.data.template_id, context.instituteId]);
            if (!template.rows[0]) {
                res.status(404).json({ success: false, message: "Result report template not found" });
                return;
            }
            await db_1.default.query(`INSERT INTO public.student_exam_result_report_allocations (
           institute_id, exam_group_key, template_id, updated_by, updated_at
         )
         VALUES ($1::uuid, $2, $3::uuid, $4::uuid, now())
         ON CONFLICT (institute_id, exam_group_key)
         DO UPDATE SET template_id = EXCLUDED.template_id,
                       updated_by = EXCLUDED.updated_by,
                       updated_at = now()`, [
                context.instituteId,
                (0, admitCardAllocationService_1.getExamGroupKey)(identity),
                parsedBody.data.template_id,
                context.staffId,
            ]);
            res.status(200).json({
                success: true,
                data: { template_id: parsedBody.data.template_id },
                message: "Result report template assigned to exam.",
            });
        }
        catch (error) {
            logger.error({ error }, "Could not assign result report template");
            res.status(500).json({
                success: false,
                message: "Unable to assign result report template",
            });
        }
    },
};
exports.default = examResultReportTemplateService;
//# sourceMappingURL=examResultReportTemplateService.js.map