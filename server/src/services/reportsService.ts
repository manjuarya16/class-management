import type { Request, Response } from 'express';
import type { PoolClient } from 'pg';
import pino from 'pino';
import { z } from 'zod';
import pool from '@src/db/db';
import HttpStatusCodes from '@src/common/constants/HttpStatusCodes';
import type {
  ReportFilterOptions,
  ReportPayload,
  ReportUser,
} from '@src/interfaces/reportInterface';
import { runReportQuerySchema } from '@src/schemas/reportSchema';
import { getUserScope } from '@src/utils/userScope';

const logger = pino();
const uuidSchema = z.string().uuid();

const reportsService = {
  getFilterOptions: async (req: Request, res: Response): Promise<void> => {
    const user = req.user as ReportUser | undefined;
    const instituteId = typeof user?.institute_id === 'string' ? user.institute_id : null;
    if (!instituteId || !uuidSchema.safeParse(instituteId).success) {
      res.status(HttpStatusCodes.UNAUTHORIZED).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const scope = getUserScope(req);
    let client: PoolClient | null = null;

    try {
      client = await pool.connect();

      const result = await client.query<{ data: ReportFilterOptions }>(
        `SELECT public.fn_get_report_filter_options(
          $1::uuid,
          $2::boolean,
          $3::uuid[],
          $4::boolean,
          $5::uuid[],
          $6::boolean,
          $7::uuid[]
        ) AS data`,
        [
          instituteId,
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
        data: result.rows[0]?.data || { branches: [], courses: [], batches: [] },
      });
    } catch (err) {
      logger.error({ err, instituteId }, 'Failed to fetch report filter options');
      res.status(HttpStatusCodes.INTERNAL_SERVER_ERROR).json({
        success: false,
        message: 'Failed to load report filters',
      });
    } finally {
      client?.release();
    }
  },

  runReport: async (req: Request, res: Response): Promise<void> => {
    const user = req.user as ReportUser | undefined;
    const instituteId = typeof user?.institute_id === 'string' ? user.institute_id : null;
    if (!instituteId || !uuidSchema.safeParse(instituteId).success) {
      res.status(HttpStatusCodes.UNAUTHORIZED).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const parsedQuery = runReportQuerySchema.safeParse(req.query);
    if (!parsedQuery.success) {
      res.status(HttpStatusCodes.BAD_REQUEST).json({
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
    const scope = getUserScope(req);

    if (branchId && scope.isBranchRestricted && !scope.branchIds.includes(branchId)) {
      res.status(HttpStatusCodes.FORBIDDEN).json({
        success: false,
        message: 'You do not have access to the selected branch.',
      });
      return;
    }

    let client: PoolClient | null = null;
    try {
      client = await pool.connect();

      const result = await client.query<{ data: ReportPayload }>(
        `SELECT public.fn_run_institute_report(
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
        ) AS data`,
        [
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
        ],
      );

      res.status(HttpStatusCodes.OK).json({
        success: true,
        data: result.rows[0]?.data || {
          title: 'Report',
          subtitle: '',
          summary: [],
          columns: [],
          rows: [],
        },
      });
    } catch (err) {
      logger.error({ err, instituteId, category, reportType }, 'Failed to generate report');
      res.status(HttpStatusCodes.INTERNAL_SERVER_ERROR).json({
        success: false,
        message: 'Failed to generate report',
      });
    } finally {
      client?.release();
    }
  },
};

export default reportsService;
