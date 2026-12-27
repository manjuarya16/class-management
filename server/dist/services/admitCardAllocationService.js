"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getExamGroupKey = exports.ensureAdmitCardTemplatesTable = exports.ensureAdmitCardAvailabilityTable = exports.ensureAllocationTable = void 0;
const pino_1 = __importDefault(require("pino"));
const zod_1 = require("zod");
const db_1 = __importDefault(require("@src/db/db"));
const userScope_1 = require("@src/utils/userScope");
const logger = (0, pino_1.default)();
const uuidSchema = zod_1.z.string().uuid();
const templateSchema = zod_1.z.enum([
    "classic",
    "modern",
    "formal",
    "photo",
    "compact",
    "custom",
]);
const themeColorsSchema = zod_1.z.object({
    accent: zod_1.z.string().regex(/^#[0-9a-fA-F]{6}$/),
    surface: zod_1.z.string().regex(/^#[0-9a-fA-F]{6}$/),
});
const defaultThemeColors = { accent: "#4f46e5", surface: "#eef2ff" };
const textConfigSchema = zod_1.z.object({
    studentSectionHeading: zod_1.z.string().trim().max(100),
    candidateNameLabel: zod_1.z.string().trim().max(100),
    rollNumberLabel: zod_1.z.string().trim().max(100),
    admissionNumberLabel: zod_1.z.string().trim().max(100),
    courseLabel: zod_1.z.string().trim().max(100),
    scheduleSectionHeading: zod_1.z.string().trim().max(100),
    subjectColumnLabel: zod_1.z.string().trim().max(100),
    dateColumnLabel: zod_1.z.string().trim().max(100),
    timeColumnLabel: zod_1.z.string().trim().max(100),
    venueColumnLabel: zod_1.z.string().trim().max(100),
    invigilatorColumnLabel: zod_1.z.string().trim().max(100),
    instructionsHeading: zod_1.z.string().trim().max(100),
    instructions: zod_1.z.string().trim().max(500),
    studentSignatureLabel: zod_1.z.string().trim().max(100),
    authoritySignatureLabel: zod_1.z.string().trim().max(100),
    showQrCode: zod_1.z.boolean(),
});
const availabilityDateSchema = zod_1.z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine(value => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
    new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value);
const availabilitySettingsSchema = zod_1.z.object({
    enabled: zod_1.z.boolean(),
    availability_mode: zod_1.z.enum(["scheduled", "manual"]),
    available_from: availabilityDateSchema.nullable(),
    available_time: zod_1.z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
    download_deadline: availabilityDateSchema.nullable(),
    allow_download: zod_1.z.boolean(),
    notify_students: zod_1.z.boolean(),
    allow_redownload: zod_1.z.boolean(),
    manual_published: zod_1.z.boolean(),
}).superRefine((settings, context) => {
    if (settings.enabled && settings.availability_mode === "scheduled" && !settings.available_from) {
        context.addIssue({
            code: "custom",
            path: ["available_from"],
            message: "Select the date when admit cards become available.",
        });
    }
    if (settings.available_from &&
        settings.download_deadline &&
        settings.download_deadline < settings.available_from) {
        context.addIssue({
            code: "custom",
            path: ["download_deadline"],
            message: "The download deadline must be on or after the availability date.",
        });
    }
});
const defaultAvailabilitySettings = {
    enabled: true,
    availability_mode: "scheduled",
    available_from: null,
    available_time: "09:00",
    download_deadline: null,
    allow_download: true,
    notify_students: true,
    allow_redownload: false,
    manual_published: false,
};
let tableReady = null;
let settingsTableReady = null;
let templatesTableReady = null;
let availabilityTableReady = null;
const ensureAllocationTable = async () => {
    if (!tableReady) {
        tableReady = db_1.default
            .query(`
        CREATE TABLE IF NOT EXISTS public.student_exam_admit_card_allocations (
          institute_id UUID NOT NULL,
          exam_group_key TEXT NOT NULL,
          template_id UUID,
          template_key VARCHAR(20) NOT NULL
            CHECK (template_key IN ('classic', 'modern', 'formal', 'photo', 'compact', 'custom')),
          text_config JSONB NOT NULL DEFAULT '{}'::jsonb,
          custom_theme_colors JSONB NOT NULL DEFAULT '{"accent":"#4f46e5","surface":"#eef2ff"}'::jsonb,
          updated_by UUID,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          PRIMARY KEY (institute_id, exam_group_key)
        )
      `)
            .then(() => db_1.default.query(`ALTER TABLE public.student_exam_admit_card_allocations
           ADD COLUMN IF NOT EXISTS text_config JSONB NOT NULL DEFAULT '{}'::jsonb`))
            .then(() => db_1.default.query(`ALTER TABLE public.student_exam_admit_card_allocations
           ADD COLUMN IF NOT EXISTS template_id UUID`))
            .then(() => db_1.default.query(`
          ALTER TABLE public.student_exam_admit_card_allocations
            ADD COLUMN IF NOT EXISTS custom_theme_colors JSONB NOT NULL
            DEFAULT '{"accent":"#4f46e5","surface":"#eef2ff"}'::jsonb
        `))
            .then(() => db_1.default.query(`
          ALTER TABLE public.student_exam_admit_card_allocations
            DROP CONSTRAINT IF EXISTS student_exam_admit_card_allocations_template_key_check;
          ALTER TABLE public.student_exam_admit_card_allocations
            ADD CONSTRAINT student_exam_admit_card_allocations_template_key_check
            CHECK (template_key IN ('classic', 'modern', 'formal', 'photo', 'compact', 'custom'));
        `))
            .then(() => undefined)
            .catch((error) => {
            tableReady = null;
            throw error;
        });
    }
    await tableReady;
};
exports.ensureAllocationTable = ensureAllocationTable;
const ensureAdmitCardAvailabilityTable = async () => {
    if (!availabilityTableReady) {
        availabilityTableReady = db_1.default.query(`
      CREATE TABLE IF NOT EXISTS public.student_exam_admit_card_availability (
        institute_id UUID NOT NULL,
        exam_group_key TEXT NOT NULL,
        enabled BOOLEAN NOT NULL DEFAULT true,
        availability_mode VARCHAR(20) NOT NULL DEFAULT 'scheduled'
          CHECK (availability_mode IN ('scheduled', 'manual')),
        available_from DATE,
        available_time TIME NOT NULL DEFAULT '09:00',
        download_deadline DATE,
        allow_download BOOLEAN NOT NULL DEFAULT true,
        notify_students BOOLEAN NOT NULL DEFAULT true,
        allow_redownload BOOLEAN NOT NULL DEFAULT false,
        manual_published BOOLEAN NOT NULL DEFAULT false,
        updated_by UUID,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (institute_id, exam_group_key)
      )
    `).then(() => undefined).catch((error) => {
            availabilityTableReady = null;
            throw error;
        });
    }
    await availabilityTableReady;
};
exports.ensureAdmitCardAvailabilityTable = ensureAdmitCardAvailabilityTable;
const ensureTemplateSettingsTable = async () => {
    if (!settingsTableReady) {
        settingsTableReady = db_1.default
            .query(`
        CREATE TABLE IF NOT EXISTS public.student_exam_admit_card_template_settings (
          institute_id UUID PRIMARY KEY,
          template_key VARCHAR(20) NOT NULL
            CONSTRAINT student_exam_admit_card_template_settings_template_key_check
            CHECK (template_key IN ('classic', 'modern', 'formal', 'photo', 'compact', 'custom')),
          text_config JSONB NOT NULL DEFAULT '{}'::jsonb,
          custom_theme_colors JSONB NOT NULL DEFAULT '{"accent":"#4f46e5","surface":"#eef2ff"}'::jsonb,
          updated_by UUID,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )
      `)
            .then(() => db_1.default.query(`
          ALTER TABLE public.student_exam_admit_card_template_settings
            ADD COLUMN IF NOT EXISTS custom_theme_colors JSONB NOT NULL
            DEFAULT '{"accent":"#4f46e5","surface":"#eef2ff"}'::jsonb
        `))
            .then(() => db_1.default.query(`
          ALTER TABLE public.student_exam_admit_card_template_settings
            DROP CONSTRAINT IF EXISTS student_exam_admit_card_template_settings_template_key_check;
          ALTER TABLE public.student_exam_admit_card_template_settings
            ADD CONSTRAINT student_exam_admit_card_template_settings_template_key_check
            CHECK (template_key IN ('classic', 'modern', 'formal', 'photo', 'compact', 'custom'));
        `))
            .then(() => undefined)
            .catch((error) => {
            settingsTableReady = null;
            throw error;
        });
    }
    await settingsTableReady;
};
const ensureAdmitCardTemplatesTable = async () => {
    if (!templatesTableReady) {
        templatesTableReady = (async () => {
            await ensureTemplateSettingsTable();
            await db_1.default.query(`
        CREATE TABLE IF NOT EXISTS public.student_exam_admit_card_templates (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          institute_id UUID NOT NULL,
          name VARCHAR(100) NOT NULL,
          template_key VARCHAR(20) NOT NULL
            CHECK (template_key IN ('classic', 'modern', 'formal', 'photo', 'compact', 'custom')),
          text_config JSONB NOT NULL DEFAULT '{}'::jsonb,
          custom_theme_colors JSONB NOT NULL DEFAULT '{"accent":"#4f46e5","surface":"#eef2ff"}'::jsonb,
          created_by UUID,
          updated_by UUID,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )
      `);
            await db_1.default.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS student_exam_admit_card_templates_name_idx
          ON public.student_exam_admit_card_templates (institute_id, lower(name))
      `);
            await db_1.default.query(`
        INSERT INTO public.student_exam_admit_card_templates (
          institute_id, name, template_key, text_config, custom_theme_colors,
          created_by, updated_by, created_at, updated_at
        )
        SELECT settings.institute_id, 'Default Template', settings.template_key,
               settings.text_config, settings.custom_theme_colors,
               settings.updated_by, settings.updated_by, settings.updated_at, settings.updated_at
        FROM public.student_exam_admit_card_template_settings AS settings
        WHERE NOT EXISTS (
          SELECT 1
          FROM public.student_exam_admit_card_templates AS template
          WHERE template.institute_id = settings.institute_id
        )
      `);
        })().catch((error) => {
            templatesTableReady = null;
            throw error;
        });
    }
    await templatesTableReady;
};
exports.ensureAdmitCardTemplatesTable = ensureAdmitCardTemplatesTable;
const isUniqueViolation = (error) => typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "23505";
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
    const scheduled = await db_1.default.query(`SELECT e.title,
            e.course_id::text AS course_id,
            e.branch_id::text AS branch_id,
            e.branch_ids,
            e.batch_id::text AS batch_id,
            e.exam_type_id::text AS exam_type_id,
            COALESCE(exam_type.academic_year, '') AS academic_year
     FROM public.student_exams AS e
     LEFT JOIN public.institute_exam_types AS exam_type
       ON exam_type.id = e.exam_type_id AND exam_type.institute_id = e.institute_id
     WHERE e.id = $1::uuid
       AND e.institute_id = $2::uuid
       AND e.course_id IS NOT NULL
       AND e.exam_type_id IS NOT NULL`, [examId, instituteId]);
    if (scheduled.rows[0])
        return scheduled.rows[0];
    const draft = await db_1.default.query(`SELECT draft.title,
            draft.course_id::text AS course_id,
            draft.branch_ids,
            configuration.batch_id::text AS batch_id,
            draft.exam_type_id::text AS exam_type_id,
            exam_type.academic_year
     FROM public.student_exam_drafts AS draft
     JOIN public.institute_exam_types AS exam_type
       ON exam_type.id = draft.exam_type_id AND exam_type.institute_id = draft.institute_id
     JOIN public.institute_exam_configurations AS configuration
       ON configuration.institute_id = draft.institute_id
      AND configuration.course_id = draft.course_id
      AND configuration.exam_type_id = draft.exam_type_id
      AND configuration.academic_year = exam_type.academic_year
      AND configuration.batch_id IS NOT DISTINCT FROM $3::uuid
     WHERE draft.id = $1::uuid AND draft.institute_id = $2::uuid`, [examId, instituteId, batchId]);
    return draft.rows[0] || null;
};
const getExamGroupKey = (exam) => JSON.stringify(exam.branch_ids?.length
    ? [
        exam.title,
        exam.course_id,
        exam.batch_id || "",
        exam.exam_type_id,
        exam.academic_year,
        [...exam.branch_ids].sort(),
    ]
    : [
        exam.title,
        exam.course_id,
        exam.batch_id || "",
        exam.exam_type_id,
        exam.academic_year,
    ]);
exports.getExamGroupKey = getExamGroupKey;
const getIdentityOrRespond = async (req, res) => {
    const parsedExamId = uuidSchema.safeParse(req.params.examId);
    if (!parsedExamId.success) {
        res.status(400).json({ success: false, message: "Invalid exam ID" });
        return null;
    }
    const context = getUserContext(req);
    if (!context) {
        res.status(401).json({
            success: false,
            message: "A valid institution session is required",
        });
        return null;
    }
    const rawBatchId = req.method === "GET" ? req.query.batch_id : req.body?.batch_id;
    let batchId = null;
    if (rawBatchId !== undefined && rawBatchId !== null && rawBatchId !== "") {
        const parsedBatchId = uuidSchema.safeParse(rawBatchId);
        if (!parsedBatchId.success) {
            res
                .status(400)
                .json({ success: false, message: "Invalid exam batch ID" });
            return null;
        }
        batchId = parsedBatchId.data;
    }
    const identity = await getExamIdentity(parsedExamId.data, context.instituteId, batchId);
    if (!identity) {
        res.status(404).json({
            success: false,
            message: "Save the subject configuration or schedule this exam before assigning a template.",
        });
        return null;
    }
    const scope = (0, userScope_1.getUserScope)(req);
    const branchRes = identity.batch_id
        ? await db_1.default.query(`SELECT COALESCE(b.branch_id, c.branch_id) AS branch_id
         FROM public.batches b
         JOIN public.courses c ON c.id = b.course_id
         WHERE b.id = $1::uuid AND b.institute_id = $2::uuid LIMIT 1`, [identity.batch_id, context.instituteId])
        : await db_1.default.query(`SELECT branch_id FROM public.courses WHERE id = $1::uuid AND institute_id = $2::uuid LIMIT 1`, [identity.course_id, context.instituteId]);
    const canAccess = await (0, userScope_1.canAccessScopedRecord)(db_1.default, context.instituteId, scope, branchRes.rows[0]?.branch_id ?? null, identity.batch_id, { recordCourseId: identity.course_id });
    if (!canAccess) {
        res.status(403).json({
            success: false,
            message: "Permission denied: this exam is outside your assigned branch, course, or batch scope.",
        });
        return null;
    }
    return { identity, groupKey: (0, exports.getExamGroupKey)(identity) };
};
const admitCardAllocationService = {
    listTemplates: async (req, res) => {
        const context = getUserContext(req);
        if (!context) {
            res.status(401).json({
                success: false,
                message: "A valid institution session is required",
            });
            return;
        }
        try {
            await (0, exports.ensureAdmitCardTemplatesTable)();
            const result = await db_1.default.query(`SELECT id::text, name, template_key, text_config, custom_theme_colors,
                created_at, updated_at
         FROM public.student_exam_admit_card_templates
         WHERE institute_id = $1::uuid
         ORDER BY updated_at DESC, name ASC`, [context.instituteId]);
            res.status(200).json({ success: true, data: result.rows });
        }
        catch (error) {
            logger.error({ error }, "Could not load admit card templates");
            res.status(500).json({
                success: false,
                message: "Unable to load admit card templates",
            });
        }
    },
    getTemplate: async (req, res) => {
        const context = getUserContext(req);
        if (!context) {
            res.status(401).json({
                success: false,
                message: "A valid institution session is required",
            });
            return;
        }
        const parsedId = uuidSchema.safeParse(req.params.templateId);
        if (!parsedId.success) {
            res.status(400).json({ success: false, message: "Invalid template ID" });
            return;
        }
        try {
            await (0, exports.ensureAdmitCardTemplatesTable)();
            const result = await db_1.default.query(`SELECT id::text, name, template_key, text_config, custom_theme_colors,
                created_at, updated_at
         FROM public.student_exam_admit_card_templates
         WHERE id = $1::uuid AND institute_id = $2::uuid`, [parsedId.data, context.instituteId]);
            if (!result.rows[0]) {
                res.status(404).json({ success: false, message: "Template not found" });
                return;
            }
            res.status(200).json({ success: true, data: result.rows[0] });
        }
        catch (error) {
            logger.error({ error }, "Could not load admit card template");
            res.status(500).json({
                success: false,
                message: "Unable to load admit card template",
            });
        }
    },
    createTemplate: async (req, res) => {
        const context = getUserContext(req);
        if (!context) {
            res.status(401).json({
                success: false,
                message: "A valid institution session is required",
            });
            return;
        }
        if ((0, userScope_1.isUserScopeRestricted)(req)) {
            res.status(403).json({ success: false, message: "Permission denied: institute-wide admit card templates require unrestricted access." });
            return;
        }
        const parsedTemplate = zod_1.z
            .object({
            name: zod_1.z.string().trim().min(1).max(100),
            template_key: templateSchema,
            text_config: textConfigSchema.partial().optional(),
            custom_theme_colors: themeColorsSchema.optional(),
        })
            .safeParse(req.body);
        if (!parsedTemplate.success) {
            res.status(400).json({
                success: false,
                message: "Enter a template name and select a valid admit card design",
            });
            return;
        }
        try {
            await (0, exports.ensureAdmitCardTemplatesTable)();
            const result = await db_1.default.query(`INSERT INTO public.student_exam_admit_card_templates (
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
                JSON.stringify(parsedTemplate.data.custom_theme_colors || defaultThemeColors),
                context.staffId,
            ]);
            res.status(201).json({
                success: true,
                data: result.rows[0],
                message: "Admit card template created.",
            });
        }
        catch (error) {
            if (isUniqueViolation(error)) {
                res.status(409).json({
                    success: false,
                    message: "A template with this name already exists.",
                });
                return;
            }
            logger.error({ error }, "Could not create admit card template");
            res.status(500).json({
                success: false,
                message: "Unable to create admit card template",
            });
        }
    },
    updateTemplate: async (req, res) => {
        const context = getUserContext(req);
        if (!context) {
            res.status(401).json({
                success: false,
                message: "A valid institution session is required",
            });
            return;
        }
        if ((0, userScope_1.isUserScopeRestricted)(req)) {
            res.status(403).json({ success: false, message: "Permission denied: institute-wide admit card templates require unrestricted access." });
            return;
        }
        const parsedId = uuidSchema.safeParse(req.params.templateId);
        const parsedTemplate = zod_1.z
            .object({
            name: zod_1.z.string().trim().min(1).max(100),
            template_key: templateSchema,
            text_config: textConfigSchema.partial().optional(),
            custom_theme_colors: themeColorsSchema.optional(),
        })
            .safeParse(req.body);
        if (!parsedId.success || !parsedTemplate.success) {
            res.status(400).json({
                success: false,
                message: "Enter a template name and select a valid admit card design",
            });
            return;
        }
        try {
            await (0, exports.ensureAdmitCardTemplatesTable)();
            const result = await db_1.default.query(`UPDATE public.student_exam_admit_card_templates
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
                JSON.stringify(parsedTemplate.data.custom_theme_colors || defaultThemeColors),
                context.staffId,
            ]);
            if (!result.rows[0]) {
                res.status(404).json({ success: false, message: "Template not found" });
                return;
            }
            res.status(200).json({
                success: true,
                data: result.rows[0],
                message: "Admit card template updated.",
            });
        }
        catch (error) {
            if (isUniqueViolation(error)) {
                res.status(409).json({
                    success: false,
                    message: "A template with this name already exists.",
                });
                return;
            }
            logger.error({ error }, "Could not update admit card template");
            res.status(500).json({
                success: false,
                message: "Unable to update admit card template",
            });
        }
    },
    deleteTemplate: async (req, res) => {
        const context = getUserContext(req);
        if (!context) {
            res.status(401).json({
                success: false,
                message: "A valid institution session is required",
            });
            return;
        }
        if ((0, userScope_1.isUserScopeRestricted)(req)) {
            res.status(403).json({ success: false, message: "Permission denied: institute-wide admit card templates require unrestricted access." });
            return;
        }
        const parsedId = uuidSchema.safeParse(req.params.templateId);
        if (!parsedId.success) {
            res.status(400).json({ success: false, message: "Invalid template ID" });
            return;
        }
        try {
            await (0, exports.ensureAdmitCardTemplatesTable)();
            const result = await db_1.default.query(`DELETE FROM public.student_exam_admit_card_templates
         WHERE id = $1::uuid AND institute_id = $2::uuid
         RETURNING id::text`, [parsedId.data, context.instituteId]);
            if (!result.rows[0]) {
                res.status(404).json({ success: false, message: "Template not found" });
                return;
            }
            res.status(200).json({
                success: true,
                data: { id: result.rows[0].id },
                message: "Admit card template deleted.",
            });
        }
        catch (error) {
            logger.error({ error }, "Could not delete admit card template");
            res.status(500).json({
                success: false,
                message: "Unable to delete admit card template",
            });
        }
    },
    getSettings: async (req, res) => {
        const context = getUserContext(req);
        if (!context) {
            res.status(401).json({
                success: false,
                message: "A valid institution session is required",
            });
            return;
        }
        try {
            await ensureTemplateSettingsTable();
            const result = await db_1.default.query(`SELECT template_key, text_config, custom_theme_colors
         FROM public.student_exam_admit_card_template_settings
         WHERE institute_id = $1::uuid`, [context.instituteId]);
            res.status(200).json({
                success: true,
                data: result.rows[0] || null,
            });
        }
        catch (error) {
            logger.error({ error }, "Could not load admit card template settings");
            res.status(500).json({
                success: false,
                message: "Unable to load admit card template settings",
            });
        }
    },
    saveSettings: async (req, res) => {
        const context = getUserContext(req);
        if (!context) {
            res.status(401).json({
                success: false,
                message: "A valid institution session is required",
            });
            return;
        }
        if ((0, userScope_1.isUserScopeRestricted)(req)) {
            res.status(403).json({ success: false, message: "Permission denied: institute-wide admit card settings require unrestricted access." });
            return;
        }
        const parsedSettings = zod_1.z
            .object({
            template_key: templateSchema,
            text_config: textConfigSchema.partial().optional(),
            custom_theme_colors: themeColorsSchema.optional(),
        })
            .safeParse(req.body);
        if (!parsedSettings.success) {
            res.status(400).json({
                success: false,
                message: "Select a valid admit card template",
            });
            return;
        }
        try {
            await ensureTemplateSettingsTable();
            const result = await db_1.default.query(`INSERT INTO public.student_exam_admit_card_template_settings (
           institute_id, template_key, text_config, custom_theme_colors, updated_by, updated_at
         )
         VALUES ($1::uuid, $2, $3::jsonb, $4::jsonb, $5::uuid, now())
         ON CONFLICT (institute_id)
         DO UPDATE SET
           template_key = EXCLUDED.template_key,
           text_config = EXCLUDED.text_config,
           custom_theme_colors = EXCLUDED.custom_theme_colors,
           updated_by = EXCLUDED.updated_by,
           updated_at = now()
         RETURNING template_key, text_config, custom_theme_colors`, [
                context.instituteId,
                parsedSettings.data.template_key,
                JSON.stringify(parsedSettings.data.text_config || {}),
                JSON.stringify(parsedSettings.data.custom_theme_colors || defaultThemeColors),
                context.staffId,
            ]);
            res.status(200).json({
                success: true,
                data: result.rows[0],
                message: "Admit card template settings saved.",
            });
        }
        catch (error) {
            logger.error({ error }, "Could not save admit card template settings");
            res.status(500).json({
                success: false,
                message: "Unable to save admit card template settings",
            });
        }
    },
    get: async (req, res) => {
        const context = getUserContext(req);
        if (!context) {
            res.status(401).json({
                success: false,
                message: "A valid institution session is required",
            });
            return;
        }
        try {
            await (0, exports.ensureAdmitCardTemplatesTable)();
            await (0, exports.ensureAllocationTable)();
            const exam = await getIdentityOrRespond(req, res);
            if (!exam)
                return;
            const result = await db_1.default.query(`SELECT template.id::text AS template_id,
                template.name AS template_name,
                COALESCE(template.template_key, allocation.template_key) AS template_key,
                COALESCE(template.text_config, allocation.text_config) AS text_config,
                COALESCE(template.custom_theme_colors, allocation.custom_theme_colors) AS custom_theme_colors
         FROM public.student_exam_admit_card_allocations AS allocation
         LEFT JOIN public.student_exam_admit_card_templates AS template
           ON template.id = allocation.template_id
          AND template.institute_id = allocation.institute_id
         WHERE allocation.institute_id = $1::uuid
           AND allocation.exam_group_key = $2`, [context.instituteId, exam.groupKey]);
            res.status(200).json({
                success: true,
                data: result.rows[0] || null,
            });
        }
        catch (error) {
            logger.error({ error }, "Could not load admit card allocation");
            res.status(500).json({
                success: false,
                message: "Unable to load admit card allocation",
            });
        }
    },
    getAvailability: async (req, res) => {
        const context = getUserContext(req);
        if (!context) {
            res.status(401).json({ success: false, message: "A valid institution session is required" });
            return;
        }
        try {
            await (0, exports.ensureAdmitCardAvailabilityTable)();
            const exam = await getIdentityOrRespond(req, res);
            if (!exam)
                return;
            const result = await db_1.default.query(`SELECT enabled, availability_mode, available_from::text AS available_from,
                to_char(available_time, 'HH24:MI') AS available_time,
                download_deadline::text AS download_deadline, allow_download,
                notify_students, allow_redownload, manual_published
         FROM public.student_exam_admit_card_availability
         WHERE institute_id = $1::uuid AND exam_group_key = $2`, [context.instituteId, exam.groupKey]);
            res.status(200).json({
                success: true,
                data: result.rows[0] || defaultAvailabilitySettings,
            });
        }
        catch (error) {
            logger.error({ error }, "Could not load admit card availability settings");
            res.status(500).json({ success: false, message: "Unable to load admit card availability settings" });
        }
    },
    saveAvailability: async (req, res) => {
        const context = getUserContext(req);
        if (!context) {
            res.status(401).json({ success: false, message: "A valid institution session is required" });
            return;
        }
        const parsedSettings = availabilitySettingsSchema.safeParse(req.body);
        if (!parsedSettings.success) {
            res.status(400).json({
                success: false,
                message: parsedSettings.error.issues[0]?.message || "Enter valid admit card availability settings",
            });
            return;
        }
        try {
            await (0, exports.ensureAdmitCardAvailabilityTable)();
            const exam = await getIdentityOrRespond(req, res);
            if (!exam)
                return;
            const settings = parsedSettings.data;
            const result = await db_1.default.query(`INSERT INTO public.student_exam_admit_card_availability (
           institute_id, exam_group_key, enabled, availability_mode, available_from,
           available_time, download_deadline, allow_download, notify_students,
           allow_redownload, manual_published, updated_by, updated_at
         )
         VALUES (
           $1::uuid, $2, $3, $4, $5::date, $6::time, $7::date, $8, $9,
           $10, $11, $12::uuid, now()
         )
         ON CONFLICT (institute_id, exam_group_key)
         DO UPDATE SET
           enabled = EXCLUDED.enabled,
           availability_mode = EXCLUDED.availability_mode,
           available_from = EXCLUDED.available_from,
           available_time = EXCLUDED.available_time,
           download_deadline = EXCLUDED.download_deadline,
           allow_download = EXCLUDED.allow_download,
           notify_students = EXCLUDED.notify_students,
           allow_redownload = EXCLUDED.allow_redownload,
           manual_published = EXCLUDED.manual_published,
           updated_by = EXCLUDED.updated_by,
           updated_at = now()
         RETURNING enabled, availability_mode, available_from::text AS available_from,
                   to_char(available_time, 'HH24:MI') AS available_time,
                   download_deadline::text AS download_deadline, allow_download,
                   notify_students, allow_redownload, manual_published`, [
                context.instituteId,
                exam.groupKey,
                settings.enabled,
                settings.availability_mode,
                settings.available_from,
                settings.available_time,
                settings.download_deadline,
                settings.allow_download,
                settings.notify_students,
                settings.allow_redownload,
                settings.availability_mode === "manual" && settings.manual_published,
                context.staffId,
            ]);
            res.status(200).json({
                success: true,
                data: result.rows[0],
                message: "Admit card availability settings saved.",
            });
        }
        catch (error) {
            logger.error({ error }, "Could not save admit card availability settings");
            res.status(500).json({ success: false, message: "Unable to save admit card availability settings" });
        }
    },
    save: async (req, res) => {
        const context = getUserContext(req);
        if (!context) {
            res.status(401).json({
                success: false,
                message: "A valid institution session is required",
            });
            return;
        }
        const parsedTemplate = zod_1.z
            .union([
            zod_1.z.object({
                template_id: uuidSchema,
                text_config: textConfigSchema.partial().optional(),
                custom_theme_colors: themeColorsSchema.optional(),
            }),
            zod_1.z.object({
                template_key: templateSchema,
                text_config: textConfigSchema.partial().optional(),
                custom_theme_colors: themeColorsSchema.optional(),
            }),
        ])
            .safeParse(req.body);
        if (!parsedTemplate.success) {
            res.status(400).json({
                success: false,
                message: "Select a valid saved admit card template",
            });
            return;
        }
        try {
            let templateId = null;
            let templateKey;
            let textConfig;
            let customThemeColors;
            if ("template_id" in parsedTemplate.data) {
                await (0, exports.ensureAdmitCardTemplatesTable)();
                const selectedTemplate = await db_1.default.query(`SELECT template_key, text_config, custom_theme_colors
           FROM public.student_exam_admit_card_templates
           WHERE id = $1::uuid AND institute_id = $2::uuid`, [parsedTemplate.data.template_id, context.instituteId]);
                if (!selectedTemplate.rows[0]) {
                    res.status(404).json({
                        success: false,
                        message: "The selected admit card template was not found",
                    });
                    return;
                }
                templateId = parsedTemplate.data.template_id;
                templateKey = selectedTemplate.rows[0].template_key;
                textConfig = selectedTemplate.rows[0].text_config;
                customThemeColors = selectedTemplate.rows[0].custom_theme_colors;
            }
            else {
                templateKey = parsedTemplate.data.template_key;
                textConfig = parsedTemplate.data.text_config || {};
                customThemeColors =
                    parsedTemplate.data.custom_theme_colors || defaultThemeColors;
            }
            await (0, exports.ensureAllocationTable)();
            const exam = await getIdentityOrRespond(req, res);
            if (!exam)
                return;
            if (!exam.identity.batch_id && (0, userScope_1.isUserScopeRestricted)(req)) {
                const scope = (0, userScope_1.getUserScope)(req);
                const batchParams = [context.instituteId, exam.identity.course_id];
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
                            message: "Permission denied: cannot modify admit card allocation for a course-wide exam shared outside your scope.",
                        });
                        return;
                    }
                }
            }
            const result = await db_1.default.query(`INSERT INTO public.student_exam_admit_card_allocations (
           institute_id, exam_group_key, template_id, template_key, text_config,
           custom_theme_colors, updated_by, updated_at
         )
         VALUES ($1::uuid, $2, $3::uuid, $4, $5::jsonb, $6::jsonb, $7::uuid, now())
         ON CONFLICT (institute_id, exam_group_key)
         DO UPDATE SET
           template_id = EXCLUDED.template_id,
           template_key = EXCLUDED.template_key,
           text_config = EXCLUDED.text_config,
           custom_theme_colors = EXCLUDED.custom_theme_colors,
           updated_by = EXCLUDED.updated_by,
           updated_at = now()
         RETURNING template_id::text, template_key, text_config, custom_theme_colors`, [
                context.instituteId,
                exam.groupKey,
                templateId,
                templateKey,
                JSON.stringify(textConfig),
                JSON.stringify(customThemeColors),
                context.staffId,
            ]);
            res.status(200).json({
                success: true,
                data: result.rows[0],
                message: "Admit card template assigned to exam.",
            });
        }
        catch (error) {
            logger.error({ error }, "Could not save admit card allocation");
            res.status(500).json({
                success: false,
                message: "Unable to save admit card allocation",
            });
        }
    },
};
exports.default = admitCardAllocationService;
//# sourceMappingURL=admitCardAllocationService.js.map