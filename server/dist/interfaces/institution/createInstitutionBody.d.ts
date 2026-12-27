export interface CreateInstitutionBody {
    name: string;
    slug?: string;
    logo_url?: string | null;
    banner_url?: string | null;
    tagline?: string | null;
    about?: string | null;
    vision_mission?: string | null;
    head_name?: string | null;
    head_message?: string | null;
    established_year?: number | null;
    registration_no?: string | null;
    email: string;
    phone?: string | null;
    website?: string | null;
    social_links?: Record<string, string>;
    facilities?: Array<{
        name: string;
        description?: string;
    }>;
    gallery?: Array<{
        type: string;
        url: string;
        caption?: string;
    }>;
    achievements?: Array<{
        title: string;
        year?: number;
    }>;
    recognitions?: Array<{
        course_id?: string | null;
        kind: 'affiliation' | 'accreditation' | 'approval';
        body_name: string;
        body_type?: 'board' | 'university' | 'regulator' | 'accreditor' | 'skill_authority' | 'exam_board' | 'other' | null;
        reference_no?: string | null;
        grade?: string | null;
        valid_from?: string | null;
        valid_to?: string | null;
        document_url?: string | null;
        is_active?: boolean;
        sort_order?: number;
    }>;
    settings?: Record<string, unknown>;
    status?: string;
    institute_type: string;
    admin_name: string;
    admin_email: string;
    admin_password: string;
}
//# sourceMappingURL=createInstitutionBody.d.ts.map