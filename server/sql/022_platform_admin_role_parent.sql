ALTER TABLE public.platform_admin_roles
    ADD COLUMN IF NOT EXISTS parent_role_id UUID
    REFERENCES public.platform_admin_roles(id) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS idx_platform_admin_roles_parent_role_id
    ON public.platform_admin_roles(parent_role_id);

DO $migration$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conrelid = 'public.platform_admin_roles'::regclass
          AND conname = 'platform_admin_roles_not_own_parent'
    ) THEN
        ALTER TABLE public.platform_admin_roles
            ADD CONSTRAINT platform_admin_roles_not_own_parent
            CHECK (parent_role_id IS NULL OR parent_role_id <> id);
    END IF;
END;
$migration$;

UPDATE public.platform_admin_roles AS role
SET parent_role_id = NULL
WHERE LOWER(role.name) = 'super admin'
  AND role.parent_role_id IS NULL;

UPDATE public.platform_admin_roles AS child
SET parent_role_id = parent.id
FROM public.platform_admin_roles AS parent
WHERE LOWER(child.name) = 'admin'
  AND LOWER(parent.name) = 'super admin'
  AND child.parent_role_id IS NULL;

UPDATE public.platform_admin_roles AS child
SET parent_role_id = parent.id
FROM public.platform_admin_roles AS parent
WHERE LOWER(child.name) = 'branch manager'
  AND LOWER(parent.name) = 'admin'
  AND child.parent_role_id IS NULL;

UPDATE public.platform_admin_roles AS child
SET parent_role_id = COALESCE(
    (SELECT id FROM public.platform_admin_roles WHERE LOWER(name) = 'admin' LIMIT 1),
    (SELECT id FROM public.platform_admin_roles WHERE LOWER(name) = 'super admin' LIMIT 1)
)
WHERE LOWER(child.name) <> 'super admin'
  AND child.parent_role_id IS NULL
  AND EXISTS (
      SELECT 1 FROM public.platform_admin_roles
      WHERE LOWER(name) IN ('admin', 'super admin')
  );

CREATE OR REPLACE FUNCTION public.prevent_platform_admin_role_cycles()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $function$
BEGIN
    IF NEW.parent_role_id IS NULL THEN
        RETURN NEW;
    END IF;

    PERFORM pg_advisory_xact_lock(948234, 1172);

    IF EXISTS (
        WITH RECURSIVE ancestors AS (
            SELECT id, parent_role_id
            FROM public.platform_admin_roles
            WHERE id = NEW.parent_role_id
            UNION
            SELECT parent.id, parent.parent_role_id
            FROM public.platform_admin_roles AS parent
            JOIN ancestors ON parent.id = ancestors.parent_role_id
        )
        SELECT 1
        FROM ancestors
        WHERE id = NEW.id
    ) THEN
        RAISE EXCEPTION 'A platform admin role cannot be moved beneath itself or one of its descendants.'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS prevent_platform_admin_role_cycles
    ON public.platform_admin_roles;

CREATE TRIGGER prevent_platform_admin_role_cycles
BEFORE INSERT OR UPDATE OF parent_role_id
ON public.platform_admin_roles
FOR EACH ROW
EXECUTE FUNCTION public.prevent_platform_admin_role_cycles();
