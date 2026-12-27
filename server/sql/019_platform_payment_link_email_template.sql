INSERT INTO public.platform_email_templates (
    code,
    name,
    channel,
    language,
    subject,
    body,
    is_active,
    updated_at
)
VALUES (
    'payment_link',
    'Send Payment Link',
    'email',
    'en',
    'Payment due: invoice {{invoice_number}}',
    $$<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light">
  <title>Payment link</title>
  <style>
    @media only screen and (max-width: 620px) {
      .email-shell { width: 100% !important; }
      .email-content { padding: 24px 20px !important; }
      .amount-value { font-size: 26px !important; }
    }
  </style>
</head>
<body style="margin:0;padding:32px 12px;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#172033;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;">
    <tr>
      <td align="center">
        <table class="email-shell" role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;max-width:640px;border:1px solid #e2e8f0;border-radius:18px;background:#ffffff;border-collapse:separate;overflow:hidden;">
          <tr>
            <td style="padding:28px 32px;background:#102956;color:#ffffff;">
              <p style="margin:0;font-size:12px;font-weight:700;letter-spacing:1.8px;text-transform:uppercase;color:#bfdbfe;">Class Management</p>
              <h1 style="margin:12px 0 0;font-size:27px;line-height:1.25;color:#ffffff;">Your invoice is ready</h1>
              <p style="margin:8px 0 0;font-size:14px;line-height:1.6;color:#dbeafe;">A secure payment link for your institution</p>
            </td>
          </tr>
          <tr>
            <td class="email-content" style="padding:32px;">
              <p style="margin:0 0 12px;font-size:16px;line-height:1.6;">Hello {{recipient_name}},</p>
              <p style="margin:0 0 24px;font-size:14px;line-height:1.7;color:#475569;">There is a pending platform invoice for <strong style="color:#172033;">{{institution_name}}</strong>. Review the details below and complete payment securely online.</p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #e2e8f0;border-radius:12px;border-collapse:separate;overflow:hidden;">
                <tr>
                  <td style="padding:14px 16px;border-bottom:1px solid #e2e8f0;font-size:13px;font-weight:600;color:#64748b;">Invoice number</td>
                  <td align="right" style="padding:14px 16px;border-bottom:1px solid #e2e8f0;font-size:14px;font-weight:700;color:#172033;">{{invoice_number}}</td>
                </tr>
                <tr>
                  <td style="padding:14px 16px;border-bottom:1px solid #e2e8f0;font-size:13px;font-weight:600;color:#64748b;">Due date</td>
                  <td align="right" style="padding:14px 16px;border-bottom:1px solid #e2e8f0;font-size:14px;color:#172033;">{{due_date}}</td>
                </tr>
                <tr>
                  <td style="padding:18px 16px;font-size:13px;font-weight:600;color:#64748b;">Amount due</td>
                  <td align="right" class="amount-value" style="padding:18px 16px;font-size:28px;font-weight:700;letter-spacing:-.4px;color:#1d4ed8;">{{currency}} {{amount}}</td>
                </tr>
              </table>
              <table role="presentation" cellspacing="0" cellpadding="0" align="center" style="margin:28px auto 20px;border-collapse:separate;">
                <tr>
                  <td align="center" bgcolor="#2563eb" style="border-radius:10px;">
                    <a href="{{payment_link}}" style="display:inline-block;padding:15px 28px;border-radius:10px;color:#ffffff;text-decoration:none;font-size:15px;font-weight:700;">Pay invoice securely&nbsp; &rarr;</a>
                  </td>
                </tr>
              </table>
              <p style="margin:0 0 8px;text-align:center;font-size:12px;line-height:1.6;color:#64748b;">The payment page is protected and processed securely by Razorpay.</p>
              <p style="margin:20px 0 0;font-size:12px;line-height:1.6;color:#64748b;">If the button does not work, copy and paste this link into your browser:</p>
              <p style="margin:6px 0 0;word-break:break-all;font-size:12px;line-height:1.6;"><a href="{{payment_link}}" style="color:#1d4ed8;text-decoration:underline;">{{payment_link}}</a></p>
              <p style="margin:24px 0 0;font-size:13px;line-height:1.6;color:#475569;">If you have already paid, please disregard this message.</p>
              <p style="margin:20px 0 0;font-size:14px;line-height:1.6;color:#172033;">Regards,<br><strong>Class Management Billing</strong></p>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 24px;border-top:1px solid #e2e8f0;background:#f8fafc;text-align:center;font-size:12px;line-height:1.6;color:#64748b;">
              This message was sent to {{institution_name}} regarding invoice {{invoice_number}}.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>$$,
    true,
    CURRENT_TIMESTAMP
)
ON CONFLICT (code) DO UPDATE SET
    name = EXCLUDED.name,
    channel = EXCLUDED.channel,
    language = EXCLUDED.language,
    subject = EXCLUDED.subject,
    body = EXCLUDED.body,
    is_active = EXCLUDED.is_active,
    updated_at = CURRENT_TIMESTAMP
WHERE public.platform_email_templates.body = E'Hello {{recipient_name}},\n\nPlease use the payment link below for invoice {{invoice_number}} from {{institution_name}}.\n\nAmount: {{currency}} {{amount}}\nDue date: {{due_date}}\nPayment link: {{payment_link}}\n\nIf you have already paid, please disregard this message.\n\nRegards,\n{{institution_name}}';
