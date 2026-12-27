export interface AdminInstitution {
    id: string;
    name: string;
    email?: string;
    slug?: string;
    ngo_type?: string | null;
    institute_type?: string | null;
    plan_name?: string | null;
    plan_code?: string | null;
    computed_status?: string | null;
    subscription_status?: string | null;
    status?: boolean | string | null;
    subscription_expiry_date?: string | null;
}
//# sourceMappingURL=adminInstitution.d.ts.map