"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.commonCitiesQuerySchema = exports.commonBatchesQuerySchema = void 0;
const zod_1 = require("zod");
exports.commonBatchesQuerySchema = zod_1.z.object({
    course_id: zod_1.z.string().uuid('A valid course is required'),
    branch_id: zod_1.z.string().uuid('Invalid branch').optional(),
});
exports.commonCitiesQuerySchema = zod_1.z.object({
    state_id: zod_1.z.coerce.number().int().positive('state_id is required and must be a valid number'),
});
//# sourceMappingURL=commonSchema.js.map