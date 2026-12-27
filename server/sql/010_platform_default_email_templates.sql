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
        'institution_created',
        'Institution Welcome',
        'email',
        'en',
        'Welcome to {{institution_name}}',
        E'Hello {{admin_name}},\n\nYour institution, {{institution_name}}, is ready on Class Management.\n\nSign in to your portal: {{login_url}}\nFor help, contact {{support_email}}.\n\nRegards,\nClass Management Team',
        true
    ),
    (
        'payment_link',
        'Payment Link',
        'email',
        'en',
        'Payment link for invoice {{invoice_number}}',
        E'Hello {{recipient_name}},\n\nPlease use the payment link below for invoice {{invoice_number}} from {{institution_name}}.\n\nAmount: {{currency}} {{amount}}\nDue date: {{due_date}}\nPayment link: {{payment_link}}\n\nIf you have already paid, please disregard this message.\n\nRegards,\n{{institution_name}}',
        true
    ),
    (
        'payment_reminder',
        'Payment Reminder',
        'email',
        'en',
        'Reminder: invoice {{invoice_number}} is due',
        E'Hello {{recipient_name}},\n\nThis is a reminder that invoice {{invoice_number}} for {{institution_name}} is due on {{due_date}}.\n\nAmount due: {{currency}} {{amount}}\nPayment link: {{payment_link}}\n\nIf you have already paid, please disregard this message.\n\nRegards,\n{{institution_name}}',
        true
    ),
    (
        'installment_reminder',
        'Installment Reminder',
        'email',
        'en',
        'Reminder: installment {{installment_number}} is due',
        E'Hello {{recipient_name}},\n\nA reminder that installment {{installment_number}} of {{total_installments}} for {{institution_name}} is due on {{due_date}}.\n\nAmount due: {{currency}} {{amount}}\nPayment link: {{payment_link}}\n\nIf you have already paid, please disregard this message.\n\nRegards,\n{{institution_name}}',
        true
    )
ON CONFLICT (code) DO NOTHING;
