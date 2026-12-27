"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const pino_1 = __importDefault(require("pino"));
const zod_1 = require("zod");
const db_1 = __importDefault(require("@src/db/db"));
const ensureRoleHierarchySchema_1 = require("@src/db/ensureRoleHierarchySchema");
const HttpStatusCodes_1 = __importDefault(require("@src/common/constants/HttpStatusCodes"));
const historySchema_1 = require("@src/schemas/historySchema");
const logger = (0, pino_1.default)();
const uuidSchema = zod_1.z.string().uuid();
const UUID_REGEX = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const getInstituteId = (req) => {
    const user = req.user;
    const id = user?.institute_id;
    return typeof id === 'string' && uuidSchema.safeParse(id).success ? id : null;
};
const formatAuditDescriptions = async (client, instituteId, rows) => {
    const uuidSet = new Set();
    for (const row of rows) {
        const matches = String(row.description || '').match(UUID_REGEX);
        if (matches) {
            for (const m of matches) {
                uuidSet.add(m.toLowerCase());
            }
        }
    }
    let labelMap = {};
    if (uuidSet.size > 0) {
        try {
            const labelRes = await client.query(`SELECT public.fn_resolve_audit_uuid_labels($1::uuid, $2::uuid[]) AS labels`, [instituteId, Array.from(uuidSet)]);
            labelMap = labelRes.rows[0]?.labels || {};
        }
        catch (err) {
            logger.warn({ err, instituteId }, 'Non-blocking audit UUID label resolution warning');
        }
    }
    return rows.map((row) => {
        let description = String(row.description || '').replace(UUID_REGEX, (match) => {
            return labelMap[match.toLowerCase()] || `#${match.slice(0, 8)}`;
        });
        const legacyRoleUpdateMatch = description.match(/^Updated permissions for role:\s*(.+)$/i);
        if (legacyRoleUpdateMatch?.[1]) {
            description = `Updated module access permissions for the "${legacyRoleUpdateMatch[1].trim()}" role`;
        }
        else if (/^Configuration saved successfully\.?$/i.test(description.trim())) {
            description = 'Updated System Settings configuration';
        }
        return {
            ...row,
            description,
        };
    });
};
const historyService = {
    getAuditLogs: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId) {
            res.status(HttpStatusCodes_1.default.UNAUTHORIZED).json({ success: false, message: 'Unauthorized' });
            return;
        }
        const parsed = historySchema_1.auditLogsQuerySchema.safeParse(req.query);
        if (!parsed.success) {
            res.status(HttpStatusCodes_1.default.BAD_REQUEST).json({
                success: false,
                message: parsed.error.issues[0]?.message || 'Invalid audit query parameters',
            });
            return;
        }
        let client = null;
        try {
            client = await db_1.default.connect();
            const { module: mod, action, search, limit } = parsed.data;
            const result = await client.query(`SELECT public.fn_get_audit_logs($1::uuid, $2::text, $3::text, $4::text, $5::int) AS rows`, [instituteId, mod, action, search || null, limit]);
            const rawRows = Array.isArray(result.rows[0]?.rows) ? result.rows[0].rows : [];
            const formattedRows = await formatAuditDescriptions(client, instituteId, rawRows);
            res.status(HttpStatusCodes_1.default.OK).json({ success: true, data: formattedRows });
        }
        catch (err) {
            logger.error({ err, instituteId }, 'Error fetching audit logs');
            res.status(HttpStatusCodes_1.default.INTERNAL_SERVER_ERROR).json({
                success: false,
                message: 'Failed to fetch audit logs',
            });
        }
        finally {
            client?.release();
        }
    },
    deleteAuditLogs: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId) {
            res.status(HttpStatusCodes_1.default.UNAUTHORIZED).json({ success: false, message: 'Unauthorized' });
            return;
        }
        const parsed = historySchema_1.deleteAuditLogsSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(HttpStatusCodes_1.default.BAD_REQUEST).json({
                success: false,
                message: parsed.error.issues[0]?.message || 'Invalid delete request',
            });
            return;
        }
        let client = null;
        try {
            client = await db_1.default.connect();
            const { ids, module: mod, clear_all } = parsed.data;
            const result = await client.query(`SELECT public.fn_delete_audit_logs($1::uuid, $2::uuid[], $3::text, $4::boolean) AS deleted_count`, [instituteId, ids, mod, clear_all]);
            const deletedCount = Number(result.rows[0]?.deleted_count || 0);
            res.status(HttpStatusCodes_1.default.OK).json({
                success: true,
                deleted_count: deletedCount,
                message: `Deleted ${deletedCount} audit record(s).`,
            });
        }
        catch (err) {
            logger.error({ err, instituteId }, 'Error deleting audit logs');
            res.status(HttpStatusCodes_1.default.INTERNAL_SERVER_ERROR).json({
                success: false,
                message: 'Failed to delete audit logs',
            });
        }
        finally {
            client?.release();
        }
    },
    getLoginHistory: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId) {
            res.status(HttpStatusCodes_1.default.UNAUTHORIZED).json({ success: false, message: 'Unauthorized' });
            return;
        }
        let client = null;
        try {
            await (0, ensureRoleHierarchySchema_1.ensureRoleHierarchySchema)().catch(() => undefined);
            client = await db_1.default.connect();
            const result = await client.query(`SELECT public.fn_get_login_history($1::uuid, $2::int) AS rows`, [instituteId, 100]);
            res.status(HttpStatusCodes_1.default.OK).json({
                success: true,
                data: Array.isArray(result.rows[0]?.rows) ? result.rows[0].rows : [],
            });
        }
        catch (err) {
            logger.error({ err, instituteId }, 'Error fetching login history');
            res.status(HttpStatusCodes_1.default.INTERNAL_SERVER_ERROR).json({
                success: false,
                message: 'Failed to fetch login history',
            });
        }
        finally {
            client?.release();
        }
    },
    deleteLoginHistory: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId) {
            res.status(HttpStatusCodes_1.default.UNAUTHORIZED).json({ success: false, message: 'Unauthorized' });
            return;
        }
        const parsed = historySchema_1.deleteLoginHistorySchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(HttpStatusCodes_1.default.BAD_REQUEST).json({
                success: false,
                message: parsed.error.issues[0]?.message || 'Invalid delete request',
            });
            return;
        }
        let client = null;
        try {
            client = await db_1.default.connect();
            const { ids, clear_all } = parsed.data;
            const result = await client.query(`SELECT public.fn_delete_login_history($1::uuid, $2::uuid[], $3::boolean) AS deleted_count`, [instituteId, ids, clear_all]);
            const deletedCount = Number(result.rows[0]?.deleted_count || 0);
            res.status(HttpStatusCodes_1.default.OK).json({
                success: true,
                deleted_count: deletedCount,
                message: `Deleted ${deletedCount} login history record(s).`,
            });
        }
        catch (err) {
            logger.error({ err, instituteId }, 'Error deleting login history');
            res.status(HttpStatusCodes_1.default.INTERNAL_SERVER_ERROR).json({
                success: false,
                message: 'Failed to delete login history',
            });
        }
        finally {
            client?.release();
        }
    },
};
exports.default = historyService;
//# sourceMappingURL=historyService.js.map