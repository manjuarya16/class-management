import { z } from 'zod';
export declare const admissionStatusSchema: z.ZodObject<{
    status: z.ZodPreprocess<z.ZodEnum<{
        approved: "approved";
        rejected: "rejected";
        withdrawn: "withdrawn";
        submitted: "submitted";
        under_review: "under_review";
        admitted: "admitted";
        draft: "draft";
        documents_pending: "documents_pending";
        under_verification: "under_verification";
        information_requested: "information_requested";
        pending_approval: "pending_approval";
        shortlisted: "shortlisted";
        fee_pending: "fee_pending";
        fee_paid: "fee_paid";
        admission_completed: "admission_completed";
        registration_pending: "registration_pending";
        allocation_pending: "allocation_pending";
    }>, unknown>;
    notes: z.ZodDefault<z.ZodOptional<z.ZodString>>;
}, z.core.$strip>;
//# sourceMappingURL=admissionStatusSchema.d.ts.map