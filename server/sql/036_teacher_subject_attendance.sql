BEGIN;

CREATE TABLE IF NOT EXISTS public.teacher_subject_attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  teacher_id UUID NOT NULL REFERENCES public.institute_users(id) ON DELETE CASCADE,
  course_id UUID REFERENCES public.courses(id) ON DELETE SET NULL,
  batch_id UUID NOT NULL REFERENCES public.batches(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  attendance_date DATE NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'present'
    CHECK (status = 'present'),
  check_in_time TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  marked_by UUID REFERENCES public.institute_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (institute_id, teacher_id, attendance_date, batch_id, subject_id)
);

CREATE INDEX IF NOT EXISTS idx_teacher_subject_attendance_date
  ON public.teacher_subject_attendance (institute_id, attendance_date, batch_id, subject_id);

COMMIT;
