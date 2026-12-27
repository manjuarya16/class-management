import type { Request, Response } from 'express';
import pino from 'pino';
import { z } from 'zod';
import pool from '@src/db/db';
import { isUserScopeRestricted } from '@src/utils/userScope';
import { announcementIdSchema, type AnnouncementInput } from '@src/schemas/announcementSchema';

const logger = pino();
const uuidSchema = z.string().uuid();
let tableReady: Promise<void> | null = null;

type AnnouncementUser = {
  id?: unknown;
  applicant_id?: unknown;
  institute_id?: unknown;
  role_name?: unknown;
  user_type?: unknown;
};

const ensureAnnouncementTable = async (): Promise<void> => {
  if (!tableReady) {
    tableReady = pool.query(`
      CREATE TABLE IF NOT EXISTS public.institute_announcements (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        institute_id UUID NOT NULL,
        title VARCHAR(200) NOT NULL,
        message TEXT NOT NULL,
        status VARCHAR(10) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
        published_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        expires_at TIMESTAMPTZ,
        created_by UUID,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS institute_announcements_student_lookup
        ON public.institute_announcements (institute_id, status, published_at DESC);
    `).then(() => undefined).catch(error => {
      tableReady = null;
      throw error;
    });
  }
  await tableReady;
};

const getStaffContext = (req: Request) => {
  const user = req.user as AnnouncementUser | undefined;
  const roleName = String(user?.role_name || '').toLowerCase();
  if (user?.user_type === 'student' || roleName === 'student') return null;
  if (typeof user?.institute_id !== 'string' || !uuidSchema.safeParse(user.institute_id).success) return null;
  return {
    instituteId: user.institute_id,
    createdBy: typeof user.id === 'string' && uuidSchema.safeParse(user.id).success ? user.id : null,
  };
};

const getStudentContext = (req: Request) => {
  const user = req.user as AnnouncementUser | undefined;
  const applicantId = typeof user?.applicant_id === 'string' ? user.applicant_id : user?.id;
  if (
    (user?.user_type !== 'student' && user?.role_name !== 'student') ||
    typeof applicantId !== 'string' ||
    !uuidSchema.safeParse(applicantId).success ||
    typeof user?.institute_id !== 'string' ||
    !uuidSchema.safeParse(user.institute_id).success
  ) return null;
  return { instituteId: user.institute_id };
};

const sendError = (res: Response, error: unknown, message: string): void => {
  logger.error({ error }, message);
  res.status(500).json({ success: false, message });
};

const announcementService = {
  list: async (req: Request, res: Response): Promise<void> => {
    const context = getStaffContext(req);
    if (!context) {
      res.status(403).json({ success: false, message: 'Institute staff access is required' });
      return;
    }
    try {
      await ensureAnnouncementTable();
      const result = await pool.query(
        `SELECT id, title, message, status, published_at, expires_at, created_at
         FROM public.institute_announcements
         WHERE institute_id = $1::uuid
         ORDER BY published_at DESC, created_at DESC`,
        [context.instituteId],
      );
      res.json({ success: true, data: result.rows });
    } catch (error) {
      sendError(res, error, 'Unable to load institute announcements');
    }
  },

  create: async (req: Request, res: Response): Promise<void> => {
    const context = getStaffContext(req);
    if (!context) {
      res.status(403).json({ success: false, message: 'Institute staff access is required' });
      return;
    }
    if (isUserScopeRestricted(req)) {
      res.status(403).json({ success: false, message: 'Permission denied: only unrestricted admins can post institute-wide announcements.' });
      return;
    }
    try {
      const input = req.body as AnnouncementInput;
      await ensureAnnouncementTable();
      const result = await pool.query<{ id: string }>(
        `INSERT INTO public.institute_announcements
           (institute_id, title, message, expires_at, created_by)
         VALUES ($1::uuid, $2, $3, $4::timestamptz, $5::uuid)
         RETURNING id`,
        [context.instituteId, input.title, input.message, input.expires_at || null, context.createdBy],
      );
      const created = result.rows[0];
      if (!created) throw new Error('Announcement insert returned no record');
      res.status(201).json({ success: true, data: { id: created.id } });
    } catch (error) {
      sendError(res, error, 'Unable to publish announcement');
    }
  },

  getById: async (req: Request, res: Response): Promise<void> => {
    const context = getStaffContext(req);
    const id = announcementIdSchema.safeParse(req.params.id);
    if (!context) {
      res.status(403).json({ success: false, message: 'Institute staff access is required' });
      return;
    }
    if (!id.success) {
      res.status(400).json({ success: false, message: 'Invalid announcement ID' });
      return;
    }
    try {
      await ensureAnnouncementTable();
      const result = await pool.query(
        `SELECT id, title, message, status, published_at, expires_at, created_at
         FROM public.institute_announcements
         WHERE id = $1::uuid AND institute_id = $2::uuid`,
        [id.data, context.instituteId],
      );
      if (!result.rows[0]) {
        res.status(404).json({ success: false, message: 'Announcement not found' });
        return;
      }
      res.json({ success: true, data: result.rows[0] });
    } catch (error) {
      sendError(res, error, 'Unable to load announcement');
    }
  },

  update: async (req: Request, res: Response): Promise<void> => {
    const context = getStaffContext(req);
    const id = announcementIdSchema.safeParse(req.params.id);
    if (!context) {
      res.status(403).json({ success: false, message: 'Institute staff access is required' });
      return;
    }
    if (!id.success) {
      res.status(400).json({ success: false, message: 'Invalid announcement ID' });
      return;
    }
    if (isUserScopeRestricted(req)) {
      res.status(403).json({ success: false, message: 'Permission denied: only unrestricted admins can manage institute-wide announcements.' });
      return;
    }
    try {
      const input = req.body as AnnouncementInput;
      await ensureAnnouncementTable();
      const result = await pool.query(
        `UPDATE public.institute_announcements
         SET title = $3, message = $4, expires_at = $5::timestamptz, updated_at = now()
         WHERE id = $1::uuid AND institute_id = $2::uuid`,
        [id.data, context.instituteId, input.title, input.message, input.expires_at || null],
      );
      if (result.rowCount === 0) {
        res.status(404).json({ success: false, message: 'Announcement not found' });
        return;
      }
      res.json({ success: true, data: null });
    } catch (error) {
      sendError(res, error, 'Unable to update announcement');
    }
  },

  updateStatus: async (req: Request, res: Response): Promise<void> => {
    const context = getStaffContext(req);
    const id = announcementIdSchema.safeParse(req.params.id);
    if (!context) {
      res.status(403).json({ success: false, message: 'Institute staff access is required' });
      return;
    }
    if (!id.success) {
      res.status(400).json({ success: false, message: 'Invalid announcement ID' });
      return;
    }
    if (isUserScopeRestricted(req)) {
      res.status(403).json({ success: false, message: 'Permission denied: only unrestricted admins can manage institute-wide announcements.' });
      return;
    }
    try {
      await ensureAnnouncementTable();
      const result = await pool.query(
        `UPDATE public.institute_announcements
         SET status = $3, updated_at = now()
         WHERE id = $1::uuid AND institute_id = $2::uuid`,
        [id.data, context.instituteId, req.body.status],
      );
      if (result.rowCount === 0) {
        res.status(404).json({ success: false, message: 'Announcement not found' });
        return;
      }
      res.json({ success: true, data: null });
    } catch (error) {
      sendError(res, error, 'Unable to update announcement status');
    }
  },

  remove: async (req: Request, res: Response): Promise<void> => {
    const context = getStaffContext(req);
    const id = announcementIdSchema.safeParse(req.params.id);
    if (!context) {
      res.status(403).json({ success: false, message: 'Institute staff access is required' });
      return;
    }
    if (!id.success) {
      res.status(400).json({ success: false, message: 'Invalid announcement ID' });
      return;
    }
    if (isUserScopeRestricted(req)) {
      res.status(403).json({ success: false, message: 'Permission denied: only unrestricted admins can manage institute-wide announcements.' });
      return;
    }
    try {
      await ensureAnnouncementTable();
      const result = await pool.query(
        `DELETE FROM public.institute_announcements
         WHERE id = $1::uuid AND institute_id = $2::uuid`,
        [id.data, context.instituteId],
      );
      if (result.rowCount === 0) {
        res.status(404).json({ success: false, message: 'Announcement not found' });
        return;
      }
      res.json({ success: true, data: null });
    } catch (error) {
      sendError(res, error, 'Unable to delete announcement');
    }
  },

  studentList: async (req: Request, res: Response): Promise<void> => {
    const context = getStudentContext(req);
    if (!context) {
      res.status(403).json({ success: false, message: 'A student session is required' });
      return;
    }
    try {
      await ensureAnnouncementTable();
      const result = await pool.query(
        `SELECT id, title, message, published_at, expires_at
         FROM public.institute_announcements
         WHERE institute_id = $1::uuid
           AND status = 'active'
           AND published_at <= now()
           AND (expires_at IS NULL OR expires_at > now())
         ORDER BY published_at DESC
         LIMIT 50`,
        [context.instituteId],
      );
      res.json({ success: true, data: result.rows });
    } catch (error) {
      sendError(res, error, 'Unable to load student announcements');
    }
  },
};

export default announcementService;
