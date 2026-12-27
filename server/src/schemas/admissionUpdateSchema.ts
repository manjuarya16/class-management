import { z } from 'zod';

const blankToNull = (value: unknown) =>
  typeof value === 'string' && value.trim() === '' ? null : value;

const validDate = (value: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};

const normalizeStatusInput = (val: unknown): unknown => {
  if (typeof val !== 'string') return val;
  const s = val.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (s === 'application_submitted' || s === 'submitted' || s === 'draft') return 'submitted';
  if (s === 'under_review' || s === 'documents_verification' || s === 'documents_pending' || s === 'under_verification' || s === 'information_requested') return 'under_review';
  if (s === 'approved' || s === 'pending_approval' || s === 'shortlisted' || s === 'fee_pending' || s === 'fee_paid') return 'approved';
  if (s === 'rejected') return 'rejected';
  if (s === 'withdrawn' || s === 'cancelled' || s === 'canceled') return 'withdrawn';
  if (s === 'admission_confirmed' || s === 'admitted' || s === 'admission_completed') return 'admitted';
  return s;
};

const optionalEmail = z.preprocess(
  blankToNull,
  z.string().trim().max(150).email('Enter a valid email address').nullable(),
);

const optionalPhone = z.preprocess(
  blankToNull,
  z.string().trim().regex(/^[0-9]{10}$/, 'Enter a valid 10-digit phone number').nullable(),
);

const optionalUuid = z.preprocess(
  blankToNull,
  z.string().uuid().optional().nullable(),
);
const optionalDate = z.preprocess(
  blankToNull,
  z.string().trim().refine(validDate, 'Enter a valid date').nullable().optional(),
);

export const admissionUpdateSchema = z.object({
  student_name: z.string().trim().min(2).max(150),
  date_of_birth: z.preprocess(
    blankToNull,
    z.string().refine(
      (value) => validDate(value) && value <= new Date().toISOString().slice(0, 10),
      'Enter a valid date of birth',
    ).nullable(),
  ),
  gender: z.string().trim().min(1).max(30),
  phone: z.string().trim().regex(/^[0-9]{10}$/, 'Enter a valid 10-digit student phone number'),
  email: optionalEmail,
  guardian_name: z.string().trim().max(150),
  guardian_phone: optionalPhone,
  guardian_email: optionalEmail,
  answers: z.record(z.string(), z.any()).optional().default({}),
  photo_url: z.string().max(500).optional().nullable(),
  academic_year: z.string().trim().max(50).optional().nullable(),
  admission_date: optionalDate,
  roll_number: z.string().trim().max(50).optional().nullable(),
  status: z.preprocess(normalizeStatusInput, z.string().trim().max(50).optional().nullable()),
  blood_group: z.string().trim().max(10).optional().nullable(),
  religion: z.string().trim().max(50).optional().nullable(),
  category: z.string().trim().max(50).optional().nullable(),
  caste: z.string().trim().max(100).optional().nullable(),
  mother_tongue: z.string().trim().max(50).optional().nullable(),
  languages_known: z.string().trim().max(255).optional().nullable(),
  fee_plan: z.enum(['one_time', 'installment']).optional(),
  fee_cadence: z.string().trim().max(50).optional(),
  first_due_date: z.string().refine(validDate, 'Enter a valid first due date').optional(),
  installment_count: z.coerce.number().int().min(1).max(24).optional(),
  installment_amount: z.coerce.number().nonnegative().max(100000000).optional(),
  total_fee_amount: z.coerce.number().nonnegative().max(100000000).optional(),
  paid_amount: z.coerce.number().nonnegative().max(100000000).optional(),
  payment_type: z.enum(['online', 'offline']).optional(),
  payment_collection_mode: z.enum(['pay_later', 'offline_now', 'razorpay']).optional(),
  offline_payment_method: z.enum(['cash', 'bank_transfer', 'cheque', 'upi', 'card', 'other']).optional(),
  offline_payment_reference: z.string().trim().max(150).optional(),
  razorpay_order_id: z.string().trim().max(150).optional(),
  razorpay_payment_id: z.string().trim().max(150).optional(),
  razorpay_signature: z.string().trim().max(300).optional(),
  existing_student_id: optionalUuid,
  course_id: optionalUuid,
  branch_id: optionalUuid,
  batch_id: optionalUuid,
}).passthrough();
