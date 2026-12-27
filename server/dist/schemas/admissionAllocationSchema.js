"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.admissionAllocationSchema = void 0;
const zod_1 = require("zod");
exports.admissionAllocationSchema = zod_1.z.object({
    course_id: zod_1.z.string().uuid(),
    branch_id: zod_1.z.string().uuid().nullable(),
    mode: zod_1.z.enum(['offline', 'online', 'hybrid']),
    batch_id: zod_1.z.string().uuid().nullable(),
});
//# sourceMappingURL=admissionAllocationSchema.js.map