import { z } from 'zod';
export declare const qualificationRowSchema: z.ZodObject<{
    degree: z.ZodString;
    specialization: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    institution: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    passing_year: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    grade: z.ZodDefault<z.ZodOptional<z.ZodString>>;
}, z.core.$strip>;
export declare const experienceRowSchema: z.ZodObject<{
    organization: z.ZodString;
    role_title: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    from_date: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    to_date: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    years: z.ZodDefault<z.ZodOptional<z.ZodCoercedNumber<unknown>>>;
    remarks: z.ZodDefault<z.ZodOptional<z.ZodString>>;
}, z.core.$strip>;
export declare const staffInputSchema: z.ZodObject<{
    employee_id: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    staff_type: z.ZodDefault<z.ZodEnum<{
        teaching: "teaching";
        non_teaching: "non_teaching";
    }>>;
    full_name: z.ZodString;
    email: z.ZodDefault<z.ZodOptional<z.ZodUnion<[z.ZodString, z.ZodLiteral<"">]>>>;
    phone: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    alternate_phone: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    gender: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    date_of_birth: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    blood_group: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    photo_url: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    current_address: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    permanent_address: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    emergency_contact_name: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    emergency_contact_phone: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    department: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    designation: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    employment_type: z.ZodDefault<z.ZodEnum<{
        full_time: "full_time";
        part_time: "part_time";
        visiting: "visiting";
        contract: "contract";
    }>>;
    employment_status: z.ZodDefault<z.ZodEnum<{
        active: "active";
        inactive: "inactive";
        probation: "probation";
        on_leave: "on_leave";
        resigned: "resigned";
        terminated: "terminated";
    }>>;
    joining_date: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    leaving_date: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    total_experience_years: z.ZodDefault<z.ZodCoercedNumber<unknown>>;
    qualifications: z.ZodDefault<z.ZodOptional<z.ZodArray<z.ZodObject<{
        degree: z.ZodString;
        specialization: z.ZodDefault<z.ZodOptional<z.ZodString>>;
        institution: z.ZodDefault<z.ZodOptional<z.ZodString>>;
        passing_year: z.ZodDefault<z.ZodOptional<z.ZodString>>;
        grade: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    }, z.core.$strip>>>>;
    experiences: z.ZodDefault<z.ZodOptional<z.ZodArray<z.ZodObject<{
        organization: z.ZodString;
        role_title: z.ZodDefault<z.ZodOptional<z.ZodString>>;
        from_date: z.ZodDefault<z.ZodOptional<z.ZodString>>;
        to_date: z.ZodDefault<z.ZodOptional<z.ZodString>>;
        years: z.ZodDefault<z.ZodOptional<z.ZodCoercedNumber<unknown>>>;
        remarks: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    }, z.core.$strip>>>>;
    course_ids: z.ZodDefault<z.ZodOptional<z.ZodArray<z.ZodString>>>;
    subject_ids: z.ZodDefault<z.ZodOptional<z.ZodArray<z.ZodString>>>;
    batch_ids: z.ZodDefault<z.ZodOptional<z.ZodArray<z.ZodString>>>;
    branch_ids: z.ZodDefault<z.ZodOptional<z.ZodArray<z.ZodString>>>;
    max_weekly_hours: z.ZodDefault<z.ZodCoercedNumber<unknown>>;
    salary_type: z.ZodDefault<z.ZodEnum<{
        monthly: "monthly";
        contract: "contract";
        hourly: "hourly";
        per_lecture: "per_lecture";
        per_day: "per_day";
    }>>;
    basic_salary: z.ZodDefault<z.ZodCoercedNumber<unknown>>;
    allowances: z.ZodDefault<z.ZodCoercedNumber<unknown>>;
    deductions: z.ZodDefault<z.ZodCoercedNumber<unknown>>;
    bank_name: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    account_number: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    ifsc_code: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    upi_id: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    pan_number: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    notes: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    create_login_account: z.ZodDefault<z.ZodOptional<z.ZodBoolean>>;
    role_name: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    role_id: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    branch_access_scope: z.ZodDefault<z.ZodOptional<z.ZodEnum<{
        assigned_branches: "assigned_branches";
        all: "all";
    }>>>;
    batch_access_scope: z.ZodDefault<z.ZodOptional<z.ZodEnum<{
        assigned_batches: "assigned_batches";
        all: "all";
    }>>>;
    password: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    existing_user_id: z.ZodNullable<z.ZodOptional<z.ZodString>>;
}, z.core.$strip>;
export declare const updateStaffStatusSchema: z.ZodObject<{
    employment_status: z.ZodEnum<{
        active: "active";
        inactive: "inactive";
        probation: "probation";
        on_leave: "on_leave";
        resigned: "resigned";
        terminated: "terminated";
    }>;
    leaving_date: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    reason: z.ZodDefault<z.ZodOptional<z.ZodString>>;
}, z.core.$strip>;
export declare const timetableDateSchema: z.ZodString;
export declare const timetableSlotSchema: z.ZodObject<{
    branch_id: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    course_id: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    batch_id: z.ZodString;
    subject_id: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    staff_id: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    teacher_user_id: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    schedule_type: z.ZodOptional<z.ZodEnum<{
        weekly: "weekly";
        date_wise: "date_wise";
    }>>;
    class_date: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    effective_from: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    effective_to: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    day_of_week: z.ZodOptional<z.ZodCoercedNumber<unknown>>;
    day_of_weeks: z.ZodOptional<z.ZodArray<z.ZodCoercedNumber<unknown>>>;
    start_time: z.ZodString;
    end_time: z.ZodString;
    room_no: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    slot_type: z.ZodDefault<z.ZodEnum<{
        exam: "exam";
        lab: "lab";
        lecture: "lecture";
        tutorial: "tutorial";
        doubt_session: "doubt_session";
    }>>;
    notes: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    academic_year: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    period_number: z.ZodNullable<z.ZodOptional<z.ZodCoercedNumber<unknown>>>;
    periods_count: z.ZodDefault<z.ZodOptional<z.ZodCoercedNumber<unknown>>>;
}, z.core.$strip>;
export declare const timetableSlotActionSchema: z.ZodDiscriminatedUnion<[z.ZodObject<{
    action: z.ZodLiteral<"cancel">;
}, z.core.$strip>, z.ZodObject<{
    action: z.ZodLiteral<"extend">;
    effective_to: z.ZodString;
}, z.core.$strip>], "action">;
export declare const departmentSchema: z.ZodObject<{
    name: z.ZodString;
    department_type: z.ZodDefault<z.ZodEnum<{
        all: "all";
        teaching: "teaching";
        non_teaching: "non_teaching";
    }>>;
    description: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    is_active: z.ZodDefault<z.ZodOptional<z.ZodBoolean>>;
}, z.core.$strip>;
//# sourceMappingURL=staffSchema.d.ts.map