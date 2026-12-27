BEGIN;

ALTER TABLE public.student_attendance
  ADD COLUMN IF NOT EXISTS timetable_slot_id UUID;

CREATE TABLE IF NOT EXISTS public.student_daily_attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  attendance_date DATE NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'present'
    CHECK (status IN ('present', 'late')),
  check_in_time TIMESTAMPTZ NOT NULL,
  check_out_time TIMESTAMPTZ,
  marked_by UUID REFERENCES public.institute_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (institute_id, student_id, attendance_date)
);

CREATE OR REPLACE FUNCTION public.attendance_is_holiday(
  p_institute_id UUID,
  p_date DATE,
  p_audience TEXT
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.institute_holidays
    WHERE institute_id = p_institute_id
      AND p_date BETWEEN holiday_date AND COALESCE(end_date, holiday_date)
      AND applies_to IN ('all', p_audience)
  );
$function$;

CREATE OR REPLACE FUNCTION public.attendance_student_roster(
  p_institute_id UUID,
  p_date DATE,
  p_branch_id UUID,
  p_course_id UUID,
  p_batch_id UUID,
  p_subject_id UUID,
  p_branch_restricted BOOLEAN,
  p_branch_ids UUID[],
  p_batch_restricted BOOLEAN,
  p_batch_ids UUID[],
  p_teacher_id UUID,
  p_is_teacher BOOLEAN
)
RETURNS TABLE (holiday BOOLEAN, roster JSONB)
LANGUAGE sql
STABLE
AS $function$
  WITH roster_data AS (
    SELECT DISTINCT ON (s.id)
           s.id, s.student_id, s.name, s.roll_number,
           COALESCE(se.course_id, s.course_id) AS course_id,
           COALESCE(se.batch_id, s.batch_id) AS batch_id,
           COALESCE(se.branch_id, s.branch_id, b.branch_id) AS branch_id,
           c.name AS course_name, b.name AS batch_name,
           sa.status AS attendance_status, sa.remarks AS attendance_remarks,
           daily.check_in_time, daily.check_out_time
    FROM public.students s
    LEFT JOIN public.student_enrollments se
      ON se.student_id = s.id
     AND se.status = 'active'
     AND p_date BETWEEN se.enrolled_at AND COALESCE(se.completed_at, p_date)
    LEFT JOIN public.courses c ON c.id = COALESCE(se.course_id, s.course_id)
    LEFT JOIN public.batches b ON b.id = COALESCE(se.batch_id, s.batch_id)
    LEFT JOIN public.student_attendance sa
      ON sa.student_id = s.id
     AND sa.institute_id = s.institute_id
     AND sa.attendance_date = p_date
     AND sa.batch_id IS NOT DISTINCT FROM COALESCE(se.batch_id, s.batch_id)
     AND sa.subject_id IS NOT DISTINCT FROM p_subject_id
     AND sa.timetable_slot_id IS NULL
    LEFT JOIN public.student_daily_attendance daily
      ON daily.institute_id = s.institute_id
     AND daily.student_id = s.id
     AND daily.attendance_date = p_date
    WHERE s.institute_id = p_institute_id
      AND LOWER(COALESCE(s.status, 'active')) = 'active'
      AND (
        NOT p_branch_restricted
        OR s.branch_id = ANY(p_branch_ids)
        OR b.branch_id = ANY(p_branch_ids)
        OR se.branch_id = ANY(p_branch_ids)
      )
      AND (
        NOT p_batch_restricted
        OR s.batch_id = ANY(p_batch_ids)
        OR se.batch_id = ANY(p_batch_ids)
      )
      AND (p_branch_id IS NULL OR COALESCE(se.branch_id, s.branch_id, b.branch_id) = p_branch_id)
      AND (p_course_id IS NULL OR COALESCE(se.course_id, s.course_id, b.course_id) = p_course_id)
      AND (p_batch_id IS NULL OR COALESCE(se.batch_id, s.batch_id) = p_batch_id)
      AND (
        NOT p_is_teacher
        OR (
          b.teacher_id = p_teacher_id
          OR LOWER(TRIM(COALESCE(b.teacher_name, ''))) = (
            SELECT LOWER(TRIM(iu.name))
            FROM public.institute_users iu
            WHERE iu.id = p_teacher_id AND iu.institute_id = p_institute_id
          )
          OR b.id = ANY(p_batch_ids)
        )
      )
    ORDER BY s.id, se.enrolled_at DESC NULLS LAST
  )
  SELECT public.attendance_is_holiday(p_institute_id, p_date, 'students'),
         COALESCE(
           (SELECT jsonb_agg(to_jsonb(r) ORDER BY COALESCE(r.roll_number, r.student_id, r.name))
            FROM roster_data r),
           '[]'::jsonb
         );
$function$;

CREATE OR REPLACE FUNCTION public.attendance_save_student_register(
  p_institute_id UUID,
  p_marked_by UUID,
  p_is_admin BOOLEAN,
  p_is_teacher BOOLEAN,
  p_branch_restricted BOOLEAN,
  p_branch_ids UUID[],
  p_batch_restricted BOOLEAN,
  p_batch_ids UUID[],
  p_date DATE,
  p_branch_id UUID,
  p_course_id UUID,
  p_batch_id UUID,
  p_subject_id UUID,
  p_entries JSONB
)
RETURNS TEXT
LANGUAGE plpgsql
AS $function$
DECLARE
  v_student_count INTEGER;
  v_entry JSONB;
BEGIN
  IF public.attendance_is_holiday(p_institute_id, p_date, 'students') THEN
    RETURN 'holiday';
  END IF;

  SELECT COUNT(DISTINCT s.id)::INTEGER
  INTO v_student_count
  FROM public.students s
  LEFT JOIN public.student_enrollments se
    ON se.student_id = s.id
   AND se.status = 'active'
   AND p_date BETWEEN se.enrolled_at AND COALESCE(se.completed_at, p_date)
  LEFT JOIN public.batches b ON b.id = COALESCE(se.batch_id, s.batch_id)
  WHERE s.institute_id = p_institute_id
    AND s.id = ANY(ARRAY(
      SELECT (entry->>'student_id')::UUID
      FROM jsonb_array_elements(p_entries) AS entries(entry)
    ))
    AND LOWER(COALESCE(s.status, 'active')) = 'active'
    AND (p_batch_id IS NULL OR COALESCE(se.batch_id, s.batch_id) = p_batch_id)
    AND (p_course_id IS NULL OR COALESCE(se.course_id, s.course_id, b.course_id) = p_course_id)
    AND (p_branch_id IS NULL OR COALESCE(se.branch_id, s.branch_id, b.branch_id) = p_branch_id)
    AND (
      NOT p_branch_restricted
      OR s.branch_id = ANY(p_branch_ids)
      OR se.branch_id = ANY(p_branch_ids)
      OR b.branch_id = ANY(p_branch_ids)
    )
    AND (
      NOT p_batch_restricted
      OR s.batch_id = ANY(p_batch_ids)
      OR se.batch_id = ANY(p_batch_ids)
    )
    AND (
      p_is_admin
      OR (
        p_is_teacher
        AND p_batch_id IS NOT NULL
        AND (
          b.teacher_id = p_marked_by
          OR LOWER(TRIM(COALESCE(b.teacher_name, ''))) = (
            SELECT LOWER(TRIM(iu.name))
            FROM public.institute_users iu
            WHERE iu.id = p_marked_by AND iu.institute_id = p_institute_id
          )
          OR b.id = ANY(p_batch_ids)
        )
      )
    );

  IF v_student_count <> jsonb_array_length(p_entries) THEN
    RETURN 'invalid_roster';
  END IF;

  FOR v_entry IN SELECT value FROM jsonb_array_elements(p_entries)
  LOOP
    INSERT INTO public.student_attendance (
      institute_id, student_id, course_id, batch_id, branch_id, subject_id,
      attendance_date, status, remarks, marked_by
    ) VALUES (
      p_institute_id,
      (v_entry->>'student_id')::UUID,
      p_course_id,
      p_batch_id,
      p_branch_id,
      p_subject_id,
      p_date,
      v_entry->>'status',
      NULLIF(v_entry->>'remarks', ''),
      p_marked_by
    )
    ON CONFLICT (
      institute_id,
      student_id,
      attendance_date,
      (COALESCE(batch_id, '00000000-0000-0000-0000-000000000000'::UUID)),
      (COALESCE(subject_id, '00000000-0000-0000-0000-000000000000'::UUID)),
      (COALESCE(timetable_slot_id, '00000000-0000-0000-0000-000000000000'::UUID))
    )
    DO UPDATE SET
      course_id = COALESCE(EXCLUDED.course_id, public.student_attendance.course_id),
      batch_id = COALESCE(EXCLUDED.batch_id, public.student_attendance.batch_id),
      branch_id = COALESCE(EXCLUDED.branch_id, public.student_attendance.branch_id),
      subject_id = EXCLUDED.subject_id,
      status = EXCLUDED.status,
      remarks = EXCLUDED.remarks,
      marked_by = EXCLUDED.marked_by,
      updated_at = NOW();
  END LOOP;

  RETURN 'saved';
END;
$function$;

CREATE OR REPLACE FUNCTION public.attendance_employee_history(
  p_institute_id UUID,
  p_employee_id UUID,
  p_year INTEGER,
  p_category TEXT
)
RETURNS TABLE (
  attendance_date TEXT,
  status TEXT,
  check_in_time TIMESTAMPTZ,
  check_out_time TIMESTAMPTZ,
  break_minutes INTEGER,
  late_minutes INTEGER,
  early_departure_minutes INTEGER,
  working_minutes INTEGER,
  overtime_minutes INTEGER,
  remarks TEXT
)
LANGUAGE sql
STABLE
AS $function$
  SELECT to_char(a.attendance_date, 'YYYY-MM-DD'), a.status::TEXT,
         a.check_in_time, a.check_out_time, a.break_minutes,
         a.late_minutes, a.early_departure_minutes, a.working_minutes,
         a.overtime_minutes, a.remarks
  FROM public.teacher_attendance a
  WHERE p_category = 'teacher'
    AND a.institute_id = p_institute_id
    AND a.teacher_id = p_employee_id
    AND a.attendance_date >= make_date(p_year, 1, 1)
    AND a.attendance_date < make_date(p_year + 1, 1, 1)
  UNION ALL
  SELECT to_char(a.attendance_date, 'YYYY-MM-DD'), a.status::TEXT,
         a.check_in_time, a.check_out_time, a.break_minutes,
         a.late_minutes, a.early_departure_minutes, a.working_minutes,
         a.overtime_minutes, a.remarks
  FROM public.staff_attendance a
  WHERE p_category = 'staff'
    AND a.institute_id = p_institute_id
    AND a.employee_id = p_employee_id
    AND a.attendance_date >= make_date(p_year, 1, 1)
    AND a.attendance_date < make_date(p_year + 1, 1, 1)
  ORDER BY 1 DESC;
$function$;

CREATE OR REPLACE FUNCTION public.attendance_employee_calendar(
  p_institute_id UUID,
  p_employee_id UUID,
  p_year INTEGER
)
RETURNS JSONB
LANGUAGE sql
STABLE
AS $function$
  SELECT jsonb_build_object(
    'year', p_year,
    'holidays', COALESCE((
      SELECT jsonb_agg(to_jsonb(h) ORDER BY h.holiday_date, h.title)
      FROM (
        SELECT id, title,
               to_char(holiday_date, 'YYYY-MM-DD') AS holiday_date,
               to_char(end_date, 'YYYY-MM-DD') AS end_date,
               holiday_type, applies_to, description
        FROM public.institute_holidays
        WHERE institute_id = p_institute_id
          AND holiday_date < make_date(p_year + 1, 1, 1)
          AND COALESCE(end_date, holiday_date) >= make_date(p_year, 1, 1)
          AND applies_to IN ('all', 'staff')
      ) h
    ), '[]'::jsonb),
    'leaves', COALESCE((
      SELECT jsonb_agg(to_jsonb(l) ORDER BY l.start_date, l.created_at)
      FROM (
        SELECT lr.id, lr.applicant_type,
               to_char(lr.start_date, 'YYYY-MM-DD') AS start_date,
               to_char(lr.end_date, 'YYYY-MM-DD') AS end_date,
               lr.status, lr.reason, lr.review_remarks,
               lt.name AS leave_type_name, lr.created_at
        FROM public.employee_leave_requests lr
        JOIN public.employee_leave_types lt ON lt.id = lr.leave_type_id
        WHERE lr.institute_id = p_institute_id
          AND lr.applicant_type = 'staff'
          AND lr.employee_id = p_employee_id
          AND lr.start_date < make_date(p_year + 1, 1, 1)
          AND lr.end_date >= make_date(p_year, 1, 1)
      ) l
    ), '[]'::jsonb)
  );
$function$;

CREATE OR REPLACE FUNCTION public.attendance_teacher_batches(
  p_institute_id UUID,
  p_teacher_id UUID,
  p_batch_ids UUID[],
  p_branch_restricted BOOLEAN,
  p_branch_ids UUID[]
)
RETURNS TABLE (
  id UUID,
  name TEXT,
  course_id UUID,
  branch_id UUID,
  course_name TEXT
)
LANGUAGE sql
STABLE
AS $function$
  SELECT DISTINCT b.id, b.name::TEXT, b.course_id, b.branch_id, c.name::TEXT
  FROM public.batches b
  JOIN public.institute_users iu
    ON iu.id = p_teacher_id AND iu.institute_id = p_institute_id
  LEFT JOIN public.courses c
    ON c.id = b.course_id AND c.institute_id = b.institute_id
  WHERE b.institute_id = p_institute_id
    AND (
      b.teacher_id = p_teacher_id
      OR LOWER(TRIM(COALESCE(b.teacher_name, ''))) = LOWER(TRIM(iu.name))
      OR b.id = ANY(p_batch_ids)
    )
    AND (NOT p_branch_restricted OR b.branch_id = ANY(p_branch_ids))
  ORDER BY 5, 2;
$function$;

CREATE OR REPLACE FUNCTION public.attendance_employee_register(
  p_institute_id UUID,
  p_date DATE,
  p_category TEXT,
  p_branch_restricted BOOLEAN,
  p_branch_ids UUID[]
)
RETURNS TABLE (holiday BOOLEAN, employees JSONB)
LANGUAGE sql
STABLE
AS $function$
  WITH employee_rows AS (
    SELECT u.id, u.name, u.email, u.phone, u.role_name, u.designation,
           COALESCE(ta.status, sa.status) AS attendance_status,
           COALESCE(ta.check_in_time, sa.check_in_time) AS check_in_time,
           COALESCE(ta.check_out_time, sa.check_out_time) AS check_out_time,
           COALESCE(ta.break_minutes, sa.break_minutes) AS break_minutes,
           COALESCE(ta.late_minutes, sa.late_minutes) AS late_minutes,
           COALESCE(ta.early_departure_minutes, sa.early_departure_minutes) AS early_departure_minutes,
           COALESCE(ta.working_minutes, sa.working_minutes) AS working_minutes,
           COALESCE(ta.overtime_minutes, sa.overtime_minutes) AS overtime_minutes,
           COALESCE(ta.remarks, sa.remarks) AS remarks
    FROM public.institute_users u
    LEFT JOIN public.teacher_attendance ta
      ON p_category = 'teacher'
     AND ta.teacher_id = u.id
     AND ta.institute_id = u.institute_id
     AND ta.attendance_date = p_date
    LEFT JOIN public.staff_attendance sa
      ON p_category = 'staff'
     AND sa.employee_id = u.id
     AND sa.institute_id = u.institute_id
     AND sa.attendance_date = p_date
    WHERE u.institute_id = p_institute_id
      AND u.is_active = TRUE
      AND (
        (p_category = 'teacher'
          AND LOWER(CONCAT_WS(' ', NULLIF(u.role_name, ''), NULLIF(u.designation, '')))
              ~ '(teacher|faculty|lecturer|instructor|professor|tutor)')
        OR
        (p_category = 'staff'
          AND LOWER(CONCAT_WS(' ', NULLIF(u.role_name, ''), NULLIF(u.designation, '')))
              !~ '(teacher|faculty|lecturer|instructor|professor|tutor)')
      )
      AND (
        NOT p_branch_restricted
        OR COALESCE(u.branch_ids, '[]'::jsonb) = '[]'::jsonb
        OR EXISTS (
          SELECT 1
          FROM jsonb_array_elements_text(COALESCE(u.branch_ids, '[]'::jsonb)) AS assigned(branch_id)
          WHERE assigned.branch_id = ANY(ARRAY(SELECT unnest(p_branch_ids)::TEXT))
        )
      )
  )
  SELECT public.attendance_is_holiday(p_institute_id, p_date, 'staff'),
         COALESCE((SELECT jsonb_agg(to_jsonb(e) ORDER BY e.name) FROM employee_rows e), '[]'::jsonb);
$function$;

CREATE OR REPLACE FUNCTION public.attendance_validate_employee_entries(
  p_institute_id UUID,
  p_employee_ids UUID[],
  p_branch_id UUID,
  p_category TEXT,
  p_branch_restricted BOOLEAN,
  p_branch_ids UUID[],
  p_date DATE
)
RETURNS TEXT
LANGUAGE plpgsql
STABLE
AS $function$
DECLARE
  v_employee_count INTEGER;
BEGIN
  IF public.attendance_is_holiday(p_institute_id, p_date, 'staff') THEN
    RETURN 'holiday';
  END IF;

  IF p_branch_id IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM public.branches
       WHERE id = p_branch_id AND institute_id = p_institute_id
     ) THEN
    RETURN 'branch_not_found';
  END IF;

  SELECT COUNT(DISTINCT u.id)::INTEGER
  INTO v_employee_count
  FROM public.institute_users u
  WHERE u.institute_id = p_institute_id
    AND u.id = ANY(p_employee_ids)
    AND u.is_active = TRUE
    AND (
      (p_category = 'teacher'
        AND LOWER(CONCAT_WS(' ', NULLIF(u.role_name, ''), NULLIF(u.designation, '')))
            ~ '(teacher|faculty|lecturer|instructor|professor|tutor)')
      OR
      (p_category = 'staff'
        AND LOWER(CONCAT_WS(' ', NULLIF(u.role_name, ''), NULLIF(u.designation, '')))
            !~ '(teacher|faculty|lecturer|instructor|professor|tutor)')
    )
    AND (
      p_branch_id IS NULL
      OR COALESCE(u.branch_ids, '[]'::jsonb) = '[]'::jsonb
      OR u.branch_ids @> jsonb_build_array(p_branch_id::TEXT)
    )
    AND (
      NOT p_branch_restricted
      OR COALESCE(u.branch_ids, '[]'::jsonb) = '[]'::jsonb
      OR EXISTS (
        SELECT 1
        FROM jsonb_array_elements_text(COALESCE(u.branch_ids, '[]'::jsonb)) AS assigned(branch_id)
        WHERE assigned.branch_id = ANY(ARRAY(SELECT unnest(p_branch_ids)::TEXT))
      )
    );

  IF v_employee_count <> cardinality(p_employee_ids) THEN
    RETURN 'invalid_employee';
  END IF;

  RETURN 'valid';
END;
$function$;

CREATE OR REPLACE FUNCTION public.attendance_save_employee_entries(
  p_institute_id UUID,
  p_marked_by UUID,
  p_branch_id UUID,
  p_category TEXT,
  p_date DATE,
  p_entries JSONB
)
RETURNS VOID
LANGUAGE plpgsql
AS $function$
DECLARE
  v_entry JSONB;
BEGIN
  FOR v_entry IN SELECT value FROM jsonb_array_elements(p_entries)
  LOOP
    IF p_category = 'teacher' THEN
      INSERT INTO public.teacher_attendance (
        institute_id, branch_id, teacher_id, attendance_date, status,
        check_in_time, check_out_time, break_minutes, working_minutes,
        overtime_minutes, remarks, marked_by
      ) VALUES (
        p_institute_id, p_branch_id, (v_entry->>'employee_id')::UUID, p_date,
        v_entry->>'status',
        NULLIF(v_entry->>'check_in_time', '')::TIMESTAMPTZ,
        NULLIF(v_entry->>'check_out_time', '')::TIMESTAMPTZ,
        COALESCE((v_entry->>'break_minutes')::INTEGER, 0),
        COALESCE((v_entry->>'working_minutes')::INTEGER, 0),
        COALESCE((v_entry->>'overtime_minutes')::INTEGER, 0),
        NULLIF(v_entry->>'remarks', ''), p_marked_by
      )
      ON CONFLICT (institute_id, teacher_id, attendance_date)
      DO UPDATE SET
        branch_id = EXCLUDED.branch_id,
        status = EXCLUDED.status,
        check_in_time = EXCLUDED.check_in_time,
        check_out_time = EXCLUDED.check_out_time,
        break_minutes = EXCLUDED.break_minutes,
        working_minutes = EXCLUDED.working_minutes,
        overtime_minutes = EXCLUDED.overtime_minutes,
        remarks = EXCLUDED.remarks,
        marked_by = EXCLUDED.marked_by,
        updated_at = NOW();
    ELSE
      INSERT INTO public.staff_attendance (
        institute_id, branch_id, employee_id, attendance_date, status,
        check_in_time, check_out_time, break_minutes, working_minutes,
        overtime_minutes, remarks, marked_by
      ) VALUES (
        p_institute_id, p_branch_id, (v_entry->>'employee_id')::UUID, p_date,
        v_entry->>'status',
        NULLIF(v_entry->>'check_in_time', '')::TIMESTAMPTZ,
        NULLIF(v_entry->>'check_out_time', '')::TIMESTAMPTZ,
        COALESCE((v_entry->>'break_minutes')::INTEGER, 0),
        COALESCE((v_entry->>'working_minutes')::INTEGER, 0),
        COALESCE((v_entry->>'overtime_minutes')::INTEGER, 0),
        NULLIF(v_entry->>'remarks', ''), p_marked_by
      )
      ON CONFLICT (institute_id, employee_id, attendance_date)
      DO UPDATE SET
        branch_id = EXCLUDED.branch_id,
        status = EXCLUDED.status,
        check_in_time = EXCLUDED.check_in_time,
        check_out_time = EXCLUDED.check_out_time,
        break_minutes = EXCLUDED.break_minutes,
        working_minutes = EXCLUDED.working_minutes,
        overtime_minutes = EXCLUDED.overtime_minutes,
        remarks = EXCLUDED.remarks,
        marked_by = EXCLUDED.marked_by,
        updated_at = NOW();
    END IF;
  END LOOP;
END;
$function$;

CREATE OR REPLACE FUNCTION public.attendance_save_employee_register(
  p_institute_id UUID,
  p_marked_by UUID,
  p_branch_id UUID,
  p_category TEXT,
  p_branch_restricted BOOLEAN,
  p_branch_ids UUID[],
  p_date DATE,
  p_entries JSONB
)
RETURNS TEXT
LANGUAGE plpgsql
AS $function$
DECLARE
  v_result TEXT;
  v_employee_ids UUID[];
BEGIN
  SELECT ARRAY_AGG((entry->>'employee_id')::UUID)
  INTO v_employee_ids
  FROM jsonb_array_elements(p_entries) AS entries(entry);

  v_result := public.attendance_validate_employee_entries(
    p_institute_id, v_employee_ids, p_branch_id, p_category,
    p_branch_restricted, p_branch_ids, p_date
  );
  IF v_result <> 'valid' THEN
    RETURN v_result;
  END IF;

  PERFORM public.attendance_save_employee_entries(
    p_institute_id, p_marked_by, p_branch_id, p_category, p_date, p_entries
  );
  RETURN 'saved';
END;
$function$;

CREATE OR REPLACE FUNCTION public.attendance_leave_dashboard(
  p_institute_id UUID,
  p_year_start DATE,
  p_next_year_start DATE
)
RETURNS JSONB
LANGUAGE sql
STABLE
AS $function$
  SELECT jsonb_build_object(
    'types', COALESCE((
      SELECT jsonb_agg(to_jsonb(t) ORDER BY t.name)
      FROM public.employee_leave_types t
      WHERE t.institute_id = p_institute_id AND t.is_active = TRUE
    ), '[]'::jsonb),
    'leaves', COALESCE((
      SELECT jsonb_agg(to_jsonb(l) ORDER BY l.created_at DESC)
      FROM (
        SELECT lr.*,
               COALESCE(s.name, u.name) AS applicant_name,
               COALESCE(u.email, s.email) AS applicant_email,
               CASE WHEN lr.applicant_type = 'student' THEN s.student_id ELSE NULL END AS applicant_identifier,
               lt.name AS leave_type_name, reviewer.name AS reviewer_name
        FROM public.employee_leave_requests lr
        LEFT JOIN public.institute_users u ON u.id = lr.employee_id
        LEFT JOIN public.students s ON s.id = lr.student_id
        JOIN public.employee_leave_types lt ON lt.id = lr.leave_type_id
        LEFT JOIN public.institute_users reviewer ON reviewer.id = lr.reviewed_by
        WHERE lr.institute_id = p_institute_id
          AND (
            p_year_start IS NULL
            OR (lr.start_date < p_next_year_start AND lr.end_date >= p_year_start)
          )
        ORDER BY lr.created_at DESC
        LIMIT CASE WHEN p_year_start IS NULL THEN 500 ELSE NULL::INTEGER END
      ) l
    ), '[]'::jsonb),
    'staff', COALESCE((
      SELECT jsonb_agg(to_jsonb(u) ORDER BY u.name)
      FROM (
        SELECT id, name, email, role_name, designation
        FROM public.institute_users
        WHERE institute_id = p_institute_id AND is_active = TRUE
      ) u
    ), '[]'::jsonb),
    'students', COALESCE((
      SELECT jsonb_agg(to_jsonb(s) ORDER BY COALESCE(s.identifier, s.name))
      FROM (
        SELECT id, name, student_id AS identifier, roll_number
        FROM public.students
        WHERE institute_id = p_institute_id
          AND LOWER(COALESCE(status, 'active')) = 'active'
      ) s
    ), '[]'::jsonb)
  );
$function$;

CREATE OR REPLACE FUNCTION public.attendance_create_leave_request(
  p_institute_id UUID,
  p_branch_id UUID,
  p_applicant_type TEXT,
  p_applicant_id UUID,
  p_leave_type_id UUID,
  p_start_date DATE,
  p_end_date DATE,
  p_reason TEXT,
  p_document_url TEXT
)
RETURNS SETOF public.employee_leave_requests
LANGUAGE sql
AS $function$
  INSERT INTO public.employee_leave_requests (
    institute_id, branch_id, applicant_type, employee_id, student_id, leave_type_id,
    start_date, end_date, reason, supporting_document_url
  )
  SELECT p_institute_id, p_branch_id, p_applicant_type,
         CASE WHEN p_applicant_type = 'staff' THEN p_applicant_id ELSE NULL END,
         CASE WHEN p_applicant_type = 'student' THEN p_applicant_id ELSE NULL END,
         p_leave_type_id, p_start_date, p_end_date, p_reason, p_document_url
  WHERE EXISTS (
    SELECT 1 FROM public.employee_leave_types
    WHERE id = p_leave_type_id AND institute_id = p_institute_id AND is_active = TRUE
  )
    AND (
      p_branch_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.branches
        WHERE id = p_branch_id AND institute_id = p_institute_id
      )
    )
    AND (
      (p_applicant_type = 'staff' AND EXISTS (
        SELECT 1 FROM public.institute_users
        WHERE id = p_applicant_id AND institute_id = p_institute_id AND is_active = TRUE
      ))
      OR
      (p_applicant_type = 'student' AND EXISTS (
        SELECT 1 FROM public.students
        WHERE id = p_applicant_id AND institute_id = p_institute_id
          AND LOWER(COALESCE(status, 'active')) = 'active'
      ))
    )
  RETURNING *;
$function$;

CREATE OR REPLACE FUNCTION public.attendance_review_leave_request(
  p_leave_id UUID,
  p_institute_id UUID,
  p_reviewer_id UUID,
  p_status TEXT,
  p_review_remarks TEXT
)
RETURNS TABLE (outcome TEXT, request_data JSONB)
LANGUAGE plpgsql
AS $function$
DECLARE
  v_request RECORD;
  v_updated public.employee_leave_requests%ROWTYPE;
BEGIN
  SELECT applicant_type, employee_id, status
  INTO v_request
  FROM public.employee_leave_requests
  WHERE id = p_leave_id AND institute_id = p_institute_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::TEXT, NULL::JSONB;
    RETURN;
  END IF;

  IF v_request.applicant_type = 'staff' AND v_request.employee_id = p_reviewer_id THEN
    RETURN QUERY SELECT 'self_review'::TEXT, NULL::JSONB;
    RETURN;
  END IF;

  IF v_request.status <> 'pending' THEN
    RETURN QUERY SELECT 'already_reviewed'::TEXT, NULL::JSONB;
    RETURN;
  END IF;

  UPDATE public.employee_leave_requests
  SET status = p_status,
      reviewed_by = p_reviewer_id,
      review_remarks = NULLIF(p_review_remarks, ''),
      reviewed_at = NOW(),
      updated_at = NOW()
  WHERE id = p_leave_id AND institute_id = p_institute_id
  RETURNING * INTO v_updated;

  RETURN QUERY SELECT 'updated'::TEXT, to_jsonb(v_updated);
END;
$function$;

CREATE OR REPLACE FUNCTION public.attendance_write_audit_log(
  p_institute_id UUID,
  p_user_id UUID,
  p_action TEXT,
  p_description TEXT
)
RETURNS VOID
LANGUAGE sql
AS $function$
  INSERT INTO public.audit_logs (institute_id, user_id, user_name, module, action, description)
  VALUES (p_institute_id, p_user_id, 'Attendance', 'employee_leave', p_action, p_description);
$function$;

CREATE OR REPLACE FUNCTION public.attendance_report_summary(
  p_institute_id UUID,
  p_date DATE
)
RETURNS JSONB
LANGUAGE sql
STABLE
AS $function$
  SELECT jsonb_build_object(
    'date', to_char(p_date, 'YYYY-MM-DD'),
    'students', (
      SELECT jsonb_build_object(
        'present', COUNT(*) FILTER (WHERE status = 'present')::TEXT,
        'absent', COUNT(*) FILTER (WHERE status = 'absent')::TEXT,
        'late', COUNT(*) FILTER (WHERE status = 'late')::TEXT,
        'leave_count', COUNT(*) FILTER (WHERE status IN ('leave', 'excused'))::TEXT
      )
      FROM public.student_attendance
      WHERE institute_id = p_institute_id AND attendance_date = p_date
    ),
    'teachers', (
      SELECT jsonb_build_object(
        'total', COUNT(*)::TEXT,
        'present', COUNT(*) FILTER (WHERE status = 'present')::TEXT,
        'absent', COUNT(*) FILTER (WHERE status = 'absent')::TEXT,
        'late', COUNT(*) FILTER (WHERE status = 'late')::TEXT
      )
      FROM public.teacher_attendance
      WHERE institute_id = p_institute_id AND attendance_date = p_date
    ),
    'staff', (
      SELECT jsonb_build_object(
        'total', COUNT(*)::TEXT,
        'present', COUNT(*) FILTER (WHERE status = 'present')::TEXT,
        'absent', COUNT(*) FILTER (WHERE status = 'absent')::TEXT,
        'late', COUNT(*) FILTER (WHERE status = 'late')::TEXT
      )
      FROM public.staff_attendance
      WHERE institute_id = p_institute_id AND attendance_date = p_date
    )
  );
$function$;

COMMIT;
