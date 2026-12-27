import { z } from 'zod';

export const payrollMonthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
export const payrollDateSchema = z.iso.date();

export const paidLeaveSchema = z.object({
  paid_leave_days: z.coerce.number().min(0).max(31).refine((value) => Number.isInteger(value * 2)),
});

export const sessionSubmissionSchema = z.object({
  timetable_slot_id: z.string().uuid(),
  session_date: payrollDateSchema,
  notes: z.string().trim().max(500).optional().default(''),
});

export const sessionReviewSchema = z.object({
  status: z.enum(['approved', 'rejected']),
  review_remarks: z.string().trim().max(500).optional().default(''),
});
