import type { Request, Response } from 'express';
import type { PoolClient } from 'pg';
import pino from 'pino';
import { z } from 'zod';
import pool from '@src/db/db';
import {
  paidLeaveSchema,
  payrollMonthSchema,
  sessionReviewSchema,
  sessionSubmissionSchema,
} from '@src/schemas/payrollSchema';
import type {
  MonthlyPayrollRow,
  PayrollMutationResult,
  PayrollPeriod,
} from '@src/interfaces/payrollInterface';
import { getUserScope } from '@src/utils/userScope';

const logger = pino();
const uuidSchema = z.string().uuid();

const getActor = (req: Request) => {
  const user = req.user as { id?: unknown; institute_id?: unknown } | undefined;
  const instituteId =
    typeof user?.institute_id === 'string' && uuidSchema.safeParse(user.institute_id).success
      ? user.institute_id
      : null;
  const userId =
    typeof user?.id === 'string' && uuidSchema.safeParse(user.id).success ? user.id : null;
  return { instituteId, userId };
};

const getPayrollPeriod = (value: unknown): PayrollPeriod | null => {
  const parsed = payrollMonthSchema.safeParse(value);
  if (!parsed.success) return null;
  const [yearText, monthText] = parsed.data.split('-');
  const year = Number(yearText);
  const month = Number(monthText);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    month: parsed.data,
    start: `${parsed.data}-01`,
    end: `${parsed.data}-${String(lastDay).padStart(2, '0')}`,
  };
};

const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

const payrollService = {
  getMonthlyPayroll: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getActor(req);
    if (!instituteId) {
      res.status(401).json({ success: false, message: 'A valid institution session is required' });
      return;
    }
    const period = getPayrollPeriod(req.query.month);
    if (!period) {
      res.status(400).json({ success: false, message: 'Payroll month must use YYYY-MM format' });
      return;
    }

    let client: PoolClient | undefined;
    try {
      const scope = getUserScope(req);
      if (scope.isBranchRestricted && scope.branchIds.length === 0) {
        res.status(200).json({ success: true, data: { ...period, employees: [] } });
        return;
      }

      client = await pool.connect();
      const result = await client.query<MonthlyPayrollRow>(
        `SELECT * FROM public.fn_get_monthly_payroll($1::uuid, $2::date, $3::date, $4::boolean, $5::text[])`,
        [instituteId, period.start, period.end, scope.isBranchRestricted, scope.branchIds],
      );

      const employees = result.rows.map((row) => {
        const salaryType = row.salary_type;
        const rate = Number(row.basic_salary) || 0;
        const allowances = Number(row.allowances) || 0;
        const deductions = Number(row.deductions) || 0;
        const fullDays = Number(row.full_days) || 0;
        const halfDays = Number(row.half_days) || 0;
        const paidLeaveDays = Number(row.paid_leave_days) || 0;
        const approvedLectures = Number(row.approved_lectures) || 0;
        const approvedMinutes = Number(row.approved_minutes) || 0;
        const eligibleDays = fullDays + halfDays * 0.5 + paidLeaveDays;
        let units = 1;
        let unitLabel = 'month';

        if (salaryType === 'per_lecture') {
          units = approvedLectures;
          unitLabel = 'lecture';
        } else if (salaryType === 'hourly') {
          units = approvedMinutes / 60;
          unitLabel = 'hour';
        } else if (salaryType === 'per_day') {
          units = eligibleDays;
          unitLabel = 'day';
        }

        const basePay = roundMoney(rate * units);
        const grossPay = roundMoney(basePay + allowances);
        const netPay = roundMoney(Math.max(0, grossPay - deductions));

        return {
          staff_id: row.staff_id,
          employee_id: row.employee_id,
          full_name: row.full_name,
          designation: row.designation,
          staff_type: row.staff_type,
          salary_type: salaryType,
          rate,
          units: roundMoney(units),
          unit_label: unitLabel,
          full_days: fullDays,
          half_days: halfDays,
          paid_leave_days: paidLeaveDays,
          eligible_days: roundMoney(eligibleDays),
          approved_lectures: approvedLectures,
          approved_hours: roundMoney(approvedMinutes / 60),
          pending_sessions: Number(row.pending_sessions) || 0,
          base_pay: basePay,
          allowances,
          deductions,
          gross_pay: grossPay,
          net_pay: netPay,
        };
      });

      res.status(200).json({ success: true, data: { ...period, employees } });
    } catch (error) {
      logger.error({ error, instituteId, month: period.month }, 'Could not calculate monthly payroll');
      res.status(500).json({ success: false, message: 'Unable to calculate monthly payroll' });
    } finally {
      client?.release();
    }
  },

  updatePaidLeaveDays: async (req: Request, res: Response): Promise<void> => {
    const { instituteId, userId } = getActor(req);
    if (!instituteId || !userId) {
      res.status(401).json({ success: false, message: 'A valid institution session is required' });
      return;
    }
    const staffId = uuidSchema.safeParse(req.params.staffId);
    const period = getPayrollPeriod(req.query.month);
    const parsedBody = paidLeaveSchema.safeParse(req.body);
    if (!staffId.success || !period || !parsedBody.success) {
      res.status(400).json({ success: false, message: 'Provide a valid staff ID, payroll month, and paid-leave day count.' });
      return;
    }

    let client: PoolClient | undefined;
    try {
      const scope = getUserScope(req);
      const [yearText, monthText] = period.month.split('-');
      const daysInMonth = new Date(Date.UTC(Number(yearText), Number(monthText), 0)).getUTCDate();

      client = await pool.connect();
      const result = await client.query<{ fn_update_paid_leave_days: PayrollMutationResult }>(
        `SELECT public.fn_update_paid_leave_days(
          $1::uuid, $2::uuid, $3::date, $4::date, $5::int, $6::numeric, $7::uuid, $8::boolean, $9::text[]
        ) AS fn_update_paid_leave_days`,
        [
          instituteId,
          staffId.data,
          period.start,
          period.end,
          daysInMonth,
          parsedBody.data.paid_leave_days,
          userId,
          scope.isBranchRestricted,
          scope.branchIds,
        ],
      );

      const out = result.rows[0]?.fn_update_paid_leave_days;
      if (!out?.ok) {
        res.status(out?.status || 400).json({ success: false, message: out?.message || 'Unable to save paid leave days' });
        return;
      }

      const dataObj = (out.data || {}) as { paid_leave_days?: number | string };
      res.status(200).json({
        success: true,
        data: { paid_leave_days: Number(dataObj.paid_leave_days ?? 0) },
      });
    } catch (error) {
      logger.error({ error, instituteId, staffId: staffId.data, month: period.month }, 'Could not save manual paid leave days');
      res.status(500).json({ success: false, message: 'Unable to save paid leave days' });
    } finally {
      client?.release();
    }
  },

  listPayrollTeachingSessions: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getActor(req);
    if (!instituteId) {
      res.status(401).json({ success: false, message: 'A valid institution session is required' });
      return;
    }
    const period = getPayrollPeriod(req.query.month);
    if (!period) {
      res.status(400).json({ success: false, message: 'Payroll month must use YYYY-MM format' });
      return;
    }

    let client: PoolClient | undefined;
    try {
      const scope = getUserScope(req);
      if (scope.isBranchRestricted && scope.branchIds.length === 0) {
        res.status(200).json({ success: true, data: [] });
        return;
      }
      client = await pool.connect();
      const result = await client.query<{ fn_list_payroll_teaching_sessions: unknown[] }>(
        `SELECT public.fn_list_payroll_teaching_sessions($1::uuid, $2::date, $3::date, $4::boolean, $5::uuid[]) AS fn_list_payroll_teaching_sessions`,
        [instituteId, period.start, period.end, scope.isBranchRestricted, scope.branchIds],
      );
      res.status(200).json({ success: true, data: result.rows[0]?.fn_list_payroll_teaching_sessions ?? [] });
    } catch (error) {
      logger.error({ error, instituteId, month: period.month }, 'Could not list payroll teaching sessions');
      res.status(500).json({ success: false, message: 'Unable to load teaching sessions' });
    } finally {
      client?.release();
    }
  },

  reviewTeachingSession: async (req: Request, res: Response): Promise<void> => {
    const { instituteId, userId } = getActor(req);
    if (!instituteId || !userId) {
      res.status(401).json({ success: false, message: 'A valid institution session is required' });
      return;
    }
    const sessionId = uuidSchema.safeParse(req.params.sessionId);
    const parsedBody = sessionReviewSchema.safeParse(req.body);
    if (!sessionId.success || !parsedBody.success) {
      res.status(400).json({ success: false, message: 'Provide a valid session and review decision.' });
      return;
    }

    let client: PoolClient | undefined;
    try {
      const scope = getUserScope(req);
      if (scope.isBranchRestricted && scope.branchIds.length === 0) {
        res.status(403).json({ success: false, message: 'You do not have access to review teaching sessions.' });
        return;
      }
      client = await pool.connect();
      const result = await client.query<{ fn_review_teaching_session: PayrollMutationResult }>(
        `SELECT public.fn_review_teaching_session($1::uuid, $2::uuid, $3::text, $4::text, $5::uuid, $6::boolean, $7::uuid[]) AS fn_review_teaching_session`,
        [
          instituteId,
          sessionId.data,
          parsedBody.data.status,
          parsedBody.data.review_remarks,
          userId,
          scope.isBranchRestricted,
          scope.branchIds,
        ],
      );
      const out = result.rows[0]?.fn_review_teaching_session;
      if (!out?.ok) {
        res.status(out?.status || 400).json({ success: false, message: out?.message || 'Unable to review teaching session' });
        return;
      }
      res.status(200).json({ success: true, data: out.data });
    } catch (error) {
      logger.error({ error, instituteId, sessionId: sessionId.data }, 'Could not review teaching session');
      res.status(500).json({ success: false, message: 'Unable to review teaching session' });
    } finally {
      client?.release();
    }
  },

  listMyTeachingSessions: async (req: Request, res: Response): Promise<void> => {
    const { instituteId, userId } = getActor(req);
    if (!instituteId || !userId) {
      res.status(401).json({ success: false, message: 'A valid employee session is required' });
      return;
    }
    const period = getPayrollPeriod(req.query.month);
    if (!period) {
      res.status(400).json({ success: false, message: 'Month must use YYYY-MM format' });
      return;
    }

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const result = await client.query<{ fn_list_my_teaching_sessions: PayrollMutationResult }>(
        `SELECT public.fn_list_my_teaching_sessions($1::uuid, $2::uuid, $3::date, $4::date) AS fn_list_my_teaching_sessions`,
        [instituteId, userId, period.start, period.end],
      );
      const out = result.rows[0]?.fn_list_my_teaching_sessions;
      if (!out?.ok) {
        res.status(out?.status || 403).json({ success: false, message: out?.message || 'Unable to load teaching sessions' });
        return;
      }
      res.status(200).json({ success: true, data: out.data ?? [] });
    } catch (error) {
      logger.error({ error, instituteId, userId, month: period.month }, 'Could not list teacher teaching sessions');
      res.status(500).json({ success: false, message: 'Unable to load your teaching sessions' });
    } finally {
      client?.release();
    }
  },

  submitTeachingSession: async (req: Request, res: Response): Promise<void> => {
    const { instituteId, userId } = getActor(req);
    if (!instituteId || !userId) {
      res.status(401).json({ success: false, message: 'A valid employee session is required' });
      return;
    }
    const parsedBody = sessionSubmissionSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({ success: false, message: parsedBody.error.issues[0]?.message });
      return;
    }

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const result = await client.query<{ fn_submit_teaching_session: PayrollMutationResult }>(
        `SELECT public.fn_submit_teaching_session($1::uuid, $2::uuid, $3::uuid, $4::date, $5::text) AS fn_submit_teaching_session`,
        [
          instituteId,
          userId,
          parsedBody.data.timetable_slot_id,
          parsedBody.data.session_date,
          parsedBody.data.notes,
        ],
      );
      const out = result.rows[0]?.fn_submit_teaching_session;
      if (!out?.ok) {
        res.status(out?.status || 400).json({ success: false, message: out?.message || 'Unable to submit teaching session' });
        return;
      }
      res.status(out.status || 201).json({ success: true, data: out.data, message: out.message });
    } catch (error) {
      logger.error(
        { error, instituteId, userId, slotId: parsedBody.data.timetable_slot_id },
        'Could not submit teaching session',
      );
      res.status(500).json({ success: false, message: 'Unable to submit teaching session' });
    } finally {
      client?.release();
    }
  },
};

export default payrollService;
