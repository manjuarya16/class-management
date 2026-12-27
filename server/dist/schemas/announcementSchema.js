"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.announcementIdSchema = exports.announcementStatusSchema = exports.announcementUpdateSchema = exports.announcementInputSchema = void 0;
const zod_1 = require("zod");
const announcementFields = zod_1.z.object({
    title: zod_1.z.string().trim().min(1).max(200),
    message: zod_1.z.string().trim().min(1).max(100_000)
        .refine(value => value.replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;/gi, ' ').trim().length > 0, 'Announcement message is required')
        .refine(value => value.replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;/gi, ' ').trim().length <= 20_000, 'Announcement message cannot exceed 20,000 characters'),
    expires_at: zod_1.z.string().datetime({ offset: true }).nullable().optional().default(null),
});
exports.announcementInputSchema = announcementFields.refine(announcement => !announcement.expires_at || new Date(announcement.expires_at).getTime() > Date.now(), { message: 'Announcement expiry must be in the future', path: ['expires_at'] });
exports.announcementUpdateSchema = announcementFields;
exports.announcementStatusSchema = zod_1.z.object({
    status: zod_1.z.enum(['active', 'inactive']),
});
exports.announcementIdSchema = zod_1.z.string().uuid();
//# sourceMappingURL=announcementSchema.js.map