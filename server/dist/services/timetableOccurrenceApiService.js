"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const pino_1 = __importDefault(require("pino"));
const zod_1 = require("zod");
const db_1 = __importDefault(require("@src/db/db"));
const timetableSchema_1 = require("@src/schemas/timetableSchema");
const userScope_1 = require("@src/utils/userScope");
const logger = (0, pino_1.default)();
const uuidSchema = zod_1.z.string().uuid();
const getInstituteId = (req) => {
    const user = req.user;
    return typeof user?.institute_id === 'string' && uuidSchema.safeParse(user.institute_id).success
        ? user.institute_id
        : null;
};
const timetableOccurrenceApiService = {
    listOccurrences: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        const parsed = timetableSchema_1.occurrenceQuerySchema.safeParse(req.query);
        if (!parsed.success) {
            const issue = parsed.error.issues[0];
            res.status(400).json({
                success: false,
                message: issue ? `${issue.path.join('.')}: ${issue.message}` : 'Invalid occurrence filters',
            });
            return;
        }
        const { rule_id: ruleId, from_date: fromDate, through_date: throughDate, status } = parsed.data;
        if (fromDate > throughDate) {
            res.status(400).json({ success: false, message: 'From date must be on or before through date.' });
            return;
        }
        const rangeDays = (Date.parse(`${throughDate}T00:00:00Z`) - Date.parse(`${fromDate}T00:00:00Z`)) / 86_400_000;
        if (rangeDays > 365) {
            res.status(400).json({ success: false, message: 'Occurrence date range cannot exceed 366 days.' });
            return;
        }
        let client;
        try {
            client = await db_1.default.connect();
            const ruleResult = await client.query(`SELECT public.fn_get_timetable_rule_scope($1::uuid, $2::uuid) AS fn_get_timetable_rule_scope`, [instituteId, ruleId]);
            const rule = ruleResult.rows[0]?.fn_get_timetable_rule_scope;
            if (!rule) {
                res.status(404).json({ success: false, message: 'Timetable rule not found.' });
                return;
            }
            const scope = (0, userScope_1.getUserScope)(req);
            if (!(await (0, userScope_1.canAccessScopedRecord)(client, instituteId, scope, rule.branch_id, rule.batch_id, {
                recordCourseId: rule.course_id,
            }))) {
                res.status(403).json({ success: false, message: 'Permission denied: timetable rule is outside your assigned scope.' });
                return;
            }
            const result = await client.query(`SELECT public.fn_list_timetable_occurrences($1::uuid, $2::uuid, $3::date, $4::date, $5::text) AS fn_list_timetable_occurrences`, [instituteId, ruleId, fromDate, throughDate, status]);
            res.json({ success: true, data: result.rows[0]?.fn_list_timetable_occurrences ?? [] });
        }
        catch (error) {
            logger.error({ error, ruleId }, 'Timetable occurrence list failed');
            res.status(500).json({ success: false, message: 'Unable to load timetable dates.' });
        }
        finally {
            client?.release();
        }
    },
};
exports.default = timetableOccurrenceApiService;
//# sourceMappingURL=timetableOccurrenceApiService.js.map