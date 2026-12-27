UPDATE public.platform_pricing_tiers
SET name = NULLIF(
    regexp_replace(
        btrim(regexp_replace(name, '(^|[[:space:]])demo([[:space:]]|$)', ' ', 'gi')),
        '[[:space:]]+',
        ' ',
        'g'
    ),
    ''
),
updated_at = CURRENT_TIMESTAMP
WHERE name ~* '(^|[[:space:]])demo([[:space:]]|$)'
  AND btrim(regexp_replace(name, '(^|[[:space:]])demo([[:space:]]|$)', ' ', 'gi')) <> '';
