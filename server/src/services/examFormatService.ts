import type { Request, Response } from "express";
import type { PoolClient } from "pg";
import pino from "pino";
import { z } from "zod";
import pool from "@src/db/db";
import { isUserScopeRestricted } from "@src/utils/userScope";
import type { ExamFormatInput } from "@src/schemas/examFormatSchema";

const logger = pino();
const uuidSchema = z.string().uuid();
let tableReady: Promise<void> | null = null;

type FormatUser = {
  id?: unknown;
  institute_id?: unknown;
  role_name?: unknown;
  user_type?: unknown;
};

const getStaffContext = (req: Request) => {
  const user = req.user as FormatUser | undefined;
  if (
    user?.user_type === "student" ||
    String(user?.role_name || "").toLowerCase() === "student" ||
    typeof user?.institute_id !== "string" ||
    !uuidSchema.safeParse(user.institute_id).success
  ) {
    return null;
  }
  return { instituteId: user.institute_id };
};

export const ensureExamFormatTable = async (): Promise<void> => {
  if (!tableReady) {
    tableReady = pool
      .query(
        `
        CREATE TABLE IF NOT EXISTS public.institute_exam_formats (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          institute_id UUID NOT NULL,
          name VARCHAR(100) NOT NULL,
          marking_scheme VARCHAR(20) NOT NULL
            CHECK (marking_scheme IN ('theory', 'practical', 'combined')),
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE UNIQUE INDEX IF NOT EXISTS institute_exam_formats_name_unique
          ON public.institute_exam_formats (institute_id, lower(name));
      `,
      )
      .then(() => undefined)
      .catch((error) => {
        tableReady = null;
        throw error;
      });
  }
  await tableReady;
};

export const ensureDefaultExamFormats = async (
  instituteId: string,
): Promise<void> => {
  await ensureExamFormatTable();
  await pool.query(
    `INSERT INTO public.institute_exam_formats (institute_id, name, marking_scheme)
     SELECT $1::uuid, defaults.name, defaults.marking_scheme
     FROM (VALUES
       ('Theory', 'theory'),
       ('Practical', 'practical'),
       ('Theory + Practical', 'combined')
     ) AS defaults(name, marking_scheme)
     WHERE NOT EXISTS (
       SELECT 1 FROM public.institute_exam_formats WHERE institute_id = $1::uuid
     )
     ON CONFLICT DO NOTHING`,
    [instituteId],
  );
};

const sendError = (res: Response, error: unknown, message: string): void => {
  logger.error({ error }, message);
  res.status(500).json({ success: false, message });
};

const isUniqueViolation = (error: unknown) =>
  typeof error === "object" &&
  error !== null &&
  "code" in error &&
  error.code === "23505";

const isForeignKeyViolation = (error: unknown) =>
  typeof error === "object" &&
  error !== null &&
  "code" in error &&
  error.code === "23503";

const examFormatService = {
  list: async (req: Request, res: Response): Promise<void> => {
    const context = getStaffContext(req);
    if (!context) {
      res
        .status(403)
        .json({
          success: false,
          message: "Institute staff access is required",
        });
      return;
    }
    try {
      await ensureDefaultExamFormats(context.instituteId);
      const result = await pool.query(
        `SELECT id, name, marking_scheme, created_at
         FROM public.institute_exam_formats
         WHERE institute_id = $1::uuid
         ORDER BY created_at, name`,
        [context.instituteId],
      );
      res.json({ success: true, data: result.rows });
    } catch (error) {
      sendError(res, error, "Unable to load exam types");
    }
  },

  create: async (req: Request, res: Response): Promise<void> => {
    const context = getStaffContext(req);
    if (!context) {
      res
        .status(403)
        .json({
          success: false,
          message: "Institute staff access is required",
        });
      return;
    }
    if (isUserScopeRestricted(req)) {
      res.status(403).json({ success: false, message: "Permission denied: institute-wide exam formats require unrestricted access." });
      return;
    }
    const input = req.body as ExamFormatInput;
    try {
      await ensureExamFormatTable();
      const result = await pool.query(
        `INSERT INTO public.institute_exam_formats (institute_id, name, marking_scheme)
         VALUES ($1::uuid, $2, $3)
         RETURNING id, name, marking_scheme, created_at`,
        [context.instituteId, input.name, input.marking_scheme],
      );
      res.status(201).json({ success: true, data: result.rows[0] });
    } catch (error) {
      if (isUniqueViolation(error)) {
        res
          .status(409)
          .json({
            success: false,
            message: "That exam type name already exists.",
          });
        return;
      }
      sendError(res, error, "Unable to create exam type");
    }
  },

  update: async (req: Request, res: Response): Promise<void> => {
    const context = getStaffContext(req);
    if (!context) {
      res
        .status(403)
        .json({
          success: false,
          message: "Institute staff access is required",
        });
      return;
    }
    if (isUserScopeRestricted(req)) {
      res.status(403).json({ success: false, message: "Permission denied: institute-wide exam formats require unrestricted access." });
      return;
    }
    const parsedId = uuidSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      res
        .status(400)
        .json({ success: false, message: "A valid exam type ID is required" });
      return;
    }
    const input = req.body as ExamFormatInput;
    let client: PoolClient | null = null;
    try {
      await ensureExamFormatTable();
      client = await pool.connect();
      await client.query("BEGIN");
      const current = await client.query<{ name: string }>(
        `SELECT name FROM public.institute_exam_formats
         WHERE id = $1::uuid AND institute_id = $2::uuid FOR UPDATE`,
        [parsedId.data, context.instituteId],
      );
      const currentFormat = current.rows[0];
      if (!currentFormat) {
        await client.query("ROLLBACK");
        res
          .status(404)
          .json({ success: false, message: "Exam type not found" });
        return;
      }
      const configurationTable = await client.query<{ exists: boolean }>(
        `SELECT to_regclass('public.institute_exam_configurations') IS NOT NULL AS exists`,
      );
      if (configurationTable.rows[0]?.exists) {
        await client.query(
          `ALTER TABLE public.institute_exam_configurations
           DROP CONSTRAINT IF EXISTS institute_exam_configurations_exam_format_check`,
        );
        await client.query(
          `UPDATE public.institute_exam_configurations
           SET exam_format = $3, updated_at = now()
           WHERE institute_id = $1::uuid AND exam_format = $2`,
          [context.instituteId, currentFormat.name, input.name],
        );
      }
      const updated = await client.query(
        `UPDATE public.institute_exam_formats
         SET name = $3, marking_scheme = $4, updated_at = now()
         WHERE id = $1::uuid AND institute_id = $2::uuid
         RETURNING id, name, marking_scheme, created_at`,
        [parsedId.data, context.instituteId, input.name, input.marking_scheme],
      );
      const updatedFormat = updated.rows[0];
      if (!updatedFormat) throw new Error("Updated exam type was not returned");
      await client.query("COMMIT");
      res.json({ success: true, data: updatedFormat });
    } catch (error) {
      if (client) await client.query("ROLLBACK").catch(() => undefined);
      if (isUniqueViolation(error)) {
        res
          .status(409)
          .json({
            success: false,
            message: "That exam type name already exists.",
          });
        return;
      }
      sendError(res, error, "Unable to update exam type");
    } finally {
      client?.release();
    }
  },

  remove: async (req: Request, res: Response): Promise<void> => {
    const context = getStaffContext(req);
    if (!context) {
      res
        .status(403)
        .json({
          success: false,
          message: "Institute staff access is required",
        });
      return;
    }
    if (isUserScopeRestricted(req)) {
      res.status(403).json({ success: false, message: "Permission denied: institute-wide exam formats require unrestricted access." });
      return;
    }
    const parsedId = uuidSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      res
        .status(400)
        .json({ success: false, message: "A valid exam type ID is required" });
      return;
    }
    let client: PoolClient | null = null;
    try {
      await ensureDefaultExamFormats(context.instituteId);
      client = await pool.connect();
      await client.query("BEGIN");
      const current = await client.query<{ name: string }>(
        `SELECT name FROM public.institute_exam_formats
         WHERE id = $1::uuid AND institute_id = $2::uuid FOR UPDATE`,
        [parsedId.data, context.instituteId],
      );
      const currentFormat = current.rows[0];
      if (!currentFormat) {
        await client.query("ROLLBACK");
        res
          .status(404)
          .json({ success: false, message: "Exam type not found" });
        return;
      }
      const formatsCount = await client.query<{ count: number }>(
        `SELECT COUNT(*)::int AS count
         FROM public.institute_exam_formats WHERE institute_id = $1::uuid`,
        [context.instituteId],
      );
      if (Number(formatsCount.rows[0]?.count || 0) <= 1) {
        await client.query("ROLLBACK");
        res.status(409).json({
          success: false,
          message: "At least one exam type must remain available.",
        });
        return;
      }
      const configurationTable = await client.query<{ exists: boolean }>(
        `SELECT to_regclass('public.institute_exam_configurations') IS NOT NULL AS exists`,
      );
      if (configurationTable.rows[0]?.exists) {
        const usage = await client.query<{ count: number }>(
          `SELECT COUNT(*)::int AS count
           FROM public.institute_exam_configurations
           WHERE institute_id = $1::uuid AND exam_format = $2`,
          [context.instituteId, currentFormat.name],
        );
        if (Number(usage.rows[0]?.count || 0) > 0) {
          await client.query("ROLLBACK");
          res.status(409).json({
            success: false,
            message:
              "This exam type is used by saved configurations and cannot be deleted.",
          });
          return;
        }
      }
      await client.query(
        `DELETE FROM public.institute_exam_formats
         WHERE id = $1::uuid AND institute_id = $2::uuid`,
        [parsedId.data, context.instituteId],
      );
      await client.query("COMMIT");
      res.json({ success: true, data: { id: parsedId.data } });
    } catch (error) {
      if (client) await client.query("ROLLBACK").catch(() => undefined);
      if (isForeignKeyViolation(error)) {
        res.status(409).json({
          success: false,
          message: "This exam type is used by a saved exam and cannot be deleted.",
        });
        return;
      }
      sendError(res, error, "Unable to delete exam type");
    } finally {
      client?.release();
    }
  },
};

export default examFormatService;
