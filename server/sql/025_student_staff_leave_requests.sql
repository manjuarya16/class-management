-- Extend leave requests to support students and institute staff.

ALTER TABLE public.employee_leave_requests
  ADD COLUMN IF NOT EXISTS applicant_type VARCHAR(20) NOT NULL DEFAULT 'staff',
  ADD COLUMN IF NOT EXISTS student_id UUID;

ALTER TABLE public.employee_leave_requests
  ALTER COLUMN employee_id DROP NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'employee_leave_requests_student_id_fkey'
      AND conrelid = 'public.employee_leave_requests'::regclass
  ) THEN
    ALTER TABLE public.employee_leave_requests
      ADD CONSTRAINT employee_leave_requests_student_id_fkey
      FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'employee_leave_requests_applicant_type_check'
      AND conrelid = 'public.employee_leave_requests'::regclass
  ) THEN
    ALTER TABLE public.employee_leave_requests
      ADD CONSTRAINT employee_leave_requests_applicant_type_check
      CHECK (applicant_type IN ('student', 'staff'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'employee_leave_requests_applicant_check'
      AND conrelid = 'public.employee_leave_requests'::regclass
  ) THEN
    ALTER TABLE public.employee_leave_requests
      ADD CONSTRAINT employee_leave_requests_applicant_check
      CHECK (
        (applicant_type = 'staff' AND employee_id IS NOT NULL AND student_id IS NULL)
        OR (applicant_type = 'student' AND student_id IS NOT NULL AND employee_id IS NULL)
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_employee_leave_requests_student
  ON public.employee_leave_requests (student_id, start_date);
