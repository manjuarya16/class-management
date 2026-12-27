import { z } from 'zod';
export declare const enquiryUuidSchema: z.ZodString;
export declare const enquiryConvertSchema: z.ZodObject<{
    course_id: z.ZodOptional<z.ZodString>;
    email: z.ZodUnion<[z.ZodOptional<z.ZodString>, z.ZodLiteral<"">]>;
}, z.core.$strip>;
export declare const enquiryListQuerySchema: z.ZodObject<{
    branch_id: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export declare const enquiryStaffOptionsQuerySchema: z.ZodObject<{
    enquiry_id: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export declare const enquiryAssignSchema: z.ZodObject<{
    assigned_to: z.ZodOptional<z.ZodNullable<z.ZodString>>;
}, z.core.$strip>;
export declare const enquiryCloseSchema: z.ZodObject<{
    lost_reason: z.ZodNullable<z.ZodOptional<z.ZodString>>;
}, z.core.$strip>;
//# sourceMappingURL=enquirySchema.d.ts.map