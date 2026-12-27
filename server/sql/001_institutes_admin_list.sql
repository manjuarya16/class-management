CREATE TABLE IF NOT EXISTS public.institutes (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug             VARCHAR(100) NOT NULL UNIQUE,
    name             VARCHAR(200) NOT NULL,
    institute_type   VARCHAR(20) NOT NULL CHECK (institute_type IN
                     ('coaching', 'tuition', 'school', 'college', 'university', 'training', 'hobby', 'skill', 'other')),
    logo_url         VARCHAR(500),
    banner_url       VARCHAR(500),
    tagline          VARCHAR(255),
    about            VARCHAR(5000),
    vision_mission   VARCHAR(3000),
    head_name        VARCHAR(150),
    head_message     VARCHAR(3000),
    established_year SMALLINT,
    registration_no  VARCHAR(100),
    email            VARCHAR(150),
    phone            VARCHAR(20),
    website          VARCHAR(255),
    social_links     JSONB NOT NULL DEFAULT '{}',
    facilities       JSONB NOT NULL DEFAULT '[]',
    gallery          JSONB NOT NULL DEFAULT '[]',
    achievements     JSONB NOT NULL DEFAULT '[]',
    settings         JSONB NOT NULL DEFAULT '{}',
    status           VARCHAR(20) NOT NULL DEFAULT 'active'
                     CHECK (status IN ('pending', 'active', 'suspended', 'closed')),
    created_at       DATE NOT NULL DEFAULT CURRENT_DATE,
    updated_at       DATE NOT NULL DEFAULT CURRENT_DATE
);

CREATE OR REPLACE FUNCTION public.fn_admin_get_organizations(
    p_search TEXT,
    p_status TEXT,
    p_type TEXT,
    p_plan TEXT,
    p_sort TEXT
)
RETURNS TABLE (
    id UUID,
    name TEXT,
    email TEXT,
    slug TEXT,
    ngo_type TEXT,
    plan_name TEXT,
    plan_code TEXT,
    computed_status TEXT,
    subscription_status TEXT,
    status TEXT,
    subscription_expiry_date DATE,
    created_at DATE
)
LANGUAGE SQL
STABLE
AS $function$
    SELECT
        i.id,
        i.name::TEXT,
        i.email::TEXT,
        i.slug::TEXT,
        i.institute_type::TEXT,
        NULL::TEXT,
        NULL::TEXT,
        i.status::TEXT,
        i.status::TEXT,
        i.status::TEXT,
        NULL::DATE,
        i.created_at
    FROM public.institutes AS i
    WHERE
        (NULLIF(BTRIM(p_search), '') IS NULL OR
         CONCAT_WS(' ', i.name, i.slug, i.email) ILIKE '%' || BTRIM(p_search) || '%')
        AND (NULLIF(BTRIM(p_status), '') IS NULL OR LOWER(p_status) = 'all' OR
             LOWER(i.status) = LOWER(p_status))
        AND (NULLIF(BTRIM(p_type), '') IS NULL OR LOWER(p_type) = 'all' OR
             LOWER(i.institute_type) = LOWER(p_type))
        AND (NULLIF(BTRIM(p_plan), '') IS NULL OR LOWER(p_plan) = 'all')
    ORDER BY
        CASE WHEN LOWER(COALESCE(p_sort, '')) = 'name' THEN LOWER(i.name) END,
        i.created_at DESC,
        i.name;
$function$;
