import type { Pool, PoolClient } from 'pg';
import { type UserScope } from '@src/utils/userScope';
export type FeeDbClient = Pool | PoolClient;
export type InstallmentCadence = 'one_time' | 'monthly' | 'quarterly' | 'half_yearly' | 'custom' | string;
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
export declare const roundMoney: (val: unknown) => number;
export declare const formatDateIso: (d: Date) => string;
export declare const addMonthsClamped: (baseDate: Date, monthsToAdd: number) => Date;
export declare const computeInstallmentDates: (cadence: InstallmentCadence, count: number, firstDueDateStr?: string | null, intervalMonthsOverride?: number) => string[];
export declare const generateNextReceiptNumber: (dbClient: FeeDbClient, instituteId: string, prefixOverride?: string) => Promise<string>;
export declare const allocateAmountsToInstallments: (totalAmount: number, count: number) => number[];
export declare const syncInstallmentAllocations: (dbClient: FeeDbClient, instituteId: string, applicationId: string, netPaid: number) => Promise<FeeInstallmentRow[]>;
export declare const getApplicationFeeSummary: (dbClient: FeeDbClient, instituteId: string, applicationId: string) => Promise<ApplicationFeeLedgerSummary | null>;
export interface CustomInstallmentInput {
    title?: string | undefined;
    amount: number;
    due_date: string;
}
export declare const upsertStudentFeePlanAndInstallments: (dbClient: FeeDbClient, instituteId: string, params: {
    applicationId: string;
    studentId?: string | null;
    courseId?: string | null;
    cadence: InstallmentCadence;
    installmentCount?: number;
    firstDueDate?: string | null;
    firstPaidAmount?: number;
    notes?: string | undefined;
    customInstallments?: CustomInstallmentInput[] | undefined;
}) => Promise<{
    planId: string;
    installments: FeeInstallmentRow[];
}>;
export declare const syncAdmissionStatus: (dbClient: FeeDbClient, instituteId: string, applicationId: string, options?: {
    paymentStatus?: "pending" | "partial" | "paid" | "refunded";
    trigger?: "submit" | "review" | "payment" | "void" | "refund" | "manual";
    changedBy?: string | null;
    reason?: string | null;
}) => Promise<{
    previous_status: string;
    current_status: string;
    changed: boolean;
} | null>;
export declare const recalculateApplicationPaymentStatus: (dbClient: FeeDbClient, instituteId: string, applicationId: string, options?: {
    changedBy?: string | null;
    reason?: string | null;
    trigger?: "payment" | "void" | "refund";
    skipSyncAdmissionStatus?: boolean;
}) => Promise<ApplicationFeeLedgerSummary | null>;
export declare const validateApplicationPayableBalance: (summary: ApplicationFeeLedgerSummary | null, applicationStatus: string | null | undefined, amount: number, paymentCategory?: string) => {
    ok: true;
} | {
    ok: false;
    status: number;
    message: string;
};
export type IdempotentReplayResult = {
    found: false;
} | {
    found: true;
    ok: false;
    status: 403 | 409;
    message: string;
} | {
    found: true;
    ok: true;
    payment: Record<string, any>;
};
/**
 * Verifies an idempotency key lookup in public.payments:
 * enforces scope on the recorded payment first (403) and rejects mismatched
 * student, application, amount, method, or category payloads with 409.
 */
export declare const verifyIdempotentPaymentReplay: (dbClient: FeeDbClient, instituteId: string, idempotencyKey: string, scope: UserScope, expected: {
    applicationId: string;
    explicitStudentId?: string | null;
    resolvedStudentId?: string | null;
    amount: number;
    method: string;
    paymentCategory?: string;
}) => Promise<IdempotentReplayResult>;
export declare const ALLOWED_PAYMENT_MODES: readonly ["cash", "cheque", "dd", "bank_transfer", "card", "pos", "upi", "razorpay", "online", "other"];
export type AllowedPaymentMode = (typeof ALLOWED_PAYMENT_MODES)[number];
export declare class InvalidPaymentModeError extends Error {
    statusCode: number;
    constructor(message: string);
}
export declare const normalizePaymentMode: (rawMode: unknown, options?: {
    allowGatewayMethods?: boolean;
}) => string;
export declare const derivePaymentStatusForMode: (mode: string, options?: {
    gatewayVerified?: boolean;
    awaitingProofReview?: boolean;
}) => "paid" | "pending";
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
/**
 * Shared payment creation helper. Normalizes & validates payment mode and
 * always derives payment status on the server (ignoring any client-sent status).
 */
export declare const createPaymentRecord: (dbClient: FeeDbClient, input: CreatePaymentRecordInput) => Promise<{
    payment: Record<string, any>;
    status: "paid" | "pending";
    method: string;
}>;
//# sourceMappingURL=feeLedgerHelper.d.ts.map