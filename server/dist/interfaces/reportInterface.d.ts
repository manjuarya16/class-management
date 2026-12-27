export type ReportCategoryKey = 'students' | 'admissions' | 'academics' | 'attendance' | 'fees' | 'financial' | 'examinations';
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
export interface ReportPayload {
    title: string;
    subtitle: string;
    summary: ReportSummaryCard[];
    columns: ReportColumn[];
    rows: Array<Record<string, unknown>>;
}
export interface ReportFilterOptions {
    branches: Array<{
        id: string;
        name: string;
        is_main: boolean;
    }>;
    courses: Array<{
        id: string;
        name: string;
        code: string | null;
    }>;
    batches: Array<{
        id: string;
        name: string;
        course_id: string | null;
        branch_id: string | null;
    }>;
}
export interface ReportUser {
    id?: unknown;
    institute_id?: unknown;
    role_name?: unknown;
    user_type?: unknown;
}
//# sourceMappingURL=reportInterface.d.ts.map