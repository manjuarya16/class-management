import { create } from 'zustand';
import axios from 'axios';
import { API } from '@/config';
import type {
  DocumentRequirementRecord,
  EmailTemplate,
  HolidayRecord,
  InstituteSystemSettingsPayload,
  PaymentGatewayConfig,
  SaveGatewayPayload,
  SettingsState,
  SMTPSettings,
} from '@/interfaces/settingsInterface';

export const emptyPaymentGatewayConfig = (): PaymentGatewayConfig => ({
  provider: 'razorpay',
  key_id: '',
  is_active: false,
  has_secret: false,
  has_webhook_secret: false,
  environment: 'test',
});

export const emptySMTPSettings = (): SMTPSettings => ({
  host: '',
  port: 587,
  username: '',
  password: '',
  from_name: 'Class Management System',
  from_email: '',
  use_ssl: false,
  enabled: false,
});

const extractSettingsError = (error: unknown, fallback: string): string => {
  if (axios.isAxiosError<{ message?: string }>(error)) {
    return error.response?.data?.message || error.message || fallback;
  }
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  return fallback;
};

export const useSettingsStore = create<SettingsState>((set) => ({
  systemSettings: null,
  paymentGateway: null,
  smtpSettings: null,
  smtpHasPassword: false,
  emailTemplates: [],
  loading: false,
  saving: false,
  error: null,

  fetchSystemSettings: async () => {
    try {
      set({ loading: true, error: null });
      const res = await API.get<{ success: boolean; data: InstituteSystemSettingsPayload; message?: string }>('/system-settings');
      if (!res.data?.success) throw new Error(res.data?.message || 'Unable to load system settings');
      set({ systemSettings: res.data.data });
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractSettingsError(error, 'Unable to load system settings');
      set({ error: msg });
      throw new Error(msg);
    } finally {
      set({ loading: false });
    }
  },

  saveSettingsSection: async (section: string, payload: unknown) => {
    try {
      set({ saving: true, error: null });
      const res = await API.put<{
        success: boolean;
        data: InstituteSystemSettingsPayload['settings'];
        message?: string;
      }>(`/system-settings/${encodeURIComponent(section)}`, payload);
      if (!res.data?.success) throw new Error(res.data?.message || 'Unable to save settings');
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractSettingsError(error, 'Unable to save settings');
      set({ error: msg });
      throw new Error(msg);
    } finally {
      set({ saving: false });
    }
  },

  createHoliday: async (payload: Omit<HolidayRecord, 'id'>) => {
    try {
      set({ saving: true, error: null });
      const res = await API.post<{ success: boolean; data: HolidayRecord; message?: string }>(
        '/system-settings/holidays',
        payload,
      );
      if (!res.data?.success) throw new Error(res.data?.message || 'Unable to create holiday');
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractSettingsError(error, 'Unable to create holiday');
      set({ error: msg });
      throw new Error(msg);
    } finally {
      set({ saving: false });
    }
  },

  updateHoliday: async (id: string, payload: Omit<HolidayRecord, 'id'>) => {
    try {
      set({ saving: true, error: null });
      const res = await API.put<{ success: boolean; data: HolidayRecord; message?: string }>(
        `/system-settings/holidays/${encodeURIComponent(id)}`,
        payload,
      );
      if (!res.data?.success) throw new Error(res.data?.message || 'Unable to update holiday');
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractSettingsError(error, 'Unable to update holiday');
      set({ error: msg });
      throw new Error(msg);
    } finally {
      set({ saving: false });
    }
  },

  deleteHoliday: async (id: string) => {
    try {
      set({ saving: true, error: null });
      const res = await API.delete<{ success: boolean; message?: string }>(
        `/system-settings/holidays/${encodeURIComponent(id)}`,
      );
      if (!res.data?.success) throw new Error(res.data?.message || 'Unable to delete holiday');
    } catch (error: unknown) {
      const msg = extractSettingsError(error, 'Unable to delete holiday');
      set({ error: msg });
      throw new Error(msg);
    } finally {
      set({ saving: false });
    }
  },

  createDocumentRequirement: async (payload) => {
    try {
      set({ saving: true, error: null });
      const res = await API.post<{ success: boolean; data: DocumentRequirementRecord; message?: string }>(
        '/system-settings/document-requirements',
        payload,
      );
      if (!res.data?.success) throw new Error(res.data?.message || 'Unable to add document requirement');
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractSettingsError(error, 'Unable to add document requirement');
      set({ error: msg });
      throw new Error(msg);
    } finally {
      set({ saving: false });
    }
  },

  updateDocumentRequirement: async (id, payload) => {
    try {
      set({ saving: true, error: null });
      const res = await API.put<{ success: boolean; data: DocumentRequirementRecord; message?: string }>(
        `/system-settings/document-requirements/${encodeURIComponent(id)}`,
        payload,
      );
      if (!res.data?.success) throw new Error(res.data?.message || 'Unable to update document requirement');
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractSettingsError(error, 'Unable to update document requirement');
      set({ error: msg });
      throw new Error(msg);
    } finally {
      set({ saving: false });
    }
  },

  deleteDocumentRequirement: async (id: string) => {
    try {
      set({ saving: true, error: null });
      const res = await API.delete<{ success: boolean; message?: string }>(
        `/system-settings/document-requirements/${encodeURIComponent(id)}`,
      );
      if (!res.data?.success) throw new Error(res.data?.message || 'Unable to delete document requirement');
    } catch (error: unknown) {
      const msg = extractSettingsError(error, 'Unable to delete document requirement');
      set({ error: msg });
      throw new Error(msg);
    } finally {
      set({ saving: false });
    }
  },

  exportInstituteData: async (scope) => {
    try {
      set({ loading: true, error: null });
      const res = await API.get<{ success: boolean; data: Record<string, unknown>; message?: string }>(
        '/system-settings/export',
        { params: { scope } },
      );
      if (!res.data?.success) throw new Error(res.data?.message || 'Unable to export institute data');
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractSettingsError(error, 'Unable to export institute data');
      set({ error: msg });
      throw new Error(msg);
    } finally {
      set({ loading: false });
    }
  },

  importHolidaysBulk: async (rows) => {
    try {
      set({ saving: true, error: null });
      const res = await API.post<{ success: boolean; data: { imported_count: number }; message?: string }>(
        '/system-settings/import/holidays',
        { rows },
      );
      if (!res.data?.success) throw new Error(res.data?.message || 'Unable to import holidays');
      return res.data.data;
    } catch (error: unknown) {
      const msg = extractSettingsError(error, 'Unable to import holidays');
      set({ error: msg });
      throw new Error(msg);
    } finally {
      set({ saving: false });
    }
  },

  fetchPaymentGatewayConfig: async () => {
    try {
      set({ loading: true, error: null });
      const response = await API.get<{ success: boolean; data: PaymentGatewayConfig; message?: string }>(
        '/payment-gateway',
      );
      if (!response.data?.success) {
        throw new Error(response.data?.message || 'Failed to load payment gateway settings');
      }
      set({ paymentGateway: response.data.data });
      return response.data.data;
    } catch (error: unknown) {
      const msg = extractSettingsError(error, 'Failed to load payment gateway settings');
      set({ error: msg });
      throw new Error(msg);
    } finally {
      set({ loading: false });
    }
  },

  savePaymentGatewayConfig: async (payload: SaveGatewayPayload) => {
    try {
      set({ saving: true, error: null });
      const response = await API.put<{ success: boolean; message: string }>('/payment-gateway', payload);
      if (!response.data?.success) {
        throw new Error(response.data?.message || 'Failed to save payment gateway settings');
      }
      return { success: true, message: response.data.message };
    } catch (error: unknown) {
      const msg = extractSettingsError(error, 'Failed to save payment gateway settings');
      set({ error: msg });
      throw new Error(msg);
    } finally {
      set({ saving: false });
    }
  },

  testPaymentGatewayConnection: async (payload?: { key_id?: string; key_secret?: string }) => {
    try {
      set({ saving: true, error: null });
      const response = await API.post<{ success: boolean; message: string }>(
        '/payment-gateway/test',
        payload || {},
      );
      if (!response.data?.success) {
        throw new Error(response.data?.message || 'Connection test failed');
      }
      return { success: true, message: response.data.message };
    } catch (error: unknown) {
      const msg = extractSettingsError(error, 'Connection test failed');
      set({ error: msg });
      throw new Error(msg);
    } finally {
      set({ saving: false });
    }
  },

  fetchSMTPSettings: async () => {
    try {
      set({ loading: true, error: null });
      const response = await API.get<{
        success: boolean;
        data?: (SMTPSettings & { has_password: boolean }) | null;
        message?: string;
      }>('/smtp-settings');
      if (!response.data?.success) throw new Error(response.data?.message || 'Unable to load SMTP settings');
      const data = response.data.data;
      const result = !data
        ? { settings: emptySMTPSettings(), hasPassword: false }
        : { settings: { ...data }, hasPassword: data.has_password };
      set({ smtpSettings: result.settings, smtpHasPassword: result.hasPassword });
      return result;
    } catch (error: unknown) {
      const msg = extractSettingsError(error, 'Unable to load SMTP settings');
      set({ error: msg });
      throw new Error(msg);
    } finally {
      set({ loading: false });
    }
  },

  saveSMTPSettings: async (settings: SMTPSettings) => {
    try {
      set({ saving: true, error: null });
      const response = await API.put<{ success: boolean; message?: string }>('/smtp-settings', settings);
      if (!response.data?.success) throw new Error(response.data?.message || 'Unable to save SMTP settings');
      set({ smtpSettings: settings });
    } catch (error: unknown) {
      const msg = extractSettingsError(error, 'Unable to save SMTP settings');
      set({ error: msg });
      throw new Error(msg);
    } finally {
      set({ saving: false });
    }
  },

  testSMTPSettings: async (settings: SMTPSettings, recipient: string) => {
    try {
      set({ saving: true, error: null });
      const response = await API.post<{ success: boolean; message?: string }>('/smtp-settings/test', {
        settings,
        recipient,
      });
      if (!response.data?.success) throw new Error(response.data?.message || 'SMTP test failed');
      return response.data.message || 'Test email sent';
    } catch (error: unknown) {
      const msg = extractSettingsError(error, 'SMTP test failed');
      set({ error: msg });
      throw new Error(msg);
    } finally {
      set({ saving: false });
    }
  },

  fetchEmailTemplates: async () => {
    try {
      set({ loading: true, error: null });
      const response = await API.get<{ success: boolean; data: EmailTemplate[]; message?: string }>(
        '/smtp-settings/templates',
      );
      if (!response.data?.success) throw new Error(response.data?.message || 'Unable to load email templates');
      set({ emailTemplates: response.data.data });
      return response.data.data;
    } catch (error: unknown) {
      const msg = extractSettingsError(error, 'Unable to load email templates');
      set({ error: msg });
      throw new Error(msg);
    } finally {
      set({ loading: false });
    }
  },

  saveEmailTemplates: async (templates: EmailTemplate[]) => {
    try {
      set({ saving: true, error: null });
      const response = await API.put<{ success: boolean; message?: string }>('/smtp-settings/templates', {
        templates,
      });
      if (!response.data?.success) throw new Error(response.data?.message || 'Unable to save email templates');
      set({ emailTemplates: templates });
    } catch (error: unknown) {
      const msg = extractSettingsError(error, 'Unable to save email templates');
      set({ error: msg });
      throw new Error(msg);
    } finally {
      set({ saving: false });
    }
  },

  deleteEmailTemplate: async (templateKey: string) => {
    try {
      set({ saving: true, error: null });
      const response = await API.delete<{ success: boolean; message?: string }>(
        `/smtp-settings/templates/${encodeURIComponent(templateKey)}`,
      );
      if (!response.data?.success) throw new Error(response.data?.message || 'Unable to delete email template');
    } catch (error: unknown) {
      const msg = extractSettingsError(error, 'Unable to delete email template');
      set({ error: msg });
      throw new Error(msg);
    } finally {
      set({ saving: false });
    }
  },
}));

export default useSettingsStore;
