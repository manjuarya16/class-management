import type { Request, Response } from "express";
import type { PoolClient } from "pg";
import pino from "pino";
import { z } from "zod";
import pool from "@src/db/db";
import { ensureExamTypeTable } from "@src/services/examTypeService";
import { ensureDefaultExamFormats } from "@src/services/examFormatService";
import {
  buildBranchScopeCondition,
  buildCourseDirectScopeCondition,
  canAccessScopedRecord,
  getUserScope,
  type UserScope,
} from "@src/utils/userScope";
import type { ExamConfigurationInput } from "@src/schemas/examConfigurationSchema";

const logger = pino();
const uuidSchema = z.string().uuid();
let tableReady: Promise<void> | null = null;
type StaffContext =
  | { instituteId: string; restrictedBatchIds: string[] | null; scope: UserScope }
  | { error: string; status: number };

export const ensureExamConfigurationTable = async (): Promise<void> => {
  if (!tableReady) {
    tableReady = (async () => {
      await ensureExamTypeTable();
      await pool.query(`
        CREATE TABLE IF NOT EXISTS public.institute_exam_configurations (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          institute_id UUID NOT NULL,
          exam_title VARCHAR(180),
          academic_year VARCHAR(20) NOT NULL,
          course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
          batch_id UUID REFERENCES public.batches(id) ON DELETE CASCADE,
          exam_type_id UUID NOT NULL REFERENCES public.institute_exam_types(id) ON DELETE CASCADE,
          exam_format VARCHAR(100) NOT NULL,
          calculate_percentage BOOLEAN NOT NULL DEFAULT true,
          enable_student_ranking BOOLEAN NOT NULL DEFAULT true,
          grading_system VARCHAR(40) NOT NULL DEFAULT 'Standard Grading'
            CHECK (grading_system IN ('Standard Grading', 'Percentage Grading', 'Grade Point System')),
          allow_supplementary_exam BOOLEAN NOT NULL DEFAULT true,
          result_publishing BOOLEAN NOT NULL DEFAULT true,
          subjects JSONB NOT NULL DEFAULT '[]'::jsonb,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )
      `);
      await pool.query(`
        ALTER TABLE public.institute_exam_configurations
        ADD COLUMN IF NOT EXISTS exam_title VARCHAR(180)
      `);
      await pool.query(`
        ALTER TABLE public.institute_exam_configurations
        ALTER COLUMN exam_format TYPE VARCHAR(100)
      `);
      await pool.query(`
        ALTER TABLE public.institute_exam_configurations
        ALTER COLUMN batch_id DROP NOT NULL
      `);
      await pool.query(`
        ALTER TABLE public.institute_exam_configurations
        DROP CONSTRAINT IF EXISTS institute_exam_configurations_exam_format_check
      `);
      await pool.query(`
        DO $$
        DECLARE unique_constraint_name TEXT;
        BEGIN
          SELECT conname INTO unique_constraint_name
          FROM pg_constraint
          WHERE conrelid = 'public.institute_exam_configurations'::regclass
            AND contype = 'u'
            AND pg_get_constraintdef(oid) =
              'UNIQUE (institute_id, academic_year, course_id, batch_id, exam_type_id)'
          LIMIT 1;
          IF unique_constraint_name IS NOT NULL THEN
            EXECUTE format(
              'ALTER TABLE public.institute_exam_configurations DROP CONSTRAINT %I',
              unique_constraint_name
            );
          END IF;
        END $$;
      `);
      await pool.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS institute_exam_configurations_exam_batch_unique
        ON public.institute_exam_configurations (
          institute_id, academic_year, course_id, batch_id, exam_type_id, exam_title
        )
        WHERE batch_id IS NOT NULL AND exam_title IS NOT NULL
      `);
      await pool.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS institute_exam_configurations_exam_course_unique
        ON public.institute_exam_configurations (
          institute_id, academic_year, course_id, exam_type_id, exam_title
        )
        WHERE batch_id IS NULL AND exam_title IS NOT NULL
      `);
      await pool.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS institute_exam_configurations_template_batch_unique
        ON public.institute_exam_configurations (
          institute_id, academic_year, course_id, batch_id, exam_type_id
        )
        WHERE batch_id IS NOT NULL AND exam_title IS NULL
      `);
      await pool.query(`
        DROP INDEX IF EXISTS public.institute_exam_configurations_course_wide_unique
      `);
      await pool.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS institute_exam_configurations_course_wide_unique
        ON public.institute_exam_configurations (
          institute_id, academic_year, course_id, exam_type_id
        )
        WHERE batch_id IS NULL AND exam_title IS NULL
      `);
    })().catch((error) => {
      tableReady = null;
      throw error;
    });
  }
  await tableReady;
};

export const deleteExamConfigurationsForExam = async (
  client: PoolClient,
  identity: {
    institute_id: string;
    exam_title: string;
    academic_year: string;
    course_id: string;
    exam_type_id: string;
    batch_id?: string | null;
  },
): Promise<void> => {
  await ensureExamConfigurationTable();
  await client.query(
    `DELETE FROM public.institute_exam_configurations AS configuration
     WHERE configuration.institute_id = $1::uuid
       AND configuration.exam_title = $2
       AND configuration.academic_year = $3
       AND configuration.course_id = $4::uuid
       AND configuration.exam_type_id = $5::uuid
       AND (
         $7::boolean
         OR configuration.batch_id IS NOT DISTINCT FROM $6::uuid
       )`,
    [
      identity.institute_id,
      identity.exam_title,
      identity.academic_year,
      identity.course_id,
      identity.exam_type_id,
      identity.batch_id ?? null,
      identity.batch_id === undefined,
    ],
  );
};

const getStaffContext = (req: Request): StaffContext => {
  const user = req.user as
    | {
        institute_id?: unknown;
        role_name?: unknown;
        user_type?: unknown;
        batch_access_scope?: unknown;
      }
    | undefined;
  if (
    user?.user_type === "student" ||
    String(user?.role_name || "").toLowerCase() === "student"
  ) {
    return {
      error: "Institute staff access is required",
      status: 403,
    } as const;
  }
  if (
    typeof user?.institute_id !== "string" ||
    !uuidSchema.safeParse(user.institute_id).success
  ) {
    return {
      error: "A valid institute session is required",
      status: user?.institute_id ? 403 : 401,
    } as const;
  }
  const scope = getUserScope(req);
  if (
    user.batch_access_scope === "assigned_batches" &&
    scope.batchIds.length === 0
  ) {
    return {
      error: "Staff batch access is not configured",
      status: 403,
    } as const;
  }
  return {
    instituteId: user.institute_id,
    restrictedBatchIds: scope.isBatchRestricted ? scope.batchIds : null,
    scope,
  } as const;
};

const isContextError = (
  context: StaffContext,
): context is Extract<StaffContext, { error: string }> => "error" in context;

const checkBatchScope = (
  batchId: string,
  restrictedBatchIds: string[] | null,
) => !restrictedBatchIds || restrictedBatchIds.includes(batchId);

const checkCourseBatchScope = async (
  courseId: string,
  instituteId: string,
  restrictedBatchIds: string[] | null,
): Promise<boolean> => {
  if (!restrictedBatchIds) return true;
  const result = await pool.query<{ allowed: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM public.batches
       WHERE course_id = $1::uuid AND institute_id = $2::uuid
         AND id = ANY($3::uuid[])
     ) AS allowed`,
    [courseId, instituteId, restrictedBatchIds],
  );
  return Boolean(result.rows[0]?.allowed);
};

const sendError = (res: Response, error: unknown, message: string): void => {
  logger.error({ error }, message);
  res.status(500).json({ success: false, message });
};

const examConfigurationService = {
  list: async (req: Request, res: Response): Promise<void> => {
    const context = getStaffContext(req);
    if (isContextError(context)) {
      res
        .status(context.status)
        .json({ success: false, message: context.error });
      return;
    }

    try {
      await ensureExamConfigurationTable();
      const batchFilter = context.restrictedBatchIds
        ? `AND (
             configuration.batch_id = ANY($2::uuid[])
             OR (
               configuration.batch_id IS NULL
               AND EXISTS (
                 SELECT 1 FROM public.batches AS accessible_batch
                 WHERE accessible_batch.course_id = configuration.course_id
                   AND accessible_batch.institute_id = configuration.institute_id
                   AND accessible_batch.id = ANY($2::uuid[])
               )
             )
           )`
        : "";
      const params: unknown[] = context.restrictedBatchIds
        ? [context.instituteId, context.restrictedBatchIds]
        : [context.instituteId];
      const courseScopeSql = buildCourseDirectScopeCondition(context.scope, "configuration.course_id", params);
      const branchScopeSql = await buildBranchScopeCondition(
        pool,
        context.instituteId,
        context.scope,
        "COALESCE(batch.branch_id, course.branch_id)",
        params,
      );
      const result = await pool.query(
        `SELECT configuration.id, configuration.exam_title, configuration.academic_year, configuration.course_id,
                configuration.batch_id, configuration.exam_type_id, configuration.exam_format,
                configuration.calculate_percentage, configuration.enable_student_ranking,
                configuration.grading_system, configuration.allow_supplementary_exam,
                configuration.result_publishing, configuration.subjects,
                course.name AS course_name, course.code AS course_code,
                COALESCE(batch.name, 'All batches') AS batch_name,
                exam_type.name AS exam_type_name
         FROM public.institute_exam_configurations AS configuration
         JOIN public.courses AS course
           ON course.id = configuration.course_id
          AND course.institute_id = configuration.institute_id
         LEFT JOIN public.batches AS batch
           ON batch.id = configuration.batch_id
          AND batch.institute_id = configuration.institute_id
         JOIN public.institute_exam_types AS exam_type
           ON exam_type.id = configuration.exam_type_id
          AND exam_type.institute_id = configuration.institute_id
         WHERE configuration.institute_id = $1::uuid
           ${batchFilter}
           ${courseScopeSql}
           ${branchScopeSql}
         ORDER BY configuration.academic_year DESC, course.name, batch.name, exam_type.name`,
        params,
      );
      res.json({ success: true, data: result.rows });
    } catch (error: unknown) {
      sendError(res, error, "Unable to load subject-wise exam configurations");
    }
  },

  get: async (req: Request, res: Response): Promise<void> => {
    const context = getStaffContext(req);
    if (isContextError(context)) {
      res
        .status(context.status)
        .json({ success: false, message: context.error });
      return;
    }

    const { exam_title, academic_year, course_id, batch_id, exam_type_id } = req.query;
    const examTitle =
      typeof exam_title === "string" && exam_title.trim()
        ? exam_title.trim()
        : null;
    const hasBatchId =
      batch_id !== undefined && batch_id !== null && batch_id !== "";
    const batchId =
      hasBatchId && typeof batch_id === "string" ? batch_id : null;
    if (
      typeof academic_year !== "string" ||
      !academic_year.trim() ||
      (exam_title !== undefined &&
        exam_title !== null &&
        typeof exam_title !== "string") ||
      typeof course_id !== "string" ||
      !uuidSchema.safeParse(course_id).success ||
      (hasBatchId &&
        (typeof batch_id !== "string" ||
          !uuidSchema.safeParse(batch_id).success)) ||
      typeof exam_type_id !== "string" ||
      !uuidSchema.safeParse(exam_type_id).success
    ) {
      res.status(400).json({
        success: false,
        message: "Valid academic year, course and examination are required",
      });
      return;
    }
    if (batchId && !checkBatchScope(batchId, context.restrictedBatchIds)) {
      res.status(403).json({
        success: false,
        message: "You do not have access to this batch",
      });
      return;
    }
    try {
      if (context.scope.isCourseRestricted && !context.scope.courseIds.includes(course_id)) {
        res.status(403).json({ success: false, message: "You do not have access to this course" });
        return;
      }
      if (
        !batchId &&
        !(await checkCourseBatchScope(
          course_id,
          context.instituteId,
          context.restrictedBatchIds,
        ))
      ) {
        res.status(403).json({
          success: false,
          message: "You do not have access to a batch in this course",
        });
        return;
      }
      await ensureExamConfigurationTable();
      const result = await pool.query(
        `SELECT exam_title, academic_year, course_id, batch_id, exam_type_id, exam_format,
                calculate_percentage, enable_student_ranking, grading_system,
                allow_supplementary_exam, result_publishing, subjects
         FROM public.institute_exam_configurations
         WHERE institute_id = $1::uuid AND academic_year = $2
           AND course_id = $3::uuid AND exam_type_id = $5::uuid
           AND exam_title IS NOT DISTINCT FROM $6
           AND (batch_id = $4::uuid OR batch_id IS NULL)
         ORDER BY CASE WHEN batch_id = $4::uuid THEN 0 ELSE 1 END
         LIMIT 1`,
        [context.instituteId, academic_year, course_id, batchId, exam_type_id, examTitle],
      );
      res.json({ success: true, data: result.rows[0] || null });
    } catch (error: unknown) {
      sendError(res, error, "Unable to load subject-wise exam configuration");
    }
  },

  save: async (req: Request, res: Response): Promise<void> => {
    const context = getStaffContext(req);
    if (isContextError(context)) {
      res
        .status(context.status)
        .json({ success: false, message: context.error });
      return;
    }
    const input = req.body as ExamConfigurationInput;
    const batchId = input.batch_id ?? null;
    if (batchId && !checkBatchScope(batchId, context.restrictedBatchIds)) {
      res.status(403).json({
        success: false,
        message: "You do not have access to this batch",
      });
      return;
    }

    let client: PoolClient | null = null;
    try {
      await ensureDefaultExamFormats(context.instituteId);
      await ensureExamConfigurationTable();
      const examFormatResult = await pool.query(
        `SELECT id
         FROM public.institute_exam_formats
         WHERE institute_id = $1::uuid AND name = $2`,
        [context.instituteId, input.exam_format],
      );
      if (examFormatResult.rows.length === 0) {
        res.status(400).json({
          success: false,
          message: "Selected exam type is unavailable",
        });
        return;
      }
      const courseResult = await pool.query<{ id: string; branch_id: string | null }>(
        `SELECT id, branch_id FROM public.courses
         WHERE id = $1::uuid AND institute_id = $2::uuid`,
        [input.course_id, context.instituteId],
      );
      if (courseResult.rows.length === 0) {
        res
          .status(400)
          .json({ success: false, message: "Selected course is unavailable" });
        return;
      }
      if (
        !(await canAccessScopedRecord(pool, context.instituteId, context.scope, courseResult.rows[0]!.branch_id, batchId, {
          recordCourseId: input.course_id,
        }))
      ) {
        res.status(403).json({
          success: false,
          message: "Permission denied: course, branch, or batch is outside your scope.",
        });
        return;
      }
      if (!batchId && (context.scope.isBranchRestricted || context.scope.isBatchRestricted)) {
        const otherBatchRes = await pool.query<{ id: string; branch_id: string | null }>(
          `SELECT id, branch_id FROM public.batches WHERE course_id = $1::uuid AND institute_id = $2::uuid`,
          [input.course_id, context.instituteId],
        );
        const hasOutOfScope = otherBatchRes.rows.some(
          (b) =>
            (context.scope.isBatchRestricted && !context.scope.batchIds.includes(b.id)) ||
            (context.scope.isBranchRestricted && b.branch_id && !context.scope.branchIds.includes(b.branch_id)),
        );
        if (hasOutOfScope) {
          res.status(403).json({
            success: false,
            message: "Permission denied: cannot save a course-wide exam configuration shared with batches outside your scope.",
          });
          return;
        }
      }

      if (
        !batchId &&
        !(await checkCourseBatchScope(
          input.course_id,
          context.instituteId,
          context.restrictedBatchIds,
        ))
      ) {
        res.status(403).json({
          success: false,
          message: "You do not have access to a batch in this course",
        });
        return;
      }

      if (batchId) {
        const batchResult = await pool.query(
          `SELECT id FROM public.batches
           WHERE id = $1::uuid AND course_id = $2::uuid AND institute_id = $3::uuid`,
          [batchId, input.course_id, context.instituteId],
        );
        if (batchResult.rows.length === 0) {
          res.status(400).json({
            success: false,
            message: "Selected batch is unavailable for this course",
          });
          return;
        }
      }

      const examTypeResult = await pool.query<{ id: string; weightage: number | string }>(
        `SELECT id, weightage FROM public.institute_exam_types
         WHERE id = $1::uuid AND institute_id = $2::uuid
           AND academic_year = $3 AND status = 'active'`,
        [input.exam_type_id, context.instituteId, input.academic_year],
      );
      const examType = examTypeResult.rows[0];
      if (!examType) {
        res.status(400).json({
          success: false,
          message: "Selected examination is unavailable for this academic year",
        });
        return;
      }

      const activeSubjects = input.subjects.filter((subject) => !subject.is_cancelled);
      if (activeSubjects.length === 0) {
        res.status(400).json({
          success: false,
          message: "At least one subject exam must remain active",
        });
        return;
      }

      const subjectIds = activeSubjects.map((subject) => subject.subject_id);
      const subjectResult = await pool.query(
        `SELECT subject.id
         FROM public.subjects AS subject
         JOIN public.course_subjects AS course_subject
           ON course_subject.subject_id = subject.id
          AND course_subject.course_id = $2::uuid
          AND course_subject.institute_id = $3::uuid
         WHERE subject.id = ANY($1::uuid[]) AND subject.institute_id = $3::uuid`,
        [subjectIds, input.course_id, context.instituteId],
      );
      if (subjectResult.rows.length !== subjectIds.length) {
        res.status(400).json({
          success: false,
          message:
            "Every configured subject must be assigned to the selected course",
        });
        return;
      }

      const totalWeightage = activeSubjects.reduce(
        (sum, subject) => sum + subject.weightage,
        0,
      );
      const categoryWeightage = Number(examType.weightage);
      if (
        Math.abs(totalWeightage - categoryWeightage) > 0.01 &&
        Math.abs(totalWeightage - 100) > 0.01
      ) {
        res.status(400).json({
          success: false,
          message: `Active subject weightages must total ${categoryWeightage}% or 100%`,
        });
        return;
      }

      client = await pool.connect();
      await client.query("BEGIN");
      const examTitle = input.exam_title?.trim() || null;
      const conflictTarget = batchId
        ? examTitle
          ? "(institute_id, academic_year, course_id, batch_id, exam_type_id, exam_title) WHERE batch_id IS NOT NULL AND exam_title IS NOT NULL"
          : "(institute_id, academic_year, course_id, batch_id, exam_type_id) WHERE batch_id IS NOT NULL AND exam_title IS NULL"
        : examTitle
          ? "(institute_id, academic_year, course_id, exam_type_id, exam_title) WHERE batch_id IS NULL AND exam_title IS NOT NULL"
          : "(institute_id, academic_year, course_id, exam_type_id) WHERE batch_id IS NULL AND exam_title IS NULL";
      const saved = await client.query(
        `INSERT INTO public.institute_exam_configurations (
           institute_id, exam_title, academic_year, course_id, batch_id, exam_type_id, exam_format,
           calculate_percentage, enable_student_ranking, grading_system,
           allow_supplementary_exam, result_publishing, subjects, updated_at
         ) VALUES (
           $1::uuid, $2, $3, $4::uuid, $5::uuid, $6::uuid, $7,
           $8, $9, $10, $11, $12, $13::jsonb, now()
         )
         ON CONFLICT ${conflictTarget}
         DO UPDATE SET
           exam_format = EXCLUDED.exam_format,
           calculate_percentage = EXCLUDED.calculate_percentage,
           enable_student_ranking = EXCLUDED.enable_student_ranking,
           grading_system = EXCLUDED.grading_system,
           allow_supplementary_exam = EXCLUDED.allow_supplementary_exam,
           result_publishing = EXCLUDED.result_publishing,
           subjects = EXCLUDED.subjects,
           updated_at = now()
         RETURNING exam_title, academic_year, course_id, batch_id, exam_type_id, exam_format,
                   calculate_percentage, enable_student_ranking, grading_system,
                   allow_supplementary_exam, result_publishing, subjects`,
        [
          context.instituteId,
          examTitle,
          input.academic_year,
          input.course_id,
          batchId,
          input.exam_type_id,
          input.exam_format,
          input.settings.calculate_percentage,
          input.settings.enable_student_ranking,
          input.settings.grading_system,
          input.settings.allow_supplementary_exam,
          input.settings.result_publishing,
          JSON.stringify(input.subjects),
        ],
      );
      await client.query("COMMIT");
      res.json({
        success: true,
        data: saved.rows[0],
        message: "Subject-wise exam configuration saved.",
      });
    } catch (error: unknown) {
      if (client) await client.query("ROLLBACK").catch(() => undefined);
      sendError(res, error, "Unable to save subject-wise exam configuration");
    } finally {
      client?.release();
    }
  },

  delete: async (req: Request, res: Response): Promise<void> => {
    const context = getStaffContext(req);
    if (isContextError(context)) {
      res
        .status(context.status)
        .json({ success: false, message: context.error });
      return;
    }

    const { id } = req.params;
    if (!uuidSchema.safeParse(id).success) {
      res.status(400).json({
        success: false,
        message: "A valid configuration ID is required",
      });
      return;
    }

    try {
      await ensureExamConfigurationTable();
      const delParams: unknown[] = [id, context.instituteId, context.restrictedBatchIds];
      const delCourseSql = buildCourseDirectScopeCondition(context.scope, "configuration.course_id", delParams);
      const result = await pool.query(
        `DELETE FROM public.institute_exam_configurations AS configuration
         WHERE configuration.id = $1::uuid
           AND configuration.institute_id = $2::uuid
           ${delCourseSql}
           AND (
             $3::uuid[] IS NULL
             OR configuration.batch_id = ANY($3::uuid[])
             OR (
               configuration.batch_id IS NULL
               AND EXISTS (
                 SELECT 1 FROM public.batches AS accessible_batch
                 WHERE accessible_batch.course_id = configuration.course_id
                   AND accessible_batch.institute_id = configuration.institute_id
                   AND accessible_batch.id = ANY($3::uuid[])
               )
             )
           )
         RETURNING configuration.id`,
        delParams,
      );
      if (result.rows.length === 0) {
        res
          .status(404)
          .json({ success: false, message: "Exam configuration not found" });
        return;
      }
      res.json({
        success: true,
        data: null,
        message: "Subject-wise exam configuration deleted.",
      });
    } catch (error: unknown) {
      sendError(res, error, "Unable to delete subject-wise exam configuration");
    }
  },
};

export default examConfigurationService;
