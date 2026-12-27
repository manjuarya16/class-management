CREATE TABLE IF NOT EXISTS public.institute_recognitions (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institute_id  UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
    course_id     UUID REFERENCES public.courses(id) ON DELETE CASCADE,
    kind          VARCHAR(20) NOT NULL CHECK (kind IN ('affiliation', 'accreditation', 'approval')),
    body_name     VARCHAR(200) NOT NULL,
    body_type     VARCHAR(20) CHECK (body_type IN
                  ('board', 'university', 'regulator', 'accreditor', 'skill_authority', 'exam_board', 'other')),
    reference_no  VARCHAR(100),
    grade         VARCHAR(50),
    valid_from    DATE,
    valid_to      DATE,
    document_url  VARCHAR(500),
    is_active     BOOLEAN NOT NULL DEFAULT true,
    sort_order    INT NOT NULL DEFAULT 0
);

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
    p_recognitions JSONB,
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
    v_created RECORD;
BEGIN
    SELECT *
    INTO v_created
    FROM public.fn_create_institute_with_admin_profile(
        p_name,
        p_slug,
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
        p_social_links,
        p_facilities,
        p_gallery,
        p_achievements,
        p_settings,
        p_status,
        p_admin_name,
        p_admin_email,
        p_password_hash
    );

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
        v_created.institute_id,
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

    RETURN QUERY
    SELECT
        v_created.institute_id,
        v_created.institute_slug,
        v_created.admin_user_id,
        v_created.institute_name,
        v_created.institute_type,
        v_created.admin_name,
        v_created.admin_email;
END;
$function$;
