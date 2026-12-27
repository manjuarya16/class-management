import type { Pool, PoolClient } from 'pg';

export type FeeDbClient = Pool | PoolClient;

export type InstallmentCadence = 'one_time' | 'monthly' | 'quarterly' | 'half_yearly' | 'custom' | string;

export type AllowedPaymentMode =
  | 'cash'
  | 'cheque'
  | 'dd'
  | 'bank_transfer'
  | 'card'
  | 'pos'
  | 'upi'
  | 'razorpay'
  | 'online'
  | 'other';

export interface FeeItemSummary {
  id: string;
  fee_component_id: string | null;
  name: string;
  component_type: string;
  amount: number;
  tax_percent: number;
  tax_amount: number;
  total_amount: number;
  due_date: string | null;
  payable_on_apply: boolean;
  is_refundable: boolean;
  is_waived: boolean;
  source: 'course' | 'student_override';
}

export interface FeeAdjustmentRow {
  id: string;
  student_id: string | null;
  application_id: string | null;
  scheme_id: string | null;
  adjustment_type: 'discount' | 'scholarship' | 'waiver' | 'late_fee' | 'surcharge';
  title: string;
  calculation_mode: 'fixed' | 'percentage';
  percentage_value: number | null;
  amount: number;
  reason: string;
  status: 'active' | 'void';
  created_at: string;
}

export interface FeeInstallmentRow {
  id: string;
  plan_id: string;
  installment_no: number;
  title: string;
  amount: number;
  paid_amount: number;
  due_date: string;
  late_fee_applied: number;
  status: 'pending' | 'partial' | 'paid' | 'overdue';
  paid_at: string | null;
  reminder_sent_at: string | null;
}

export interface FeePaymentRow {
  id: string;
  receipt_no: string | null;
  fee_component_id: string | null;
  student_id: string | null;
  course_id: string | null;
  amount: number;
  currency: string;
  provider: string;
  method: string | null;
  provider_payment_id: string | null;
  payment_category: string;
  notes: string;
  status: string;
  paid_at: string | null;
  created_at: string;
  cancelled_at: string | null;
  cancellation_reason: string | null;
}

export interface FeeRefundRow {
  id: string;
  amount: number;
  method: string;
  reason: string;
  reference_no: string | null;
  status: string;
  refunded_at: string;
}

export interface ApplicationFeeLedgerSummary {
  application_id: string;
  student_id: string | null;
  course_id: string | null;
  course_name: string | null;
  branch_id: string | null;
  cadence: InstallmentCadence;
  installment_count: number;
  first_due_date: string | null;
  plan_id: string | null;
  items: FeeItemSummary[];
  adjustments: FeeAdjustmentRow[];
  installments: FeeInstallmentRow[];
  payments: FeePaymentRow[];
  refunds: FeeRefundRow[];
  gross_fee: number;
  base_fee: number;
  payable_on_apply_total: number;
  discount_total: number;
  waiver_total: number;
  late_fee_total: number;
  surcharge_total: number;
  net_payable: number;
  fee_paid_gross: number;
  advance_paid_total: number;
  gross_paid: number;
  refunded_total: number;
  net_paid: number;
  balance_due: number;
  advance_credit: number;
  overdue_amount: number;
  overdue_count: number;
  next_due_date: string | null;
  payment_status: 'pending' | 'partial' | 'paid' | 'refunded';
}

export interface CustomInstallmentInput {
  title?: string | undefined;
  amount: number;
  due_date: string;
}

export type IdempotentReplayResult =
  | { found: false }
  | { found: true; ok: false; status: 403 | 409; message: string }
  | { found: true; ok: true; payment: Record<string, any> };

export interface CreatePaymentRecordInput {
  instituteId: string;
  applicationId?: string | null;
  studentId?: string | null;
  courseId?: string | null;
  feeComponentId?: string | null;
  amount: number;
  currency?: string;
  provider?: 'manual' | 'razorpay';
  method: unknown;
  providerOrderId?: string | null;
  providerPaymentId?: string | null;
  paymentCategory?: string;
  notes?: string;
  receiptNo?: string | null;
  rawResponse?: Record<string, unknown> | string | null;
  paidAt?: string | null;
  idempotencyKey?: string | null;
  gatewayVerified?: boolean;
  awaitingProofReview?: boolean;
}

export interface FeeSessionAuth {
  instituteId: string | null;
  staffId: string | null;
}

export interface PendingOnlinePaymentRow {
  id: string;
  application_id: string | null;
  provider_order_id: string | null;
  provider_payment_id: string | null;
}

export interface FeeSummaryBatchBucket {
  batch_id: string | null;
  batch_name: string;
  batch_code: string | null;
  course_name: string;
  student_count: number;
  total_expected: number;
  total_discounts: number;
  total_late_fees: number;
  total_collected: number;
  total_refunded: number;
  total_outstanding: number;
}

export interface FeeSummaryBranchBucket {
  branch_id: string | null;
  branch_name: string;
  branch_code: string | null;
  student_count: number;
  total_expected: number;
  total_discounts: number;
  total_late_fees: number;
  total_collected: number;
  total_refunded: number;
  total_outstanding: number;
}

export interface FeeRawApplicationContext {
  app: {
    id: string;
    course_id: string | null;
    course_name: string | null;
    branch_id: string | null;
    student_id: string | null;
    answers: Record<string, unknown> | null;
    submitted_at: string | null;
    created_at: string | null;
  };
  overrides: Array<{
    id: string;
    fee_component_id: string | null;
    name: string;
    component_type: string;
    amount: string;
    tax_percent: string;
    due_date: string | null;
    is_refundable: boolean;
    is_waived: boolean;
  }>;
  course_components: Array<{
    id: string;
    name: string;
    component_type: string;
    amount: string;
    tax_percent: string;
    due_date: string | null;
    is_payable_on_apply: boolean;
    is_refundable: boolean;
  }>;
  adjustments: Array<{
    id: string;
    student_id: string | null;
    application_id: string | null;
    scheme_id: string | null;
    adjustment_type: string;
    title: string;
    calculation_mode: string;
    percentage_value: string | null;
    amount: string;
    reason: string;
    status: string;
    created_at: string;
  }>;
  payments: Array<{
    id: string;
    receipt_no: string | null;
    fee_component_id: string | null;
    student_id: string | null;
    course_id: string | null;
    amount: string;
    currency: string;
    provider: string;
    method: string | null;
    provider_payment_id: string | null;
    payment_category: string;
    notes: string;
    status: string;
    paid_at: string | null;
    created_at: string;
    cancelled_at: string | null;
    cancellation_reason: string | null;
  }>;
  refunds: Array<{
    id: string;
    amount: string;
    mode: string;
    reason: string;
    manual_reference: string | null;
    provider_refund_id: string | null;
    status: string;
    processed_at: string;
  }>;
  plan: {
    id: string;
    cadence: string;
    installment_count: number;
    first_due_date: string | null;
  } | null;
}

export interface AutoDueInstallmentRow {
  installment_id: string;
  institute_id: string;
  institute_name: string;
  student_id: string | null;
  application_id: string;
  student_name: string;
  recipient_email: string | null;
  course_name: string | null;
  title: string;
  amount: string;
  paid_amount: string;
  due_date: string;
}

export interface ResolvedStudentAndApp {
  studentId: string | null;
  applicationId: string | null;
}

export interface StudentOverviewContext {
  primary_rec: {
    branch_id: string | null;
    batch_id: string | null;
    course_id: string | null;
  } | null;
  enrollment_rows: Array<{
    eff_branch_id: string | null;
    batch_id: string | null;
  }>;
  app_ids: string[];
}

export interface LockedApplicationRow {
  id: string;
  course_id: string | null;
  status: string;
  branch_id: string | null;
  batch_id: string | null;
  student_name: string | null;
  application_no: string | null;
}

export interface PaymentForUpdateRow {
  id: string;
  application_id: string | null;
  cancelled_at: string | null;
  amount: string;
}

export interface PaymentForClearanceRow {
  id: string;
  application_id: string | null;
  receipt_no: string | null;
  provider: string | null;
  status: string;
  method: string;
  amount: string;
  cancelled_at: string | null;
}

export interface PaymentForStatusCheckRow {
  id: string;
  application_id: string | null;
  provider: string | null;
  method: string | null;
  status: string;
  provider_order_id: string | null;
  provider_payment_id: string | null;
  cancelled_at: string | null;
}

export interface StaleOnlinePaymentRow {
  id: string;
  institute_id: string;
  application_id: string | null;
  provider_order_id: string | null;
  provider_payment_id: string | null;
}

export interface PaymentForCancelRow {
  id: string;
  application_id: string | null;
  student_id: string | null;
  receipt_no: string | null;
  status: string;
  cancelled_at: string | null;
  refunded: string;
  has_active_refund: boolean;
}

export interface LateFeeApplyResult {
  applied_count: number;
  touched_application_ids: string[];
}

export interface OutstandingDueSqlRow {
  application_id: string;
  application_no: string;
  student_id: string | null;
  student_code: string | null;
  student_name: string;
  email: string | null;
  phone: string | null;
  course_id: string | null;
  course_name: string | null;
  batch_id: string | null;
  batch_name: string | null;
  cadence: string | null;
  base_fee: string;
  discount_total: string;
  waiver_total: string;
  late_fee_total: string;
  net_paid: string;
  overdue_amount: string;
  next_due_date: string | null;
  last_reminder_sent_at: string | null;
}

export interface ReminderTargetRow {
  application_id: string;
  student_id: string | null;
  student_name: string;
  email: string | null;
  course_name: string | null;
  institute_name: string;
}

export interface CollectionReportSqlData {
  daily: Array<Record<string, unknown>>;
  monthly: Array<Record<string, unknown>>;
  by_mode: Array<Record<string, unknown>>;
  total_refunded: string;
  by_staff: Array<Record<string, unknown>>;
}

export interface FeeSummaryStudentSqlRow {
  application_id: string;
  student_id: string | null;
  student_code: string | null;
  student_name: string;
  course_id: string | null;
  course_name: string | null;
  batch_id: string | null;
  batch_name: string | null;
  batch_code: string | null;
  branch_id: string | null;
  branch_name: string | null;
  branch_code: string | null;
  base_fee: string;
  discount_total: string;
  waiver_total: string;
  late_fee_total: string;
  gross_paid: string;
  refunded_total: string;
}
