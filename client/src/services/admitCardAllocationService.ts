import axios from 'axios';
import { API } from '@/config/axios.config';

export const ADMIT_CARD_TEMPLATES = [
  {
    key: 'classic',
    name: 'Classic',
    description: 'Traditional centered layout with a formal border.',
  },
  {
    key: 'modern',
    name: 'Modern',
    description: 'Clean color header with a structured student profile.',
  },
  {
    key: 'formal',
    name: 'Formal',
    description: 'Double-line frame and restrained academic styling.',
  },
  {
    key: 'photo',
    name: 'Photo ID',
    description: 'Prominent student photo with compact identity details.',
  },
  {
    key: 'compact',
    name: 'Compact',
    description: 'Space-saving layout for a short, readable card.',
  },
  {
    key: 'custom',
    name: 'Custom',
    description: 'Flexible layout with adaptable styling.',
  },
] as const;

export type AdmitCardTemplateKey = (typeof ADMIT_CARD_TEMPLATES)[number]['key'];

export const DEFAULT_ADMIT_CARD_TEXT = {
  studentSectionHeading: 'Student Information',
  candidateNameLabel: 'Candidate Name',
  rollNumberLabel: 'Roll Number',
  admissionNumberLabel: 'Admission / Registration No.',
  courseLabel: 'Course / Class',
  scheduleSectionHeading: 'Examination Schedule',
  subjectColumnLabel: 'Subject',
  dateColumnLabel: 'Date',
  timeColumnLabel: 'Time',
  venueColumnLabel: 'Venue',
  invigilatorColumnLabel: 'Invigilator',
  instructionsHeading: 'Instructions',
  instructions: 'Please arrive at the examination hall at least 30 minutes before the examination.',
  studentSignatureLabel: 'Student Signature',
  authoritySignatureLabel: 'Principal / Authorized Signatory',
  showQrCode: true,
} as const;

export const DEFAULT_ADMIT_CARD_THEME_COLORS = {
  accent: '#4f46e5',
  surface: '#eef2ff',
} as const;

export type AdmitCardTextConfig = {
  [Key in keyof typeof DEFAULT_ADMIT_CARD_TEXT]: Key extends 'showQrCode' ? boolean : string;
};

export type AdmitCardThemeColors = {
  [Key in keyof typeof DEFAULT_ADMIT_CARD_THEME_COLORS]: string;
};

export const DEFAULT_ADMIT_CARD_THEME_COLORS_BY_KEY: Record<
  AdmitCardTemplateKey,
  AdmitCardThemeColors
> = {
  classic: { accent: '#334155', surface: '#f1f5f9' },
  modern: { accent: '#2563eb', surface: '#eff6ff' },
  formal: { accent: '#b45309', surface: '#fffbeb' },
  photo: { accent: '#4f46e5', surface: '#eef2ff' },
  compact: { accent: '#475569', surface: '#f8fafc' },
  custom: { accent: '#4f46e5', surface: '#eef2ff' },
};

export const resolveAdmitCardThemeColors = (
  templateKey: AdmitCardTemplateKey,
  savedColors?: Partial<AdmitCardThemeColors> | null
): AdmitCardThemeColors => {
  const isLegacyDefault =
    templateKey !== 'custom' &&
    savedColors?.accent === DEFAULT_ADMIT_CARD_THEME_COLORS.accent &&
    savedColors?.surface === DEFAULT_ADMIT_CARD_THEME_COLORS.surface;

  return isLegacyDefault
    ? DEFAULT_ADMIT_CARD_THEME_COLORS_BY_KEY[templateKey]
    : { ...DEFAULT_ADMIT_CARD_THEME_COLORS_BY_KEY[templateKey], ...savedColors };
};

export type AdmitCardAllocation = {
  template_id?: string | null;
  template_name?: string | null;
  template_key: AdmitCardTemplateKey | null;
  text_config?: Partial<AdmitCardTextConfig> | null;
  custom_theme_colors?: Partial<AdmitCardThemeColors> | null;
};

export type AdmitCardAvailabilitySettings = {
  enabled: boolean;
  availability_mode: 'scheduled' | 'manual';
  available_from: string | null;
  available_time: string;
  download_deadline: string | null;
  allow_download: boolean;
  notify_students: boolean;
  allow_redownload: boolean;
  manual_published: boolean;
};

export const DEFAULT_ADMIT_CARD_AVAILABILITY_SETTINGS: AdmitCardAvailabilitySettings = {
  enabled: true,
  availability_mode: 'scheduled',
  available_from: null,
  available_time: '09:00',
  download_deadline: null,
  allow_download: true,
  notify_students: true,
  allow_redownload: false,
  manual_published: false,
};

export type AdmitCardTemplateSettings = {
  template_key: AdmitCardTemplateKey;
  text_config?: Partial<AdmitCardTextConfig> | null;
  custom_theme_colors?: Partial<AdmitCardThemeColors> | null;
};

export type AdmitCardTemplateRecord = AdmitCardTemplateSettings & {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
};

export type AdmitCardTemplateInput = AdmitCardTemplateSettings & {
  name: string;
  text_config: AdmitCardTextConfig;
  custom_theme_colors: AdmitCardThemeColors;
};

type ApiResponse<T> = {
  success: boolean;
  data: T;
  message?: string;
};

const request = async <T>(promise: Promise<{ data: ApiResponse<T> }>): Promise<T> => {
  try {
    const response = await promise;
    if (!response.data.success) {
      throw new Error(response.data.message || 'Admit card allocation request failed');
    }
    return response.data.data;
  } catch (error: unknown) {
    if (axios.isAxiosError<{ message?: string }>(error)) {
      throw new Error(
        error.response?.data?.message || error.message || 'Admit card allocation request failed'
      );
    }
    throw error;
  }
};

export const getAdmitCardAllocation = (examId: string, batchId: string | null) =>
  request<AdmitCardAllocation | null>(
    API.get(`/students/exams/${encodeURIComponent(examId)}/admit-card-allocation`, {
      params: { batch_id: batchId },
    })
  );

export const getAdmitCardAvailability = (examId: string, batchId: string | null) =>
  request<AdmitCardAvailabilitySettings>(
    API.get(`/students/exams/${encodeURIComponent(examId)}/admit-card-availability`, {
      params: { batch_id: batchId },
    })
  );

export const saveAdmitCardAvailability = (
  examId: string,
  batchId: string | null,
  settings: AdmitCardAvailabilitySettings
) =>
  request<AdmitCardAvailabilitySettings>(
    API.put(`/students/exams/${encodeURIComponent(examId)}/admit-card-availability`, {
      ...settings,
      batch_id: batchId,
    })
  );

export const saveAdmitCardAllocation = (
  examId: string,
  templateKey: AdmitCardTemplateKey,
  batchId: string | null,
  textConfig: AdmitCardTextConfig
) =>
  request<AdmitCardAllocation>(
    API.put(`/students/exams/${encodeURIComponent(examId)}/admit-card-allocation`, {
      template_key: templateKey,
      batch_id: batchId,
      text_config: textConfig,
    })
  );

export const assignAdmitCardTemplate = (
  examId: string,
  templateId: string,
  batchId: string | null
) =>
  request<AdmitCardAllocation>(
    API.put(`/students/exams/${encodeURIComponent(examId)}/admit-card-allocation`, {
      template_id: templateId,
      batch_id: batchId,
    })
  );

export const getAdmitCardTemplateSettings = () =>
  request<AdmitCardTemplateSettings | null>(API.get('/students/admit-card-template'));

export const saveAdmitCardTemplateSettings = (
  templateKey: AdmitCardTemplateKey,
  textConfig: AdmitCardTextConfig,
  customThemeColors: AdmitCardThemeColors
) =>
  request<AdmitCardTemplateSettings>(
    API.put('/students/admit-card-template', {
      template_key: templateKey,
      text_config: textConfig,
      custom_theme_colors: customThemeColors,
    })
  );

export const getAdmitCardTemplates = () =>
  request<AdmitCardTemplateRecord[]>(API.get('/students/admit-card-templates'));

export const getAdmitCardTemplate = (templateId: string) =>
  request<AdmitCardTemplateRecord>(
    API.get(`/students/admit-card-templates/${encodeURIComponent(templateId)}`)
  );

export const createAdmitCardTemplate = (template: AdmitCardTemplateInput) =>
  request<AdmitCardTemplateRecord>(API.post('/students/admit-card-templates', template));

export const updateAdmitCardTemplate = (templateId: string, template: AdmitCardTemplateInput) =>
  request<AdmitCardTemplateRecord>(
    API.put(`/students/admit-card-templates/${encodeURIComponent(templateId)}`, template)
  );

export const deleteAdmitCardTemplate = (templateId: string) =>
  request<{ id: string }>(
    API.delete(`/students/admit-card-templates/${encodeURIComponent(templateId)}`)
  );
