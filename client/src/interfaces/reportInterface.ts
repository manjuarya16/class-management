import type { IconType } from 'react-icons';

export type ReportCategoryKey =
  | 'students'
  | 'admissions'
  | 'academics'
  | 'attendance'
  | 'fees'
  | 'financial'
  | 'examinations';

export interface ReportSubDefinition {
  key: string;
  label: string;
}

export interface ReportCategoryDefinition {
  key: ReportCategoryKey;
  label: string;
  icon: IconType;
  reports: ReportSubDefinition[];
}

export interface ReportColumn {
  key: string;
  label: string;
  align?: 'left' | 'right' | 'center';
  format?: 'currency' | 'date' | 'percent' | 'number' | 'badge';
}

export interface ReportSummaryCard {
  label: string;
  value: string | number;
  tone?: 'blue' | 'emerald' | 'amber' | 'rose' | 'slate';
}

export interface ReportResult {
  title: string;
  subtitle: string;
  summary: ReportSummaryCard[];
  columns: ReportColumn[];
  rows: Array<Record<string, unknown>>;
}

export interface ReportFilterOptions {
  branches: Array<{ id: string; name: string; is_main: boolean }>;
  courses: Array<{ id: string; name: string; code: string | null }>;
  batches: Array<{ id: string; name: string; course_id: string | null; branch_id: string | null }>;
}

export interface ReportQueryParams {
  category: ReportCategoryKey;
  report_type: string;
  from_date?: string;
  to_date?: string;
  branch_id?: string;
  course_id?: string;
  batch_id?: string;
}

export interface ReportFilterOptionsResponse {
  success: boolean;
  data?: ReportFilterOptions;
  message?: string;
}

export interface ReportRunResponse {
  success: boolean;
  data?: ReportResult;
  message?: string;
}

export interface ReportState {
  filterOptions: ReportFilterOptions;
  report: ReportResult | null;
  loading: boolean;
  filtersLoading: boolean;
  error: string | null;
  fetchFilterOptions: () => Promise<void>;
  fetchReport: (params: ReportQueryParams) => Promise<void>;
  resetReport: () => void;
}
