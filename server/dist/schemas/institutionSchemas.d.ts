import { z } from 'zod';
export declare const createInstitutionSchema: z.ZodObject<{
    name: z.ZodString;
    slug: z.ZodPreprocess<z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>>, unknown>;
    logo_url: z.ZodPreprocess<z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodString, z.ZodLiteral<"">, z.ZodNull]>>, unknown>;
    banner_url: z.ZodPreprocess<z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">, z.ZodNull]>>, unknown>;
    tagline: z.ZodPreprocess<z.ZodOptional<z.ZodNullable<z.ZodString>>, unknown>;
    about: z.ZodPreprocess<z.ZodOptional<z.ZodNullable<z.ZodString>>, unknown>;
    vision_mission: z.ZodPreprocess<z.ZodOptional<z.ZodNullable<z.ZodString>>, unknown>;
    head_name: z.ZodPreprocess<z.ZodOptional<z.ZodNullable<z.ZodString>>, unknown>;
    head_message: z.ZodPreprocess<z.ZodOptional<z.ZodNullable<z.ZodString>>, unknown>;
    established_year: z.ZodOptional<z.ZodNullable<z.ZodNumber>>;
    registration_no: z.ZodPreprocess<z.ZodOptional<z.ZodNullable<z.ZodString>>, unknown>;
    email: z.ZodPreprocess<z.ZodString, unknown>;
    phone: z.ZodPreprocess<z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">, z.ZodNull]>>, unknown>;
    website: z.ZodPreprocess<z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">, z.ZodNull]>>, unknown>;
    social_links: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodString>>;
    facilities: z.ZodOptional<z.ZodArray<z.ZodObject<{
        name: z.ZodString;
        description: z.ZodOptional<z.ZodString>;
    }, z.core.$strip>>>;
    gallery: z.ZodOptional<z.ZodArray<z.ZodObject<{
        type: z.ZodString;
        url: z.ZodUnion<readonly [z.ZodString, z.ZodString]>;
        caption: z.ZodOptional<z.ZodString>;
    }, z.core.$strip>>>;
    achievements: z.ZodOptional<z.ZodArray<z.ZodObject<{
        title: z.ZodString;
        year: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strip>>>;
    recognitions: z.ZodDefault<z.ZodArray<z.ZodObject<{
        course_id: z.ZodPreprocess<z.ZodOptional<z.ZodNullable<z.ZodString>>, unknown>;
        kind: z.ZodEnum<{
            affiliation: "affiliation";
            accreditation: "accreditation";
            approval: "approval";
        }>;
        body_name: z.ZodString;
        body_type: z.ZodPreprocess<z.ZodOptional<z.ZodNullable<z.ZodEnum<{
            university: "university";
            other: "other";
            board: "board";
            regulator: "regulator";
            accreditor: "accreditor";
            skill_authority: "skill_authority";
            exam_board: "exam_board";
        }>>>, unknown>;
        reference_no: z.ZodPreprocess<z.ZodOptional<z.ZodNullable<z.ZodString>>, unknown>;
        grade: z.ZodPreprocess<z.ZodOptional<z.ZodNullable<z.ZodString>>, unknown>;
        valid_from: z.ZodPreprocess<z.ZodOptional<z.ZodNullable<z.ZodISODate>>, unknown>;
        valid_to: z.ZodPreprocess<z.ZodOptional<z.ZodNullable<z.ZodISODate>>, unknown>;
        document_url: z.ZodPreprocess<z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">, z.ZodNull]>>, unknown>;
        is_active: z.ZodDefault<z.ZodBoolean>;
        sort_order: z.ZodDefault<z.ZodNumber>;
    }, z.core.$strip>>>;
    settings: z.ZodOptional<z.ZodObject<{}, z.core.$catchall<z.ZodUnknown>>>;
    status: z.ZodDefault<z.ZodEnum<{
        active: "active";
        pending: "pending";
        suspended: "suspended";
        closed: "closed";
    }>>;
    institute_type: z.ZodString & z.ZodType<"ngo" | "coaching" | "tuition" | "school" | "college" | "university" | "training" | "hobby" | "skill" | "other", string, z.core.$ZodTypeInternals<"ngo" | "coaching" | "tuition" | "school" | "college" | "university" | "training" | "hobby" | "skill" | "other", string>>;
    admin_name: z.ZodString;
    admin_email: z.ZodString;
    admin_password: z.ZodString;
}, z.core.$strip>;
export declare const updateInstitutionSchema: z.ZodObject<{
    settings: z.ZodOptional<z.ZodObject<{}, z.core.$catchall<z.ZodUnknown>>>;
    status: z.ZodDefault<z.ZodEnum<{
        active: "active";
        pending: "pending";
        suspended: "suspended";
        closed: "closed";
    }>>;
    name: z.ZodString;
    email: z.ZodPreprocess<z.ZodString, unknown>;
    logo_url: z.ZodPreprocess<z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodString, z.ZodLiteral<"">, z.ZodNull]>>, unknown>;
    phone: z.ZodPreprocess<z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">, z.ZodNull]>>, unknown>;
    institute_type: z.ZodString & z.ZodType<"ngo" | "coaching" | "tuition" | "school" | "college" | "university" | "training" | "hobby" | "skill" | "other", string, z.core.$ZodTypeInternals<"ngo" | "coaching" | "tuition" | "school" | "college" | "university" | "training" | "hobby" | "skill" | "other", string>>;
    slug: z.ZodPreprocess<z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>>, unknown>;
    banner_url: z.ZodPreprocess<z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">, z.ZodNull]>>, unknown>;
    tagline: z.ZodPreprocess<z.ZodOptional<z.ZodNullable<z.ZodString>>, unknown>;
    about: z.ZodPreprocess<z.ZodOptional<z.ZodNullable<z.ZodString>>, unknown>;
    vision_mission: z.ZodPreprocess<z.ZodOptional<z.ZodNullable<z.ZodString>>, unknown>;
    head_name: z.ZodPreprocess<z.ZodOptional<z.ZodNullable<z.ZodString>>, unknown>;
    head_message: z.ZodPreprocess<z.ZodOptional<z.ZodNullable<z.ZodString>>, unknown>;
    established_year: z.ZodOptional<z.ZodNullable<z.ZodNumber>>;
    registration_no: z.ZodPreprocess<z.ZodOptional<z.ZodNullable<z.ZodString>>, unknown>;
    website: z.ZodPreprocess<z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">, z.ZodNull]>>, unknown>;
    social_links: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodString>>;
    facilities: z.ZodOptional<z.ZodArray<z.ZodObject<{
        name: z.ZodString;
        description: z.ZodOptional<z.ZodString>;
    }, z.core.$strip>>>;
    gallery: z.ZodOptional<z.ZodArray<z.ZodObject<{
        type: z.ZodString;
        url: z.ZodUnion<readonly [z.ZodString, z.ZodString]>;
        caption: z.ZodOptional<z.ZodString>;
    }, z.core.$strip>>>;
    achievements: z.ZodOptional<z.ZodArray<z.ZodObject<{
        title: z.ZodString;
        year: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strip>>>;
    recognitions: z.ZodDefault<z.ZodArray<z.ZodObject<{
        course_id: z.ZodPreprocess<z.ZodOptional<z.ZodNullable<z.ZodString>>, unknown>;
        kind: z.ZodEnum<{
            affiliation: "affiliation";
            accreditation: "accreditation";
            approval: "approval";
        }>;
        body_name: z.ZodString;
        body_type: z.ZodPreprocess<z.ZodOptional<z.ZodNullable<z.ZodEnum<{
            university: "university";
            other: "other";
            board: "board";
            regulator: "regulator";
            accreditor: "accreditor";
            skill_authority: "skill_authority";
            exam_board: "exam_board";
        }>>>, unknown>;
        reference_no: z.ZodPreprocess<z.ZodOptional<z.ZodNullable<z.ZodString>>, unknown>;
        grade: z.ZodPreprocess<z.ZodOptional<z.ZodNullable<z.ZodString>>, unknown>;
        valid_from: z.ZodPreprocess<z.ZodOptional<z.ZodNullable<z.ZodISODate>>, unknown>;
        valid_to: z.ZodPreprocess<z.ZodOptional<z.ZodNullable<z.ZodISODate>>, unknown>;
        document_url: z.ZodPreprocess<z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">, z.ZodNull]>>, unknown>;
        is_active: z.ZodDefault<z.ZodBoolean>;
        sort_order: z.ZodDefault<z.ZodNumber>;
    }, z.core.$strip>>>;
}, z.core.$strip>;
export declare const uploadBrandingImageSchema: z.ZodObject<{
    kind: z.ZodEnum<{
        logo: "logo";
        favicon: "favicon";
    }>;
    mime_type: z.ZodEnum<{
        "image/jpeg": "image/jpeg";
        "image/png": "image/png";
        "image/webp": "image/webp";
        "image/gif": "image/gif";
        "image/svg+xml": "image/svg+xml";
        "image/x-icon": "image/x-icon";
        "image/vnd.microsoft.icon": "image/vnd.microsoft.icon";
    }>;
    content_base64: z.ZodString;
}, z.core.$strip>;
//# sourceMappingURL=institutionSchemas.d.ts.map