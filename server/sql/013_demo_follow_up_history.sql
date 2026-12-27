CREATE TABLE IF NOT EXISTS public.platform_demo_follow_up_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    demo_request_id UUID NOT NULL REFERENCES public.platform_demo_requests(id) ON DELETE CASCADE,
    note VARCHAR(2000) NOT NULL CHECK (BTRIM(note) <> ''),
    created_by_name VARCHAR(150),
    created_by_email VARCHAR(150),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS platform_demo_follow_up_logs_request_created_idx
    ON public.platform_demo_follow_up_logs (demo_request_id, created_at DESC);

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'platform_demo_requests'
          AND column_name = 'follow_up_notes'
    ) THEN
        EXECUTE $import_legacy_notes$
            INSERT INTO public.platform_demo_follow_up_logs (demo_request_id, note, created_at)
            SELECT request.id, request.follow_up_notes, COALESCE(request.updated_at, request.created_at)
            FROM public.platform_demo_requests AS request
            WHERE NULLIF(BTRIM(request.follow_up_notes), '') IS NOT NULL
              AND NOT EXISTS (
                  SELECT 1
                  FROM public.platform_demo_follow_up_logs AS log
                  WHERE log.demo_request_id = request.id
                    AND log.note = request.follow_up_notes
              )
        $import_legacy_notes$;
    END IF;
END
$$;
