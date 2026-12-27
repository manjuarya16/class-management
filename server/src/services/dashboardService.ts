import type { Request, Response } from 'express';
import type { PoolClient } from 'pg';
import pino from 'pino';
import { z } from 'zod';
import pool from '@src/db/db';
import HttpStatusCodes from '@src/common/constants/HttpStatusCodes';
import type { DashboardOverviewData, DashboardUser } from '@src/interfaces/dashboardInterface';
import { getUserScope } from '@src/utils/userScope';

const logger = pino();
const uuidSchema = z.string().uuid();

const dashboardService = {
  getOverview: async (req: Request, res: Response): Promise<void> => {
    const user = req.user as DashboardUser | undefined;
    const roleName = String(user?.role_name || '').toLowerCase();

    if (user?.user_type === 'student' || roleName === 'student') {
      res.status(HttpStatusCodes.FORBIDDEN).json({
        success: false,
        message: 'Institute staff access is required for the overview dashboard.',
      });
      return;
    }

    const instituteId = typeof user?.institute_id === 'string' ? user.institute_id : null;
    if (!instituteId || !uuidSchema.safeParse(instituteId).success) {
      res.status(HttpStatusCodes.FORBIDDEN).json({
        success: false,
        message: 'Valid institution session is required.',
      });
      return;
    }

    const rawBranchId = typeof req.query.branch_id === 'string' ? req.query.branch_id.trim() : '';
    let selectedBranchId: string | null = null;
    if (rawBranchId) {
      if (!uuidSchema.safeParse(rawBranchId).success) {
        res.status(HttpStatusCodes.BAD_REQUEST).json({
          success: false,
          message: 'Invalid branch_id filter.',
        });
        return;
      }
      selectedBranchId = rawBranchId;
    }

    const scope = getUserScope(req);
    if (
      selectedBranchId &&
      scope.isBranchRestricted &&
      !scope.branchIds.includes(selectedBranchId)
    ) {
      res.status(HttpStatusCodes.FORBIDDEN).json({
        success: false,
        message: 'You do not have access to the selected branch.',
      });
      return;
    }

    let client: PoolClient | null = null;
    try {
      client = await pool.connect();

      const result = await client.query<{ overview: DashboardOverviewData }>(
        `SELECT public.fn_get_institute_dashboard_overview(
          $1::uuid,
          $2::uuid,
          $3::boolean,
          $4::uuid[],
          $5::boolean,
          $6::uuid[],
          $7::boolean,
          $8::uuid[]
        ) AS overview`,
        [
          instituteId,
          selectedBranchId,
          scope.isBranchRestricted,
          scope.branchIds,
          scope.isBatchRestricted,
          scope.batchIds,
          scope.isCourseRestricted,
          scope.courseIds,
        ],
      );

      res.status(HttpStatusCodes.OK).json({
        success: true,
        data: result.rows[0]?.overview ?? null,
      });
    } catch (error: unknown) {
      logger.error({ err: error, instituteId, selectedBranchId }, 'Failed to load dashboard overview');
      res.status(HttpStatusCodes.INTERNAL_SERVER_ERROR).json({
        success: false,
        message: 'Unable to load dashboard overview.',
      });
    } finally {
      if (client) {
        client.release();
      }
    }
  },
};

export default dashboardService;
