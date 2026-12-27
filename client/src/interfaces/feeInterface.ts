export type FeeAdjustmentPayload = {
  application_id?: string | null;
  adjustment_type: 'discount' | 'scholarship' | 'waiver' | 'late_fee' | 'surcharge';
  title: string;
  calculation_mode?: 'fixed' | 'percentage';
  amount?: number;
  percentage_value?: number;
  reason?: string;
};

export type StudentFeeOverrideItemInput = {
  id?: string | null;
  fee_component_id?: string | null;
  name: string;
  component_type: string;
  amount: number;
  tax_percent?: number;
  due_date?: string | null;
  is_refundable?: boolean;
  is_waived?: boolean;
};

export type StudentFeePlanPayload = {
  application_id: string;
  cadence: 'one_time' | 'monthly' | 'quarterly' | 'half_yearly' | 'custom';
  installment_count?: number;
  first_due_date?: string | null;
  notes?: string;
  custom_installments?: Array<{ title?: string; amount: number; due_date: string }>;
};

export type FeeLedgerRow = {
  id: string;
  receipt_no: string | null;
  application_id: string | null;
  student_id: string | null;
  course_id: string | null;
  student_name: string;
  student_code: string | null;
  application_no: string | null;
  course_name: string | null;
  batch_name: string | null;
  fee_component: string | null;
  amount: string | number;
  currency: string;
  provider: string;
  method: string | null;
  reference: string | null;
  source?: 'online' | 'offline';
  received_by_name?: string;
  remarks?: string;
  payment_category: string;
  notes: string;
  status: string;
  paid_at: string;
  created_at: string;
  cancelled_at: string | null;
  cancellation_reason: string | null;
  refunded_amount: string | number;
  net_paid?: string | number;
  balance_due?: string | number;
  next_due_date?: string | null;
};

export type FeeLedgerSummary = {
  total_collected: number;
  online_total?: number;
  offline_total?: number;
  pending_clearance_total?: number;
  advance_collected: number;
  refunded_total: number;
  cancelled_count: number;
  transaction_count: number;
};

export type FeeLedgerResponse = {
  success: boolean;
  data: FeeLedgerRow[];
  summary: FeeLedgerSummary;
};

export type OutstandingDueRow = {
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
  cadence: string;
  net_payable: number;
  net_paid: number;
  balance_due: number;
  overdue_amount: number;
  next_due_date: string | null;
  days_overdue: number;
  last_reminder_sent_at: string | null;
};

export type OutstandingDuesSummary = {
  total_due_students: number;
  total_outstanding: number;
  total_overdue: number;
  overdue_students_count: number;
};

export type OutstandingDuesResponse = {
  success: boolean;
  data: OutstandingDueRow[];
  summary: OutstandingDuesSummary;
};

export type FeeReminderLog = {
  id: string;
  student_id: string | null;
  application_id: string | null;
  student_name: string | null;
  course_name: string | null;
  channel: string;
  recipient: string;
  subject: string;
  message: string;
  status: string;
  triggered_by: string;
  sent_at: string;
};

export type FeeCollectPayload = {
  student_id?: string | null;
  application_id?: string | null;
  amount: number;
  method: string;
  reference?: string;
  fee_component_id?: string | null;
  payment_category?: 'fee' | 'advance' | 'late_fee';
  notes?: string;
  paid_at?: string;
  idempotency_key?: string | null;
};

export type FeeUpdatePaymentPayload = {
  amount?: number;
  method?: string;
  reference?: string;
  paid_at?: string;
  payment_category?: 'fee' | 'advance' | 'late_fee';
  notes?: string;
};

export type FeeClearancePayload = {
  action: 'clear' | 'bounce';
  notes?: string;
};

export type FeeSendRemindersPayload = {
  student_ids?: string[];
  application_ids?: string[];
  send_to_all_overdue?: boolean;
  custom_message?: string;
};

export type FeeCollectionReportData = {
  range: {
    date_from: string;
    date_to: string;
    gross_collected: number;
    refunded: number;
    net_collected: number;
  };
  daily: Array<{
    day: string;
    transactions: number;
    total_collected: string | number;
    cash_amount: string | number;
    upi_amount: string | number;
    online_amount: string | number;
    bank_cheque_amount: string | number;
  }>;
  monthly: Array<{
    month_key: string;
    month_label: string;
    transactions: number;
    gross_collected: string | number;
    advance_collected: string | number;
  }>;
  by_mode: Array<{
    method: string;
    transactions: number;
    total_amount: string | number;
  }>;
  by_staff?: Array<{
    staff_name: string;
    method: string;
    transactions: number;
    total_amount: string | number;
  }>;
};

export type FeeSummaryReportData = {
  student_wise: Array<{
    application_id: string;
    student_id: string | null;
    student_code: string | null;
    student_name: string;
    course_name: string;
    batch_name: string;
    branch_id?: string | null;
    branch_name?: string;
    base_fee: number;
    discount_total: number;
    waiver_total: number;
    late_fee_total: number;
    net_payable: number;
    net_paid: number;
    refunded_total: number;
    balance_due: number;
    advance_credit: number;
    status: string;
  }>;
  batch_wise: Array<{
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
    collection_rate: number;
  }>;
  branch_wise?: Array<{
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
    collection_rate: number;
  }>;
};

export type FeeStoreState = {
  ledger: FeeLedgerRow[];
  dues: OutstandingDueRow[];
  reminderLogs: FeeReminderLog[];
  loading: boolean;
  saving: boolean;
  error: string | null;
};
