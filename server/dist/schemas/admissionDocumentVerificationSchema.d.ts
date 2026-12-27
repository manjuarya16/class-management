import { z } from 'zod';
export declare const admissionDocumentVerificationSchema: z.ZodUnion<readonly [z.ZodObject<{
    storage_key: z.ZodString;
    status: z.ZodDefault<z.ZodOptional<z.ZodEnum<{
        pending: "pending";
        rejected: "rejected";
        verified: "verified";
    }>>>;
    reviewer_note: z.ZodDefault<z.ZodOptional<z.ZodString>>;
}, z.core.$strip>, z.ZodObject<{
    mark_all: z.ZodLiteral<true>;
}, z.core.$strip>]>;
//# sourceMappingURL=admissionDocumentVerificationSchema.d.ts.map