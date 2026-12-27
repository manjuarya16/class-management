CREATE TABLE IF NOT EXISTS public.attendance_qr_tokens (
  token_hash TEXT PRIMARY KEY CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  member_type TEXT NOT NULL CHECK (member_type IN ('student', 'teacher', 'staff')),
  member_id UUID NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  used_by UUID REFERENCES public.institute_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_attendance_qr_tokens_expiry
  ON public.attendance_qr_tokens (expires_at);

CREATE INDEX IF NOT EXISTS idx_attendance_qr_tokens_member
  ON public.attendance_qr_tokens (institute_id, member_type, member_id, expires_at);

CREATE OR REPLACE FUNCTION public.attendance_store_qr_token(
  p_institute_id UUID,
  p_member_type TEXT,
  p_member_id UUID,
  p_token_hash TEXT
)
RETURNS TIMESTAMPTZ
LANGUAGE plpgsql
AS $function$
DECLARE
  v_expires_at TIMESTAMPTZ;
BEGIN
  IF p_member_type NOT IN ('student', 'teacher', 'staff')
     OR p_token_hash !~ '^[0-9a-f]{64}$' THEN
    RETURN NULL;
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtext(p_institute_id::TEXT),
    hashtext(p_member_type || ':' || p_member_id::TEXT)
  );

  DELETE FROM public.attendance_qr_tokens
  WHERE institute_id = p_institute_id
    AND (
      expires_at < NOW() - INTERVAL '5 minutes'
      OR used_at < NOW() - INTERVAL '5 minutes'
    );

  UPDATE public.attendance_qr_tokens
  SET expires_at = NOW()
  WHERE institute_id = p_institute_id
    AND member_type = p_member_type
    AND member_id = p_member_id
    AND used_at IS NULL
    AND expires_at > NOW();

  INSERT INTO public.attendance_qr_tokens (
    token_hash, institute_id, member_type, member_id, expires_at
  )
  VALUES (
    p_token_hash, p_institute_id, p_member_type, p_member_id, NOW() + INTERVAL '60 seconds'
  )
  RETURNING expires_at INTO v_expires_at;

  RETURN v_expires_at;
END;
$function$;

CREATE OR REPLACE FUNCTION public.attendance_issue_student_qr_token(
  p_institute_id UUID,
  p_applicant_id UUID,
  p_application_id UUID,
  p_token_hash TEXT
)
RETURNS TIMESTAMPTZ
LANGUAGE plpgsql
AS $function$
DECLARE
  v_student_id UUID;
BEGIN
  SELECT s.id
  INTO v_student_id
  FROM public.students AS s
  WHERE s.institute_id = p_institute_id
    AND s.applicant_id = p_applicant_id
    AND (p_application_id IS NULL OR s.application_id = p_application_id)
    AND LOWER(COALESCE(s.status, 'active')) = 'active'
  ORDER BY s.created_at DESC
  LIMIT 1;

  IF v_student_id IS NULL THEN
    RETURN NULL;
  END IF;

  RETURN public.attendance_store_qr_token(
    p_institute_id, 'student', v_student_id, p_token_hash
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.attendance_issue_employee_qr_token(
  p_institute_id UUID,
  p_employee_id UUID,
  p_token_hash TEXT
)
RETURNS TIMESTAMPTZ
LANGUAGE plpgsql
AS $function$
DECLARE
  v_member_type TEXT;
BEGIN
  SELECT CASE
           WHEN LOWER(CONCAT_WS(' ', NULLIF(iu.role_name, ''), NULLIF(iu.designation, '')))
                ~ '(teacher|faculty|lecturer|instructor|professor|tutor)'
             THEN 'teacher'
           ELSE 'staff'
         END
  INTO v_member_type
  FROM public.institute_users AS iu
  WHERE iu.id = p_employee_id
    AND iu.institute_id = p_institute_id
    AND iu.is_active = TRUE;

  IF v_member_type IS NULL THEN
    RETURN NULL;
  END IF;

  RETURN public.attendance_store_qr_token(
    p_institute_id, v_member_type, p_employee_id, p_token_hash
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.attendance_scan_qr_token(
  p_institute_id UUID,
  p_scanner_id UUID,
  p_is_admin BOOLEAN,
  p_is_teacher BOOLEAN,
  p_branch_restricted BOOLEAN,
  p_branch_ids UUID[],
  p_batch_ids UUID[],
  p_token_hash TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
AS $function$
DECLARE
  v_token public.attendance_qr_tokens%ROWTYPE;
  v_student RECORD;
  v_employee RECORD;
  v_attendance RECORD;
  v_now TIMESTAMPTZ := CLOCK_TIMESTAMP();
  v_attendance_date DATE := CURRENT_DATE;
  v_branch_id UUID;
  v_working_minutes INTEGER;
  v_rows INTEGER;
  v_action TEXT;
BEGIN
  IF COALESCE(p_token_hash, '') !~ '^[0-9a-f]{64}$' THEN
    RETURN jsonb_build_object('outcome', 'invalid_token');
  END IF;

  SELECT token.*
  INTO v_token
  FROM public.attendance_qr_tokens AS token
  WHERE token.token_hash = p_token_hash
    AND token.institute_id = p_institute_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('outcome', 'invalid_token');
  END IF;
  IF v_token.expires_at <= v_now THEN
    RETURN jsonb_build_object('outcome', 'expired');
  END IF;
  IF v_token.used_at IS NOT NULL THEN
    RETURN jsonb_build_object('outcome', 'already_used');
  END IF;

  IF v_token.member_type = 'student' THEN
    IF p_is_admin IS NOT TRUE AND p_is_teacher IS NOT TRUE THEN
      RETURN jsonb_build_object('outcome', 'forbidden');
    END IF;

    SELECT s.id,
           s.name,
           COALESCE(enrollment.course_id, s.course_id, batch.course_id) AS course_id,
           COALESCE(enrollment.batch_id, s.batch_id) AS batch_id,
           COALESCE(enrollment.branch_id, s.branch_id, batch.branch_id) AS branch_id,
           batch.teacher_id,
           batch.teacher_name,
           scanner.name AS scanner_name
    INTO v_student
    FROM public.students AS s
    LEFT JOIN LATERAL (
      SELECT e.course_id, e.batch_id, e.branch_id
      FROM public.student_enrollments AS e
      WHERE e.student_id = s.id
        AND e.institute_id = s.institute_id
        AND LOWER(COALESCE(e.status, 'active')) = 'active'
        AND v_attendance_date BETWEEN e.enrolled_at AND COALESCE(e.completed_at, v_attendance_date)
      ORDER BY e.enrolled_at DESC NULLS LAST, e.updated_at DESC, e.created_at DESC
      LIMIT 1
    ) AS enrollment ON TRUE
    LEFT JOIN public.batches AS batch
      ON batch.id = COALESCE(enrollment.batch_id, s.batch_id)
     AND batch.institute_id = s.institute_id
    LEFT JOIN public.institute_users AS scanner
      ON scanner.id = p_scanner_id
     AND scanner.institute_id = p_institute_id
    WHERE s.id = v_token.member_id
      AND s.institute_id = p_institute_id
      AND LOWER(COALESCE(s.status, 'active')) = 'active';

    IF NOT FOUND THEN
      RETURN jsonb_build_object('outcome', 'member_not_found');
    END IF;

    IF p_branch_restricted IS TRUE
       AND NOT (v_student.branch_id = ANY(COALESCE(p_branch_ids, ARRAY[]::UUID[]))) THEN
      RETURN jsonb_build_object('outcome', 'forbidden');
    END IF;

    IF p_is_admin IS NOT TRUE AND (
      v_student.batch_id IS NULL
      OR NOT EXISTS (
        SELECT 1
        FROM public.batches AS batch
        WHERE batch.id = v_student.batch_id
          AND batch.institute_id = p_institute_id
          AND (
            batch.teacher_id = p_scanner_id
            OR (
              NULLIF(TRIM(batch.teacher_name), '') IS NOT NULL
              AND LOWER(TRIM(batch.teacher_name)) = LOWER(TRIM(COALESCE(v_student.scanner_name, '')))
            )
            OR batch.id = ANY(COALESCE(p_batch_ids, ARRAY[]::UUID[]))
          )
      )
    ) THEN
      RETURN jsonb_build_object('outcome', 'forbidden');
    END IF;

    IF public.attendance_is_holiday(p_institute_id, v_attendance_date, 'students') THEN
      RETURN jsonb_build_object('outcome', 'holiday');
    END IF;

    UPDATE public.attendance_qr_tokens
    SET used_at = v_now, used_by = p_scanner_id
    WHERE token_hash = p_token_hash;

    INSERT INTO public.student_attendance (
      institute_id, student_id, course_id, batch_id, branch_id, subject_id,
      attendance_date, status, remarks, marked_by
    )
    VALUES (
      p_institute_id, v_student.id, v_student.course_id, v_student.batch_id,
      v_student.branch_id, NULL, v_attendance_date, 'present', 'QR attendance',
      p_scanner_id
    )
    ON CONFLICT (
      institute_id, student_id, attendance_date,
      (COALESCE(batch_id, '00000000-0000-0000-0000-000000000000'::UUID)),
      (COALESCE(subject_id, '00000000-0000-0000-0000-000000000000'::UUID))
    ) DO NOTHING;

    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows = 0 THEN
      SELECT attendance.status
      INTO v_attendance
      FROM public.student_attendance AS attendance
      WHERE attendance.institute_id = p_institute_id
        AND attendance.student_id = v_student.id
        AND attendance.attendance_date = v_attendance_date
        AND attendance.batch_id IS NOT DISTINCT FROM v_student.batch_id
        AND attendance.subject_id IS NULL;
      RETURN jsonb_build_object(
        'outcome', 'already_marked',
        'member_type', 'student',
        'name', v_student.name,
        'status', v_attendance.status,
        'attendance_date', TO_CHAR(v_attendance_date, 'YYYY-MM-DD')
      );
    END IF;

    RETURN jsonb_build_object(
      'outcome', 'student_marked',
      'member_type', 'student',
      'name', v_student.name,
      'status', 'present',
      'attendance_date', TO_CHAR(v_attendance_date, 'YYYY-MM-DD')
    );
  END IF;

  IF p_is_admin IS NOT TRUE THEN
    RETURN jsonb_build_object('outcome', 'forbidden');
  END IF;

  SELECT iu.id,
         iu.name,
         iu.role_name,
         iu.designation,
         COALESCE(iu.branch_ids, '[]'::JSONB) AS branch_ids,
         CASE
           WHEN LOWER(CONCAT_WS(' ', NULLIF(iu.role_name, ''), NULLIF(iu.designation, '')))
                ~ '(teacher|faculty|lecturer|instructor|professor|tutor)'
             THEN 'teacher'
           ELSE 'staff'
         END AS employee_type
  INTO v_employee
  FROM public.institute_users AS iu
  WHERE iu.id = v_token.member_id
    AND iu.institute_id = p_institute_id
    AND iu.is_active = TRUE;

  IF NOT FOUND OR v_employee.employee_type <> v_token.member_type THEN
    RETURN jsonb_build_object('outcome', 'member_not_found');
  END IF;

  IF p_branch_restricted IS TRUE
     AND jsonb_typeof(v_employee.branch_ids) = 'array'
     AND jsonb_array_length(v_employee.branch_ids) > 0
     AND NOT EXISTS (
       SELECT 1
       FROM jsonb_array_elements_text(v_employee.branch_ids) AS assigned(branch_id)
       WHERE assigned.branch_id = ANY(
         ARRAY(SELECT UNNEST(COALESCE(p_branch_ids, ARRAY[]::UUID[]))::TEXT)
       )
     ) THEN
    RETURN jsonb_build_object('outcome', 'forbidden');
  END IF;

  SELECT assigned.branch_id::UUID
  INTO v_branch_id
  FROM jsonb_array_elements_text(v_employee.branch_ids) AS assigned(branch_id)
  WHERE assigned.branch_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND (
      p_branch_restricted IS NOT TRUE
      OR assigned.branch_id = ANY(
        ARRAY(SELECT UNNEST(COALESCE(p_branch_ids, ARRAY[]::UUID[]))::TEXT)
      )
    )
  LIMIT 1;

  IF public.attendance_is_holiday(p_institute_id, v_attendance_date, 'staff') THEN
    RETURN jsonb_build_object('outcome', 'holiday');
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtext(p_institute_id::TEXT),
    hashtext(v_token.member_type || ':' || v_token.member_id::TEXT || ':' || v_attendance_date::TEXT)
  );

  UPDATE public.attendance_qr_tokens
  SET used_at = v_now, used_by = p_scanner_id
  WHERE token_hash = p_token_hash;

  IF v_token.member_type = 'teacher' THEN
    SELECT attendance.status, attendance.check_in_time, attendance.check_out_time,
           attendance.break_minutes
    INTO v_attendance
    FROM public.teacher_attendance AS attendance
    WHERE attendance.institute_id = p_institute_id
      AND attendance.teacher_id = v_token.member_id
      AND attendance.attendance_date = v_attendance_date
    FOR UPDATE;

    IF NOT FOUND THEN
      INSERT INTO public.teacher_attendance (
        institute_id, branch_id, teacher_id, attendance_date, status,
        check_in_time, marked_by
      )
      VALUES (
        p_institute_id, v_branch_id, v_token.member_id, v_attendance_date,
        'present', v_now, p_scanner_id
      );
      v_action := 'check_in';
      v_attendance.status := 'present';
    ELSIF v_attendance.check_in_time IS NULL THEN
      UPDATE public.teacher_attendance
      SET branch_id = COALESCE(branch_id, v_branch_id),
          status = 'present',
          check_in_time = v_now,
          marked_by = p_scanner_id,
          updated_at = v_now
      WHERE institute_id = p_institute_id
        AND teacher_id = v_token.member_id
        AND attendance_date = v_attendance_date;
      v_action := 'check_in';
      v_attendance.status := 'present';
      v_attendance.check_in_time := v_now;
    ELSIF v_attendance.check_out_time IS NULL THEN
      v_working_minutes := GREATEST(
        0,
        FLOOR(EXTRACT(EPOCH FROM (v_now - v_attendance.check_in_time)) / 60)::INTEGER
          - COALESCE(v_attendance.break_minutes, 0)
      );
      UPDATE public.teacher_attendance
      SET check_out_time = v_now,
          working_minutes = v_working_minutes,
          overtime_minutes = GREATEST(0, v_working_minutes - 480),
          marked_by = p_scanner_id,
          updated_at = v_now
      WHERE institute_id = p_institute_id
        AND teacher_id = v_token.member_id
        AND attendance_date = v_attendance_date;
      v_action := 'check_out';
      v_attendance.check_out_time := v_now;
    ELSE
      RETURN jsonb_build_object(
        'outcome', 'already_complete',
        'member_type', v_token.member_type,
        'name', v_employee.name,
        'status', v_attendance.status
      );
    END IF;
  ELSE
    SELECT attendance.status, attendance.check_in_time, attendance.check_out_time,
           attendance.break_minutes
    INTO v_attendance
    FROM public.staff_attendance AS attendance
    WHERE attendance.institute_id = p_institute_id
      AND attendance.employee_id = v_token.member_id
      AND attendance.attendance_date = v_attendance_date
    FOR UPDATE;

    IF NOT FOUND THEN
      INSERT INTO public.staff_attendance (
        institute_id, branch_id, employee_id, attendance_date, status,
        check_in_time, marked_by
      )
      VALUES (
        p_institute_id, v_branch_id, v_token.member_id, v_attendance_date,
        'present', v_now, p_scanner_id
      );
      v_action := 'check_in';
      v_attendance.status := 'present';
    ELSIF v_attendance.check_in_time IS NULL THEN
      UPDATE public.staff_attendance
      SET branch_id = COALESCE(branch_id, v_branch_id),
          status = 'present',
          check_in_time = v_now,
          marked_by = p_scanner_id,
          updated_at = v_now
      WHERE institute_id = p_institute_id
        AND employee_id = v_token.member_id
        AND attendance_date = v_attendance_date;
      v_action := 'check_in';
      v_attendance.status := 'present';
      v_attendance.check_in_time := v_now;
    ELSIF v_attendance.check_out_time IS NULL THEN
      v_working_minutes := GREATEST(
        0,
        FLOOR(EXTRACT(EPOCH FROM (v_now - v_attendance.check_in_time)) / 60)::INTEGER
          - COALESCE(v_attendance.break_minutes, 0)
      );
      UPDATE public.staff_attendance
      SET check_out_time = v_now,
          working_minutes = v_working_minutes,
          overtime_minutes = GREATEST(0, v_working_minutes - 480),
          marked_by = p_scanner_id,
          updated_at = v_now
      WHERE institute_id = p_institute_id
        AND employee_id = v_token.member_id
        AND attendance_date = v_attendance_date;
      v_action := 'check_out';
      v_attendance.check_out_time := v_now;
    ELSE
      RETURN jsonb_build_object(
        'outcome', 'already_complete',
        'member_type', v_token.member_type,
        'name', v_employee.name,
        'status', v_attendance.status
      );
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'outcome', 'employee_' || v_action,
    'member_type', v_token.member_type,
    'name', v_employee.name,
    'status', 'present',
    'action', v_action,
    'check_in_time', v_attendance.check_in_time,
    'check_out_time', v_attendance.check_out_time,
    'attendance_date', TO_CHAR(v_attendance_date, 'YYYY-MM-DD')
  );
END;
$function$;
