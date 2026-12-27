BEGIN;

ALTER TABLE public.timetable_slots
  ADD COLUMN IF NOT EXISTS end_date DATE,
  ADD COLUMN IF NOT EXISTS status VARCHAR(10) NOT NULL DEFAULT 'active';

UPDATE public.timetable_slots
SET end_date = effective_to,
    status = CASE WHEN is_active THEN 'active' ELSE 'ended' END;

ALTER TABLE public.timetable_slots
  DROP CONSTRAINT IF EXISTS timetable_slots_status_check;

ALTER TABLE public.timetable_slots
  ADD CONSTRAINT timetable_slots_status_check
  CHECK (status IN ('active', 'ended'));

CREATE OR REPLACE FUNCTION public.sync_timetable_rule_lifecycle_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.end_date := COALESCE(NEW.end_date, NEW.effective_to);
    NEW.effective_to := NEW.end_date;
    IF NOT NEW.is_active THEN
      NEW.status := 'ended';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.end_date IS DISTINCT FROM OLD.end_date THEN
    NEW.effective_to := NEW.end_date;
  ELSIF NEW.effective_to IS DISTINCT FROM OLD.effective_to THEN
    NEW.end_date := NEW.effective_to;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    NEW.is_active := NEW.status = 'active';
  ELSIF NEW.is_active IS DISTINCT FROM OLD.is_active THEN
    NEW.status := CASE WHEN NEW.is_active THEN 'active' ELSE 'ended' END;
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS timetable_slots_sync_lifecycle_fields ON public.timetable_slots;
CREATE TRIGGER timetable_slots_sync_lifecycle_fields
BEFORE INSERT OR UPDATE OF end_date, effective_to, status, is_active
ON public.timetable_slots
FOR EACH ROW
EXECUTE FUNCTION public.sync_timetable_rule_lifecycle_fields();

CREATE TABLE IF NOT EXISTS public.timetable_occurrences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  rule_id UUID NOT NULL REFERENCES public.timetable_slots(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  batch_id UUID NOT NULL REFERENCES public.batches(id) ON DELETE RESTRICT,
  subject_id UUID REFERENCES public.subjects(id) ON DELETE SET NULL,
  room VARCHAR(80),
  original_teacher_id UUID REFERENCES public.institute_users(id) ON DELETE SET NULL,
  actual_teacher_id UUID REFERENCES public.institute_users(id) ON DELETE SET NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'scheduled'
    CHECK (status IN (
      'scheduled', 'substitution_pending', 'substituted', 'needs_action',
      'held', 'cancelled', 'rescheduled', 'extra', 'approved'
    )),
  cancel_reason TEXT,
  makeup_for_id UUID REFERENCES public.timetable_occurrences(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_time > start_time),
  CHECK (ends_at > starts_at),
  UNIQUE (rule_id, date)
);

CREATE INDEX IF NOT EXISTS idx_timetable_occurrences_institute_date
  ON public.timetable_occurrences (institute_id, date, status);
CREATE INDEX IF NOT EXISTS idx_timetable_occurrences_batch_date
  ON public.timetable_occurrences (institute_id, batch_id, date, start_time);
CREATE INDEX IF NOT EXISTS idx_timetable_occurrences_teacher_date
  ON public.timetable_occurrences (institute_id, actual_teacher_id, date, start_time);

ALTER TABLE public.student_attendance
  ADD COLUMN IF NOT EXISTS occurrence_id UUID;

DO $block$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'student_attendance_occurrence_id_fkey'
      AND conrelid = 'public.student_attendance'::regclass
  ) THEN
    ALTER TABLE public.student_attendance
      ADD CONSTRAINT student_attendance_occurrence_id_fkey
      FOREIGN KEY (occurrence_id) REFERENCES public.timetable_occurrences(id) ON DELETE SET NULL;
  END IF;
END;
$block$;

CREATE INDEX IF NOT EXISTS idx_student_attendance_occurrence
  ON public.student_attendance (occurrence_id)
  WHERE occurrence_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.generate_timetable_occurrences(
  p_institute_id UUID DEFAULT NULL,
  p_rule_id UUID DEFAULT NULL,
  p_from_date DATE DEFAULT NULL,
  p_through_date DATE DEFAULT NULL
)
RETURNS INTEGER
LANGUAGE plpgsql
AS $function$
DECLARE
  v_inserted INTEGER := 0;
BEGIN
  WITH configured_rules AS (
    SELECT rule.*,
           CASE
             WHEN timezone_name.name IS NOT NULL THEN timezone_setting.name
             ELSE 'Asia/Kolkata'
           END AS timezone_name
    FROM public.timetable_slots AS rule
    LEFT JOIN public.institute_system_settings AS settings
      ON settings.institute_id = rule.institute_id
    LEFT JOIN LATERAL (
      SELECT NULLIF(settings.system_wide_settings->>'timezone', '') AS name
    ) AS timezone_setting ON TRUE
    LEFT JOIN pg_timezone_names AS timezone_name
      ON timezone_name.name = timezone_setting.name
    WHERE rule.is_active = TRUE
      AND rule.status = 'active'
      AND (p_institute_id IS NULL OR rule.institute_id = p_institute_id)
      AND (p_rule_id IS NULL OR rule.id = p_rule_id)
  ),
  dated_rules AS (
    SELECT configured_rules.*,
           (CURRENT_TIMESTAMP AT TIME ZONE configured_rules.timezone_name)::DATE AS local_today
    FROM configured_rules
  ),
  bounded_rules AS (
    SELECT dated_rules.*,
           GREATEST(
             COALESCE(class_date, effective_from, local_today),
             COALESCE(p_from_date, local_today - 7)
           ) AS generation_start,
           LEAST(
             COALESCE(class_date, end_date, effective_to, p_through_date, local_today + 89),
             COALESCE(p_through_date, local_today + 89)
           ) AS generation_end
    FROM dated_rules
  ),
  occurrence_dates AS (
    SELECT bounded_rules.*,
           generated_dates.value::DATE AS occurrence_date
    FROM bounded_rules
    CROSS JOIN LATERAL generate_series(
      bounded_rules.generation_start::TIMESTAMP,
      bounded_rules.generation_end::TIMESTAMP,
      INTERVAL '1 day'
    ) AS generated_dates(value)
    WHERE bounded_rules.generation_start <= bounded_rules.generation_end
      AND (
        (bounded_rules.class_date IS NOT NULL AND bounded_rules.class_date = generated_dates.value::DATE)
        OR (
          bounded_rules.class_date IS NULL
          AND bounded_rules.day_of_week = EXTRACT(ISODOW FROM generated_dates.value)::SMALLINT
        )
      )
  ),
  inserted AS (
    INSERT INTO public.timetable_occurrences (
      institute_id, rule_id, date, start_time, end_time, starts_at, ends_at,
      batch_id, subject_id, room, original_teacher_id, actual_teacher_id
    )
    SELECT occurrence_dates.institute_id,
           occurrence_dates.id,
           occurrence_dates.occurrence_date,
           occurrence_dates.start_time::TIME,
           occurrence_dates.end_time::TIME,
           (occurrence_dates.occurrence_date + occurrence_dates.start_time::TIME)
             AT TIME ZONE occurrence_dates.timezone_name,
           (occurrence_dates.occurrence_date + occurrence_dates.end_time::TIME)
             AT TIME ZONE occurrence_dates.timezone_name,
           occurrence_dates.batch_id,
           occurrence_dates.subject_id,
           occurrence_dates.room_no,
           COALESCE(occurrence_dates.teacher_user_id, profile.user_id, batch.teacher_id),
           COALESCE(occurrence_dates.teacher_user_id, profile.user_id, batch.teacher_id)
    FROM occurrence_dates
    JOIN public.batches AS batch
      ON batch.id = occurrence_dates.batch_id
     AND batch.institute_id = occurrence_dates.institute_id
    LEFT JOIN public.staff_profiles AS profile
      ON profile.id = occurrence_dates.staff_id
     AND profile.institute_id = occurrence_dates.institute_id
    ON CONFLICT (rule_id, date) DO NOTHING
    RETURNING id
  )
  SELECT COUNT(*)::INTEGER INTO v_inserted FROM inserted;

  RETURN v_inserted;
END;
$function$;

CREATE OR REPLACE FUNCTION public.prevent_timetable_rule_delete_with_register()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $function$
DECLARE
  v_has_teaching_session BOOLEAN := FALSE;
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.student_attendance
    WHERE timetable_slot_id = OLD.id
  ) THEN
    RAISE EXCEPTION 'Timetable rules with a student attendance register cannot be deleted; end the schedule instead.'
      USING ERRCODE = '23503';
  END IF;

  IF to_regclass('public.staff_teaching_sessions') IS NOT NULL THEN
    EXECUTE 'SELECT EXISTS (
      SELECT 1 FROM public.staff_teaching_sessions WHERE timetable_slot_id = $1
    )' INTO v_has_teaching_session USING OLD.id;
    IF v_has_teaching_session THEN
      RAISE EXCEPTION 'Timetable rules with a submitted teaching session cannot be deleted; end the schedule instead.'
        USING ERRCODE = '23503';
    END IF;
  END IF;

  RETURN OLD;
END;
$function$;

DROP TRIGGER IF EXISTS timetable_slots_prevent_delete_with_register ON public.timetable_slots;
CREATE TRIGGER timetable_slots_prevent_delete_with_register
BEFORE DELETE ON public.timetable_slots
FOR EACH ROW
EXECUTE FUNCTION public.prevent_timetable_rule_delete_with_register();

SELECT public.generate_timetable_occurrences();

COMMIT;
