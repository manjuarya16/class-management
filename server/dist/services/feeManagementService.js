"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.reconcileStaleOnlinePendingPayments = exports.reconcileSingleOnlinePendingPayment = exports.runDailyAutoFeeRemindersJob = void 0;
const pino_1 = __importDefault(require("pino"));
const zod_1 = require("zod");
const db_1 = __importDefault(require("@src/db/db"));
const ensureFeeSchema_1 = require("@src/db/ensureFeeSchema");
const userScope_1 = require("@src/utils/userScope");
const instituteConfigHelper_1 = require("@src/services/instituteConfigHelper");
const paymentGatewayService_1 = require("@src/services/paymentGatewayService");
const smtpSettingsService_1 = require("@src/services/smtpSettingsService");
const admissionService_1 = require("@src/services/admissionService");
const feeLedgerHelper_1 = require("@src/services/feeLedgerHelper");
const logger = (0, pino_1.default)();
const uuidSchema = zod_1.z.string().uuid();
const getSessionAuth = (req) => {
    const user = req.user;
    const instituteId = typeof user?.institute_id === 'string' && uuidSchema.safeParse(user.institute_id).success
        ? user.institute_id
        : null;
    const staffId = typeof user?.id === 'string' && uuidSchema.safeParse(user.id).success ? user.id : null;
    return { instituteId, staffId };
};
const getActorName = (req) => {
    const user = req.user;
    if (typeof user?.name === 'string' && user.name.trim())
        return user.name.trim();
    if (typeof user?.email === 'string' && user.email.trim())
        return user.email.trim();
    return 'System User';
};
const insertFeeAuditLog = async (dbClient, req, instituteId, action, description) => {
    await dbClient
        .query(`INSERT INTO public.audit_logs (institute_id, user_name, module, action, description, ip_address)
       VALUES ($1::uuid, $2, 'fees', $3, $4, $5)`, [instituteId, getActorName(req), action, description, req.ip || null])
        .catch((err) => {
        logger.warn({ err, instituteId, action }, 'Non-blocking fee audit log note');
    });
};
const discountSchemeSchema = zod_1.z.object({
    code: zod_1.z.string().trim().min(2).max(50).optional(),
    name: zod_1.z.string().trim().min(2).max(150),
    category: zod_1.z.enum(['discount']).default('discount'),
    discount_type: zod_1.z.enum(['percentage', 'fixed']).default('percentage'),
    value: zod_1.z.coerce.number().nonnegative().max(10000000),
    description: zod_1.z.string().trim().max(500).optional().default(''),
    status: zod_1.z.enum(['Active', 'Inactive']).optional().default('Active'),
}).refine((d) => d.discount_type !== 'percentage' || d.value <= 100, {
    message: 'Percentage discount value cannot exceed 100%',
});
const adjustmentSchema = zod_1.z.object({
    application_id: zod_1.z.string().uuid().optional().nullable(),
    scheme_id: zod_1.z.string().uuid().optional().nullable(),
    adjustment_type: zod_1.z.enum(['discount']).default('discount'),
    title: zod_1.z.string().trim().min(2).max(150),
    calculation_mode: zod_1.z.enum(['fixed', 'percentage']).default('fixed'),
    amount: zod_1.z.coerce.number().positive().max(100000000).optional(),
    percentage_value: zod_1.z.coerce.number().positive().max(100).optional(),
    reason: zod_1.z.string().trim().max(500).optional().default(''),
});
const studentFeeItemsSchema = zod_1.z.object({
    application_id: zod_1.z.string().uuid(),
    items: zod_1.z.array(zod_1.z.object({
        id: zod_1.z.string().uuid().optional().nullable(),
        fee_component_id: zod_1.z.string().uuid().optional().nullable(),
        name: zod_1.z.string().trim().min(1).max(150),
        component_type: zod_1.z.string().trim().min(1).max(80).default('tuition'),
        amount: zod_1.z.coerce.number().nonnegative().max(100000000),
        tax_percent: zod_1.z.coerce.number().nonnegative().max(100).optional().default(0),
        due_date: zod_1.z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().or(zod_1.z.literal('')),
        is_refundable: zod_1.z.boolean().optional().default(false),
        is_waived: zod_1.z.boolean().optional().default(false),
    })),
});
const studentFeePlanSchema = zod_1.z.object({
    application_id: zod_1.z.string().uuid(),
    cadence: zod_1.z.string().trim().min(1).max(30),
    installment_count: zod_1.z.coerce.number().int().min(1).max(24).optional().default(1),
    first_due_date: zod_1.z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().or(zod_1.z.literal('')),
    notes: zod_1.z.string().trim().max(500).optional().default(''),
    custom_installments: zod_1.z
        .array(zod_1.z.object({
        title: zod_1.z.string().trim().max(120).optional(),
        amount: zod_1.z.coerce.number().nonnegative().max(100000000),
        due_date: zod_1.z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }))
        .optional(),
});
const collectPaymentSchema = zod_1.z.object({
    student_id: zod_1.z.string().uuid().optional().nullable(),
    application_id: zod_1.z.string().uuid().optional().nullable(),
    amount: zod_1.z.coerce.number().positive().max(100000000),
    method: zod_1.z.enum(['cash', 'upi', 'bank_transfer', 'cheque', 'dd', 'card', 'pos', 'online', 'other']),
    reference: zod_1.z.string().trim().max(150).optional().default(''),
    fee_component_id: zod_1.z.string().uuid().optional().nullable(),
    payment_category: zod_1.z.enum(['fee', 'advance']).optional().default('fee'),
    notes: zod_1.z.string().trim().max(500).optional().default(''),
    remarks: zod_1.z.string().trim().max(500).optional().default(''),
    paid_at: zod_1.z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    idempotency_key: zod_1.z.string().trim().min(1).max(128).optional().nullable(),
});
const clearOrBounceSchema = zod_1.z.object({
    action: zod_1.z.enum(['clear', 'bounce']),
    notes: zod_1.z.string().trim().max(500).optional().default(''),
});
const isPendingClearanceMethod = (method) => {
    const m = String(method || '').trim().toLowerCase();
    return m === 'cheque' || m === 'dd';
};
const updatePaymentSchema = zod_1.z.object({
    amount: zod_1.z.coerce.number().positive().max(100000000).optional(),
    method: zod_1.z.enum(['cash', 'upi', 'bank_transfer', 'cheque', 'card', 'online', 'other']).optional(),
    reference: zod_1.z.string().trim().max(150).optional(),
    paid_at: zod_1.z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    payment_category: zod_1.z.enum(['fee', 'advance']).optional(),
    notes: zod_1.z.string().trim().max(500).optional(),
});
const cancelPaymentSchema = zod_1.z.object({
    reason: zod_1.z.string().trim().min(3, 'Cancellation reason must be at least 3 characters').max(500),
});
const sendRemindersSchema = zod_1.z.object({
    student_ids: zod_1.z.array(zod_1.z.string().uuid()).optional().default([]),
    application_ids: zod_1.z.array(zod_1.z.string().uuid()).optional().default([]),
    send_to_all_overdue: zod_1.z.boolean().optional().default(false),
    custom_message: zod_1.z.string().trim().max(1000).optional().default(''),
});
const resolveStudentAndApp = async (dbClient, instituteId, studentOrAppId) => {
    const stuRes = await dbClient.query(`SELECT id, application_id
     FROM public.students
     WHERE institute_id = $1::uuid AND (id = $2::uuid OR application_id = $2::uuid)
     LIMIT 1`, [instituteId, studentOrAppId]);
    if (stuRes.rows[0]) {
        return {
            studentId: stuRes.rows[0].id,
            applicationId: stuRes.rows[0].application_id,
        };
    }
    const appRes = await dbClient.query(`SELECT id FROM public.applications WHERE institute_id = $1::uuid AND id = $2::uuid LIMIT 1`, [instituteId, studentOrAppId]);
    return {
        studentId: null,
        applicationId: appRes.rows[0]?.id ?? null,
    };
};
const runDailyAutoFeeRemindersJob = async (instituteId) => {
    let sent = 0;
    let failed = 0;
    const params = [];
    let instFilter = '';
    if (instituteId) {
        params.push(instituteId);
        instFilter = `AND i.institute_id = $1::uuid`;
    }
    const dueRes = await db_1.default.query(`SELECT i.id AS installment_id, i.institute_id, inst.name AS institute_name,
            COALESCE(i.student_id, s.id) AS student_id, i.application_id,
            COALESCE(s.name, a.student_name) AS student_name,
            COALESCE(NULLIF(s.email, ''), NULLIF(ap.email, ''), NULLIF(s.guardian_email, '')) AS recipient_email,
            c.name AS course_name, i.title, i.amount::text, i.paid_amount::text,
            TO_CHAR(i.due_date, 'YYYY-MM-DD') AS due_date
     FROM public.student_fee_installments i
     JOIN public.institutes inst ON inst.id = i.institute_id
     JOIN public.applications a ON a.id = i.application_id
     LEFT JOIN public.students s ON s.application_id = a.id
     LEFT JOIN public.applicants ap ON ap.id = a.applicant_id
     LEFT JOIN public.courses c ON c.id = a.course_id
     LEFT JOIN public.institute_system_settings iss ON iss.institute_id = i.institute_id
     WHERE LOWER(i.status) IN ('overdue', 'pending', 'partial')
       AND i.due_date <= CURRENT_DATE + INTERVAL '3 days'
       AND (i.amount - i.paid_amount) > 0.01
       AND LOWER(COALESCE(a.status, '')) NOT IN ('withdrawn', 'rejected')
       AND (i.reminder_sent_at IS NULL OR i.reminder_sent_at < NOW() - INTERVAL '3 days')
       AND COALESCE((iss.system_wide_settings->>'enable_email_notifications')::boolean, true) = true
       ${instFilter}
     ORDER BY i.due_date ASC
     LIMIT 150`, params);
    for (const row of dueRes.rows) {
        const dueLeft = (0, feeLedgerHelper_1.roundMoney)(Number(row.amount) - Number(row.paid_amount));
        if (!row.recipient_email)
            continue;
        const isOverdue = row.due_date < new Date().toISOString().slice(0, 10);
        const subject = `${isOverdue ? 'Overdue' : 'Upcoming'} Fee Reminder: ${row.title} (${row.course_name || 'Course'})`;
        const text = `Dear ${row.student_name},\n\nThis is a friendly reminder from ${row.institute_name} that ₹${dueLeft.toLocaleString('en-IN')} for ${row.title}${row.course_name ? ` (${row.course_name})` : ''} is ${isOverdue ? 'overdue since' : 'due on'} ${row.due_date}.\n\nPlease clear the pending dues at your earliest convenience.\n\nRegards,\n${row.institute_name}`;
        const html = `<div style="font-family:Arial,sans-serif;color:#1e293b;max-width:600px;margin:0 auto;padding:20px;border:1px solid #e2e8f0;border-radius:8px;"><h2 style="margin:0 0 12px;color:#0f172a;">${isOverdue ? 'Overdue' : 'Upcoming'} Fee Payment Reminder</h2><p>Dear <strong>${row.student_name}</strong>,</p><p>This is a reminder from <strong>${row.institute_name}</strong> regarding your pending fee installment:</p><ul><li><strong>Course:</strong> ${row.course_name || 'Course'}</li><li><strong>Installment:</strong> ${row.title}</li><li><strong>Due Amount:</strong> ₹${dueLeft.toLocaleString('en-IN')}</li><li><strong>Due Date:</strong> ${row.due_date}</li></ul><p>Please pay via the Student Portal or at the institute office.</p><p style="margin-top:20px;font-size:12px;color:#64748b;">Regards,<br/>${row.institute_name}</p></div>`;
        try {
            await (0, smtpSettingsService_1.sendInstituteEmail)(row.institute_id, row.recipient_email, subject, { text, html });
            await db_1.default.query(`UPDATE public.student_fee_installments SET reminder_sent_at = NOW(), updated_at = NOW() WHERE id = $1::uuid`, [row.installment_id]);
            await db_1.default.query(`INSERT INTO public.fee_reminder_logs (
           institute_id, student_id, application_id, installment_id,
           channel, recipient, subject, message, status, triggered_by
         ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, 'email', $5, $6, $7, 'sent', 'auto')`, [row.institute_id, row.student_id, row.application_id, row.installment_id, row.recipient_email, subject, text]);
            sent += 1;
        }
        catch (err) {
            failed += 1;
            await db_1.default.query(`INSERT INTO public.fee_reminder_logs (
           institute_id, student_id, application_id, installment_id,
           channel, recipient, subject, message, status, triggered_by
         ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, 'email', $5, $6, $7, 'failed', 'auto')`, [
                row.institute_id,
                row.student_id,
                row.application_id,
                row.installment_id,
                row.recipient_email,
                subject,
                err instanceof Error ? err.message : 'SMTP error',
            ]).catch(() => undefined);
        }
    }
    return { checked: dueRes.rowCount ?? 0, sent, failed };
};
exports.runDailyAutoFeeRemindersJob = runDailyAutoFeeRemindersJob;
const feeManagementService = {
    // --- DISCOUNT & SCHOLARSHIP SCHEMES ---
    listDiscounts: async (req, res) => {
        const { instituteId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        try {
            const result = await db_1.default.query(`SELECT * FROM public.discount_schemes WHERE institute_id = $1::uuid ORDER BY created_at DESC`, [instituteId]);
            res.json({ success: true, data: result.rows });
        }
        catch (err) {
            logger.error({ err, instituteId }, 'Failed to list discount schemes');
            res.status(500).json({ success: false, message: 'Unable to fetch discount schemes' });
        }
    },
    createDiscount: async (req, res) => {
        const { instituteId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        const scope = (0, userScope_1.getUserScope)(req);
        if (scope.isBranchRestricted || scope.isCourseRestricted || scope.isBatchRestricted) {
            res.status(403).json({ success: false, message: 'Only unrestricted admins can create institute-wide discount schemes.' });
            return;
        }
        const parsed = discountSchemeSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ success: false, message: parsed.error.issues[0]?.message || 'Invalid discount payload' });
            return;
        }
        const d = parsed.data;
        const generatedCode = d.code?.toUpperCase() ||
            `DISC-${d.name.replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase()}-${Math.floor(10 + Math.random() * 90)}`;
        try {
            const inserted = await db_1.default.query(`INSERT INTO public.discount_schemes (institute_id, code, name, category, discount_type, value, description, status)
         VALUES ($1::uuid, $2::varchar, $3::varchar, $4::varchar, $5::varchar, $6::numeric, $7::text, $8::varchar)
         RETURNING *`, [instituteId, generatedCode, d.name, d.category, d.discount_type, d.value, d.description, d.status]);
            await insertFeeAuditLog(db_1.default, req, instituteId, 'create_discount_scheme', `Created discount scheme "${d.name}" (${generatedCode})`);
            res.status(201).json({ success: true, data: inserted.rows[0], message: 'Discount scheme created' });
        }
        catch (err) {
            logger.error({ err, instituteId }, 'Failed to create discount scheme');
            res.status(400).json({ success: false, message: 'Discount code already exists or could not be saved' });
        }
    },
    updateDiscount: async (req, res) => {
        const { instituteId } = getSessionAuth(req);
        const { id } = req.params;
        if (!instituteId || !uuidSchema.safeParse(id).success) {
            res.status(400).json({ success: false, message: 'Invalid identifier' });
            return;
        }
        const scope = (0, userScope_1.getUserScope)(req);
        if (scope.isBranchRestricted || scope.isCourseRestricted || scope.isBatchRestricted) {
            res.status(403).json({ success: false, message: 'Only unrestricted admins can edit institute-wide discount schemes.' });
            return;
        }
        const parsed = discountSchemeSchema.partial().safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ success: false, message: parsed.error.issues[0]?.message || 'Invalid discount payload' });
            return;
        }
        const d = parsed.data;
        try {
            const updated = await db_1.default.query(`UPDATE public.discount_schemes
         SET name = COALESCE($3::varchar, name),
             code = COALESCE($4::varchar, code),
             category = COALESCE($5::varchar, category),
             discount_type = COALESCE($6::varchar, discount_type),
             value = COALESCE($7::numeric, value),
             description = COALESCE($8::text, description),
             status = COALESCE($9::varchar, status),
             updated_at = NOW()
         WHERE id = $1::uuid AND institute_id = $2::uuid
         RETURNING *`, [
                id,
                instituteId,
                d.name ?? null,
                d.code?.toUpperCase() ?? null,
                d.category ?? null,
                d.discount_type ?? null,
                d.value ?? null,
                d.description ?? null,
                d.status ?? null,
            ]);
            if (!updated.rowCount) {
                res.status(404).json({ success: false, message: 'Discount scheme not found' });
                return;
            }
            await insertFeeAuditLog(db_1.default, req, instituteId, 'update_discount_scheme', `Updated discount scheme ${id}`);
            res.json({ success: true, data: updated.rows[0], message: 'Discount scheme updated' });
        }
        catch (err) {
            logger.error({ err, instituteId }, 'Failed to update discount scheme');
            res.status(500).json({ success: false, message: 'Failed to update discount scheme' });
        }
    },
    deleteDiscount: async (req, res) => {
        const { instituteId } = getSessionAuth(req);
        const { id } = req.params;
        if (!instituteId || !uuidSchema.safeParse(id).success) {
            res.status(400).json({ success: false, message: 'Invalid identifier' });
            return;
        }
        const scope = (0, userScope_1.getUserScope)(req);
        if (scope.isBranchRestricted || scope.isCourseRestricted || scope.isBatchRestricted) {
            res.status(403).json({ success: false, message: 'Only unrestricted admins can delete institute-wide discount schemes.' });
            return;
        }
        try {
            await db_1.default.query(`DELETE FROM public.discount_schemes WHERE id = $1::uuid AND institute_id = $2::uuid`, [id, instituteId]);
            await insertFeeAuditLog(db_1.default, req, instituteId, 'delete_discount_scheme', `Deleted discount scheme ${id}`);
            res.json({ success: true, message: 'Discount scheme deleted' });
        }
        catch (err) {
            logger.error({ err, instituteId }, 'Failed to delete discount scheme');
            res.status(500).json({ success: false, message: 'Failed to delete discount scheme' });
        }
    },
    // --- STUDENT FEE OVERVIEW, CUSTOM ITEMS, INSTALLMENT PLAN & ADJUSTMENTS ---
    getStudentFeeOverview: async (req, res) => {
        const { instituteId } = getSessionAuth(req);
        const studentId = String(req.params.studentId || '');
        if (!instituteId || !uuidSchema.safeParse(studentId).success) {
            res.status(400).json({ success: false, message: 'Invalid student identifier' });
            return;
        }
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            const resolved = await resolveStudentAndApp(db_1.default, instituteId, studentId);
            if (!resolved.studentId && !resolved.applicationId) {
                res.status(404).json({ success: false, message: 'Student not found' });
                return;
            }
            if (scope.isBranchRestricted || scope.isBatchRestricted) {
                const sCheck = resolved.studentId
                    ? await db_1.default.query(`SELECT branch_id, batch_id, course_id FROM public.students WHERE id = $1::uuid AND institute_id = $2::uuid LIMIT 1`, [resolved.studentId, instituteId])
                    : await db_1.default.query(`SELECT branch_id, batch_id, course_id FROM public.applications WHERE id = $1::uuid AND institute_id = $2::uuid LIMIT 1`, [resolved.applicationId, instituteId]);
                const rec = sCheck.rows[0];
                let allowed = Boolean(rec);
                if (rec) {
                    const { canAccessScopedRecord } = await Promise.resolve().then(() => __importStar(require('@src/utils/userScope')));
                    allowed = await canAccessScopedRecord(db_1.default, instituteId, scope, rec.branch_id, rec.batch_id, {
                        recordCourseId: rec.course_id,
                    });
                    if (!allowed && resolved.studentId && scope.isBatchRestricted) {
                        const enrCheck = await db_1.default.query(`SELECT COALESCE(se.branch_id, b.branch_id, st.branch_id) AS eff_branch_id, se.batch_id
               FROM public.student_enrollments se
               JOIN public.students st ON st.id = se.student_id
               LEFT JOIN public.batches b ON b.id = se.batch_id
               WHERE se.student_id = $1::uuid AND se.institute_id = $2::uuid
                 AND LOWER(COALESCE(se.status, 'active')) = 'active'
                 AND se.batch_id = ANY($3::uuid[])`, [resolved.studentId, instituteId, scope.batchIds]);
                        for (const row of enrCheck.rows) {
                            if (await canAccessScopedRecord(db_1.default, instituteId, scope, row.eff_branch_id, row.batch_id)) {
                                allowed = true;
                                break;
                            }
                        }
                    }
                }
                if (!allowed) {
                    res.status(403).json({ success: false, message: 'Permission denied for this student fee record.' });
                    return;
                }
            }
            const appIdsRes = await db_1.default.query(`SELECT DISTINCT app_id AS id FROM (
           SELECT $1::uuid AS app_id WHERE $1::uuid IS NOT NULL
           UNION
           SELECT se.application_id AS app_id
           FROM public.student_enrollments se
           WHERE se.institute_id = $2::uuid AND $3::uuid IS NOT NULL
             AND se.student_id = $3::uuid AND se.application_id IS NOT NULL
         ) x`, [resolved.applicationId, instituteId, resolved.studentId]);
            const appIds = appIdsRes.rows.map((r) => r.id);
            const summariesRaw = await Promise.all(appIds.map((aid) => (0, feeLedgerHelper_1.getApplicationFeeSummary)(db_1.default, instituteId, aid)));
            const summaries = summariesRaw.filter((s) => Boolean(s));
            const aggregate = {
                base_fee: (0, feeLedgerHelper_1.roundMoney)(summaries.reduce((acc, s) => acc + s.base_fee, 0)),
                discount_total: (0, feeLedgerHelper_1.roundMoney)(summaries.reduce((acc, s) => acc + s.discount_total, 0)),
                waiver_total: (0, feeLedgerHelper_1.roundMoney)(summaries.reduce((acc, s) => acc + s.waiver_total, 0)),
                late_fee_total: (0, feeLedgerHelper_1.roundMoney)(summaries.reduce((acc, s) => acc + s.late_fee_total, 0)),
                net_payable: (0, feeLedgerHelper_1.roundMoney)(summaries.reduce((acc, s) => acc + s.net_payable, 0)),
                net_paid: (0, feeLedgerHelper_1.roundMoney)(summaries.reduce((acc, s) => acc + s.net_paid, 0)),
                balance_due: (0, feeLedgerHelper_1.roundMoney)(summaries.reduce((acc, s) => acc + s.balance_due, 0)),
                advance_credit: (0, feeLedgerHelper_1.roundMoney)(summaries.reduce((acc, s) => acc + s.advance_credit, 0)),
                overdue_amount: (0, feeLedgerHelper_1.roundMoney)(summaries.reduce((acc, s) => acc + s.overdue_amount, 0)),
            };
            res.json({ success: true, data: { summaries, aggregate } });
        }
        catch (err) {
            logger.error({ err, instituteId, studentId }, 'Failed to fetch student fee overview');
            res.status(500).json({ success: false, message: 'Failed to load student fee details' });
        }
    },
    saveStudentFeeItems: async (req, res) => {
        const { instituteId } = getSessionAuth(req);
        const studentId = String(req.params.studentId || '');
        if (!instituteId || !uuidSchema.safeParse(studentId).success) {
            res.status(400).json({ success: false, message: 'Invalid identifier' });
            return;
        }
        const parsed = studentFeeItemsSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ success: false, message: parsed.error.issues[0]?.message || 'Invalid fee items' });
            return;
        }
        const { application_id: applicationId, items } = parsed.data;
        const resolved = await resolveStudentAndApp(db_1.default, instituteId, studentId);
        const client = await db_1.default.connect();
        try {
            await client.query('BEGIN');
            await client.query(`DELETE FROM public.student_fee_items WHERE institute_id = $1::uuid AND application_id = $2::uuid`, [instituteId, applicationId]);
            for (const item of items) {
                await client.query(`INSERT INTO public.student_fee_items (
             institute_id, student_id, application_id, fee_component_id, name,
             component_type, amount, tax_percent, due_date, is_refundable, is_waived
           ) VALUES (
             $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::varchar,
             $6::varchar, $7::numeric, $8::numeric, NULLIF($9, '')::date, $10::boolean, $11::boolean
           )`, [
                    instituteId,
                    resolved.studentId,
                    applicationId,
                    item.fee_component_id || null,
                    item.name,
                    item.component_type.toLowerCase(),
                    item.amount,
                    item.tax_percent,
                    item.due_date ? String(item.due_date).slice(0, 10) : '',
                    item.is_refundable,
                    item.is_waived,
                ]);
            }
            const summary = await (0, feeLedgerHelper_1.recalculateApplicationPaymentStatus)(client, instituteId, applicationId);
            if (summary?.plan_id) {
                await (0, feeLedgerHelper_1.upsertStudentFeePlanAndInstallments)(client, instituteId, {
                    applicationId,
                    studentId: resolved.studentId,
                    courseId: summary.course_id,
                    cadence: summary.cadence,
                    installmentCount: summary.installment_count,
                    firstDueDate: summary.first_due_date,
                });
            }
            await client.query('COMMIT');
            res.json({ success: true, data: summary, message: 'Student fee structure saved' });
        }
        catch (err) {
            await client.query('ROLLBACK').catch(() => undefined);
            logger.error({ err, instituteId, studentId }, 'Failed to save student fee items');
            res.status(500).json({ success: false, message: 'Unable to update student fee structure' });
        }
        finally {
            client.release();
        }
    },
    saveStudentFeePlan: async (req, res) => {
        const { instituteId } = getSessionAuth(req);
        const studentId = String(req.params.studentId || '');
        if (!instituteId || !uuidSchema.safeParse(studentId).success) {
            res.status(400).json({ success: false, message: 'Invalid identifier' });
            return;
        }
        const parsed = studentFeePlanSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ success: false, message: parsed.error.issues[0]?.message || 'Invalid installment plan' });
            return;
        }
        const d = parsed.data;
        const resolved = await resolveStudentAndApp(db_1.default, instituteId, studentId);
        const client = await db_1.default.connect();
        try {
            await client.query('BEGIN');
            const instConfig = await (0, instituteConfigHelper_1.getInstituteConfig)(client, instituteId);
            const isInstallmentRequest = d.cadence.toLowerCase() !== 'one_time' || (d.installment_count ?? 1) > 1;
            if (isInstallmentRequest && !instConfig.fee_settings.allow_installments) {
                await client.query('ROLLBACK');
                res.status(400).json({
                    success: false,
                    message: 'Installment plans are disabled in System Settings > Fee & Payment Configuration.',
                });
                return;
            }
            await (0, feeLedgerHelper_1.upsertStudentFeePlanAndInstallments)(client, instituteId, {
                applicationId: d.application_id,
                studentId: resolved.studentId,
                cadence: d.cadence,
                installmentCount: d.installment_count,
                firstDueDate: d.first_due_date || null,
                notes: d.notes,
                customInstallments: d.custom_installments,
            });
            const summary = await (0, feeLedgerHelper_1.recalculateApplicationPaymentStatus)(client, instituteId, d.application_id);
            await client.query('COMMIT');
            res.json({ success: true, data: summary, message: 'Installment schedule saved' });
        }
        catch (err) {
            await client.query('ROLLBACK').catch(() => undefined);
            logger.error({ err, instituteId, studentId }, 'Failed to save installment plan');
            res.status(500).json({ success: false, message: 'Unable to save installment schedule' });
        }
        finally {
            client.release();
        }
    },
    addAdjustment: async (req, res) => {
        const { instituteId, staffId } = getSessionAuth(req);
        const studentId = String(req.params.studentId || '');
        if (!instituteId || !uuidSchema.safeParse(studentId).success) {
            res.status(400).json({ success: false, message: 'Invalid identifier' });
            return;
        }
        const parsed = adjustmentSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ success: false, message: parsed.error.issues[0]?.message || 'Invalid adjustment details' });
            return;
        }
        const d = parsed.data;
        const resolved = await resolveStudentAndApp(db_1.default, instituteId, studentId);
        const applicationId = d.application_id || resolved.applicationId;
        if (!applicationId) {
            res.status(400).json({ success: false, message: 'Student has no linked application for fee adjustment' });
            return;
        }
        const client = await db_1.default.connect();
        try {
            await client.query('BEGIN');
            const appLock = await client.query(`SELECT id FROM public.applications WHERE id = $1::uuid AND institute_id = $2::uuid FOR UPDATE`, [applicationId, instituteId]);
            if (!appLock.rows[0]) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Fee ledger not found for application' });
                return;
            }
            const curSummary = await (0, feeLedgerHelper_1.getApplicationFeeSummary)(client, instituteId, applicationId);
            if (!curSummary) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Fee ledger not found for application' });
                return;
            }
            let finalAmount = (0, feeLedgerHelper_1.roundMoney)(d.amount ?? 0);
            let pctValue = d.percentage_value ?? null;
            let calcMode = d.calculation_mode;
            let title = d.title;
            if (d.scheme_id) {
                const schemeRes = await client.query(`SELECT id, name, discount_type, value::text FROM public.discount_schemes WHERE id = $1::uuid AND institute_id = $2::uuid LIMIT 1`, [d.scheme_id, instituteId]);
                const scheme = schemeRes.rows[0];
                if (scheme) {
                    title = title || scheme.name;
                    if (scheme.discount_type === 'percentage') {
                        calcMode = 'percentage';
                        pctValue = Number(scheme.value);
                        finalAmount = (0, feeLedgerHelper_1.roundMoney)((curSummary.base_fee * pctValue) / 100);
                    }
                    else {
                        calcMode = 'fixed';
                        finalAmount = (0, feeLedgerHelper_1.roundMoney)(scheme.value);
                    }
                }
            }
            else if (calcMode === 'percentage' && pctValue) {
                finalAmount = (0, feeLedgerHelper_1.roundMoney)((curSummary.base_fee * pctValue) / 100);
            }
            if (finalAmount <= 0) {
                await client.query('ROLLBACK');
                res.status(400).json({ success: false, message: 'Calculated adjustment amount must be greater than zero' });
                return;
            }
            if (['discount', 'scholarship', 'waiver'].includes(d.adjustment_type) && finalAmount > curSummary.balance_due + 0.005) {
                await client.query('ROLLBACK');
                res.status(400).json({
                    success: false,
                    message: `Adjustment amount (₹${finalAmount.toFixed(2)}) exceeds the remaining payable balance of ₹${curSummary.balance_due.toFixed(2)}.`,
                });
                return;
            }
            await client.query(`INSERT INTO public.fee_adjustments (
           institute_id, student_id, application_id, scheme_id, adjustment_type,
           title, calculation_mode, percentage_value, amount, reason, created_by, status
         ) VALUES (
           $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::varchar,
           $6::varchar, $7::varchar, $8::numeric, $9::numeric, $10::text, $11::uuid, 'active'
         )`, [
                instituteId,
                resolved.studentId,
                applicationId,
                d.scheme_id || null,
                d.adjustment_type,
                title,
                calcMode,
                pctValue,
                finalAmount,
                d.reason,
                staffId,
            ]);
            const summary = await (0, feeLedgerHelper_1.recalculateApplicationPaymentStatus)(client, instituteId, applicationId);
            if (summary?.plan_id && summary.cadence !== 'custom') {
                await (0, feeLedgerHelper_1.upsertStudentFeePlanAndInstallments)(client, instituteId, {
                    applicationId,
                    studentId: resolved.studentId,
                    courseId: summary.course_id,
                    cadence: summary.cadence,
                    installmentCount: summary.installment_count,
                    firstDueDate: summary.first_due_date,
                });
            }
            const appLabelRes = await client.query(`SELECT student_name, application_no FROM public.applications WHERE id = $1::uuid AND institute_id = $2::uuid LIMIT 1`, [applicationId, instituteId]);
            const appLabel = [
                appLabelRes.rows[0]?.student_name,
                appLabelRes.rows[0]?.application_no ? `(${appLabelRes.rows[0].application_no})` : null,
            ]
                .filter(Boolean)
                .join(' ') || applicationId;
            await insertFeeAuditLog(client, req, instituteId, 'add_fee_adjustment', `Applied ${d.adjustment_type} "${title}" of ₹${finalAmount.toFixed(2)} for ${appLabel}`);
            await client.query('COMMIT');
            res.status(201).json({ success: true, data: summary, message: 'Fee adjustment applied' });
        }
        catch (err) {
            await client.query('ROLLBACK').catch(() => undefined);
            logger.error({ err, instituteId, studentId }, 'Failed to add fee adjustment');
            res.status(500).json({ success: false, message: 'Failed to apply fee adjustment' });
        }
        finally {
            client.release();
        }
    },
    voidAdjustment: async (req, res) => {
        const { instituteId } = getSessionAuth(req);
        const { id } = req.params;
        if (!instituteId || !uuidSchema.safeParse(id).success) {
            res.status(400).json({ success: false, message: 'Invalid identifier' });
            return;
        }
        const client = await db_1.default.connect();
        try {
            await client.query('BEGIN');
            const upd = await client.query(`UPDATE public.fee_adjustments
         SET status = 'void'
         WHERE id = $1::uuid AND institute_id = $2::uuid
         RETURNING application_id`, [id, instituteId]);
            if (!upd.rowCount) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Adjustment not found' });
                return;
            }
            const appId = upd.rows[0]?.application_id;
            let summary = null;
            if (appId) {
                summary = await (0, feeLedgerHelper_1.recalculateApplicationPaymentStatus)(client, instituteId, appId);
                if (summary?.plan_id && summary.cadence !== 'custom') {
                    await (0, feeLedgerHelper_1.upsertStudentFeePlanAndInstallments)(client, instituteId, {
                        applicationId: appId,
                        studentId: summary.student_id,
                        courseId: summary.course_id,
                        cadence: summary.cadence,
                        installmentCount: summary.installment_count,
                        firstDueDate: summary.first_due_date,
                    });
                }
            }
            await insertFeeAuditLog(client, req, instituteId, 'void_fee_adjustment', `Voided fee adjustment ${id}`);
            await client.query('COMMIT');
            res.json({ success: true, data: summary, message: 'Adjustment voided' });
        }
        catch (err) {
            await client.query('ROLLBACK').catch(() => undefined);
            logger.error({ err, instituteId }, 'Failed to void fee adjustment');
            res.status(500).json({ success: false, message: 'Failed to void adjustment' });
        }
        finally {
            client.release();
        }
    },
    // --- PAYMENT COLLECTION, EDIT, CANCEL & LATE FEE SCAN ---
    collectPayment: async (req, res) => {
        const { instituteId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        let normalizedBody = req.body;
        try {
            if (req.body && typeof req.body === 'object' && 'method' in req.body) {
                normalizedBody = {
                    ...req.body,
                    method: (0, feeLedgerHelper_1.normalizePaymentMode)(req.body.method),
                };
            }
        }
        catch (modeErr) {
            if (modeErr instanceof feeLedgerHelper_1.InvalidPaymentModeError) {
                res.status(400).json({ success: false, message: modeErr.message });
                return;
            }
            throw modeErr;
        }
        const parsed = collectPaymentSchema.safeParse(normalizedBody);
        if (!parsed.success) {
            res.status(400).json({ success: false, message: parsed.error.issues[0]?.message || 'Invalid payment request' });
            return;
        }
        const d = parsed.data;
        const headerIdempotencyKey = typeof req.headers?.['idempotency-key'] === 'string' ? req.headers['idempotency-key'].trim() : '';
        const idempotencyKey = (d.idempotency_key || headerIdempotencyKey || '').slice(0, 128) || null;
        await (0, ensureFeeSchema_1.ensureFeeSchema)();
        const client = await db_1.default.connect();
        let resolvedAppIdForCatch = d.application_id || null;
        let resolvedStudentIdForCatch = d.student_id || null;
        try {
            await client.query('BEGIN');
            let targetAppId = d.application_id || null;
            let targetStudentId = d.student_id || null;
            if (!targetAppId && targetStudentId) {
                const stuRes = await client.query(`SELECT application_id FROM public.students WHERE id = $1::uuid AND institute_id = $2::uuid LIMIT 1`, [targetStudentId, instituteId]);
                targetAppId = stuRes.rows[0]?.application_id ?? null;
            }
            if (!targetAppId) {
                await client.query('ROLLBACK');
                res.status(400).json({ success: false, message: 'Select a valid student enrollment / application' });
                return;
            }
            resolvedAppIdForCatch = targetAppId;
            const appRes = await client.query(`SELECT course_id, status, branch_id, batch_id FROM public.applications WHERE id = $1::uuid AND institute_id = $2::uuid FOR UPDATE`, [targetAppId, instituteId]);
            if (!appRes.rows[0]) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Application not found' });
                return;
            }
            const scope = (0, userScope_1.getUserScope)(req);
            const canCollect = await (0, userScope_1.canAccessScopedRecord)(client, instituteId, scope, appRes.rows[0].branch_id, appRes.rows[0].batch_id, { recordCourseId: appRes.rows[0].course_id });
            if (!canCollect) {
                await client.query('ROLLBACK');
                res.status(403).json({
                    success: false,
                    message: 'Permission denied: cannot collect payment outside your assigned branch, course, or batch scope.',
                });
                return;
            }
            if (!targetStudentId) {
                const sLookup = await client.query(`SELECT id FROM public.students WHERE application_id = $1::uuid AND institute_id = $2::uuid LIMIT 1`, [targetAppId, instituteId]);
                targetStudentId = sLookup.rows[0]?.id ?? null;
            }
            resolvedStudentIdForCatch = targetStudentId;
            if (idempotencyKey) {
                const replay = await (0, feeLedgerHelper_1.verifyIdempotentPaymentReplay)(client, instituteId, idempotencyKey, scope, {
                    applicationId: targetAppId,
                    explicitStudentId: d.student_id || null,
                    resolvedStudentId: targetStudentId,
                    amount: d.amount,
                    method: d.method,
                    paymentCategory: d.payment_category,
                });
                if (replay.found) {
                    await client.query('ROLLBACK');
                    if (!replay.ok) {
                        res.status(replay.status).json({ success: false, message: replay.message });
                        return;
                    }
                    res.status(200).json({
                        success: true,
                        data: replay.payment,
                        idempotent_replay: true,
                        message: `Payment already recorded (${replay.payment.receipt_no || replay.payment.id})`,
                    });
                    return;
                }
            }
            if (d.reference) {
                const dupRef = await client.query(`SELECT id, receipt_no FROM public.payments
           WHERE institute_id = $1::uuid
             AND LOWER(BTRIM(provider_payment_id)) = LOWER(BTRIM($2))
             AND cancelled_at IS NULL
             AND LOWER(status) != 'failed'
           LIMIT 1`, [instituteId, d.reference]);
                if (dupRef.rows[0]) {
                    await client.query('ROLLBACK');
                    res.status(409).json({
                        success: false,
                        message: `Duplicate cheque/UTR reference "${d.reference}" already exists (${dupRef.rows[0].receipt_no || dupRef.rows[0].id}).`,
                    });
                    return;
                }
            }
            const instConfig = await (0, instituteConfigHelper_1.getInstituteConfig)(client, instituteId);
            const enabledMethods = instConfig.payment_method_settings.enabled_methods || [];
            if (enabledMethods.length > 0 && d.method !== 'other') {
                const normalizedMethod = d.method === 'online'
                    ? 'razorpay'
                    : d.method === 'dd'
                        ? 'cheque'
                        : d.method === 'pos'
                            ? 'card'
                            : d.method;
                if (!enabledMethods.includes(d.method) && !enabledMethods.includes(normalizedMethod)) {
                    await client.query('ROLLBACK');
                    res.status(400).json({
                        success: false,
                        message: `Payment method "${d.method}" is disabled in System Settings > Payment Methods.`,
                    });
                    return;
                }
            }
            const summary = await (0, feeLedgerHelper_1.getApplicationFeeSummary)(client, instituteId, targetAppId);
            const balanceValidation = (0, feeLedgerHelper_1.validateApplicationPayableBalance)(summary, appRes.rows[0].status, d.amount, d.payment_category);
            if (!balanceValidation.ok) {
                await client.query('ROLLBACK');
                res.status(balanceValidation.status).json({
                    success: false,
                    message: balanceValidation.message,
                });
                return;
            }
            const { staffId } = getSessionAuth(req);
            const userObj = req.user;
            const receivedByName = String(userObj?.name || userObj?.email || 'Staff');
            const effectiveRemarks = (d.remarks || d.notes || '').trim();
            const offlineMetadata = {
                source: d.method === 'online' ? 'online' : 'offline',
                received_by: staffId,
                received_by_name: receivedByName,
                remarks: effectiveRemarks || null,
            };
            const receiptNo = await (0, feeLedgerHelper_1.generateNextReceiptNumber)(client, instituteId);
            const created = await (0, feeLedgerHelper_1.createPaymentRecord)(client, {
                instituteId,
                applicationId: targetAppId,
                studentId: targetStudentId,
                courseId: appRes.rows[0].course_id,
                feeComponentId: d.fee_component_id || null,
                amount: d.amount,
                provider: 'manual',
                method: d.method,
                providerPaymentId: d.reference || '',
                paymentCategory: d.payment_category,
                notes: effectiveRemarks,
                receiptNo,
                rawResponse: offlineMetadata,
                paidAt: d.paid_at || '',
                idempotencyKey,
                gatewayVerified: false,
            });
            const initialPaymentStatus = created.status;
            await (0, feeLedgerHelper_1.recalculateApplicationPaymentStatus)(client, instituteId, targetAppId, {
                changedBy: staffId,
                reason: `Offline payment (${created.method}): ${receiptNo}`,
            });
            if (initialPaymentStatus === 'paid' && Number(d.amount) > 0 && !['rejected', 'withdrawn'].includes(appRes.rows[0].status.toLowerCase())) {
                await (0, admissionService_1.ensureStudentCreatedFromApplication)(client, instituteId, targetAppId);
            }
            const appLabelRes = await client.query(`SELECT student_name, application_no FROM public.applications WHERE id = $1::uuid AND institute_id = $2::uuid LIMIT 1`, [targetAppId, instituteId]);
            const appLabel = [
                appLabelRes.rows[0]?.student_name,
                appLabelRes.rows[0]?.application_no ? `(${appLabelRes.rows[0].application_no})` : null,
            ]
                .filter(Boolean)
                .join(' ') || targetAppId;
            await insertFeeAuditLog(client, req, instituteId, 'collect_payment', `Collected ₹${Number(d.amount).toFixed(2)} via ${created.method} (${receiptNo}, status: ${initialPaymentStatus}) for ${appLabel}`);
            await client.query('COMMIT');
            res.status(201).json({
                success: true,
                data: created.payment,
                message: initialPaymentStatus === 'pending'
                    ? `Cheque/DD recorded (${receiptNo}) — awaiting clearance`
                    : `Payment collected (${receiptNo})`,
            });
        }
        catch (err) {
            await client.query('ROLLBACK').catch(() => undefined);
            const pgErr = err;
            if (pgErr?.code === '23505' && idempotencyKey && resolvedAppIdForCatch) {
                const replay = await (0, feeLedgerHelper_1.verifyIdempotentPaymentReplay)(db_1.default, instituteId, idempotencyKey, (0, userScope_1.getUserScope)(req), {
                    applicationId: resolvedAppIdForCatch,
                    explicitStudentId: d.student_id || null,
                    resolvedStudentId: resolvedStudentIdForCatch,
                    amount: d.amount,
                    method: d.method,
                    paymentCategory: d.payment_category,
                }).catch(() => ({ found: false }));
                if (replay.found) {
                    if (!replay.ok) {
                        res.status(replay.status).json({ success: false, message: replay.message });
                        return;
                    }
                    res.status(200).json({
                        success: true,
                        data: replay.payment,
                        idempotent_replay: true,
                        message: `Payment already recorded (${replay.payment.receipt_no || replay.payment.id})`,
                    });
                    return;
                }
            }
            logger.error({ err, instituteId }, 'Failed to collect payment');
            res.status(500).json({ success: false, message: 'Unable to record fee payment' });
        }
        finally {
            client.release();
        }
    },
    updatePayment: async (req, res) => {
        const { instituteId } = getSessionAuth(req);
        const { paymentId } = req.params;
        if (!instituteId || !uuidSchema.safeParse(paymentId).success) {
            res.status(400).json({ success: false, message: 'Invalid payment ID' });
            return;
        }
        const parsed = updatePaymentSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ success: false, message: parsed.error.issues[0]?.message || 'Invalid correction payload' });
            return;
        }
        const d = parsed.data;
        const client = await db_1.default.connect();
        try {
            await client.query('BEGIN');
            const existing = await client.query(`SELECT id, application_id, cancelled_at::text, amount::text
         FROM public.payments WHERE id = $1::uuid AND institute_id = $2::uuid FOR UPDATE`, [paymentId, instituteId]);
            if (!existing.rows[0]) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Payment not found' });
                return;
            }
            if (existing.rows[0].cancelled_at) {
                await client.query('ROLLBACK');
                res.status(400).json({ success: false, message: 'Cancelled payments cannot be edited' });
                return;
            }
            if (d.amount !== undefined && existing.rows[0].application_id) {
                const currentSummary = await (0, feeLedgerHelper_1.getApplicationFeeSummary)(client, instituteId, existing.rows[0].application_id);
                if (currentSummary) {
                    const delta = (0, feeLedgerHelper_1.roundMoney)(Number(d.amount) - Number(existing.rows[0].amount || 0));
                    if (delta > currentSummary.balance_due + 0.005) {
                        await client.query('ROLLBACK');
                        res.status(400).json({
                            success: false,
                            message: `Corrected amount exceeds remaining course balance due (₹${(0, feeLedgerHelper_1.roundMoney)(currentSummary.balance_due + Number(existing.rows[0].amount || 0)).toFixed(2)}).`,
                        });
                        return;
                    }
                }
            }
            const updated = await client.query(`UPDATE public.payments
         SET amount = COALESCE($3::numeric, amount),
             method = COALESCE($4::varchar, method),
             provider_payment_id = COALESCE(NULLIF($5::text, ''), provider_payment_id),
             paid_at = COALESCE(NULLIF($6::text, '')::date, paid_at),
             payment_category = COALESCE($7::varchar, payment_category),
             notes = COALESCE($8::text, notes),
             updated_at = NOW()
         WHERE id = $1::uuid AND institute_id = $2::uuid
         RETURNING *`, [
                paymentId,
                instituteId,
                d.amount ?? null,
                d.method ?? null,
                d.reference ?? null,
                d.paid_at ?? null,
                d.payment_category ?? null,
                d.notes ?? null,
            ]);
            if (existing.rows[0].application_id) {
                await (0, feeLedgerHelper_1.recalculateApplicationPaymentStatus)(client, instituteId, existing.rows[0].application_id);
            }
            await insertFeeAuditLog(client, req, instituteId, 'update_payment', `Updated payment ${paymentId}`);
            await client.query('COMMIT');
            res.json({ success: true, data: updated.rows[0], message: 'Payment record updated' });
        }
        catch (err) {
            await client.query('ROLLBACK').catch(() => undefined);
            logger.error({ err, instituteId, paymentId }, 'Failed to update payment');
            res.status(500).json({ success: false, message: 'Unable to update payment record' });
        }
        finally {
            client.release();
        }
    },
    clearOrBouncePayment: async (req, res) => {
        const { instituteId, staffId } = getSessionAuth(req);
        const { paymentId } = req.params;
        if (!instituteId || !uuidSchema.safeParse(paymentId).success) {
            res.status(400).json({ success: false, message: 'Invalid payment ID' });
            return;
        }
        const parsed = clearOrBounceSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ success: false, message: parsed.error.issues[0]?.message || 'Invalid clearance action' });
            return;
        }
        const client = await db_1.default.connect();
        try {
            await client.query('BEGIN');
            const payRes = await client.query(`SELECT p.id, COALESCE(p.application_id, s.application_id) AS application_id,
                p.receipt_no, p.provider, p.status, p.method, p.amount::text, p.cancelled_at::text
         FROM public.payments p
         LEFT JOIN public.students s ON s.id = p.student_id AND s.institute_id = p.institute_id
         WHERE p.id = $1::uuid AND p.institute_id = $2::uuid FOR UPDATE OF p`, [paymentId, instituteId]);
            const row = payRes.rows[0];
            if (!row) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Payment record not found' });
                return;
            }
            const isOnlineRow = String(row.provider || '').toLowerCase() === 'razorpay' ||
                ['razorpay', 'online'].includes(String(row.method || '').toLowerCase());
            const isChequeOrDd = ['cheque', 'dd'].includes(String(row.method || '').toLowerCase());
            if (isOnlineRow || !isChequeOrDd) {
                await client.query('ROLLBACK');
                res.status(400).json({
                    success: false,
                    message: 'Clearance is only supported for offline Cheque or DD receipts.',
                });
                return;
            }
            if (row.cancelled_at || String(row.status || '').toLowerCase() !== 'pending') {
                await client.query('ROLLBACK');
                res.status(409).json({
                    success: false,
                    message: 'This cheque/DD receipt has already been processed.',
                });
                return;
            }
            const nextStatus = parsed.data.action === 'clear' ? 'paid' : 'failed';
            const receiptLabel = row.receipt_no || paymentId;
            const reasonText = parsed.data.notes || (parsed.data.action === 'clear' ? 'Cheque/DD cleared' : 'Cheque/DD bounced');
            await client.query(`UPDATE public.payments
         SET status = $3::varchar,
             paid_at = CASE WHEN $3 = 'paid' THEN COALESCE(paid_at, CURRENT_DATE) ELSE paid_at END,
             failure_reason = CASE WHEN $3 = 'failed' THEN $4::text ELSE failure_reason END,
             raw_response = COALESCE(raw_response, '{}'::jsonb) || jsonb_build_object(
               'clearance_action', $5::text,
               'clearance_notes', $4::text,
               'clearance_by', $6::text,
               'clearance_at', NOW()::text
             ),
             updated_at = NOW()
         WHERE id = $1::uuid AND institute_id = $2::uuid`, [paymentId, instituteId, nextStatus, reasonText, parsed.data.action, staffId || null]);
            let summary = null;
            if (row.application_id) {
                summary = await (0, feeLedgerHelper_1.recalculateApplicationPaymentStatus)(client, instituteId, row.application_id, {
                    changedBy: staffId,
                    reason: `Receipt ${receiptLabel} ${parsed.data.action === 'clear' ? 'cleared' : 'bounced'}`,
                });
                const appStatusRes = await client.query(`SELECT status FROM public.applications WHERE id = $1::uuid AND institute_id = $2::uuid LIMIT 1`, [row.application_id, instituteId]);
                const appStatus = appStatusRes.rows[0]?.status || 'submitted';
                await client.query(`INSERT INTO public.application_status_history (
             institute_id, application_id, from_status, to_status, remarks,
             changed_by, visible_to_applicant, changed_at
           ) VALUES (
             $1::uuid, $2::uuid, $3, $4, $5,
             (SELECT id FROM public.staff_users WHERE id = $6::uuid LIMIT 1),
             true, CURRENT_DATE
           )`, [
                    instituteId,
                    row.application_id,
                    appStatus,
                    appStatus,
                    `Receipt ${receiptLabel} ${parsed.data.action === 'clear' ? 'cleared' : 'bounced'}: ${reasonText}`,
                    staffId,
                ]);
            }
            await insertFeeAuditLog(client, req, instituteId, parsed.data.action === 'clear' ? 'clear_cheque_payment' : 'bounce_cheque_payment', `Receipt ${receiptLabel} (${row.method}) marked ${nextStatus}: ${reasonText}`);
            await client.query('COMMIT');
            res.json({
                success: true,
                message: parsed.data.action === 'clear'
                    ? `Receipt ${receiptLabel} cleared and balance updated`
                    : `Receipt ${receiptLabel} marked as bounced/failed`,
                data: summary,
            });
        }
        catch (err) {
            await client.query('ROLLBACK').catch(() => undefined);
            logger.error({ err, instituteId, paymentId }, 'Failed to update cheque clearance');
            res.status(500).json({ success: false, message: 'Unable to update cheque clearance' });
        }
        finally {
            client.release();
        }
    },
    checkOnlinePaymentStatus: async (req, res) => {
        const { instituteId, staffId } = getSessionAuth(req);
        const { paymentId } = req.params;
        if (!instituteId || !uuidSchema.safeParse(paymentId).success) {
            res.status(400).json({ success: false, message: 'Invalid payment ID' });
            return;
        }
        const client = await db_1.default.connect();
        try {
            await client.query('BEGIN');
            const payRes = await client.query(`SELECT p.id, COALESCE(p.application_id, s.application_id) AS application_id,
                p.provider, p.method, p.status, p.provider_order_id, p.provider_payment_id, p.cancelled_at::text
         FROM public.payments p
         LEFT JOIN public.students s ON s.id = p.student_id AND s.institute_id = p.institute_id
         WHERE p.id = $1::uuid AND p.institute_id = $2::uuid FOR UPDATE OF p`, [paymentId, instituteId]);
            const row = payRes.rows[0];
            if (!row) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Payment record not found' });
                return;
            }
            const isOnlineRow = String(row.provider || '').toLowerCase() === 'razorpay' ||
                ['razorpay', 'online'].includes(String(row.method || '').toLowerCase());
            if (!isOnlineRow) {
                await client.query('ROLLBACK');
                res.status(400).json({ success: false, message: 'Status check is only available for online Razorpay payments.' });
                return;
            }
            if (row.cancelled_at || !['pending', 'created'].includes(String(row.status || '').toLowerCase())) {
                await client.query('ROLLBACK');
                res.status(409).json({ success: false, message: 'This payment has already been finalized.' });
                return;
            }
            const result = await (0, exports.reconcileSingleOnlinePendingPayment)(client, instituteId, row, {
                changedBy: staffId,
                markExpiredIfUnpaid: false,
            });
            await client.query('COMMIT');
            res.json({
                success: true,
                status: result.status,
                message: result.message,
            });
        }
        catch (err) {
            await client.query('ROLLBACK').catch(() => undefined);
            logger.error({ err, instituteId, paymentId }, 'Failed to check online payment status');
            res.status(500).json({ success: false, message: 'Unable to check online payment status' });
        }
        finally {
            client.release();
        }
    },
    cancelPayment: async (req, res) => {
        const { instituteId, staffId } = getSessionAuth(req);
        const { paymentId } = req.params;
        if (!instituteId || !uuidSchema.safeParse(paymentId).success) {
            res.status(400).json({ success: false, message: 'Invalid payment ID' });
            return;
        }
        const parsed = cancelPaymentSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ success: false, message: parsed.error.issues[0]?.message || 'Cancellation reason required' });
            return;
        }
        const client = await db_1.default.connect();
        try {
            await client.query('BEGIN');
            const payRes = await client.query(`SELECT p.id,
                COALESCE(p.application_id, s.application_id) AS application_id,
                p.student_id,
                p.receipt_no,
                p.status,
                p.cancelled_at::text,
                COALESCE((SELECT SUM(r.amount) FROM public.admission_refunds r WHERE r.payment_id = p.id AND LOWER(r.status) = 'processed'), 0)::text AS refunded,
                EXISTS(
                  SELECT 1 FROM public.admission_refunds r
                  WHERE r.payment_id = p.id AND LOWER(r.status) IN ('pending', 'approved', 'processed', 'completed')
                ) AS has_active_refund
         FROM public.payments p
         LEFT JOIN public.students s ON s.id = p.student_id AND s.institute_id = p.institute_id
         WHERE p.id = $1::uuid AND p.institute_id = $2::uuid FOR UPDATE OF p`, [paymentId, instituteId]);
            const row = payRes.rows[0];
            if (!row) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Payment record not found' });
                return;
            }
            if (row.cancelled_at || String(row.status || '').toLowerCase() === 'cancelled') {
                await client.query('ROLLBACK');
                res.status(400).json({ success: false, message: 'Payment is already cancelled' });
                return;
            }
            if (Number(row.refunded) > 0 || row.has_active_refund) {
                await client.query('ROLLBACK');
                res.status(400).json({ success: false, message: 'Payments with a pending or processed refund cannot be cancelled' });
                return;
            }
            await client.query(`UPDATE public.payments
         SET status = 'cancelled',
             cancelled_at = NOW(),
             cancelled_by = (SELECT id FROM public.staff_users WHERE id = $3::uuid LIMIT 1),
             cancellation_reason = $4::text,
             updated_at = NOW()
         WHERE id = $1::uuid AND institute_id = $2::uuid`, [paymentId, instituteId, staffId, parsed.data.reason]);
            const receiptLabel = row.receipt_no || paymentId;
            let summary = null;
            if (row.application_id) {
                summary = await (0, feeLedgerHelper_1.recalculateApplicationPaymentStatus)(client, instituteId, row.application_id, {
                    changedBy: staffId,
                    reason: `Receipt ${receiptLabel} voided`,
                    trigger: 'void',
                });
                const appStatusRes = await client.query(`SELECT status FROM public.applications WHERE id = $1::uuid AND institute_id = $2::uuid LIMIT 1`, [row.application_id, instituteId]);
                const currentAppStatus = appStatusRes.rows[0]?.status || 'submitted';
                await client.query(`INSERT INTO public.application_status_history (
             institute_id, application_id, from_status, to_status, remarks,
             changed_by, visible_to_applicant, changed_at
           ) VALUES (
             $1::uuid, $2::uuid, $3, $4, $5,
             (SELECT id FROM public.staff_users WHERE id = $6::uuid LIMIT 1),
             true, CURRENT_DATE
           )`, [
                    instituteId,
                    row.application_id,
                    currentAppStatus,
                    currentAppStatus,
                    `Receipt ${receiptLabel} voided`,
                    staffId,
                ]);
            }
            await insertFeeAuditLog(client, req, instituteId, 'cancel_payment', `Cancelled payment ${receiptLabel}: ${parsed.data.reason}`);
            await client.query('COMMIT');
            res.json({
                success: true,
                message: 'Payment cancelled and fee balance recalculated',
                data: summary
                    ? {
                        ...summary,
                        fee_due: summary.balance_due > 0.005,
                        voided_by: staffId,
                        void_reason: parsed.data.reason,
                    }
                    : null,
            });
        }
        catch (err) {
            await client.query('ROLLBACK').catch(() => undefined);
            logger.error({ err, instituteId, paymentId }, 'Failed to cancel payment');
            res.status(500).json({ success: false, message: 'Unable to cancel payment' });
        }
        finally {
            client.release();
        }
    },
    applyLateFees: async (req, res) => {
        const { instituteId, staffId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        const client = await db_1.default.connect();
        try {
            await client.query('BEGIN');
            const config = await (0, instituteConfigHelper_1.getInstituteConfig)(client, instituteId);
            const lateFeeAmount = (0, feeLedgerHelper_1.roundMoney)(config.fee_settings.late_fee_amount);
            const graceDays = Math.max(0, Math.floor(Number(config.fee_settings.late_fee_grace_days) || 0));
            if (!config.fee_settings.late_fee_enabled || lateFeeAmount <= 0) {
                await client.query('ROLLBACK');
                res.status(400).json({
                    success: false,
                    message: 'Late fee penalty is disabled or set to ₹0 in System Settings > Fee & Payment Configuration.',
                });
                return;
            }
            const scope = (0, userScope_1.getUserScope)(req);
            const lateParams = [instituteId, graceDays];
            let lateScopeSql = await (0, userScope_1.buildBranchScopeCondition)(client, instituteId, scope, 'COALESCE(a.branch_id, s.branch_id)', lateParams);
            lateScopeSql += (0, userScope_1.buildCourseDirectScopeCondition)(scope, 'a.course_id', lateParams);
            lateScopeSql += (0, userScope_1.buildBatchScopeCondition)(scope, 'COALESCE(a.batch_id, s.batch_id)', lateParams, {
                courseColumnExpr: 'a.course_id',
            });
            const overdueRows = await client.query(`SELECT i.id, i.student_id, i.application_id, i.title, TO_CHAR(i.due_date, 'YYYY-MM-DD') AS due_date
         FROM public.student_fee_installments i
         JOIN public.applications a ON a.id = i.application_id
         LEFT JOIN public.students s ON s.application_id = a.id
         WHERE i.institute_id = $1::uuid
           AND LOWER(i.status) IN ('pending', 'partial', 'overdue')
           AND i.late_fee_applied = 0
           AND i.due_date <= (CURRENT_DATE - ($2::int * INTERVAL '1 day'))
           AND (i.amount - i.paid_amount) > 0.01
           AND LOWER(COALESCE(a.status, '')) NOT IN ('withdrawn', 'rejected')
           ${lateScopeSql}
         FOR UPDATE OF i`, lateParams);
            let appliedCount = 0;
            const touchedApps = new Set();
            for (const row of overdueRows.rows) {
                await client.query(`INSERT INTO public.fee_adjustments (
             institute_id, student_id, application_id, adjustment_type,
             title, calculation_mode, amount, reason, created_by, status
           ) VALUES (
             $1::uuid, $2::uuid, $3::uuid, 'late_fee',
             $4::varchar, 'fixed', $5::numeric, $6::text, $7::uuid, 'active'
           )`, [
                    instituteId,
                    row.student_id,
                    row.application_id,
                    `Late Fee — ${row.title}`,
                    lateFeeAmount,
                    `Overdue beyond ${graceDays} grace days (due ${row.due_date})`,
                    staffId,
                ]);
                await client.query(`UPDATE public.student_fee_installments
           SET amount = amount + $3::numeric,
               late_fee_applied = $3::numeric,
               status = 'overdue',
               updated_at = NOW()
           WHERE id = $1::uuid AND institute_id = $2::uuid`, [row.id, instituteId, lateFeeAmount]);
                touchedApps.add(row.application_id);
                appliedCount += 1;
            }
            for (const appId of touchedApps) {
                await (0, feeLedgerHelper_1.recalculateApplicationPaymentStatus)(client, instituteId, appId);
            }
            await client.query('COMMIT');
            res.json({
                success: true,
                applied_count: appliedCount,
                amount_per_installment: lateFeeAmount,
                message: appliedCount > 0
                    ? `Applied ₹${lateFeeAmount} late fee to ${appliedCount} overdue installment(s).`
                    : 'No eligible overdue installments past grace period found.',
            });
        }
        catch (err) {
            await client.query('ROLLBACK').catch(() => undefined);
            logger.error({ err, instituteId }, 'Failed to apply late fees');
            res.status(500).json({ success: false, message: 'Failed to apply late fees' });
        }
        finally {
            client.release();
        }
    },
    // --- PHASE 3: CENTRAL LEDGER, OUTSTANDING DUES, REMINDERS & REPORTS ---
    listLedger: async (req, res) => {
        const { instituteId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        const scope = (0, userScope_1.getUserScope)(req);
        const search = String(req.query.search || '').trim();
        const method = String(req.query.method || '').trim().toLowerCase();
        const status = String(req.query.status || '').trim().toLowerCase();
        const source = String(req.query.source || '').trim().toLowerCase();
        const category = String(req.query.category || '').trim().toLowerCase();
        const dateFrom = String(req.query.date_from || '').trim();
        const dateTo = String(req.query.date_to || '').trim();
        const courseId = String(req.query.course_id || '').trim();
        const params = [instituteId];
        let whereSql = `WHERE p.institute_id = $1::uuid`;
        const requestedBranchId = String(req.query.branch_id || '').trim();
        whereSql += await (0, userScope_1.buildBranchScopeCondition)(db_1.default, instituteId, scope, 'COALESCE(a.branch_id, s.branch_id)', params);
        whereSql += (0, userScope_1.buildCourseDirectScopeCondition)(scope, 'COALESCE(p.course_id, a.course_id)', params);
        whereSql += (0, userScope_1.buildBatchScopeCondition)(scope, 'COALESCE(a.batch_id, s.batch_id)', params, {
            courseColumnExpr: 'COALESCE(p.course_id, a.course_id)',
        });
        if (requestedBranchId && uuidSchema.safeParse(requestedBranchId).success) {
            params.push(requestedBranchId);
            whereSql += ` AND COALESCE(a.branch_id, s.branch_id) = $${params.length}::uuid`;
        }
        if (search) {
            params.push(`%${search}%`);
            const idx = params.length;
            whereSql += ` AND (COALESCE(p.receipt_no, '') ILIKE $${idx}::text OR COALESCE(s.name, a.student_name, '') ILIKE $${idx}::text OR COALESCE(p.provider_payment_id, '') ILIKE $${idx}::text OR COALESCE(a.application_no, '') ILIKE $${idx}::text)`;
        }
        if (method && method !== 'all') {
            params.push(method);
            whereSql += ` AND LOWER(COALESCE(p.method, '')) = $${params.length}::text`;
        }
        if (category && category !== 'all') {
            params.push(category);
            whereSql += ` AND LOWER(COALESCE(p.payment_category, 'fee')) = $${params.length}::text`;
        }
        if (status === 'cancelled') {
            whereSql += ` AND (p.cancelled_at IS NOT NULL OR LOWER(p.status) = 'cancelled')`;
        }
        else if (status === 'paid') {
            whereSql += ` AND p.cancelled_at IS NULL AND LOWER(p.status) IN ('paid', 'captured', 'succeeded', 'completed', 'partially_refunded', 'refunded')`;
        }
        else if (status === 'pending') {
            whereSql += ` AND p.cancelled_at IS NULL AND LOWER(p.status) = 'pending' AND LOWER(COALESCE(p.method, '')) IN ('cheque', 'dd') AND NOT (LOWER(COALESCE(p.provider, '')) = 'razorpay' OR LOWER(COALESCE(p.method, '')) IN ('razorpay', 'online'))`;
        }
        else if (status === 'awaiting_payment') {
            whereSql += ` AND p.cancelled_at IS NULL AND LOWER(p.status) IN ('pending', 'created') AND (LOWER(COALESCE(p.provider, '')) = 'razorpay' OR LOWER(COALESCE(p.method, '')) IN ('razorpay', 'online'))`;
        }
        else if (status === 'failed') {
            whereSql += ` AND p.cancelled_at IS NULL AND LOWER(p.status) = 'failed'`;
        }
        if (source === 'online') {
            whereSql += ` AND (LOWER(COALESCE(p.provider, '')) = 'razorpay' OR LOWER(COALESCE(p.method, '')) IN ('razorpay', 'online'))`;
        }
        else if (source === 'offline') {
            whereSql += ` AND NOT (LOWER(COALESCE(p.provider, '')) = 'razorpay' OR LOWER(COALESCE(p.method, '')) IN ('razorpay', 'online'))`;
        }
        if (/^\d{4}-\d{2}-\d{2}$/.test(dateFrom)) {
            params.push(dateFrom);
            whereSql += ` AND COALESCE(p.paid_at, p.created_at::date) >= $${params.length}::date`;
        }
        if (/^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
            params.push(dateTo);
            whereSql += ` AND COALESCE(p.paid_at, p.created_at::date) <= $${params.length}::date`;
        }
        if (courseId && uuidSchema.safeParse(courseId).success) {
            params.push(courseId);
            whereSql += ` AND COALESCE(p.course_id, a.course_id) = $${params.length}::uuid`;
        }
        try {
            const rowsRes = await db_1.default.query(`SELECT p.id, p.receipt_no, p.application_id, COALESCE(p.student_id, s.id) AS student_id,
                COALESCE(p.course_id, a.course_id) AS course_id,
                COALESCE(s.name, a.student_name, 'Applicant') AS student_name,
                COALESCE(s.student_id, a.application_no) AS student_code,
                a.application_no, c.name AS course_name, b.name AS batch_name,
                fc.name AS fee_component, p.amount::numeric AS amount,
                p.currency, p.provider, p.method, p.provider_payment_id AS reference,
                CASE
                  WHEN LOWER(COALESCE(p.provider, '')) = 'razorpay'
                    OR LOWER(COALESCE(p.method, '')) IN ('razorpay', 'online')
                  THEN 'online'
                  ELSE 'offline'
                END AS source,
                COALESCE(p.raw_response ->> 'received_by_name', '') AS received_by_name,
                COALESCE(p.raw_response ->> 'remarks', p.notes, '') AS remarks,
                p.payment_category, p.notes, p.status,
                TO_CHAR(COALESCE(p.paid_at, p.created_at::date), 'YYYY-MM-DD') AS paid_at,
                p.created_at, p.cancelled_at, p.cancellation_reason,
                COALESCE((SELECT SUM(r.amount) FROM public.admission_refunds r WHERE r.payment_id = p.id AND r.status = 'processed'), 0)::numeric AS refunded_amount,
                (
                  SELECT TO_CHAR(MIN(i.due_date), 'YYYY-MM-DD')
                  FROM public.student_fee_installments i
                  WHERE i.application_id = p.application_id
                    AND i.institute_id = p.institute_id
                    AND (i.amount - i.paid_amount) > 0.01
                ) AS next_due_date,
                GREATEST(0, (
                  CASE
                    WHEN EXISTS (SELECT 1 FROM public.student_fee_items sfi WHERE sfi.application_id = p.application_id)
                    THEN COALESCE((SELECT SUM(sfi.amount * (1 + COALESCE(sfi.tax_percent, 0) / 100)) FROM public.student_fee_items sfi WHERE sfi.application_id = p.application_id AND sfi.is_waived = false), 0)
                    ELSE COALESCE((SELECT SUM(fc2.amount * (1 + COALESCE(fc2.tax_percent, 0) / 100)) FROM public.fee_components fc2 WHERE fc2.institute_id = p.institute_id AND fc2.course_id = a.course_id AND (fc2.branch_id IS NULL OR fc2.branch_id = a.branch_id)), 0)
                  END
                  - COALESCE((SELECT SUM(fa.amount) FROM public.fee_adjustments fa WHERE fa.application_id = p.application_id AND fa.status = 'active' AND fa.adjustment_type IN ('discount', 'scholarship', 'waiver')), 0)
                  + COALESCE((SELECT SUM(fa.amount) FROM public.fee_adjustments fa WHERE fa.application_id = p.application_id AND fa.status = 'active' AND fa.adjustment_type IN ('late_fee', 'surcharge')), 0)
                  - GREATEST(0,
                      COALESCE((SELECT SUM(p2.amount) FROM public.payments p2 WHERE p2.application_id = p.application_id AND p2.cancelled_at IS NULL AND LOWER(p2.status) IN ('paid', 'captured', 'succeeded', 'completed', 'partially_refunded', 'refunded')), 0)
                      - COALESCE((SELECT SUM(r2.amount) FROM public.admission_refunds r2 WHERE r2.application_id = p.application_id AND r2.status = 'processed'), 0)
                    )
                ))::numeric AS balance_due,
                GREATEST(0,
                  COALESCE((SELECT SUM(p2.amount) FROM public.payments p2 WHERE p2.application_id = p.application_id AND p2.cancelled_at IS NULL AND LOWER(p2.status) IN ('paid', 'captured', 'succeeded', 'completed', 'partially_refunded', 'refunded')), 0)
                  - COALESCE((SELECT SUM(r2.amount) FROM public.admission_refunds r2 WHERE r2.application_id = p.application_id AND r2.status = 'processed'), 0)
                )::numeric AS net_paid
         FROM public.payments p
         LEFT JOIN public.applications a ON a.id = p.application_id
         LEFT JOIN public.students s ON s.id = COALESCE(p.student_id, (SELECT st.id FROM public.students st WHERE st.application_id = a.id LIMIT 1))
         LEFT JOIN public.courses c ON c.id = COALESCE(p.course_id, a.course_id)
         LEFT JOIN public.batches b ON b.id = COALESCE(s.batch_id, a.batch_id)
         LEFT JOIN public.fee_components fc ON fc.id = p.fee_component_id
         ${whereSql}
         ORDER BY COALESCE(p.paid_at, p.created_at::date) DESC, p.created_at DESC
         LIMIT 300`, params);
            const rows = rowsRes.rows;
            const validRows = rows.filter((r) => !r.cancelled_at &&
                ['paid', 'captured', 'succeeded', 'completed', 'partially_refunded', 'refunded'].includes(String(r.status || '').toLowerCase()));
            const pendingRows = rows.filter((r) => !r.cancelled_at &&
                r.source === 'offline' &&
                String(r.status || '').toLowerCase() === 'pending' &&
                ['cheque', 'dd'].includes(String(r.method || '').toLowerCase()));
            const summary = {
                total_collected: (0, feeLedgerHelper_1.roundMoney)(validRows.reduce((acc, r) => acc + Number(r.amount || 0), 0)),
                online_total: (0, feeLedgerHelper_1.roundMoney)(validRows.filter((r) => r.source === 'online').reduce((acc, r) => acc + Number(r.amount || 0), 0)),
                offline_total: (0, feeLedgerHelper_1.roundMoney)(validRows.filter((r) => r.source === 'offline').reduce((acc, r) => acc + Number(r.amount || 0), 0)),
                pending_clearance_total: (0, feeLedgerHelper_1.roundMoney)(pendingRows.reduce((acc, r) => acc + Number(r.amount || 0), 0)),
                advance_collected: (0, feeLedgerHelper_1.roundMoney)(validRows.filter((r) => r.payment_category === 'advance').reduce((acc, r) => acc + Number(r.amount || 0), 0)),
                refunded_total: (0, feeLedgerHelper_1.roundMoney)(validRows.reduce((acc, r) => acc + Number(r.refunded_amount || 0), 0)),
                cancelled_count: rows.filter((r) => Boolean(r.cancelled_at)).length,
                transaction_count: rows.length,
            };
            res.json({ success: true, data: rows, summary });
        }
        catch (err) {
            logger.error({ err, instituteId }, 'Failed to load payment ledger');
            res.status(500).json({ success: false, message: 'Failed to retrieve payment ledger' });
        }
    },
    listOutstandingDues: async (req, res) => {
        const { instituteId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        const scope = (0, userScope_1.getUserScope)(req);
        const search = String(req.query.search || '').trim().toLowerCase();
        const courseId = String(req.query.course_id || '').trim();
        const overdueOnly = String(req.query.overdue_only || '') === 'true';
        const params = [instituteId];
        let scopeSql = '';
        const duesBranchId = String(req.query.branch_id || '').trim();
        scopeSql += await (0, userScope_1.buildBranchScopeCondition)(db_1.default, instituteId, scope, 'COALESCE(a.branch_id, s.branch_id)', params);
        scopeSql += (0, userScope_1.buildCourseDirectScopeCondition)(scope, 'a.course_id', params);
        scopeSql += (0, userScope_1.buildBatchScopeCondition)(scope, 'COALESCE(a.batch_id, s.batch_id)', params, {
            courseColumnExpr: 'a.course_id',
        });
        if (duesBranchId && uuidSchema.safeParse(duesBranchId).success) {
            params.push(duesBranchId);
            scopeSql += ` AND COALESCE(a.branch_id, s.branch_id) = $${params.length}::uuid`;
        }
        if (courseId && uuidSchema.safeParse(courseId).success) {
            params.push(courseId);
            scopeSql += ` AND a.course_id = $${params.length}::uuid`;
        }
        try {
            const baseRes = await db_1.default.query(`WITH app_ledger AS (
           SELECT a.id AS application_id, a.application_no,
                  s.id AS student_id, s.student_id AS student_code,
                  COALESCE(s.name, a.student_name) AS student_name,
                  COALESCE(NULLIF(s.email, ''), NULLIF(ap.email, ''), NULLIF(s.guardian_email, '')) AS email,
                  COALESCE(NULLIF(s.phone, ''), NULLIF(ap.phone, '')) AS phone,
                  a.course_id, c.name AS course_name,
                  COALESCE(s.batch_id, a.batch_id) AS batch_id, b.name AS batch_name,
                  (SELECT p.cadence FROM public.student_fee_plans p WHERE p.application_id = a.id ORDER BY p.created_at DESC LIMIT 1) AS cadence,
                  CASE
                    WHEN EXISTS (SELECT 1 FROM public.student_fee_items sfi WHERE sfi.application_id = a.id)
                    THEN COALESCE((SELECT SUM(sfi.amount * (1 + COALESCE(sfi.tax_percent, 0) / 100)) FROM public.student_fee_items sfi WHERE sfi.application_id = a.id AND sfi.is_waived = false), 0)
                    ELSE COALESCE((SELECT SUM(fc.amount * (1 + COALESCE(fc.tax_percent, 0) / 100)) FROM public.fee_components fc WHERE fc.institute_id = a.institute_id AND fc.course_id = a.course_id AND (fc.branch_id IS NULL OR fc.branch_id = a.branch_id)), 0)
                  END AS base_fee,
                  COALESCE((SELECT SUM(fa.amount) FROM public.fee_adjustments fa WHERE fa.application_id = a.id AND fa.status = 'active' AND fa.adjustment_type IN ('discount', 'scholarship')), 0) AS discount_total,
                  COALESCE((SELECT SUM(fa.amount) FROM public.fee_adjustments fa WHERE fa.application_id = a.id AND fa.status = 'active' AND fa.adjustment_type = 'waiver'), 0) AS waiver_total,
                  COALESCE((SELECT SUM(fa.amount) FROM public.fee_adjustments fa WHERE fa.application_id = a.id AND fa.status = 'active' AND fa.adjustment_type IN ('late_fee', 'surcharge')), 0) AS late_fee_total,
                  GREATEST(
                    COALESCE((SELECT SUM(p.amount) FROM public.payments p WHERE p.application_id = a.id AND p.cancelled_at IS NULL AND LOWER(p.status) IN ('paid', 'captured', 'succeeded', 'completed', 'partially_refunded', 'refunded')), 0)
                    - COALESCE((SELECT SUM(r.amount) FROM public.admission_refunds r WHERE r.application_id = a.id AND r.status = 'processed'), 0),
                    0
                  ) AS net_paid,
                  COALESCE((SELECT SUM(GREATEST(0, i.amount - i.paid_amount)) FROM public.student_fee_installments i WHERE i.application_id = a.id AND i.due_date < CURRENT_DATE AND (i.amount - i.paid_amount) > 0.01), 0) AS overdue_amount,
                  (SELECT TO_CHAR(MIN(i.due_date), 'YYYY-MM-DD') FROM public.student_fee_installments i WHERE i.application_id = a.id AND (i.amount - i.paid_amount) > 0.01) AS next_due_date,
                  (SELECT MAX(rl.sent_at)::text FROM public.fee_reminder_logs rl WHERE rl.application_id = a.id AND rl.status = 'sent') AS last_reminder_sent_at
           FROM public.applications a
           LEFT JOIN public.students s ON s.application_id = a.id
           LEFT JOIN public.applicants ap ON ap.id = a.applicant_id
           LEFT JOIN public.courses c ON c.id = a.course_id
           LEFT JOIN public.batches b ON b.id = COALESCE(s.batch_id, a.batch_id)
           WHERE a.institute_id = $1::uuid
             AND LOWER(COALESCE(a.status, '')) NOT IN ('withdrawn', 'rejected')
             ${scopeSql}
         )
         SELECT *
         FROM app_ledger
         ORDER BY overdue_amount DESC, (base_fee - discount_total - waiver_total + late_fee_total - net_paid) DESC`, params);
            const todayMs = new Date(new Date().toISOString().slice(0, 10)).getTime();
            const dues = baseRes.rows
                .map((r) => {
                const netPayable = (0, feeLedgerHelper_1.roundMoney)(Math.max(0, Number(r.base_fee) - Number(r.discount_total) - Number(r.waiver_total) + Number(r.late_fee_total)));
                const netPaid = (0, feeLedgerHelper_1.roundMoney)(r.net_paid);
                const balanceDue = (0, feeLedgerHelper_1.roundMoney)(Math.max(0, netPayable - netPaid));
                const overdueAmt = (0, feeLedgerHelper_1.roundMoney)(r.overdue_amount);
                const daysOverdue = r.next_due_date && r.next_due_date < new Date().toISOString().slice(0, 10)
                    ? Math.max(0, Math.floor((todayMs - new Date(`${r.next_due_date}T00:00:00`).getTime()) / 86400000))
                    : 0;
                return {
                    application_id: r.application_id,
                    application_no: r.application_no,
                    student_id: r.student_id,
                    student_code: r.student_code,
                    student_name: r.student_name,
                    email: r.email,
                    phone: r.phone,
                    course_id: r.course_id,
                    course_name: r.course_name,
                    batch_id: r.batch_id,
                    batch_name: r.batch_name,
                    cadence: r.cadence || 'one_time',
                    net_payable: netPayable,
                    net_paid: netPaid,
                    balance_due: balanceDue,
                    overdue_amount: overdueAmt > 0 ? overdueAmt : daysOverdue > 0 ? balanceDue : 0,
                    next_due_date: r.next_due_date,
                    days_overdue: daysOverdue,
                    last_reminder_sent_at: r.last_reminder_sent_at,
                };
            })
                .filter((d) => d.balance_due > 0.01)
                .filter((d) => (!overdueOnly || d.overdue_amount > 0.01 || d.days_overdue > 0))
                .filter((d) => {
                if (!search)
                    return true;
                return (d.student_name.toLowerCase().includes(search) ||
                    (d.student_code || '').toLowerCase().includes(search) ||
                    d.application_no.toLowerCase().includes(search) ||
                    (d.course_name || '').toLowerCase().includes(search));
            });
            const summary = {
                total_due_students: dues.length,
                total_outstanding: (0, feeLedgerHelper_1.roundMoney)(dues.reduce((acc, d) => acc + d.balance_due, 0)),
                total_overdue: (0, feeLedgerHelper_1.roundMoney)(dues.reduce((acc, d) => acc + d.overdue_amount, 0)),
                overdue_students_count: dues.filter((d) => d.overdue_amount > 0 || d.days_overdue > 0).length,
            };
            res.json({ success: true, data: dues, summary });
        }
        catch (err) {
            logger.error({ err, instituteId }, 'Failed to fetch outstanding dues');
            res.status(500).json({ success: false, message: 'Failed to retrieve outstanding dues' });
        }
    },
    sendReminders: async (req, res) => {
        const { instituteId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        const parsed = sendRemindersSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ success: false, message: 'Invalid reminder request' });
            return;
        }
        const { student_ids: studentIds, application_ids: applicationIds, send_to_all_overdue: sendToAllOverdue, custom_message: customMessage } = parsed.data;
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            const remParams = [instituteId, applicationIds, studentIds];
            let remScopeSql = await (0, userScope_1.buildBranchScopeCondition)(db_1.default, instituteId, scope, 'COALESCE(s.branch_id, a.branch_id)', remParams);
            remScopeSql += (0, userScope_1.buildCourseDirectScopeCondition)(scope, 'a.course_id', remParams);
            remScopeSql += (0, userScope_1.buildBatchScopeCondition)(scope, 'COALESCE(a.batch_id, s.batch_id)', remParams, {
                courseColumnExpr: 'a.course_id',
            });
            if (sendToAllOverdue && !scope.isBranchRestricted && !scope.isCourseRestricted && !scope.isBatchRestricted) {
                const autoRes = await (0, exports.runDailyAutoFeeRemindersJob)(instituteId);
                res.json({
                    success: true,
                    sent: autoRes.sent,
                    failed: autoRes.failed,
                    message: `Processed ${autoRes.checked} due installment(s): ${autoRes.sent} reminder(s) sent, ${autoRes.failed} failed.`,
                });
                return;
            }
            const targetsRes = await db_1.default.query(`SELECT a.id AS application_id, s.id AS student_id,
                COALESCE(s.name, a.student_name) AS student_name,
                COALESCE(NULLIF(s.email, ''), NULLIF(ap.email, ''), NULLIF(s.guardian_email, '')) AS email,
                c.name AS course_name, inst.name AS institute_name
         FROM public.applications a
         JOIN public.institutes inst ON inst.id = a.institute_id
         LEFT JOIN public.students s ON s.application_id = a.id
         LEFT JOIN public.applicants ap ON ap.id = a.applicant_id
         LEFT JOIN public.courses c ON c.id = a.course_id
         WHERE a.institute_id = $1::uuid ${remScopeSql}
           AND (
             (COALESCE(array_length($2::uuid[], 1), 0) > 0 AND a.id = ANY($2::uuid[]))
             OR (COALESCE(array_length($3::uuid[], 1), 0) > 0 AND s.id = ANY($3::uuid[]))
           )`, remParams);
            let sent = 0;
            let failed = 0;
            for (const target of targetsRes.rows) {
                const feeSum = await (0, feeLedgerHelper_1.getApplicationFeeSummary)(db_1.default, instituteId, target.application_id);
                const dueAmount = feeSum?.balance_due ?? 0;
                if (dueAmount <= 0.01)
                    continue;
                if (!target.email) {
                    failed += 1;
                    await db_1.default.query(`INSERT INTO public.fee_reminder_logs (
               institute_id, student_id, application_id, channel, recipient, subject, message, status, triggered_by
             ) VALUES ($1::uuid, $2::uuid, $3::uuid, 'email', 'No email on file', 'Fee Reminder', 'Student email missing', 'skipped', 'manual')`, [instituteId, target.student_id, target.application_id]);
                    continue;
                }
                const subject = `Fee Payment Reminder — ${target.course_name || 'Course Fees'}`;
                const bodyText = customMessage ||
                    `Dear ${target.student_name},\n\nYour pending fee balance for ${target.course_name || 'your course'} at ${target.institute_name} is ₹${dueAmount.toLocaleString('en-IN')}.\nPlease settle the payment via the Student Portal or institute desk.\n\nRegards,\n${target.institute_name}`;
                const bodyHtml = `<div style="font-family:Arial,sans-serif;padding:20px;border:1px solid #e2e8f0;border-radius:8px;max-width:600px;"><h2 style="margin:0 0 12px;">Fee Payment Reminder</h2><p>Dear <strong>${target.student_name}</strong>,</p><p>${customMessage ? customMessage.replace(/\n/g, '<br/>') : `This is a reminder that your outstanding fee balance for <strong>${target.course_name || 'your course'}</strong> is <strong>₹${dueAmount.toLocaleString('en-IN')}</strong>.`}</p><p>Regards,<br/><strong>${target.institute_name}</strong></p></div>`;
                try {
                    await (0, smtpSettingsService_1.sendInstituteEmail)(instituteId, target.email, subject, { text: bodyText, html: bodyHtml });
                    await db_1.default.query(`INSERT INTO public.fee_reminder_logs (
               institute_id, student_id, application_id, channel, recipient, subject, message, status, triggered_by
             ) VALUES ($1::uuid, $2::uuid, $3::uuid, 'email', $4, $5, $6, 'sent', 'manual')`, [instituteId, target.student_id, target.application_id, target.email, subject, bodyText]);
                    sent += 1;
                }
                catch (sendErr) {
                    failed += 1;
                    await db_1.default.query(`INSERT INTO public.fee_reminder_logs (
               institute_id, student_id, application_id, channel, recipient, subject, message, status, triggered_by
             ) VALUES ($1::uuid, $2::uuid, $3::uuid, 'email', $4, $5, $6, 'failed', 'manual')`, [
                        instituteId,
                        target.student_id,
                        target.application_id,
                        target.email,
                        subject,
                        sendErr instanceof Error ? sendErr.message : 'SMTP send error',
                    ]);
                }
            }
            res.json({
                success: true,
                sent,
                failed,
                message: `Reminders processed: ${sent} sent, ${failed} failed/skipped.`,
            });
        }
        catch (err) {
            logger.error({ err, instituteId }, 'Failed to send fee reminders');
            res.status(500).json({ success: false, message: 'Failed to send fee reminders' });
        }
    },
    listReminderLogs: async (req, res) => {
        const { instituteId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            const logParams = [instituteId];
            let logScopeSql = await (0, userScope_1.buildBranchScopeCondition)(db_1.default, instituteId, scope, 'COALESCE(a.branch_id, s.branch_id)', logParams);
            logScopeSql += (0, userScope_1.buildCourseDirectScopeCondition)(scope, 'a.course_id', logParams);
            logScopeSql += (0, userScope_1.buildBatchScopeCondition)(scope, 'COALESCE(a.batch_id, s.batch_id)', logParams, {
                courseColumnExpr: 'a.course_id',
            });
            const logsRes = await db_1.default.query(`SELECT l.*, COALESCE(s.name, a.student_name) AS student_name, c.name AS course_name
         FROM public.fee_reminder_logs l
         LEFT JOIN public.students s ON s.id = l.student_id
         LEFT JOIN public.applications a ON a.id = l.application_id
         LEFT JOIN public.courses c ON c.id = a.course_id
         WHERE l.institute_id = $1::uuid ${logScopeSql}
         ORDER BY l.sent_at DESC
         LIMIT 150`, logParams);
            res.json({ success: true, data: logsRes.rows });
        }
        catch (err) {
            logger.error({ err, instituteId }, 'Failed to fetch reminder logs');
            res.status(500).json({ success: false, message: 'Failed to retrieve reminder logs' });
        }
    },
    getCollectionReport: async (req, res) => {
        const { instituteId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        const scope = (0, userScope_1.getUserScope)(req);
        const dateFrom = String(req.query.date_from || '').trim() || new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10);
        const dateTo = String(req.query.date_to || '').trim() || new Date().toISOString().slice(0, 10);
        const requestedBranchId = String(req.query.branch_id || '').trim();
        const params = [instituteId, dateFrom, dateTo];
        let scopeSql = await (0, userScope_1.buildBranchScopeCondition)(db_1.default, instituteId, scope, 'COALESCE(a.branch_id, s.branch_id)', params);
        scopeSql += (0, userScope_1.buildCourseDirectScopeCondition)(scope, 'COALESCE(p.course_id, a.course_id)', params);
        scopeSql += (0, userScope_1.buildBatchScopeCondition)(scope, 'COALESCE(a.batch_id, s.batch_id)', params, {
            courseColumnExpr: 'COALESCE(p.course_id, a.course_id)',
        });
        if (requestedBranchId && uuidSchema.safeParse(requestedBranchId).success) {
            params.push(requestedBranchId);
            scopeSql += ` AND COALESCE(a.branch_id, s.branch_id) = $${params.length}::uuid`;
        }
        const refundParams = [instituteId, dateFrom, dateTo];
        let refundScopeSql = await (0, userScope_1.buildBranchScopeCondition)(db_1.default, instituteId, scope, 'COALESCE(a.branch_id, s.branch_id)', refundParams);
        refundScopeSql += (0, userScope_1.buildCourseDirectScopeCondition)(scope, 'a.course_id', refundParams);
        refundScopeSql += (0, userScope_1.buildBatchScopeCondition)(scope, 'COALESCE(a.batch_id, s.batch_id)', refundParams, {
            courseColumnExpr: 'a.course_id',
        });
        if (requestedBranchId && uuidSchema.safeParse(requestedBranchId).success) {
            refundParams.push(requestedBranchId);
            refundScopeSql += ` AND COALESCE(a.branch_id, s.branch_id) = $${refundParams.length}::uuid`;
        }
        try {
            const dailyRes = await db_1.default.query(`SELECT TO_CHAR(COALESCE(p.paid_at, p.created_at::date), 'YYYY-MM-DD') AS day,
                COUNT(*)::int AS transactions,
                COALESCE(SUM(p.amount), 0)::numeric AS total_collected,
                COALESCE(SUM(CASE WHEN LOWER(COALESCE(p.method, '')) = 'cash' THEN p.amount ELSE 0 END), 0)::numeric AS cash_amount,
                COALESCE(SUM(CASE WHEN LOWER(COALESCE(p.method, '')) = 'upi' THEN p.amount ELSE 0 END), 0)::numeric AS upi_amount,
                COALESCE(SUM(CASE WHEN LOWER(COALESCE(p.method, '')) IN ('razorpay', 'card', 'online') THEN p.amount ELSE 0 END), 0)::numeric AS online_amount,
                COALESCE(SUM(CASE WHEN LOWER(COALESCE(p.method, '')) IN ('bank_transfer', 'cheque', 'other') THEN p.amount ELSE 0 END), 0)::numeric AS bank_cheque_amount
         FROM public.payments p
         LEFT JOIN public.applications a ON a.id = p.application_id
         LEFT JOIN public.students s ON s.id = COALESCE(p.student_id, (SELECT st.id FROM public.students st WHERE st.application_id = a.id LIMIT 1))
         WHERE p.institute_id = $1::uuid
           AND p.cancelled_at IS NULL
           AND LOWER(p.status) IN ('paid', 'captured', 'succeeded', 'completed', 'partially_refunded', 'refunded')
           AND COALESCE(p.paid_at, p.created_at::date) BETWEEN $2::date AND $3::date
           ${scopeSql}
         GROUP BY COALESCE(p.paid_at, p.created_at::date)
         ORDER BY day DESC`, params);
            const monthlyParams = [instituteId];
            let monthlyScopeSql = await (0, userScope_1.buildBranchScopeCondition)(db_1.default, instituteId, scope, 'COALESCE(a.branch_id, s.branch_id)', monthlyParams);
            monthlyScopeSql += (0, userScope_1.buildCourseDirectScopeCondition)(scope, 'COALESCE(p.course_id, a.course_id)', monthlyParams);
            monthlyScopeSql += (0, userScope_1.buildBatchScopeCondition)(scope, 'COALESCE(a.batch_id, s.batch_id)', monthlyParams, {
                courseColumnExpr: 'COALESCE(p.course_id, a.course_id)',
            });
            if (requestedBranchId && uuidSchema.safeParse(requestedBranchId).success) {
                monthlyParams.push(requestedBranchId);
                monthlyScopeSql += ` AND COALESCE(a.branch_id, s.branch_id) = $${monthlyParams.length}::uuid`;
            }
            const monthlyRes = await db_1.default.query(`SELECT TO_CHAR(DATE_TRUNC('month', COALESCE(p.paid_at, p.created_at::date)), 'YYYY-MM') AS month_key,
                TO_CHAR(DATE_TRUNC('month', COALESCE(p.paid_at, p.created_at::date)), 'Mon YYYY') AS month_label,
                COUNT(*)::int AS transactions,
                COALESCE(SUM(p.amount), 0)::numeric AS gross_collected,
                COALESCE(SUM(CASE WHEN p.payment_category = 'advance' THEN p.amount ELSE 0 END), 0)::numeric AS advance_collected
         FROM public.payments p
         LEFT JOIN public.applications a ON a.id = p.application_id
         LEFT JOIN public.students s ON s.id = COALESCE(p.student_id, (SELECT st.id FROM public.students st WHERE st.application_id = a.id LIMIT 1))
         WHERE p.institute_id = $1::uuid
           AND p.cancelled_at IS NULL
           AND LOWER(p.status) IN ('paid', 'captured', 'succeeded', 'completed', 'partially_refunded', 'refunded')
           AND COALESCE(p.paid_at, p.created_at::date) >= DATE_TRUNC('month', CURRENT_DATE) - INTERVAL '11 months'
           ${monthlyScopeSql}
         GROUP BY DATE_TRUNC('month', COALESCE(p.paid_at, p.created_at::date))
         ORDER BY month_key DESC`, monthlyParams);
            const modeRes = await db_1.default.query(`SELECT LOWER(COALESCE(p.method, 'other')) AS method,
                COUNT(*)::int AS transactions,
                COALESCE(SUM(p.amount), 0)::numeric AS total_amount
         FROM public.payments p
         LEFT JOIN public.applications a ON a.id = p.application_id
         LEFT JOIN public.students s ON s.id = COALESCE(p.student_id, (SELECT st.id FROM public.students st WHERE st.application_id = a.id LIMIT 1))
         WHERE p.institute_id = $1::uuid
           AND p.cancelled_at IS NULL
           AND LOWER(p.status) IN ('paid', 'captured', 'succeeded', 'completed', 'partially_refunded', 'refunded')
           AND COALESCE(p.paid_at, p.created_at::date) BETWEEN $2::date AND $3::date
           ${scopeSql}
         GROUP BY LOWER(COALESCE(p.method, 'other'))
         ORDER BY total_amount DESC`, params);
            const refundRes = await db_1.default.query(`SELECT COALESCE(SUM(r.amount), 0)::text AS total_refunded
         FROM public.admission_refunds r
         LEFT JOIN public.applications a ON a.id = r.application_id
         LEFT JOIN public.students s ON s.application_id = a.id
         WHERE r.institute_id = $1::uuid AND r.status = 'processed'
           AND COALESCE(r.processed_at::date, r.created_at::date) BETWEEN $2::date AND $3::date
           ${refundScopeSql}`, refundParams);
            const staffRes = await db_1.default.query(`SELECT COALESCE(NULLIF(BTRIM(p.raw_response ->> 'received_by_name'), ''), 'Online / System') AS staff_name,
                LOWER(COALESCE(p.method, 'other')) AS method,
                COUNT(*)::int AS transactions,
                COALESCE(SUM(p.amount), 0)::numeric AS total_amount
         FROM public.payments p
         LEFT JOIN public.applications a ON a.id = p.application_id
         LEFT JOIN public.students s ON s.id = COALESCE(p.student_id, (SELECT st.id FROM public.students st WHERE st.application_id = a.id LIMIT 1))
         WHERE p.institute_id = $1::uuid
           AND p.cancelled_at IS NULL
           AND LOWER(p.status) IN ('paid', 'captured', 'succeeded', 'completed', 'partially_refunded', 'refunded')
           AND COALESCE(p.paid_at, p.created_at::date) BETWEEN $2::date AND $3::date
           ${scopeSql}
         GROUP BY COALESCE(NULLIF(BTRIM(p.raw_response ->> 'received_by_name'), ''), 'Online / System'), LOWER(COALESCE(p.method, 'other'))
         ORDER BY total_amount DESC`, params);
            const grossRange = (0, feeLedgerHelper_1.roundMoney)(dailyRes.rows.reduce((acc, r) => acc + Number(r.total_collected || 0), 0));
            const refundsRange = (0, feeLedgerHelper_1.roundMoney)(refundRes.rows[0]?.total_refunded ?? 0);
            res.json({
                success: true,
                data: {
                    range: { date_from: dateFrom, date_to: dateTo, gross_collected: grossRange, refunded: refundsRange, net_collected: (0, feeLedgerHelper_1.roundMoney)(Math.max(0, grossRange - refundsRange)) },
                    daily: dailyRes.rows,
                    monthly: monthlyRes.rows,
                    by_mode: modeRes.rows,
                    by_staff: staffRes.rows,
                },
            });
        }
        catch (err) {
            logger.error({ err, instituteId }, 'Failed to build fee collection report');
            res.status(500).json({ success: false, message: 'Failed to generate fee collection report' });
        }
    },
    getSummaryReport: async (req, res) => {
        const { instituteId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        const scope = (0, userScope_1.getUserScope)(req);
        const requestedBranchId = String(req.query.branch_id || '').trim();
        const params = [instituteId];
        let scopeSql = await (0, userScope_1.buildBranchScopeCondition)(db_1.default, instituteId, scope, 'COALESCE(a.branch_id, s.branch_id)', params);
        scopeSql += (0, userScope_1.buildCourseDirectScopeCondition)(scope, 'a.course_id', params);
        scopeSql += (0, userScope_1.buildBatchScopeCondition)(scope, 'COALESCE(a.batch_id, s.batch_id)', params, {
            courseColumnExpr: 'a.course_id',
        });
        if (requestedBranchId && uuidSchema.safeParse(requestedBranchId).success) {
            params.push(requestedBranchId);
            scopeSql += ` AND COALESCE(a.branch_id, s.branch_id) = $${params.length}::uuid`;
        }
        try {
            const studentRowsRes = await db_1.default.query(`SELECT a.id AS application_id, s.id AS student_id, COALESCE(s.student_id, a.application_no) AS student_code,
                COALESCE(s.name, a.student_name) AS student_name,
                a.course_id, c.name AS course_name,
                COALESCE(s.batch_id, a.batch_id) AS batch_id, b.name AS batch_name, b.code AS batch_code,
                COALESCE(s.branch_id, a.branch_id) AS branch_id,
                COALESCE(br.name, 'Main / Unassigned') AS branch_name,
                br.code AS branch_code,
                CASE
                  WHEN EXISTS (SELECT 1 FROM public.student_fee_items sfi WHERE sfi.application_id = a.id)
                  THEN COALESCE((SELECT SUM(sfi.amount * (1 + COALESCE(sfi.tax_percent, 0) / 100)) FROM public.student_fee_items sfi WHERE sfi.application_id = a.id AND sfi.is_waived = false), 0)
                  ELSE COALESCE((SELECT SUM(fc.amount * (1 + COALESCE(fc.tax_percent, 0) / 100)) FROM public.fee_components fc WHERE fc.institute_id = a.institute_id AND fc.course_id = a.course_id AND (fc.branch_id IS NULL OR fc.branch_id = a.branch_id)), 0)
                END::text AS base_fee,
                COALESCE((SELECT SUM(fa.amount) FROM public.fee_adjustments fa WHERE fa.application_id = a.id AND fa.status = 'active' AND fa.adjustment_type IN ('discount', 'scholarship')), 0)::text AS discount_total,
                COALESCE((SELECT SUM(fa.amount) FROM public.fee_adjustments fa WHERE fa.application_id = a.id AND fa.status = 'active' AND fa.adjustment_type = 'waiver'), 0)::text AS waiver_total,
                COALESCE((SELECT SUM(fa.amount) FROM public.fee_adjustments fa WHERE fa.application_id = a.id AND fa.status = 'active' AND fa.adjustment_type IN ('late_fee', 'surcharge')), 0)::text AS late_fee_total,
                COALESCE((SELECT SUM(p.amount) FROM public.payments p WHERE p.application_id = a.id AND p.cancelled_at IS NULL AND LOWER(p.status) IN ('paid', 'captured', 'succeeded', 'completed', 'partially_refunded', 'refunded')), 0)::text AS gross_paid,
                COALESCE((SELECT SUM(r.amount) FROM public.admission_refunds r WHERE r.application_id = a.id AND r.status = 'processed'), 0)::text AS refunded_total
         FROM public.applications a
         LEFT JOIN public.students s ON s.application_id = a.id
         LEFT JOIN public.courses c ON c.id = a.course_id
         LEFT JOIN public.batches b ON b.id = COALESCE(s.batch_id, a.batch_id)
         LEFT JOIN public.branches br ON br.id = COALESCE(s.branch_id, a.branch_id)
         WHERE a.institute_id = $1::uuid
           AND LOWER(COALESCE(a.status, '')) NOT IN ('withdrawn', 'rejected')
           ${scopeSql}
         ORDER BY student_name ASC`, params);
            const studentWise = studentRowsRes.rows.map((r) => {
                const base = (0, feeLedgerHelper_1.roundMoney)(r.base_fee);
                const discount = (0, feeLedgerHelper_1.roundMoney)(r.discount_total);
                const waiver = (0, feeLedgerHelper_1.roundMoney)(r.waiver_total);
                const lateFee = (0, feeLedgerHelper_1.roundMoney)(r.late_fee_total);
                const netPayable = (0, feeLedgerHelper_1.roundMoney)(Math.max(0, base - discount - waiver + lateFee));
                const netPaid = (0, feeLedgerHelper_1.roundMoney)(Math.max(0, Number(r.gross_paid) - Number(r.refunded_total)));
                const balanceDue = (0, feeLedgerHelper_1.roundMoney)(Math.max(0, netPayable - netPaid));
                const advanceCredit = (0, feeLedgerHelper_1.roundMoney)(Math.max(0, netPaid - netPayable));
                const status = balanceDue <= 0.01 && netPayable > 0 ? 'paid' : netPaid > 0.01 ? 'partial' : 'unpaid';
                return {
                    application_id: r.application_id,
                    student_id: r.student_id,
                    student_code: r.student_code,
                    student_name: r.student_name,
                    course_id: r.course_id,
                    course_name: r.course_name || 'Unassigned',
                    batch_id: r.batch_id,
                    batch_name: r.batch_name || 'Unallocated',
                    batch_code: r.batch_code,
                    branch_id: r.branch_id,
                    branch_name: r.branch_name || 'Main / Unassigned',
                    branch_code: r.branch_code,
                    base_fee: base,
                    discount_total: discount,
                    waiver_total: waiver,
                    late_fee_total: lateFee,
                    net_payable: netPayable,
                    net_paid: netPaid,
                    refunded_total: (0, feeLedgerHelper_1.roundMoney)(r.refunded_total),
                    balance_due: balanceDue,
                    advance_credit: advanceCredit,
                    status,
                };
            });
            const batchMap = new Map();
            const branchMap = new Map();
            for (const st of studentWise) {
                const key = `${st.batch_id || 'none'}::${st.course_name}`;
                const existing = batchMap.get(key) || {
                    batch_id: st.batch_id,
                    batch_name: st.batch_name,
                    batch_code: st.batch_code,
                    course_name: st.course_name,
                    student_count: 0,
                    total_expected: 0,
                    total_discounts: 0,
                    total_late_fees: 0,
                    total_collected: 0,
                    total_refunded: 0,
                    total_outstanding: 0,
                };
                existing.student_count += 1;
                existing.total_expected = (0, feeLedgerHelper_1.roundMoney)(existing.total_expected + st.net_payable);
                existing.total_discounts = (0, feeLedgerHelper_1.roundMoney)(existing.total_discounts + st.discount_total + st.waiver_total);
                existing.total_late_fees = (0, feeLedgerHelper_1.roundMoney)(existing.total_late_fees + st.late_fee_total);
                existing.total_collected = (0, feeLedgerHelper_1.roundMoney)(existing.total_collected + st.net_paid);
                existing.total_refunded = (0, feeLedgerHelper_1.roundMoney)(existing.total_refunded + st.refunded_total);
                existing.total_outstanding = (0, feeLedgerHelper_1.roundMoney)(existing.total_outstanding + st.balance_due);
                batchMap.set(key, existing);
                const bKey = st.branch_id || 'unassigned';
                const bExisting = branchMap.get(bKey) || {
                    branch_id: st.branch_id,
                    branch_name: st.branch_name,
                    branch_code: st.branch_code,
                    student_count: 0,
                    total_expected: 0,
                    total_discounts: 0,
                    total_late_fees: 0,
                    total_collected: 0,
                    total_refunded: 0,
                    total_outstanding: 0,
                };
                bExisting.student_count += 1;
                bExisting.total_expected = (0, feeLedgerHelper_1.roundMoney)(bExisting.total_expected + st.net_payable);
                bExisting.total_discounts = (0, feeLedgerHelper_1.roundMoney)(bExisting.total_discounts + st.discount_total + st.waiver_total);
                bExisting.total_late_fees = (0, feeLedgerHelper_1.roundMoney)(bExisting.total_late_fees + st.late_fee_total);
                bExisting.total_collected = (0, feeLedgerHelper_1.roundMoney)(bExisting.total_collected + st.net_paid);
                bExisting.total_refunded = (0, feeLedgerHelper_1.roundMoney)(bExisting.total_refunded + st.refunded_total);
                bExisting.total_outstanding = (0, feeLedgerHelper_1.roundMoney)(bExisting.total_outstanding + st.balance_due);
                branchMap.set(bKey, bExisting);
            }
            const batchWise = Array.from(batchMap.values()).map((b) => ({
                ...b,
                collection_rate: b.total_expected > 0 ? Math.min(100, Math.round((b.total_collected / b.total_expected) * 1000) / 10) : 0,
            }));
            const branchWise = Array.from(branchMap.values()).map((b) => ({
                ...b,
                collection_rate: b.total_expected > 0 ? Math.min(100, Math.round((b.total_collected / b.total_expected) * 1000) / 10) : 0,
            }));
            res.json({ success: true, data: { student_wise: studentWise, batch_wise: batchWise, branch_wise: branchWise } });
        }
        catch (err) {
            logger.error({ err, instituteId }, 'Failed to build student/batch fee report');
            res.status(500).json({ success: false, message: 'Failed to retrieve student & batch fee reports' });
        }
    },
};
const reconcileSingleOnlinePendingPayment = async (dbClient, instituteId, row, options) => {
    const gateway = await (0, paymentGatewayService_1.getActiveInstituteRazorpay)(instituteId).catch(() => null);
    let resolvedStatus = 'pending';
    let capturedPaymentId = row.provider_payment_id;
    let capturedMethod = 'razorpay';
    let failureReason = 'Payment failed at gateway';
    if (gateway && (row.provider_order_id || row.provider_payment_id)) {
        const authHeader = `Basic ${Buffer.from(`${gateway.key_id}:${gateway.key_secret}`).toString('base64')}`;
        if (row.provider_order_id) {
            const resp = await fetch(`https://api.razorpay.com/v1/orders/${encodeURIComponent(row.provider_order_id)}/payments`, { headers: { Authorization: authHeader } }).catch(() => null);
            if (resp?.ok) {
                const payload = (await resp.json().catch(() => null));
                const items = Array.isArray(payload?.items) ? payload.items : [];
                const captured = items.find((item) => String(item.status || '').toLowerCase() === 'captured');
                if (captured?.id) {
                    resolvedStatus = 'paid';
                    capturedPaymentId = captured.id;
                    capturedMethod = captured.method || 'razorpay';
                }
                else if (items.length > 0 && items.every((item) => String(item.status || '').toLowerCase() === 'failed')) {
                    resolvedStatus = 'failed';
                    failureReason = items[0]?.error_description || 'Payment failed at Razorpay';
                }
            }
        }
        else if (row.provider_payment_id) {
            const resp = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(row.provider_payment_id)}`, { headers: { Authorization: authHeader } }).catch(() => null);
            if (resp?.ok) {
                const pay = (await resp.json().catch(() => null));
                const st = String(pay?.status || '').toLowerCase();
                if (st === 'captured') {
                    resolvedStatus = 'paid';
                    capturedPaymentId = pay?.id || row.provider_payment_id;
                    capturedMethod = pay?.method || 'razorpay';
                }
                else if (st === 'failed') {
                    resolvedStatus = 'failed';
                    failureReason = pay?.error_description || 'Payment failed at Razorpay';
                }
            }
        }
    }
    if (resolvedStatus === 'paid') {
        await dbClient.query(`UPDATE public.payments
       SET status = 'paid',
           provider_payment_id = COALESCE(provider_payment_id, $2),
           method = COALESCE(NULLIF($3, ''), method),
           paid_at = COALESCE(paid_at, CURRENT_DATE),
           raw_response = COALESCE(raw_response, '{}'::jsonb) || '{"reconciled_from_razorpay":true}'::jsonb,
           updated_at = NOW()
       WHERE id = $1::uuid`, [row.id, capturedPaymentId, capturedMethod]);
        if (row.application_id) {
            await (0, feeLedgerHelper_1.recalculateApplicationPaymentStatus)(dbClient, instituteId, row.application_id, {
                changedBy: options?.changedBy ?? null,
                reason: 'Online Razorpay payment confirmed via status check',
            });
            await (0, admissionService_1.ensureStudentCreatedFromApplication)(dbClient, instituteId, row.application_id);
        }
        return { status: 'paid', message: 'Payment confirmed as Paid from Razorpay.' };
    }
    if (resolvedStatus === 'failed' || options?.markExpiredIfUnpaid) {
        const reason = resolvedStatus === 'failed'
            ? failureReason
            : 'Expired after 24 hours without payment completion';
        await dbClient.query(`UPDATE public.payments
       SET status = 'failed',
           failure_reason = $2::text,
           raw_response = COALESCE(raw_response, '{}'::jsonb) || jsonb_build_object('expired_at', NOW()::text),
           updated_at = NOW()
       WHERE id = $1::uuid`, [row.id, reason]);
        if (row.application_id) {
            await (0, feeLedgerHelper_1.recalculateApplicationPaymentStatus)(dbClient, instituteId, row.application_id, {
                changedBy: options?.changedBy ?? null,
                reason,
            });
        }
        return {
            status: 'failed',
            message: resolvedStatus === 'failed' ? 'Payment marked Failed based on Razorpay status.' : 'Pending payment expired after 24 hours.',
        };
    }
    return { status: 'pending', message: 'Still awaiting payment confirmation from Razorpay.' };
};
exports.reconcileSingleOnlinePendingPayment = reconcileSingleOnlinePendingPayment;
const reconcileStaleOnlinePendingPayments = async (targetInstituteId) => {
    const params = [];
    let filterSql = '';
    if (targetInstituteId) {
        params.push(targetInstituteId);
        filterSql = ` AND p.institute_id = $1::uuid`;
    }
    const staleRes = await db_1.default.query(`SELECT p.id, p.institute_id, COALESCE(p.application_id, s.application_id) AS application_id,
            p.provider_order_id, p.provider_payment_id
     FROM public.payments p
     LEFT JOIN public.students s ON s.id = p.student_id AND s.institute_id = p.institute_id
     WHERE (LOWER(COALESCE(p.provider, '')) = 'razorpay' OR LOWER(COALESCE(p.method, '')) IN ('razorpay', 'online'))
       AND LOWER(p.status) IN ('pending', 'created')
       AND p.cancelled_at IS NULL
       AND p.created_at < NOW() - INTERVAL '24 hours'
       ${filterSql}
     LIMIT 100`, params);
    let markedPaid = 0;
    let markedFailed = 0;
    for (const row of staleRes.rows) {
        const client = await db_1.default.connect();
        try {
            await client.query('BEGIN');
            const res = await (0, exports.reconcileSingleOnlinePendingPayment)(client, row.institute_id, row, {
                markExpiredIfUnpaid: true,
            });
            await client.query('COMMIT');
            if (res.status === 'paid')
                markedPaid += 1;
            else if (res.status === 'failed')
                markedFailed += 1;
        }
        catch (err) {
            await client.query('ROLLBACK').catch(() => undefined);
            logger.warn({ err, paymentId: row.id }, 'Failed to reconcile stale online payment');
        }
        finally {
            client.release();
        }
    }
    return { checked: staleRes.rows.length, markedPaid, markedFailed };
};
exports.reconcileStaleOnlinePendingPayments = reconcileStaleOnlinePendingPayments;
exports.default = feeManagementService;
//# sourceMappingURL=feeManagementService.js.map