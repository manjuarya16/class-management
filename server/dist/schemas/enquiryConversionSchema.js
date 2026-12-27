"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.enquiryConversionSchema = void 0;
const zod_1 = require("zod");
exports.enquiryConversionSchema = zod_1.z.object({
    course_id: zod_1.z.string().uuid('The enquiry has no valid selected program').optional(),
    email: zod_1.z.union([zod_1.z.string().trim().toLowerCase().email().max(150), zod_1.z.literal('')]).optional(),
}).strict();
//# sourceMappingURL=enquiryConversionSchema.js.map