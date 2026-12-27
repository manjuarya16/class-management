import { z } from 'zod';
declare const announcementFields: z.ZodObject<{
    title: z.ZodString;
    message: z.ZodString;
    expires_at: z.ZodDefault<z.ZodOptional<z.ZodNullable<z.ZodString>>>;
}, z.core.$strip>;
export declare const announcementInputSchema: z.ZodObject<{
    title: z.ZodString;
    message: z.ZodString;
    expires_at: z.ZodDefault<z.ZodOptional<z.ZodNullable<z.ZodString>>>;
}, z.core.$strip>;
export declare const announcementUpdateSchema: z.ZodObject<{
    title: z.ZodString;
    message: z.ZodString;
    expires_at: z.ZodDefault<z.ZodOptional<z.ZodNullable<z.ZodString>>>;
}, z.core.$strip>;
export declare const announcementStatusSchema: z.ZodObject<{
    status: z.ZodEnum<{
        active: "active";
        inactive: "inactive";
    }>;
}, z.core.$strip>;
export declare const announcementIdSchema: z.ZodString;
export type AnnouncementInput = z.infer<typeof announcementFields>;
export {};
//# sourceMappingURL=announcementSchema.d.ts.map