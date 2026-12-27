import { z } from 'zod';
export declare const bookDemoSchema: z.ZodObject<{
    contact_name: z.ZodString;
    organization_name: z.ZodString;
    email: z.ZodString;
    phone: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
    message: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
}, z.core.$strip>;
export declare const activateTrialSchema: z.ZodObject<{
    institution_name: z.ZodString;
    slug: z.ZodString;
    registration_no: z.ZodString;
    organization_objective: z.ZodOptional<z.ZodString>;
    institute_type: z.ZodEnum<{
        ngo: "ngo";
        coaching: "coaching";
        tuition: "tuition";
        school: "school";
        college: "college";
        university: "university";
        training: "training";
        hobby: "hobby";
        skill: "skill";
        other: "other";
    }>;
    email: z.ZodString;
    phone: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
    admin_name: z.ZodString;
    admin_email: z.ZodString;
    admin_password: z.ZodString;
    pricing_tier_id: z.ZodString;
}, z.core.$strip>;
//# sourceMappingURL=publicSignupSchemas.d.ts.map