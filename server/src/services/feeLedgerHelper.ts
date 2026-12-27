import { getInstituteConfig, normalizeCodePrefix } from './instituteConfigHelper';
import { canAccessScopedRecord, type UserScope } from '@src/utils/userScope';
import type {
  AllowedPaymentMode,
  ApplicationFeeLedgerSummary,
  CreatePaymentRecordInput,
  CustomInstallmentInput,
  FeeAdjustmentRow,
  FeeDbClient,
  FeeInstallmentRow,
  FeeItemSummary,
  FeePaymentRow,
  FeeRawApplicationContext,
  FeeRefundRow,
  IdempotentReplayResult,
  InstallmentCadence,
} from '@src/interfaces/feeInterface';

export type {
  AllowedPaymentMode,
  ApplicationFeeLedgerSummary,
  CreatePaymentRecordInput,
  CustomInstallmentInput,
  FeeAdjustmentRow,
  FeeDbClient,
  FeeInstallmentRow,
  FeeItemSummary,
  FeePaymentRow,
  FeeRefundRow,
  IdempotentReplayResult,
  InstallmentCadence,
};

export const roundMoney = (val: unknown): number => {
  const num = Number(val ?? 0);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100) / 100;
};

export const formatDateIso = (d: Date): string => {
  const yr = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const dy = String(d.getDate()).padStart(2, '0');
  return `${yr}-${mo}-${dy}`;
};

export const addMonthsClamped = (baseDate: Date, monthsToAdd: number): Date => {
  const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate());
  const targetDay = d.getDate();
  d.setMonth(d.getMonth() + monthsToAdd);
  if (d.getDate() < targetDay) {
    d.setDate(0);
  }
  return d;
};

export const computeInstallmentDates = (
  cadence: InstallmentCadence,
  count: number,
  firstDueDateStr?: string | null,
  intervalMonthsOverride?: number,
): string[] => {
  const safeCount = Math.max(1, Math.min(24, Math.floor(Number(count) || 1)));
  const start =
    firstDueDateStr && /^\d{4}-\d{2}-\d{2}$/.test(firstDueDateStr)
      ? new Date(`${firstDueDateStr}T00:00:00`)
      : new Date();
  const stepMonths =
    intervalMonthsOverride && intervalMonthsOverride > 0
      ? intervalMonthsOverride
      : cadence === 'quarterly'
        ? 3
        : cadence === 'half_yearly'
          ? 6
          : cadence === 'one_time'
            ? 0
            : 1;

  if (cadence === 'one_time') {
    return [formatDateIso(start)];
  }
  const dates: string[] = [];
  for (let i = 0; i < safeCount; i += 1) {
    dates.push(formatDateIso(addMonthsClamped(start, i * stepMonths)));
  }
  return dates;
};

export const generateNextReceiptNumber = async (
  dbClient: FeeDbClient,
  instituteId: string,
  prefixOverride?: string,
): Promise<string> => {
  try {
    let rawPrefix = prefixOverride;
    if (!rawPrefix) {
      const config = await getInstituteConfig(dbClient, instituteId);
      rawPrefix = config.fee_settings.receipt_prefix;
    }
    const prefix = normalizeCodePrefix(rawPrefix, 'RCPT-');
    const yr = new Date().getFullYear();
    const fullPrefix = `${prefix}${yr}-`;

    const existing = await dbClient.query<{ receipt_no: string }>(
      `SELECT receipt_no FROM public.fn_fee_list_receipt_nos($1::uuid, $2::text)`,
      [instituteId, `${fullPrefix}%`],
    );

    let maxSeq = 0;
    for (const row of existing.rows) {
      const suffix = row.receipt_no.slice(fullPrefix.length);
      const parsed = Number.parseInt(suffix, 10);
      if (Number.isFinite(parsed) && parsed > maxSeq) {
        maxSeq = parsed;
      }
    }

    return `${fullPrefix}${String(maxSeq + 1).padStart(4, '0')}`;
  } catch (err) {
    throw err;
  }
};

export const allocateAmountsToInstallments = (
  totalAmount: number,
  count: number,
): number[] => {
  const safeCount = Math.max(1, Math.floor(count));
  const roundedTotal = roundMoney(Math.max(0, totalAmount));
  const base = Math.floor((roundedTotal / safeCount) * 100) / 100;
  const amounts = Array.from({ length: safeCount }, () => base);
  const diff = roundMoney(roundedTotal - base * safeCount);
  amounts[0] = roundMoney((amounts[0] ?? 0) + diff);
  return amounts;
};

export const syncInstallmentAllocations = async (
  dbClient: FeeDbClient,
  instituteId: string,
  applicationId: string,
  netPaid: number,
): Promise<FeeInstallmentRow[]> => {
  try {
    const todayIso = formatDateIso(new Date());
    const safeNetPaid = Math.max(0, roundMoney(netPaid));
    const res = await dbClient.query<{ rows_json: FeeInstallmentRow[] | null }>(
      `SELECT public.fn_fee_sync_installment_allocations($1::uuid, $2::uuid, $3::numeric, $4::date) AS rows_json`,
      [instituteId, applicationId, safeNetPaid, todayIso],
    );
    const rawRows = Array.isArray(res.rows[0]?.rows_json) ? res.rows[0].rows_json : [];
    return rawRows.map((row) => ({
      id: row.id,
      plan_id: row.plan_id,
      installment_no: Number(row.installment_no),
      title: row.title,
      amount: roundMoney(row.amount),
      paid_amount: roundMoney(row.paid_amount),
      due_date: row.due_date,
      late_fee_applied: roundMoney(row.late_fee_applied),
      status: row.status,
      paid_at: row.paid_at ?? null,
      reminder_sent_at: row.reminder_sent_at ?? null,
    }));
  } catch (err) {
    throw err;
  }
};

export const getApplicationFeeSummary = async (
  dbClient: FeeDbClient,
  instituteId: string,
  applicationId: string,
): Promise<ApplicationFeeLedgerSummary | null> => {
  try {
    const ctxRes = await dbClient.query<{ ctx: FeeRawApplicationContext | null }>(
      `SELECT public.fn_fee_get_application_raw_context($1::uuid, $2::uuid) AS ctx`,
      [instituteId, applicationId],
    );
    const ctx = ctxRes.rows[0]?.ctx;
    if (!ctx || !ctx.app) return null;

    const appRow = ctx.app;
    const ans = (appRow.answers && typeof appRow.answers === 'object' ? appRow.answers : {}) as Record<string, unknown>;

    // 1. Check student-specific fee overrides first; fall back to course fee_components
    const overrides = Array.isArray(ctx.overrides) ? ctx.overrides : [];
    const courseComponents = Array.isArray(ctx.course_components) ? ctx.course_components : [];

    let items: FeeItemSummary[] = [];
    if (overrides.length > 0) {
      items = overrides.map((r) => {
        const amount = roundMoney(r.amount);
        const taxPct = roundMoney(r.tax_percent);
        const taxAmt = roundMoney((amount * taxPct) / 100);
        return {
          id: r.id,
          fee_component_id: r.fee_component_id,
          name: r.name,
          component_type: r.component_type,
          amount,
          tax_percent: taxPct,
          tax_amount: taxAmt,
          total_amount: roundMoney(amount + taxAmt),
          due_date: r.due_date,
          payable_on_apply: false,
          is_refundable: Boolean(r.is_refundable),
          is_waived: Boolean(r.is_waived),
          source: 'student_override',
        };
      });
    } else if (appRow.course_id && courseComponents.length > 0) {
      items = courseComponents.map((r) => {
        const amount = roundMoney(r.amount);
        const taxPct = roundMoney(r.tax_percent);
        const taxAmt = roundMoney((amount * taxPct) / 100);
        return {
          id: r.id,
          fee_component_id: r.id,
          name: r.name,
          component_type: r.component_type,
          amount,
          tax_percent: taxPct,
          tax_amount: taxAmt,
          total_amount: roundMoney(amount + taxAmt),
          due_date: r.due_date,
          payable_on_apply: Boolean(r.is_payable_on_apply),
          is_refundable: Boolean(r.is_refundable),
          is_waived: false,
          source: 'course',
        };
      });
    }

    const grossFee = roundMoney(items.reduce((acc, it) => acc + it.total_amount, 0));
    const waivedItemsTotal = roundMoney(items.filter((it) => it.is_waived).reduce((acc, it) => acc + it.total_amount, 0));
    const baseFee = roundMoney(Math.max(0, grossFee - waivedItemsTotal));
    const payableOnApplyTotal = roundMoney(
      items.filter((it) => !it.is_waived && it.payable_on_apply).reduce((acc, it) => acc + it.total_amount, 0),
    );

    // 2. Adjustments (discounts, scholarships, waivers, late fees, surcharges)
    const rawAdjustments = Array.isArray(ctx.adjustments) ? ctx.adjustments : [];
    const adjustments: FeeAdjustmentRow[] = rawAdjustments.map((r) => ({
      id: r.id,
      student_id: r.student_id,
      application_id: r.application_id,
      scheme_id: r.scheme_id,
      adjustment_type: r.adjustment_type as FeeAdjustmentRow['adjustment_type'],
      title: r.title,
      calculation_mode: r.calculation_mode === 'percentage' ? 'percentage' : 'fixed',
      percentage_value: r.percentage_value !== null ? roundMoney(r.percentage_value) : null,
      amount: roundMoney(r.amount),
      reason: r.reason || '',
      status: r.status === 'void' ? 'void' : 'active',
      created_at: r.created_at,
    }));

    const activeAdjustments = adjustments.filter((a) => a.status === 'active');
    const discountTotal = roundMoney(
      activeAdjustments
        .filter((a) => a.adjustment_type === 'discount' || a.adjustment_type === 'scholarship')
        .reduce((acc, a) => acc + a.amount, 0),
    );
    const adjustmentWaiverTotal = roundMoney(
      activeAdjustments.filter((a) => a.adjustment_type === 'waiver').reduce((acc, a) => acc + a.amount, 0),
    );
    const waiverTotal = roundMoney(waivedItemsTotal + adjustmentWaiverTotal);
    const lateFeeTotal = roundMoney(
      activeAdjustments.filter((a) => a.adjustment_type === 'late_fee').reduce((acc, a) => acc + a.amount, 0),
    );
    const surchargeTotal = roundMoney(
      activeAdjustments.filter((a) => a.adjustment_type === 'surcharge').reduce((acc, a) => acc + a.amount, 0),
    );

    const netPayable = roundMoney(Math.max(0, baseFee - discountTotal - adjustmentWaiverTotal + lateFeeTotal + surchargeTotal));

    // 3. Payments & refunds
    const rawPayments = Array.isArray(ctx.payments) ? ctx.payments : [];
    const payments: FeePaymentRow[] = rawPayments.map((p) => ({
      id: p.id,
      receipt_no: p.receipt_no,
      fee_component_id: p.fee_component_id,
      student_id: p.student_id,
      course_id: p.course_id,
      amount: roundMoney(p.amount),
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

    const validCollected = payments.filter(
      (p) =>
        !p.cancelled_at &&
        ['paid', 'captured', 'succeeded', 'completed', 'partially_refunded', 'refunded'].includes(
          String(p.status || '').toLowerCase(),
        ),
    );

    const feePaidGross = roundMoney(
      validCollected.filter((p) => p.payment_category !== 'advance').reduce((acc, p) => acc + p.amount, 0),
    );
    const advancePaidTotal = roundMoney(
      validCollected.filter((p) => p.payment_category === 'advance').reduce((acc, p) => acc + p.amount, 0),
    );
    const grossPaid = roundMoney(feePaidGross + advancePaidTotal);

    const rawRefunds = Array.isArray(ctx.refunds) ? ctx.refunds : [];
    const refunds: FeeRefundRow[] = rawRefunds.map((r) => ({
      id: r.id,
      amount: roundMoney(r.amount),
      method: r.mode,
      reason: r.reason,
      reference_no: r.provider_refund_id || r.manual_reference,
      status: r.status,
      refunded_at: r.processed_at,
    }));

    const refundedTotal = roundMoney(
      refunds.filter((r) => String(r.status || '').toLowerCase() === 'processed').reduce((acc, r) => acc + r.amount, 0),
    );
    const netPaid = roundMoney(Math.max(0, grossPaid - refundedTotal));
    const balanceDue = roundMoney(Math.max(0, netPayable - netPaid));
    const advanceCredit = roundMoney(Math.max(0, netPaid - netPayable));

    // 4. Plan & Installments
    const answerMode = String(ans.payment_mode || '').toLowerCase();
    const fallbackCadence: InstallmentCadence =
      answerMode === 'installment' ? 'monthly' : 'one_time';
    const fallbackCount = Math.max(1, Number(ans.installment_count) || 1);

    const planRow = ctx.plan ?? null;
    const cadence = (planRow?.cadence as InstallmentCadence) || fallbackCadence;
    const installmentCount = planRow?.installment_count || fallbackCount;
    const firstDueDate = planRow?.first_due_date || appRow.submitted_at || appRow.created_at || formatDateIso(new Date());

    const installments = await syncInstallmentAllocations(dbClient, instituteId, applicationId, netPaid);
    const overdueInstallments = installments.filter((i) => i.status === 'overdue');
    const overdueAmount = roundMoney(
      overdueInstallments.reduce((acc, i) => acc + Math.max(0, i.amount - i.paid_amount), 0),
    );

    const paymentStatus: 'pending' | 'partial' | 'paid' | 'refunded' =
      refundedTotal > 0.005 && netPaid <= 0.005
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
      next_due_date:
        installments.find((i) => roundMoney(i.amount - i.paid_amount) > 0.01)?.due_date ?? null,
      payment_status: paymentStatus,
    };
  } catch (err) {
    throw err;
  }
};

export const upsertStudentFeePlanAndInstallments = async (
  dbClient: FeeDbClient,
  instituteId: string,
  params: {
    applicationId: string;
    studentId?: string | null;
    courseId?: string | null;
    cadence: InstallmentCadence;
    installmentCount?: number;
    firstDueDate?: string | null;
    firstPaidAmount?: number;
    notes?: string | undefined;
    customInstallments?: CustomInstallmentInput[] | undefined;
  },
): Promise<{ planId: string; installments: FeeInstallmentRow[] }> => {
  try {
    const summary = await getApplicationFeeSummary(dbClient, instituteId, params.applicationId);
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
    const firstDueDate =
      customList?.[0]?.due_date ||
      (params.firstDueDate && /^\d{4}-\d{2}-\d{2}$/.test(params.firstDueDate)
        ? params.firstDueDate
        : formatDateIso(new Date()));

    const installmentPayload: Array<{
      installment_no: number;
      title: string;
      amount: number;
      due_date: string;
    }> = [];

    if (customList) {
      for (let idx = 0; idx < customList.length; idx += 1) {
        const item = customList[idx];
        if (!item) continue;
        installmentPayload.push({
          installment_no: idx + 1,
          title: item.title?.trim() || `Installment ${idx + 1} of ${customList.length}`,
          amount: roundMoney(item.amount),
          due_date: item.due_date,
        });
      }
    } else {
      const instConfig = await getInstituteConfig(dbClient, instituteId);
      const freqItem = instConfig.fee_settings.installment_frequencies?.find(
        (f) => f.code === params.cadence,
      );
      const intervalOverride = freqItem && freqItem.interval_months > 0 ? freqItem.interval_months : undefined;
      const cadenceLabel =
        freqItem?.label ||
        (params.cadence === 'quarterly'
          ? 'Quarterly'
          : params.cadence === 'half_yearly'
            ? 'Half-Yearly'
            : params.cadence === 'monthly'
              ? 'Monthly'
              : 'Full Payment');

      const firstPaid = roundMoney(params.firstPaidAmount ?? 0);
      if (
        params.cadence !== 'one_time' &&
        firstPaid > 0 &&
        firstPaid < summary.net_payable - 0.01
      ) {
        const balanceAfterFirst = roundMoney(summary.net_payable - firstPaid);
        const balanceDates = computeInstallmentDates(
          params.cadence,
          count + 1,
          firstDueDate,
          intervalOverride,
        ).slice(1);
        const balanceAmounts = allocateAmountsToInstallments(balanceAfterFirst, count);

        installmentPayload.push({
          installment_no: 1,
          title: 'Initial Payment (At Admission)',
          amount: firstPaid,
          due_date: firstDueDate,
        });

        for (let idx = 0; idx < count; idx += 1) {
          installmentPayload.push({
            installment_no: idx + 2,
            title: `${cadenceLabel} Installment ${idx + 1} of ${count}`,
            amount: balanceAmounts[idx] ?? 0,
            due_date: balanceDates[idx] || firstDueDate,
          });
        }
      } else {
        const dates = computeInstallmentDates(params.cadence, count, firstDueDate, intervalOverride);

        let amounts = allocateAmountsToInstallments(summary.net_payable, count);
        if (effectiveCourseId && count > 1) {
          const courseCfgRes = await dbClient.query<{ extra: Record<string, unknown> | null }>(
            `SELECT public.fn_fee_get_course_extra($1::uuid, $2::uuid) AS extra`,
            [instituteId, effectiveCourseId],
          );
          const instCfg = (courseCfgRes.rows[0]?.extra?.installment_config || {}) as {
            custom_amounts_by_plan?: Record<string, number[]>;
            down_payment_amount?: number | null;
          };
          const planKey = `${params.cadence}::${count}`;
          const customPlan = instCfg.custom_amounts_by_plan?.[planKey];
          if (Array.isArray(customPlan) && customPlan.length === count) {
            const cleanPlan = customPlan.map((v) => roundMoney(v));
            const customSum = roundMoney(cleanPlan.reduce((acc, v) => acc + v, 0));
            if (Math.abs(customSum - summary.net_payable) <= 1 && cleanPlan.every((v) => v >= 0)) {
              amounts = cleanPlan;
            }
          } else {
            const downPay = roundMoney(instCfg.down_payment_amount ?? 0);
            if (downPay > 0 && downPay < summary.net_payable) {
              const rest = allocateAmountsToInstallments(roundMoney(summary.net_payable - downPay), count - 1);
              amounts = [downPay, ...rest];
            }
          }
        }
        for (let idx = 0; idx < count; idx += 1) {
          installmentPayload.push({
            installment_no: idx + 1,
            title: count === 1 ? 'Full Course Fee' : `${cadenceLabel} Installment ${idx + 1} of ${count}`,
            amount: amounts[idx] ?? 0,
            due_date: dates[idx] || firstDueDate,
          });
        }
      }
    }

    const planRes = await dbClient.query<{ plan_id: string }>(
      `SELECT public.fn_fee_upsert_plan_and_installments(
         $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::text,
         $6::int, $7::date, $8::numeric, $9::numeric,
         $10::numeric, $11::numeric, $12::text, $13::jsonb
       ) AS plan_id`,
      [
        instituteId,
        params.applicationId,
        effectiveStudentId ?? null,
        effectiveCourseId ?? null,
        params.cadence,
        count,
        firstDueDate,
        summary.base_fee,
        summary.discount_total,
        summary.waiver_total,
        summary.late_fee_total,
        params.notes ?? null,
        JSON.stringify(installmentPayload),
      ],
    );
    const planId = planRes.rows[0]!.plan_id;

    const synced = await syncInstallmentAllocations(dbClient, instituteId, params.applicationId, summary.net_paid);
    return { planId, installments: synced };
  } catch (err) {
    throw err;
  }
};

export const syncAdmissionStatus = async (
  dbClient: FeeDbClient,
  instituteId: string,
  applicationId: string,
  options?: {
    paymentStatus?: 'pending' | 'partial' | 'paid' | 'refunded';
    trigger?: 'submit' | 'review' | 'payment' | 'void' | 'refund' | 'manual';
    changedBy?: string | null;
    reason?: string | null;
  },
): Promise<{ previous_status: string; current_status: string; changed: boolean } | null> => {
  try {
    const appRes = await dbClient.query<{ status: string | null }>(
      `SELECT public.fn_fee_get_application_status($1::uuid, $2::uuid) AS status`,
      [instituteId, applicationId],
    );
    const rawStatus = appRes.rows[0]?.status;
    if (!rawStatus) return null;

    const currentStatus = String(rawStatus).toLowerCase();
    if (currentStatus === 'rejected' || currentStatus === 'withdrawn') {
      return { previous_status: currentStatus, current_status: currentStatus, changed: false };
    }

    let paymentStatus = options?.paymentStatus;
    if (!paymentStatus) {
      const summary = await getApplicationFeeSummary(dbClient, instituteId, applicationId);
      paymentStatus = summary?.payment_status ?? 'pending';
    }

    let nextStatus: string | null = null;
    let defaultReason = 'Status synced automatically';

    if (options?.trigger === 'review' && currentStatus === 'submitted') {
      nextStatus = 'under_review';
      defaultReason = 'Application review started';
    } else if (options?.trigger !== 'void' && currentStatus === 'approved' && paymentStatus === 'paid') {
      nextStatus = 'admitted';
      defaultReason = 'Admission confirmed automatically after full fee payment';
    } else if (options?.trigger !== 'void' && currentStatus === 'admitted' && paymentStatus === 'refunded') {
      nextStatus = 'approved';
      defaultReason = 'Admission reverted to Approved after full fee refund';
    }

    if (!nextStatus || nextStatus === currentStatus) {
      return { previous_status: currentStatus, current_status: currentStatus, changed: false };
    }

    await dbClient.query(
      `SELECT public.fn_fee_update_application_status_with_history($1::uuid, $2::uuid, $3::text, $4::text, $5::text, $6::uuid)`,
      [instituteId, applicationId, currentStatus, nextStatus, options?.reason || defaultReason, options?.changedBy ?? null],
    );

    if (nextStatus === 'admitted') {
      const { ensureStudentCreatedFromApplication } = await import('@src/services/admissionService');
      await ensureStudentCreatedFromApplication(dbClient as any, instituteId, applicationId);
    }

    return { previous_status: currentStatus, current_status: nextStatus, changed: true };
  } catch (err) {
    throw err;
  }
};

export const recalculateApplicationPaymentStatus = async (
  dbClient: FeeDbClient,
  instituteId: string,
  applicationId: string,
  options?: {
    changedBy?: string | null;
    reason?: string | null;
    trigger?: 'payment' | 'void' | 'refund';
    skipSyncAdmissionStatus?: boolean;
  },
): Promise<ApplicationFeeLedgerSummary | null> => {
  try {
    const summary = await getApplicationFeeSummary(dbClient, instituteId, applicationId);
    if (!summary) return null;

    const feeDue = summary.balance_due > 0.005;
    await dbClient.query(
      `SELECT public.fn_fee_sync_application_aggregates(
         $1::uuid, $2::uuid, $3::uuid, $4::uuid,
         $5::numeric, $6::numeric, $7::numeric, $8::numeric,
         $9::numeric, $10::text, $11::boolean
       )`,
      [
        instituteId,
        applicationId,
        summary.plan_id ?? null,
        summary.student_id ?? null,
        summary.base_fee,
        summary.discount_total,
        summary.waiver_total,
        summary.late_fee_total,
        summary.net_paid,
        summary.payment_status,
        feeDue,
      ],
    );

    if (!options?.skipSyncAdmissionStatus) {
      await syncAdmissionStatus(dbClient, instituteId, applicationId, {
        paymentStatus: summary.payment_status,
        trigger: options?.trigger ?? 'payment',
        changedBy: options?.changedBy ?? null,
        reason: options?.reason ?? null,
      });
    }

    return summary;
  } catch (err) {
    throw err;
  }
};

export const validateApplicationPayableBalance = (
  summary: ApplicationFeeLedgerSummary | null,
  applicationStatus: string | null | undefined,
  amount: number,
  paymentCategory: string = 'fee',
): { ok: true } | { ok: false; status: number; message: string } => {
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
  const numericAmount = roundMoney(amount);
  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    return { ok: false, status: 400, message: 'Payment amount must be greater than zero.' };
  }
  if (paymentCategory === 'advance') {
    return { ok: true };
  }
  const balanceDue = roundMoney(summary.balance_due);
  if (balanceDue <= 0.005) {
    return {
      ok: false,
      status: 400,
      message:
        summary.net_payable > 0 || summary.net_paid > 0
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

/**
 * Verifies an idempotency key lookup in public.payments:
 * enforces scope on the recorded payment first (403) and rejects mismatched
 * student, application, amount, method, or category payloads with 409.
 */
export const verifyIdempotentPaymentReplay = async (
  dbClient: FeeDbClient,
  instituteId: string,
  idempotencyKey: string,
  scope: UserScope,
  expected: {
    applicationId: string;
    explicitStudentId?: string | null;
    resolvedStudentId?: string | null;
    amount: number;
    method: string;
    paymentCategory?: string;
  },
): Promise<IdempotentReplayResult> => {
  try {
    const replayRes = await dbClient.query<{
      ctx: {
        payment: Record<string, any>;
        app: { course_id: string | null; branch_id: string | null; batch_id: string | null } | null;
        explicit_student_app_id: string | null;
      } | null;
    }>(
      `SELECT public.fn_fee_get_idempotent_replay_context($1::uuid, $2::text, $3::uuid) AS ctx`,
      [instituteId, idempotencyKey, expected.explicitStudentId ?? null],
    );
    const replayCtx = replayRes.rows[0]?.ctx;
    if (!replayCtx || !replayCtx.payment) {
      return { found: false };
    }
    const existingPay = replayCtx.payment;

    let canViewReplay = false;
    if (existingPay.application_id) {
      const replayApp = replayCtx.app;
      if (replayApp) {
        canViewReplay = await canAccessScopedRecord(
          dbClient,
          instituteId,
          scope,
          replayApp.branch_id,
          replayApp.batch_id,
          { recordCourseId: replayApp.course_id },
        );
      }
    } else {
      canViewReplay = await canAccessScopedRecord(dbClient, instituteId, scope, null, null, {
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
      } else if (matchesApplication) {
        matchesStudent = replayCtx.explicit_student_app_id === existingPay.application_id;
      } else {
        matchesStudent = false;
      }
    } else if (expected.resolvedStudentId && existingPay.student_id) {
      matchesStudent = existingPay.student_id === expected.resolvedStudentId;
    }

    const matchesAmount = Math.abs(Number(existingPay.amount) - roundMoney(expected.amount)) <= 0.005;
    const matchesMethod =
      String(existingPay.method || '').trim().toLowerCase() ===
      String(expected.method || '').trim().toLowerCase();
    const matchesCategory =
      !expected.paymentCategory ||
      String(existingPay.payment_category || 'fee').trim().toLowerCase() ===
        String(expected.paymentCategory).trim().toLowerCase();

    if (!matchesApplication || !matchesStudent || !matchesAmount || !matchesMethod || !matchesCategory) {
      return {
        found: true,
        ok: false,
        status: 409,
        message:
          'Idempotency key conflict: this key was already used with a different student, application, amount, or method.',
      };
    }

    return { found: true, ok: true, payment: existingPay };
  } catch (err) {
    throw err;
  }
};

export const ALLOWED_PAYMENT_MODES = [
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
] as const satisfies readonly AllowedPaymentMode[];

export class InvalidPaymentModeError extends Error {
  statusCode = 400;
  constructor(message: string) {
    super(message);
    this.name = 'InvalidPaymentModeError';
  }
}

export const normalizePaymentMode = (
  rawMode: unknown,
  options?: { allowGatewayMethods?: boolean },
): string => {
  const cleaned = String(rawMode ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s/-]+/g, '_');
  const aliased =
    cleaned === 'card_pos' || cleaned === 'pos_card'
      ? 'pos'
      : cleaned === 'neft' || cleaned === 'rtgs' || cleaned === 'imps'
        ? 'bank_transfer'
        : cleaned === 'demand_draft'
          ? 'dd'
          : cleaned;

  if ((ALLOWED_PAYMENT_MODES as readonly string[]).includes(aliased)) {
    return aliased;
  }
  if (options?.allowGatewayMethods && ['netbanking', 'wallet', 'emi', 'paylater', 'cardless_emi'].includes(aliased)) {
    return aliased;
  }
  throw new InvalidPaymentModeError(`Unsupported payment mode "${String(rawMode ?? '')}".`);
};

export const derivePaymentStatusForMode = (
  mode: string,
  options?: { gatewayVerified?: boolean; awaitingProofReview?: boolean },
): 'paid' | 'pending' => {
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

/**
 * Shared payment creation helper. Normalizes & validates payment mode and
 * always derives payment status on the server (ignoring any client-sent status).
 */
export const createPaymentRecord = async (
  dbClient: FeeDbClient,
  input: CreatePaymentRecordInput,
): Promise<{ payment: Record<string, any>; status: 'paid' | 'pending'; method: string }> => {
  try {
    const normalizedMethod = normalizePaymentMode(input.method, {
      allowGatewayMethods: Boolean(input.gatewayVerified),
    });
    const derivedStatus = derivePaymentStatusForMode(normalizedMethod, {
      gatewayVerified: Boolean(input.gatewayVerified),
      awaitingProofReview: Boolean(input.awaitingProofReview),
    });
    const provider =
      input.provider ??
      (normalizedMethod === 'razorpay' || normalizedMethod === 'online' || input.gatewayVerified
        ? 'razorpay'
        : 'manual');
    const rawResponseJson =
      typeof input.rawResponse === 'string'
        ? input.rawResponse
        : input.rawResponse
          ? JSON.stringify(input.rawResponse)
          : null;

    const inserted = await dbClient.query<{ payment: Record<string, any> }>(
      `SELECT public.fn_fee_insert_payment(
         $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid,
         $6::numeric, $7::text, $8::text, $9::text, $10::text, $11::text,
         $12::text, $13::text, $14::text, $15::jsonb, $16::text, $17::text, $18::text
       ) AS payment`,
      [
        input.instituteId,
        input.applicationId ?? null,
        input.studentId ?? null,
        input.courseId ?? null,
        input.feeComponentId ?? null,
        roundMoney(input.amount),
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
      ],
    );

    return {
      payment: inserted.rows[0]?.payment ?? {},
      status: derivedStatus,
      method: normalizedMethod,
    };
  } catch (err) {
    throw err;
  }
};
