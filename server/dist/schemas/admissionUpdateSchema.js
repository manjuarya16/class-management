"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.admissionUpdateSchema = void 0;
const zod_1 = require("zod");
const blankToNull = (value) => typeof value === 'string' && value.trim() === '' ? null : value;
const validDate = (value) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value))
        return false;
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};
const normalizeStatusInput = (val) => {
    if (typeof val !== 'string')
        return val;
    const s = val.trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (s === 'application_submitted' || s === 'submitted' || s === 'draft')
        return 'submitted';
    if (s === 'under_review' || s === 'documents_verification' || s === 'documents_pending' || s === 'under_verification' || s === 'information_requested')
        return 'under_review';
    if (s === 'approved' || s === 'pending_approval' || s === 'shortlisted' || s === 'fee_pending' || s === 'fee_paid')
        return 'approved';
    if (s === 'rejected')
        return 'rejected';
    if (s === 'withdrawn' || s === 'cancelled' || s === 'canceled')
        return 'withdrawn';
    if (s === 'admission_confirmed' || s === 'admitted' || s === 'admission_completed')
        return 'admitted';
    return s;
};
const optionalEmail = zod_1.z.preprocess(blankToNull, zod_1.z.string().trim().max(150).email('Enter a valid email address').nullable());
const optionalPhone = zod_1.z.preprocess(blankToNull, zod_1.z.string().trim().regex(/^[0-9]{10}$/, 'Enter a valid 10-digit phone number').nullable());
const optionalUuid = zod_1.z.preprocess(blankToNull, zod_1.z.string().uuid().optional().nullable());
exports.admissionUpdateSchema = zod_1.z.object({
    student_name: zod_1.z.string().trim().min(2).max(150),
    date_of_birth: zod_1.z.preprocess(blankToNull, zod_1.z.string().refine(validDate, 'Enter a valid date of birth').nullable()),
    gender: zod_1.z.string().trim().min(1).max(30),
    phone: zod_1.z.string().trim().regex(/^[0-9]{10}$/, 'Enter a valid 10-digit student phone number'),
    email: optionalEmail,
    guardian_name: zod_1.z.string().trim().max(150),
    guardian_phone: optionalPhone,
    guardian_email: optionalEmail,
    answers: zod_1.z.record(zod_1.z.string(), zod_1.z.any()).optional().default({}),
    photo_url: zod_1.z.string().optional().nullable(),
    academic_year: zod_1.z.string().optional().nullable(),
    admission_date: zod_1.z.string().optional().nullable(),
    roll_number: zod_1.z.string().optional().nullable(),
    status: zod_1.z.preprocess(normalizeStatusInput, zod_1.z.string().optional().nullable()),
    blood_group: zod_1.z.string().optional().nullable(),
    religion: zod_1.z.string().optional().nullable(),
    category: zod_1.z.string().optional().nullable(),
    caste: zod_1.z.string().optional().nullable(),
    mother_tongue: zod_1.z.string().optional().nullable(),
    languages_known: zod_1.z.string().optional().nullable(),
    course_id: optionalUuid,
    branch_id: optionalUuid,
    batch_id: optionalUuid,
}).passthrough();
//# sourceMappingURL=admissionUpdateSchema.js.map