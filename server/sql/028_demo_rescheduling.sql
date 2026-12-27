ALTER TABLE public.platform_demo_requests
  ADD COLUMN IF NOT EXISTS demo_scheduled_at TIMESTAMPTZ;
