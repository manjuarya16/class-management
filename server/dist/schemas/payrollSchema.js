"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.sessionReviewSchema = exports.sessionSubmissionSchema = exports.paidLeaveSchema = exports.payrollDateSchema = exports.payrollMonthSchema = void 0;
const zod_1 = require("zod");
exports.payrollMonthSchema = zod_1.z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
exports.payrollDateSchema = zod_1.z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
exports.paidLeaveSchema = zod_1.z.object({
    paid_leave_days: zod_1.z.coerce.number().min(0).max(31).refine((value) => Number.isInteger(value * 2)),
});
exports.sessionSubmissionSchema = zod_1.z.object({
    timetable_slot_id: zod_1.z.string().uuid(),
    session_date: exports.payrollDateSchema,
    notes: zod_1.z.string().trim().max(500).optional().default(''),
});
exports.sessionReviewSchema = zod_1.z.object({
    status: zod_1.z.enum(['approved', 'rejected']),
    review_remarks: zod_1.z.string().trim().max(500).optional().default(''),
});
//# sourceMappingURL=payrollSchema.js.map