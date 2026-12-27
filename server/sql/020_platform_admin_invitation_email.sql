INSERT INTO public.platform_email_templates (
    code, name, channel, language, subject, body, is_active
)
VALUES (
    'platform_admin_invitation',
    'Platform Administrator Invitation',
    'email',
    'en',
    'Your Super Admin account is ready',
    '<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>Super Admin account</title></head>
<body style="margin:0;padding:28px 12px;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif;color:#172033;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;"><tr><td align="center">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;max-width:620px;border:1px solid #e5e7eb;border-radius:14px;background:#ffffff;border-collapse:separate;overflow:hidden;">
      <tr><td style="padding:24px 30px;background:#111827;color:#ffffff;font-size:19px;font-weight:700;">Class Management Platform</td></tr>
      <tr><td style="padding:28px 30px 30px;font-size:15px;line-height:1.65;color:#374151;">
        <h1 style="margin:0 0 12px;font-size:25px;line-height:1.3;color:#111827;">Your administrator account is ready</h1>
        <p style="margin:0 0 20px;">Hello {{name}}, your platform administrator account has been created. Use the credentials below to sign in.</p>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 22px;border:1px solid #e5e7eb;border-radius:9px;border-collapse:separate;overflow:hidden;background:#fafafa;font-size:14px;">
          <tr><td style="padding:13px 16px;border-bottom:1px solid #e5e7eb;font-weight:600;color:#1f2937;">Username</td><td style="padding:13px 16px;border-bottom:1px solid #e5e7eb;text-align:right;word-break:break-word;color:#374151;">{{username}}</td></tr>
          <tr><td style="padding:13px 16px;font-weight:600;color:#1f2937;">Temporary password</td><td style="padding:13px 16px;text-align:right;font-weight:700;letter-spacing:1px;color:#374151;">{{temporary_password}}</td></tr>
        </table>
        <p style="margin:0 0 20px;color:#64748b;font-size:13px;">Keep your password private. Your available platform sections are determined by the role assigned to your account.</p>
        <table role="presentation" cellspacing="0" cellpadding="0" align="center" style="margin:0 auto 24px;border-collapse:separate;"><tr><td align="center" bgcolor="#2563eb" style="border-radius:8px;"><a href="{{login_url}}" style="display:inline-block;padding:14px 28px;border-radius:8px;color:#ffffff;text-decoration:none;font-size:15px;font-weight:700;">Sign in to Super Admin&nbsp; &rarr;</a></td></tr></table>
        <p style="margin:0;text-align:center;color:#64748b;font-size:13px;">If you were not expecting this account, contact your platform administrator.</p>
      </td></tr>
      <tr><td style="padding:18px 24px;border-top:1px solid #e5e7eb;text-align:center;color:#64748b;font-size:13px;">Class Management Platform</td></tr>
    </table>
  </td></tr></table>
</body></html>',
    true
)
ON CONFLICT (code) DO NOTHING;
