"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const pino_1 = __importDefault(require("pino"));
const db_1 = __importDefault(require("@src/db/db"));
const userScope_1 = require("@src/utils/userScope");
const commonSchema_1 = require("@src/schemas/commonSchema");
const HttpStatusCodes_1 = __importDefault(require("@src/common/constants/HttpStatusCodes"));
const zod_1 = require("zod");
const logger = (0, pino_1.default)();
const uuidSchema = zod_1.z.string().uuid();
const getCourses = async (req, res) => {
    let connection;
    const user = req.user;
    const instituteId = user?.institute_id;
    if (typeof instituteId !== "string" ||
        !uuidSchema.safeParse(instituteId).success) {
        res
            .status(typeof instituteId === "string"
            ? HttpStatusCodes_1.default.FORBIDDEN
            : HttpStatusCodes_1.default.UNAUTHORIZED)
            .json({
            success: false,
            message: "A valid institution session is required",
        });
        return;
    }
    try {
        connection = await db_1.default.connect();
        const scope = (0, userScope_1.getUserScope)(req);
        const result = await connection.query(`SELECT public.fn_common_get_courses($1::uuid, $2::boolean, $3::uuid[], $4::boolean, $5::uuid[], $6::boolean, $7::uuid[]) AS fn_common_get_courses`, [
            instituteId,
            scope.isBranchRestricted,
            scope.branchIds,
            scope.isCourseRestricted,
            scope.courseIds,
            scope.isBatchRestricted,
            scope.batchIds,
        ]);
        const courses = result.rows[0]?.fn_common_get_courses ?? [];
        res.status(HttpStatusCodes_1.default.OK).json({
            success: true,
            data: courses,
            message: "Courses fetched successfully",
        });
    }
    catch (error) {
        if (error instanceof Error) {
            logger.error({
                error: error.message,
                stack: error.stack,
                instituteId,
            }, "Error fetching courses");
        }
        else {
            logger.error({ error, instituteId }, "Unknown error fetching courses");
        }
        res.status(HttpStatusCodes_1.default.INTERNAL_SERVER_ERROR).json({
            success: false,
            message: "Failed to fetch courses",
        });
    }
    finally {
        connection?.release();
    }
};
const getBranches = async (req, res) => {
    const user = req.user;
    const instituteId = user?.institute_id;
    if (typeof instituteId !== 'string' || !uuidSchema.safeParse(instituteId).success) {
        res.status(typeof instituteId === 'string' ? HttpStatusCodes_1.default.FORBIDDEN : HttpStatusCodes_1.default.UNAUTHORIZED).json({
            success: false,
            message: 'A valid institution session is required',
        });
        return;
    }
    let connection;
    try {
        connection = await db_1.default.connect();
        const scope = (0, userScope_1.getUserScope)(req);
        const result = await connection.query(`SELECT public.fn_common_get_branches($1::uuid, $2::boolean, $3::uuid[]) AS fn_common_get_branches`, [instituteId, scope.isBranchRestricted, scope.branchIds]);
        res.status(HttpStatusCodes_1.default.OK).json({
            success: true,
            data: result.rows[0]?.fn_common_get_branches ?? [],
            message: 'Branches fetched successfully',
        });
    }
    catch (error) {
        logger.error({ error, instituteId }, 'Error fetching branches');
        res.status(HttpStatusCodes_1.default.INTERNAL_SERVER_ERROR).json({ success: false, message: 'Failed to fetch branches' });
    }
    finally {
        connection?.release();
    }
};
const getBatches = async (req, res) => {
    const user = req.user;
    const instituteId = user?.institute_id;
    if (typeof instituteId !== "string" || !uuidSchema.safeParse(instituteId).success) {
        res.status(typeof instituteId === "string" ? HttpStatusCodes_1.default.FORBIDDEN : HttpStatusCodes_1.default.UNAUTHORIZED).json({
            success: false,
            message: "A valid institution session is required",
        });
        return;
    }
    const queryParsed = commonSchema_1.commonBatchesQuerySchema.safeParse(req.query);
    if (!queryParsed.success) {
        res.status(HttpStatusCodes_1.default.BAD_REQUEST).json({
            success: false,
            message: queryParsed.error.issues[0]?.message || "Invalid query parameters",
        });
        return;
    }
    const { course_id: courseId, branch_id: branchId } = queryParsed.data;
    let connection;
    try {
        connection = await db_1.default.connect();
        const scope = (0, userScope_1.getUserScope)(req);
        const result = await connection.query(`SELECT public.fn_common_get_batches($1::uuid, $2::uuid, $3::uuid, $4::boolean, $5::uuid[], $6::boolean, $7::uuid[], $8::boolean, $9::uuid[]) AS fn_common_get_batches`, [
            instituteId,
            courseId,
            branchId ?? null,
            scope.isBranchRestricted,
            scope.branchIds,
            scope.isCourseRestricted,
            scope.courseIds,
            scope.isBatchRestricted,
            scope.batchIds,
        ]);
        const batches = result.rows[0]?.fn_common_get_batches ?? [];
        res.status(HttpStatusCodes_1.default.OK).json({
            success: true,
            data: batches,
            message: "Batches fetched successfully",
        });
    }
    catch (error) {
        logger.error({ error, instituteId, courseId }, "Error fetching batches");
        res.status(HttpStatusCodes_1.default.INTERNAL_SERVER_ERROR).json({
            success: false,
            message: "Failed to fetch batches",
        });
    }
    finally {
        connection?.release();
    }
};
/**
 * Get States
 */
const getStates = async (req, res) => {
    let connection;
    try {
        connection = await db_1.default.connect();
        const query = `SELECT * FROM get_states()`;
        const result = await connection.query(query);
        const states = result.rows;
        res.status(HttpStatusCodes_1.default.OK).json({
            success: true,
            data: states,
            message: "States fetched successfully",
        });
    }
    catch (error) {
        if (error instanceof Error) {
            logger.error({
                error: error.message,
                stack: error.stack,
            }, "Error fetching states");
        }
        else {
            logger.error({ error }, "Unknown error fetching states");
        }
        res.status(HttpStatusCodes_1.default.INTERNAL_SERVER_ERROR).json({
            success: false,
            message: "Failed to fetch states",
        });
    }
    finally {
        connection?.release();
    }
};
/**
 * Get Cities
 */
const getCities = async (req, res) => {
    let connection;
    try {
        const parsed = commonSchema_1.commonCitiesQuerySchema.safeParse(req.query);
        if (!parsed.success) {
            res.status(HttpStatusCodes_1.default.BAD_REQUEST).json({
                success: false,
                message: parsed.error.issues[0]?.message || "state_id is required and must be a valid number",
            });
            return;
        }
        const stateId = parsed.data.state_id;
        connection = await db_1.default.connect();
        const query = `SELECT * FROM get_cities($1)`;
        const result = await connection.query(query, [stateId]);
        const cities = result.rows;
        res.status(HttpStatusCodes_1.default.OK).json({
            success: true,
            data: cities,
            message: "Cities fetched successfully",
        });
    }
    catch (error) {
        if (error instanceof Error) {
            logger.error({
                error: error.message,
                stack: error.stack,
            }, "Error fetching cities");
        }
        else {
            logger.error({ error }, "Unknown error fetching cities");
        }
        res.status(HttpStatusCodes_1.default.INTERNAL_SERVER_ERROR).json({
            success: false,
            message: "Failed to fetch cities",
        });
    }
    finally {
        connection?.release();
    }
};
/**
 * Get States + Cities
 */
const getStateCities = async (req, res) => {
    let connection;
    try {
        connection = await db_1.default.connect();
        const query = `SELECT get_state_cities()`;
        const result = await connection.query(query);
        const data = result.rows[0].get_state_cities;
        res.status(HttpStatusCodes_1.default.OK).json({
            success: true,
            data,
            message: "States and Cities fetched successfully",
        });
    }
    catch (error) {
        if (error instanceof Error) {
            logger.error({
                error: error.message,
                stack: error.stack,
            }, "Error fetching states and cities");
        }
        else {
            logger.error({ error }, "Unknown error fetching states and cities");
        }
        res.status(HttpStatusCodes_1.default.INTERNAL_SERVER_ERROR).json({
            success: false,
            message: "Failed to fetch states and cities",
        });
    }
    finally {
        connection?.release();
    }
};
exports.default = {
    getCourses,
    getBranches,
    getBatches,
    getStates,
    getCities,
    getStateCities,
};
//# sourceMappingURL=commonService.js.map