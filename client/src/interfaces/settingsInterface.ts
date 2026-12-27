export interface PaymentGatewayConfig {
  id?: string;
  provider: 'razorpay';
  key_id: string;
  key_secret?: string;
  webhook_secret?: string;
  is_active: boolean;
  has_secret: boolean;
  has_webhook_secret: boolean;
  environment: 'test' | 'live';
}

export interface SaveGatewayPayload {
  key_id: string;
  key_secret?: string;
  webhook_secret?: string;
  is_active: boolean;
}

export interface SMTPSettings {
  host: string;
  port: number;
  username: string;
  password: string;
  from_name: string;
  from_email: string;
  use_ssl: boolean;
  enabled: boolean;
}

export interface EmailTemplate {
  template_key: string;
  name: string;
  subject: string;
  body: string;
  enabled: boolean;
}

export interface HolidayRecord {
  id: string;
  title: string;
  holiday_date: string;
  end_date?: string | null;
  holiday_type: 'public' | 'academic' | 'festival' | 'exam_break' | 'other';
  applies_to: 'all' | 'students' | 'staff';
  description?: string | null;
}

export interface DocumentTemplateItem {
  template_key: string;
  name: string;
  category: 'id_card' | 'receipt' | 'certificate';
  title: string;
  body_html: string;
  accent_color?: string;
  signatory?: string;
  enabled: boolean;
}

export interface DocumentRequirementRecord {
  id: string;
  course_id?: string | null;
  course_name?: string | null;
  course_code?: string | null;
  applies_to?: 'admission' | 'staff';
  name: string;
  is_mandatory: boolean;
  allowed_types: string[];
  max_size_mb: number;
  sort_order: number;
}

export interface InstituteSystemSettingsPayload {
  settings: {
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
      installment_frequencies?: Array<{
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
    id_card_templates: {
      student_template: {
        header_color: string;
        show_photo: boolean;
        show_blood_group: boolean;
        show_guardian_phone: boolean;
        footer_note: string;
      };
      staff_template: {
        header_color: string;
        show_designation: boolean;
        show_department: boolean;
        show_blood_group: boolean;
        footer_note: string;
      };
    };
    receipt_template: {
      header_title: string;
      show_logo: boolean;
      show_gst: boolean;
      authorized_signatory: string;
      terms_note: string;
      footer_note: string;
    };
    certificate_templates: {
      bonafide: { title: string; body_template: string; signatory: string };
      transfer: { title: string; body_template: string; signatory: string };
      completion: { title: string; body_template: string; signatory: string };
    };
    document_templates?: DocumentTemplateItem[];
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
      auto_backup_frequency: 'daily' | 'weekly' | 'monthly' | 'manual';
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
  institute_profile: {
    id: string;
    slug: string;
    name: string;
    institute_type: string;
    logo_url?: string | null;
    email?: string | null;
    phone?: string | null;
    website?: string | null;
    established_year?: number | null;
    registration_no?: string | null;
    settings?: Record<string, unknown>;
    status: string;
  } | null;
  payment_gateway: {
    provider: string;
    is_active: boolean;
    key_id?: string;
  };
  holidays: HolidayRecord[];
  document_requirements: DocumentRequirementRecord[];
  next_numbers?: {
    admission_no: string;
    roll_number: string;
  };
}

export interface SettingsState {
  systemSettings: InstituteSystemSettingsPayload | null;
  paymentGateway: PaymentGatewayConfig | null;
  smtpSettings: SMTPSettings | null;
  smtpHasPassword: boolean;
  emailTemplates: EmailTemplate[];
  loading: boolean;
  saving: boolean;
  error: string | null;
  fetchSystemSettings: () => Promise<InstituteSystemSettingsPayload>;
  saveSettingsSection: (section: string, payload: unknown) => Promise<InstituteSystemSettingsPayload['settings']>;
  createHoliday: (payload: Omit<HolidayRecord, 'id'>) => Promise<HolidayRecord>;
  updateHoliday: (id: string, payload: Omit<HolidayRecord, 'id'>) => Promise<HolidayRecord>;
  deleteHoliday: (id: string) => Promise<void>;
  createDocumentRequirement: (
    payload: Omit<DocumentRequirementRecord, 'id' | 'course_name' | 'course_code'>,
  ) => Promise<DocumentRequirementRecord>;
  updateDocumentRequirement: (
    id: string,
    payload: Omit<DocumentRequirementRecord, 'id' | 'course_name' | 'course_code'>,
  ) => Promise<DocumentRequirementRecord>;
  deleteDocumentRequirement: (id: string) => Promise<void>;
  exportInstituteData: (scope: 'all' | 'students' | 'admissions' | 'enquiries' | 'payments' | 'courses' | 'holidays') => Promise<Record<string, unknown>>;
  importHolidaysBulk: (rows: Array<Omit<HolidayRecord, 'id'>>) => Promise<{ imported_count: number }>;
  fetchPaymentGatewayConfig: () => Promise<PaymentGatewayConfig>;
  savePaymentGatewayConfig: (payload: SaveGatewayPayload) => Promise<{ success: boolean; message: string }>;
  testPaymentGatewayConnection: (payload?: { key_id?: string; key_secret?: string }) => Promise<{ success: boolean; message: string }>;
  fetchSMTPSettings: () => Promise<{ settings: SMTPSettings; hasPassword: boolean }>;
  saveSMTPSettings: (settings: SMTPSettings) => Promise<void>;
  testSMTPSettings: (settings: SMTPSettings, recipient: string) => Promise<string>;
  fetchEmailTemplates: () => Promise<EmailTemplate[]>;
  saveEmailTemplates: (templates: EmailTemplate[]) => Promise<void>;
  deleteEmailTemplate: (templateKey: string) => Promise<void>;
}
