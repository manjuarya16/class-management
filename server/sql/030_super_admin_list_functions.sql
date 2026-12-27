CREATE OR REPLACE FUNCTION public.fn_super_admin_module_list_admin(
    p_module TEXT,
    p_actor_role_id UUID,
    p_is_platform_owner BOOLEAN DEFAULT FALSE
)
RETURNS TABLE (id UUID, data JSONB)
LANGUAGE plpgsql
STABLE
AS $function$
BEGIN
    CASE p_module
        WHEN 'payments' THEN
            RETURN QUERY
            SELECT payment.id, jsonb_build_object(
                'institution_id', institution.id,
                'institution_name', institution.name,
                'institution_type', institution.institute_type,
                'institution_registration_no', institution.registration_no,
                'institution_email', institution.email,
                'institution_phone', institution.phone,
                'institution_website', institution.website,
                'subscription_status', subscription.status,
                'subscription_id', payment.subscription_id,
                'invoice_number', payment.invoice_number,
                'amount', payment.amount,
                'currency', payment.currency,
                'status', payment.status,
                'payment_method', payment.payment_method,
                'reference_number', payment.reference_number,
                'due_date', payment.due_date,
                'paid_at', payment.paid_at,
                'notes', payment.notes,
                'created_at', payment.created_at
            )
            FROM public.platform_billing_payments AS payment
            JOIN public.institutes AS institution ON institution.id = payment.institute_id
            LEFT JOIN public.platform_subscriptions AS subscription ON subscription.institute_id = institution.id
            ORDER BY payment.created_at DESC;
        WHEN 'domains' THEN
            RETURN QUERY
            SELECT institution.id, jsonb_build_object(
                'institution_name', institution.name,
                'slug', institution.slug,
                'email', institution.email,
                'institution_type', institution.institute_type,
                'status', institution.status,
                'computed_status', COALESCE(subscription.status, institution.status),
                'subscription_status', subscription.status,
                'subscription_expiry_date', subscription.ends_at,
                'subscription_starts_at', subscription.starts_at,
                'trial_ends_at', subscription.trial_ends_at,
                'plan_trial_days', pricing.trial_days,
                'plan_name', pricing.name,
                'plan_code', pricing.code,
                'created_at', institution.created_at
            )
            FROM public.institutes AS institution
            LEFT JOIN public.platform_subscriptions AS subscription ON subscription.institute_id = institution.id
            LEFT JOIN public.platform_pricing_tiers AS pricing ON pricing.id = subscription.pricing_tier_id
            ORDER BY institution.name;
        WHEN 'users' THEN
            IF p_actor_role_id IS NULL THEN
                RAISE EXCEPTION 'A valid active platform role is required.' USING ERRCODE = '42501';
            END IF;
            RETURN QUERY
            WITH RECURSIVE descendants AS (
                SELECT role.id
                FROM public.platform_admin_roles AS role
                WHERE role.parent_role_id = p_actor_role_id
                UNION
                SELECT child.id
                FROM public.platform_admin_roles AS child
                JOIN descendants AS parent ON child.parent_role_id = parent.id
            )
            SELECT admin_user.id, jsonb_build_object(
                'name', admin_user.name,
                'email', admin_user.email,
                'phone', admin_user.phone,
                'role_id', role.id,
                'role_name', role.name,
                'parent_role_id', role.parent_role_id,
                'is_active', admin_user.is_active,
                'last_login_at', admin_user.last_login_at,
                'created_at', admin_user.created_at
            )
            FROM public.platform_admin_users AS admin_user
            JOIN public.platform_admin_roles AS role ON role.id = admin_user.role_id
            WHERE role.id IN (SELECT descendants.id FROM descendants)
            ORDER BY admin_user.name;
        WHEN 'roles' THEN
            IF p_actor_role_id IS NULL THEN
                RAISE EXCEPTION 'A valid active platform role is required.' USING ERRCODE = '42501';
            END IF;
            RETURN QUERY
            WITH RECURSIVE role_tree AS (
                SELECT role.id,
                       ARRAY[role.id]::UUID[] AS id_path,
                       ARRAY[role.name]::TEXT[] AS name_path
                FROM public.platform_admin_roles AS role
                WHERE role.parent_role_id IS NULL
                UNION
                SELECT child.id,
                       array_append(parent.id_path, child.id),
                       array_append(parent.name_path, child.name)
                FROM public.platform_admin_roles AS child
                JOIN role_tree AS parent ON child.parent_role_id = parent.id
                WHERE NOT child.id = ANY(parent.id_path)
            ),
            descendants AS (
                SELECT role.id
                FROM public.platform_admin_roles AS role
                WHERE role.parent_role_id = p_actor_role_id
                UNION
                SELECT child.id
                FROM public.platform_admin_roles AS child
                JOIN descendants AS parent ON child.parent_role_id = parent.id
            )
            SELECT role.id, jsonb_build_object(
                'name', role.name,
                'description', role.description,
                'parent_role_id', role.parent_role_id,
                'parent_role_name', parent.name,
                'permissions', role.permissions,
                'created_at', role.created_at
            )
            FROM public.platform_admin_roles AS role
            JOIN role_tree ON role_tree.id = role.id
            LEFT JOIN public.platform_admin_roles AS parent ON parent.id = role.parent_role_id
            WHERE p_is_platform_owner OR role.id IN (SELECT descendants.id FROM descendants)
            ORDER BY role_tree.name_path;
        WHEN 'access-management' THEN
            IF p_actor_role_id IS NULL THEN
                RAISE EXCEPTION 'A valid active platform role is required.' USING ERRCODE = '42501';
            END IF;
            RETURN QUERY
            WITH RECURSIVE descendants AS (
                SELECT role.id
                FROM public.platform_admin_roles AS role
                WHERE role.parent_role_id = p_actor_role_id
                UNION
                SELECT child.id
                FROM public.platform_admin_roles AS child
                JOIN descendants AS parent ON child.parent_role_id = parent.id
            )
            SELECT role.id, jsonb_build_object(
                'role_name', role.name,
                'permissions', role.permissions,
                'parent_role_id', role.parent_role_id
            )
            FROM public.platform_admin_roles AS role
            WHERE role.id IN (SELECT descendants.id FROM descendants)
            ORDER BY role.name;
        WHEN 'pricing' THEN
            RETURN QUERY
            SELECT pricing.id, jsonb_build_object(
                'code', pricing.code,
                'name', pricing.name,
                'description', pricing.description,
                'amount', pricing.amount,
                'currency', pricing.currency,
                'billing_interval', pricing.billing_interval,
                'trial_days', pricing.trial_days,
                'features', pricing.features,
                'is_active', pricing.is_active,
                'sort_order', pricing.sort_order
            )
            FROM public.platform_pricing_tiers AS pricing
            ORDER BY pricing.sort_order, pricing.name;
        WHEN 'demos' THEN
            RETURN QUERY
            SELECT demo.id, jsonb_build_object(
                'contact_name', demo.contact_name,
                'organization_name', demo.organization_name,
                'email', demo.email,
                'phone', demo.phone,
                'message', demo.message,
                'status', demo.status,
                'demo_scheduled_at', demo.demo_scheduled_at,
                'follow_up_at', demo.follow_up_at,
                'demo_schedule_history', COALESCE((
                    SELECT jsonb_agg(
                        jsonb_build_object(
                            'id', schedule.id,
                            'previous_scheduled_at', schedule.previous_scheduled_at,
                            'scheduled_at', schedule.scheduled_at,
                            'changed_by_name', schedule.changed_by_name,
                            'changed_by_email', schedule.changed_by_email,
                            'created_at', schedule.created_at
                        )
                        ORDER BY schedule.created_at DESC
                    )
                    FROM public.platform_demo_schedule_history AS schedule
                    WHERE schedule.demo_request_id = demo.id
                ), '[]'::JSONB),
                'follow_up_logs', COALESCE((
                    SELECT jsonb_agg(
                        jsonb_build_object(
                            'id', log.id,
                            'note', log.note,
                            'created_by_name', log.created_by_name,
                            'created_by_email', log.created_by_email,
                            'created_at', log.created_at
                        )
                        ORDER BY log.created_at DESC
                    )
                    FROM public.platform_demo_follow_up_logs AS log
                    WHERE log.demo_request_id = demo.id
                ), '[]'::JSONB),
                'created_at', demo.created_at
            )
            FROM public.platform_demo_requests AS demo
            ORDER BY demo.created_at DESC;
        ELSE
            RETURN QUERY
            SELECT module_record.id, module_record.data
            FROM public.fn_super_admin_module_list(p_module) AS module_record;
    END CASE;
END;
$function$;
