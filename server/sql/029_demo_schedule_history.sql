CREATE TABLE IF NOT EXISTS public.platform_demo_schedule_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  demo_request_id UUID NOT NULL REFERENCES public.platform_demo_requests(id) ON DELETE CASCADE,
  previous_scheduled_at TIMESTAMPTZ,
  scheduled_at TIMESTAMPTZ NOT NULL,
  changed_by_name VARCHAR(150),
  changed_by_email VARCHAR(150),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS platform_demo_schedule_history_request_created_idx
  ON public.platform_demo_schedule_history (demo_request_id, created_at DESC);
