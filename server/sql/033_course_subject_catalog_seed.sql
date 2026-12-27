DROP FUNCTION IF EXISTS public.seed_course_subject_catalog(TEXT);

CREATE OR REPLACE FUNCTION public.seed_course_subject_catalog(
  p_institute_slug TEXT
)
RETURNS TABLE (
  target_institute_id UUID,
  target_institute_name TEXT,
  inserted_courses INTEGER,
  inserted_subjects INTEGER,
  inserted_course_subject_links INTEGER
)
LANGUAGE plpgsql
AS $function$
DECLARE
  v_institute_id UUID;
  v_institute_name TEXT;
  v_course JSONB;
  v_course_id UUID;
  v_course_code TEXT;
  v_subject_name TEXT;
  v_subject_id UUID;
  v_subject_code TEXT;
  v_rows INTEGER;
  v_catalog CONSTANT JSONB := '[
    {"code":"BA","name":"BA (Bachelor of Arts)","category":"Arts","level":"Undergraduate","subjects":["English","Hindi","History","Geography","Political Science","Sociology","Economics","Psychology"]},
    {"code":"BSC","name":"B.Sc (Bachelor of Science)","category":"Science","level":"Undergraduate","subjects":["Physics","Chemistry","Mathematics","Biology","Botany","Zoology","Computer Science"]},
    {"code":"BCOM","name":"B.Com (Bachelor of Commerce)","category":"Commerce","level":"Undergraduate","subjects":["Accountancy","Economics","Business Studies","Business Law","Taxation","Cost Accounting"]},
    {"code":"BCA","name":"BCA (Bachelor of Computer Applications)","category":"Computer Applications","level":"Undergraduate","subjects":["Computer Fundamentals","C Programming","C++","Java","Python","Data Structures","DBMS","Web Development"]},
    {"code":"BBA","name":"BBA (Bachelor of Business Administration)","category":"Business Administration","level":"Undergraduate","subjects":["Principles of Management","Marketing Management","Financial Management","HRM","Business Economics","Business Law"]},
    {"code":"BTECH","name":"B.Tech (Bachelor of Technology)","category":"Engineering","level":"Undergraduate","subjects":["Engineering Mathematics","Physics","Chemistry","Programming","Data Structures","Computer Networks","Operating Systems"]},
    {"code":"MA","name":"MA (Master of Arts)","category":"Arts","level":"Postgraduate","subjects":["English","Hindi","History","Political Science","Sociology","Economics","Psychology"]},
    {"code":"MSC","name":"M.Sc (Master of Science)","category":"Science","level":"Postgraduate","subjects":["Physics","Chemistry","Mathematics","Computer Science","Biology","Statistics"]},
    {"code":"MCOM","name":"M.Com (Master of Commerce)","category":"Commerce","level":"Postgraduate","subjects":["Advanced Accountancy","Financial Management","Taxation","Business Economics","Auditing"]},
    {"code":"MCA","name":"MCA (Master of Computer Applications)","category":"Computer Applications","level":"Postgraduate","subjects":["Advanced Programming","Java","Python","DBMS","Software Engineering","Cloud Computing","AI"]},
    {"code":"MBA","name":"MBA (Master of Business Administration)","category":"Business Administration","level":"Postgraduate","subjects":["Marketing","Finance","Human Resources","Operations","Business Analytics","Entrepreneurship"]},
    {"code":"DCA","name":"DCA (Diploma in Computer Applications)","category":"Computer Applications","level":"Certificate","subjects":["Computer Fundamentals","MS Office","Internet","HTML","C Programming"]},
    {"code":"POLY-DIP","name":"Polytechnic Diploma","category":"Engineering","level":"Diploma","subjects":["Engineering Mathematics","Physics","Chemistry","Engineering Drawing","Workshop Practice","Technical Subjects"]},
    {"code":"ITI","name":"ITI","category":"Vocational","level":"Diploma","subjects":["Electrician","Fitter","Welder","Turner","Mechanic","Computer Operator"]},
    {"code":"SSC","name":"SSC (Class 10)","category":"School","level":"Secondary","subjects":["English","Hindi","Marathi","Mathematics","Science","History","Geography"]},
    {"code":"HSC","name":"HSC (Class 12)","category":"School","level":"Higher Secondary","subjects":["English","Physics","Chemistry","Mathematics","Biology","Accountancy","Economics","Business Studies"]},
    {"code":"BED","name":"B.Ed","category":"Education","level":"Undergraduate","subjects":["Childhood and Growing Up","Educational Psychology","Pedagogy","Assessment","Inclusive Education"]},
    {"code":"MED","name":"M.Ed","category":"Education","level":"Postgraduate","subjects":["Educational Research","Educational Technology","Curriculum Studies","Educational Management"]},
    {"code":"BPHARM","name":"B.Pharm","category":"Pharmacy","level":"Undergraduate","subjects":["Pharmaceutics","Pharmaceutical Chemistry","Pharmacology","Pharmacognosy"]},
    {"code":"LLB","name":"LLB","category":"Law","level":"Undergraduate","subjects":["Constitutional Law","Criminal Law","Contract Law","Family Law","Property Law"]},
    {"code":"BSC-NURSING","name":"B.Sc Nursing","category":"Nursing","level":"Undergraduate","subjects":["Anatomy","Physiology","Nutrition","Pharmacology","Medical-Surgical Nursing"]},
    {"code":"BHM","name":"BHM","category":"Hospitality","level":"Undergraduate","subjects":["Food Production","Food and Beverage Service","Front Office","Housekeeping","Hotel Management"]},
    {"code":"CCA","name":"CCA","category":"Computer Applications","level":"Certificate","subjects":["Computer Fundamentals","MS Office","Internet","Typing","Basic Programming"]}
  ]'::JSONB;
BEGIN
  SELECT institute.id, institute.name
  INTO v_institute_id, v_institute_name
  FROM public.institutes AS institute
  WHERE LOWER(institute.slug) = LOWER(BTRIM(p_institute_slug))
    AND institute.status = 'active';

  IF v_institute_id IS NULL THEN
    RAISE EXCEPTION 'No active institute found for slug "%"', p_institute_slug;
  END IF;

  FOR v_course IN SELECT value FROM jsonb_array_elements(v_catalog)
  LOOP
    v_course_id := NULL;
    SELECT course.id
    INTO v_course_id
    FROM public.courses AS course
    WHERE course.institute_id = v_institute_id
      AND LOWER(BTRIM(course.name)) = LOWER(v_course->>'name')
    ORDER BY (course.branch_id IS NOT NULL), course.id
    LIMIT 1;

    IF v_course_id IS NULL THEN
      v_course_code := v_course->>'code';
      IF EXISTS (
        SELECT 1
        FROM public.courses AS course
        WHERE course.institute_id = v_institute_id
          AND UPPER(course.code) = UPPER(v_course_code)
      ) THEN
        v_course_code := v_course_code || '-' || UPPER(SUBSTRING(MD5(LOWER(v_course->>'name')) FROM 1 FOR 6));
      END IF;

      INSERT INTO public.courses (
        institute_id, branch_id, code, name, category, level, description, syllabus,
        duration_value, duration_unit, mode, eligibility, prerequisites,
        brochure_url, is_public, status, extra, created_at
      )
      VALUES (
        v_institute_id, NULL, v_course_code, v_course->>'name', v_course->>'category',
        v_course->>'level', '', '', 1, 'years', 'offline', '', '',
        NULL, TRUE, 'active', '{}'::JSONB, CURRENT_DATE
      )
      RETURNING id INTO v_course_id;

      inserted_courses := COALESCE(inserted_courses, 0) + 1;
    END IF;

    FOR v_subject_name IN
      SELECT jsonb_array_elements_text(v_course->'subjects')
    LOOP
      v_subject_id := NULL;
      SELECT subject.id
      INTO v_subject_id
      FROM public.subjects AS subject
      WHERE subject.institute_id = v_institute_id
        AND LOWER(BTRIM(subject.name)) = LOWER(BTRIM(v_subject_name))
      ORDER BY (subject.branch_id IS NOT NULL), subject.id
      LIMIT 1;

      IF v_subject_id IS NULL THEN
        v_subject_code := 'CAT-' || UPPER(SUBSTRING(MD5(LOWER(BTRIM(v_subject_name))) FROM 1 FOR 12));
        INSERT INTO public.subjects (
          institute_id, branch_id, code, name, type, credits, description, status
        )
        VALUES (
          v_institute_id, NULL, v_subject_code, BTRIM(v_subject_name),
          'Theory', 3, 'Added from the default course subject catalog', 'active'
        )
        ON CONFLICT (institute_id, code) DO NOTHING
        RETURNING id INTO v_subject_id;

        IF v_subject_id IS NULL THEN
          SELECT subject.id
          INTO v_subject_id
          FROM public.subjects AS subject
          WHERE subject.institute_id = v_institute_id
            AND LOWER(BTRIM(subject.name)) = LOWER(BTRIM(v_subject_name))
          ORDER BY (subject.branch_id IS NOT NULL), subject.id
          LIMIT 1;

          IF v_subject_id IS NULL THEN
            RAISE EXCEPTION 'Subject code conflict while adding "%"', v_subject_name;
          END IF;
        ELSE
          inserted_subjects := COALESCE(inserted_subjects, 0) + 1;
        END IF;
      END IF;

      INSERT INTO public.course_subjects (institute_id, course_id, subject_id, is_mandatory)
      VALUES (v_institute_id, v_course_id, v_subject_id, TRUE)
      ON CONFLICT (course_id, subject_id) DO NOTHING;
      GET DIAGNOSTICS v_rows = ROW_COUNT;
      inserted_course_subject_links := COALESCE(inserted_course_subject_links, 0) + v_rows;
    END LOOP;
  END LOOP;

  target_institute_id := v_institute_id;
  target_institute_name := v_institute_name;
  inserted_courses := COALESCE(inserted_courses, 0);
  inserted_subjects := COALESCE(inserted_subjects, 0);
  inserted_course_subject_links := COALESCE(inserted_course_subject_links, 0);
  RETURN NEXT;
END;
$function$;
