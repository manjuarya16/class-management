import { z } from 'zod';
export declare const paymentGatewaySchema: z.ZodObject<{
    key_id: z.ZodString;
    key_secret: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    webhook_secret: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    is_active: z.ZodDefault<z.ZodBoolean>;
}, z.core.$strip>;
export declare const holidaySchema: z.ZodObject<{
    title: z.ZodString;
    holiday_date: z.ZodString;
    end_date: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    holiday_type: z.ZodDefault<z.ZodOptional<z.ZodEnum<{
        other: "other";
        public: "public";
        academic: "academic";
        festival: "festival";
        exam_break: "exam_break";
    }>>>;
    applies_to: z.ZodDefault<z.ZodOptional<z.ZodEnum<{
        students: "students";
        all: "all";
        staff: "staff";
    }>>>;
    description: z.ZodOptional<z.ZodNullable<z.ZodString>>;
}, z.core.$strip>;
export declare const documentRequirementSchema: z.ZodObject<{
    course_id: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    applies_to: z.ZodDefault<z.ZodOptional<z.ZodEnum<{
        staff: "staff";
        admission: "admission";
    }>>>;
    name: z.ZodString;
    is_mandatory: z.ZodDefault<z.ZodOptional<z.ZodBoolean>>;
    allowed_types: z.ZodDefault<z.ZodOptional<z.ZodArray<z.ZodString>>>;
    max_size_mb: z.ZodDefault<z.ZodOptional<z.ZodCoercedNumber<unknown>>>;
    sort_order: z.ZodDefault<z.ZodOptional<z.ZodCoercedNumber<unknown>>>;
}, z.core.$strip>;
export declare const smtpSettingsSchema: z.ZodObject<{
    host: z.ZodString;
    port: z.ZodCoercedNumber<unknown>;
    username: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    password: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    from_name: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    from_email: z.ZodString;
    use_ssl: z.ZodDefault<z.ZodOptional<z.ZodBoolean>>;
    enabled: z.ZodDefault<z.ZodOptional<z.ZodBoolean>>;
}, z.core.$strip>;
export declare const emailTemplateItemSchema: z.ZodObject<{
    template_key: z.ZodString;
    name: z.ZodString;
    subject: z.ZodString;
    body: z.ZodString;
    enabled: z.ZodDefault<z.ZodOptional<z.ZodBoolean>>;
}, z.core.$strip>;
export declare const emailTemplatesPayloadSchema: z.ZodObject<{
    templates: z.ZodArray<z.ZodObject<{
        template_key: z.ZodString;
        name: z.ZodString;
        subject: z.ZodString;
        body: z.ZodString;
        enabled: z.ZodDefault<z.ZodOptional<z.ZodBoolean>>;
    }, z.core.$strip>>;
}, z.core.$strip>;
export declare const bulkHolidayImportSchema: z.ZodObject<{
    rows: z.ZodArray<z.ZodObject<{
        title: z.ZodString;
        holiday_date: z.ZodString;
        end_date: z.ZodOptional<z.ZodNullable<z.ZodString>>;
        holiday_type: z.ZodDefault<z.ZodOptional<z.ZodEnum<{
            other: "other";
            public: "public";
            academic: "academic";
            festival: "festival";
            exam_break: "exam_break";
        }>>>;
        applies_to: z.ZodDefault<z.ZodOptional<z.ZodEnum<{
            students: "students";
            all: "all";
            staff: "staff";
        }>>>;
        description: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    }, z.core.$strip>>;
}, z.core.$strip>;
export declare const settingsSectionSchema: z.ZodEnum<{
    academic_year: "academic_year";
    financial_year: "financial_year";
    class_course_settings: "class_course_settings";
    attendance_settings: "attendance_settings";
    fee_settings: "fee_settings";
    payment_method_settings: "payment_method_settings";
    id_card_templates: "id_card_templates";
    receipt_template: "receipt_template";
    certificate_templates: "certificate_templates";
    document_templates: "document_templates";
    admission_form_settings: "admission_form_settings";
    backup_settings: "backup_settings";
    system_wide_settings: "system_wide_settings";
}>;
export type PaymentGatewayInput = z.infer<typeof paymentGatewaySchema>;
export type HolidayInput = z.infer<typeof holidaySchema>;
export type DocumentRequirementInput = z.infer<typeof documentRequirementSchema>;
export type SmtpSettingsInput = z.infer<typeof smtpSettingsSchema>;
export type EmailTemplatesPayloadInput = z.infer<typeof emailTemplatesPayloadSchema>;
export type BulkHolidayImportInput = z.infer<typeof bulkHolidayImportSchema>;
export type SettingsSection = z.infer<typeof settingsSectionSchema>;
//# sourceMappingURL=settingsSchema.d.ts.map