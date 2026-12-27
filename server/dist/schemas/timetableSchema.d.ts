import { z } from 'zod';
export declare const occurrenceStatusSchema: z.ZodEnum<{
    cancelled: "cancelled";
    scheduled: "scheduled";
    extra: "extra";
    approved: "approved";
    substitution_pending: "substitution_pending";
    substituted: "substituted";
    needs_action: "needs_action";
    held: "held";
    rescheduled: "rescheduled";
}>;
export declare const occurrenceQuerySchema: z.ZodObject<{
    rule_id: z.ZodString;
    from_date: z.ZodString;
    through_date: z.ZodString;
    status: z.ZodDefault<z.ZodUnion<readonly [z.ZodEnum<{
        cancelled: "cancelled";
        scheduled: "scheduled";
        extra: "extra";
        approved: "approved";
        substitution_pending: "substitution_pending";
        substituted: "substituted";
        needs_action: "needs_action";
        held: "held";
        rescheduled: "rescheduled";
    }>, z.ZodLiteral<"all">]>>;
}, z.core.$strip>;
export declare const assignSubstitutionSchema: z.ZodObject<{
    substitute_teacher_id: z.ZodString;
    reason: z.ZodString;
}, z.core.$strip>;
export declare const respondSubstitutionSchema: z.ZodObject<{
    response: z.ZodEnum<{
        accept: "accept";
        decline: "decline";
    }>;
}, z.core.$strip>;
//# sourceMappingURL=timetableSchema.d.ts.map