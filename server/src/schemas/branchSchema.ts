import { z } from 'zod';

export const branchInputSchema = z.object({
  name: z.string().trim().min(2, 'Branch name is required').max(150),
  code: z.string().trim().max(40).optional().nullable(),
  contact_person: z.string().trim().max(150).optional().nullable(),
  phone: z.string().trim().max(40).regex(/^[+()\d\s.-]*$/).optional().nullable(),
  email: z.string().trim().max(254).email().optional().or(z.literal('')).nullable(),
  address_line: z.string().trim().max(500).optional().nullable(),
  city: z.string().trim().max(100).optional().nullable(),
  state: z.string().trim().max(100).optional().nullable(),
  pincode: z.string().trim().max(20).regex(/^[A-Za-z0-9 -]*$/).optional().nullable(),
  capacity: z.coerce.number().int().min(10).max(1_000_000).default(200),
  operating_hours: z.string().trim().max(100).optional().nullable(),
  is_main: z.boolean().default(false),
  status: z.enum(['active', 'inactive', 'under_renovation', 'closed']).default('active'),
});

export const transferStudentSchema = z.object({
  student_id: z.string().uuid().optional().nullable(),
  student_name: z.string().trim().min(2, 'Student name is required').max(150),
  roll_number: z.string().trim().max(80).optional().nullable(),
  student_email: z.string().trim().max(254).email().or(z.literal('')).optional().nullable(),
  from_branch_id: z.string().uuid('Source branch is required'),
  to_branch_id: z.string().uuid('Target branch is required'),
  to_batch_id: z.string().uuid().optional().nullable(),
  from_batch_name: z.string().trim().max(200).optional().nullable(),
  to_batch_name: z.string().trim().max(200).optional().nullable(),
  transfer_reason: z.string().trim().min(3, 'Reason is required').max(1000),
});

export const branchTransactionSchema = z.object({
  branch_id: z.string().uuid('Branch is required'),
  type: z.enum(['income', 'expense']),
  category: z.string().trim().min(2, 'Category is required').max(100),
  title: z.string().trim().min(2, 'Title is required').max(200),
  amount: z.coerce.number().positive('Amount must be greater than zero'),
  payment_method: z.string().trim().max(40).default('cash'),
  reference_no: z.string().trim().max(120).optional().nullable(),
  transaction_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  notes: z.string().trim().max(1000).optional().nullable(),
});
