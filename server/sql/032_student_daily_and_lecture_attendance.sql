BEGIN;

ALTER TABLE public.student_attendance
  ADD COLUMN IF NOT EXISTS timetable_slot_id UUID;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'student_attendance_timetable_slot_id_fkey'
      AND conrelid = 'public.student_attendance'::regclass
  ) THEN
    ALTER TABLE public.student_attendance
      ADD CONSTRAINT student_attendance_timetable_slot_id_fkey
      FOREIGN KEY (timetable_slot_id) REFERENCES public.timetable_slots(id) ON DELETE SET NULL;
  END IF;
END $$;

DROP INDEX IF EXISTS public.idx_student_attendance_unique_session;
CREATE UNIQUE INDEX idx_student_attendance_unique_session
  ON public.student_attendance (
    institute_id,
    student_id,
    attendance_date,
    COALESCE(batch_id, '00000000-0000-0000-0000-000000000000'::UUID),
    COALESCE(subject_id, '00000000-0000-0000-0000-000000000000'::UUID),
    COALESCE(timetable_slot_id, '00000000-0000-0000-0000-000000000000'::UUID)
  );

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

CREATE INDEX IF NOT EXISTS idx_student_daily_attendance_date
  ON public.student_daily_attendance (institute_id, attendance_date, branch_id);

CREATE OR REPLACE FUNCTION public.attendance_student_lecture_roster(
  p_institute_id UUID,
  p_date DATE,
  p_timetable_slot_id UUID,
  p_teacher_id UUID,
  p_branch_restricted BOOLEAN,
  p_branch_ids UUID[]
)
RETURNS TABLE (holiday BOOLEAN, roster JSONB)
LANGUAGE plpgsql
STABLE
AS $function$
DECLARE
  v_slot RECORD;
BEGIN
  SELECT slot.batch_id,
         COALESCE(slot.course_id, batch.course_id) AS course_id,
         slot.subject_id,
         COALESCE(slot.branch_id, batch.branch_id) AS branch_id
  INTO v_slot
  FROM public.timetable_slots AS slot
  JOIN public.batches AS batch
    ON batch.id = slot.batch_id AND batch.institute_id = slot.institute_id
  LEFT JOIN public.staff_profiles AS profile
    ON profile.id = slot.staff_id AND profile.institute_id = slot.institute_id
  WHERE slot.id = p_timetable_slot_id
    AND slot.institute_id = p_institute_id
    AND slot.is_active = TRUE
    AND (
      slot.class_date = p_date
      OR (
        slot.class_date IS NULL
        AND slot.day_of_week = EXTRACT(ISODOW FROM p_date)::SMALLINT
      )
    )
    AND (slot.teacher_user_id = p_teacher_id OR profile.user_id = p_teacher_id)
    AND (
      NOT p_branch_restricted
      OR COALESCE(slot.branch_id, batch.branch_id) = ANY(COALESCE(p_branch_ids, ARRAY[]::UUID[]))
    )
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN QUERY SELECT public.attendance_is_holiday(p_institute_id, p_date, 'students'), '[]'::JSONB;
    RETURN;
  END IF;

  RETURN QUERY
  WITH roster_data AS (
    SELECT DISTINCT ON (student.id)
           student.id,
           student.student_id,
           student.name,
           student.roll_number,
           COALESCE(enrollment.course_id, student.course_id, batch.course_id) AS course_id,
           COALESCE(enrollment.batch_id, student.batch_id) AS batch_id,
           COALESCE(enrollment.branch_id, student.branch_id, batch.branch_id) AS branch_id,
           course.name AS course_name,
           batch.name AS batch_name,
           attendance.status AS attendance_status,
           attendance.remarks AS attendance_remarks,
           attendance.timetable_slot_id,
           daily.check_in_time,
           daily.check_out_time
    FROM public.students AS student
    LEFT JOIN LATERAL (
      SELECT enrollment.id, enrollment.course_id, enrollment.batch_id, enrollment.branch_id,
             enrollment.subject_ids, enrollment.enrolled_at
      FROM public.student_enrollments AS enrollment
      WHERE enrollment.student_id = student.id
        AND enrollment.institute_id = student.institute_id
        AND enrollment.batch_id = v_slot.batch_id
        AND LOWER(COALESCE(enrollment.status, 'active')) = 'active'
        AND p_date BETWEEN enrollment.enrolled_at AND COALESCE(enrollment.completed_at, p_date)
      ORDER BY enrollment.enrolled_at DESC NULLS LAST, enrollment.updated_at DESC, enrollment.created_at DESC
      LIMIT 1
    ) AS enrollment ON TRUE
    LEFT JOIN public.batches AS batch
      ON batch.id = COALESCE(enrollment.batch_id, student.batch_id)
     AND batch.institute_id = student.institute_id
    LEFT JOIN public.courses AS course
      ON course.id = COALESCE(enrollment.course_id, student.course_id, batch.course_id)
     AND course.institute_id = student.institute_id
    LEFT JOIN public.student_attendance AS attendance
      ON attendance.student_id = student.id
     AND attendance.institute_id = student.institute_id
     AND attendance.attendance_date = p_date
     AND attendance.batch_id = v_slot.batch_id
     AND attendance.timetable_slot_id = p_timetable_slot_id
    LEFT JOIN public.student_daily_attendance AS daily
      ON daily.institute_id = student.institute_id
     AND daily.student_id = student.id
     AND daily.attendance_date = p_date
    WHERE student.institute_id = p_institute_id
      AND LOWER(COALESCE(student.status, 'active')) = 'active'
      AND (
        enrollment.id IS NOT NULL
        OR (
          student.batch_id = v_slot.batch_id
          AND NOT EXISTS (
            SELECT 1
            FROM public.student_enrollments AS other_enrollment
            WHERE other_enrollment.student_id = student.id
              AND other_enrollment.institute_id = student.institute_id
              AND other_enrollment.batch_id IS NOT NULL
              AND LOWER(COALESCE(other_enrollment.status, 'active')) = 'active'
              AND p_date BETWEEN other_enrollment.enrolled_at
                  AND COALESCE(other_enrollment.completed_at, p_date)
          )
        )
      )
      AND (
        v_slot.subject_id IS NULL
        OR enrollment.id IS NULL
        OR COALESCE(enrollment.subject_ids, '[]'::JSONB) = '[]'::JSONB
        OR COALESCE(enrollment.subject_ids, '[]'::JSONB)
           @> jsonb_build_array(v_slot.subject_id::TEXT)
      )
      AND (
        NOT p_branch_restricted
        OR COALESCE(enrollment.branch_id, student.branch_id, batch.branch_id)
           = ANY(COALESCE(p_branch_ids, ARRAY[]::UUID[]))
      )
    ORDER BY student.id, enrollment.enrolled_at DESC NULLS LAST
  )
  SELECT public.attendance_is_holiday(p_institute_id, p_date, 'students'),
         COALESCE(
           (SELECT jsonb_agg(to_jsonb(row_data) ORDER BY COALESCE(row_data.roll_number, row_data.student_id, row_data.name))
             FROM roster_data AS row_data),
           '[]'::JSONB
         );
END;
$function$;

CREATE OR REPLACE FUNCTION public.attendance_save_student_lecture_register(
  p_institute_id UUID,
  p_teacher_id UUID,
  p_date DATE,
  p_timetable_slot_id UUID,
  p_branch_restricted BOOLEAN,
  p_branch_ids UUID[],
  p_entries JSONB
)
RETURNS TEXT
LANGUAGE plpgsql
AS $function$
DECLARE
  v_slot RECORD;
  v_student_count INTEGER;
  v_entry JSONB;
  v_timezone TEXT := current_setting('TIMEZONE');
  v_local_now TIMESTAMP;
BEGIN
  IF public.attendance_is_holiday(p_institute_id, p_date, 'students') THEN
    RETURN 'holiday';
  END IF;

  SELECT slot.batch_id,
         COALESCE(slot.course_id, batch.course_id) AS course_id,
         slot.subject_id,
         COALESCE(slot.branch_id, batch.branch_id) AS branch_id,
         slot.end_time
  INTO v_slot
  FROM public.timetable_slots AS slot
  JOIN public.batches AS batch
    ON batch.id = slot.batch_id AND batch.institute_id = slot.institute_id
  LEFT JOIN public.staff_profiles AS profile
    ON profile.id = slot.staff_id AND profile.institute_id = slot.institute_id
  WHERE slot.id = p_timetable_slot_id
    AND slot.institute_id = p_institute_id
    AND slot.is_active = TRUE
    AND (
      slot.class_date = p_date
      OR (
        slot.class_date IS NULL
        AND slot.day_of_week = EXTRACT(ISODOW FROM p_date)::SMALLINT
      )
    )
    AND (slot.teacher_user_id = p_teacher_id OR profile.user_id = p_teacher_id)
    AND (
      NOT p_branch_restricted
      OR COALESCE(slot.branch_id, batch.branch_id) = ANY(COALESCE(p_branch_ids, ARRAY[]::UUID[]))
    )
  LIMIT 1
  FOR UPDATE OF slot;

  IF NOT FOUND THEN
    RETURN 'invalid_session';
  END IF;

  SELECT COALESCE(
           NULLIF(settings.system_wide_settings->>'timezone', ''),
           current_setting('TIMEZONE')
         )
  INTO v_timezone
  FROM public.institute_system_settings AS settings
  WHERE settings.institute_id = p_institute_id;

  v_local_now := CURRENT_TIMESTAMP AT TIME ZONE v_timezone;

  IF p_date > v_local_now::DATE THEN
    RETURN 'session_not_ended';
  END IF;
  IF p_date = v_local_now::DATE THEN
    IF (p_date + v_slot.end_time::TIME) > v_local_now THEN
      RETURN 'session_not_ended';
    END IF;
  END IF;

  SELECT COUNT(DISTINCT student.id)::INTEGER
  INTO v_student_count
  FROM public.students AS student
  LEFT JOIN LATERAL (
    SELECT enrollment.id, enrollment.course_id, enrollment.batch_id, enrollment.branch_id,
           enrollment.subject_ids
    FROM public.student_enrollments AS enrollment
    WHERE enrollment.student_id = student.id
      AND enrollment.institute_id = student.institute_id
      AND enrollment.batch_id = v_slot.batch_id
      AND LOWER(COALESCE(enrollment.status, 'active')) = 'active'
      AND p_date BETWEEN enrollment.enrolled_at AND COALESCE(enrollment.completed_at, p_date)
    ORDER BY enrollment.enrolled_at DESC NULLS LAST, enrollment.updated_at DESC, enrollment.created_at DESC
    LIMIT 1
  ) AS enrollment ON TRUE
  LEFT JOIN public.batches AS batch
    ON batch.id = COALESCE(enrollment.batch_id, student.batch_id)
   AND batch.institute_id = student.institute_id
  WHERE student.institute_id = p_institute_id
    AND student.id = ANY(ARRAY(
      SELECT (entry->>'student_id')::UUID
      FROM jsonb_array_elements(p_entries) AS entries(entry)
    ))
    AND LOWER(COALESCE(student.status, 'active')) = 'active'
    AND (
      enrollment.id IS NOT NULL
      OR (
        student.batch_id = v_slot.batch_id
        AND NOT EXISTS (
          SELECT 1
          FROM public.student_enrollments AS other_enrollment
          WHERE other_enrollment.student_id = student.id
            AND other_enrollment.institute_id = student.institute_id
            AND other_enrollment.batch_id IS NOT NULL
            AND LOWER(COALESCE(other_enrollment.status, 'active')) = 'active'
            AND p_date BETWEEN other_enrollment.enrolled_at
                AND COALESCE(other_enrollment.completed_at, p_date)
        )
      )
    )
    AND (
      v_slot.subject_id IS NULL
      OR enrollment.id IS NULL
      OR COALESCE(enrollment.subject_ids, '[]'::JSONB) = '[]'::JSONB
      OR COALESCE(enrollment.subject_ids, '[]'::JSONB)
         @> jsonb_build_array(v_slot.subject_id::TEXT)
    )
    AND (
      NOT p_branch_restricted
      OR COALESCE(enrollment.branch_id, student.branch_id, batch.branch_id)
         = ANY(COALESCE(p_branch_ids, ARRAY[]::UUID[]))
    );

  IF v_student_count <> jsonb_array_length(p_entries) THEN
    RETURN 'invalid_roster';
  END IF;

  FOR v_entry IN SELECT value FROM jsonb_array_elements(p_entries)
  LOOP
    INSERT INTO public.student_attendance (
      institute_id, student_id, course_id, batch_id, branch_id, subject_id,
      timetable_slot_id, attendance_date, status, remarks, marked_by
    )
    VALUES (
      p_institute_id,
      (v_entry->>'student_id')::UUID,
      v_slot.course_id,
      v_slot.batch_id,
      v_slot.branch_id,
      v_slot.subject_id,
      p_timetable_slot_id,
      p_date,
      v_entry->>'status',
      NULLIF(v_entry->>'remarks', ''),
      p_teacher_id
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
      course_id = EXCLUDED.course_id,
      batch_id = EXCLUDED.batch_id,
      branch_id = EXCLUDED.branch_id,
      subject_id = EXCLUDED.subject_id,
      timetable_slot_id = EXCLUDED.timetable_slot_id,
      status = EXCLUDED.status,
      remarks = EXCLUDED.remarks,
      marked_by = EXCLUDED.marked_by,
      updated_at = NOW();
  END LOOP;

  RETURN 'saved';
END;
$function$;

CREATE OR REPLACE FUNCTION public.attendance_scan_student_daily_qr(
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
  v_daily public.student_daily_attendance%ROWTYPE;
  v_now TIMESTAMPTZ := CLOCK_TIMESTAMP();
  v_attendance_date DATE := CURRENT_DATE;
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

  IF NOT FOUND OR v_token.member_type <> 'student' THEN
    RETURN jsonb_build_object('outcome', 'invalid_token');
  END IF;
  IF v_token.expires_at <= v_now THEN
    RETURN jsonb_build_object('outcome', 'expired');
  END IF;
  IF v_token.used_at IS NOT NULL THEN
    RETURN jsonb_build_object('outcome', 'already_used');
  END IF;
  IF p_is_admin IS NOT TRUE AND p_is_teacher IS NOT TRUE THEN
    RETURN jsonb_build_object('outcome', 'forbidden');
  END IF;

  SELECT student.id,
         student.name,
         COALESCE(enrollment.course_id, student.course_id, batch.course_id) AS course_id,
         COALESCE(enrollment.batch_id, student.batch_id) AS batch_id,
         COALESCE(enrollment.branch_id, student.branch_id, batch.branch_id) AS branch_id,
         batch.teacher_id,
         batch.teacher_name,
         scanner.name AS scanner_name
  INTO v_student
  FROM public.students AS student
  LEFT JOIN LATERAL (
    SELECT entry.course_id, entry.batch_id, entry.branch_id
    FROM public.student_enrollments AS entry
    WHERE entry.student_id = student.id
      AND entry.institute_id = student.institute_id
      AND LOWER(COALESCE(entry.status, 'active')) = 'active'
      AND v_attendance_date BETWEEN entry.enrolled_at AND COALESCE(entry.completed_at, v_attendance_date)
    ORDER BY entry.enrolled_at DESC NULLS LAST, entry.updated_at DESC, entry.created_at DESC
    LIMIT 1
  ) AS enrollment ON TRUE
  LEFT JOIN public.batches AS batch
    ON batch.id = COALESCE(enrollment.batch_id, student.batch_id)
   AND batch.institute_id = student.institute_id
  LEFT JOIN public.institute_users AS scanner
    ON scanner.id = p_scanner_id AND scanner.institute_id = p_institute_id
  WHERE student.id = v_token.member_id
    AND student.institute_id = p_institute_id
    AND LOWER(COALESCE(student.status, 'active')) = 'active';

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

  PERFORM pg_advisory_xact_lock(
    hashtext(p_institute_id::TEXT),
    hashtext('student:' || v_token.member_id::TEXT || ':' || v_attendance_date::TEXT)
  );

  UPDATE public.attendance_qr_tokens
  SET used_at = v_now, used_by = p_scanner_id
  WHERE token_hash = p_token_hash;

  SELECT daily.*
  INTO v_daily
  FROM public.student_daily_attendance AS daily
  WHERE daily.institute_id = p_institute_id
    AND daily.student_id = v_token.member_id
    AND daily.attendance_date = v_attendance_date
  FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO public.student_daily_attendance (
      institute_id, student_id, branch_id, attendance_date, status, check_in_time, marked_by
    )
    VALUES (
      p_institute_id, v_token.member_id, v_student.branch_id,
      v_attendance_date, 'present', v_now, p_scanner_id
    )
    RETURNING * INTO v_daily;

    RETURN jsonb_build_object(
      'outcome', 'student_check_in',
      'member_type', 'student',
      'name', v_student.name,
      'status', v_daily.status,
      'action', 'check_in',
      'attendance_date', TO_CHAR(v_attendance_date, 'YYYY-MM-DD'),
      'check_in_time', v_daily.check_in_time,
      'check_out_time', v_daily.check_out_time
    );
  END IF;

  IF v_daily.check_out_time IS NULL THEN
    UPDATE public.student_daily_attendance
    SET check_out_time = v_now,
        marked_by = p_scanner_id,
        updated_at = v_now
    WHERE id = v_daily.id
    RETURNING * INTO v_daily;

    RETURN jsonb_build_object(
      'outcome', 'student_check_out',
      'member_type', 'student',
      'name', v_student.name,
      'status', v_daily.status,
      'action', 'check_out',
      'attendance_date', TO_CHAR(v_attendance_date, 'YYYY-MM-DD'),
      'check_in_time', v_daily.check_in_time,
      'check_out_time', v_daily.check_out_time
    );
  END IF;

  RETURN jsonb_build_object(
    'outcome', 'student_already_complete',
    'member_type', 'student',
    'name', v_student.name,
    'status', v_daily.status,
    'attendance_date', TO_CHAR(v_attendance_date, 'YYYY-MM-DD'),
    'check_in_time', v_daily.check_in_time,
    'check_out_time', v_daily.check_out_time
  );
END;
$function$;

COMMIT;
