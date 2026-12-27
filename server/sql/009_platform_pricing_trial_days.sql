ALTER TABLE public.platform_pricing_tiers
    ADD COLUMN IF NOT EXISTS trial_days INTEGER NOT NULL DEFAULT 14;

DO $migration$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'platform_pricing_tiers_trial_days_check'
          AND conrelid = 'public.platform_pricing_tiers'::regclass
    ) THEN
        ALTER TABLE public.platform_pricing_tiers
            ADD CONSTRAINT platform_pricing_tiers_trial_days_check CHECK (trial_days >= 0);
    END IF;
END;
$migration$;
