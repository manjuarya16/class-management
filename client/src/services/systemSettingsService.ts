import { API } from '@/config';
import axios from 'axios';

export type HolidayRecord = {
  id: string;
  title: string;
  holiday_date: string;
  end_date?: string | null;
  holiday_type: 'public' | 'academic' | 'festival' | 'exam_break' | 'other';
  applies_to: 'all' | 'students' | 'staff';
  description?: string | null;
};

export type DocumentTemplateItem = {
  template_key: string;
  name: string;
  category: 'id_card' | 'receipt' | 'certificate';
  title: string;
  body_html: string;
  accent_color?: string;
  signatory?: string;
  enabled: boolean;
};

export type DocumentRequirementRecord = {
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
};

export type InstituteSystemSettingsPayload = {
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
};

export const normalizeNumberPrefix = (prefix: string | null | undefined, fallback: string): string => {
  const trimmed = (prefix ?? '').trim() || fallback;
  return /[-_/]$/.test(trimmed) ? trimmed : `${trimmed}-`;
};

export const generatePrefixedNumber = (
  prefix: string | null | undefined,
  fallback: string,
  year = new Date().getFullYear(),
): string => `${normalizeNumberPrefix(prefix, fallback)}${year}-${Math.floor(1000 + Math.random() * 9000)}`;

const extractError = (err: unknown, fallback: string) => {
  if (axios.isAxiosError<{ message?: string }>(err)) {
    return new Error(err.response?.data?.message || err.message || fallback);
  }
  return err instanceof Error ? err : new Error(fallback);
};

export const getSystemSettings = async (): Promise<InstituteSystemSettingsPayload> => {
  try {
    const res = await API.get<{ success: boolean; data: InstituteSystemSettingsPayload; message?: string }>('/system-settings');
    if (!res.data.success) throw new Error(res.data.message || 'Unable to load system settings');
    return res.data.data;
  } catch (err) {
    throw extractError(err, 'Unable to load system settings');
  }
};

export const saveSettingsSection = async (
  section: keyof InstituteSystemSettingsPayload['settings'],
  payload: Record<string, unknown>,
): Promise<void> => {
  try {
    const res = await API.put<{ success: boolean; message?: string }>(`/system-settings/${section}`, payload);
    if (!res.data.success) throw new Error(res.data.message || 'Unable to save settings');
  } catch (err) {
    throw extractError(err, 'Unable to save settings');
  }
};

export const createHoliday = async (payload: Omit<HolidayRecord, 'id'>): Promise<HolidayRecord> => {
  try {
    const res = await API.post<{ success: boolean; data: HolidayRecord; message?: string }>('/system-settings/holidays', payload);
    if (!res.data.success) throw new Error(res.data.message || 'Unable to add holiday');
    return res.data.data;
  } catch (err) {
    throw extractError(err, 'Unable to add holiday');
  }
};

export const updateHoliday = async (id: string, payload: Omit<HolidayRecord, 'id'>): Promise<HolidayRecord> => {
  try {
    const res = await API.put<{ success: boolean; data: HolidayRecord; message?: string }>(`/system-settings/holidays/${encodeURIComponent(id)}`, payload);
    if (!res.data.success) throw new Error(res.data.message || 'Unable to update holiday');
    return res.data.data;
  } catch (err) {
    throw extractError(err, 'Unable to update holiday');
  }
};

export const deleteHoliday = async (id: string): Promise<void> => {
  try {
    const res = await API.delete<{ success: boolean; message?: string }>(`/system-settings/holidays/${encodeURIComponent(id)}`);
    if (!res.data.success) throw new Error(res.data.message || 'Unable to delete holiday');
  } catch (err) {
    throw extractError(err, 'Unable to delete holiday');
  }
};

export const createDocumentRequirement = async (
  payload: Omit<DocumentRequirementRecord, 'id' | 'course_name' | 'course_code'>,
): Promise<DocumentRequirementRecord> => {
  try {
    const res = await API.post<{ success: boolean; data: DocumentRequirementRecord; message?: string }>(
      '/system-settings/document-requirements',
      payload,
    );
    if (!res.data.success) throw new Error(res.data.message || 'Unable to create document requirement');
    return res.data.data;
  } catch (err) {
    throw extractError(err, 'Unable to create document requirement');
  }
};

export const updateDocumentRequirement = async (
  id: string,
  payload: Omit<DocumentRequirementRecord, 'id' | 'course_name' | 'course_code'>,
): Promise<DocumentRequirementRecord> => {
  try {
    const res = await API.put<{ success: boolean; data: DocumentRequirementRecord; message?: string }>(
      `/system-settings/document-requirements/${encodeURIComponent(id)}`,
      payload,
    );
    if (!res.data.success) throw new Error(res.data.message || 'Unable to update document requirement');
    return res.data.data;
  } catch (err) {
    throw extractError(err, 'Unable to update document requirement');
  }
};

export const deleteDocumentRequirement = async (id: string): Promise<void> => {
  try {
    const res = await API.delete<{ success: boolean; message?: string }>(
      `/system-settings/document-requirements/${encodeURIComponent(id)}`,
    );
    if (!res.data.success) throw new Error(res.data.message || 'Unable to delete document requirement');
  } catch (err) {
    throw extractError(err, 'Unable to delete document requirement');
  }
};

export const exportInstituteData = async (
  entity: 'all' | 'students' | 'admissions' | 'enquiries' | 'payments' | 'courses' | 'holidays',
): Promise<unknown> => {
  try {
    const res = await API.get<{ success: boolean; data: unknown; message?: string }>('/system-settings/export', {
      params: { entity },
    });
    if (!res.data.success) throw new Error(res.data.message || 'Unable to export data');
    return res.data.data;
  } catch (err) {
    throw extractError(err, 'Unable to export data');
  }
};

export const importHolidaysBulk = async (rows: Array<Omit<HolidayRecord, 'id'>>): Promise<{ imported_count: number }> => {
  try {
    const res = await API.post<{ success: boolean; data: { imported_count: number }; message?: string }>(
      '/system-settings/import/holidays',
      { rows },
    );
    if (!res.data.success) throw new Error(res.data.message || 'Unable to import holidays');
    return res.data.data;
  } catch (err) {
    throw extractError(err, 'Unable to import holidays');
  }
};
