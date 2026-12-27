import { z } from 'zod';

const phoneRegex = /^[0-9]{10}$/;
const validDate = (value: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};
const validDateOfBirth = (value: string): boolean =>
  validDate(value) && value <= new Date().toISOString().slice(0, 10);
const optionalText = (max: number) => z.string().max(max).optional();
const optionalUuid = z.union([z.string().uuid(), z.literal('')]).optional();

// -------------------------------------------------------------
// ADMISSION FORM SCHEMAS (5 Steps)
// -------------------------------------------------------------

// Step 0: Personal Information
export const admissionStep0Schema = z.object({
  student_name: z
    .string()
    .trim()
    .min(2, "Please enter student's full name (at least 2 characters)")
    .max(150, 'Student name must be 150 characters or fewer'),
  date_of_birth: z
    .string()
    .trim()
    .min(1, "Please select student's date of birth")
    .refine(validDateOfBirth, 'Please enter a valid date of birth'),
  gender: z
    .string()
    .trim()
    .min(1, 'Please select a gender')
    .max(30),
  phone: z
    .string()
    .trim()
    .regex(phoneRegex, 'Please enter a valid 10-digit mobile number'),
  email: z
    .string()
    .trim()
    .max(150, 'Email address must be 150 characters or fewer')
    .email('Please enter a valid student email address'),
  academic_year: optionalText(50),
  admission_date: z.string().optional().refine((value) => !value || validDate(value), 'Please enter a valid admission date'),
  admission_no: optionalText(50),
  roll_number: optionalText(50),
  status: optionalText(50),
  blood_group: optionalText(10),
  religion: optionalText(50),
  category: optionalText(50),
  caste: optionalText(100),
  mother_tongue: optionalText(50),
  languages_known: optionalText(255),
  photo_url: optionalText(500),
  photo_base64: z.string().max(5_592_500).optional(),
});

// Step 1: Course & Batch Selection
export const admissionStep1Schema = z.object({
  course_id: z
    .string()
    .trim()
    .min(1, 'Please select a course / programme of study'),
  branch_id: optionalUuid,
  mode: z.enum(['offline', 'online', 'hybrid']),
  batch_id: optionalUuid,
});

// Step 2: Guardian & Address Details (Combined)
export const admissionStep2Schema = z.object({
  guardian_name: z
    .string()
    .trim()
    .min(2, "Please enter parent / guardian's full name (at least 2 characters)")
    .max(150, 'Guardian name must be 150 characters or fewer'),
  guardian_phone: z
    .string()
    .trim()
    .regex(phoneRegex, 'Please enter a valid 10-digit guardian mobile number'),
  guardian_email: z
    .string()
    .trim()
    .max(150, 'Email address must be 150 characters or fewer')
    .email('Please enter a valid guardian email address')
    .optional()
    .or(z.literal('')),
  relationship: optionalText(50),
  guardian_occupation: optionalText(150),
  address: optionalText(255),
  permanent_address: optionalText(500),
  city: z
    .string()
    .trim()
    .min(1, 'Please enter city')
    .max(100, 'City must be 100 characters or fewer'),
  state: optionalText(100),
  pincode: z
    .string()
    .trim()
    .regex(/^[0-9]{6}$/, 'PIN code must be 6 digits')
    .optional()
    .or(z.literal('')),
});

// Step 3: Academic Details & Record
export const admissionStep3Schema = z.object({
  previous_school: optionalText(200),
  previous_school_address: optionalText(500),
  previous_marks: optionalText(100),
  academic_records: z
    .array(
      z.object({
        exam_passed: optionalText(100),
        institute_name: optionalText(200),
        passing_year: optionalText(4),
        grade: optionalText(50),
      })
    )
    .max(20)
    .optional(),
});

// Step 4: Documents & Declaration / Submit
export const admissionStep4Schema = z.object({
  remarks: optionalText(2000),
  declaration_accepted: z.boolean().refine((val) => val === true, {
    message: 'You must confirm and agree to the admission regulations and terms of study.',
  }),
});

// Full Admission Submission Schema (5 Steps)
export const fullAdmissionSchema = admissionStep0Schema
  .merge(admissionStep1Schema)
  .merge(admissionStep2Schema)
  .merge(admissionStep3Schema)
  .merge(admissionStep4Schema);

// -------------------------------------------------------------
// ENQUIRY FORM SCHEMAS (2 Steps)
// -------------------------------------------------------------

// Step 0: Contact Details
export const enquiryStep0Schema = z.object({
  student_name: z
    .string()
    .trim()
    .min(2, "Please enter student's full name (at least 2 characters)")
    .max(150, 'Student name must be 150 characters or fewer'),
  date_of_birth: z
    .string()
    .trim()
    .min(1, 'Please select student date of birth')
    .refine(validDateOfBirth, 'Please enter a valid date of birth'),
  gender: z
    .string()
    .trim()
    .min(1, 'Please select student gender')
    .max(30),
  phone: z
    .string()
    .trim()
    .regex(phoneRegex, 'Please enter a valid 10-digit mobile number'),
  email: z
    .string()
    .trim()
    .max(150, 'Email address must be 150 characters or fewer')
    .email('Please enter a valid email address')
    .optional()
    .or(z.literal('')),
  parent_name: optionalText(150),
  guardian_phone: z
    .string()
    .trim()
    .regex(phoneRegex, 'Please enter a valid 10-digit guardian contact number')
    .optional()
    .or(z.literal('')),
  guardian_email: z
    .string()
    .trim()
    .max(150, 'Email address must be 150 characters or fewer')
    .email('Please enter a valid guardian email address')
    .optional()
    .or(z.literal('')),
  city: optionalText(100),
});

// Step 1: Course & Query
export const enquiryStep1Schema = z.object({
  course_id: z
    .string()
    .trim()
    .min(1, 'Please select a course / programme of interest'),
  branch_id: optionalUuid,
  batch_id: optionalUuid,
  preferred_contact_time: optionalText(100),
  message: optionalText(200),
  consent_given: z.boolean().refine((val) => val === true, {
    message: 'You must consent to receive communications to submit an enquiry.',
  }),
});

// Full Enquiry Submission Schema
export const fullEnquirySchema = enquiryStep0Schema.merge(enquiryStep1Schema);

// Helper function to extract field errors from ZodError
export const formatZodErrors = (issues: z.ZodIssue[]): Record<string, string> => {
  const errors: Record<string, string> = {};
  for (const issue of issues) {
    const fieldName = String(issue.path[0] || 'form');
    if (!errors[fieldName]) {
      errors[fieldName] = issue.message;
    }
  }
  return errors;
};
