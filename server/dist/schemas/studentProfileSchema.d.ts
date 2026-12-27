import { z } from 'zod';
export declare const studentProfileSchema: z.ZodObject<{
    student_name: z.ZodString;
    date_of_birth: z.ZodString;
    gender: z.ZodString;
    phone: z.ZodString;
    email: z.ZodString;
    course_id: z.ZodString;
    branch_id: z.ZodPreprocess<z.ZodNullable<z.ZodString>, unknown>;
    batch_id: z.ZodPreprocess<z.ZodNullable<z.ZodString>, unknown>;
    mode: z.ZodEnum<{
        offline: "offline";
        online: "online";
        hybrid: "hybrid";
    }>;
    guardian_name: z.ZodString;
    guardian_phone: z.ZodString;
    guardian_email: z.ZodPreprocess<z.ZodNullable<z.ZodString>, unknown>;
    address: z.ZodPreprocess<z.ZodNullable<z.ZodString>, unknown>;
    city: z.ZodString;
    state: z.ZodPreprocess<z.ZodNullable<z.ZodString>, unknown>;
    pincode: z.ZodPreprocess<z.ZodNullable<z.ZodString>, unknown>;
    previous_school: z.ZodPreprocess<z.ZodNullable<z.ZodString>, unknown>;
    previous_marks: z.ZodPreprocess<z.ZodNullable<z.ZodString>, unknown>;
    remarks: z.ZodPreprocess<z.ZodNullable<z.ZodString>, unknown>;
    academic_year: z.ZodPreprocess<z.ZodNullable<z.ZodString>, unknown>;
    admission_date: z.ZodPreprocess<z.ZodNullable<z.ZodString>, unknown>;
    roll_number: z.ZodPreprocess<z.ZodNullable<z.ZodString>, unknown>;
    blood_group: z.ZodPreprocess<z.ZodNullable<z.ZodString>, unknown>;
    religion: z.ZodPreprocess<z.ZodNullable<z.ZodString>, unknown>;
    category: z.ZodPreprocess<z.ZodNullable<z.ZodString>, unknown>;
    caste: z.ZodPreprocess<z.ZodNullable<z.ZodString>, unknown>;
    mother_tongue: z.ZodPreprocess<z.ZodNullable<z.ZodString>, unknown>;
    languages_known: z.ZodPreprocess<z.ZodNullable<z.ZodString>, unknown>;
    guardian_relationship: z.ZodPreprocess<z.ZodNullable<z.ZodString>, unknown>;
    guardian_occupation: z.ZodPreprocess<z.ZodNullable<z.ZodString>, unknown>;
    father_name: z.ZodPreprocess<z.ZodNullable<z.ZodString>, unknown>;
    mother_name: z.ZodPreprocess<z.ZodNullable<z.ZodString>, unknown>;
    permanent_address: z.ZodPreprocess<z.ZodNullable<z.ZodString>, unknown>;
    academic_records: z.ZodArray<z.ZodObject<{
        exam_passed: z.ZodString;
        institute_name: z.ZodString;
        passing_year: z.ZodString;
        grade: z.ZodString;
    }, z.core.$strip>>;
    documents: z.ZodOptional<z.ZodArray<z.ZodObject<{
        name: z.ZodString;
        mime_type: z.ZodEnum<{
            "image/jpeg": "image/jpeg";
            "image/png": "image/png";
            "application/pdf": "application/pdf";
        }>;
        document_type: z.ZodEnum<{
            student_photo: "student_photo";
            identity_proof: "identity_proof";
            academic_record: "academic_record";
            other_document: "other_document";
        }>;
        content_base64: z.ZodString;
    }, z.core.$strip>>>;
}, z.core.$strip>;
export type StudentProfileInput = z.infer<typeof studentProfileSchema>;
//# sourceMappingURL=studentProfileSchema.d.ts.map