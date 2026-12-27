import { z } from "zod";
export declare const examConfigurationSchema: z.ZodObject<{
    exam_title: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    academic_year: z.ZodString;
    course_id: z.ZodString;
    batch_id: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    exam_type_id: z.ZodString;
    exam_format: z.ZodString;
    settings: z.ZodObject<{
        calculate_percentage: z.ZodBoolean;
        enable_student_ranking: z.ZodBoolean;
        grading_system: z.ZodEnum<{
            "Standard Grading": "Standard Grading";
            "Percentage Grading": "Percentage Grading";
            "Grade Point System": "Grade Point System";
        }>;
        allow_supplementary_exam: z.ZodBoolean;
        result_publishing: z.ZodBoolean;
    }, z.core.$strip>;
    subjects: z.ZodArray<z.ZodObject<{
        subject_id: z.ZodString;
        is_cancelled: z.ZodDefault<z.ZodOptional<z.ZodBoolean>>;
        exam_date: z.ZodOptional<z.ZodNullable<z.ZodString>>;
        start_time: z.ZodOptional<z.ZodNullable<z.ZodString>>;
        end_time: z.ZodOptional<z.ZodNullable<z.ZodString>>;
        duration_minutes: z.ZodOptional<z.ZodNullable<z.ZodNumber>>;
        room: z.ZodOptional<z.ZodNullable<z.ZodString>>;
        invigilator: z.ZodOptional<z.ZodNullable<z.ZodString>>;
        max_marks: z.ZodCoercedNumber<unknown>;
        passing_marks: z.ZodCoercedNumber<unknown>;
        theory_marks: z.ZodCoercedNumber<unknown>;
        practical_marks: z.ZodCoercedNumber<unknown>;
        weightage: z.ZodCoercedNumber<unknown>;
    }, z.core.$strip>>;
}, z.core.$strip>;
export type ExamConfigurationInput = z.infer<typeof examConfigurationSchema>;
//# sourceMappingURL=examConfigurationSchema.d.ts.map