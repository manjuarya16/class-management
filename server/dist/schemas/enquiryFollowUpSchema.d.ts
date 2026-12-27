import { z } from 'zod';
export declare const enquiryFollowUpSchema: z.ZodObject<{
    contact_method: z.ZodEnum<{
        Call: "Call";
        WhatsApp: "WhatsApp";
        Visit: "Visit";
        Email: "Email";
    }>;
    outcome: z.ZodEnum<{
        Interested: "Interested";
        Contacted: "Contacted";
        "Follow-up": "Follow-up";
        "No Response": "No Response";
        "Not Interested": "Not Interested";
    }>;
    next_followup_at: z.ZodString;
    notes: z.ZodString;
}, z.core.$strip>;
//# sourceMappingURL=enquiryFollowUpSchema.d.ts.map