"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.publicAdmissionSchema = exports.publicEnquirySchema = void 0;
const zod_1 = require("zod");
const blankToEmpty = (value) => typeof value === 'string' && value.trim() === '' ? '' : value;
const blankToNull = (value) => typeof value === 'string' && value.trim() === '' ? null : value;
const optionalText = (maxLength) => zod_1.z.preprocess(blankToEmpty, zod_1.z.string().trim().max(maxLength).nullable().optional());
const optionalEmail = zod_1.z.preprocess(blankToEmpty, zod_1.z.union([zod_1.z.string().trim().max(150).email('Invalid email address'), zod_1.z.literal(''), zod_1.z.null()]).optional());
const phoneRegex = /^[0-9]{10}$/;
exports.publicEnquirySchema = zod_1.z.object({
    student_name: zod_1.z
        .string()
        .trim()
        .min(2, 'Student name must be at least 2 characters')
        .max(150),
    date_of_birth: zod_1.z
        .string()
        .trim()
        .min(1, 'Date of birth is required'),
    gender: zod_1.z
        .string()
        .trim()
        .min(1, 'Gender is required'),
    parent_name: optionalText(150),
    guardian_phone: zod_1.z.preprocess(blankToEmpty, zod_1.z.union([zod_1.z.string().trim().regex(phoneRegex, 'Guardian contact number must be a valid 10-digit number'), zod_1.z.literal(''), zod_1.z.null()]).optional()),
    guardian_email: optionalEmail,
    phone: zod_1.z
        .string()
        .trim()
        .regex(phoneRegex, 'Phone number must be a valid 10-digit mobile number'),
    email: optionalEmail,
    city: optionalText(100),
    course_id: zod_1.z
        .string()
        .trim()
        .min(1, 'Please select a course / programme of interest'),
    branch_id: zod_1.z.preprocess(blankToNull, zod_1.z.string().trim().nullable().optional()),
    batch_id: zod_1.z.preprocess(blankToNull, zod_1.z.string().trim().nullable().optional()),
    preferred_contact_time: optionalText(100),
    message: optionalText(2000),
    consent_given: zod_1.z
        .preprocess((val) => val === true || val === 'true' || val === 1 || val === '1', zod_1.z.boolean())
        .refine((val) => val === true, {
        message: 'You must consent to receive communications to submit an enquiry',
    }),
}).passthrough();
const admissionDocumentSchema = zod_1.z.object({
    name: zod_1.z.string().trim().min(1).max(255),
    mime_type: zod_1.z.string().max(100).optional(),
    document_type: zod_1.z.enum([
        'student_photo',
        'identity_proof',
        'academic_record',
        'other_document',
    ]).optional(),
    content_base64: zod_1.z
        .string()
        .min(4)
        .max(5_592_408)
        .regex(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/)
        .optional(),
});
exports.publicAdmissionSchema = zod_1.z.object({
    student_name: zod_1.z
        .string()
        .trim()
        .min(2, 'Student name must be at least 2 characters')
        .max(150),
    date_of_birth: zod_1.z
        .string()
        .trim()
        .min(1, 'Date of birth is required'),
    gender: zod_1.z
        .string()
        .trim()
        .min(1, 'Gender is required')
        .default('Male'),
    phone: zod_1.z
        .string()
        .trim()
        .regex(phoneRegex, 'Student mobile number must be a valid 10-digit number'),
    email: zod_1.z
        .string()
        .trim()
        .max(150)
        .email('Please enter a valid student email address'),
    course_id: zod_1.z.preprocess(blankToNull, zod_1.z.string().trim().nullable().optional()),
    branch_id: zod_1.z.preprocess(blankToNull, zod_1.z.string().trim().nullable().optional()),
    batch_id: zod_1.z.preprocess(blankToNull, zod_1.z.string().trim().nullable().optional()),
    mode: zod_1.z.enum(['offline', 'online', 'hybrid']).default('offline'),
    guardian_name: zod_1.z
        .string()
        .trim()
        .min(2, 'Guardian name must be at least 2 characters')
        .max(150),
    guardian_phone: zod_1.z
        .string()
        .trim()
        .regex(phoneRegex, 'Guardian contact number must be a valid 10-digit number'),
    guardian_email: optionalEmail,
    address: optionalText(255),
    city: zod_1.z
        .string()
        .trim()
        .min(1, 'City is required')
        .max(100),
    state: optionalText(100),
    pincode: optionalText(10),
    previous_school: optionalText(200),
    previous_marks: optionalText(100),
    remarks: optionalText(2000),
    declaration_accepted: zod_1.z
        .preprocess((val) => val === true || val === 'true' || val === 1 || val === '1', zod_1.z.boolean())
        .refine((val) => val === true, {
        message: 'You must confirm and agree to the admission regulations and terms of study',
    }),
    documents: zod_1.z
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
    admission_date: optionalText(50),
    status: optionalText(50),
    blood_group: optionalText(10),
    religion: optionalText(50),
    category: optionalText(50),
    caste: optionalText(100),
    mother_tongue: optionalText(50),
    languages_known: optionalText(255),
    photo_url: optionalText(500),
    photo_base64: zod_1.z.string().optional(),
}).passthrough().superRefine((data, context) => {
    let totalFileBytes = 0;
    for (const [index, document] of (data.documents ?? []).entries()) {
        if (!document.content_base64)
            continue;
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
//# sourceMappingURL=portalSchemas.js.map