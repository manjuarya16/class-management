"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.examConfigurationSchema = void 0;
const zod_1 = require("zod");
const subjectConfigurationSchema = zod_1.z
    .object({
    subject_id: zod_1.z.string().uuid(),
    is_cancelled: zod_1.z.boolean().optional().default(false),
    exam_date: zod_1.z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .refine((value) => {
        const date = new Date(`${value}T00:00:00.000Z`);
        return (Number.isFinite(date.getTime()) &&
            date.toISOString().slice(0, 10) === value);
    }, "A valid exam date is required")
        .nullable()
        .optional(),
    start_time: zod_1.z
        .string()
        .regex(/^\d{2}:\d{2}$/)
        .refine((value) => {
        const [hours = 0, minutes = 0] = value.split(":").map(Number);
        return hours < 24 && minutes < 60;
    }, "A valid start time is required")
        .nullable()
        .optional(),
    end_time: zod_1.z
        .string()
        .regex(/^\d{2}:\d{2}$/)
        .refine((value) => {
        const [hours = 0, minutes = 0] = value.split(":").map(Number);
        return hours < 24 && minutes < 60;
    }, "A valid end time is required")
        .nullable()
        .optional(),
    duration_minutes: zod_1.z.number().int().min(15).max(720).nullable().optional(),
    room: zod_1.z.string().trim().max(100).nullable().optional(),
    invigilator: zod_1.z.string().trim().max(150).nullable().optional(),
    max_marks: zod_1.z.coerce.number().positive().max(100_000),
    passing_marks: zod_1.z.coerce.number().nonnegative().max(100_000),
    theory_marks: zod_1.z.coerce.number().nonnegative().max(100_000),
    practical_marks: zod_1.z.coerce.number().nonnegative().max(100_000),
    weightage: zod_1.z.coerce.number().min(0).max(100),
})
    .refine((subject) => subject.passing_marks <= subject.max_marks, {
    message: "Passing marks cannot exceed maximum marks",
    path: ["passing_marks"],
})
    .refine((subject) => Math.abs(subject.theory_marks + subject.practical_marks - subject.max_marks) < 0.01, {
    message: "Theory and practical marks must add up to maximum marks",
    path: ["theory_marks"],
})
    .superRefine((subject, context) => {
    if (subject.is_cancelled)
        return;
    const startTime = subject.start_time;
    const endTime = subject.end_time;
    const hasDuration = subject.duration_minutes != null;
    const hasAnyTime = Boolean(startTime) || Boolean(endTime);
    if (!hasAnyTime)
        return;
    if (!startTime || !endTime || !hasDuration) {
        context.addIssue({
            code: zod_1.z.ZodIssueCode.custom,
            message: "Start time, end time, and duration must be configured together",
            path: ["start_time"],
        });
        return;
    }
    const [startHours = 0, startMinutes = 0] = startTime.split(":").map(Number);
    const [endHours = 0, endMinutes = 0] = endTime.split(":").map(Number);
    const duration = endHours * 60 + endMinutes - (startHours * 60 + startMinutes);
    if (duration <= 0 || duration !== subject.duration_minutes) {
        context.addIssue({
            code: zod_1.z.ZodIssueCode.custom,
            message: "Duration must match the subject's start and end times",
            path: ["duration_minutes"],
        });
    }
});
exports.examConfigurationSchema = zod_1.z
    .object({
    exam_title: zod_1.z.string().trim().min(1).max(180).nullable().optional(),
    academic_year: zod_1.z.string().trim().min(1).max(20),
    course_id: zod_1.z.string().uuid(),
    batch_id: zod_1.z.string().uuid().nullable().optional(),
    exam_type_id: zod_1.z.string().uuid(),
    exam_format: zod_1.z.string().trim().min(1).max(100),
    settings: zod_1.z.object({
        calculate_percentage: zod_1.z.boolean(),
        enable_student_ranking: zod_1.z.boolean(),
        grading_system: zod_1.z.enum([
            "Standard Grading",
            "Percentage Grading",
            "Grade Point System",
        ]),
        allow_supplementary_exam: zod_1.z.boolean(),
        result_publishing: zod_1.z.boolean(),
    }),
    subjects: zod_1.z
        .array(subjectConfigurationSchema)
        .min(1, "Add at least one subject"),
})
    .refine((configuration) => {
    const subjectIds = configuration.subjects.map((subject) => subject.subject_id);
    return new Set(subjectIds).size === subjectIds.length;
}, {
    message: "Each subject can only be configured once",
    path: ["subjects"],
})
    .refine((configuration) => {
    const examDates = configuration.subjects
        .filter((subject) => !subject.is_cancelled)
        .map((subject) => subject.exam_date)
        .filter((date) => Boolean(date));
    return new Set(examDates).size === examDates.length;
}, {
    message: "Each subject must have a different exam date",
    path: ["subjects"],
});
//# sourceMappingURL=examConfigurationSchema.js.map