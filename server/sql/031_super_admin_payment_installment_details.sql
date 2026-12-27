CREATE OR REPLACE FUNCTION public.fn_super_admin_payment_list()
RETURNS TABLE (id UUID, data JSONB)
LANGUAGE SQL
STABLE
AS $function$
    SELECT payment.id, module_record.data || jsonb_build_object(
        'package_plan_id', payment.package_plan_id,
        'is_package_payment', COALESCE(
            payment.package_plan_id IS NOT NULL
                OR LEFT(payment.payment_method, 8) = 'package_'
                OR payment.notes LIKE '{"purpose":"package_upgrade"%',
            FALSE
        ),
        'installment_number', COALESCE(
            payment.installment_number,
            CASE
                WHEN payment.notes LIKE '{"purpose":"package_upgrade"%'
                THEN NULLIF((payment.notes::JSONB ->> 'installment_number'), '')::INTEGER
            END,
            CASE
                WHEN payment.package_plan_id IS NULL
                    AND payment.notes LIKE '{"purpose":"package_upgrade"%'
                THEN 1
            END
        ),
        'installment_count', COALESCE(
            payment_plan.installment_count,
            CASE
                WHEN payment.notes LIKE '{"purpose":"package_upgrade"%'
                THEN NULLIF((payment.notes::JSONB ->> 'installment_count'), '')::INTEGER
            END,
            CASE
                WHEN payment.package_plan_id IS NULL
                    AND payment.notes LIKE '{"purpose":"package_upgrade"%'
                THEN 1
            END
        ),
        'package_name', pricing_tier.name,
        'paid_amount', CASE WHEN payment.status = 'paid' THEN payment.amount ELSE 0 END,
        'pending_amount', CASE WHEN payment.status = 'pending' THEN payment.amount ELSE 0 END
    )
    FROM public.fn_super_admin_module_list_admin('payments', NULL, FALSE) AS module_record
    JOIN public.platform_billing_payments AS payment ON payment.id = module_record.id
    LEFT JOIN public.platform_package_payment_plans AS payment_plan
        ON payment_plan.id = payment.package_plan_id
    LEFT JOIN public.platform_pricing_tiers AS pricing_tier
        ON pricing_tier.id = COALESCE(
            payment_plan.pricing_tier_id,
            CASE
                WHEN payment.notes LIKE '{"purpose":"package_upgrade"%'
                THEN NULLIF((payment.notes::JSONB ->> 'pricing_tier_id'), '')::UUID
            END
        )
    ORDER BY payment.created_at DESC;
$function$;
