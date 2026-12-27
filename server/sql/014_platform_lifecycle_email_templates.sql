INSERT INTO public.platform_email_templates (
    code,
    name,
    channel,
    language,
    subject,
    body,
    is_active
)
VALUES
    (
        'book_demo_confirmation',
        'Book Demo Confirmation',
        'email',
        'en',
        'We received your demo request for {{organization_name}}',
        E'Hello {{contact_name}},\n\nThank you for requesting a Class Management demo for {{organization_name}}. Our team has received your request and will contact you shortly to arrange the next steps.\n\nRegards,\nClass Management Team',
        true
    ),
    (
        'demo_converted_to_institution',
        'Demo Converted to Institution',
        'email',
        'en',
        'Your {{institution_name}} account is ready',
        E'Hello {{admin_name}},\n\nYour demo has been converted into an institution account for {{institution_name}}. You can now sign in to your institution workspace:\n\n{{login_url}}\n\nIf you need help getting started, contact {{support_email}}.\n\nRegards,\nClass Management Team',
        true
    ),
    (
        'trial_institution_activated',
        'Trial Institution Activated',
        'email',
        'en',
        'Your {{institution_name}} trial is active',
        E'Hello {{admin_name}},\n\nThe trial for {{institution_name}} is now active on the {{plan_name}} plan.\n\nTrial ends: {{trial_ends_at}}\nSign in: {{login_url}}\n\nFor help, contact {{support_email}}.\n\nRegards,\nClass Management Team',
        true
    ),
    (
        'payment_link',
        'Send Payment Link',
        'email',
        'en',
        'Payment link for invoice {{invoice_number}}',
        E'Hello {{recipient_name}},\n\nPlease use the payment link below for invoice {{invoice_number}} from {{institution_name}}.\n\nAmount: {{currency}} {{amount}}\nDue date: {{due_date}}\nPayment link: {{payment_link}}\n\nIf you have already paid, please disregard this message.\n\nRegards,\n{{institution_name}}',
        true
    ),
    (
        'subscription_updated',
        'Subscription Updated',
        'email',
        'en',
        'Subscription update for {{institution_name}}',
        E'Hello {{admin_name}},\n\nThe subscription for {{institution_name}} has been updated.\n\nPlan: {{plan_name}}\nStatus: {{subscription_status}}\nStarts: {{starts_at}}\nEnds: {{ends_at}}\n\nSign in to your institution workspace: {{login_url}}\nFor help, contact {{support_email}}.\n\nRegards,\nClass Management Team',
        true
    )
ON CONFLICT (code) DO NOTHING;
