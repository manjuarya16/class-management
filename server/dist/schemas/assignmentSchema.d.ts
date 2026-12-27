import { z } from 'zod';
export declare const assignmentInputSchema: z.ZodObject<{
    title: z.ZodString;
    description: z.ZodDefault<z.ZodString>;
    question: z.ZodString;
    course_id: z.ZodString;
    subject_id: z.ZodString;
    branch_id: z.ZodDefault<z.ZodOptional<z.ZodNullable<z.ZodString>>>;
    batch_id: z.ZodDefault<z.ZodOptional<z.ZodNullable<z.ZodString>>>;
    due_at: z.ZodString;
    max_score: z.ZodDefault<z.ZodCoercedNumber<unknown>>;
    status: z.ZodDefault<z.ZodEnum<{
        active: "active";
        inactive: "inactive";
    }>>;
    attachments: z.ZodDefault<z.ZodArray<z.ZodObject<{
        file_name: z.ZodString;
        mime_type: z.ZodString;
        content_base64: z.ZodString;
    }, z.core.$strip>>>;
}, z.core.$strip>;
export declare const studentSubmissionSchema: z.ZodObject<{
    answer: z.ZodDefault<z.ZodString>;
    attachments: z.ZodDefault<z.ZodArray<z.ZodObject<{
        file_name: z.ZodString;
        mime_type: z.ZodString;
        content_base64: z.ZodString;
    }, z.core.$strip>>>;
}, z.core.$strip>;
export declare const studentAssignmentDraftSchema: z.ZodObject<{
    answer: z.ZodDefault<z.ZodString>;
    attachments: z.ZodDefault<z.ZodArray<z.ZodObject<{
        file_name: z.ZodString;
        mime_type: z.ZodString;
        content_base64: z.ZodString;
    }, z.core.$strip>>>;
}, z.core.$strip>;
export declare const assignmentGradeSchema: z.ZodObject<{
    score: z.ZodCoercedNumber<unknown>;
    feedback: z.ZodDefault<z.ZodString>;
}, z.core.$strip>;
export declare const assignmentStatusSchema: z.ZodObject<{
    status: z.ZodEnum<{
        active: "active";
        inactive: "inactive";
    }>;
}, z.core.$strip>;
export declare const assignmentIdSchema: z.ZodString;
//# sourceMappingURL=assignmentSchema.d.ts.map