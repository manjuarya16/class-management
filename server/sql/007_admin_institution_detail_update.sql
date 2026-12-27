CREATE OR REPLACE FUNCTION public.fn_admin_get_institution(p_institute_id UUID)
RETURNS TABLE (
    id UUID,
    slug TEXT,
    name TEXT,
    institute_type TEXT,
    logo_url TEXT,
    banner_url TEXT,
    tagline TEXT,
    about TEXT,
    vision_mission TEXT,
    head_name TEXT,
    head_message TEXT,
    established_year SMALLINT,
    registration_no TEXT,
    email TEXT,
    phone TEXT,
    website TEXT,
    social_links JSONB,
    facilities JSONB,
    gallery JSONB,
    achievements JSONB,
    settings JSONB,
    status TEXT,
    recognitions JSONB,
    created_at DATE,
    updated_at DATE
)
LANGUAGE SQL
STABLE
AS $function$
    SELECT
        i.id,
        i.slug::TEXT,
        i.name::TEXT,
        i.institute_type::TEXT,
        i.logo_url::TEXT,
        i.banner_url::TEXT,
        i.tagline::TEXT,
        i.about::TEXT,
        i.vision_mission::TEXT,
        i.head_name::TEXT,
        i.head_message::TEXT,
        i.established_year,
        i.registration_no::TEXT,
        i.email::TEXT,
        i.phone::TEXT,
        i.website::TEXT,
        i.social_links,
        i.facilities,
        i.gallery,
        i.achievements,
        i.settings,
        i.status::TEXT,
        COALESCE(
            (
                SELECT jsonb_agg(
                    jsonb_build_object(
                        'course_id', r.course_id,
                        'kind', r.kind,
                        'body_name', r.body_name,
                        'body_type', r.body_type,
                        'reference_no', r.reference_no,
                        'grade', r.grade,
                        'valid_from', r.valid_from,
                        'valid_to', r.valid_to,
                        'document_url', r.document_url,
                        'is_active', r.is_active,
                        'sort_order', r.sort_order
                    )
                    ORDER BY r.sort_order, r.body_name
                )
                FROM public.institute_recognitions AS r
                WHERE r.institute_id = i.id
            ),
            '[]'::JSONB
        ),
        i.created_at,
        i.updated_at
    FROM public.institutes AS i
    WHERE i.id = p_institute_id;
$function$;

CREATE OR REPLACE FUNCTION public.fn_admin_update_institution(
    p_institute_id UUID,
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
    p_recognitions JSONB,
    p_status TEXT
)
RETURNS TABLE (id UUID)
LANGUAGE plpgsql
VOLATILE
AS $function$
DECLARE
    v_institute_id UUID;
BEGIN
    UPDATE public.institutes AS i
    SET
        name = p_name,
        slug = p_slug,
        institute_type = p_institute_type,
        logo_url = p_logo_url,
        banner_url = p_banner_url,
        tagline = p_tagline,
        about = p_about,
        vision_mission = p_vision_mission,
        head_name = p_head_name,
        head_message = p_head_message,
        established_year = p_established_year,
        registration_no = p_registration_no,
        email = p_email,
        phone = p_phone,
        website = p_website,
        social_links = COALESCE(p_social_links, '{}'::JSONB),
        facilities = COALESCE(p_facilities, '[]'::JSONB),
        gallery = COALESCE(p_gallery, '[]'::JSONB),
        achievements = COALESCE(p_achievements, '[]'::JSONB),
        settings = COALESCE(p_settings, '{}'::JSONB),
        status = p_status,
        updated_at = CURRENT_DATE
    WHERE i.id = p_institute_id
    RETURNING i.id INTO v_institute_id;

    IF v_institute_id IS NULL THEN
        RETURN;
    END IF;

    DELETE FROM public.institute_recognitions
    WHERE institute_id = v_institute_id;

    INSERT INTO public.institute_recognitions (
        institute_id,
        course_id,
        kind,
        body_name,
        body_type,
        reference_no,
        grade,
        valid_from,
        valid_to,
        document_url,
        is_active,
        sort_order
    )
    SELECT
        v_institute_id,
        NULLIF(recognition.value->>'course_id', '')::UUID,
        recognition.value->>'kind',
        recognition.value->>'body_name',
        NULLIF(recognition.value->>'body_type', ''),
        NULLIF(recognition.value->>'reference_no', ''),
        NULLIF(recognition.value->>'grade', ''),
        NULLIF(recognition.value->>'valid_from', '')::DATE,
        NULLIF(recognition.value->>'valid_to', '')::DATE,
        NULLIF(recognition.value->>'document_url', ''),
        COALESCE(NULLIF(recognition.value->>'is_active', '')::BOOLEAN, true),
        COALESCE(NULLIF(recognition.value->>'sort_order', '')::INT, 0)
    FROM jsonb_array_elements(COALESCE(p_recognitions, '[]'::JSONB)) AS recognition(value);

    RETURN QUERY SELECT v_institute_id;
END;
$function$;
