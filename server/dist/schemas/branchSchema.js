"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.branchTransactionSchema = exports.transferStudentSchema = exports.branchInputSchema = void 0;
const zod_1 = require("zod");
exports.branchInputSchema = zod_1.z.object({
    name: zod_1.z.string().min(2, 'Branch name is required'),
    code: zod_1.z.string().optional().nullable(),
    contact_person: zod_1.z.string().optional().nullable(),
    phone: zod_1.z.string().optional().nullable(),
    email: zod_1.z.string().email().optional().or(zod_1.z.literal('')).nullable(),
    address_line: zod_1.z.string().optional().nullable(),
    city: zod_1.z.string().optional().nullable(),
    state: zod_1.z.string().optional().nullable(),
    pincode: zod_1.z.string().optional().nullable(),
    capacity: zod_1.z.coerce.number().min(1).default(200),
    operating_hours: zod_1.z.string().optional().nullable(),
    is_main: zod_1.z.boolean().default(false),
    status: zod_1.z.enum(['active', 'inactive', 'under_renovation', 'closed']).default('active'),
});
exports.transferStudentSchema = zod_1.z.object({
    student_id: zod_1.z.string().uuid().optional().nullable(),
    student_name: zod_1.z.string().min(2, 'Student name is required'),
    roll_number: zod_1.z.string().optional().nullable(),
    student_email: zod_1.z.string().optional().nullable(),
    from_branch_id: zod_1.z.string().uuid('Source branch is required'),
    to_branch_id: zod_1.z.string().uuid('Target branch is required'),
    to_batch_id: zod_1.z.string().uuid().optional().nullable(),
    from_batch_name: zod_1.z.string().optional().nullable(),
    to_batch_name: zod_1.z.string().optional().nullable(),
    transfer_reason: zod_1.z.string().min(3, 'Reason is required'),
});
exports.branchTransactionSchema = zod_1.z.object({
    branch_id: zod_1.z.string().uuid('Branch is required'),
    type: zod_1.z.enum(['income', 'expense']),
    category: zod_1.z.string().trim().min(2, 'Category is required').max(100),
    title: zod_1.z.string().trim().min(2, 'Title is required').max(200),
    amount: zod_1.z.coerce.number().positive('Amount must be greater than zero'),
    payment_method: zod_1.z.string().trim().max(40).default('cash'),
    reference_no: zod_1.z.string().trim().max(120).optional().nullable(),
    transaction_date: zod_1.z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    notes: zod_1.z.string().trim().max(1000).optional().nullable(),
});
//# sourceMappingURL=branchSchema.js.map