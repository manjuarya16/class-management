"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.examFormatInputSchema = void 0;
const zod_1 = require("zod");
exports.examFormatInputSchema = zod_1.z.object({
    name: zod_1.z.string().trim().min(1, "Exam type name is required").max(100),
    marking_scheme: zod_1.z.enum(["theory", "practical", "combined"]),
});
//# sourceMappingURL=examFormatSchema.js.map