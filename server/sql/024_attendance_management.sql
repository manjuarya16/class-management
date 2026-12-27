-- Attendance Management Module
-- Reuses public.student_attendance and public.institute_users.
-- Existing attendance status values are retained for historical compatibility.

ALTER TABLE public.student_attendance
  ADD COLUMN IF NOT EXISTS branch_id UUID,
  ADD COLUMN IF NOT EXISTS subject_id UUID;

ALTER TABLE public.student_attendance
  DROP CONSTRAINT IF EXISTS student_attendance_status_check;

ALTER TABLE public.student_attendance
  ADD CONSTRAINT student_attendance_status_check
  CHECK (status IN ('present', 'absent', 'late', 'leave', 'excused'));

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'student_attendance_branch_id_fkey'
      AND conrelid = 'public.student_attendance'::regclass
  ) THEN
    ALTER TABLE public.student_attendance
      ADD CONSTRAINT student_attendance_branch_id_fkey
      FOREIGN KEY (branch_id) REFERENCES public.branches(id) ON DELETE SET NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'student_attendance_subject_id_fkey'
      AND conrelid = 'public.student_attendance'::regclass
  ) THEN
    ALTER TABLE public.student_attendance
      ADD CONSTRAINT student_attendance_subject_id_fkey
      FOREIGN KEY (subject_id) REFERENCES public.subjects(id) ON DELETE SET NULL;
  END IF;
END $$;

DROP INDEX IF EXISTS public.idx_student_attendance_unique_day;

CREATE UNIQUE INDEX IF NOT EXISTS idx_student_attendance_unique_session
  ON public.student_attendance (
    institute_id,
    student_id,
    attendance_date,
    COALESCE(batch_id, '00000000-0000-0000-0000-000000000000'::UUID),
    COALESCE(subject_id, '00000000-0000-0000-0000-000000000000'::UUID)
  );

CREATE INDEX IF NOT EXISTS idx_student_attendance_institute_date
  ON public.student_attendance (institute_id, attendance_date);

CREATE INDEX IF NOT EXISTS idx_student_attendance_branch_date
  ON public.student_attendance (branch_id, attendance_date);

CREATE TABLE IF NOT EXISTS public.teacher_attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  teacher_id UUID NOT NULL REFERENCES public.institute_users(id) ON DELETE CASCADE,
  attendance_date DATE NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'present'
    CHECK (status IN ('present', 'absent', 'late', 'leave', 'half_day')),
  check_in_time TIMESTAMPTZ,
  check_out_time TIMESTAMPTZ,
  break_minutes INTEGER NOT NULL DEFAULT 0 CHECK (break_minutes >= 0),
  late_minutes INTEGER NOT NULL DEFAULT 0 CHECK (late_minutes >= 0),
  early_departure_minutes INTEGER NOT NULL DEFAULT 0 CHECK (early_departure_minutes >= 0),
  working_minutes INTEGER NOT NULL DEFAULT 0 CHECK (working_minutes >= 0),
  overtime_minutes INTEGER NOT NULL DEFAULT 0 CHECK (overtime_minutes >= 0),
  remarks TEXT,
  marked_by UUID REFERENCES public.institute_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (institute_id, teacher_id, attendance_date)
);

CREATE TABLE IF NOT EXISTS public.staff_attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  employee_id UUID NOT NULL REFERENCES public.institute_users(id) ON DELETE CASCADE,
  attendance_date DATE NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'present'
    CHECK (status IN ('present', 'absent', 'late', 'leave', 'half_day')),
  check_in_time TIMESTAMPTZ,
  check_out_time TIMESTAMPTZ,
  break_minutes INTEGER NOT NULL DEFAULT 0 CHECK (break_minutes >= 0),
  late_minutes INTEGER NOT NULL DEFAULT 0 CHECK (late_minutes >= 0),
  early_departure_minutes INTEGER NOT NULL DEFAULT 0 CHECK (early_departure_minutes >= 0),
  working_minutes INTEGER NOT NULL DEFAULT 0 CHECK (working_minutes >= 0),
  overtime_minutes INTEGER NOT NULL DEFAULT 0 CHECK (overtime_minutes >= 0),
  remarks TEXT,
  marked_by UUID REFERENCES public.institute_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (institute_id, employee_id, attendance_date)
);

CREATE TABLE IF NOT EXISTS public.employee_leave_types (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  name VARCHAR(100) NOT NULL,
  code VARCHAR(50) NOT NULL,
  is_paid BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (institute_id, code)
);

CREATE TABLE IF NOT EXISTS public.employee_leave_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  employee_id UUID NOT NULL REFERENCES public.institute_users(id) ON DELETE CASCADE,
  leave_type_id UUID NOT NULL REFERENCES public.employee_leave_types(id) ON DELETE RESTRICT,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  reason TEXT NOT NULL,
  supporting_document_url TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
  reviewed_by UUID REFERENCES public.institute_users(id) ON DELETE SET NULL,
  review_remarks TEXT,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_date >= start_date)
);

CREATE INDEX IF NOT EXISTS idx_teacher_attendance_institute_date
  ON public.teacher_attendance (institute_id, attendance_date);
CREATE INDEX IF NOT EXISTS idx_teacher_attendance_branch_date
  ON public.teacher_attendance (branch_id, attendance_date);
CREATE INDEX IF NOT EXISTS idx_staff_attendance_institute_date
  ON public.staff_attendance (institute_id, attendance_date);
CREATE INDEX IF NOT EXISTS idx_staff_attendance_branch_date
  ON public.staff_attendance (branch_id, attendance_date);
CREATE INDEX IF NOT EXISTS idx_employee_leave_requests_institute_status
  ON public.employee_leave_requests (institute_id, status, start_date);
CREATE INDEX IF NOT EXISTS idx_employee_leave_requests_employee
  ON public.employee_leave_requests (employee_id, start_date);

INSERT INTO public.employee_leave_types (institute_id, name, code, is_paid)
SELECT i.id, 'Casual Leave', 'casual', true
FROM public.institutes i
ON CONFLICT (institute_id, code) DO NOTHING;

INSERT INTO public.employee_leave_types (institute_id, name, code, is_paid)
SELECT i.id, 'Sick Leave', 'sick', true
FROM public.institutes i
ON CONFLICT (institute_id, code) DO NOTHING;
