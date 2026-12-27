"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const pino_1 = __importDefault(require("pino"));
const zod_1 = require("zod");
const db_1 = __importDefault(require("@src/db/db"));
const HttpStatusCodes_1 = __importDefault(require("@src/common/constants/HttpStatusCodes"));
const userScope_1 = require("@src/utils/userScope");
const logger = (0, pino_1.default)();
const uuidSchema = zod_1.z.string().uuid();
const dashboardService = {
    getOverview: async (req, res) => {
        const user = req.user;
        const roleName = String(user?.role_name || '').toLowerCase();
        if (user?.user_type === 'student' || roleName === 'student') {
            res.status(HttpStatusCodes_1.default.FORBIDDEN).json({
                success: false,
                message: 'Institute staff access is required for the overview dashboard.',
            });
            return;
        }
        const instituteId = typeof user?.institute_id === 'string' ? user.institute_id : null;
        if (!instituteId || !uuidSchema.safeParse(instituteId).success) {
            res.status(HttpStatusCodes_1.default.FORBIDDEN).json({
                success: false,
                message: 'Valid institution session is required.',
            });
            return;
        }
        const rawBranchId = typeof req.query.branch_id === 'string' ? req.query.branch_id.trim() : '';
        let selectedBranchId = null;
        if (rawBranchId) {
            if (!uuidSchema.safeParse(rawBranchId).success) {
                res.status(HttpStatusCodes_1.default.BAD_REQUEST).json({
                    success: false,
                    message: 'Invalid branch_id filter.',
                });
                return;
            }
            selectedBranchId = rawBranchId;
        }
        const scope = (0, userScope_1.getUserScope)(req);
        if (selectedBranchId &&
            scope.isBranchRestricted &&
            !scope.branchIds.includes(selectedBranchId)) {
            res.status(HttpStatusCodes_1.default.FORBIDDEN).json({
                success: false,
                message: 'You do not have access to the selected branch.',
            });
            return;
        }
        let client = null;
        try {
            client = await db_1.default.connect();
            const result = await client.query(`SELECT public.fn_get_institute_dashboard_overview(
          $1::uuid,
          $2::uuid,
          $3::boolean,
          $4::uuid[],
          $5::boolean,
          $6::uuid[],
          $7::boolean,
          $8::uuid[]
        ) AS overview`, [
                instituteId,
                selectedBranchId,
                scope.isBranchRestricted,
                scope.branchIds,
                scope.isBatchRestricted,
                scope.batchIds,
                scope.isCourseRestricted,
                scope.courseIds,
            ]);
            res.status(HttpStatusCodes_1.default.OK).json({
                success: true,
                data: result.rows[0]?.overview ?? null,
            });
        }
        catch (error) {
            logger.error({ err: error, instituteId, selectedBranchId }, 'Failed to load dashboard overview');
            res.status(HttpStatusCodes_1.default.INTERNAL_SERVER_ERROR).json({
                success: false,
                message: 'Unable to load dashboard overview.',
            });
        }
        finally {
            if (client) {
                client.release();
            }
        }
    },
};
exports.default = dashboardService;
//# sourceMappingURL=dashboardService.js.map