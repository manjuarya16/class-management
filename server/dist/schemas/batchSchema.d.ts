import { z } from 'zod';
export declare const createBatchSchema: z.ZodObject<{
    course_id: z.ZodString;
    branch_id: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    code: z.ZodOptional<z.ZodString>;
    name: z.ZodString;
    start_date: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    end_date: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    start_time: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    end_time: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    days_of_week: z.ZodDefault<z.ZodArray<z.ZodNumber>>;
    capacity: z.ZodDefault<z.ZodNumber>;
    classroom: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    teacher_name: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    teacher_id: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    subject_ids: z.ZodDefault<z.ZodOptional<z.ZodArray<z.ZodString>>>;
    admission_open: z.ZodDefault<z.ZodBoolean>;
    status: z.ZodDefault<z.ZodEnum<{
        suspended: "suspended";
        cancelled: "cancelled";
        completed: "completed";
        Cancelled: "Cancelled";
        upcoming: "upcoming";
        ongoing: "ongoing";
        Suspended: "Suspended";
        Upcoming: "Upcoming";
        Ongoing: "Ongoing";
        Completed: "Completed";
    }>>;
    remarks: z.ZodDefault<z.ZodOptional<z.ZodString>>;
}, z.core.$strip>;
export declare const updateBatchSchema: z.ZodObject<{
    course_id: z.ZodOptional<z.ZodString>;
    branch_id: z.ZodOptional<z.ZodNullable<z.ZodOptional<z.ZodString>>>;
    code: z.ZodOptional<z.ZodOptional<z.ZodString>>;
    name: z.ZodOptional<z.ZodString>;
    start_date: z.ZodOptional<z.ZodNullable<z.ZodOptional<z.ZodString>>>;
    end_date: z.ZodOptional<z.ZodNullable<z.ZodOptional<z.ZodString>>>;
    start_time: z.ZodOptional<z.ZodNullable<z.ZodOptional<z.ZodString>>>;
    end_time: z.ZodOptional<z.ZodNullable<z.ZodOptional<z.ZodString>>>;
    days_of_week: z.ZodOptional<z.ZodDefault<z.ZodArray<z.ZodNumber>>>;
    capacity: z.ZodOptional<z.ZodDefault<z.ZodNumber>>;
    classroom: z.ZodOptional<z.ZodDefault<z.ZodOptional<z.ZodString>>>;
    teacher_name: z.ZodOptional<z.ZodDefault<z.ZodOptional<z.ZodString>>>;
    teacher_id: z.ZodOptional<z.ZodNullable<z.ZodOptional<z.ZodString>>>;
    subject_ids: z.ZodOptional<z.ZodDefault<z.ZodOptional<z.ZodArray<z.ZodString>>>>;
    admission_open: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
    status: z.ZodOptional<z.ZodDefault<z.ZodEnum<{
        suspended: "suspended";
        cancelled: "cancelled";
        completed: "completed";
        Cancelled: "Cancelled";
        upcoming: "upcoming";
        ongoing: "ongoing";
        Suspended: "Suspended";
        Upcoming: "Upcoming";
        Ongoing: "Ongoing";
        Completed: "Completed";
    }>>>;
    remarks: z.ZodOptional<z.ZodDefault<z.ZodOptional<z.ZodString>>>;
}, z.core.$strip>;
export declare const enrollStudentSchema: z.ZodObject<{
    student_name: z.ZodString;
    roll_number: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    student_email: z.ZodNullable<z.ZodUnion<[z.ZodOptional<z.ZodString>, z.ZodLiteral<"">]>>;
    student_phone: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    enquiry_id: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    application_id: z.ZodNullable<z.ZodOptional<z.ZodString>>;
}, z.core.$strip>;
export declare const transferStudentSchema: z.ZodObject<{
    student_id: z.ZodString;
    target_batch_id: z.ZodString;
    transfer_reason: z.ZodDefault<z.ZodOptional<z.ZodString>>;
}, z.core.$strip>;
//# sourceMappingURL=batchSchema.d.ts.map