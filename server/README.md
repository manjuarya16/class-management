# Server administration setup

## Platform Super Admin modules

Apply `sql/008_platform_super_admin_modules.sql` to the same PostgreSQL database used by the server, after migrations `001`–`007`. It creates the platform-only users, roles, pricing tiers, subscriptions, manual payment ledger, demo requests, email templates, SMTP settings, and notifications. It also seeds the built-in **Super Admin** role with all platform permissions.

For databases where migration `008` has already been applied, also apply `sql/009_platform_pricing_trial_days.sql` to add trial duration to pricing tiers.

Apply `sql/010_platform_default_email_templates.sql` to seed reusable institution welcome, payment link, payment reminder, and installment reminder templates. The seed is safe to rerun and will not overwrite customized templates. Template placeholders such as `{{payment_link}}` are stored as text; this migration does not send emails or generate payment links.

Apply `sql/011_ngo_institution_type.sql` to enable NGO organizations for institution signup and administration.

Apply `sql/012_demo_follow_up_notes.sql` if you need to keep the legacy single follow-up notes field.

Apply `sql/013_demo_follow_up_history.sql` to keep a timestamped history of follow-up notes; it imports existing legacy notes when migration `012` has been applied.

Apply `sql/014_platform_lifecycle_email_templates.sql` to seed book-demo confirmation, demo conversion, trial activation, payment link, and subscription update templates. The seed is safe to rerun and will not overwrite customized templates. These records are reusable content only; application events do not send them automatically.

Apply `sql/015_platform_razorpay_billing.sql` after migrations `008`–`014` to enable online payment of pending platform invoices. Until the Super Admin payment gateway is configured, `PLATFORM_RAZORPAY_KEY_ID` and `PLATFORM_RAZORPAY_KEY_SECRET` can provide the platform-owned Razorpay credentials. Never use institution gateway credentials for platform subscriptions, and never expose the key secret to the client. The key ID is returned only to an authenticated Super Admin to open Razorpay Checkout. A successful captured payment marks the invoice paid; linked subscriptions are not automatically activated or extended. The Payments module requires `platform.payments.edit` permission for checkout. Once a Razorpay order exists, the invoice cannot be deleted or have its billed amount, currency, institution, or invoice number changed, preventing an open checkout from being applied to altered invoice details.

Apply `sql/016_remove_demo_from_pricing_tier_names.sql` to remove the standalone word “Demo” from existing pricing tier names. Plan codes and subscriptions remain unchanged.

Apply `sql/017_unique_institution_emails.sql` to prevent duplicate institution contact emails, ignoring letter case and surrounding spaces. Resolve any existing duplicate institution emails before applying the migration.

Apply `sql/018_platform_payment_gateway.sql` to configure the platform-owned Razorpay account in **Super Admin → Billing → Payment Gateway**. The account secret is encrypted with `PLATFORM_CONFIG_ENCRYPTION_KEY`; an active database configuration takes precedence over the legacy platform Razorpay environment variables. Institution gateway credentials are never used for platform invoices.

Apply `sql/019_platform_payment_link_email_template.sql` to replace the built-in plain-text payment link template with a responsive HTML email design and plain-text fallback. Existing customized payment link templates are preserved.

Apply `sql/020_platform_admin_invitation_email.sql` to seed the email template used when a platform administrator is created. Configure platform SMTP and `CLIENT_APP_URL` (or `FRONTEND_URL` / `WEB_APP_URL`) so the invitation contains a working Super Admin login link. The account is removed if the invitation email cannot be sent.

Apply `sql/021_platform_admin_role_hierarchy.sql` to add platform role hierarchy support, then apply `sql/022_platform_admin_role_parent.sql` to establish parent-role relationships. Existing roles are linked as **Super Admin > Admin > Branch Manager**; other existing roles without a parent are placed under Admin when available, otherwise under Super Admin. In the Roles form, select a parent role instead of entering a numeric rank. Users can view and manage accounts assigned to descendant roles only; the same restriction applies to role assignment, role management, and access-management APIs. Super Admin is the root role, and role cycles are rejected.

The configured root account continues to use `SUPER_ADMIN_EMAIL` and `SUPER_ADMIN_PASSWORD_HASH`. Other platform administrators are created under **Users**; a temporary password and Super Admin login link are emailed to the account address. Their assigned platform role determines which modules and API actions they can access after signing in.

Apply `sql/023_trial_signup_credentials_email.sql` to seed the trial signup email template. Configure platform SMTP and `CLIENT_APP_URL` (or `FRONTEND_URL` / `WEB_APP_URL`) before accepting trial signups. The email is sent to the institution email address entered on the signup form and includes the administrator username, the password chosen during signup, and the tenant login link. A trial signup is rolled back if the credentials email cannot be sent.

Apply `sql/024_attendance_management.sql` after migrations `001`–`023` to enable the Attendance Management module. The migration preserves existing `student_attendance` records and status values, adds branch and subject support, creates separate teacher and staff attendance tables, and adds employee leave tables. Teacher and staff employees reuse `institute_users`; no duplicate employee master is created.

Apply `sql/025_student_staff_leave_requests.sql` after migration `024` to let administrators submit and review leave requests for students and institute staff.

Apply `sql/026_attendance_database_functions.sql` after migration `025` to install the PostgreSQL functions used by the attendance service for registers, attendance saves, employee calendars, leave management, auditing, and reports.

Apply `sql/027_qr_attendance.sql` after migration `026` to enable rotating, one-use attendance QR tokens. Student ID-card QR codes stay permanent; each scan issues a short-lived internal token. Teacher and staff QR scans record campus check-in, then check-out on the next scan.

Apply `sql/028_demo_rescheduling.sql` and `sql/029_demo_schedule_history.sql` after migration `027` to store demo appointment times and their change history. Apply `sql/030_super_admin_list_functions.sql` after `029` to move the Super Admin module list queries into the database while retaining role-scoped user, role, and access-management results.

Apply `sql/031_super_admin_payment_installment_details.sql` after migration `030` to provide installment dates and per-invoice paid/pending amounts to downloaded Super Admin invoices.

Apply `sql/032_student_daily_and_lecture_attendance.sql` after migration `031` to separate student campus check-in/check-out from lecture attendance and to enable attendance per scheduled timetable slot. For an existing database, re-run the updated `sql/026_attendance_database_functions.sql` and `sql/027_qr_attendance.sql` before applying `032` so registers and QR scans recognize teaching roles consistently. Student permanent ID-card QR scans toggle campus check-in and check-out; these punches do not mark a lecture. Teachers select an assigned, persisted timetable session and submit the active students enrolled in that batch and subject after the scheduled end time. Date-wise timetable sessions are valid only on their configured date, and end-time checks use the institute timezone. The student portal shows today's campus punch times and per-lecture attendance history. Non-teaching staff continue to use daily check-in/check-out only.

Apply `sql/033_course_subject_catalog_seed.sql` to create the `public.seed_course_subject_catalog(p_institute_slug)` database function. Call it with one institute's slug to add missing catalog courses, subjects, and course-subject links; it is safe to rerun and does not seed other institutes.

Apply `sql/034_teacher_substitution_occurrences.sql` after `033` to add timetable-rule lifecycle fields and the per-date `timetable_occurrences` layer. Existing attendance stays attached to its original timetable slot; new occurrence rows are created for active rules from seven days before the institute's local current date through the next 90 days. New rules and extended rules generate occurrences in the same transaction, and the server fills the rolling window daily. The daily generator uses a transaction-scoped PostgreSQL advisory lock across server instances and can be disabled with `DISABLE_TIMETABLE_OCCURRENCE_GENERATION=true`. Occurrence date and local times are retained for display, while `starts_at` and `ends_at` store UTC instants calculated with the institute timezone. Timetable rules linked to student attendance or submitted teaching sessions cannot be hard-deleted.

The Academics timetable page's **View dates** action lists a rule's generated occurrences and supports date-range and status filters. It flags approved teacher leave on a scheduled date as **on leave** and pending leave requests separately. The scoped `GET /staff/timetable/occurrences` endpoint accepts `rule_id`, `from_date`, `through_date`, and optional `status` query parameters; a date range is limited to 366 days.

Apply `sql/035_timetable_occurrence_substitutions.sql` after `034` to enable per-occurrence substitute requests. From **View dates**, authorized staff can choose a teacher with no approved leave or overlapping lecture, provide a reason, and send a request. The teacher accepts or declines it from their timetable; acceptance updates only that occurrence, while a decline flags it for admin action.

Apply `sql/036_teacher_subject_attendance.sql` after `035` to store teacher QR attendance separately from daily campus check-in/out. Teachers scan their own permanent ID-card QR from the subject attendance page to mark themselves present once per selected batch, subject, and institute-local date. The page shows each teacher their latest 50 subject-attendance scans, and the API verifies history belongs to the signed-in teacher. The new scanner does not change student attendance or daily teacher attendance.

Apply `sql/037_student_attendance_marked_at.sql` after `036` to store the time a student status is selected in the attendance roster. The selected time is saved atomically with the existing **Save Attendance** action and shown beside the saved status. Existing attendance records are retained; their new marked-time field stays empty.

Attendance access is role-scoped: students can view their own records at `/public/student/attendance` and their holidays/leave calendar at `/public/student/calendar`; teachers can view and mark student attendance for their assigned batches and subjects, record their own current-day subject attendance using their ID QR, view their daily employee attendance at `/attendance/me`, and access their own leave/holiday calendar at `/attendance/calendar`; non-teaching staff can view only their own employee attendance and leave/holiday calendar; institution administrators manage attendance, leave requests, and reports.

## Public demo and trial signup

The public onboarding page is available at `/book-demo` and `/start-trial`. Demo requests are stored in `platform_demo_requests`. Super Admins with demo-edit, organization-create, and subscription-create permissions can activate a demo request as a trial or active subscription; the organization, administrator, subscription, and converted request status are saved in one transaction. This does not collect payment details or send an invitation. Public trial signup is available for active pricing tiers with a positive `trial_days` value; it creates an organization (including NGO registration and mission details) and its first administrator, records a trial subscription, and emails the login details to the institution email address. The administrator is not automatically signed in. The account and subscription are created in one database transaction. This does not collect payment details or enable automatic billing.

## SMTP password encryption

Before saving SMTP or platform payment gateway secrets, configure `PLATFORM_CONFIG_ENCRYPTION_KEY` in the server environment as exactly 64 hexadecimal characters (32 bytes). The server loads `server/.env` before `server/.env.local`, so values in `.env` take precedence. Both files are local configuration and must not be committed. Generate a key with:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Keep the key stable and private. SMTP passwords are stored encrypted, and the API never returns them. Losing or changing the key makes existing encrypted SMTP credentials unusable.
