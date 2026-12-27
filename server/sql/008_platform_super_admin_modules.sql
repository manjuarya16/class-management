CREATE TABLE IF NOT EXISTS public.platform_admin_roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL UNIQUE,
    description VARCHAR(500),
    permissions JSONB NOT NULL DEFAULT '[]'::JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (jsonb_typeof(permissions) = 'array')
);

INSERT INTO public.platform_admin_roles (name, description, permissions)
VALUES (
    'Super Admin',
    'Full access to the platform administration console.',
    to_jsonb(ARRAY[
        'platform.dashboard.view',
        'platform.organizations.view', 'platform.organizations.create',
        'platform.organizations.edit', 'platform.organizations.delete',
        'platform.domains.view',
        'platform.subscriptions.view', 'platform.subscriptions.create',
        'platform.subscriptions.edit', 'platform.subscriptions.delete',
        'platform.payments.view', 'platform.payments.create',
        'platform.payments.edit', 'platform.payments.delete',
        'platform.users.view', 'platform.users.create',
        'platform.users.edit', 'platform.users.delete',
        'platform.roles.view', 'platform.roles.create',
        'platform.roles.edit', 'platform.roles.delete',
        'platform.access_management.view', 'platform.access_management.edit',
        'platform.demos.view', 'platform.demos.create',
        'platform.demos.edit', 'platform.demos.delete',
        'platform.pricing.view', 'platform.pricing.create',
        'platform.pricing.edit', 'platform.pricing.delete',
        'platform.email_templates.view', 'platform.email_templates.create',
        'platform.email_templates.edit', 'platform.email_templates.delete',
        'platform.smtp.view', 'platform.smtp.edit',
        'platform.notifications.view', 'platform.notifications.create',
        'platform.notifications.edit', 'platform.notifications.delete',
        'platform.profile.view'
    ]::TEXT[])
)
ON CONFLICT (name) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.platform_admin_users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    role_id UUID NOT NULL REFERENCES public.platform_admin_roles(id) ON DELETE RESTRICT,
    name VARCHAR(150) NOT NULL,
    email VARCHAR(150) NOT NULL UNIQUE,
    phone VARCHAR(20),
    password_hash VARCHAR(255) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    last_login_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.platform_admin_profiles (
    email VARCHAR(150) PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    phone VARCHAR(20),
    password_hash VARCHAR(255),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.platform_pricing_tiers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(50) NOT NULL UNIQUE,
    name VARCHAR(100) NOT NULL,
    description VARCHAR(1000),
    amount NUMERIC(12, 2) NOT NULL CHECK (amount >= 0),
    currency VARCHAR(3) NOT NULL DEFAULT 'INR',
    billing_interval VARCHAR(20) NOT NULL CHECK (billing_interval IN ('monthly', 'quarterly', 'yearly', 'one_time')),
    trial_days INTEGER NOT NULL DEFAULT 14 CHECK (trial_days >= 0),
    features JSONB NOT NULL DEFAULT '[]'::JSONB,
    is_active BOOLEAN NOT NULL DEFAULT true,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (jsonb_typeof(features) = 'array')
);

CREATE TABLE IF NOT EXISTS public.platform_subscriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institute_id UUID NOT NULL UNIQUE REFERENCES public.institutes(id) ON DELETE CASCADE,
    pricing_tier_id UUID NOT NULL REFERENCES public.platform_pricing_tiers(id) ON DELETE RESTRICT,
    status VARCHAR(20) NOT NULL DEFAULT 'trial' CHECK (status IN ('trial', 'active', 'past_due', 'cancelled', 'expired')),
    starts_at DATE NOT NULL DEFAULT CURRENT_DATE,
    ends_at DATE,
    trial_ends_at DATE,
    notes VARCHAR(1000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (ends_at IS NULL OR ends_at >= starts_at)
);

CREATE TABLE IF NOT EXISTS public.platform_billing_payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
    subscription_id UUID REFERENCES public.platform_subscriptions(id) ON DELETE SET NULL,
    invoice_number VARCHAR(100) NOT NULL UNIQUE,
    amount NUMERIC(12, 2) NOT NULL CHECK (amount >= 0),
    currency VARCHAR(3) NOT NULL DEFAULT 'INR',
    status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed', 'refunded', 'void')),
    payment_method VARCHAR(50),
    reference_number VARCHAR(150),
    due_date DATE,
    paid_at DATE,
    notes VARCHAR(1000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.platform_demo_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    contact_name VARCHAR(150) NOT NULL,
    organization_name VARCHAR(200) NOT NULL,
    email VARCHAR(150) NOT NULL,
    phone VARCHAR(20),
    message VARCHAR(2000),
    status VARCHAR(20) NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'scheduled', 'converted', 'closed')),
    follow_up_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.platform_email_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(100) NOT NULL UNIQUE,
    name VARCHAR(150) NOT NULL,
    channel VARCHAR(20) NOT NULL DEFAULT 'email' CHECK (channel IN ('email', 'sms')),
    language VARCHAR(10) NOT NULL DEFAULT 'en',
    subject VARCHAR(255),
    body TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.platform_smtp_config (
    id UUID PRIMARY KEY DEFAULT '00000000-0000-0000-0000-000000000001',
    host VARCHAR(255) NOT NULL,
    port INTEGER NOT NULL CHECK (port BETWEEN 1 AND 65535),
    username VARCHAR(255),
    password_enc TEXT,
    from_name VARCHAR(150),
    from_email VARCHAR(255) NOT NULL,
    secure BOOLEAN NOT NULL DEFAULT false,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (id = '00000000-0000-0000-0000-000000000001'::UUID)
);

CREATE TABLE IF NOT EXISTS public.platform_notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title VARCHAR(200) NOT NULL,
    message VARCHAR(2000) NOT NULL,
    type VARCHAR(20) NOT NULL DEFAULT 'info' CHECK (type IN ('info', 'success', 'warning', 'critical')),
    is_read BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_platform_subscriptions_status
    ON public.platform_subscriptions (status, ends_at);
CREATE INDEX IF NOT EXISTS idx_platform_billing_payments_institute
    ON public.platform_billing_payments (institute_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_platform_demo_requests_status
    ON public.platform_demo_requests (status, created_at DESC);

CREATE OR REPLACE FUNCTION public.fn_platform_admin_auth_by_email(p_email TEXT)
RETURNS TABLE (
    id UUID,
    name TEXT,
    email TEXT,
    phone TEXT,
    password_hash TEXT,
    role_id UUID,
    role_name TEXT,
    is_active BOOLEAN,
    permissions JSONB
)
LANGUAGE SQL
STABLE
AS $function$
    SELECT
        u.id,
        u.name::TEXT,
        u.email::TEXT,
        u.phone::TEXT,
        u.password_hash::TEXT,
        r.id,
        r.name::TEXT,
        u.is_active,
        r.permissions
    FROM public.platform_admin_users AS u
    JOIN public.platform_admin_roles AS r ON r.id = u.role_id
    WHERE LOWER(u.email) = LOWER(p_email)
    LIMIT 1;
$function$;

CREATE OR REPLACE FUNCTION public.fn_platform_admin_update_last_login(p_user_id UUID)
RETURNS VOID
LANGUAGE SQL
VOLATILE
AS $function$
    UPDATE public.platform_admin_users
    SET last_login_at = CURRENT_TIMESTAMP,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = p_user_id;
$function$;

CREATE OR REPLACE FUNCTION public.fn_platform_admin_profile_get(p_email TEXT)
RETURNS TABLE (email TEXT, name TEXT, phone TEXT)
LANGUAGE SQL
STABLE
AS $function$
    SELECT p.email::TEXT, p.name::TEXT, p.phone::TEXT
    FROM public.platform_admin_profiles AS p
    WHERE LOWER(p.email) = LOWER(p_email)
    UNION ALL
    SELECT u.email::TEXT, u.name::TEXT, u.phone::TEXT
    FROM public.platform_admin_users AS u
    WHERE LOWER(u.email) = LOWER(p_email)
      AND NOT EXISTS (
          SELECT 1 FROM public.platform_admin_profiles AS p
          WHERE LOWER(p.email) = LOWER(p_email)
      )
    LIMIT 1;
$function$;

CREATE OR REPLACE FUNCTION public.fn_platform_admin_profile_update(
    p_email TEXT,
    p_name TEXT,
    p_phone TEXT
)
RETURNS TABLE (email TEXT, name TEXT, phone TEXT)
LANGUAGE plpgsql
VOLATILE
AS $function$
BEGIN
    IF EXISTS (
        SELECT 1 FROM public.platform_admin_users AS u
        WHERE LOWER(u.email) = LOWER(p_email)
    ) THEN
        RETURN QUERY
        UPDATE public.platform_admin_users AS u
        SET name = p_name, phone = p_phone, updated_at = CURRENT_TIMESTAMP
        WHERE LOWER(u.email) = LOWER(p_email)
        RETURNING u.email::TEXT, u.name::TEXT, u.phone::TEXT;
    ELSE
        RETURN QUERY
        INSERT INTO public.platform_admin_profiles AS p (email, name, phone)
        VALUES (LOWER(p_email), p_name, p_phone)
        ON CONFLICT ON CONSTRAINT platform_admin_profiles_pkey DO UPDATE
        SET name = EXCLUDED.name, phone = EXCLUDED.phone, updated_at = CURRENT_TIMESTAMP
        RETURNING p.email::TEXT, p.name::TEXT, p.phone::TEXT;
    END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_platform_admin_profile_change_password(
    p_email TEXT,
    p_new_hash TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
VOLATILE
AS $function$
BEGIN
    UPDATE public.platform_admin_users
    SET password_hash = p_new_hash, updated_at = CURRENT_TIMESTAMP
    WHERE LOWER(email) = LOWER(p_email);
    IF FOUND THEN
        RETURN true;
    END IF;

    INSERT INTO public.platform_admin_profiles AS p (email, name, password_hash)
    VALUES (
        LOWER(p_email),
        COALESCE((SELECT profile.name FROM public.platform_admin_profiles AS profile
                  WHERE LOWER(profile.email) = LOWER(p_email)), p_email),
        p_new_hash
    )
    ON CONFLICT ON CONSTRAINT platform_admin_profiles_pkey DO UPDATE
    SET password_hash = EXCLUDED.password_hash, updated_at = CURRENT_TIMESTAMP;
    RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_platform_admin_profile_password_override(p_email TEXT)
RETURNS TEXT
LANGUAGE SQL
STABLE
AS $function$
    SELECT p.password_hash::TEXT
    FROM public.platform_admin_profiles AS p
    WHERE LOWER(p.email) = LOWER(p_email)
      AND p.password_hash IS NOT NULL;
$function$;

CREATE OR REPLACE FUNCTION public.fn_super_admin_module_list(p_module TEXT)
RETURNS TABLE (id UUID, data JSONB)
LANGUAGE plpgsql
STABLE
AS $function$
BEGIN
    CASE p_module
        WHEN 'domains' THEN
            RETURN QUERY
            SELECT i.id, jsonb_build_object(
                'institution_name', i.name,
                'slug', i.slug,
                'institution_type', i.institute_type,
                'status', i.status,
                'created_at', i.created_at
            )
            FROM public.institutes AS i
            ORDER BY i.name;
        WHEN 'subscriptions' THEN
            RETURN QUERY
            SELECT s.id, jsonb_build_object(
                'institution_id', i.id,
                'institution_name', i.name,
                'pricing_tier_id', p.id,
                'plan_name', p.name,
                'status', s.status,
                'starts_at', s.starts_at,
                'ends_at', s.ends_at,
                'trial_ends_at', s.trial_ends_at,
                'notes', s.notes
            )
            FROM public.platform_subscriptions AS s
            JOIN public.institutes AS i ON i.id = s.institute_id
            JOIN public.platform_pricing_tiers AS p ON p.id = s.pricing_tier_id
            ORDER BY s.created_at DESC;
        WHEN 'payments' THEN
            RETURN QUERY
            SELECT p.id, jsonb_build_object(
                'institution_id', i.id,
                'institution_name', i.name,
                'subscription_id', p.subscription_id,
                'invoice_number', p.invoice_number,
                'amount', p.amount,
                'currency', p.currency,
                'status', p.status,
                'payment_method', p.payment_method,
                'reference_number', p.reference_number,
                'due_date', p.due_date,
                'paid_at', p.paid_at,
                'notes', p.notes
            )
            FROM public.platform_billing_payments AS p
            JOIN public.institutes AS i ON i.id = p.institute_id
            ORDER BY p.created_at DESC;
        WHEN 'users' THEN
            RETURN QUERY
            SELECT u.id, jsonb_build_object(
                'name', u.name,
                'email', u.email,
                'phone', u.phone,
                'role_id', u.role_id,
                'role_name', r.name,
                'is_active', u.is_active,
                'last_login_at', u.last_login_at,
                'created_at', u.created_at
            )
            FROM public.platform_admin_users AS u
            JOIN public.platform_admin_roles AS r ON r.id = u.role_id
            ORDER BY u.name;
        WHEN 'roles' THEN
            RETURN QUERY
            SELECT r.id, jsonb_build_object(
                'name', r.name,
                'description', r.description,
                'permissions', r.permissions,
                'created_at', r.created_at
            )
            FROM public.platform_admin_roles AS r
            ORDER BY r.name;
        WHEN 'access-management' THEN
            RETURN QUERY
            SELECT r.id, jsonb_build_object(
                'role_name', r.name,
                'permissions', r.permissions
            )
            FROM public.platform_admin_roles AS r
            ORDER BY r.name;
        WHEN 'demos' THEN
            RETURN QUERY
            SELECT d.id, jsonb_build_object(
                'contact_name', d.contact_name,
                'organization_name', d.organization_name,
                'email', d.email,
                'phone', d.phone,
                'message', d.message,
                'status', d.status,
                'follow_up_at', d.follow_up_at,
                'created_at', d.created_at
            )
            FROM public.platform_demo_requests AS d
            ORDER BY d.created_at DESC;
        WHEN 'pricing' THEN
            RETURN QUERY
            SELECT p.id, jsonb_build_object(
                'code', p.code,
                'name', p.name,
                'description', p.description,
                'amount', p.amount,
                'currency', p.currency,
                'billing_interval', p.billing_interval,
                'trial_days', p.trial_days,
                'features', p.features,
                'is_active', p.is_active,
                'sort_order', p.sort_order
            )
            FROM public.platform_pricing_tiers AS p
            ORDER BY p.sort_order, p.name;
        WHEN 'email-templates' THEN
            RETURN QUERY
            SELECT t.id, jsonb_build_object(
                'code', t.code,
                'name', t.name,
                'channel', t.channel,
                'language', t.language,
                'subject', t.subject,
                'body', t.body,
                'is_active', t.is_active,
                'updated_at', t.updated_at
            )
            FROM public.platform_email_templates AS t
            ORDER BY t.name;
        WHEN 'smtp' THEN
            RETURN QUERY
            SELECT s.id, jsonb_build_object(
                'host', s.host,
                'port', s.port,
                'username', s.username,
                'password_configured', s.password_enc IS NOT NULL,
                'from_name', s.from_name,
                'from_email', s.from_email,
                'secure', s.secure,
                'updated_at', s.updated_at
            )
            FROM public.platform_smtp_config AS s;
        WHEN 'notifications' THEN
            RETURN QUERY
            SELECT n.id, jsonb_build_object(
                'title', n.title,
                'message', n.message,
                'type', n.type,
                'is_read', n.is_read,
                'created_at', n.created_at
            )
            FROM public.platform_notifications AS n
            ORDER BY n.created_at DESC;
        ELSE
            RAISE EXCEPTION 'Unsupported platform module: %', p_module USING ERRCODE = '22023';
    END CASE;
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_super_admin_module_save(
    p_module TEXT,
    p_id UUID,
    p_data JSONB
)
RETURNS UUID
LANGUAGE plpgsql
VOLATILE
AS $function$
DECLARE
    v_id UUID := COALESCE(p_id, gen_random_uuid());
    v_exists BOOLEAN;
BEGIN
    IF p_id IS NOT NULL THEN
        v_exists := CASE p_module
            WHEN 'pricing' THEN EXISTS (SELECT 1 FROM public.platform_pricing_tiers WHERE id = p_id)
            WHEN 'subscriptions' THEN EXISTS (SELECT 1 FROM public.platform_subscriptions WHERE id = p_id)
            WHEN 'payments' THEN EXISTS (SELECT 1 FROM public.platform_billing_payments WHERE id = p_id)
            WHEN 'users' THEN EXISTS (SELECT 1 FROM public.platform_admin_users WHERE id = p_id)
            WHEN 'roles' THEN EXISTS (SELECT 1 FROM public.platform_admin_roles WHERE id = p_id)
            WHEN 'access-management' THEN EXISTS (SELECT 1 FROM public.platform_admin_roles WHERE id = p_id)
            WHEN 'demos' THEN EXISTS (SELECT 1 FROM public.platform_demo_requests WHERE id = p_id)
            WHEN 'email-templates' THEN EXISTS (SELECT 1 FROM public.platform_email_templates WHERE id = p_id)
            WHEN 'smtp' THEN p_id = '00000000-0000-0000-0000-000000000001'::UUID
                AND EXISTS (SELECT 1 FROM public.platform_smtp_config WHERE id = p_id)
            WHEN 'notifications' THEN EXISTS (SELECT 1 FROM public.platform_notifications WHERE id = p_id)
            ELSE false
        END;
        IF NOT v_exists THEN
            RAISE EXCEPTION 'Platform module record not found' USING ERRCODE = 'P0002';
        END IF;
    END IF;

    CASE p_module
        WHEN 'pricing' THEN
            INSERT INTO public.platform_pricing_tiers AS p (
                id, code, name, description, amount, currency, billing_interval, trial_days,
                features, is_active, sort_order
            )
            VALUES (
                v_id, p_data->>'code', p_data->>'name', NULLIF(p_data->>'description', ''),
                (p_data->>'amount')::NUMERIC, COALESCE(NULLIF(p_data->>'currency', ''), 'INR'),
                p_data->>'billing_interval', COALESCE((p_data->>'trial_days')::INTEGER, 14),
                COALESCE(p_data->'features', '[]'::JSONB),
                COALESCE((p_data->>'is_active')::BOOLEAN, true),
                COALESCE((p_data->>'sort_order')::INTEGER, 0)
            )
            ON CONFLICT (id) DO UPDATE SET
                code = EXCLUDED.code, name = EXCLUDED.name, description = EXCLUDED.description,
                amount = EXCLUDED.amount, currency = EXCLUDED.currency,
                billing_interval = EXCLUDED.billing_interval, trial_days = EXCLUDED.trial_days,
                features = EXCLUDED.features,
                is_active = EXCLUDED.is_active, sort_order = EXCLUDED.sort_order,
                updated_at = CURRENT_TIMESTAMP;
        WHEN 'subscriptions' THEN
            IF p_id IS NOT NULL THEN
                UPDATE public.platform_subscriptions AS s
                SET institute_id = (p_data->>'institution_id')::UUID,
                    pricing_tier_id = (p_data->>'pricing_tier_id')::UUID,
                    status = COALESCE(NULLIF(p_data->>'status', ''), 'trial'),
                    starts_at = COALESCE(NULLIF(p_data->>'starts_at', '')::DATE, CURRENT_DATE),
                    ends_at = NULLIF(p_data->>'ends_at', '')::DATE,
                    trial_ends_at = NULLIF(p_data->>'trial_ends_at', '')::DATE,
                    notes = NULLIF(p_data->>'notes', ''),
                    updated_at = CURRENT_TIMESTAMP
                WHERE s.id = p_id
                RETURNING s.id INTO v_id;
            ELSE
                INSERT INTO public.platform_subscriptions AS s (
                    id, institute_id, pricing_tier_id, status, starts_at, ends_at, trial_ends_at, notes
                )
                VALUES (
                    v_id, (p_data->>'institution_id')::UUID, (p_data->>'pricing_tier_id')::UUID,
                    COALESCE(NULLIF(p_data->>'status', ''), 'trial'),
                    COALESCE(NULLIF(p_data->>'starts_at', '')::DATE, CURRENT_DATE),
                    NULLIF(p_data->>'ends_at', '')::DATE, NULLIF(p_data->>'trial_ends_at', '')::DATE,
                    NULLIF(p_data->>'notes', '')
                )
                ON CONFLICT (institute_id) DO UPDATE SET
                    pricing_tier_id = EXCLUDED.pricing_tier_id,
                    status = EXCLUDED.status, starts_at = EXCLUDED.starts_at, ends_at = EXCLUDED.ends_at,
                    trial_ends_at = EXCLUDED.trial_ends_at, notes = EXCLUDED.notes,
                    updated_at = CURRENT_TIMESTAMP
                RETURNING s.id INTO v_id;
            END IF;
        WHEN 'payments' THEN
            INSERT INTO public.platform_billing_payments AS p (
                id, institute_id, subscription_id, invoice_number, amount, currency, status,
                payment_method, reference_number, due_date, paid_at, notes
            )
            VALUES (
                v_id, (p_data->>'institution_id')::UUID, NULLIF(p_data->>'subscription_id', '')::UUID,
                p_data->>'invoice_number', (p_data->>'amount')::NUMERIC,
                COALESCE(NULLIF(p_data->>'currency', ''), 'INR'),
                COALESCE(NULLIF(p_data->>'status', ''), 'pending'),
                NULLIF(p_data->>'payment_method', ''), NULLIF(p_data->>'reference_number', ''),
                NULLIF(p_data->>'due_date', '')::DATE, NULLIF(p_data->>'paid_at', '')::DATE,
                NULLIF(p_data->>'notes', '')
            )
            ON CONFLICT (id) DO UPDATE SET
                institute_id = EXCLUDED.institute_id, subscription_id = EXCLUDED.subscription_id,
                invoice_number = EXCLUDED.invoice_number, amount = EXCLUDED.amount,
                currency = EXCLUDED.currency, status = EXCLUDED.status,
                payment_method = EXCLUDED.payment_method, reference_number = EXCLUDED.reference_number,
                due_date = EXCLUDED.due_date, paid_at = EXCLUDED.paid_at, notes = EXCLUDED.notes,
                updated_at = CURRENT_TIMESTAMP;
        WHEN 'users' THEN
            IF p_id IS NULL AND NULLIF(p_data->>'password_hash', '') IS NULL THEN
                RAISE EXCEPTION 'A password is required for a new platform user' USING ERRCODE = '22023';
            END IF;
            INSERT INTO public.platform_admin_users AS u (
                id, role_id, name, email, phone, password_hash, is_active
            )
            VALUES (
                v_id, (p_data->>'role_id')::UUID, p_data->>'name', LOWER(p_data->>'email'),
                NULLIF(p_data->>'phone', ''),
                COALESCE(NULLIF(p_data->>'password_hash', ''), (SELECT password_hash FROM public.platform_admin_users WHERE id = p_id)),
                COALESCE((p_data->>'is_active')::BOOLEAN, true)
            )
            ON CONFLICT (id) DO UPDATE SET
                role_id = EXCLUDED.role_id, name = EXCLUDED.name, email = EXCLUDED.email,
                phone = EXCLUDED.phone,
                password_hash = EXCLUDED.password_hash,
                is_active = EXCLUDED.is_active, updated_at = CURRENT_TIMESTAMP;
        WHEN 'roles' THEN
            INSERT INTO public.platform_admin_roles AS r (id, name, description, permissions)
            VALUES (
                v_id, p_data->>'name', NULLIF(p_data->>'description', ''),
                COALESCE(p_data->'permissions', '[]'::JSONB)
            )
            ON CONFLICT (id) DO UPDATE SET
                name = EXCLUDED.name, description = EXCLUDED.description,
                permissions = EXCLUDED.permissions, updated_at = CURRENT_TIMESTAMP;
        WHEN 'access-management' THEN
            UPDATE public.platform_admin_roles AS r
            SET permissions = COALESCE(p_data->'permissions', '[]'::JSONB),
                updated_at = CURRENT_TIMESTAMP
            WHERE r.id = p_id;
            IF NOT FOUND THEN
                RAISE EXCEPTION 'Platform role not found' USING ERRCODE = 'P0002';
            END IF;
        WHEN 'demos' THEN
            INSERT INTO public.platform_demo_requests AS d (
                id, contact_name, organization_name, email, phone, message, status, follow_up_at
            )
            VALUES (
                v_id, p_data->>'contact_name', p_data->>'organization_name', LOWER(p_data->>'email'),
                NULLIF(p_data->>'phone', ''), NULLIF(p_data->>'message', ''),
                COALESCE(NULLIF(p_data->>'status', ''), 'new'),
                NULLIF(p_data->>'follow_up_at', '')::TIMESTAMPTZ
            )
            ON CONFLICT (id) DO UPDATE SET
                contact_name = EXCLUDED.contact_name, organization_name = EXCLUDED.organization_name,
                email = EXCLUDED.email, phone = EXCLUDED.phone, message = EXCLUDED.message,
                status = EXCLUDED.status, follow_up_at = EXCLUDED.follow_up_at,
                updated_at = CURRENT_TIMESTAMP;
        WHEN 'email-templates' THEN
            INSERT INTO public.platform_email_templates AS t (
                id, code, name, channel, language, subject, body, is_active
            )
            VALUES (
                v_id, p_data->>'code', p_data->>'name',
                COALESCE(NULLIF(p_data->>'channel', ''), 'email'),
                COALESCE(NULLIF(p_data->>'language', ''), 'en'),
                NULLIF(p_data->>'subject', ''), p_data->>'body',
                COALESCE((p_data->>'is_active')::BOOLEAN, true)
            )
            ON CONFLICT (id) DO UPDATE SET
                code = EXCLUDED.code, name = EXCLUDED.name, channel = EXCLUDED.channel,
                language = EXCLUDED.language, subject = EXCLUDED.subject, body = EXCLUDED.body,
                is_active = EXCLUDED.is_active, updated_at = CURRENT_TIMESTAMP;
        WHEN 'smtp' THEN
            v_id := '00000000-0000-0000-0000-000000000001'::UUID;
            INSERT INTO public.platform_smtp_config AS s (
                id, host, port, username, password_enc, from_name, from_email, secure
            )
            VALUES (
                v_id, p_data->>'host', (p_data->>'port')::INTEGER,
                NULLIF(p_data->>'username', ''), NULLIF(p_data->>'password_enc', ''),
                NULLIF(p_data->>'from_name', ''), p_data->>'from_email',
                COALESCE((p_data->>'secure')::BOOLEAN, false)
            )
            ON CONFLICT (id) DO UPDATE SET
                host = EXCLUDED.host, port = EXCLUDED.port, username = EXCLUDED.username,
                password_enc = COALESCE(EXCLUDED.password_enc, s.password_enc),
                from_name = EXCLUDED.from_name, from_email = EXCLUDED.from_email,
                secure = EXCLUDED.secure, updated_at = CURRENT_TIMESTAMP;
        WHEN 'notifications' THEN
            INSERT INTO public.platform_notifications AS n (id, title, message, type, is_read)
            VALUES (
                v_id, p_data->>'title', p_data->>'message',
                COALESCE(NULLIF(p_data->>'type', ''), 'info'),
                COALESCE((p_data->>'is_read')::BOOLEAN, false)
            )
            ON CONFLICT (id) DO UPDATE SET
                title = EXCLUDED.title, message = EXCLUDED.message,
                type = EXCLUDED.type, is_read = EXCLUDED.is_read;
        ELSE
            RAISE EXCEPTION 'Unsupported or read-only platform module: %', p_module USING ERRCODE = '22023';
    END CASE;
    RETURN v_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_super_admin_module_delete(p_module TEXT, p_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
VOLATILE
AS $function$
DECLARE
    v_deleted BOOLEAN := false;
BEGIN
    CASE p_module
        WHEN 'pricing' THEN DELETE FROM public.platform_pricing_tiers WHERE id = p_id; v_deleted := FOUND;
        WHEN 'subscriptions' THEN DELETE FROM public.platform_subscriptions WHERE id = p_id; v_deleted := FOUND;
        WHEN 'payments' THEN DELETE FROM public.platform_billing_payments WHERE id = p_id; v_deleted := FOUND;
        WHEN 'users' THEN DELETE FROM public.platform_admin_users WHERE id = p_id; v_deleted := FOUND;
        WHEN 'roles' THEN DELETE FROM public.platform_admin_roles WHERE id = p_id; v_deleted := FOUND;
        WHEN 'demos' THEN DELETE FROM public.platform_demo_requests WHERE id = p_id; v_deleted := FOUND;
        WHEN 'email-templates' THEN DELETE FROM public.platform_email_templates WHERE id = p_id; v_deleted := FOUND;
        WHEN 'notifications' THEN DELETE FROM public.platform_notifications WHERE id = p_id; v_deleted := FOUND;
        ELSE RAISE EXCEPTION 'Unsupported or read-only platform module: %', p_module USING ERRCODE = '22023';
    END CASE;
    RETURN v_deleted;
END;
$function$;
