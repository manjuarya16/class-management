import { z } from 'zod';
export declare const admissionUpdateSchema: z.ZodObject<{
    student_name: z.ZodString;
    date_of_birth: z.ZodPreprocess<z.ZodNullable<z.ZodString>, unknown>;
    gender: z.ZodString;
    phone: z.ZodString;
    email: z.ZodPreprocess<z.ZodNullable<z.ZodString>, unknown>;
    guardian_name: z.ZodString;
    guardian_phone: z.ZodPreprocess<z.ZodNullable<z.ZodString>, unknown>;
    guardian_email: z.ZodPreprocess<z.ZodNullable<z.ZodString>, unknown>;
    answers: z.ZodDefault<z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodAny>>>;
    photo_url: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    academic_year: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    admission_date: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    roll_number: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    status: z.ZodPreprocess<z.ZodNullable<z.ZodOptional<z.ZodString>>, unknown>;
    blood_group: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    religion: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    category: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    caste: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    mother_tongue: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    languages_known: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    course_id: z.ZodPreprocess<z.ZodNullable<z.ZodOptional<z.ZodString>>, unknown>;
    branch_id: z.ZodPreprocess<z.ZodNullable<z.ZodOptional<z.ZodString>>, unknown>;
    batch_id: z.ZodPreprocess<z.ZodNullable<z.ZodOptional<z.ZodString>>, unknown>;
}, z.core.$loose>;
//# sourceMappingURL=admissionUpdateSchema.d.ts.map