"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.departmentSchema = exports.timetableSlotActionSchema = exports.timetableSlotSchema = exports.timetableDateSchema = exports.updateStaffStatusSchema = exports.staffInputSchema = exports.experienceRowSchema = exports.qualificationRowSchema = void 0;
const zod_1 = require("zod");
exports.qualificationRowSchema = zod_1.z.object({
    degree: zod_1.z.string().trim().min(1),
    specialization: zod_1.z.string().trim().optional().default(''),
    institution: zod_1.z.string().trim().optional().default(''),
    passing_year: zod_1.z.string().trim().optional().default(''),
    grade: zod_1.z.string().trim().optional().default(''),
});
exports.experienceRowSchema = zod_1.z.object({
    organization: zod_1.z.string().trim().min(1),
    role_title: zod_1.z.string().trim().optional().default(''),
    from_date: zod_1.z.string().trim().optional().default(''),
    to_date: zod_1.z.string().trim().optional().default(''),
    years: zod_1.z.coerce.number().nonnegative().optional().default(0),
    remarks: zod_1.z.string().trim().optional().default(''),
});
exports.staffInputSchema = zod_1.z.object({
    employee_id: zod_1.z.string().trim().optional().default(''),
    staff_type: zod_1.z.enum(['teaching', 'non_teaching']).default('teaching'),
    full_name: zod_1.z.string().trim().min(2, 'Full name is required').max(150),
    email: zod_1.z.string().trim().email('Valid email is required').or(zod_1.z.literal('')).optional().default(''),
    phone: zod_1.z.string().trim().max(40).optional().default(''),
    alternate_phone: zod_1.z.string().trim().max(40).optional().default(''),
    gender: zod_1.z.string().trim().max(20).optional().default(''),
    date_of_birth: zod_1.z.string().trim().optional().nullable(),
    blood_group: zod_1.z.string().trim().max(15).optional().default(''),
    photo_url: zod_1.z.string().trim().optional().nullable(),
    current_address: zod_1.z.string().trim().max(500).optional().default(''),
    permanent_address: zod_1.z.string().trim().max(500).optional().default(''),
    emergency_contact_name: zod_1.z.string().trim().max(150).optional().default(''),
    emergency_contact_phone: zod_1.z.string().trim().max(40).optional().default(''),
    department: zod_1.z.string().trim().max(100).optional().default(''),
    designation: zod_1.z.string().trim().max(120).optional().default(''),
    employment_type: zod_1.z.enum(['full_time', 'part_time', 'visiting', 'contract']).default('full_time'),
    employment_status: zod_1.z.enum(['active', 'probation', 'on_leave', 'resigned', 'terminated', 'inactive']).default('active'),
    joining_date: zod_1.z.string().trim().optional().nullable(),
    leaving_date: zod_1.z.string().trim().optional().nullable(),
    total_experience_years: zod_1.z.coerce.number().min(0).max(80).default(0),
    qualifications: zod_1.z.array(exports.qualificationRowSchema).optional().default([]),
    experiences: zod_1.z.array(exports.experienceRowSchema).optional().default([]),
    course_ids: zod_1.z.array(zod_1.z.string()).optional().default([]),
    subject_ids: zod_1.z.array(zod_1.z.string()).optional().default([]),
    batch_ids: zod_1.z.array(zod_1.z.string()).optional().default([]),
    branch_ids: zod_1.z.array(zod_1.z.string()).optional().default([]),
    max_weekly_hours: zod_1.z.coerce.number().min(1).max(80).default(24),
    salary_type: zod_1.z.enum(['monthly', 'hourly', 'per_lecture', 'per_day', 'contract']).default('monthly'),
    basic_salary: zod_1.z.coerce.number().min(0).default(0),
    allowances: zod_1.z.coerce.number().min(0).default(0),
    deductions: zod_1.z.coerce.number().min(0).default(0),
    bank_name: zod_1.z.string().trim().max(120).optional().default(''),
    account_number: zod_1.z.string().trim().max(60).optional().default(''),
    ifsc_code: zod_1.z.string().trim().max(30).optional().default(''),
    upi_id: zod_1.z.string().trim().max(100).optional().default(''),
    pan_number: zod_1.z.string().trim().max(30).optional().default(''),
    notes: zod_1.z.string().trim().max(1500).optional().default(''),
    create_login_account: zod_1.z.boolean().optional().default(true),
    role_name: zod_1.z.string().trim().optional().default('Teacher'),
    role_id: zod_1.z.string().uuid().optional().nullable(),
    branch_access_scope: zod_1.z.enum(['all', 'assigned_branches']).optional().default('assigned_branches'),
    batch_access_scope: zod_1.z.enum(['all', 'assigned_batches']).optional().default('assigned_batches'),
    password: zod_1.z.string().optional().nullable(),
    existing_user_id: zod_1.z.string().uuid().optional().nullable(),
});
exports.updateStaffStatusSchema = zod_1.z.object({
    employment_status: zod_1.z.enum(['active', 'probation', 'on_leave', 'resigned', 'terminated', 'inactive']),
    leaving_date: zod_1.z.string().trim().optional().nullable(),
    reason: zod_1.z.string().trim().max(500).optional().default(''),
});
exports.timetableDateSchema = zod_1.z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must use YYYY-MM-DD format')
    .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, 'Date must be a valid calendar date');
exports.timetableSlotSchema = zod_1.z
    .object({
    branch_id: zod_1.z.string().uuid().optional().nullable(),
    course_id: zod_1.z.string().uuid().optional().nullable(),
    batch_id: zod_1.z.string().uuid('Batch is required'),
    subject_id: zod_1.z.string().uuid().optional().nullable(),
    staff_id: zod_1.z.string().uuid().optional().nullable(),
    teacher_user_id: zod_1.z.string().uuid().optional().nullable(),
    schedule_type: zod_1.z.enum(['weekly', 'date_wise']).optional(),
    class_date: exports.timetableDateSchema.nullable().optional(),
    effective_from: exports.timetableDateSchema.optional().nullable(),
    effective_to: exports.timetableDateSchema.optional().nullable(),
    day_of_week: zod_1.z.coerce.number().int().min(1).max(7).optional(),
    day_of_weeks: zod_1.z.array(zod_1.z.coerce.number().int().min(1).max(7)).min(1).max(7).optional(),
    start_time: zod_1.z.string().regex(/^\d{1,2}:\d{2}$/, 'Start time HH:MM is required'),
    end_time: zod_1.z.string().regex(/^\d{1,2}:\d{2}$/, 'End time HH:MM is required'),
    room_no: zod_1.z.string().trim().max(80).optional().default(''),
    slot_type: zod_1.z.enum(['lecture', 'lab', 'tutorial', 'doubt_session', 'exam']).default('lecture'),
    notes: zod_1.z.string().trim().max(500).optional().default(''),
    academic_year: zod_1.z.string().trim().max(50).optional().nullable(),
    period_number: zod_1.z.coerce.number().int().min(1).max(20).optional().nullable(),
    periods_count: zod_1.z.coerce.number().int().min(1).max(10).optional().default(1),
})
    .superRefine((data, context) => {
    const isWeekly = data.schedule_type === 'weekly' || (!data.schedule_type && !data.class_date);
    if (isWeekly && data.day_of_week === undefined && !data.day_of_weeks?.length) {
        context.addIssue({
            code: 'custom',
            path: ['day_of_weeks'],
            message: 'Select at least one weekday for a weekly schedule',
        });
    }
    if (data.day_of_weeks && new Set(data.day_of_weeks).size !== data.day_of_weeks.length) {
        context.addIssue({
            code: 'custom',
            path: ['day_of_weeks'],
            message: 'A weekday can only be selected once',
        });
    }
    if (data.schedule_type === 'weekly' && (!data.effective_from || !data.effective_to)) {
        context.addIssue({
            code: 'custom',
            path: ['effective_from'],
            message: 'From and to dates are required for a weekly schedule',
        });
    }
    if (data.effective_from && data.effective_to && data.effective_from > data.effective_to) {
        context.addIssue({
            code: 'custom',
            path: ['effective_to'],
            message: 'To date must be on or after from date',
        });
    }
    if (!isWeekly && !data.class_date) {
        context.addIssue({
            code: 'custom',
            path: ['class_date'],
            message: 'Class date is required for a date-wise schedule',
        });
    }
});
exports.timetableSlotActionSchema = zod_1.z.discriminatedUnion('action', [
    zod_1.z.object({ action: zod_1.z.literal('cancel') }),
    zod_1.z.object({ action: zod_1.z.literal('extend'), effective_to: exports.timetableDateSchema }),
]);
exports.departmentSchema = zod_1.z.object({
    name: zod_1.z.string().trim().min(1, 'Department name is required').max(100),
    department_type: zod_1.z.enum(['teaching', 'non_teaching', 'all']).default('all'),
    description: zod_1.z.string().trim().max(500).optional().default(''),
    is_active: zod_1.z.boolean().optional().default(true),
});
//# sourceMappingURL=staffSchema.js.map