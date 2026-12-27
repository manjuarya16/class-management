BEGIN;

ALTER TABLE public.student_attendance
  ADD COLUMN IF NOT EXISTS marked_at TIMESTAMPTZ;

ALTER TABLE public.student_attendance
  ALTER COLUMN marked_at SET DEFAULT NOW();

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
           sa.marked_at AS attendance_marked_at,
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

COMMIT;
