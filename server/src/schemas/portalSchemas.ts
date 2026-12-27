import { z } from 'zod';

const blankToEmpty = (value: unknown) =>
  typeof value === 'string' && value.trim() === '' ? '' : value;

const blankToNull = (value: unknown) =>
  typeof value === 'string' && value.trim() === '' ? null : value;

const optionalText = (maxLength: number) =>
  z.preprocess(
    blankToEmpty,
    z.string().trim().max(maxLength).nullable().optional()
  );

const optionalEmail = z.preprocess(
  blankToEmpty,
  z.union([z.string().trim().max(150).email('Invalid email address'), z.literal(''), z.null()]).optional()
);

const phoneRegex = /^[0-9]{10}$/;
const validDate = (value: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};
const validDateOfBirth = (value: string): boolean =>
  validDate(value) && value <= new Date().toISOString().slice(0, 10);

export const publicEnquirySchema = z.object({
  student_name: z
    .string()
    .trim()
    .min(2, 'Student name must be at least 2 characters')
    .max(150),
  date_of_birth: z
    .string()
    .trim()
    .min(1, 'Date of birth is required')
    .refine(validDateOfBirth, 'Enter a valid date of birth'),
  gender: z
    .string()
    .trim()
    .min(1, 'Gender is required')
    .max(30),
  parent_name: optionalText(150),
  guardian_phone: z.preprocess(
    blankToEmpty,
    z.union([z.string().trim().regex(phoneRegex, 'Guardian contact number must be a valid 10-digit number'), z.literal(''), z.null()]).optional()
  ),
  guardian_email: optionalEmail,
  phone: z
    .string()
    .trim()
    .regex(phoneRegex, 'Phone number must be a valid 10-digit mobile number'),
  email: optionalEmail,
  city: optionalText(100),
  course_id: z
    .string()
    .trim()
    .min(1, 'Please select a course / programme of interest'),
  branch_id: z.preprocess(blankToNull, z.string().uuid().nullable().optional()),
  batch_id: z.preprocess(blankToNull, z.string().uuid().nullable().optional()),
  preferred_contact_time: optionalText(100),
  message: optionalText(200),
  consent_given: z
    .preprocess((val) => val === true || val === 'true' || val === 1 || val === '1', z.boolean())
    .refine((val) => val === true, {
      message: 'You must consent to receive communications to submit an enquiry',
    }),
}).passthrough();

const admissionDocumentSchema = z.object({
  name: z.string().trim().min(1).max(255),
  mime_type: z.string().max(100).optional(),
  document_type: z.enum([
    'student_photo',
    'identity_proof',
    'academic_record',
    'other_document',
  ]).optional(),
  content_base64: z
    .string()
    .min(4)
    .max(5_592_408)
    .regex(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/)
    .optional(),
});

export const publicAdmissionSchema = z.object({
  student_name: z
    .string()
    .trim()
    .min(2, 'Student name must be at least 2 characters')
    .max(150),
  date_of_birth: z
    .string()
    .trim()
    .min(1, 'Date of birth is required')
    .refine(validDateOfBirth, 'Enter a valid date of birth'),
  gender: z
    .string()
    .trim()
    .min(1, 'Gender is required')
    .max(30)
    .default('Male'),
  phone: z
    .string()
    .trim()
    .regex(phoneRegex, 'Student mobile number must be a valid 10-digit number'),
  email: z
    .string()
    .trim()
    .max(150)
    .email('Please enter a valid student email address'),
  course_id: z.preprocess(blankToNull, z.string().trim().nullable().optional()),
  branch_id: z.preprocess(blankToNull, z.string().uuid().nullable().optional()),
  batch_id: z.preprocess(blankToNull, z.string().uuid().nullable().optional()),
  existing_student_id: z.string().uuid().optional(),
  mode: z.enum(['offline', 'online', 'hybrid']).default('offline'),
  guardian_name: z
    .string()
    .trim()
    .min(2, 'Guardian name must be at least 2 characters')
    .max(150),
  guardian_phone: z
    .string()
    .trim()
    .regex(phoneRegex, 'Guardian contact number must be a valid 10-digit number'),
  guardian_email: optionalEmail,
  address: optionalText(255),
  city: z
    .string()
    .trim()
    .min(1, 'City is required')
    .max(100),
  state: optionalText(100),
  pincode: optionalText(10),
  previous_school: optionalText(200),
  previous_marks: optionalText(100),
  remarks: optionalText(2000),
  declaration_accepted: z
    .preprocess((val) => val === true || val === 'true' || val === 1 || val === '1', z.boolean())
    .refine((val) => val === true, {
      message: 'You must confirm and agree to the admission regulations and terms of study',
    }),
  documents: z
    .array(admissionDocumentSchema)
    .max(20)
    .optional(),
  photo_name: optionalText(255),
  identity_name: optionalText(255),
  marksheet_name: optionalText(255),
  other_doc_name: optionalText(255),
  academic_year: optionalText(50),
  admission_no: optionalText(50),
  roll_number: optionalText(50),
  admission_date: z.preprocess(
    blankToNull,
    z.string().trim().refine(validDate, 'Enter a valid admission date').nullable().optional(),
  ),
  status: optionalText(50),
  blood_group: optionalText(10),
  religion: optionalText(50),
  category: optionalText(50),
  caste: optionalText(100),
  mother_tongue: optionalText(50),
  languages_known: optionalText(255),
  photo_url: optionalText(500),
  photo_base64: z.string().optional(),
  fee_plan: z.enum(['one_time', 'installment']).optional(),
  fee_cadence: optionalText(50),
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
}).passthrough().superRefine((data, context) => {
  let totalFileBytes = 0;
  for (const [index, document] of (data.documents ?? []).entries()) {
    if (!document.content_base64) continue;

    if (!['image/jpeg', 'image/png', 'application/pdf'].includes(document.mime_type ?? '')) {
      context.addIssue({
        code: 'custom',
        path: ['documents', index, 'mime_type'],
        message: 'Documents must be JPG, PNG, or PDF files',
      });
    }
    if (!document.document_type) {
      context.addIssue({
        code: 'custom',
        path: ['documents', index, 'document_type'],
        message: 'A document category is required for uploaded files',
      });
    }

    const padding = document.content_base64.endsWith('==')
      ? 2
      : document.content_base64.endsWith('=')
        ? 1
        : 0;
    totalFileBytes += (document.content_base64.length * 3) / 4 - padding;
  }

  if (totalFileBytes > 10 * 1024 * 1024) {
    context.addIssue({
      code: 'custom',
      path: ['documents'],
      message: 'The total size of all documents must be 10 MB or smaller',
    });
  }
});
