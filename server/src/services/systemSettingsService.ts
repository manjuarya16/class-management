import type { Request, Response } from 'express';
import type { PoolClient } from 'pg';
import pino from 'pino';
import { z } from 'zod';
import pool from '@src/db/db';
import {
  bulkHolidayImportSchema,
  documentTemplatesPayloadSchema,
  documentRequirementSchema,
  holidaySchema,
  settingsSectionSchema,
} from '@src/schemas/settingsSchema';
import {
  generateNextAdmissionNumber,
  generateNextRollNumber,
  getInstituteConfig,
} from '@src/services/instituteConfigHelper';
import { getUserScope, isUserScopeRestricted } from '@src/utils/userScope';
import { isFullAdminRole } from '@src/services/permissionHelper';

const logger = pino();
const uuidSchema = z.string().uuid();

const isUnrestrictedAdmin = (req: Request): boolean => {
  if (isUserScopeRestricted(req)) return false;
  const user = req.user as { id?: unknown; institute_id?: unknown; role_name?: unknown; is_full_admin?: boolean } | undefined;
  return user?.is_full_admin === true || isFullAdminRole(user?.role_name, user?.id, user?.institute_id);
};

const getAuthContext = (req: Request): { instituteId: string | null; staffId: string | null } => {
  const user = req.user as { id?: unknown; institute_id?: unknown } | undefined;
  const instituteId =
    typeof user?.institute_id === 'string' && uuidSchema.safeParse(user.institute_id).success
      ? user.institute_id
      : null;
  const staffId =
    typeof user?.id === 'string' && uuidSchema.safeParse(user.id).success ? user.id : null;
  return { instituteId, staffId };
};

const systemSettingsService = {
  getAll: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getAuthContext(req);
    if (!instituteId) {
      res.status(401).json({ success: false, message: 'A valid institution session is required' });
      return;
    }

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();

      const bundleRes = await client.query<{
        fn_get_system_settings_bundle: {
          settings: Record<string, unknown> | null;
          institute_profile: Record<string, unknown> | null;
          payment_gateway: { provider: string; is_active: boolean; key_id: string };
          holidays: unknown[];
          document_requirements: unknown[];
        };
      }>(`SELECT public.fn_get_system_settings_bundle($1::uuid) AS fn_get_system_settings_bundle`, [instituteId]);

      const bundle = bundleRes.rows[0]?.fn_get_system_settings_bundle;
      const instituteConfig = await getInstituteConfig(client, instituteId);
      const [nextAdmissionNo, nextRollNumber] = await Promise.all([
        generateNextAdmissionNumber(
          client,
          instituteId,
          instituteConfig.admission_form_settings.application_no_prefix,
        ),
        generateNextRollNumber(
          client,
          instituteId,
          instituteConfig.academic_year.auto_roll_no_prefix,
        ),
      ]);

      const showSecrets = isUnrestrictedAdmin(req);
      const gatewayRow = bundle?.payment_gateway ?? { provider: 'razorpay', is_active: false, key_id: '' };

      res.status(200).json({
        success: true,
        data: {
          settings: bundle?.settings ?? null,
          institute_profile: bundle?.institute_profile ?? null,
          payment_gateway: showSecrets ? gatewayRow : { ...gatewayRow, key_id: '' },
          holidays: bundle?.holidays ?? [],
          document_requirements: bundle?.document_requirements ?? [],
          next_numbers: {
            admission_no: nextAdmissionNo,
            roll_number: nextRollNumber,
          },
        },
      });
    } catch (error: unknown) {
      logger.error({ error, instituteId }, 'Failed to retrieve system settings');
      res.status(500).json({ success: false, message: 'Unable to retrieve system settings' });
    } finally {
      client?.release();
    }
  },

  updateSection: async (req: Request, res: Response): Promise<void> => {
    const { instituteId, staffId } = getAuthContext(req);
    if (!instituteId) {
      res.status(401).json({ success: false, message: 'A valid institution session is required' });
      return;
    }
    if (!isUnrestrictedAdmin(req)) {
      res.status(403).json({ success: false, message: 'Permission denied: only unrestricted admins can change system settings.' });
      return;
    }

    const sectionParsed = settingsSectionSchema.safeParse(req.params.section);
    if (!sectionParsed.success) {
      res.status(400).json({ success: false, message: 'Unsupported settings section' });
      return;
    }
    const sectionParam = sectionParsed.data;

    const payload = req.body;
    const isDocumentTemplatesSection = sectionParam === 'document_templates';
    let documentTemplates: unknown = null;
    if (
      !payload ||
      (isDocumentTemplatesSection ? !Array.isArray(payload.templates) : typeof payload !== 'object' || Array.isArray(payload))
    ) {
      res.status(400).json({ success: false, message: 'Invalid settings payload' });
      return;
    }
    if (isDocumentTemplatesSection) {
      const parsedTemplates = documentTemplatesPayloadSchema.safeParse(payload);
      if (!parsedTemplates.success) {
        res.status(400).json({
          success: false,
          message: parsedTemplates.error.issues[0]?.message || 'Invalid document templates',
        });
        return;
      }
      documentTemplates = parsedTemplates.data.templates;
    }

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();

      const updated = await client.query<{ fn_upsert_system_settings_section: Record<string, unknown> }>(
        `SELECT public.fn_upsert_system_settings_section($1::uuid, $2::text, $3::jsonb, $4::uuid) AS fn_upsert_system_settings_section`,
        [
          instituteId,
          sectionParam,
          JSON.stringify(isDocumentTemplatesSection ? documentTemplates : payload),
          staffId,
        ],
      );

      res.status(200).json({
        success: true,
        message: 'Configuration saved successfully.',
        data: updated.rows[0]?.fn_upsert_system_settings_section ?? null,
      });
    } catch (error: unknown) {
      logger.error({ error, instituteId, section: sectionParam }, 'Failed to update settings section');
      res.status(500).json({ success: false, message: 'Unable to save settings section' });
    } finally {
      client?.release();
    }
  },

  createHoliday: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getAuthContext(req);
    if (!instituteId) {
      res.status(401).json({ success: false, message: 'A valid institution session is required' });
      return;
    }
    if (!isUnrestrictedAdmin(req)) {
      res.status(403).json({ success: false, message: 'Permission denied: only unrestricted admins can manage holidays.' });
      return;
    }
    const parsed = holidaySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, message: parsed.error.issues[0]?.message || 'Invalid holiday data' });
      return;
    }
    const { title, holiday_date, end_date, holiday_type, applies_to, description } = parsed.data;
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const inserted = await client.query<{ fn_upsert_holiday: Record<string, unknown> }>(
        `SELECT public.fn_upsert_holiday($1::uuid, NULL::uuid, $2, $3::date, $4::date, $5, $6, $7) AS fn_upsert_holiday`,
        [instituteId, title, holiday_date, end_date || null, holiday_type, applies_to, description || ''],
      );
      res.status(201).json({ success: true, data: inserted.rows[0]?.fn_upsert_holiday ?? null, message: 'Holiday added.' });
    } catch (error: unknown) {
      logger.error({ error, instituteId }, 'Failed to create holiday');
      res.status(500).json({ success: false, message: 'Unable to create holiday' });
    } finally {
      client?.release();
    }
  },

  updateHoliday: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getAuthContext(req);
    if (!instituteId) {
      res.status(401).json({ success: false, message: 'A valid institution session is required' });
      return;
    }
    if (!isUnrestrictedAdmin(req)) {
      res.status(403).json({ success: false, message: 'Permission denied: only unrestricted admins can manage holidays.' });
      return;
    }
    const parsedId = uuidSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      res.status(400).json({ success: false, message: 'Invalid holiday ID' });
      return;
    }
    const parsed = holidaySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, message: parsed.error.issues[0]?.message || 'Invalid holiday data' });
      return;
    }
    const { title, holiday_date, end_date, holiday_type, applies_to, description } = parsed.data;
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const updated = await client.query<{ fn_upsert_holiday: Record<string, unknown> | null }>(
        `SELECT public.fn_upsert_holiday($1::uuid, $2::uuid, $3, $4::date, $5::date, $6, $7, $8) AS fn_upsert_holiday`,
        [instituteId, parsedId.data, title, holiday_date, end_date || null, holiday_type, applies_to, description || ''],
      );
      const row = updated.rows[0]?.fn_upsert_holiday;
      if (!row) {
        res.status(404).json({ success: false, message: 'Holiday not found' });
        return;
      }
      res.status(200).json({ success: true, data: row, message: 'Holiday updated.' });
    } catch (error: unknown) {
      logger.error({ error, instituteId }, 'Failed to update holiday');
      res.status(500).json({ success: false, message: 'Unable to update holiday' });
    } finally {
      client?.release();
    }
  },

  deleteHoliday: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getAuthContext(req);
    if (!instituteId) {
      res.status(401).json({ success: false, message: 'A valid institution session is required' });
      return;
    }
    if (!isUnrestrictedAdmin(req)) {
      res.status(403).json({ success: false, message: 'Permission denied: only unrestricted admins can manage holidays.' });
      return;
    }
    const parsedId = uuidSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      res.status(400).json({ success: false, message: 'Invalid holiday ID' });
      return;
    }
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const deleted = await client.query<{ fn_delete_holiday: boolean }>(
        `SELECT public.fn_delete_holiday($1::uuid, $2::uuid) AS fn_delete_holiday`,
        [instituteId, parsedId.data],
      );
      if (!deleted.rows[0]?.fn_delete_holiday) {
        res.status(404).json({ success: false, message: 'Holiday not found' });
        return;
      }
      res.status(200).json({ success: true, message: 'Holiday deleted.' });
    } catch (error: unknown) {
      logger.error({ error, instituteId }, 'Failed to delete holiday');
      res.status(500).json({ success: false, message: 'Unable to delete holiday' });
    } finally {
      client?.release();
    }
  },

  createDocumentRequirement: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getAuthContext(req);
    if (!instituteId) {
      res.status(401).json({ success: false, message: 'A valid institution session is required' });
      return;
    }
    if (!isUnrestrictedAdmin(req)) {
      res.status(403).json({ success: false, message: 'Permission denied: only unrestricted admins can manage document requirements.' });
      return;
    }
    const parsed = documentRequirementSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, message: parsed.error.issues[0]?.message || 'Invalid document rule' });
      return;
    }
    const { name, course_id, applies_to, is_mandatory, allowed_types, max_size_mb, sort_order } = parsed.data;
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const inserted = await client.query<{ fn_upsert_document_requirement: Record<string, unknown> }>(
        `SELECT public.fn_upsert_document_requirement($1::uuid, NULL::uuid, $2::uuid, $3, $4, $5, $6::text[], $7, $8) AS fn_upsert_document_requirement`,
        [
          instituteId,
          applies_to === 'staff' ? null : course_id || null,
          applies_to,
          name,
          is_mandatory,
          allowed_types,
          max_size_mb,
          sort_order,
        ],
      );
      res.status(201).json({ success: true, data: inserted.rows[0]?.fn_upsert_document_requirement ?? null, message: 'Document requirement added.' });
    } catch (error: unknown) {
      logger.error({ error, instituteId }, 'Failed to create document requirement');
      res.status(500).json({ success: false, message: 'Unable to add document requirement' });
    } finally {
      client?.release();
    }
  },

  updateDocumentRequirement: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getAuthContext(req);
    if (!instituteId) {
      res.status(401).json({ success: false, message: 'A valid institution session is required' });
      return;
    }
    if (!isUnrestrictedAdmin(req)) {
      res.status(403).json({ success: false, message: 'Permission denied: only unrestricted admins can manage document requirements.' });
      return;
    }
    const parsedId = uuidSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      res.status(400).json({ success: false, message: 'Invalid document requirement ID' });
      return;
    }
    const parsed = documentRequirementSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, message: parsed.error.issues[0]?.message || 'Invalid document rule' });
      return;
    }
    const { name, course_id, applies_to, is_mandatory, allowed_types, max_size_mb, sort_order } = parsed.data;
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const updated = await client.query<{ fn_upsert_document_requirement: Record<string, unknown> | null }>(
        `SELECT public.fn_upsert_document_requirement($1::uuid, $2::uuid, $3::uuid, $4, $5, $6, $7::text[], $8, $9) AS fn_upsert_document_requirement`,
        [
          instituteId,
          parsedId.data,
          applies_to === 'staff' ? null : course_id || null,
          applies_to,
          name,
          is_mandatory,
          allowed_types,
          max_size_mb,
          sort_order,
        ],
      );
      const row = updated.rows[0]?.fn_upsert_document_requirement;
      if (!row) {
        res.status(404).json({ success: false, message: 'Document requirement not found' });
        return;
      }
      res.status(200).json({ success: true, data: row, message: 'Document requirement updated.' });
    } catch (error: unknown) {
      logger.error({ error, instituteId }, 'Failed to update document requirement');
      res.status(500).json({ success: false, message: 'Unable to update document requirement' });
    } finally {
      client?.release();
    }
  },

  deleteDocumentRequirement: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getAuthContext(req);
    if (!instituteId) {
      res.status(401).json({ success: false, message: 'A valid institution session is required' });
      return;
    }
    if (!isUnrestrictedAdmin(req)) {
      res.status(403).json({ success: false, message: 'Permission denied: only unrestricted admins can manage document requirements.' });
      return;
    }
    const parsedId = uuidSchema.safeParse(req.params.id);
    if (!parsedId.success) {
      res.status(400).json({ success: false, message: 'Invalid document requirement ID' });
      return;
    }
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const deleted = await client.query<{ fn_delete_document_requirement: boolean }>(
        `SELECT public.fn_delete_document_requirement($1::uuid, $2::uuid) AS fn_delete_document_requirement`,
        [instituteId, parsedId.data],
      );
      if (!deleted.rows[0]?.fn_delete_document_requirement) {
        res.status(404).json({ success: false, message: 'Document requirement not found' });
        return;
      }
      res.status(200).json({ success: true, message: 'Document requirement deleted.' });
    } catch (error: unknown) {
      logger.error({ error, instituteId }, 'Failed to delete document requirement');
      res.status(500).json({ success: false, message: 'Unable to delete document requirement' });
    } finally {
      client?.release();
    }
  },

  exportData: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getAuthContext(req);
    if (!instituteId) {
      res.status(401).json({ success: false, message: 'A valid institution session is required' });
      return;
    }
    const entity = typeof req.query.entity === 'string' ? req.query.entity.toLowerCase() : 'all';
    const scope = getUserScope(req);
    const singleEntities = new Set(['students', 'admissions', 'enquiries', 'payments', 'courses', 'holidays']);
    if (!singleEntities.has(entity) && (scope.isBranchRestricted || scope.isCourseRestricted || scope.isBatchRestricted)) {
      res.status(403).json({
        success: false,
        message: 'Full institute backup export requires unrestricted branch, course, and batch access.',
      });
      return;
    }

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      const result = await client.query<{ fn_export_institute_data: unknown }>(
        `SELECT public.fn_export_institute_data(
           $1::uuid,
           $2::text,
           $3::boolean,
           $4::uuid[],
           $5::boolean,
           $6::uuid[],
           $7::boolean,
           $8::uuid[]
         ) AS fn_export_institute_data`,
        [
          instituteId,
          entity,
          scope.isBranchRestricted,
          scope.branchIds,
          scope.isCourseRestricted,
          scope.courseIds,
          scope.isBatchRestricted,
          scope.batchIds,
        ],
      );
      res.status(200).json({ success: true, data: result.rows[0]?.fn_export_institute_data ?? [] });
    } catch (error: unknown) {
      logger.error({ error, instituteId, entity }, 'Failed to export institute data');
      res.status(500).json({ success: false, message: 'Unable to export data' });
    } finally {
      client?.release();
    }
  },

  importHolidays: async (req: Request, res: Response): Promise<void> => {
    const { instituteId } = getAuthContext(req);
    if (!instituteId) {
      res.status(401).json({ success: false, message: 'A valid institution session is required' });
      return;
    }
    if (!isUnrestrictedAdmin(req)) {
      res.status(403).json({ success: false, message: 'Permission denied: only unrestricted admins can import holidays.' });
      return;
    }
    const parsed = bulkHolidayImportSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, message: parsed.error.issues[0]?.message || 'Invalid holiday import payload' });
      return;
    }

    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const result = await client.query<{ fn_import_holidays: number }>(
        `SELECT public.fn_import_holidays($1::uuid, $2::jsonb) AS fn_import_holidays`,
        [instituteId, JSON.stringify(parsed.data.rows)],
      );
      await client.query('COMMIT');
      const count = result.rows[0]?.fn_import_holidays ?? 0;
      res.status(201).json({ success: true, message: `Imported ${count} holiday(s).`, data: { imported_count: count } });
    } catch (error: unknown) {
      await client?.query('ROLLBACK').catch(() => undefined);
      logger.error({ error, instituteId }, 'Failed to import holidays');
      res.status(500).json({ success: false, message: 'Unable to import holidays' });
    } finally {
      client?.release();
    }
  },
};

export default systemSettingsService;
