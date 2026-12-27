"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.internalEnquirySchema = void 0;
const zod_1 = require("zod");
const portalSchemas_1 = require("./portalSchemas");
const validDate = (value) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value))
        return false;
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};
const blankToNull = (value) => typeof value === 'string' && value.trim() === '' ? null : value;
exports.internalEnquirySchema = portalSchemas_1.publicEnquirySchema
    .omit({ consent_given: true, course_id: true, branch_id: true })
    .extend({
    date_of_birth: zod_1.z
        .string()
        .trim()
        .min(1, 'Date of birth is required')
        .refine(validDate, 'Please enter a valid date of birth'),
    course_id: zod_1.z.string().uuid('Please select a valid course / programme of interest'),
    branch_name: zod_1.z.preprocess(blankToNull, zod_1.z.string().trim().max(150).nullable().optional()),
    source: zod_1.z.preprocess(blankToNull, zod_1.z.string().trim().max(50).nullable().optional()),
    assigned_to: zod_1.z.preprocess(blankToNull, zod_1.z.string().uuid().nullable().optional()),
    next_followup_at: zod_1.z.preprocess(blankToNull, zod_1.z
        .string()
        .trim()
        .refine(validDate, 'Please enter a valid follow-up date')
        .nullable()
        .optional()),
    city: zod_1.z.preprocess(blankToNull, zod_1.z.string().trim().max(100).nullable().optional()),
});
//# sourceMappingURL=internalEnquirySchema.js.map