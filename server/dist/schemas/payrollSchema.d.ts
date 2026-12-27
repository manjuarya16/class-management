import { z } from 'zod';
export declare const payrollMonthSchema: z.ZodString;
export declare const payrollDateSchema: z.ZodString;
export declare const paidLeaveSchema: z.ZodObject<{
    paid_leave_days: z.ZodCoercedNumber<unknown>;
}, z.core.$strip>;
export declare const sessionSubmissionSchema: z.ZodObject<{
    timetable_slot_id: z.ZodString;
    session_date: z.ZodString;
    notes: z.ZodDefault<z.ZodOptional<z.ZodString>>;
}, z.core.$strip>;
export declare const sessionReviewSchema: z.ZodObject<{
    status: z.ZodEnum<{
        approved: "approved";
        rejected: "rejected";
    }>;
    review_remarks: z.ZodDefault<z.ZodOptional<z.ZodString>>;
}, z.core.$strip>;
//# sourceMappingURL=payrollSchema.d.ts.map