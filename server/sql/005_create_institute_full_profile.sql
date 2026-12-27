CREATE OR REPLACE FUNCTION public.fn_create_institute_with_admin_profile(
    p_name TEXT,
    p_slug TEXT,
    p_institute_type TEXT,
    p_logo_url TEXT,
    p_banner_url TEXT,
    p_tagline TEXT,
    p_about TEXT,
    p_vision_mission TEXT,
    p_head_name TEXT,
    p_head_message TEXT,
    p_established_year SMALLINT,
    p_registration_no TEXT,
    p_email TEXT,
    p_phone TEXT,
    p_website TEXT,
    p_social_links JSONB,
    p_facilities JSONB,
    p_gallery JSONB,
    p_achievements JSONB,
    p_settings JSONB,
    p_status TEXT,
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
        slug,
        name,
        institute_type,
        logo_url,
        banner_url,
        tagline,
        about,
        vision_mission,
        head_name,
        head_message,
        established_year,
        registration_no,
        email,
        phone,
        website,
        social_links,
        facilities,
        gallery,
        achievements,
        settings,
        status
    )
    VALUES (
        p_slug,
        p_name,
        p_institute_type,
        p_logo_url,
        p_banner_url,
        p_tagline,
        p_about,
        p_vision_mission,
        p_head_name,
        p_head_message,
        p_established_year,
        p_registration_no,
        p_email,
        p_phone,
        p_website,
        COALESCE(p_social_links, '{}'::JSONB),
        COALESCE(p_facilities, '[]'::JSONB),
        COALESCE(p_gallery, '[]'::JSONB),
        COALESCE(p_achievements, '[]'::JSONB),
        COALESCE(p_settings, '{}'::JSONB),
        p_status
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
