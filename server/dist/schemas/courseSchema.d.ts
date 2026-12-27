import { z } from 'zod';
export declare const feeComponentInputSchema: z.ZodObject<{
    id: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    branch_id: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    name: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    component_type: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    amount: z.ZodDefault<z.ZodCoercedNumber<unknown>>;
    due_date: z.ZodUnion<[z.ZodOptional<z.ZodNullable<z.ZodString>>, z.ZodLiteral<"">]>;
    is_payable_on_apply: z.ZodDefault<z.ZodOptional<z.ZodBoolean>>;
    is_refundable: z.ZodDefault<z.ZodOptional<z.ZodBoolean>>;
    tax_percent: z.ZodDefault<z.ZodOptional<z.ZodCoercedNumber<unknown>>>;
}, z.core.$strip>;
export declare const createCourseSchema: z.ZodObject<{
    name: z.ZodString;
    code: z.ZodOptional<z.ZodString>;
    branch_id: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    branch_ids: z.ZodOptional<z.ZodArray<z.ZodString>>;
    category: z.ZodOptional<z.ZodString>;
    category_id: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    level: z.ZodDefault<z.ZodString>;
    description: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    syllabus: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    duration_value: z.ZodCoercedNumber<unknown>;
    duration_unit: z.ZodString;
    mode: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    eligibility: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    prerequisites: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    brochure_url: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    is_public: z.ZodDefault<z.ZodOptional<z.ZodBoolean>>;
    status: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    subject_ids: z.ZodDefault<z.ZodOptional<z.ZodArray<z.ZodString>>>;
    extra: z.ZodDefault<z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>>;
    fee_components: z.ZodDefault<z.ZodOptional<z.ZodArray<z.ZodObject<{
        id: z.ZodNullable<z.ZodOptional<z.ZodString>>;
        branch_id: z.ZodNullable<z.ZodOptional<z.ZodString>>;
        name: z.ZodDefault<z.ZodOptional<z.ZodString>>;
        component_type: z.ZodDefault<z.ZodOptional<z.ZodString>>;
        amount: z.ZodDefault<z.ZodCoercedNumber<unknown>>;
        due_date: z.ZodUnion<[z.ZodOptional<z.ZodNullable<z.ZodString>>, z.ZodLiteral<"">]>;
        is_payable_on_apply: z.ZodDefault<z.ZodOptional<z.ZodBoolean>>;
        is_refundable: z.ZodDefault<z.ZodOptional<z.ZodBoolean>>;
        tax_percent: z.ZodDefault<z.ZodOptional<z.ZodCoercedNumber<unknown>>>;
    }, z.core.$strip>>>>;
}, z.core.$strip>;
export declare const updateCourseSchema: z.ZodObject<{
    name: z.ZodOptional<z.ZodString>;
    code: z.ZodOptional<z.ZodOptional<z.ZodString>>;
    branch_id: z.ZodOptional<z.ZodNullable<z.ZodOptional<z.ZodString>>>;
    branch_ids: z.ZodOptional<z.ZodOptional<z.ZodArray<z.ZodString>>>;
    category: z.ZodOptional<z.ZodOptional<z.ZodString>>;
    category_id: z.ZodOptional<z.ZodNullable<z.ZodOptional<z.ZodString>>>;
    level: z.ZodOptional<z.ZodDefault<z.ZodString>>;
    description: z.ZodOptional<z.ZodDefault<z.ZodOptional<z.ZodString>>>;
    syllabus: z.ZodOptional<z.ZodDefault<z.ZodOptional<z.ZodString>>>;
    duration_value: z.ZodOptional<z.ZodCoercedNumber<unknown>>;
    duration_unit: z.ZodOptional<z.ZodString>;
    mode: z.ZodOptional<z.ZodDefault<z.ZodOptional<z.ZodString>>>;
    eligibility: z.ZodOptional<z.ZodDefault<z.ZodOptional<z.ZodString>>>;
    prerequisites: z.ZodOptional<z.ZodDefault<z.ZodOptional<z.ZodString>>>;
    brochure_url: z.ZodOptional<z.ZodNullable<z.ZodOptional<z.ZodString>>>;
    is_public: z.ZodOptional<z.ZodDefault<z.ZodOptional<z.ZodBoolean>>>;
    status: z.ZodOptional<z.ZodDefault<z.ZodOptional<z.ZodString>>>;
    subject_ids: z.ZodOptional<z.ZodDefault<z.ZodOptional<z.ZodArray<z.ZodString>>>>;
    extra: z.ZodOptional<z.ZodDefault<z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>>>;
    fee_components: z.ZodOptional<z.ZodDefault<z.ZodOptional<z.ZodArray<z.ZodObject<{
        id: z.ZodNullable<z.ZodOptional<z.ZodString>>;
        branch_id: z.ZodNullable<z.ZodOptional<z.ZodString>>;
        name: z.ZodDefault<z.ZodOptional<z.ZodString>>;
        component_type: z.ZodDefault<z.ZodOptional<z.ZodString>>;
        amount: z.ZodDefault<z.ZodCoercedNumber<unknown>>;
        due_date: z.ZodUnion<[z.ZodOptional<z.ZodNullable<z.ZodString>>, z.ZodLiteral<"">]>;
        is_payable_on_apply: z.ZodDefault<z.ZodOptional<z.ZodBoolean>>;
        is_refundable: z.ZodDefault<z.ZodOptional<z.ZodBoolean>>;
        tax_percent: z.ZodDefault<z.ZodOptional<z.ZodCoercedNumber<unknown>>>;
    }, z.core.$strip>>>>>;
}, z.core.$strip>;
export declare const categorySchema: z.ZodObject<{
    name: z.ZodString;
    code: z.ZodOptional<z.ZodString>;
    description: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    status: z.ZodDefault<z.ZodEnum<{
        active: "active";
        inactive: "inactive";
        Active: "Active";
        Inactive: "Inactive";
    }>>;
}, z.core.$strip>;
export declare const academicLevelSchema: z.ZodObject<{
    name: z.ZodString;
    code: z.ZodOptional<z.ZodString>;
    description: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    status: z.ZodDefault<z.ZodEnum<{
        active: "active";
        inactive: "inactive";
        Active: "Active";
        Inactive: "Inactive";
    }>>;
}, z.core.$strip>;
export declare const feeTypeSchema: z.ZodObject<{
    name: z.ZodString;
    code: z.ZodOptional<z.ZodString>;
    description: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    status: z.ZodDefault<z.ZodEnum<{
        active: "active";
        inactive: "inactive";
        Active: "Active";
        Inactive: "Inactive";
    }>>;
}, z.core.$strip>;
export declare const subjectSchema: z.ZodObject<{
    code: z.ZodString;
    name: z.ZodString;
    type: z.ZodDefault<z.ZodEnum<{
        theory: "theory";
        practical: "practical";
        Core: "Core";
        Elective: "Elective";
        Practical: "Practical";
        Theory: "Theory";
        core: "core";
        elective: "elective";
    }>>;
    credits: z.ZodDefault<z.ZodCoercedNumber<unknown>>;
    description: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    status: z.ZodDefault<z.ZodEnum<{
        active: "active";
        suspended: "suspended";
        cancelled: "cancelled";
        Cancelled: "Cancelled";
        inactive: "inactive";
        discontinued: "discontinued";
        Active: "Active";
        Inactive: "Inactive";
        Suspended: "Suspended";
        Discontinued: "Discontinued";
    }>>;
}, z.core.$strip>;
export declare const updateSubjectCoursesSchema: z.ZodObject<{
    course_ids: z.ZodArray<z.ZodString>;
}, z.core.$strip>;
//# sourceMappingURL=courseSchema.d.ts.map