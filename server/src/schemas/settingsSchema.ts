import { z } from 'zod';

export const paymentGatewaySchema = z.object({
  key_id: z.string().trim().min(3, 'Key ID must be at least 3 characters').max(255),
  key_secret: z.string().max(1024).optional().default(''),
  webhook_secret: z.string().max(1024).optional().default(''),
  is_active: z.boolean().default(true),
});

export const holidaySchema = z
  .object({
    title: z.string().trim().min(1, 'Holiday title is required').max(200),
    holiday_date: z.iso.date('Valid holiday date (YYYY-MM-DD) is required'),
    end_date: z.iso.date().nullable().optional(),
    holiday_type: z
      .enum(['public', 'academic', 'festival', 'exam_break', 'other'])
      .optional()
      .default('academic'),
    applies_to: z.enum(['all', 'students', 'staff']).optional().default('all'),
    description: z.string().trim().max(500).nullable().optional(),
  })
  .refine((holiday) => !holiday.end_date || holiday.end_date >= holiday.holiday_date, {
    message: 'Holiday end date cannot be before its start date.',
    path: ['end_date'],
  });

export const documentRequirementSchema = z.object({
  course_id: z.string().uuid().nullable().optional(),
  applies_to: z.enum(['admission', 'staff']).optional().default('admission'),
  name: z.string().trim().min(1, 'Document name is required').max(200),
  is_mandatory: z.boolean().optional().default(true),
  allowed_types: z.array(z.string().trim().min(1).max(50)).max(20).optional().default(['pdf', 'jpg', 'jpeg', 'png']),
  max_size_mb: z.coerce.number().int().min(1).max(50).optional().default(5),
  sort_order: z.coerce.number().int().min(0).max(9999).optional().default(0),
});

export const smtpSettingsSchema = z.object({
  host: z.string().trim().min(1, 'SMTP host is required').max(255),
  port: z.coerce.number().int().min(1).max(65535),
  username: z.string().trim().max(255).optional().default(''),
  password: z.string().max(1024).optional().default(''),
  from_name: z.string().trim().max(255).optional().default('Class Management System'),
  from_email: z.string().trim().email('Valid From Email is required').max(255),
  use_ssl: z.boolean().optional().default(false),
  enabled: z.boolean().optional().default(false),
});

export const emailTemplateItemSchema = z.object({
  template_key: z.string().trim().min(1).max(120),
  name: z.string().trim().min(1).max(200),
  subject: z.string().trim().max(500),
  body: z.string().max(100_000),
  enabled: z.boolean().optional().default(true),
});

export const emailTemplatesPayloadSchema = z.object({
  templates: z.array(emailTemplateItemSchema).max(100),
});

export const documentTemplateItemSchema = z.object({
  template_key: z.string().trim().min(1).max(120),
  name: z.string().trim().min(1).max(200),
  category: z.enum(['id_card', 'receipt', 'certificate']),
  title: z.string().trim().min(1).max(500),
  body_html: z.string().min(1).max(100_000),
  accent_color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  signatory: z.string().trim().max(150).optional(),
  enabled: z.boolean(),
});

export const documentTemplatesPayloadSchema = z.object({
  templates: z.array(documentTemplateItemSchema).max(100),
});

export const bulkHolidayImportSchema = z.object({
  rows: z.array(holidaySchema).min(1).max(300),
});

export const settingsSectionSchema = z.enum([
  'academic_year',
  'financial_year',
  'class_course_settings',
  'attendance_settings',
  'fee_settings',
  'payment_method_settings',
  'id_card_templates',
  'receipt_template',
  'certificate_templates',
  'document_templates',
  'admission_form_settings',
  'backup_settings',
  'system_wide_settings',
]);

export type PaymentGatewayInput = z.infer<typeof paymentGatewaySchema>;
export type HolidayInput = z.infer<typeof holidaySchema>;
export type DocumentRequirementInput = z.infer<typeof documentRequirementSchema>;
export type SmtpSettingsInput = z.infer<typeof smtpSettingsSchema>;
export type EmailTemplatesPayloadInput = z.infer<typeof emailTemplatesPayloadSchema>;
export type BulkHolidayImportInput = z.infer<typeof bulkHolidayImportSchema>;
export type SettingsSection = z.infer<typeof settingsSectionSchema>;
