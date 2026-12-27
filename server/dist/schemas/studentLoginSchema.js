"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.studentLoginSchema = void 0;
const zod_1 = require("zod");
exports.studentLoginSchema = zod_1.z.object({
    email: zod_1.z.string().trim().toLowerCase().email().max(150),
    password: zod_1.z.string().min(6).max(128),
    slug: zod_1.z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(100),
});
//# sourceMappingURL=studentLoginSchema.js.map