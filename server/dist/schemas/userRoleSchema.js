"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.deleteLogsSchema = exports.resetUserPasswordSchema = exports.roleInputSchema = exports.permissionSchema = exports.updateUserInputSchema = exports.userInputSchema = void 0;
const zod_1 = require("zod");
exports.userInputSchema = zod_1.z.object({
    name: zod_1.z.string().trim().min(1, 'Name is required'),
    email: zod_1.z.string().trim().email('Valid email is required'),
    phone: zod_1.z.string().optional().nullable().transform((val) => val?.trim() || null),
    designation: zod_1.z.string().optional().nullable().transform((val) => val?.trim() || null),
    role_name: zod_1.z
        .string()
        .optional()
        .nullable()
        .transform((val) => val?.trim() || 'Teacher')
        .refine((val) => {
        const lower = val.toLowerCase().trim();
        return !lower.includes('super_admin') && !lower.includes('super admin') && lower !== 'student';
    }, { message: 'Super Admin and Student roles cannot be assigned to system users.' }),
    role_id: zod_1.z.string().optional().nullable(),
    role_ids: zod_1.z.union([zod_1.z.array(zod_1.z.string().uuid()), zod_1.z.null().transform(() => [])]).optional().default([]),
    reporting_to_user_id: zod_1.z.preprocess((val) => (val === '' || val === undefined ? null : val), zod_1.z.string().uuid().nullable().optional()),
    branch_ids: zod_1.z.union([zod_1.z.array(zod_1.z.string()), zod_1.z.string().transform((s) => [s]), zod_1.z.null().transform(() => [])]).optional().default([]),
    branch_access_scope: zod_1.z.preprocess((val) => (typeof val === 'string' ? val.toLowerCase() : val), zod_1.z.enum(['all', 'assigned_branches']).default('all')),
    batch_ids: zod_1.z.union([zod_1.z.array(zod_1.z.string()), zod_1.z.string().transform((s) => [s]), zod_1.z.null().transform(() => [])]).optional().default([]),
    batch_access_scope: zod_1.z.preprocess((val) => (typeof val === 'string' ? val.toLowerCase() : val), zod_1.z.enum(['all', 'assigned_batches']).default('all')),
    course_ids: zod_1.z.union([zod_1.z.array(zod_1.z.string().uuid()), zod_1.z.string().transform((s) => [s]), zod_1.z.null().transform(() => [])]).optional().default([]),
    course_access_scope: zod_1.z.preprocess((val) => (typeof val === 'string' ? val.trim().toLowerCase() : val), zod_1.z.enum(['all', 'assigned_courses'], {
        message: 'Course access scope is required and must be "all" or "assigned_courses"',
    })),
    subject_ids: zod_1.z.union([zod_1.z.array(zod_1.z.string().uuid()), zod_1.z.string().transform((s) => [s]), zod_1.z.null().transform(() => [])]).optional(),
    max_weekly_hours: zod_1.z.coerce.number().int().min(1).max(80).optional(),
    sync_teacher_allocation: zod_1.z.boolean().optional().default(false),
    confirm_removals: zod_1.z.boolean().optional().default(false),
    status: zod_1.z.preprocess((val) => (typeof val === 'string' ? val.toLowerCase() : val), zod_1.z.enum(['active', 'inactive', 'suspended']).default('active')),
    password: zod_1.z.string().optional().nullable().transform((val) => (val && val.trim().length >= 6 ? val.trim() : undefined)),
});
exports.updateUserInputSchema = exports.userInputSchema.extend({
    course_access_scope: zod_1.z
        .preprocess((val) => (typeof val === 'string' ? val.trim().toLowerCase() : val), zod_1.z.enum(['all', 'assigned_courses'], {
        message: 'Course access scope must be "all" or "assigned_courses"',
    }))
        .optional(),
});
exports.permissionSchema = zod_1.z.object({
    can_view: zod_1.z.boolean().default(false),
    can_add: zod_1.z.boolean().default(false),
    can_edit: zod_1.z.boolean().default(false),
    can_delete: zod_1.z.boolean().default(false),
});
exports.roleInputSchema = zod_1.z.object({
    name: zod_1.z.string().min(2, 'Role name is required'),
    description: zod_1.z.string().optional().nullable(),
    parent_role_id: zod_1.z.preprocess((val) => (val === '' || val === undefined ? null : val), zod_1.z.string().uuid().nullable().optional()),
    permissions: zod_1.z.record(zod_1.z.string(), exports.permissionSchema),
});
exports.resetUserPasswordSchema = zod_1.z.object({
    new_password: zod_1.z.string().min(6, 'Password must be at least 6 characters long'),
});
exports.deleteLogsSchema = zod_1.z.object({
    ids: zod_1.z.array(zod_1.z.string().uuid()).optional().default([]),
    module: zod_1.z.string().optional(),
    clear_all: zod_1.z.boolean().optional().default(false),
});
//# sourceMappingURL=userRoleSchema.js.map