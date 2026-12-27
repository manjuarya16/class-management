import { z } from 'zod';

export const userInputSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(150),
  email: z.string().trim().max(254).email('Valid email is required'),
  phone: z.string().max(40).regex(/^[+()\d\s.-]*$/).optional().nullable().transform((val) => val?.trim() || null),
  designation: z.string().max(120).optional().nullable().transform((val) => val?.trim() || null),
  role_name: z
    .string()
    .max(100)
    .optional()
    .nullable()
    .transform((val) => val?.trim() || 'Teacher')
    .refine(
      (val) => {
        const lower = val.toLowerCase().trim();
        return !lower.includes('super_admin') && !lower.includes('super admin') && lower !== 'student';
      },
      { message: 'Super Admin and Student roles cannot be assigned to system users.' },
    ),
  role_id: z.string().optional().nullable(),
  role_ids: z.union([z.array(z.string().uuid()).max(500), z.null().transform(() => [])]).optional().default([]),
  reporting_to_user_id: z.preprocess(
    (val) => (val === '' || val === undefined ? null : val),
    z.string().uuid().nullable().optional(),
  ),
  branch_ids: z.union([z.array(z.string()).max(500), z.string().transform((s) => [s]), z.null().transform(() => [])]).optional().default([]),
  branch_access_scope: z.preprocess(
    (val) => (typeof val === 'string' ? val.toLowerCase() : val),
    z.enum(['all', 'assigned_branches']).default('all'),
  ),
  batch_ids: z.union([z.array(z.string()).max(500), z.string().transform((s) => [s]), z.null().transform(() => [])]).optional().default([]),
  batch_access_scope: z.preprocess(
    (val) => (typeof val === 'string' ? val.toLowerCase() : val),
    z.enum(['all', 'assigned_batches']).default('all'),
  ),
  course_ids: z.union([z.array(z.string().uuid()).max(500), z.string().transform((s) => [s]), z.null().transform(() => [])]).optional().default([]),
  course_access_scope: z.preprocess(
    (val) => (typeof val === 'string' ? val.trim().toLowerCase() : val),
    z.enum(['all', 'assigned_courses'], {
      message: 'Course access scope is required and must be "all" or "assigned_courses"',
    }),
  ),
  subject_ids: z.union([z.array(z.string().uuid()).max(500), z.string().transform((s) => [s]), z.null().transform(() => [])]).optional(),
  max_weekly_hours: z.coerce.number().int().min(1).max(80).optional(),
  sync_teacher_allocation: z.boolean().optional().default(false),
  confirm_removals: z.boolean().optional().default(false),
  status: z.preprocess(
    (val) => (typeof val === 'string' ? val.toLowerCase() : val),
    z.enum(['active', 'inactive', 'suspended']).default('active'),
  ),
  password: z.string().max(72).optional().nullable().transform((val) => (val && val.trim().length >= 6 ? val.trim() : undefined)),
});

export const updateUserInputSchema = userInputSchema.extend({
  course_access_scope: z
    .preprocess(
      (val) => (typeof val === 'string' ? val.trim().toLowerCase() : val),
      z.enum(['all', 'assigned_courses'], {
        message: 'Course access scope must be "all" or "assigned_courses"',
      }),
    )
    .optional(),
});

export const permissionSchema = z.object({
  can_view: z.boolean().default(false),
  can_add: z.boolean().default(false),
  can_edit: z.boolean().default(false),
  can_delete: z.boolean().default(false),
});

export const roleInputSchema = z.object({
  name: z.string().trim().min(2, 'Role name is required').max(100),
  description: z.string().trim().max(1000).optional().nullable(),
  parent_role_id: z.preprocess(
    (val) => (val === '' || val === undefined ? null : val),
    z.string().uuid().nullable().optional(),
  ),
  permissions: z.record(z.string(), permissionSchema),
});

export const resetUserPasswordSchema = z.object({
  new_password: z.string().min(6, 'Password must be at least 6 characters long').max(72),
});

export const deleteLogsSchema = z.object({
  ids: z.array(z.string().uuid()).optional().default([]),
  module: z.string().optional(),
  clear_all: z.boolean().optional().default(false),
});
