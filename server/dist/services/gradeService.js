"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getActiveGradeRules = void 0;
const pino_1 = __importDefault(require("pino"));
const zod_1 = require("zod");
const db_1 = __importDefault(require("@src/db/db"));
const userScope_1 = require("@src/utils/userScope");
const logger = (0, pino_1.default)();
const uuidSchema = zod_1.z.string().uuid();
let tableReady = null;
const standardGradeScale = [
    { grade: "A+", marks_from: 90, marks_upto: 100, grade_points: 10 },
    { grade: "A", marks_from: 80, marks_upto: 89.99, grade_points: 9 },
    { grade: "B+", marks_from: 70, marks_upto: 79.99, grade_points: 8 },
    { grade: "B", marks_from: 60, marks_upto: 69.99, grade_points: 7 },
    { grade: "C", marks_from: 50, marks_upto: 59.99, grade_points: 6 },
    { grade: "D", marks_from: 35, marks_upto: 49.99, grade_points: 5 },
    { grade: "F", marks_from: 0, marks_upto: 34.99, grade_points: 0 },
];
const insertStandardGradeScale = async (client, instituteId, createdBy) => {
    for (const grade of standardGradeScale) {
        await client.query(`INSERT INTO public.institute_grades
         (institute_id, grade, marks_from, marks_upto, grade_points, status, description, created_by)
       VALUES ($1::uuid, $2, $3, $4, $5, 'active', $6, $7::uuid)`, [
            instituteId,
            grade.grade,
            grade.marks_from,
            grade.marks_upto,
            grade.grade_points,
            `${grade.marks_from}%–${grade.marks_upto}%`,
            createdBy,
        ]);
    }
};
const ensureGradeTable = async () => {
    if (!tableReady) {
        tableReady = db_1.default
            .query(`
        CREATE TABLE IF NOT EXISTS public.institute_grades (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          institute_id UUID NOT NULL,
          grade VARCHAR(50) NOT NULL,
          marks_from NUMERIC(5, 2) NOT NULL CHECK (marks_from >= 0 AND marks_from <= 100),
          marks_upto NUMERIC(5, 2) NOT NULL CHECK (marks_upto >= 0 AND marks_upto <= 100),
          grade_points NUMERIC(4, 2) NOT NULL CHECK (grade_points >= 0 AND grade_points <= 10),
          status VARCHAR(10) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
          description TEXT NOT NULL DEFAULT '',
          created_by UUID,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          CHECK (marks_from <= marks_upto)
        );
        CREATE UNIQUE INDEX IF NOT EXISTS institute_grades_name_unique
          ON public.institute_grades (institute_id, lower(grade));
        CREATE INDEX IF NOT EXISTS institute_grades_list
          ON public.institute_grades (institute_id, marks_from DESC);
      `)
            .then(() => undefined)
            .catch((error) => {
            tableReady = null;
            throw error;
        });
    }
    await tableReady;
};
const seedStandardGradeScaleIfEmpty = async (instituteId) => {
    const client = await db_1.default.connect();
    try {
        await client.query("BEGIN");
        await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
            `grades:${instituteId}`,
        ]);
        const existing = await client.query(`SELECT 1 FROM public.institute_grades WHERE institute_id = $1::uuid LIMIT 1`, [instituteId]);
        if (existing.rows.length === 0) {
            await insertStandardGradeScale(client, instituteId, null);
        }
        await client.query("COMMIT");
    }
    catch (error) {
        await client.query("ROLLBACK").catch(() => undefined);
        throw error;
    }
    finally {
        client.release();
    }
};
const getActiveGradeRules = async (instituteId, dbClient) => {
    await ensureGradeTable();
    if (dbClient) {
        await dbClient.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
            `grades:${instituteId}`,
        ]);
        const existing = await dbClient.query(`SELECT 1 FROM public.institute_grades WHERE institute_id = $1::uuid LIMIT 1`, [instituteId]);
        if (existing.rows.length === 0) {
            await insertStandardGradeScale(dbClient, instituteId, null);
        }
    }
    else {
        await seedStandardGradeScaleIfEmpty(instituteId);
    }
    const result = await (dbClient || db_1.default).query(`SELECT grade, marks_from, marks_upto
     FROM public.institute_grades
     WHERE institute_id = $1::uuid AND status = 'active'
     ORDER BY marks_from DESC, grade`, [instituteId]);
    return result.rows.map(grade => ({
        grade: grade.grade,
        marks_from: Number(grade.marks_from),
        marks_upto: Number(grade.marks_upto),
    }));
};
exports.getActiveGradeRules = getActiveGradeRules;
const getStaffContext = (req) => {
    const user = req.user;
    if (user?.user_type === "student" ||
        String(user?.role_name || "").toLowerCase() === "student" ||
        typeof user?.institute_id !== "string" ||
        !uuidSchema.safeParse(user.institute_id).success) {
        return null;
    }
    return {
        instituteId: user.institute_id,
        createdBy: typeof user.id === "string" && uuidSchema.safeParse(user.id).success
            ? user.id
            : null,
    };
};
const sendError = (res, error, message) => {
    logger.error({ error }, message);
    res.status(500).json({ success: false, message });
};
const hasOverlappingRange = async (client, instituteId, input, excludedGradeId) => {
    const result = await client.query(`SELECT id
     FROM public.institute_grades
     WHERE institute_id = $1::uuid
       AND marks_from <= $3 AND marks_upto >= $2
       AND ($4::uuid IS NULL OR id <> $4::uuid)
     LIMIT 1`, [instituteId, input.marks_from, input.marks_upto, excludedGradeId || null]);
    return result.rows.length > 0;
};
const sendDuplicateError = (res, error) => {
    if (typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "23505") {
        res.status(409).json({
            success: false,
            message: "A grade with this name already exists.",
        });
        return true;
    }
    return false;
};
const gradeService = {
    list: async (req, res) => {
        const context = getStaffContext(req);
        if (!context) {
            res
                .status(403)
                .json({ success: false, message: "Institute staff access is required" });
            return;
        }
        try {
            await ensureGradeTable();
            await seedStandardGradeScaleIfEmpty(context.instituteId);
            const result = await db_1.default.query(`SELECT id, grade, marks_from, marks_upto, grade_points, status,
                description, created_at, updated_at
         FROM public.institute_grades
         WHERE institute_id = $1::uuid
         ORDER BY marks_from DESC, grade`, [context.instituteId]);
            res.json({ success: true, data: result.rows });
        }
        catch (error) {
            sendError(res, error, "Unable to load grades");
        }
    },
    applyStandardScale: async (req, res) => {
        const context = getStaffContext(req);
        if (!context) {
            res
                .status(403)
                .json({ success: false, message: "Institute staff access is required" });
            return;
        }
        if ((0, userScope_1.isUserScopeRestricted)(req)) {
            res.status(403).json({ success: false, message: "Permission denied: institute-wide grading scales require unrestricted access." });
            return;
        }
        let client = null;
        try {
            await ensureGradeTable();
            client = await db_1.default.connect();
            await client.query("BEGIN");
            await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
                `grades:${context.instituteId}`,
            ]);
            await client.query(`DELETE FROM public.institute_grades WHERE institute_id = $1::uuid`, [context.instituteId]);
            await insertStandardGradeScale(client, context.instituteId, context.createdBy);
            const result = await client.query(`SELECT id, grade, marks_from, marks_upto, grade_points, status,
                description, created_at, updated_at
         FROM public.institute_grades
         WHERE institute_id = $1::uuid
         ORDER BY marks_from DESC, grade`, [context.instituteId]);
            await client.query("COMMIT");
            res.json({
                success: true,
                data: result.rows,
                message: "Standard grade scale applied successfully.",
            });
        }
        catch (error) {
            if (client)
                await client.query("ROLLBACK").catch(() => undefined);
            sendError(res, error, "Unable to apply the standard grade scale");
        }
        finally {
            client?.release();
        }
    },
    create: async (req, res) => {
        const context = getStaffContext(req);
        if (!context) {
            res
                .status(403)
                .json({ success: false, message: "Institute staff access is required" });
            return;
        }
        if ((0, userScope_1.isUserScopeRestricted)(req)) {
            res.status(403).json({ success: false, message: "Permission denied: institute-wide grading scales require unrestricted access." });
            return;
        }
        const input = req.body;
        let client = null;
        try {
            await ensureGradeTable();
            client = await db_1.default.connect();
            await client.query("BEGIN");
            await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
                `grades:${context.instituteId}`,
            ]);
            if (await hasOverlappingRange(client, context.instituteId, input)) {
                await client.query("ROLLBACK");
                res.status(409).json({
                    success: false,
                    message: "This mark range overlaps another grade.",
                });
                return;
            }
            const result = await client.query(`INSERT INTO public.institute_grades
           (institute_id, grade, marks_from, marks_upto, grade_points, status, description, created_by)
         VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8::uuid)
         RETURNING id, grade, marks_from, marks_upto, grade_points, status,
                   description, created_at, updated_at`, [
                context.instituteId,
                input.grade,
                input.marks_from,
                input.marks_upto,
                input.grade_points,
                input.status,
                input.description || "",
                context.createdBy,
            ]);
            await client.query("COMMIT");
            res.status(201).json({ success: true, data: result.rows[0] });
        }
        catch (error) {
            if (client)
                await client.query("ROLLBACK").catch(() => undefined);
            if (!sendDuplicateError(res, error)) {
                sendError(res, error, "Unable to create grade");
            }
        }
        finally {
            client?.release();
        }
    },
    update: async (req, res) => {
        const context = getStaffContext(req);
        if (!context) {
            res
                .status(403)
                .json({ success: false, message: "Institute staff access is required" });
            return;
        }
        if ((0, userScope_1.isUserScopeRestricted)(req)) {
            res.status(403).json({ success: false, message: "Permission denied: institute-wide grading scales require unrestricted access." });
            return;
        }
        const gradeId = req.params.id;
        if (typeof gradeId !== "string" || !uuidSchema.safeParse(gradeId).success) {
            res.status(400).json({ success: false, message: "A valid grade ID is required" });
            return;
        }
        const input = req.body;
        let client = null;
        try {
            await ensureGradeTable();
            client = await db_1.default.connect();
            await client.query("BEGIN");
            await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
                `grades:${context.instituteId}`,
            ]);
            const existingGrade = await client.query(`SELECT id
         FROM public.institute_grades
         WHERE id = $1::uuid AND institute_id = $2::uuid`, [gradeId, context.instituteId]);
            if (existingGrade.rows.length === 0) {
                await client.query("ROLLBACK");
                res.status(404).json({ success: false, message: "Grade not found" });
                return;
            }
            if (await hasOverlappingRange(client, context.instituteId, input, gradeId)) {
                await client.query("ROLLBACK");
                res.status(409).json({
                    success: false,
                    message: "This mark range overlaps another grade.",
                });
                return;
            }
            const result = await client.query(`UPDATE public.institute_grades
         SET grade = $3, marks_from = $4, marks_upto = $5, grade_points = $6,
             status = $7, description = $8, updated_at = now()
         WHERE id = $1::uuid AND institute_id = $2::uuid
         RETURNING id, grade, marks_from, marks_upto, grade_points, status,
                   description, created_at, updated_at`, [
                gradeId,
                context.instituteId,
                input.grade,
                input.marks_from,
                input.marks_upto,
                input.grade_points,
                input.status,
                input.description || "",
            ]);
            if (result.rows.length === 0) {
                await client.query("ROLLBACK");
                res.status(404).json({ success: false, message: "Grade not found" });
                return;
            }
            await client.query("COMMIT");
            res.json({ success: true, data: result.rows[0] });
        }
        catch (error) {
            if (client)
                await client.query("ROLLBACK").catch(() => undefined);
            if (!sendDuplicateError(res, error)) {
                sendError(res, error, "Unable to update grade");
            }
        }
        finally {
            client?.release();
        }
    },
    remove: async (req, res) => {
        const context = getStaffContext(req);
        if (!context) {
            res
                .status(403)
                .json({ success: false, message: "Institute staff access is required" });
            return;
        }
        if ((0, userScope_1.isUserScopeRestricted)(req)) {
            res.status(403).json({ success: false, message: "Permission denied: institute-wide grading scales require unrestricted access." });
            return;
        }
        const gradeId = req.params.id;
        if (typeof gradeId !== "string" || !uuidSchema.safeParse(gradeId).success) {
            res.status(400).json({ success: false, message: "A valid grade ID is required" });
            return;
        }
        try {
            await ensureGradeTable();
            const result = await db_1.default.query(`DELETE FROM public.institute_grades
         WHERE id = $1::uuid AND institute_id = $2::uuid
         RETURNING id`, [gradeId, context.instituteId]);
            if (result.rows.length === 0) {
                res.status(404).json({ success: false, message: "Grade not found" });
                return;
            }
            res.json({
                success: true,
                data: { id: result.rows[0].id },
                message: "Grade deleted successfully.",
            });
        }
        catch (error) {
            sendError(res, error, "Unable to delete grade");
        }
    },
};
exports.default = gradeService;
//# sourceMappingURL=gradeService.js.map