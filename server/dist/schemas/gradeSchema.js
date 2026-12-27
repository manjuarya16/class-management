"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.gradeInputSchema = void 0;
const zod_1 = require("zod");
exports.gradeInputSchema = zod_1.z
    .object({
    grade: zod_1.z.string().trim().min(1, "Grade is required").max(50),
    marks_from: zod_1.z.coerce.number().min(0).max(100),
    marks_upto: zod_1.z.coerce.number().min(0).max(100),
    grade_points: zod_1.z.coerce.number().min(0).max(10),
    status: zod_1.z.enum(["active", "inactive"]),
    description: zod_1.z.string().trim().max(2_000).optional().default(""),
})
    .refine((input) => input.marks_from <= input.marks_upto, {
    message: "Marks upto must be greater than or equal to marks from",
    path: ["marks_upto"],
});
//# sourceMappingURL=gradeSchema.js.map