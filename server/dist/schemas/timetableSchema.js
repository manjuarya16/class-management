"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.respondSubstitutionSchema = exports.assignSubstitutionSchema = exports.occurrenceQuerySchema = exports.occurrenceStatusSchema = void 0;
const zod_1 = require("zod");
const dateSchema = zod_1.z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
});
exports.occurrenceStatusSchema = zod_1.z.enum([
    'scheduled',
    'substitution_pending',
    'substituted',
    'needs_action',
    'held',
    'cancelled',
    'rescheduled',
    'extra',
    'approved',
]);
exports.occurrenceQuerySchema = zod_1.z.object({
    rule_id: zod_1.z.string().uuid(),
    from_date: dateSchema,
    through_date: dateSchema,
    status: zod_1.z.union([exports.occurrenceStatusSchema, zod_1.z.literal('all')]).default('all'),
});
exports.assignSubstitutionSchema = zod_1.z.object({
    substitute_teacher_id: zod_1.z.string().uuid(),
    reason: zod_1.z.string().trim().min(2).max(500),
});
exports.respondSubstitutionSchema = zod_1.z.object({
    response: zod_1.z.enum(['accept', 'decline']),
});
//# sourceMappingURL=timetableSchema.js.map