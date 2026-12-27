ALTER TABLE public.platform_admin_roles
    ADD COLUMN IF NOT EXISTS hierarchy_level INTEGER NOT NULL DEFAULT 0;

DO $migration$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conrelid = 'public.platform_admin_roles'::regclass
          AND conname = 'platform_admin_roles_hierarchy_level_check'
    ) THEN
        ALTER TABLE public.platform_admin_roles
            ADD CONSTRAINT platform_admin_roles_hierarchy_level_check
            CHECK (hierarchy_level BETWEEN 0 AND 2147483646);
    END IF;
END;
$migration$;

UPDATE public.platform_admin_roles
SET hierarchy_level = CASE LOWER(name)
    WHEN 'super admin' THEN 300
    WHEN 'admin' THEN 200
    WHEN 'branch manager' THEN 100
    ELSE hierarchy_level
END
WHERE LOWER(name) IN ('super admin', 'admin', 'branch manager')
  AND hierarchy_level = 0;
