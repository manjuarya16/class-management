import { z } from 'zod';
export declare const userInputSchema: z.ZodObject<{
    name: z.ZodString;
    email: z.ZodString;
    phone: z.ZodPipe<z.ZodNullable<z.ZodOptional<z.ZodString>>, z.ZodTransform<string | null, string | null | undefined>>;
    designation: z.ZodPipe<z.ZodNullable<z.ZodOptional<z.ZodString>>, z.ZodTransform<string | null, string | null | undefined>>;
    role_name: z.ZodPipe<z.ZodNullable<z.ZodOptional<z.ZodString>>, z.ZodTransform<string, string | null | undefined>>;
    role_id: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    role_ids: z.ZodDefault<z.ZodOptional<z.ZodUnion<readonly [z.ZodArray<z.ZodString>, z.ZodPipe<z.ZodNull, z.ZodTransform<never[], null>>]>>>;
    reporting_to_user_id: z.ZodPreprocess<z.ZodOptional<z.ZodNullable<z.ZodString>>, unknown>;
    branch_ids: z.ZodDefault<z.ZodOptional<z.ZodUnion<readonly [z.ZodArray<z.ZodString>, z.ZodPipe<z.ZodString, z.ZodTransform<string[], string>>, z.ZodPipe<z.ZodNull, z.ZodTransform<never[], null>>]>>>;
    branch_access_scope: z.ZodPreprocess<z.ZodDefault<z.ZodEnum<{
        assigned_branches: "assigned_branches";
        all: "all";
    }>>, unknown>;
    batch_ids: z.ZodDefault<z.ZodOptional<z.ZodUnion<readonly [z.ZodArray<z.ZodString>, z.ZodPipe<z.ZodString, z.ZodTransform<string[], string>>, z.ZodPipe<z.ZodNull, z.ZodTransform<never[], null>>]>>>;
    batch_access_scope: z.ZodPreprocess<z.ZodDefault<z.ZodEnum<{
        assigned_batches: "assigned_batches";
        all: "all";
    }>>, unknown>;
    course_ids: z.ZodDefault<z.ZodOptional<z.ZodUnion<readonly [z.ZodArray<z.ZodString>, z.ZodPipe<z.ZodString, z.ZodTransform<string[], string>>, z.ZodPipe<z.ZodNull, z.ZodTransform<never[], null>>]>>>;
    course_access_scope: z.ZodPreprocess<z.ZodEnum<{
        assigned_courses: "assigned_courses";
        all: "all";
    }>, unknown>;
    subject_ids: z.ZodOptional<z.ZodUnion<readonly [z.ZodArray<z.ZodString>, z.ZodPipe<z.ZodString, z.ZodTransform<string[], string>>, z.ZodPipe<z.ZodNull, z.ZodTransform<never[], null>>]>>;
    max_weekly_hours: z.ZodOptional<z.ZodCoercedNumber<unknown>>;
    sync_teacher_allocation: z.ZodDefault<z.ZodOptional<z.ZodBoolean>>;
    confirm_removals: z.ZodDefault<z.ZodOptional<z.ZodBoolean>>;
    status: z.ZodPreprocess<z.ZodDefault<z.ZodEnum<{
        active: "active";
        suspended: "suspended";
        inactive: "inactive";
    }>>, unknown>;
    password: z.ZodPipe<z.ZodNullable<z.ZodOptional<z.ZodString>>, z.ZodTransform<string | undefined, string | null | undefined>>;
}, z.core.$strip>;
export declare const updateUserInputSchema: z.ZodObject<{
    name: z.ZodString;
    email: z.ZodString;
    phone: z.ZodPipe<z.ZodNullable<z.ZodOptional<z.ZodString>>, z.ZodTransform<string | null, string | null | undefined>>;
    designation: z.ZodPipe<z.ZodNullable<z.ZodOptional<z.ZodString>>, z.ZodTransform<string | null, string | null | undefined>>;
    role_name: z.ZodPipe<z.ZodNullable<z.ZodOptional<z.ZodString>>, z.ZodTransform<string, string | null | undefined>>;
    role_id: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    role_ids: z.ZodDefault<z.ZodOptional<z.ZodUnion<readonly [z.ZodArray<z.ZodString>, z.ZodPipe<z.ZodNull, z.ZodTransform<never[], null>>]>>>;
    reporting_to_user_id: z.ZodPreprocess<z.ZodOptional<z.ZodNullable<z.ZodString>>, unknown>;
    branch_ids: z.ZodDefault<z.ZodOptional<z.ZodUnion<readonly [z.ZodArray<z.ZodString>, z.ZodPipe<z.ZodString, z.ZodTransform<string[], string>>, z.ZodPipe<z.ZodNull, z.ZodTransform<never[], null>>]>>>;
    branch_access_scope: z.ZodPreprocess<z.ZodDefault<z.ZodEnum<{
        assigned_branches: "assigned_branches";
        all: "all";
    }>>, unknown>;
    batch_ids: z.ZodDefault<z.ZodOptional<z.ZodUnion<readonly [z.ZodArray<z.ZodString>, z.ZodPipe<z.ZodString, z.ZodTransform<string[], string>>, z.ZodPipe<z.ZodNull, z.ZodTransform<never[], null>>]>>>;
    batch_access_scope: z.ZodPreprocess<z.ZodDefault<z.ZodEnum<{
        assigned_batches: "assigned_batches";
        all: "all";
    }>>, unknown>;
    course_ids: z.ZodDefault<z.ZodOptional<z.ZodUnion<readonly [z.ZodArray<z.ZodString>, z.ZodPipe<z.ZodString, z.ZodTransform<string[], string>>, z.ZodPipe<z.ZodNull, z.ZodTransform<never[], null>>]>>>;
    subject_ids: z.ZodOptional<z.ZodUnion<readonly [z.ZodArray<z.ZodString>, z.ZodPipe<z.ZodString, z.ZodTransform<string[], string>>, z.ZodPipe<z.ZodNull, z.ZodTransform<never[], null>>]>>;
    max_weekly_hours: z.ZodOptional<z.ZodCoercedNumber<unknown>>;
    sync_teacher_allocation: z.ZodDefault<z.ZodOptional<z.ZodBoolean>>;
    confirm_removals: z.ZodDefault<z.ZodOptional<z.ZodBoolean>>;
    status: z.ZodPreprocess<z.ZodDefault<z.ZodEnum<{
        active: "active";
        suspended: "suspended";
        inactive: "inactive";
    }>>, unknown>;
    password: z.ZodPipe<z.ZodNullable<z.ZodOptional<z.ZodString>>, z.ZodTransform<string | undefined, string | null | undefined>>;
    course_access_scope: z.ZodOptional<z.ZodPreprocess<z.ZodEnum<{
        assigned_courses: "assigned_courses";
        all: "all";
    }>, unknown>>;
}, z.core.$strip>;
export declare const permissionSchema: z.ZodObject<{
    can_view: z.ZodDefault<z.ZodBoolean>;
    can_add: z.ZodDefault<z.ZodBoolean>;
    can_edit: z.ZodDefault<z.ZodBoolean>;
    can_delete: z.ZodDefault<z.ZodBoolean>;
}, z.core.$strip>;
export declare const roleInputSchema: z.ZodObject<{
    name: z.ZodString;
    description: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    parent_role_id: z.ZodPreprocess<z.ZodOptional<z.ZodNullable<z.ZodString>>, unknown>;
    permissions: z.ZodRecord<z.ZodString, z.ZodObject<{
        can_view: z.ZodDefault<z.ZodBoolean>;
        can_add: z.ZodDefault<z.ZodBoolean>;
        can_edit: z.ZodDefault<z.ZodBoolean>;
        can_delete: z.ZodDefault<z.ZodBoolean>;
    }, z.core.$strip>>;
}, z.core.$strip>;
export declare const resetUserPasswordSchema: z.ZodObject<{
    new_password: z.ZodString;
}, z.core.$strip>;
export declare const deleteLogsSchema: z.ZodObject<{
    ids: z.ZodDefault<z.ZodOptional<z.ZodArray<z.ZodString>>>;
    module: z.ZodOptional<z.ZodString>;
    clear_all: z.ZodDefault<z.ZodOptional<z.ZodBoolean>>;
}, z.core.$strip>;
//# sourceMappingURL=userRoleSchema.d.ts.map