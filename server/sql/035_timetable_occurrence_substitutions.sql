BEGIN;

CREATE TABLE IF NOT EXISTS public.substitutions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  occurrence_id UUID NOT NULL REFERENCES public.timetable_occurrences(id) ON DELETE RESTRICT,
  original_teacher_id UUID NOT NULL REFERENCES public.institute_users(id) ON DELETE RESTRICT,
  substitute_teacher_id UUID NOT NULL REFERENCES public.institute_users(id) ON DELETE RESTRICT,
  reason TEXT NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'requested'
    CHECK (status IN ('requested', 'accepted', 'declined', 'revoked', 'completed')),
  requested_by UUID REFERENCES public.institute_users(id) ON DELETE SET NULL,
  requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  responded_at TIMESTAMPTZ,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (original_teacher_id <> substitute_teacher_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_substitutions_active_occurrence
  ON public.substitutions (occurrence_id)
  WHERE status IN ('requested', 'accepted', 'completed');

CREATE INDEX IF NOT EXISTS idx_substitutions_pending_teacher
  ON public.substitutions (institute_id, substitute_teacher_id, requested_at DESC)
  WHERE status = 'requested';

COMMIT;
