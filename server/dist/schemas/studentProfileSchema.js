"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.studentProfileSchema = void 0;
const zod_1 = require("zod");
const blankToNull = (value) => typeof value === 'string' && value.trim() === '' ? null : value;
const nullableText = (max) => zod_1.z.preprocess(blankToNull, zod_1.z.string().trim().max(max).nullable());
const validDate = (value) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value))
        return false;
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};
exports.studentProfileSchema = zod_1.z.object({
    student_name: zod_1.z.string().trim().min(2).max(150),
    date_of_birth: zod_1.z.string().refine(validDate, 'Enter a valid date of birth'),
    gender: zod_1.z.string().trim().min(1).max(30),
    phone: zod_1.z.string().trim().regex(/^\d{10}$/),
    email: zod_1.z.string().trim().max(150).email(),
    course_id: zod_1.z.string().uuid(),
    branch_id: zod_1.z.preprocess(blankToNull, zod_1.z.string().uuid().nullable()),
    batch_id: zod_1.z.preprocess(blankToNull, zod_1.z.string().uuid().nullable()),
    mode: zod_1.z.enum(['offline', 'online', 'hybrid']),
    guardian_name: zod_1.z.string().trim().min(2).max(150),
    guardian_phone: zod_1.z.string().trim().regex(/^\d{10}$/),
    guardian_email: zod_1.z.preprocess(blankToNull, zod_1.z.string().trim().max(150).email().nullable()),
    address: nullableText(255),
    city: zod_1.z.string().trim().min(1).max(100),
    state: nullableText(100),
    pincode: nullableText(10),
    previous_school: nullableText(200),
    previous_marks: nullableText(100),
    remarks: nullableText(2000),
    academic_year: nullableText(50),
    admission_date: zod_1.z.preprocess(blankToNull, zod_1.z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable()),
    roll_number: nullableText(50),
    blood_group: nullableText(10),
    religion: nullableText(50),
    category: nullableText(50),
    caste: nullableText(100),
    mother_tongue: nullableText(50),
    languages_known: nullableText(255),
    guardian_relationship: nullableText(50),
    guardian_occupation: nullableText(150),
    father_name: nullableText(150),
    mother_name: nullableText(150),
    permanent_address: nullableText(500),
    academic_records: zod_1.z.array(zod_1.z.object({
        exam_passed: zod_1.z.string().trim().max(100),
        institute_name: zod_1.z.string().trim().max(200),
        passing_year: zod_1.z.string().trim().max(4),
        grade: zod_1.z.string().trim().max(50),
    })).max(20),
    documents: zod_1.z.array(zod_1.z.object({
        name: zod_1.z.string().trim().min(1).max(255),
        mime_type: zod_1.z.enum(['image/jpeg', 'image/png', 'application/pdf']),
        document_type: zod_1.z.enum(['student_photo', 'identity_proof', 'academic_record', 'other_document']),
        content_base64: zod_1.z.string().min(4).max(5_592_408).regex(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/),
    })).max(4).optional(),
}).superRefine((data, context) => {
    const documents = data.documents || [];
    const seenTypes = new Set();
    let totalBytes = 0;
    for (const [index, document] of documents.entries()) {
        if (seenTypes.has(document.document_type)) {
            context.addIssue({ code: 'custom', path: ['documents', index, 'document_type'], message: 'Upload only one file per document category' });
        }
        seenTypes.add(document.document_type);
        const padding = document.content_base64.endsWith('==') ? 2 : document.content_base64.endsWith('=') ? 1 : 0;
        totalBytes += (document.content_base64.length * 3) / 4 - padding;
    }
    if (totalBytes > 4 * 1024 * 1024) {
        context.addIssue({ code: 'custom', path: ['documents'], message: 'The combined document upload limit is 4 MB' });
    }
});
//# sourceMappingURL=studentProfileSchema.js.map