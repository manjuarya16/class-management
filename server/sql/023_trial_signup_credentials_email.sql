INSERT INTO public.platform_email_templates (
    code,
    name,
    channel,
    language,
    subject,
    body,
    is_active
)
VALUES (
    'trial_institution_signup',
    'Trial Institution Signup Credentials',
    'email',
    'en',
    'Your {{institution_name}} free trial is ready',
    $template$
<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Your trial is ready</title></head>
<body style="margin:0;padding:28px 12px;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif;color:#172033;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;"><tr><td align="center">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;max-width:620px;border:1px solid #e5e7eb;border-radius:14px;background:#ffffff;border-collapse:separate;overflow:hidden;">
      <tr><td style="padding:24px 30px;background:#111827;color:#ffffff;font-size:19px;font-weight:700;">Class Management</td></tr>
      <tr><td style="padding:28px 30px 30px;font-size:15px;line-height:1.65;color:#374151;">
        <h1 style="margin:0 0 12px;font-size:25px;line-height:1.3;color:#111827;">Your institution trial is ready</h1>
        <p style="margin:0 0 20px;">Hello {{admin_name}}, the {{trial_days}}-day free trial for {{institution_name}} is ready. Sign in with the administrator credentials below.</p>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 22px;border:1px solid #e5e7eb;border-radius:9px;border-collapse:separate;overflow:hidden;background:#fafafa;font-size:14px;">
          <tr><td style="padding:13px 16px;border-bottom:1px solid #e5e7eb;font-weight:600;color:#1f2937;">Institution email</td><td style="padding:13px 16px;border-bottom:1px solid #e5e7eb;text-align:right;word-break:break-word;color:#374151;">{{recipient_email}}</td></tr>
          <tr><td style="padding:13px 16px;border-bottom:1px solid #e5e7eb;font-weight:600;color:#1f2937;">Username</td><td style="padding:13px 16px;border-bottom:1px solid #e5e7eb;text-align:right;word-break:break-word;color:#374151;">{{username}}</td></tr>
          <tr><td style="padding:13px 16px;font-weight:600;color:#1f2937;">Password</td><td style="padding:13px 16px;text-align:right;font-weight:700;letter-spacing:1px;color:#374151;">{{password}}</td></tr>
        </table>
        <p style="margin:0 0 20px;color:#64748b;font-size:13px;">Keep your password private. This message was sent to the institution email address provided during signup.</p>
        <table role="presentation" cellspacing="0" cellpadding="0" align="center" style="margin:0 auto 24px;border-collapse:separate;"><tr><td align="center" bgcolor="#0891b2" style="border-radius:8px;"><a href="{{login_url}}" style="display:inline-block;padding:14px 28px;border-radius:8px;color:#ffffff;text-decoration:none;font-size:15px;font-weight:700;">Open your institution login&nbsp; &rarr;</a></td></tr></table>
        <p style="margin:0;text-align:center;color:#64748b;font-size:13px;">Class Management Team</p>
      </td></tr>
    </table>
  </td></tr></table>
</body>
</html>
$template$,
    true
)
ON CONFLICT (code) DO NOTHING;
