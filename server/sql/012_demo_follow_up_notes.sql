ALTER TABLE public.platform_demo_requests
    ADD COLUMN IF NOT EXISTS follow_up_notes VARCHAR(2000);
