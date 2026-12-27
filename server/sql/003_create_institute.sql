CREATE OR REPLACE FUNCTION public.fn_create_institute(
    p_slug TEXT,
    p_name TEXT,
    p_institute_type TEXT,
    p_email TEXT DEFAULT NULL,
    p_phone TEXT DEFAULT NULL,
    p_status TEXT DEFAULT 'active'
)
RETURNS TABLE (
    id UUID,
    slug TEXT,
    name TEXT,
    institute_type TEXT,
    email TEXT,
    phone TEXT,
    status TEXT
)
LANGUAGE SQL
VOLATILE
AS $function$
    INSERT INTO public.institutes AS i (
        slug,
        name,
        institute_type,
        email,
        phone,
        status
    )
    VALUES (
        p_slug,
        p_name,
        p_institute_type,
        p_email,
        p_phone,
        p_status
    )
    RETURNING
        i.id,
        i.slug::TEXT,
        i.name::TEXT,
        i.institute_type::TEXT,
        i.email::TEXT,
        i.phone::TEXT,
        i.status::TEXT;
$function$;
