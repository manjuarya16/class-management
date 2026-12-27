"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createStudyMaterialSchema = void 0;
const zod_1 = require("zod");
exports.createStudyMaterialSchema = zod_1.z.object({
    title: zod_1.z.string().trim().min(1, 'Title and valid Course are required.'),
    course_id: zod_1.z.string().uuid('Title and valid Course are required.'),
    batch_id: zod_1.z.string().uuid().optional().nullable().or(zod_1.z.literal('')),
    subject_id: zod_1.z.string().uuid().optional().nullable().or(zod_1.z.literal('')),
    material_type: zod_1.z.string().trim().optional().default('notes'),
    description: zod_1.z.string().trim().optional().default(''),
    external_url: zod_1.z.string().trim().optional().nullable().or(zod_1.z.literal('')),
});
//# sourceMappingURL=teacherPortalSchema.js.map