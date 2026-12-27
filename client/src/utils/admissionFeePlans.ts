export type FeePlanCadence = string;
export type InstallmentCadenceOption = string;

export interface InstallmentFrequencyConfig {
  code: string;
  label: string;
  interval_months: number;
  enabled: boolean;
}

export const DEFAULT_INSTALLMENT_FREQUENCIES: InstallmentFrequencyConfig[] = [
  { code: 'monthly', label: 'Monthly', interval_months: 1, enabled: true },
  { code: 'quarterly', label: 'Quarterly (Every 3 Mo)', interval_months: 3, enabled: true },
  { code: 'half_yearly', label: 'Half-Yearly (Every 6 Mo)', interval_months: 6, enabled: true },
  { code: 'custom', label: 'Custom Schedule', interval_months: 0, enabled: true },
];

export interface CourseInstallmentConfig {
  allow_installments?: boolean;
  allowed_cadences?: string[];
  installment_counts_by_cadence?: Record<string, number[]>;
  custom_amounts_by_plan?: Record<string, number[]>;
  down_payment_amount?: number | null;
}

export const computeAutoInstallmentAmounts = (
  total: number,
  count: number,
  _payableOnApply = 0,
  fixedFirstAmount?: number | null,
): number[] => {
  const safeCount = Math.max(1, Math.floor(count));
  const roundedTotal = Math.round(Math.max(0, total) * 100) / 100;
  if (safeCount === 1) return [roundedTotal];

  const hasExplicitFirst = Boolean(
    fixedFirstAmount && fixedFirstAmount > 0 && fixedFirstAmount < roundedTotal,
  );
  const firstAmt = hasExplicitFirst
    ? Math.round(fixedFirstAmount! * 100) / 100
    : Math.round((roundedTotal / safeCount) * 100) / 100;

  const remaining = Math.max(0, Math.round((roundedTotal - firstAmt) * 100) / 100);
  const futureCount = safeCount - 1;
  const perFuture = Math.round((remaining / futureCount) * 100) / 100;

  const list: number[] = [firstAmt];
  let allocated = firstAmt;
  for (let i = 2; i <= safeCount; i += 1) {
    const val = i === safeCount ? Math.round((roundedTotal - allocated) * 100) / 100 : perFuture;
    allocated += val;
    list.push(val);
  }
  return list;
};

export interface FeePlanCourseInput {
  total_fees?: number | string | null;
  payable_on_apply_fees?: number | string | null;
  duration_value?: number | null;
  duration_unit?: string | null;
  extra?: {
    installment_config?: CourseInstallmentConfig;
    [key: string]: unknown;
  } | null;
}

export interface InstallmentScheduleItem {
  installmentNumber: number;
  amount: number;
  dueDate: string;
  title: string;
}

export interface PaymentPlanOption {
  type: 'one_time' | 'installment';
  cadence: FeePlanCadence;
  cadenceLabel?: string;
  installmentCount: number;
  title: string;
  badge: string;
  schedule: InstallmentScheduleItem[];
  totalAmount: number;
  dueNowAmount: number;
}

const formatIsoDate = (date: Date): string => {
  const yr = date.getFullYear();
  const mo = String(date.getMonth() + 1).padStart(2, '0');
  const dy = String(date.getDate()).padStart(2, '0');
  return `${yr}-${mo}-${dy}`;
};

export const getCourseDurationMonths = (
  durationValue?: number | null,
  durationUnit?: string | null,
): number => {
  const val = Math.max(0, Number(durationValue) || 0);
  if (val <= 0) return 6;
  const unit = (durationUnit || 'Months').toLowerCase();
  if (unit.startsWith('year')) return val * 12;
  if (unit.startsWith('week')) return val / 4.33;
  if (unit.startsWith('day')) return val / 30;
  return val;
};

export const getMaxInstallmentsForFrequency = (
  approxMonths: number,
  intervalMonths: number,
): number => {
  if (!intervalMonths || intervalMonths <= 0) return 24;
  return Math.floor(approxMonths / intervalMonths);
};

export const getMaxInstallmentsForCadence = (
  approxMonths: number,
  cadence: string,
): number => {
  if (cadence === 'quarterly') return Math.floor(approxMonths / 3);
  if (cadence === 'half_yearly') return Math.floor(approxMonths / 6);
  if (cadence === 'monthly') return Math.floor(approxMonths);
  return 24;
};

export const getDefaultCountsForFrequency = (
  approxMonths: number,
  intervalMonths: number,
): number[] => {
  if (!intervalMonths || intervalMonths <= 0) return [2, 3, 4];
  const maxForFreq = Math.floor(approxMonths / intervalMonths);
  if (maxForFreq < 2) return [];
  const preset = [2, 3, 4, 6, 9, 12, 18, 24].filter((n) => n <= maxForFreq);
  if (maxForFreq <= 6 && !preset.includes(maxForFreq) && maxForFreq >= 2) {
    preset.push(maxForFreq);
    preset.sort((a, b) => a - b);
  }
  return preset.length > 0 ? preset : [2];
};

export const getDefaultCountsForCadence = (
  approxMonths: number,
  cadence: string,
): number[] => {
  const interval =
    cadence === 'quarterly' ? 3 : cadence === 'half_yearly' ? 6 : cadence === 'custom' ? 0 : 1;
  return getDefaultCountsForFrequency(approxMonths, interval);
};

export const resolveInstitutionFrequencies = (
  configured?: InstallmentFrequencyConfig[] | null,
): InstallmentFrequencyConfig[] => {
  if (Array.isArray(configured)) {
    return configured.filter((f) => f && typeof f.code === 'string' && f.code.trim());
  }
  return DEFAULT_INSTALLMENT_FREQUENCIES;
};

export const getCourseInstallmentMeta = (
  course: FeePlanCourseInput | undefined,
  globalAllowInstallments = true,
  institutionFrequencies?: InstallmentFrequencyConfig[] | null,
): {
  allowInstallments: boolean;
  approxMonths: number;
  eligibleCadences: string[];
  eligibleFrequencies: InstallmentFrequencyConfig[];
  countsByCadence: Record<string, number[]>;
} => {
  const approxMonths = getCourseDurationMonths(course?.duration_value, course?.duration_unit);
  const cfg = course?.extra?.installment_config;
  const allFreqs = resolveInstitutionFrequencies(institutionFrequencies).filter((f) => f.enabled !== false);

  const durationFreqs = allFreqs.filter((f) =>
    f.interval_months <= 0 ? true : approxMonths >= f.interval_months * 2,
  );

  if (!globalAllowInstallments || cfg?.allow_installments === false) {
    return {
      allowInstallments: false,
      approxMonths,
      eligibleCadences: [],
      eligibleFrequencies: [],
      countsByCadence: {},
    };
  }

  const hasExplicitCourseCadences = cfg && Array.isArray(cfg.allowed_cadences);
  const eligibleFreqsRaw = hasExplicitCourseCadences
    ? durationFreqs.filter((f) => cfg!.allowed_cadences!.includes(f.code))
    : durationFreqs;

  const countsByCadence: Record<string, number[]> = {};
  for (const freq of eligibleFreqsRaw) {
    const rawCounts = cfg?.installment_counts_by_cadence?.[freq.code];
    const maxCap = freq.interval_months <= 0 ? 24 : Math.max(2, Math.floor(approxMonths / freq.interval_months));
    if (Array.isArray(rawCounts)) {
      countsByCadence[freq.code] = Array.from(
        new Set(rawCounts.map((n) => Math.floor(Number(n))).filter((n) => n >= 2 && n <= maxCap)),
      ).sort((a, b) => a - b);
    } else {
      countsByCadence[freq.code] = getDefaultCountsForFrequency(approxMonths, freq.interval_months);
    }
  }

  const nonEmptyFreqs = eligibleFreqsRaw.filter((f) => (countsByCadence[f.code] || []).length > 0);
  return {
    allowInstallments: nonEmptyFreqs.length > 0,
    approxMonths,
    eligibleCadences: nonEmptyFreqs.map((f) => f.code),
    eligibleFrequencies: nonEmptyFreqs,
    countsByCadence,
  };
};

export const buildInstallmentDueDates = (
  count: number,
  cadence: FeePlanCadence = 'monthly',
  firstDueDate?: string | null,
  intervalMonthsOverride?: number,
): string[] => {
  const start = firstDueDate && /^\d{4}-\d{2}-\d{2}$/.test(firstDueDate)
    ? new Date(`${firstDueDate}T00:00:00`)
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
  const dates: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const d = new Date(start.getFullYear(), start.getMonth() + i * stepMonths, start.getDate());
    dates.push(formatIsoDate(d));
  }
  return dates;
};

export const calculatePaymentPlans = (
  course: FeePlanCourseInput | undefined,
  cadence?: FeePlanCadence,
  firstDueDate?: string | null,
  globalAllowInstallments = true,
  institutionFrequencies?: InstallmentFrequencyConfig[] | null,
): PaymentPlanOption[] => {
  if (!course) return [];
  const total = Number(course.total_fees) || 0;
  if (total <= 0) return [];

  const plans: PaymentPlanOption[] = [];

  plans.push({
    type: 'one_time',
    cadence: 'one_time',
    cadenceLabel: 'One-Time',
    installmentCount: 1,
    title: 'One-Time Full Payment',
    badge: '100% Upfront',
    totalAmount: total,
    dueNowAmount: total,
    schedule: [
      {
        installmentNumber: 1,
        amount: total,
        dueDate: buildInstallmentDueDates(1, 'one_time', firstDueDate, 0)[0] || formatIsoDate(new Date()),
        title: 'Full Course Fee (100%)',
      },
    ],
  });

  const meta = getCourseInstallmentMeta(course, globalAllowInstallments, institutionFrequencies);
  if (!meta.allowInstallments || meta.eligibleFrequencies.length === 0) {
    return plans;
  }

  const activeFreq =
    (cadence && cadence !== 'one_time'
      ? meta.eligibleFrequencies.find((f) => f.code === cadence)
      : undefined) || meta.eligibleFrequencies[0]!;

  const counts = meta.countsByCadence[activeFreq.code] || [];
  if (counts.length === 0) return plans;

  const cfgDownPayment = Number(course.extra?.installment_config?.down_payment_amount || 0);
  const dueNowRaw = Number(course.payable_on_apply_fees) || 0;
  const stepMonths = activeFreq.interval_months > 0 ? activeFreq.interval_months : 1;

  for (const count of counts) {
    const customAmountsRaw =
      course.extra?.installment_config?.custom_amounts_by_plan?.[`${activeFreq.code}::${count}`];
    const hasValidCustom =
      Array.isArray(customAmountsRaw) &&
      customAmountsRaw.length === count &&
      customAmountsRaw.every((v) => Number.isFinite(Number(v)) && Number(v) >= 0) &&
      Math.abs(customAmountsRaw.reduce((acc, v) => acc + Number(v), 0) - total) <= 1;

    const amounts = hasValidCustom
      ? customAmountsRaw.map((v) => Math.round(Number(v) * 100) / 100)
      : computeAutoInstallmentAmounts(total, count, dueNowRaw, cfgDownPayment);

    const dueDates = buildInstallmentDueDates(count, activeFreq.code, firstDueDate, stepMonths);
    const schedule: InstallmentScheduleItem[] = amounts.map((amt, idx) => ({
      installmentNumber: idx + 1,
      amount: amt,
      dueDate: dueDates[idx] || formatIsoDate(new Date()),
      title:
        idx === 0
          ? '1st Installment (At Admission)'
          : `${activeFreq.label} Installment ${idx + 1} of ${count}`,
    }));

    plans.push({
      type: 'installment',
      cadence: activeFreq.code,
      cadenceLabel: activeFreq.label,
      installmentCount: count,
      title: `${count} ${activeFreq.label} Installments`,
      badge: `${activeFreq.label}`,
      schedule,
      totalAmount: total,
      dueNowAmount: amounts[0] ?? 0,
    });
  }

  return plans;
};

export const loadRazorpayCheckoutScript = (): Promise<boolean> => {
  return new Promise((resolve) => {
    if (typeof window !== 'undefined' && (window as unknown as { Razorpay?: unknown }).Razorpay) {
      resolve(true);
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    let timeout: number;
    const finish = (loaded: boolean) => {
      window.clearTimeout(timeout);
      script.onload = null;
      script.onerror = null;
      if (!loaded) script.remove();
      resolve(loaded);
    };
    timeout = window.setTimeout(() => finish(false), 15000);
    script.onload = () => finish(true);
    script.onerror = () => finish(false);
    document.body.appendChild(script);
  });
};
