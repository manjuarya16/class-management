BEGIN;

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
           COALESCE(u.branch_ids, '[]'::jsonb) AS branch_ids,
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

COMMIT;
