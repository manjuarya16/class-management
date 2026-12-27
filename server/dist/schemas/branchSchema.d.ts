import { z } from 'zod';
export declare const branchInputSchema: z.ZodObject<{
    name: z.ZodString;
    code: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    contact_person: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    phone: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    email: z.ZodNullable<z.ZodUnion<[z.ZodOptional<z.ZodString>, z.ZodLiteral<"">]>>;
    address_line: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    city: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    state: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    pincode: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    capacity: z.ZodDefault<z.ZodCoercedNumber<unknown>>;
    operating_hours: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    is_main: z.ZodDefault<z.ZodBoolean>;
    status: z.ZodDefault<z.ZodEnum<{
        active: "active";
        closed: "closed";
        inactive: "inactive";
        under_renovation: "under_renovation";
    }>>;
}, z.core.$strip>;
export declare const transferStudentSchema: z.ZodObject<{
    student_id: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    student_name: z.ZodString;
    roll_number: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    student_email: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    from_branch_id: z.ZodString;
    to_branch_id: z.ZodString;
    to_batch_id: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    from_batch_name: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    to_batch_name: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    transfer_reason: z.ZodString;
}, z.core.$strip>;
export declare const branchTransactionSchema: z.ZodObject<{
    branch_id: z.ZodString;
    type: z.ZodEnum<{
        income: "income";
        expense: "expense";
    }>;
    category: z.ZodString;
    title: z.ZodString;
    amount: z.ZodCoercedNumber<unknown>;
    payment_method: z.ZodDefault<z.ZodString>;
    reference_no: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    transaction_date: z.ZodOptional<z.ZodString>;
    notes: z.ZodNullable<z.ZodOptional<z.ZodString>>;
}, z.core.$strip>;
//# sourceMappingURL=branchSchema.d.ts.map