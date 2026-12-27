export type InstituteConfig = {
    academic_year: {
        current_year: string;
        start_date: string;
        end_date: string;
        auto_roll_no_prefix: string;
        allow_backdated_admissions: boolean;
    };
    financial_year: {
        label: string;
        start_month: string;
        end_month: string;
        currency: string;
        tax_gst_number: string;
        default_tax_percent: number;
    };
    class_course_settings: {
        default_duration_unit: string;
        max_batch_capacity: number;
        allow_waitlist: boolean;
        default_study_mode: string;
        enable_multi_course_enrollment: boolean;
        auto_promote_students: boolean;
    };
    attendance_settings: {
        marking_mode: 'daily' | 'session' | 'subject';
        min_attendance_percent: number;
        late_grace_minutes: number;
        notify_parents_on_absent: boolean;
        allow_past_edit_days: number;
    };
    fee_settings: {
        allow_installments: boolean;
        default_installment_count: number;
        late_fee_enabled: boolean;
        late_fee_amount: number;
        late_fee_grace_days: number;
        receipt_prefix: string;
        auto_receipt_on_payment: boolean;
        installment_frequencies: Array<{
            code: string;
            label: string;
            interval_months: number;
            enabled: boolean;
        }>;
    };
    payment_method_settings: {
        enabled_methods: string[];
        bank_name: string;
        account_name: string;
        account_number: string;
        ifsc_code: string;
        upi_id: string;
    };
    id_card_templates: Record<string, unknown>;
    receipt_template: Record<string, unknown>;
    certificate_templates: Record<string, unknown>;
    document_templates: Array<{
        template_key: string;
        name: string;
        category: 'id_card' | 'receipt' | 'certificate';
        title: string;
        body_html: string;
        accent_color?: string;
        signatory?: string;
        enabled: boolean;
    }>;
    admission_form_settings: {
        require_parent_details: boolean;
        require_previous_academics: boolean;
        require_documents: boolean;
        require_declaration: boolean;
        declaration_text: string;
        application_no_prefix: string;
        portal_online_admission_enabled: boolean;
    };
    backup_settings: {
        auto_backup_frequency: string;
        retention_days: number;
        include_documents_metadata: boolean;
        last_backup_at: string | null;
    };
    system_wide_settings: {
        timezone: string;
        date_format: string;
        language: string;
        maintenance_mode: boolean;
        enable_student_portal: boolean;
        enable_email_notifications: boolean;
        session_timeout_minutes: number;
    };
};
//# sourceMappingURL=instituteConfigInterface.d.ts.map