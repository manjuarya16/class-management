import type { Request, Response } from 'express';
import type { PoolClient } from 'pg';
import pino from 'pino';
import { z } from 'zod';
import pool from '@src/db/db';
import { isUserScopeRestricted } from '@src/utils/userScope';
import { classroomInputSchema, type ClassroomInput } from '@src/schemas/classroomSchema';
import type { ClassroomMutationResult, ClassroomUser } from '@src/interfaces/classroomInterface';

const logger = pino();
const uuidSchema = z.string().uuid();

const getStaffContext = (req: Request) => {
  const user = req.user as ClassroomUser | undefined;
  if (
    user?.user_type === 'student' ||
    String(user?.role_name || '').toLowerCase() === 'student' ||
    typeof user?.institute_id !== 'string' ||
    !uuidSchema.safeParse(user.institute_id).success
  ) {
    return null;
  }
  return { instituteId: user.institute_id };
};

const sendError = (res: Response, error: unknown, message: string): void => {
  logger.error({ error }, message);
  res.status(500).json({ success: false, message });
};

const getUniqueViolationMessage = (error: unknown): string | null => {
  if (
    typeof error !== 'object' ||
    error === null ||
    !('code' in error) ||
    error.code !== '23505' ||
    !('constraint' in error) ||
    typeof error.constraint !== 'string'
  ) {
    return null;
  }
  if (error.constraint === 'institute_classrooms_code_unique') {
    return 'That classroom code is already in use.';
  }
  if (error.constraint === 'institute_classrooms_branch_room_unique') {
    return 'That room number is already in use in this branch.';
  }
  return null;
};

const classroomService = {
  list: async (req: Request, res: Response): Promise<void> => {
    const context = getStaffContext(req);
    if (!context) {
      res.status(403).json({ success: false, message: 'Institute staff access is required' });
      return;
    }
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const result = await client.query<{ fn_list_classrooms: unknown[] }>(
        `SELECT public.fn_list_classrooms($1::uuid) AS fn_list_classrooms`,
        [context.instituteId],
      );
      res.json({ success: true, data: result.rows[0]?.fn_list_classrooms ?? [] });
    } catch (error) {
      sendError(res, error, 'Unable to load classrooms');
    } finally {
      client?.release();
    }
  },

  get: async (req: Request, res: Response): Promise<void> => {
    const context = getStaffContext(req);
    if (!context) {
      res.status(403).json({ success: false, message: 'Institute staff access is required' });
      return;
    }
    const parsedId = uuidSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      res.status(400).json({ success: false, message: 'A valid classroom ID is required' });
      return;
    }
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const result = await client.query<{ fn_get_classroom: unknown | null }>(
        `SELECT public.fn_get_classroom($1::uuid, $2::uuid) AS fn_get_classroom`,
        [context.instituteId, parsedId.data],
      );
      const classroom = result.rows[0]?.fn_get_classroom;
      if (!classroom) {
        res.status(404).json({ success: false, message: 'Classroom not found' });
        return;
      }
      res.json({ success: true, data: classroom });
    } catch (error) {
      sendError(res, error, 'Unable to load classroom');
    } finally {
      client?.release();
    }
  },

  create: async (req: Request, res: Response): Promise<void> => {
    const context = getStaffContext(req);
    if (!context) {
      res.status(403).json({ success: false, message: 'Institute staff access is required' });
      return;
    }
    if (isUserScopeRestricted(req)) {
      res.status(403).json({ success: false, message: 'Permission denied: only unrestricted admins can manage classrooms.' });
      return;
    }
    const parsed = classroomInputSchema.safeParse(req.body);
    const input = (parsed.success ? parsed.data : req.body) as ClassroomInput;
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const result = await client.query<{ fn_upsert_classroom: ClassroomMutationResult }>(
        `SELECT public.fn_upsert_classroom(
          $1::uuid, NULL::uuid, $2::uuid, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::text[], $13, $14
        ) AS fn_upsert_classroom`,
        [
          context.instituteId,
          input.branch_id ?? null,
          input.name,
          input.code,
          input.building_block,
          input.floor ?? null,
          input.room_number,
          input.classroom_type,
          input.seating_capacity,
          input.description,
          input.availability_status,
          input.facilities,
          input.maintenance_status,
          input.is_active,
        ],
      );
      const outcome = result.rows[0]?.fn_upsert_classroom;
      if (!outcome?.ok) {
        res.status(outcome?.status || 400).json({ success: false, message: outcome?.message || 'Unable to create classroom' });
        return;
      }
      res.status(201).json({ success: true, data: outcome.data });
    } catch (error) {
      const message = getUniqueViolationMessage(error);
      if (message) {
        res.status(409).json({ success: false, message });
        return;
      }
      sendError(res, error, 'Unable to create classroom');
    } finally {
      client?.release();
    }
  },

  update: async (req: Request, res: Response): Promise<void> => {
    const context = getStaffContext(req);
    if (!context) {
      res.status(403).json({ success: false, message: 'Institute staff access is required' });
      return;
    }
    const parsedId = uuidSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      res.status(400).json({ success: false, message: 'A valid classroom ID is required' });
      return;
    }
    if (isUserScopeRestricted(req)) {
      res.status(403).json({ success: false, message: 'Permission denied: only unrestricted admins can manage classrooms.' });
      return;
    }
    const parsed = classroomInputSchema.safeParse(req.body);
    const input = (parsed.success ? parsed.data : req.body) as ClassroomInput;
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const result = await client.query<{ fn_upsert_classroom: ClassroomMutationResult }>(
        `SELECT public.fn_upsert_classroom(
          $1::uuid, $2::uuid, $3::uuid, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::text[], $14, $15
        ) AS fn_upsert_classroom`,
        [
          context.instituteId,
          parsedId.data,
          input.branch_id ?? null,
          input.name,
          input.code,
          input.building_block,
          input.floor ?? null,
          input.room_number,
          input.classroom_type,
          input.seating_capacity,
          input.description,
          input.availability_status,
          input.facilities,
          input.maintenance_status,
          input.is_active,
        ],
      );
      const outcome = result.rows[0]?.fn_upsert_classroom;
      if (!outcome?.ok) {
        res.status(outcome?.status || 400).json({ success: false, message: outcome?.message || 'Unable to update classroom' });
        return;
      }
      res.json({ success: true, data: outcome.data });
    } catch (error) {
      const message = getUniqueViolationMessage(error);
      if (message) {
        res.status(409).json({ success: false, message });
        return;
      }
      sendError(res, error, 'Unable to update classroom');
    } finally {
      client?.release();
    }
  },

  remove: async (req: Request, res: Response): Promise<void> => {
    const context = getStaffContext(req);
    if (!context) {
      res.status(403).json({ success: false, message: 'Institute staff access is required' });
      return;
    }
    const parsedId = uuidSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      res.status(400).json({ success: false, message: 'A valid classroom ID is required' });
      return;
    }
    if (isUserScopeRestricted(req)) {
      res.status(403).json({ success: false, message: 'Permission denied: only unrestricted admins can manage classrooms.' });
      return;
    }
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const result = await client.query<{ fn_delete_classroom: boolean }>(
        `SELECT public.fn_delete_classroom($1::uuid, $2::uuid) AS fn_delete_classroom`,
        [context.instituteId, parsedId.data],
      );
      if (!result.rows[0]?.fn_delete_classroom) {
        res.status(404).json({ success: false, message: 'Classroom not found' });
        return;
      }
      res.json({ success: true, data: { id: parsedId.data } });
    } catch (error) {
      sendError(res, error, 'Unable to delete classroom');
    } finally {
      client?.release();
    }
  },
};

export default classroomService;
