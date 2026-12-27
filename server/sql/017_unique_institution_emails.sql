DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM public.institutes
        WHERE NULLIF(BTRIM(email), '') IS NOT NULL
        GROUP BY LOWER(BTRIM(email))
        HAVING COUNT(*) > 1
    ) THEN
        RAISE EXCEPTION
            'Cannot create the institution email unique index until existing duplicate emails are resolved.';
    END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_institutes_email_ci
    ON public.institutes (LOWER(BTRIM(email)))
    WHERE email IS NOT NULL AND BTRIM(email) <> '';
