export interface AdminInstitutionDetail {
    id: string;
    slug: string;
    name: string;
    institute_type: string;
    logo_url: string | null;
    banner_url: string | null;
    tagline: string | null;
    about: string | null;
    vision_mission: string | null;
    head_name: string | null;
    head_message: string | null;
    established_year: number | null;
    registration_no: string | null;
    email: string | null;
    phone: string | null;
    website: string | null;
    social_links: Record<string, string>;
    facilities: Array<{
        name: string;
        description?: string;
    }>;
    gallery: Array<{
        type: string;
        url: string;
        caption?: string;
    }>;
    achievements: Array<{
        title: string;
        year?: number;
    }>;
    settings: Record<string, unknown>;
    status: string;
    recognitions: Array<{
        course_id: string | null;
        kind: 'affiliation' | 'accreditation' | 'approval';
        body_name: string;
        body_type: string | null;
        reference_no: string | null;
        grade: string | null;
        valid_from: string | null;
        valid_to: string | null;
        document_url: string | null;
        is_active: boolean;
        sort_order: number;
    }>;
    created_at: string;
    updated_at: string;
    billing?: {
        subscription: {
            id: string;
            package_name: string;
            package_code: string;
            amount: string;
            currency: string;
            billing_interval: string;
            status: string;
            starts_at: string;
            ends_at: string | null;
            trial_ends_at: string | null;
        } | null;
        latest_payment: {
            id: string;
            invoice_number: string;
            amount: string;
            currency: string;
            status: string;
            payment_method: string | null;
            reference_number: string | null;
            due_date: string | null;
            paid_at: string | null;
            created_at: string;
            package_plan_id: string | null;
            installment_number: number | null;
        } | null;
        package_plan: {
            id: string;
            package_name: string;
            package_code: string;
            status: string;
            installment_count: number;
            total_amount: string;
            currency: string;
            created_at: string;
            activated_at: string | null;
            paid_installments: number;
            installments: Array<{
                id: string;
                invoice_number: string;
                installment_number: number;
                amount: string;
                currency: string;
                status: string;
                payment_method: string | null;
                reference_number: string | null;
                due_date: string | null;
                paid_at: string | null;
            }>;
        } | null;
    };
}
//# sourceMappingURL=adminInstitutionDetail.d.ts.map