"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.enquiryFollowUpSchema = void 0;
const zod_1 = require("zod");
const isValidDate = (value) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value))
        return false;
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};
exports.enquiryFollowUpSchema = zod_1.z.object({
    contact_method: zod_1.z.enum(['Call', 'WhatsApp', 'Visit', 'Email']),
    outcome: zod_1.z.enum(['Interested', 'Contacted', 'Follow-up', 'No Response', 'Not Interested']),
    next_followup_at: zod_1.z
        .string()
        .trim()
        .refine(isValidDate, 'Please enter a valid next follow-up date'),
    notes: zod_1.z.string().trim().min(1, 'Discussion notes are required').max(5000),
});
//# sourceMappingURL=enquiryFollowUpSchema.js.map