"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const pino_1 = __importDefault(require("pino"));
const zod_1 = require("zod");
const db_1 = __importDefault(require("@src/db/db"));
const userScope_1 = require("@src/utils/userScope");
const logger = (0, pino_1.default)();
const uuidSchema = zod_1.z.string().uuid();
let tableReady = null;
const ensureRankingSystemTable = async () => {
    if (!tableReady) {
        tableReady = db_1.default
            .query(`
        CREATE TABLE IF NOT EXISTS public.student_ranking_systems (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          institute_id UUID NOT NULL,
          name VARCHAR(100) NOT NULL,
          status VARCHAR(12) NOT NULL DEFAULT 'active'
            CHECK (status IN ('active', 'pending', 'completed', 'inactive', 'scheduled')),
          description TEXT NOT NULL DEFAULT '',
          created_by UUID,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE UNIQUE INDEX IF NOT EXISTS student_ranking_systems_name_unique
          ON public.student_ranking_systems (institute_id, lower(name));
        CREATE INDEX IF NOT EXISTS student_ranking_systems_list
          ON public.student_ranking_systems (institute_id, updated_at DESC);
      `)
            .then(() => undefined)
            .catch((error) => {
            tableReady = null;
            throw error;
        });
    }
    await tableReady;
};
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
const sendDuplicateError = (res, error) => {
    if (typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "23505") {
        res.status(409).json({
            success: false,
            message: "A ranking system with this name already exists.",
        });
        return true;
    }
    return false;
};
const rankingSystemService = {
    list: async (req, res) => {
        const context = getStaffContext(req);
        if (!context) {
            res.status(403).json({ success: false, message: "Institute staff access is required" });
            return;
        }
        try {
            await ensureRankingSystemTable();
            const result = await db_1.default.query(`SELECT id, name, status, description,
                'RS-' || upper(substr(replace(id::text, '-', ''), 1, 12)) AS reference_code,
                created_at, updated_at
         FROM public.student_ranking_systems
         WHERE institute_id = $1::uuid
         ORDER BY updated_at DESC, name ASC`, [context.instituteId]);
            res.json({ success: true, data: result.rows });
        }
        catch (error) {
            sendError(res, error, "Unable to load ranking systems");
        }
    },
    create: async (req, res) => {
        const context = getStaffContext(req);
        if (!context) {
            res.status(403).json({ success: false, message: "Institute staff access is required" });
            return;
        }
        if ((0, userScope_1.isUserScopeRestricted)(req)) {
            res.status(403).json({ success: false, message: "Permission denied: institute-wide ranking systems require unrestricted access." });
            return;
        }
        const input = req.body;
        try {
            await ensureRankingSystemTable();
            const result = await db_1.default.query(`INSERT INTO public.student_ranking_systems
           (institute_id, name, status, description, created_by)
         VALUES ($1::uuid, $2, $3, $4, $5::uuid)
         RETURNING id, name, status, description,
                   'RS-' || upper(substr(replace(id::text, '-', ''), 1, 12)) AS reference_code,
                   created_at, updated_at`, [
                context.instituteId,
                input.name,
                input.status,
                input.description || "",
                context.createdBy,
            ]);
            res.status(201).json({ success: true, data: result.rows[0] });
        }
        catch (error) {
            if (!sendDuplicateError(res, error)) {
                sendError(res, error, "Unable to create ranking system");
            }
        }
    },
    update: async (req, res) => {
        const context = getStaffContext(req);
        if (!context) {
            res.status(403).json({ success: false, message: "Institute staff access is required" });
            return;
        }
        if ((0, userScope_1.isUserScopeRestricted)(req)) {
            res.status(403).json({ success: false, message: "Permission denied: institute-wide ranking systems require unrestricted access." });
            return;
        }
        const rankingSystemId = req.params.id;
        if (typeof rankingSystemId !== "string" || !uuidSchema.safeParse(rankingSystemId).success) {
            res.status(400).json({ success: false, message: "A valid ranking system ID is required" });
            return;
        }
        const input = req.body;
        try {
            await ensureRankingSystemTable();
            const result = await db_1.default.query(`UPDATE public.student_ranking_systems
         SET name = $3, status = $4, description = $5, updated_at = now()
         WHERE id = $1::uuid AND institute_id = $2::uuid
         RETURNING id, name, status, description,
                   'RS-' || upper(substr(replace(id::text, '-', ''), 1, 12)) AS reference_code,
                   created_at, updated_at`, [
                rankingSystemId,
                context.instituteId,
                input.name,
                input.status,
                input.description || "",
            ]);
            if (result.rows.length === 0) {
                res.status(404).json({ success: false, message: "Ranking system not found" });
                return;
            }
            res.json({ success: true, data: result.rows[0] });
        }
        catch (error) {
            if (!sendDuplicateError(res, error)) {
                sendError(res, error, "Unable to update ranking system");
            }
        }
    },
    remove: async (req, res) => {
        const context = getStaffContext(req);
        if (!context) {
            res.status(403).json({ success: false, message: "Institute staff access is required" });
            return;
        }
        if ((0, userScope_1.isUserScopeRestricted)(req)) {
            res.status(403).json({ success: false, message: "Permission denied: institute-wide ranking systems require unrestricted access." });
            return;
        }
        const rankingSystemId = req.params.id;
        if (typeof rankingSystemId !== "string" || !uuidSchema.safeParse(rankingSystemId).success) {
            res.status(400).json({ success: false, message: "A valid ranking system ID is required" });
            return;
        }
        try {
            await ensureRankingSystemTable();
            const result = await db_1.default.query(`DELETE FROM public.student_ranking_systems
         WHERE id = $1::uuid AND institute_id = $2::uuid
         RETURNING id`, [rankingSystemId, context.instituteId]);
            if (result.rows.length === 0) {
                res.status(404).json({ success: false, message: "Ranking system not found" });
                return;
            }
            res.json({
                success: true,
                data: { id: result.rows[0].id },
                message: "Ranking system deleted successfully.",
            });
        }
        catch (error) {
            sendError(res, error, "Unable to delete ranking system");
        }
    },
};
exports.default = rankingSystemService;
//# sourceMappingURL=rankingSystemService.js.map