import { z } from 'zod';
export declare const reportCategorySchema: z.ZodEnum<{
    students: "students";
    admissions: "admissions";
    attendance: "attendance";
    fees: "fees";
    examinations: "examinations";
    academics: "academics";
    financial: "financial";
}>;
export declare const runReportQuerySchema: z.ZodObject<{
    category: z.ZodPreprocess<z.ZodEnum<{
        students: "students";
        admissions: "admissions";
        attendance: "attendance";
        fees: "fees";
        examinations: "examinations";
        academics: "academics";
        financial: "financial";
    }>, unknown>;
    report_type: z.ZodPreprocess<z.ZodDefault<z.ZodString>, unknown>;
    from_date: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
    to_date: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
    branch_id: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
    course_id: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
    batch_id: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
}, z.core.$strip>;
export type RunReportQueryInput = z.infer<typeof runReportQuerySchema>;
//# sourceMappingURL=reportSchema.d.ts.map