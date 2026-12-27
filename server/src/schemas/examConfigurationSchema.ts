import { z } from "zod";

const subjectConfigurationSchema = z
  .object({
    subject_id: z.string().uuid(),
    is_cancelled: z.boolean().optional().default(false),
    exam_date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .refine((value) => {
        const date = new Date(`${value}T00:00:00.000Z`);
        return (
          Number.isFinite(date.getTime()) &&
          date.toISOString().slice(0, 10) === value
        );
      }, "A valid exam date is required")
      .nullable()
      .optional(),
    start_time: z
      .string()
      .regex(/^\d{2}:\d{2}$/)
      .refine((value) => {
        const [hours = 0, minutes = 0] = value.split(":").map(Number);
        return hours < 24 && minutes < 60;
      }, "A valid start time is required")
      .nullable()
      .optional(),
    end_time: z
      .string()
      .regex(/^\d{2}:\d{2}$/)
      .refine((value) => {
        const [hours = 0, minutes = 0] = value.split(":").map(Number);
        return hours < 24 && minutes < 60;
      }, "A valid end time is required")
      .nullable()
      .optional(),
    duration_minutes: z.number().int().min(15).max(720).nullable().optional(),
    room: z.string().trim().max(100).nullable().optional(),
    invigilator: z.string().trim().max(150).nullable().optional(),
    max_marks: z.coerce.number().positive().max(100_000),
    passing_marks: z.coerce.number().nonnegative().max(100_000),
    theory_marks: z.coerce.number().nonnegative().max(100_000),
    practical_marks: z.coerce.number().nonnegative().max(100_000),
    weightage: z.coerce.number().min(0).max(100),
  })
  .refine((subject) => subject.passing_marks <= subject.max_marks, {
    message: "Passing marks cannot exceed maximum marks",
    path: ["passing_marks"],
  })
  .refine(
    (subject) =>
      Math.abs(
        subject.theory_marks + subject.practical_marks - subject.max_marks,
      ) < 0.01,
    {
      message: "Theory and practical marks must add up to maximum marks",
      path: ["theory_marks"],
    },
  )
  .superRefine((subject, context) => {
    if (subject.is_cancelled) return;
    const startTime = subject.start_time;
    const endTime = subject.end_time;
    const hasDuration = subject.duration_minutes != null;
    const hasAnyTime = Boolean(startTime) || Boolean(endTime);
    if (!hasAnyTime) return;
    if (!startTime || !endTime || !hasDuration) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "Start time, end time, and duration must be configured together",
        path: ["start_time"],
      });
      return;
    }

    const [startHours = 0, startMinutes = 0] = startTime.split(":").map(Number);
    const [endHours = 0, endMinutes = 0] = endTime.split(":").map(Number);
    const duration =
      endHours * 60 + endMinutes - (startHours * 60 + startMinutes);
    if (duration <= 0 || duration !== subject.duration_minutes) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Duration must match the subject's start and end times",
        path: ["duration_minutes"],
      });
    }
  });

export const examConfigurationSchema = z
  .object({
    exam_title: z.string().trim().min(1).max(180).nullable().optional(),
    academic_year: z.string().trim().min(1).max(20),
    course_id: z.string().uuid(),
    batch_id: z.string().uuid().nullable().optional(),
    exam_type_id: z.string().uuid(),
    exam_format: z.string().trim().min(1).max(100),
    settings: z.object({
      calculate_percentage: z.boolean(),
      enable_student_ranking: z.boolean(),
      grading_system: z.enum([
        "Standard Grading",
        "Percentage Grading",
        "Grade Point System",
      ]),
      allow_supplementary_exam: z.boolean(),
      result_publishing: z.boolean(),
    }),
    subjects: z
      .array(subjectConfigurationSchema)
      .min(1, "Add at least one subject"),
  })
  .refine(
    (configuration) => {
      const subjectIds = configuration.subjects.map(
        (subject) => subject.subject_id,
      );
      return new Set(subjectIds).size === subjectIds.length;
    },
    {
      message: "Each subject can only be configured once",
      path: ["subjects"],
    },
  )
  .refine(
    (configuration) => {
      const examDates = configuration.subjects
        .filter((subject) => !subject.is_cancelled)
        .map((subject) => subject.exam_date)
        .filter((date): date is string => Boolean(date));
      return new Set(examDates).size === examDates.length;
    },
    {
      message: "Each subject must have a different exam date",
      path: ["subjects"],
    },
  );

export type ExamConfigurationInput = z.infer<typeof examConfigurationSchema>;
