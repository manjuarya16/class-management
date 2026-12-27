"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.enquiryCloseSchema = exports.enquiryAssignSchema = exports.enquiryStaffOptionsQuerySchema = exports.enquiryListQuerySchema = exports.enquiryConvertSchema = exports.enquiryUuidSchema = void 0;
const zod_1 = require("zod");
exports.enquiryUuidSchema = zod_1.z.string().uuid();
exports.enquiryConvertSchema = zod_1.z.object({
    course_id: zod_1.z.string().uuid().optional(),
    email: zod_1.z.string().trim().email().optional().or(zod_1.z.literal('')),
});
exports.enquiryListQuerySchema = zod_1.z.object({
    branch_id: zod_1.z.string().uuid().optional(),
});
exports.enquiryStaffOptionsQuerySchema = zod_1.z.object({
    enquiry_id: zod_1.z.string().uuid().optional(),
});
exports.enquiryAssignSchema = zod_1.z.object({
    assigned_to: zod_1.z.string().uuid().nullable().optional(),
});
exports.enquiryCloseSchema = zod_1.z.object({
    lost_reason: zod_1.z.string().trim().max(300).optional().nullable(),
});
//# sourceMappingURL=enquirySchema.js.map