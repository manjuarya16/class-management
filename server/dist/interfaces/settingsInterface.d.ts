export interface PaymentGatewayAccountRow {
    id: string;
    institute_id: string;
    provider: string;
    key_id: string;
    secret_enc: string | null;
    webhook_secret_enc: string | null;
    is_active: boolean;
}
export interface HolidayRecordRow {
    id: string;
    institute_id: string;
    title: string;
    holiday_date: string;
    end_date: string | null;
    holiday_type: string;
    applies_to: string;
    description: string | null;
}
export interface DocumentRequirementRow {
    id: string;
    institute_id: string;
    course_id: string | null;
    applies_to: string;
    name: string;
    is_mandatory: boolean;
    allowed_types: string[];
    max_size_mb: number;
    sort_order: number;
}
export interface SettingsActorUser {
    id?: unknown;
    institute_id?: unknown;
    role_name?: unknown;
    is_full_admin?: boolean;
}
//# sourceMappingURL=settingsInterface.d.ts.map