"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.transferStudentSchema = exports.enrollStudentSchema = exports.updateBatchSchema = exports.createBatchSchema = void 0;
const zod_1 = require("zod");
exports.createBatchSchema = zod_1.z.object({
    course_id: zod_1.z.string().uuid('Course is required'),
    branch_id: zod_1.z.string().uuid().optional().nullable(),
    code: zod_1.z.string().optional(),
    name: zod_1.z.string().min(2, 'Batch name is required'),
    start_date: zod_1.z.string().optional().nullable(),
    end_date: zod_1.z.string().optional().nullable(),
    start_time: zod_1.z.string().optional().nullable(),
    end_time: zod_1.z.string().optional().nullable(),
    days_of_week: zod_1.z.array(zod_1.z.number().int().min(1).max(7)).default([1, 2, 3, 4, 5]),
    capacity: zod_1.z.number().int().positive('Capacity must be at least 1').default(30),
    classroom: zod_1.z.string().optional().default(''),
    teacher_name: zod_1.z.string().optional().default(''),
    teacher_id: zod_1.z.string().uuid().optional().nullable(),
    subject_ids: zod_1.z.array(zod_1.z.string().uuid()).optional().default([]),
    admission_open: zod_1.z.boolean().default(true),
    status: zod_1.z
        .enum([
        'Upcoming',
        'Ongoing',
        'Completed',
        'Cancelled',
        'Suspended',
        'upcoming',
        'ongoing',
        'completed',
        'cancelled',
        'suspended',
    ])
        .default('Upcoming'),
    remarks: zod_1.z.string().optional().default(''),
});
exports.updateBatchSchema = exports.createBatchSchema.partial();
exports.enrollStudentSchema = zod_1.z.object({
    student_name: zod_1.z.string().min(2, 'Student name is required'),
    roll_number: zod_1.z.string().optional().default(''),
    student_email: zod_1.z.string().email().optional().or(zod_1.z.literal('')).nullable(),
    student_phone: zod_1.z.string().optional().default(''),
    enquiry_id: zod_1.z.string().uuid().optional().nullable(),
    application_id: zod_1.z.string().uuid().optional().nullable(),
});
exports.transferStudentSchema = zod_1.z.object({
    student_id: zod_1.z.string().uuid('Student ID is required'),
    target_batch_id: zod_1.z.string().uuid('Target batch ID is required'),
    transfer_reason: zod_1.z.string().optional().default('Batch rescheduling requested by student/administration'),
});
//# sourceMappingURL=batchSchema.js.map