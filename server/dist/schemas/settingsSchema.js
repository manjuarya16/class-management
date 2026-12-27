"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.settingsSectionSchema = exports.bulkHolidayImportSchema = exports.emailTemplatesPayloadSchema = exports.emailTemplateItemSchema = exports.smtpSettingsSchema = exports.documentRequirementSchema = exports.holidaySchema = exports.paymentGatewaySchema = void 0;
const zod_1 = require("zod");
exports.paymentGatewaySchema = zod_1.z.object({
    key_id: zod_1.z.string().trim().min(3, 'Key ID must be at least 3 characters').max(255),
    key_secret: zod_1.z.string().optional().default(''),
    webhook_secret: zod_1.z.string().optional().default(''),
    is_active: zod_1.z.boolean().default(true),
});
exports.holidaySchema = zod_1.z.object({
    title: zod_1.z.string().trim().min(1, 'Holiday title is required').max(200),
    holiday_date: zod_1.z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid holiday date (YYYY-MM-DD) is required'),
    end_date: zod_1.z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .nullable()
        .optional(),
    holiday_type: zod_1.z
        .enum(['public', 'academic', 'festival', 'exam_break', 'other'])
        .optional()
        .default('academic'),
    applies_to: zod_1.z.enum(['all', 'students', 'staff']).optional().default('all'),
    description: zod_1.z.string().trim().max(500).nullable().optional(),
});
exports.documentRequirementSchema = zod_1.z.object({
    course_id: zod_1.z.string().uuid().nullable().optional(),
    applies_to: zod_1.z.enum(['admission', 'staff']).optional().default('admission'),
    name: zod_1.z.string().trim().min(1, 'Document name is required').max(200),
    is_mandatory: zod_1.z.boolean().optional().default(true),
    allowed_types: zod_1.z.array(zod_1.z.string().trim().min(1)).optional().default(['pdf', 'jpg', 'jpeg', 'png']),
    max_size_mb: zod_1.z.coerce.number().int().min(1).max(50).optional().default(5),
    sort_order: zod_1.z.coerce.number().int().min(0).max(9999).optional().default(0),
});
exports.smtpSettingsSchema = zod_1.z.object({
    host: zod_1.z.string().trim().min(1, 'SMTP host is required').max(255),
    port: zod_1.z.coerce.number().int().min(1).max(65535),
    username: zod_1.z.string().trim().max(255).optional().default(''),
    password: zod_1.z.string().optional().default(''),
    from_name: zod_1.z.string().trim().max(255).optional().default('Class Management System'),
    from_email: zod_1.z.string().trim().email('Valid From Email is required').max(255),
    use_ssl: zod_1.z.boolean().optional().default(false),
    enabled: zod_1.z.boolean().optional().default(false),
});
exports.emailTemplateItemSchema = zod_1.z.object({
    template_key: zod_1.z.string().trim().min(1).max(120),
    name: zod_1.z.string().trim().min(1).max(200),
    subject: zod_1.z.string().trim().max(500),
    body: zod_1.z.string(),
    enabled: zod_1.z.boolean().optional().default(true),
});
exports.emailTemplatesPayloadSchema = zod_1.z.object({
    templates: zod_1.z.array(exports.emailTemplateItemSchema).max(100),
});
exports.bulkHolidayImportSchema = zod_1.z.object({
    rows: zod_1.z.array(exports.holidaySchema).min(1).max(300),
});
exports.settingsSectionSchema = zod_1.z.enum([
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
//# sourceMappingURL=settingsSchema.js.map