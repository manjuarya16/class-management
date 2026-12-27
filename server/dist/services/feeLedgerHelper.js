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
Object.defineProperty(exports, "__esModule", { value: true });
exports.createPaymentRecord = exports.derivePaymentStatusForMode = exports.normalizePaymentMode = exports.InvalidPaymentModeError = exports.ALLOWED_PAYMENT_MODES = exports.verifyIdempotentPaymentReplay = exports.validateApplicationPayableBalance = exports.recalculateApplicationPaymentStatus = exports.syncAdmissionStatus = exports.upsertStudentFeePlanAndInstallments = exports.getApplicationFeeSummary = exports.syncInstallmentAllocations = exports.allocateAmountsToInstallments = exports.generateNextReceiptNumber = exports.computeInstallmentDates = exports.addMonthsClamped = exports.formatDateIso = exports.roundMoney = void 0;
const instituteConfigHelper_1 = require("./instituteConfigHelper");
const userScope_1 = require("@src/utils/userScope");
const roundMoney = (val) => {
    const num = Number(val ?? 0);
    if (!Number.isFinite(num))
        return 0;
    return Math.round(num * 100) / 100;
};
exports.roundMoney = roundMoney;
const formatDateIso = (d) => {
    const yr = d.getFullYear();
    const mo = String(d.getMonth() + 1).padStart(2, '0');
    const dy = String(d.getDate()).padStart(2, '0');
    return `${yr}-${mo}-${dy}`;
};
exports.formatDateIso = formatDateIso;
const addMonthsClamped = (baseDate, monthsToAdd) => {
    const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate());
    const targetDay = d.getDate();
    d.setMonth(d.getMonth() + monthsToAdd);
    if (d.getDate() < targetDay) {
        d.setDate(0);
    }
    return d;
};
exports.addMonthsClamped = addMonthsClamped;
const computeInstallmentDates = (cadence, count, firstDueDateStr, intervalMonthsOverride) => {
    const safeCount = Math.max(1, Math.min(24, Math.floor(Number(count) || 1)));
    const start = firstDueDateStr && /^\d{4}-\d{2}-\d{2}$/.test(firstDueDateStr)
        ? new Date(`${firstDueDateStr}T00:00:00`)
        : new Date();
    const stepMonths = intervalMonthsOverride && intervalMonthsOverride > 0
        ? intervalMonthsOverride
        : cadence === 'quarterly'
            ? 3
            : cadence === 'half_yearly'
                ? 6
                : cadence === 'one_time'
                    ? 0
                    : 1;
    if (cadence === 'one_time') {
        return [(0, exports.formatDateIso)(start)];
    }
    const dates = [];
    for (let i = 0; i < safeCount; i += 1) {
        dates.push((0, exports.formatDateIso)((0, exports.addMonthsClamped)(start, i * stepMonths)));
    }
    return dates;
};
exports.computeInstallmentDates = computeInstallmentDates;
const generateNextReceiptNumber = async (dbClient, instituteId, prefixOverride) => {
    let rawPrefix = prefixOverride;
    if (!rawPrefix) {
        const config = await (0, instituteConfigHelper_1.getInstituteConfig)(dbClient, instituteId);
        rawPrefix = config.fee_settings.receipt_prefix;
    }
    const prefix = (0, instituteConfigHelper_1.normalizeCodePrefix)(rawPrefix, 'RCPT-');
    const yr = new Date().getFullYear();
    const fullPrefix = `${prefix}${yr}-`;
    const existing = await dbClient.query(`SELECT receipt_no
     FROM public.payments
     WHERE institute_id = $1::uuid
       AND receipt_no IS NOT NULL
       AND receipt_no LIKE $2::text`, [instituteId, `${fullPrefix}%`]);
    let maxSeq = 0;
    for (const row of existing.rows) {
        const suffix = row.receipt_no.slice(fullPrefix.length);
        const parsed = Number.parseInt(suffix, 10);
        if (Number.isFinite(parsed) && parsed > maxSeq) {
            maxSeq = parsed;
        }
    }
    return `${fullPrefix}${String(maxSeq + 1).padStart(4, '0')}`;
};
exports.generateNextReceiptNumber = generateNextReceiptNumber;
const allocateAmountsToInstallments = (totalAmount, count) => {
    const safeCount = Math.max(1, Math.floor(count));
    const roundedTotal = (0, exports.roundMoney)(Math.max(0, totalAmount));
    const base = Math.floor((roundedTotal / safeCount) * 100) / 100;
    const amounts = Array.from({ length: safeCount }, () => base);
    const diff = (0, exports.roundMoney)(roundedTotal - base * safeCount);
    amounts[0] = (0, exports.roundMoney)((amounts[0] ?? 0) + diff);
    return amounts;
};
exports.allocateAmountsToInstallments = allocateAmountsToInstallments;
const syncInstallmentAllocations = async (dbClient, instituteId, applicationId, netPaid) => {
    const res = await dbClient.query(`SELECT id, plan_id, installment_no, title, amount::text, paid_amount::text,
            TO_CHAR(due_date, 'YYYY-MM-DD') AS due_date, late_fee_applied::text,
            status, TO_CHAR(paid_at, 'YYYY-MM-DD') AS paid_at,
            reminder_sent_at::text
     FROM public.student_fee_installments
     WHERE institute_id = $1::uuid AND application_id = $2::uuid
     ORDER BY installment_no ASC, due_date ASC`, [instituteId, applicationId]);
    if (res.rowCount === 0)
        return [];
    let remainingPaid = Math.max(0, (0, exports.roundMoney)(netPaid));
    const todayIso = (0, exports.formatDateIso)(new Date());
    const updatedRows = [];
    for (const row of res.rows) {
        const instAmount = (0, exports.roundMoney)(row.amount);
        const allocated = Math.min(instAmount, (0, exports.roundMoney)(remainingPaid));
        remainingPaid = (0, exports.roundMoney)(remainingPaid - allocated);
        let nextStatus = 'pending';
        let nextPaidAt = row.paid_at;
        if (allocated >= instAmount - 0.005 && instAmount > 0) {
            nextStatus = 'paid';
            nextPaidAt = row.paid_at || todayIso;
        }
        else if (row.due_date < todayIso) {
            nextStatus = 'overdue';
            nextPaidAt = null;
        }
        else if (allocated > 0.005) {
            nextStatus = 'partial';
            nextPaidAt = null;
        }
        else {
            nextStatus = 'pending';
            nextPaidAt = null;
        }
        if (Math.abs((0, exports.roundMoney)(row.paid_amount) - allocated) > 0.005 ||
            row.status !== nextStatus ||
            row.paid_at !== nextPaidAt) {
            await dbClient.query(`UPDATE public.student_fee_installments
         SET paid_amount = $3::numeric,
             status = $4::varchar,
             paid_at = $5::date,
             updated_at = NOW()
         WHERE id = $1::uuid AND institute_id = $2::uuid`, [row.id, instituteId, allocated, nextStatus, nextPaidAt]);
        }
        updatedRows.push({
            id: row.id,
            plan_id: row.plan_id,
            installment_no: Number(row.installment_no),
            title: row.title,
            amount: instAmount,
            paid_amount: allocated,
            due_date: row.due_date,
            late_fee_applied: (0, exports.roundMoney)(row.late_fee_applied),
            status: nextStatus,
            paid_at: nextPaidAt,
            reminder_sent_at: row.reminder_sent_at,
        });
    }
    return updatedRows;
};
exports.syncInstallmentAllocations = syncInstallmentAllocations;
const getApplicationFeeSummary = async (dbClient, instituteId, applicationId) => {
    const appRes = await dbClient.query(`SELECT a.id, a.course_id, c.name AS course_name, a.branch_id,
            s.id AS student_id, a.answers,
            TO_CHAR(COALESCE(a.submitted_at, a.created_at), 'YYYY-MM-DD') AS submitted_at,
            TO_CHAR(a.created_at, 'YYYY-MM-DD') AS created_at
     FROM public.applications a
     LEFT JOIN public.courses c ON c.id = a.course_id
     LEFT JOIN public.students s ON s.application_id = a.id
     WHERE a.institute_id = $1::uuid AND a.id = $2::uuid
     LIMIT 1`, [instituteId, applicationId]);
    const appRow = appRes.rows[0];
    if (!appRow)
        return null;
    const ans = (appRow.answers && typeof appRow.answers === 'object' ? appRow.answers : {});
    // 1. Check student-specific fee overrides first; fall back to course fee_components
    const overrideRes = await dbClient.query(`SELECT id, fee_component_id, name, component_type, amount::text, tax_percent::text,
            TO_CHAR(due_date, 'YYYY-MM-DD') AS due_date, is_refundable, is_waived
     FROM public.student_fee_items
     WHERE institute_id = $1::uuid AND application_id = $2::uuid
     ORDER BY created_at ASC`, [instituteId, applicationId]);
    let items = [];
    if ((overrideRes.rowCount ?? 0) > 0) {
        items = overrideRes.rows.map((r) => {
            const amount = (0, exports.roundMoney)(r.amount);
            const taxPct = (0, exports.roundMoney)(r.tax_percent);
            const taxAmt = (0, exports.roundMoney)((amount * taxPct) / 100);
            return {
                id: r.id,
                fee_component_id: r.fee_component_id,
                name: r.name,
                component_type: r.component_type,
                amount,
                tax_percent: taxPct,
                tax_amount: taxAmt,
                total_amount: (0, exports.roundMoney)(amount + taxAmt),
                due_date: r.due_date,
                payable_on_apply: false,
                is_refundable: Boolean(r.is_refundable),
                is_waived: Boolean(r.is_waived),
                source: 'student_override',
            };
        });
    }
    else if (appRow.course_id) {
        const fcRes = await dbClient.query(`SELECT id, name, component_type, amount::text, tax_percent::text,
              TO_CHAR(due_date, 'YYYY-MM-DD') AS due_date,
              is_payable_on_apply, is_refundable
       FROM public.fee_components
       WHERE institute_id = $1::uuid AND course_id = $2::uuid
         AND (branch_id IS NULL OR branch_id = $3::uuid)
       ORDER BY sort_order ASC, name ASC`, [instituteId, appRow.course_id, appRow.branch_id]);
        items = fcRes.rows.map((r) => {
            const amount = (0, exports.roundMoney)(r.amount);
            const taxPct = (0, exports.roundMoney)(r.tax_percent);
            const taxAmt = (0, exports.roundMoney)((amount * taxPct) / 100);
            return {
                id: r.id,
                fee_component_id: r.id,
                name: r.name,
                component_type: r.component_type,
                amount,
                tax_percent: taxPct,
                tax_amount: taxAmt,
                total_amount: (0, exports.roundMoney)(amount + taxAmt),
                due_date: r.due_date,
                payable_on_apply: Boolean(r.is_payable_on_apply),
                is_refundable: Boolean(r.is_refundable),
                is_waived: false,
                source: 'course',
            };
        });
    }
    const grossFee = (0, exports.roundMoney)(items.reduce((acc, it) => acc + it.total_amount, 0));
    const waivedItemsTotal = (0, exports.roundMoney)(items.filter((it) => it.is_waived).reduce((acc, it) => acc + it.total_amount, 0));
    const baseFee = (0, exports.roundMoney)(Math.max(0, grossFee - waivedItemsTotal));
    const payableOnApplyTotal = (0, exports.roundMoney)(items.filter((it) => !it.is_waived && it.payable_on_apply).reduce((acc, it) => acc + it.total_amount, 0));
    // 2. Adjustments (discounts, scholarships, waivers, late fees, surcharges)
    const adjRes = await dbClient.query(`SELECT id, student_id, application_id, scheme_id, adjustment_type, title,
            calculation_mode, percentage_value::text, amount::text, reason, status,
            created_at::text
     FROM public.fee_adjustments
     WHERE institute_id = $1::uuid AND application_id = $2::uuid
     ORDER BY created_at DESC`, [instituteId, applicationId]);
    const adjustments = adjRes.rows.map((r) => ({
        id: r.id,
        student_id: r.student_id,
        application_id: r.application_id,
        scheme_id: r.scheme_id,
        adjustment_type: r.adjustment_type,
        title: r.title,
        calculation_mode: (r.calculation_mode === 'percentage' ? 'percentage' : 'fixed'),
        percentage_value: r.percentage_value !== null ? (0, exports.roundMoney)(r.percentage_value) : null,
        amount: (0, exports.roundMoney)(r.amount),
        reason: r.reason || '',
        status: (r.status === 'void' ? 'void' : 'active'),
        created_at: r.created_at,
    }));
    const activeAdjustments = adjustments.filter((a) => a.status === 'active');
    const discountTotal = (0, exports.roundMoney)(activeAdjustments
        .filter((a) => a.adjustment_type === 'discount' || a.adjustment_type === 'scholarship')
        .reduce((acc, a) => acc + a.amount, 0));
    const adjustmentWaiverTotal = (0, exports.roundMoney)(activeAdjustments.filter((a) => a.adjustment_type === 'waiver').reduce((acc, a) => acc + a.amount, 0));
    const waiverTotal = (0, exports.roundMoney)(waivedItemsTotal + adjustmentWaiverTotal);
    const lateFeeTotal = (0, exports.roundMoney)(activeAdjustments.filter((a) => a.adjustment_type === 'late_fee').reduce((acc, a) => acc + a.amount, 0));
    const surchargeTotal = (0, exports.roundMoney)(activeAdjustments.filter((a) => a.adjustment_type === 'surcharge').reduce((acc, a) => acc + a.amount, 0));
    const netPayable = (0, exports.roundMoney)(Math.max(0, baseFee - discountTotal - adjustmentWaiverTotal + lateFeeTotal + surchargeTotal));
    // 3. Payments & refunds
    const payRes = await dbClient.query(`SELECT id, receipt_no, fee_component_id, student_id, course_id, amount::text,
            currency, provider, method, provider_payment_id, payment_category, notes,
            status, TO_CHAR(paid_at, 'YYYY-MM-DD') AS paid_at, created_at::text,
            cancelled_at::text, cancellation_reason
     FROM public.payments
     WHERE institute_id = $1::uuid AND application_id = $2::uuid
     ORDER BY created_at DESC`, [instituteId, applicationId]);
    const payments = payRes.rows.map((p) => ({
        id: p.id,
        receipt_no: p.receipt_no,
        fee_component_id: p.fee_component_id,
        student_id: p.student_id,
        course_id: p.course_id,
        amount: (0, exports.roundMoney)(p.amount),
        currency: p.currency || 'INR',
        provider: p.provider || 'manual',
        method: p.method,
        provider_payment_id: p.provider_payment_id,
        payment_category: p.payment_category || 'fee',
        notes: p.notes || '',
        status: p.status,
        paid_at: p.paid_at,
        created_at: p.created_at,
        cancelled_at: p.cancelled_at,
        cancellation_reason: p.cancellation_reason,
    }));
    const validCollected = payments.filter((p) => !p.cancelled_at &&
        ['paid', 'captured', 'succeeded', 'completed', 'partially_refunded', 'refunded'].includes(String(p.status || '').toLowerCase()));
    const feePaidGross = (0, exports.roundMoney)(validCollected.filter((p) => p.payment_category !== 'advance').reduce((acc, p) => acc + p.amount, 0));
    const advancePaidTotal = (0, exports.roundMoney)(validCollected.filter((p) => p.payment_category === 'advance').reduce((acc, p) => acc + p.amount, 0));
    const grossPaid = (0, exports.roundMoney)(feePaidGross + advancePaidTotal);
    const refRes = await dbClient.query(`SELECT id, amount::text, mode, reason, manual_reference, provider_refund_id, status,
            TO_CHAR(COALESCE(processed_at, created_at), 'YYYY-MM-DD') AS processed_at
     FROM public.admission_refunds
     WHERE institute_id = $1::uuid AND application_id = $2::uuid
     ORDER BY created_at DESC`, [instituteId, applicationId]);
    const refunds = refRes.rows.map((r) => ({
        id: r.id,
        amount: (0, exports.roundMoney)(r.amount),
        method: r.mode,
        reason: r.reason,
        reference_no: r.provider_refund_id || r.manual_reference,
        status: r.status,
        refunded_at: r.processed_at,
    }));
    const refundedTotal = (0, exports.roundMoney)(refunds.filter((r) => String(r.status || '').toLowerCase() === 'processed').reduce((acc, r) => acc + r.amount, 0));
    const netPaid = (0, exports.roundMoney)(Math.max(0, grossPaid - refundedTotal));
    const balanceDue = (0, exports.roundMoney)(Math.max(0, netPayable - netPaid));
    const advanceCredit = (0, exports.roundMoney)(Math.max(0, netPaid - netPayable));
    // 4. Plan & Installments
    const planRes = await dbClient.query(`SELECT id, cadence, installment_count, TO_CHAR(first_due_date, 'YYYY-MM-DD') AS first_due_date
     FROM public.student_fee_plans
     WHERE institute_id = $1::uuid AND application_id = $2::uuid
     ORDER BY created_at DESC
     LIMIT 1`, [instituteId, applicationId]);
    const answerMode = String(ans.payment_mode || '').toLowerCase();
    const fallbackCadence = answerMode === 'installment' ? 'monthly' : 'one_time';
    const fallbackCount = Math.max(1, Number(ans.installment_count) || 1);
    const planRow = planRes.rows[0] ?? null;
    const cadence = planRow?.cadence || fallbackCadence;
    const installmentCount = planRow?.installment_count || fallbackCount;
    const firstDueDate = planRow?.first_due_date || appRow.submitted_at || appRow.created_at || (0, exports.formatDateIso)(new Date());
    const installments = await (0, exports.syncInstallmentAllocations)(dbClient, instituteId, applicationId, netPaid);
    const overdueInstallments = installments.filter((i) => i.status === 'overdue');
    const overdueAmount = (0, exports.roundMoney)(overdueInstallments.reduce((acc, i) => acc + Math.max(0, i.amount - i.paid_amount), 0));
    const paymentStatus = refundedTotal > 0.005 && netPaid <= 0.005
        ? 'refunded'
        : netPaid > 0.005 && balanceDue <= 0.005
            ? 'paid'
            : netPaid > 0.005
                ? 'partial'
                : 'pending';
    return {
        application_id: applicationId,
        student_id: appRow.student_id,
        course_id: appRow.course_id,
        course_name: appRow.course_name,
        branch_id: appRow.branch_id,
        cadence,
        installment_count: installmentCount,
        first_due_date: firstDueDate,
        plan_id: planRow?.id ?? null,
        items,
        adjustments,
        installments,
        payments,
        refunds,
        gross_fee: grossFee,
        base_fee: baseFee,
        payable_on_apply_total: payableOnApplyTotal,
        discount_total: discountTotal,
        waiver_total: waiverTotal,
        late_fee_total: lateFeeTotal,
        surcharge_total: surchargeTotal,
        net_payable: netPayable,
        fee_paid_gross: feePaidGross,
        advance_paid_total: advancePaidTotal,
        gross_paid: grossPaid,
        refunded_total: refundedTotal,
        net_paid: netPaid,
        balance_due: balanceDue,
        advance_credit: advanceCredit,
        overdue_amount: overdueAmount,
        overdue_count: overdueInstallments.length,
        next_due_date: installments.find((i) => (0, exports.roundMoney)(i.amount - i.paid_amount) > 0.01)?.due_date ?? null,
        payment_status: paymentStatus,
    };
};
exports.getApplicationFeeSummary = getApplicationFeeSummary;
const upsertStudentFeePlanAndInstallments = async (dbClient, instituteId, params) => {
    const summary = await (0, exports.getApplicationFeeSummary)(dbClient, instituteId, params.applicationId);
    if (!summary) {
        throw Object.assign(new Error('Application not found for fee plan'), { statusCode: 404 });
    }
    const effectiveStudentId = params.studentId ?? summary.student_id;
    const effectiveCourseId = params.courseId ?? summary.course_id;
    const customList = Array.isArray(params.customInstallments) && params.customInstallments.length > 0
        ? params.customInstallments
        : null;
    const count = customList
        ? customList.length
        : params.cadence === 'one_time'
            ? 1
            : Math.max(1, Math.min(24, Math.floor(Number(params.installmentCount) || 3)));
    const firstDueDate = customList?.[0]?.due_date ||
        (params.firstDueDate && /^\d{4}-\d{2}-\d{2}$/.test(params.firstDueDate)
            ? params.firstDueDate
            : (0, exports.formatDateIso)(new Date()));
    const existingPlan = await dbClient.query(`SELECT id FROM public.student_fee_plans
     WHERE institute_id = $1::uuid AND application_id = $2::uuid
     ORDER BY created_at DESC LIMIT 1`, [instituteId, params.applicationId]);
    let planId;
    if (existingPlan.rows[0]) {
        planId = existingPlan.rows[0].id;
        await dbClient.query(`UPDATE public.student_fee_plans
       SET student_id = COALESCE($3::uuid, student_id),
           course_id = COALESCE($4::uuid, course_id),
           cadence = $5::varchar,
           installment_count = $6::smallint,
           first_due_date = $7::date,
           base_fee = $8::numeric,
           discount_amount = $9::numeric,
           waiver_amount = $10::numeric,
           late_fee_amount = $11::numeric,
           notes = COALESCE($12::text, notes),
           updated_at = NOW()
       WHERE id = $1::uuid AND institute_id = $2::uuid`, [
            planId,
            instituteId,
            effectiveStudentId,
            effectiveCourseId,
            params.cadence,
            count,
            firstDueDate,
            summary.base_fee,
            summary.discount_total,
            summary.waiver_total,
            summary.late_fee_total,
            params.notes ?? null,
        ]);
        await dbClient.query(`DELETE FROM public.student_fee_installments WHERE plan_id = $1::uuid AND institute_id = $2::uuid`, [planId, instituteId]);
    }
    else {
        const inserted = await dbClient.query(`INSERT INTO public.student_fee_plans (
        institute_id, student_id, application_id, course_id, cadence,
        installment_count, first_due_date, base_fee, discount_amount,
        waiver_amount, late_fee_amount, notes
      ) VALUES (
        $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::varchar,
        $6::smallint, $7::date, $8::numeric, $9::numeric,
        $10::numeric, $11::numeric, $12::text
      ) RETURNING id`, [
            instituteId,
            effectiveStudentId,
            params.applicationId,
            effectiveCourseId,
            params.cadence,
            count,
            firstDueDate,
            summary.base_fee,
            summary.discount_total,
            summary.waiver_total,
            summary.late_fee_total,
            params.notes || '',
        ]);
        planId = inserted.rows[0].id;
    }
    if (customList) {
        for (let idx = 0; idx < customList.length; idx += 1) {
            const item = customList[idx];
            if (!item)
                continue;
            const title = item.title?.trim() || `Installment ${idx + 1} of ${customList.length}`;
            await dbClient.query(`INSERT INTO public.student_fee_installments (
          institute_id, plan_id, student_id, application_id,
          installment_no, title, amount, due_date, status
        ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::smallint, $6::varchar, $7::numeric, $8::date, 'pending')`, [
                instituteId,
                planId,
                effectiveStudentId,
                params.applicationId,
                idx + 1,
                title,
                (0, exports.roundMoney)(item.amount),
                item.due_date,
            ]);
        }
    }
    else {
        const instConfig = await (0, instituteConfigHelper_1.getInstituteConfig)(dbClient, instituteId);
        const freqItem = instConfig.fee_settings.installment_frequencies?.find((f) => f.code === params.cadence);
        const intervalOverride = freqItem && freqItem.interval_months > 0 ? freqItem.interval_months : undefined;
        const cadenceLabel = freqItem?.label ||
            (params.cadence === 'quarterly'
                ? 'Quarterly'
                : params.cadence === 'half_yearly'
                    ? 'Half-Yearly'
                    : params.cadence === 'monthly'
                        ? 'Monthly'
                        : 'Full Payment');
        const firstPaid = (0, exports.roundMoney)(params.firstPaidAmount ?? 0);
        if (params.cadence !== 'one_time' &&
            firstPaid > 0 &&
            firstPaid < summary.net_payable - 0.01) {
            const balanceAfterFirst = (0, exports.roundMoney)(summary.net_payable - firstPaid);
            const balanceDates = (0, exports.computeInstallmentDates)(params.cadence, count + 1, firstDueDate, intervalOverride).slice(1);
            const balanceAmounts = (0, exports.allocateAmountsToInstallments)(balanceAfterFirst, count);
            await dbClient.query(`INSERT INTO public.student_fee_installments (
          institute_id, plan_id, student_id, application_id,
          installment_no, title, amount, due_date, status
        ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, 1, 'Initial Payment (At Admission)', $5::numeric, $6::date, 'pending')`, [instituteId, planId, effectiveStudentId, params.applicationId, firstPaid, firstDueDate]);
            for (let idx = 0; idx < count; idx += 1) {
                const title = `${cadenceLabel} Installment ${idx + 1} of ${count}`;
                await dbClient.query(`INSERT INTO public.student_fee_installments (
            institute_id, plan_id, student_id, application_id,
            installment_no, title, amount, due_date, status
          ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::smallint, $6::varchar, $7::numeric, $8::date, 'pending')`, [
                    instituteId,
                    planId,
                    effectiveStudentId,
                    params.applicationId,
                    idx + 2,
                    title,
                    balanceAmounts[idx],
                    balanceDates[idx] || firstDueDate,
                ]);
            }
        }
        else {
            const dates = (0, exports.computeInstallmentDates)(params.cadence, count, firstDueDate, intervalOverride);
            let amounts = (0, exports.allocateAmountsToInstallments)(summary.net_payable, count);
            if (effectiveCourseId && count > 1) {
                const courseCfgRes = await dbClient.query(`SELECT extra FROM public.courses WHERE id = $1::uuid AND institute_id = $2::uuid LIMIT 1`, [effectiveCourseId, instituteId]);
                const instCfg = (courseCfgRes.rows[0]?.extra?.installment_config || {});
                const planKey = `${params.cadence}::${count}`;
                const customPlan = instCfg.custom_amounts_by_plan?.[planKey];
                if (Array.isArray(customPlan) && customPlan.length === count) {
                    const cleanPlan = customPlan.map((v) => (0, exports.roundMoney)(v));
                    const customSum = (0, exports.roundMoney)(cleanPlan.reduce((acc, v) => acc + v, 0));
                    if (Math.abs(customSum - summary.net_payable) <= 1 && cleanPlan.every((v) => v >= 0)) {
                        amounts = cleanPlan;
                    }
                }
                else {
                    const downPay = (0, exports.roundMoney)(instCfg.down_payment_amount ?? 0);
                    if (downPay > 0 && downPay < summary.net_payable) {
                        const rest = (0, exports.allocateAmountsToInstallments)((0, exports.roundMoney)(summary.net_payable - downPay), count - 1);
                        amounts = [downPay, ...rest];
                    }
                }
            }
            for (let idx = 0; idx < count; idx += 1) {
                const title = count === 1 ? 'Full Course Fee' : `${cadenceLabel} Installment ${idx + 1} of ${count}`;
                await dbClient.query(`INSERT INTO public.student_fee_installments (
            institute_id, plan_id, student_id, application_id,
            installment_no, title, amount, due_date, status
          ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::smallint, $6::varchar, $7::numeric, $8::date, 'pending')`, [
                    instituteId,
                    planId,
                    effectiveStudentId,
                    params.applicationId,
                    idx + 1,
                    title,
                    amounts[idx],
                    dates[idx],
                ]);
            }
        }
    }
    const synced = await (0, exports.syncInstallmentAllocations)(dbClient, instituteId, params.applicationId, summary.net_paid);
    return { planId, installments: synced };
};
exports.upsertStudentFeePlanAndInstallments = upsertStudentFeePlanAndInstallments;
const syncAdmissionStatus = async (dbClient, instituteId, applicationId, options) => {
    const appRes = await dbClient.query(`SELECT status FROM public.applications WHERE id = $1::uuid AND institute_id = $2::uuid LIMIT 1`, [applicationId, instituteId]);
    if (!appRes.rowCount)
        return null;
    const currentStatus = String(appRes.rows[0]?.status || '').toLowerCase();
    if (currentStatus === 'rejected' || currentStatus === 'withdrawn') {
        return { previous_status: currentStatus, current_status: currentStatus, changed: false };
    }
    let paymentStatus = options?.paymentStatus;
    if (!paymentStatus) {
        const summary = await (0, exports.getApplicationFeeSummary)(dbClient, instituteId, applicationId);
        paymentStatus = summary?.payment_status ?? 'pending';
    }
    let nextStatus = null;
    let defaultReason = 'Status synced automatically';
    if (options?.trigger === 'review' && currentStatus === 'submitted') {
        nextStatus = 'under_review';
        defaultReason = 'Application review started';
    }
    else if (options?.trigger !== 'void' && currentStatus === 'approved' && paymentStatus === 'paid') {
        nextStatus = 'admitted';
        defaultReason = 'Admission confirmed automatically after full fee payment';
    }
    else if (options?.trigger !== 'void' && currentStatus === 'admitted' && paymentStatus === 'refunded') {
        nextStatus = 'approved';
        defaultReason = 'Admission reverted to Approved after full fee refund';
    }
    if (!nextStatus || nextStatus === currentStatus) {
        return { previous_status: currentStatus, current_status: currentStatus, changed: false };
    }
    await dbClient.query(`UPDATE public.applications SET status = $3 WHERE id = $1::uuid AND institute_id = $2::uuid`, [applicationId, instituteId, nextStatus]);
    await dbClient.query(`INSERT INTO public.application_status_history (
       institute_id, application_id, from_status, to_status, remarks, changed_by, visible_to_applicant, changed_at
     ) VALUES (
       $1::uuid, $2::uuid, $3, $4, $5,
       (SELECT id FROM public.staff_users WHERE id = $6::uuid LIMIT 1),
       true, CURRENT_DATE
     )`, [instituteId, applicationId, currentStatus, nextStatus, options?.reason || defaultReason, options?.changedBy ?? null]);
    if (nextStatus === 'admitted') {
        const { ensureStudentCreatedFromApplication } = await Promise.resolve().then(() => __importStar(require('@src/services/admissionService')));
        await ensureStudentCreatedFromApplication(dbClient, instituteId, applicationId);
    }
    return { previous_status: currentStatus, current_status: nextStatus, changed: true };
};
exports.syncAdmissionStatus = syncAdmissionStatus;
const recalculateApplicationPaymentStatus = async (dbClient, instituteId, applicationId, options) => {
    const summary = await (0, exports.getApplicationFeeSummary)(dbClient, instituteId, applicationId);
    if (!summary)
        return null;
    // Keep plan aggregate columns synced if a plan row exists
    if (summary.plan_id) {
        await dbClient.query(`UPDATE public.student_fee_plans
       SET base_fee = $3::numeric,
           discount_amount = $4::numeric,
           waiver_amount = $5::numeric,
           late_fee_amount = $6::numeric,
           updated_at = NOW()
       WHERE id = $1::uuid AND institute_id = $2::uuid`, [
            summary.plan_id,
            instituteId,
            summary.base_fee,
            summary.discount_total,
            summary.waiver_total,
            summary.late_fee_total,
        ]);
    }
    // Sync applications.answers metadata (paid_amount, payment_status, fee_due)
    const feeDue = summary.balance_due > 0.005;
    await dbClient.query(`UPDATE public.applications
     SET answers = jsonb_set(
           jsonb_set(
             jsonb_set(COALESCE(answers, '{}'::jsonb), '{paid_amount}', to_jsonb($3::numeric)),
             '{payment_status}', to_jsonb($4::text)
           ),
           '{fee_due}', to_jsonb($5::boolean)
         )
     WHERE institute_id = $1::uuid AND id = $2::uuid`, [instituteId, applicationId, summary.net_paid, summary.payment_status, feeDue]);
    // Also sync student's aggregate fee_status when linked
    if (summary.student_id) {
        const stuFeeStatus = summary.payment_status;
        await dbClient.query(`UPDATE public.students
       SET fee_status = $3::varchar, updated_at = NOW()
       WHERE id = $1::uuid AND institute_id = $2::uuid`, [summary.student_id, instituteId, stuFeeStatus]);
    }
    if (!options?.skipSyncAdmissionStatus) {
        await (0, exports.syncAdmissionStatus)(dbClient, instituteId, applicationId, {
            paymentStatus: summary.payment_status,
            trigger: options?.trigger ?? 'payment',
            changedBy: options?.changedBy ?? null,
            reason: options?.reason ?? null,
        });
    }
    return summary;
};
exports.recalculateApplicationPaymentStatus = recalculateApplicationPaymentStatus;
const validateApplicationPayableBalance = (summary, applicationStatus, amount, paymentCategory = 'fee') => {
    const normalizedStatus = String(applicationStatus || '').trim().toLowerCase();
    if (normalizedStatus === 'withdrawn' || normalizedStatus === 'rejected') {
        return {
            ok: false,
            status: 400,
            message: 'Cannot collect or record fee payments for a withdrawn or rejected admission.',
        };
    }
    if (!summary) {
        return {
            ok: false,
            status: 404,
            message: 'Fee ledger not found for this course enrollment.',
        };
    }
    const numericAmount = (0, exports.roundMoney)(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
        return { ok: false, status: 400, message: 'Payment amount must be greater than zero.' };
    }
    if (paymentCategory === 'advance') {
        return { ok: true };
    }
    const balanceDue = (0, exports.roundMoney)(summary.balance_due);
    if (balanceDue <= 0.005) {
        return {
            ok: false,
            status: 400,
            message: summary.net_payable > 0 || summary.net_paid > 0
                ? 'All fees for this course have already been paid in full. Duplicate fee or installment payments are not allowed.'
                : 'No fee balance is configured or pending for this course.',
        };
    }
    if (numericAmount > balanceDue + 0.005) {
        return {
            ok: false,
            status: 400,
            message: `Payment amount (₹${numericAmount.toFixed(2)}) exceeds the remaining balance due of ₹${balanceDue.toFixed(2)}.`,
        };
    }
    return { ok: true };
};
exports.validateApplicationPayableBalance = validateApplicationPayableBalance;
/**
 * Verifies an idempotency key lookup in public.payments:
 * enforces scope on the recorded payment first (403) and rejects mismatched
 * student, application, amount, method, or category payloads with 409.
 */
const verifyIdempotentPaymentReplay = async (dbClient, instituteId, idempotencyKey, scope, expected) => {
    const existingRes = await dbClient.query(`SELECT * FROM public.payments
     WHERE institute_id = $1::uuid AND idempotency_key = $2::varchar
     LIMIT 1`, [instituteId, idempotencyKey]);
    const existingPay = existingRes.rows[0];
    if (!existingPay) {
        return { found: false };
    }
    let canViewReplay = false;
    if (existingPay.application_id) {
        const appRes = await dbClient.query(`SELECT course_id, branch_id, batch_id
       FROM public.applications
       WHERE id = $1::uuid AND institute_id = $2::uuid
       LIMIT 1`, [existingPay.application_id, instituteId]);
        const replayApp = appRes.rows[0];
        if (replayApp) {
            canViewReplay = await (0, userScope_1.canAccessScopedRecord)(dbClient, instituteId, scope, replayApp.branch_id, replayApp.batch_id, { recordCourseId: replayApp.course_id });
        }
    }
    else {
        canViewReplay = await (0, userScope_1.canAccessScopedRecord)(dbClient, instituteId, scope, null, null, {
            recordCourseId: existingPay.course_id || null,
        });
    }
    if (!canViewReplay) {
        return {
            found: true,
            ok: false,
            status: 403,
            message: 'Permission denied: idempotency key belongs to a payment outside your assigned scope.',
        };
    }
    const matchesApplication = (existingPay.application_id || null) === expected.applicationId;
    let matchesStudent = true;
    if (expected.explicitStudentId) {
        if (existingPay.student_id) {
            matchesStudent = existingPay.student_id === expected.explicitStudentId;
        }
        else if (matchesApplication) {
            const stuAppRes = await dbClient.query(`SELECT application_id FROM public.students WHERE id = $1::uuid AND institute_id = $2::uuid LIMIT 1`, [expected.explicitStudentId, instituteId]);
            matchesStudent = stuAppRes.rows[0]?.application_id === existingPay.application_id;
        }
        else {
            matchesStudent = false;
        }
    }
    else if (expected.resolvedStudentId && existingPay.student_id) {
        matchesStudent = existingPay.student_id === expected.resolvedStudentId;
    }
    const matchesAmount = Math.abs(Number(existingPay.amount) - (0, exports.roundMoney)(expected.amount)) <= 0.005;
    const matchesMethod = String(existingPay.method || '').trim().toLowerCase() ===
        String(expected.method || '').trim().toLowerCase();
    const matchesCategory = !expected.paymentCategory ||
        String(existingPay.payment_category || 'fee').trim().toLowerCase() ===
            String(expected.paymentCategory).trim().toLowerCase();
    if (!matchesApplication || !matchesStudent || !matchesAmount || !matchesMethod || !matchesCategory) {
        return {
            found: true,
            ok: false,
            status: 409,
            message: 'Idempotency key conflict: this key was already used with a different student, application, amount, or method.',
        };
    }
    return { found: true, ok: true, payment: existingPay };
};
exports.verifyIdempotentPaymentReplay = verifyIdempotentPaymentReplay;
exports.ALLOWED_PAYMENT_MODES = [
    'cash',
    'cheque',
    'dd',
    'bank_transfer',
    'card',
    'pos',
    'upi',
    'razorpay',
    'online',
    'other',
];
class InvalidPaymentModeError extends Error {
    statusCode = 400;
    constructor(message) {
        super(message);
        this.name = 'InvalidPaymentModeError';
    }
}
exports.InvalidPaymentModeError = InvalidPaymentModeError;
const normalizePaymentMode = (rawMode, options) => {
    const cleaned = String(rawMode ?? '')
        .trim()
        .toLowerCase()
        .replace(/[\s/-]+/g, '_');
    const aliased = cleaned === 'card_pos' || cleaned === 'pos_card'
        ? 'pos'
        : cleaned === 'neft' || cleaned === 'rtgs' || cleaned === 'imps'
            ? 'bank_transfer'
            : cleaned === 'demand_draft'
                ? 'dd'
                : cleaned;
    if (exports.ALLOWED_PAYMENT_MODES.includes(aliased)) {
        return aliased;
    }
    if (options?.allowGatewayMethods && ['netbanking', 'wallet', 'emi', 'paylater', 'cardless_emi'].includes(aliased)) {
        return aliased;
    }
    throw new InvalidPaymentModeError(`Unsupported payment mode "${String(rawMode ?? '')}".`);
};
exports.normalizePaymentMode = normalizePaymentMode;
const derivePaymentStatusForMode = (mode, options) => {
    const normalized = mode.trim().toLowerCase();
    if (normalized === 'cheque' || normalized === 'dd') {
        return 'pending';
    }
    if (normalized === 'razorpay' || normalized === 'online') {
        return options?.gatewayVerified ? 'paid' : 'pending';
    }
    if (options?.awaitingProofReview) {
        return 'pending';
    }
    return 'paid';
};
exports.derivePaymentStatusForMode = derivePaymentStatusForMode;
/**
 * Shared payment creation helper. Normalizes & validates payment mode and
 * always derives payment status on the server (ignoring any client-sent status).
 */
const createPaymentRecord = async (dbClient, input) => {
    const normalizedMethod = (0, exports.normalizePaymentMode)(input.method, {
        allowGatewayMethods: Boolean(input.gatewayVerified),
    });
    const derivedStatus = (0, exports.derivePaymentStatusForMode)(normalizedMethod, {
        gatewayVerified: Boolean(input.gatewayVerified),
        awaitingProofReview: Boolean(input.awaitingProofReview),
    });
    const provider = input.provider ??
        (normalizedMethod === 'razorpay' || normalizedMethod === 'online' || input.gatewayVerified
            ? 'razorpay'
            : 'manual');
    const rawResponseJson = typeof input.rawResponse === 'string'
        ? input.rawResponse
        : input.rawResponse
            ? JSON.stringify(input.rawResponse)
            : null;
    const inserted = await dbClient.query(`INSERT INTO public.payments (
       institute_id, application_id, student_id, course_id, fee_component_id,
       amount, currency, provider, method, provider_order_id, provider_payment_id,
       payment_category, notes, receipt_no, raw_response, status, paid_at, idempotency_key
     ) VALUES (
       $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid,
       $6::numeric, $7::varchar, $8::varchar, $9::varchar, $10::varchar, NULLIF($11::text, ''),
       $12::varchar, $13::text, $14::varchar, $15::jsonb, $16::varchar,
       CASE
         WHEN $16 = 'paid' THEN COALESCE(NULLIF($17::text, '')::date, CURRENT_DATE)
         ELSE NULLIF($17::text, '')::date
       END,
       $18::varchar
     ) RETURNING *`, [
        input.instituteId,
        input.applicationId ?? null,
        input.studentId ?? null,
        input.courseId ?? null,
        input.feeComponentId ?? null,
        (0, exports.roundMoney)(input.amount),
        input.currency || 'INR',
        provider,
        normalizedMethod,
        input.providerOrderId ?? null,
        input.providerPaymentId ?? '',
        input.paymentCategory || 'fee',
        input.notes ?? '',
        input.receiptNo ?? null,
        rawResponseJson,
        derivedStatus,
        input.paidAt ?? '',
        input.idempotencyKey ?? null,
    ]);
    return {
        payment: inserted.rows[0],
        status: derivedStatus,
        method: normalizedMethod,
    };
};
exports.createPaymentRecord = createPaymentRecord;
//# sourceMappingURL=feeLedgerHelper.js.map