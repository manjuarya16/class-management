CREATE TABLE IF NOT EXISTS public.institute_users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
    name VARCHAR(150) NOT NULL,
    email VARCHAR(150) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role_id SMALLINT NOT NULL DEFAULT 2,
    role_name VARCHAR(50) NOT NULL DEFAULT 'Institution Admin',
    status VARCHAR(20) NOT NULL DEFAULT 'active'
        CHECK (status IN ('pending', 'active', 'suspended')),
    last_login_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_institute_users_email
    ON public.institute_users (institute_id, LOWER(email));

CREATE OR REPLACE FUNCTION public.fn_create_institute_user(
    p_institute_slug TEXT,
    p_name TEXT,
    p_email TEXT,
    p_password_hash TEXT,
    p_role_id SMALLINT,
    p_role_name TEXT
)
RETURNS TABLE (
    user_id UUID,
    institute_id UUID,
    name TEXT,
    email TEXT,
    role_id SMALLINT,
    role_name TEXT,
    status TEXT
)
LANGUAGE SQL
VOLATILE
AS $function$
    INSERT INTO public.institute_users AS iu (
        institute_id,
        name,
        email,
        password_hash,
        role_id,
        role_name
    )
    SELECT
        i.id,
        p_name,
        LOWER(p_email),
        p_password_hash,
        p_role_id,
        p_role_name
    FROM public.institutes AS i
    WHERE i.slug = p_institute_slug
      AND i.status = 'active'
    RETURNING
        iu.id,
        iu.institute_id,
        iu.name::TEXT,
        iu.email::TEXT,
        iu.role_id,
        iu.role_name::TEXT,
        iu.status::TEXT;
$function$;

CREATE OR REPLACE FUNCTION public.fn_create_institute_with_admin(
    p_name TEXT,
    p_slug TEXT,
    p_institute_type TEXT,
    p_email TEXT,
    p_phone TEXT,
    p_admin_name TEXT,
    p_admin_email TEXT,
    p_password_hash TEXT
)
RETURNS TABLE (
    institute_id UUID,
    institute_slug TEXT,
    admin_user_id UUID,
    institute_name TEXT,
    institute_type TEXT,
    admin_name TEXT,
    admin_email TEXT
)
LANGUAGE plpgsql
VOLATILE
AS $function$
DECLARE
    v_institute_id UUID;
    v_admin_user_id UUID;
BEGIN
    INSERT INTO public.institutes (
        name,
        slug,
        institute_type,
        email,
        phone,
        status
    )
    VALUES (
        p_name,
        p_slug,
        p_institute_type,
        p_email,
        p_phone,
        'active'
    )
    RETURNING id INTO v_institute_id;

    INSERT INTO public.institute_users (
        institute_id,
        name,
        email,
        password_hash,
        role_id,
        role_name,
        status
    )
    VALUES (
        v_institute_id,
        p_admin_name,
        LOWER(p_admin_email),
        p_password_hash,
        2,
        'Institution Admin',
        'active'
    )
    RETURNING id INTO v_admin_user_id;

    RETURN QUERY
    SELECT
        v_institute_id,
        p_slug,
        v_admin_user_id,
        p_name,
        p_institute_type,
        p_admin_name,
        LOWER(p_admin_email);
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_institute_user_login_lookup(
    p_email TEXT,
    p_institute_slug TEXT
)
RETURNS TABLE (
    user_id UUID,
    institute_id UUID,
    institute_slug TEXT,
    institute_name TEXT,
    email TEXT,
    name TEXT,
    password_hash TEXT,
    role_id SMALLINT,
    role_name TEXT,
    user_status TEXT,
    institute_status TEXT
)
LANGUAGE SQL
STABLE
AS $function$
    SELECT
        iu.id,
        i.id,
        i.slug::TEXT,
        i.name::TEXT,
        iu.email::TEXT,
        iu.name::TEXT,
        iu.password_hash::TEXT,
        iu.role_id,
        iu.role_name::TEXT,
        iu.status::TEXT,
        i.status::TEXT
    FROM public.institute_users AS iu
    INNER JOIN public.institutes AS i ON i.id = iu.institute_id
    WHERE LOWER(iu.email) = LOWER(p_email)
      AND LOWER(i.slug) = LOWER(p_institute_slug)
    LIMIT 1;
$function$;

CREATE OR REPLACE FUNCTION public.fn_institute_user_update_last_login(
    p_user_id UUID
)
RETURNS BOOLEAN
LANGUAGE SQL
VOLATILE
AS $function$
    UPDATE public.institute_users
    SET last_login_at = CURRENT_TIMESTAMP,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = p_user_id
    RETURNING TRUE;
$function$;
