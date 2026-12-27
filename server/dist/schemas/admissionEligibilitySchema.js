"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.admissionEligibilitySchema = void 0;
const zod_1 = require("zod");
exports.admissionEligibilitySchema = zod_1.z.object({
    decision: zod_1.z.enum(['pending', 'eligible', 'not_eligible']),
    remarks: zod_1.z.string().trim().max(5000).default(''),
});
//# sourceMappingURL=admissionEligibilitySchema.js.map