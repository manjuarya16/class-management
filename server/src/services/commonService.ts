import pino from "pino";
import type { Request, Response } from "express";
import type { PoolClient } from "pg";

import pool from "@src/db/db";
import { getUserScope } from "@src/utils/userScope";
import { commonBatchesQuerySchema, commonCitiesQuerySchema } from "@src/schemas/commonSchema";

import type {
  State,
  City,
  CourseOption,
  BatchOption,
  StateCitiesResponse,
} from "@src/interfaces/commonInterface";

import HttpStatusCodes from "@src/common/constants/HttpStatusCodes";
import { z } from "zod";

const logger = pino();
const uuidSchema = z.string().uuid();

const getCourses = async (req: Request, res: Response): Promise<void> => {
  let connection: PoolClient | undefined;
  const user = req.user as { institute_id?: unknown } | undefined;
  const instituteId = user?.institute_id;

  if (
    typeof instituteId !== "string" ||
    !uuidSchema.safeParse(instituteId).success
  ) {
    res
      .status(
        typeof instituteId === "string"
          ? HttpStatusCodes.FORBIDDEN
          : HttpStatusCodes.UNAUTHORIZED,
      )
      .json({
        success: false,
        message: "A valid institution session is required",
      });
    return;
  }

  try {
    connection = await pool.connect();
    const scope = getUserScope(req);
    const result = await connection.query<{ fn_common_get_courses: CourseOption[] }>(
      `SELECT public.fn_common_get_courses($1::uuid, $2::boolean, $3::uuid[], $4::boolean, $5::uuid[], $6::boolean, $7::uuid[]) AS fn_common_get_courses`,
      [
        instituteId,
        scope.isBranchRestricted,
        scope.branchIds,
        scope.isCourseRestricted,
        scope.courseIds,
        scope.isBatchRestricted,
        scope.batchIds,
      ],
    );
    const courses: CourseOption[] = result.rows[0]?.fn_common_get_courses ?? [];

    res.status(HttpStatusCodes.OK).json({
      success: true,
      data: courses,
      message: "Courses fetched successfully",
    });
  } catch (error: unknown) {
    if (error instanceof Error) {
      logger.error(
        {
          error: error.message,
          stack: error.stack,
          instituteId,
        },
        "Error fetching courses",
      );
    } else {
      logger.error({ error, instituteId }, "Unknown error fetching courses");
    }

    res.status(HttpStatusCodes.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: "Failed to fetch courses",
    });
  } finally {
    connection?.release();
  }
};

const getBranches = async (req: Request, res: Response): Promise<void> => {
  const user = req.user as { institute_id?: unknown } | undefined;
  const instituteId = user?.institute_id;
  if (typeof instituteId !== 'string' || !uuidSchema.safeParse(instituteId).success) {
    res.status(typeof instituteId === 'string' ? HttpStatusCodes.FORBIDDEN : HttpStatusCodes.UNAUTHORIZED).json({
      success: false,
      message: 'A valid institution session is required',
    });
    return;
  }
  let connection: PoolClient | undefined;
  try {
    connection = await pool.connect();
    const scope = getUserScope(req);
    const result = await connection.query<{ fn_common_get_branches: unknown[] }>(
      `SELECT public.fn_common_get_branches($1::uuid, $2::boolean, $3::uuid[]) AS fn_common_get_branches`,
      [instituteId, scope.isBranchRestricted, scope.branchIds],
    );
    res.status(HttpStatusCodes.OK).json({
      success: true,
      data: result.rows[0]?.fn_common_get_branches ?? [],
      message: 'Branches fetched successfully',
    });
  } catch (error: unknown) {
    logger.error({ error, instituteId }, 'Error fetching branches');
    res.status(HttpStatusCodes.INTERNAL_SERVER_ERROR).json({ success: false, message: 'Failed to fetch branches' });
  } finally {
    connection?.release();
  }
};

const getBatches = async (req: Request, res: Response): Promise<void> => {
  const user = req.user as { institute_id?: unknown } | undefined;
  const instituteId = user?.institute_id;
  if (typeof instituteId !== "string" || !uuidSchema.safeParse(instituteId).success) {
    res.status(typeof instituteId === "string" ? HttpStatusCodes.FORBIDDEN : HttpStatusCodes.UNAUTHORIZED).json({
      success: false,
      message: "A valid institution session is required",
    });
    return;
  }

  const queryParsed = commonBatchesQuerySchema.safeParse(req.query);
  if (!queryParsed.success) {
    res.status(HttpStatusCodes.BAD_REQUEST).json({
      success: false,
      message: queryParsed.error.issues[0]?.message || "Invalid query parameters",
    });
    return;
  }
  const { course_id: courseId, branch_id: branchId } = queryParsed.data;

  let connection: PoolClient | undefined;
  try {
    connection = await pool.connect();
    const scope = getUserScope(req);
    const result = await connection.query<{ fn_common_get_batches: BatchOption[] }>(
      `SELECT public.fn_common_get_batches($1::uuid, $2::uuid, $3::uuid, $4::boolean, $5::uuid[], $6::boolean, $7::uuid[], $8::boolean, $9::uuid[]) AS fn_common_get_batches`,
      [
        instituteId,
        courseId,
        branchId ?? null,
        scope.isBranchRestricted,
        scope.branchIds,
        scope.isCourseRestricted,
        scope.courseIds,
        scope.isBatchRestricted,
        scope.batchIds,
      ],
    );
    const batches: BatchOption[] = result.rows[0]?.fn_common_get_batches ?? [];
    res.status(HttpStatusCodes.OK).json({
      success: true,
      data: batches,
      message: "Batches fetched successfully",
    });
  } catch (error: unknown) {
    logger.error({ error, instituteId, courseId }, "Error fetching batches");
    res.status(HttpStatusCodes.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: "Failed to fetch batches",
    });
  } finally {
    connection?.release();
  }
};

/**
 * Get States
 */
const getStates = async (req: Request, res: Response): Promise<void> => {
  let connection: PoolClient | undefined;

  try {
    connection = await pool.connect();

    const query = `SELECT * FROM get_states()`;
    const result = await connection.query(query);

    const states: State[] = result.rows;

    res.status(HttpStatusCodes.OK).json({
      success: true,
      data: states,
      message: "States fetched successfully",
    });
  } catch (error: unknown) {
    if (error instanceof Error) {
      logger.error(
        {
          error: error.message,
          stack: error.stack,
        },
        "Error fetching states",
      );
    } else {
      logger.error({ error }, "Unknown error fetching states");
    }

    res.status(HttpStatusCodes.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: "Failed to fetch states",
    });
  } finally {
    connection?.release();
  }
};

/**
 * Get Cities
 */
const getCities = async (req: Request, res: Response): Promise<void> => {
  let connection: PoolClient | undefined;

  try {
    const parsed = commonCitiesQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(HttpStatusCodes.BAD_REQUEST).json({
        success: false,
        message: parsed.error.issues[0]?.message || "state_id is required and must be a valid number",
      });
      return;
    }
    const stateId = parsed.data.state_id;

    connection = await pool.connect();

    const query = `SELECT * FROM get_cities($1)`;
    const result = await connection.query(query, [stateId]);

    const cities: City[] = result.rows;

    res.status(HttpStatusCodes.OK).json({
      success: true,
      data: cities,
      message: "Cities fetched successfully",
    });
  } catch (error: unknown) {
    if (error instanceof Error) {
      logger.error(
        {
          error: error.message,
          stack: error.stack,
        },
        "Error fetching cities",
      );
    } else {
      logger.error({ error }, "Unknown error fetching cities");
    }

    res.status(HttpStatusCodes.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: "Failed to fetch cities",
    });
  } finally {
    connection?.release();
  }
};

/**
 * Get States + Cities
 */
const getStateCities = async (req: Request, res: Response): Promise<void> => {
  let connection: PoolClient | undefined;

  try {
    connection = await pool.connect();

    const query = `SELECT get_state_cities()`;
    const result = await connection.query(query);

    const data: StateCitiesResponse = result.rows[0].get_state_cities;

    res.status(HttpStatusCodes.OK).json({
      success: true,
      data,
      message: "States and Cities fetched successfully",
    });
  } catch (error: unknown) {
    if (error instanceof Error) {
      logger.error(
        {
          error: error.message,
          stack: error.stack,
        },
        "Error fetching states and cities",
      );
    } else {
      logger.error({ error }, "Unknown error fetching states and cities");
    }

    res.status(HttpStatusCodes.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: "Failed to fetch states and cities",
    });
  } finally {
    connection?.release();
  }
};

export default {
  getCourses,
  getBranches,
  getBatches,
  getStates,
  getCities,
  getStateCities,
};
