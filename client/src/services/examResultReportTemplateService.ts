import axios from 'axios';
import { API } from '@/config/axios.config';

export const RESULT_REPORT_TEMPLATES = [
  {
    key: 'classic',
    name: 'Classic',
    description: 'Formal report with a clear title and bordered sections.',
  },
  {
    key: 'modern',
    name: 'Modern',
    description: 'Color-led report with prominent result summary.',
  },
  {
    key: 'formal',
    name: 'Formal',
    description: 'Traditional academic styling with restrained accents.',
  },
  {
    key: 'compact',
    name: 'Compact',
    description: 'Space-efficient layout for concise result reports.',
  },
  {
    key: 'custom',
    name: 'Custom',
    description: 'Customizable colors and report labels.',
  },
] as const;

export type ResultReportTemplateKey = (typeof RESULT_REPORT_TEMPLATES)[number]['key'];

export const DEFAULT_RESULT_REPORT_TEXT = {
  reportTitle: 'Student Exam Result Report',
  summaryHeading: 'Result Summary',
  subjectTableHeading: 'Subject-wise Marks & Grades',
  totalMarksLabel: 'Total Marks',
  percentageLabel: 'Percentage',
  gradeLabel: 'Overall Grade',
  rankLabel: 'Rank',
  attendanceLabel: 'Attendance',
  resultLabel: 'Result',
  showRank: true,
  showAttendance: true,
} as const;

export type ResultReportTextConfig = {
  [Key in keyof typeof DEFAULT_RESULT_REPORT_TEXT]: Key extends 'showRank' | 'showAttendance'
    ? boolean
    : string;
};

export type ResultReportThemeColors = {
  accent: string;
  surface: string;
};

export const DEFAULT_RESULT_REPORT_THEME_COLORS_BY_KEY: Record<
  ResultReportTemplateKey,
  ResultReportThemeColors
> = {
  classic: { accent: '#334155', surface: '#f1f5f9' },
  modern: { accent: '#2563eb', surface: '#eff6ff' },
  formal: { accent: '#b45309', surface: '#fffbeb' },
  compact: { accent: '#475569', surface: '#f8fafc' },
  custom: { accent: '#4f46e5', surface: '#eef2ff' },
};

export type ResultReportTemplateSettings = {
  template_key: ResultReportTemplateKey;
  text_config?: Partial<ResultReportTextConfig> | null;
  custom_theme_colors?: Partial<ResultReportThemeColors> | null;
};

export type ResultReportTemplateRecord = ResultReportTemplateSettings & {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
};

export type ResultReportTemplateInput = {
  name: string;
  template_key: ResultReportTemplateKey;
  text_config: ResultReportTextConfig;
  custom_theme_colors: ResultReportThemeColors;
};

export type ResultReportTemplateAllocation = ResultReportTemplateRecord | null;

const resolveThemeColors = (
  templateKey: ResultReportTemplateKey,
  savedColors?: Partial<ResultReportThemeColors> | null
): ResultReportThemeColors => ({
  ...DEFAULT_RESULT_REPORT_THEME_COLORS_BY_KEY[templateKey],
  ...savedColors,
});

export { resolveThemeColors as resolveResultReportThemeColors };

type ApiResponse<T> = {
  success: boolean;
  data: T;
  message?: string;
};

const request = async <T>(promise: Promise<{ data: ApiResponse<T> }>): Promise<T> => {
  try {
    const response = await promise;
    if (!response.data.success) {
      throw new Error(response.data.message || 'Result report template request failed');
    }
    return response.data.data;
  } catch (error: unknown) {
    if (axios.isAxiosError<{ message?: string }>(error)) {
      throw new Error(
        error.response?.data?.message || error.message || 'Result report template request failed'
      );
    }
    throw error;
  }
};

export const getResultReportTemplates = () =>
  request<ResultReportTemplateRecord[]>(API.get('/students/result-report-templates'));

export const getResultReportTemplate = (templateId: string) =>
  request<ResultReportTemplateRecord>(
    API.get(`/students/result-report-templates/${encodeURIComponent(templateId)}`)
  );

export const createResultReportTemplate = (template: ResultReportTemplateInput) =>
  request<ResultReportTemplateRecord>(API.post('/students/result-report-templates', template));

export const updateResultReportTemplate = (
  templateId: string,
  template: ResultReportTemplateInput
) =>
  request<ResultReportTemplateRecord>(
    API.put(`/students/result-report-templates/${encodeURIComponent(templateId)}`, template)
  );

export const deleteResultReportTemplate = (templateId: string) =>
  request<{ id: string }>(
    API.delete(`/students/result-report-templates/${encodeURIComponent(templateId)}`)
  );

export const getExamResultReportTemplate = (examId: string, batchId: string | null = null) =>
  request<ResultReportTemplateAllocation>(
    API.get(`/students/exams/${encodeURIComponent(examId)}/result-report-template`, {
      params: { batch_id: batchId },
    })
  );

export const assignExamResultReportTemplate = (
  examId: string,
  templateId: string,
  batchId: string | null = null
) =>
  request<{ template_id: string }>(
    API.put(
      `/students/exams/${encodeURIComponent(examId)}/result-report-template`,
      { template_id: templateId },
      { params: { batch_id: batchId } }
    )
  );
