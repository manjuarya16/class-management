"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const pino_1 = __importDefault(require("pino"));
const zod_1 = require("zod");
const db_1 = __importDefault(require("@src/db/db"));
const HttpStatusCodes_1 = __importDefault(require("@src/common/constants/HttpStatusCodes"));
const reportSchema_1 = require("@src/schemas/reportSchema");
const userScope_1 = require("@src/utils/userScope");
const logger = (0, pino_1.default)();
const uuidSchema = zod_1.z.string().uuid();
const reportsService = {
    getFilterOptions: async (req, res) => {
        const user = req.user;
        const instituteId = typeof user?.institute_id === 'string' ? user.institute_id : null;
        if (!instituteId || !uuidSchema.safeParse(instituteId).success) {
            res.status(HttpStatusCodes_1.default.UNAUTHORIZED).json({ success: false, message: 'Unauthorized' });
            return;
        }
        const scope = (0, userScope_1.getUserScope)(req);
        let client = null;
        try {
            client = await db_1.default.connect();
            const result = await client.query(`SELECT public.fn_get_report_filter_options(
          $1::uuid,
          $2::boolean,
          $3::uuid[],
          $4::boolean,
          $5::uuid[],
          $6::boolean,
          $7::uuid[]
        ) AS data`, [
                instituteId,
                scope.isBranchRestricted,
                scope.branchIds,
                scope.isBatchRestricted,
                scope.batchIds,
                scope.isCourseRestricted,
                scope.courseIds,
            ]);
            res.status(HttpStatusCodes_1.default.OK).json({
                success: true,
                data: result.rows[0]?.data || { branches: [], courses: [], batches: [] },
            });
        }
        catch (err) {
            logger.error({ err, instituteId }, 'Failed to fetch report filter options');
            res.status(HttpStatusCodes_1.default.INTERNAL_SERVER_ERROR).json({
                success: false,
                message: 'Failed to load report filters',
            });
        }
        finally {
            client?.release();
        }
    },
    runReport: async (req, res) => {
        const user = req.user;
        const instituteId = typeof user?.institute_id === 'string' ? user.institute_id : null;
        if (!instituteId || !uuidSchema.safeParse(instituteId).success) {
            res.status(HttpStatusCodes_1.default.UNAUTHORIZED).json({ success: false, message: 'Unauthorized' });
            return;
        }
        const parsedQuery = reportSchema_1.runReportQuerySchema.safeParse(req.query);
        if (!parsedQuery.success) {
            res.status(HttpStatusCodes_1.default.BAD_REQUEST).json({
                success: false,
                message: parsedQuery.error.issues[0]?.message || 'Invalid report query parameters.',
            });
            return;
        }
        const { category, report_type: reportType } = parsedQuery.data;
        const fromDate = parsedQuery.data.from_date || null;
        const toDate = parsedQuery.data.to_date || null;
        const branchId = parsedQuery.data.branch_id || null;
        const courseId = parsedQuery.data.course_id || null;
        const batchId = parsedQuery.data.batch_id || null;
        const scope = (0, userScope_1.getUserScope)(req);
        if (branchId && scope.isBranchRestricted && !scope.branchIds.includes(branchId)) {
            res.status(HttpStatusCodes_1.default.FORBIDDEN).json({
                success: false,
                message: 'You do not have access to the selected branch.',
            });
            return;
        }
        let client = null;
        try {
            client = await db_1.default.connect();
            const result = await client.query(`SELECT public.fn_run_institute_report(
          $1::uuid,
          $2::text,
          $3::text,
          $4::date,
          $5::date,
          $6::uuid,
          $7::uuid,
          $8::uuid,
          $9::boolean,
          $10::uuid[],
          $11::boolean,
          $12::uuid[],
          $13::boolean,
          $14::uuid[]
        ) AS data`, [
                instituteId,
                category,
                reportType,
                fromDate,
                toDate,
                branchId,
                courseId,
                batchId,
                scope.isBranchRestricted,
                scope.branchIds,
                scope.isBatchRestricted,
                scope.batchIds,
                scope.isCourseRestricted,
                scope.courseIds,
            ]);
            res.status(HttpStatusCodes_1.default.OK).json({
                success: true,
                data: result.rows[0]?.data || {
                    title: 'Report',
                    subtitle: '',
                    summary: [],
                    columns: [],
                    rows: [],
                },
            });
        }
        catch (err) {
            logger.error({ err, instituteId, category, reportType }, 'Failed to generate report');
            res.status(HttpStatusCodes_1.default.INTERNAL_SERVER_ERROR).json({
                success: false,
                message: 'Failed to generate report',
            });
        }
        finally {
            client?.release();
        }
    },
};
exports.default = reportsService;
//# sourceMappingURL=reportsService.js.map