CREATE OR REPLACE FUNCTION public.fn_admin_get_institutions(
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
    SELECT *
    FROM public.fn_admin_get_organizations(
        p_search,
        p_status,
        p_type,
        p_plan,
        p_sort
    );
$function$;
