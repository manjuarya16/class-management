import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import SearchableSelect from '@/components/SearchableSelect';
import { Link } from 'react-router-dom';
import {
  LuDownload,
  LuPencil,
  LuPlus,
  LuRefreshCw,
  LuSearch,
  LuSettings2,
  LuTrash2,
  LuWallet,
  LuX,
} from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import Pagination from '@/components/Pagination';
import { usePagination } from '@/components/usePagination';
import { type Course } from '@/interfaces/courseInterface';
import { useCourseStore } from '@/store';
const getCourses = (params?: { for_admission?: boolean; active_only?: boolean }) => useCourseStore.getState().fetchCourses(params);
import { getFeePaidStudents, getStudentProfile } from '@/store/studentStore';
import type { StudentFeeRecord, StudentProfilePayload } from '@/interfaces/studentInterface';
import { getSystemSettings, type InstituteSystemSettingsPayload } from '@/services/systemSettingsService';
import {
  addStudentFeeAdjustment,
  cancelFeePayment,
  checkOnlinePaymentStatus,
  clearOrBouncePayment,
  collectFeePayment,
  listFeeLedger,
  saveStudentFeeItems,
  saveStudentFeePlan,
  updateFeePayment,
} from '@/store/feeStore';
import type { FeeLedgerRow, StudentFeeOverrideItemInput } from '@/interfaces/feeInterface';
import { downloadRenderedDocumentPdf, findConfiguredTemplate, renderDocumentHtmlTemplate } from '@/utils/documentTemplateRenderer';
import { usePermissions } from '@/utils/permissions';
import { showError, showSuccess } from '@/utils/swal';

const MAX_FEE_AMOUNT = 100_000_000;
const hasAtMostTwoDecimals = (value: number) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-7;

const moneyLabel = (val: number | string | null | undefined) =>
  `₹${Number(val || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const FeesAndPaymentsPage = () => {
  const { can } = usePermissions();
  const canCollectFee = can('fees', 'can_add') || can('fees', 'can_edit');
  const canEditFee = can('fees', 'can_edit');
  const canDeleteFee = can('fees', 'can_delete');
  const [activeTab, setActiveTab] = useState<'ledger' | 'configure'>('ledger');
  const [courses, setCourses] = useState<Course[]>([]);
  const [students, setStudents] = useState<StudentFeeRecord[]>([]);
  const [sysSettings, setSysSettings] = useState<InstituteSystemSettingsPayload['settings'] | null>(null);

  // Ledger state
  const [ledger, setLedger] = useState<FeeLedgerRow[]>([]);
  const ledgerPagination = usePagination(ledger);
  const [ledgerSummary, setLedgerSummary] = useState({
    total_collected: 0,
    online_total: 0,
    offline_total: 0,
    pending_clearance_total: 0,
    advance_collected: 0,
    refunded_total: 0,
    cancelled_count: 0,
    transaction_count: 0,
  });
  const [loadingLedger, setLoadingLedger] = useState(true);
  const [filters, setFilters] = useState({
    search: '',
    source: 'all',
    method: 'all',
    status: 'all',
    category: 'all',
    course_id: '',
    date_from: '',
    date_to: '',
  });
  const updateLedgerFilters = (updates: Partial<typeof filters>) => {
    setFilters(current => ({ ...current, ...updates }));
    ledgerPagination.setPage(1);
  };

  // Collect Modal
  const [showCollectModal, setShowCollectModal] = useState(false);
  const [collectIdempotencyKey, setCollectIdempotencyKey] = useState('');
  const collectAttemptRef = useRef<{ fingerprint: string; key: string } | null>(null);
  const createIdempotencyKey = () =>
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `fee-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const [collectForm, setCollectForm] = useState({
    student_id: '',
    application_id: '',
    amount: '',
    method: 'cash',
    payment_category: 'fee' as 'fee' | 'advance' | 'late_fee',
    reference: '',
    paid_at: new Date().toISOString().slice(0, 10),
    notes: '',
  });
  const [isCollecting, setIsCollecting] = useState(false);
  const [collectSummaries, setCollectSummaries] = useState<Array<{
    application_id: string;
    course_id?: string | null;
    course_name?: string | null;
    balance_due: number;
  }>>([]);
  const [loadingCollectSummaries, setLoadingCollectSummaries] = useState(false);

  // Edit Payment Modal
  const [editTarget, setEditTarget] = useState<FeeLedgerRow | null>(null);
  const [editForm, setEditForm] = useState({
    amount: '',
    method: 'cash',
    reference: '',
    paid_at: '',
    notes: '',
  });
  const [isUpdatingPay, setIsUpdatingPay] = useState(false);

  // Cancel Payment Modal
  const [cancelTarget, setCancelTarget] = useState<FeeLedgerRow | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [isCancellingPay, setIsCancellingPay] = useState(false);

  // Student Configuration Tab state
  const [configStudentId, setConfigStudentId] = useState('');
  const [configProfile, setConfigProfile] = useState<StudentProfilePayload | null>(null);
  const [loadingConfig, setLoadingConfig] = useState(false);
  const [configAppId, setConfigAppId] = useState('');
  const [customItems, setCustomItems] = useState<StudentFeeOverrideItemInput[]>([]);
  const [planCadence, setPlanCadence] = useState<'one_time' | 'monthly' | 'quarterly' | 'half_yearly' | 'custom'>('monthly');
  const [planCount, setPlanCount] = useState('3');
  const [planFirstDate, setPlanFirstDate] = useState(new Date().toISOString().slice(0, 10));
  const [customInstallments, setCustomInstallments] = useState<Array<{ title: string; amount: string; due_date: string }>>([]);
  const [quickAdjTitle, setQuickAdjTitle] = useState('');
  const [quickAdjType, setQuickAdjType] = useState<'discount'>('discount');
  const [quickAdjAmount, setQuickAdjAmount] = useState('');
  const [isApplyingDiscount, setIsApplyingDiscount] = useState(false);

  const loadLedger = useCallback(async () => {
    setLoadingLedger(true);
    try {
      const res = await listFeeLedger(filters);
      setLedger(res.data || []);
      if (res.summary) {
        setLedgerSummary({
          total_collected: res.summary.total_collected ?? 0,
          online_total: res.summary.online_total ?? 0,
          offline_total: res.summary.offline_total ?? 0,
          pending_clearance_total: res.summary.pending_clearance_total ?? 0,
          advance_collected: res.summary.advance_collected ?? 0,
          refunded_total: res.summary.refunded_total ?? 0,
          cancelled_count: res.summary.cancelled_count ?? 0,
          transaction_count: res.summary.transaction_count ?? 0,
        });
      }
    } catch (err) {
      void showError('Load Failed', err instanceof Error ? err.message : 'Unable to fetch fee ledger');
    } finally {
      setLoadingLedger(false);
    }
  }, [filters]);

  const loadInitialData = useCallback(async () => {
    await Promise.all([
      loadLedger(),
      getCourses().then(setCourses).catch(() => []),
      getFeePaidStudents('all')
        .then((r) =>
          setStudents(
            (r.students || []).filter(
              (st) => !['discontinued', 'inactive'].includes((st.status || 'active').trim().toLowerCase()),
            ),
          ),
        )
        .catch(() => []),
      getSystemSettings().then((p) => setSysSettings(p?.settings || null)).catch(() => null),
    ]);
  }, [loadLedger]);

  useEffect(() => {
    void loadInitialData();
  }, [loadInitialData]);

  const loadStudentConfig = async (sid: string) => {
    if (!sid) {
      setConfigProfile(null);
      return;
    }
    setLoadingConfig(true);
    try {
      const data = await getStudentProfile(sid);
      setConfigProfile(data);
      const firstSummary = data.fee_summaries?.[0];
      setConfigAppId(firstSummary?.application_id || data.student.application_id || '');
      const sourceItems = firstSummary?.items?.length
        ? firstSummary.items
        : data.fee_components.map((fc) => ({
            fee_component_id: fc.id,
            name: fc.name,
            component_type: fc.component_type || 'tuition',
            amount: Number(fc.amount || 0),
            tax_percent: Number(fc.tax_percent || 0),
            due_date: fc.due_date || '',
            is_refundable: Boolean(fc.is_refundable),
            is_waived: false,
          }));
      setCustomItems(
        sourceItems.map((it: any) => ({
          fee_component_id: it.fee_component_id || null,
          name: it.name,
          component_type: it.component_type || 'tuition',
          amount: Number(it.amount || 0),
          tax_percent: Number(it.tax_percent || 0),
          due_date: it.due_date ? String(it.due_date).slice(0, 10) : '',
          is_refundable: Boolean(it.is_refundable),
          is_waived: Boolean(it.is_waived),
        })),
      );
      if (firstSummary) {
        setPlanCadence((firstSummary.cadence as any) || 'monthly');
        setPlanCount(String(firstSummary.installment_count || 3));
        setPlanFirstDate(firstSummary.first_due_date || new Date().toISOString().slice(0, 10));
        setCustomInstallments(
          (firstSummary.installments || []).map((i: any) => ({
            title: i.title,
            amount: String(i.amount),
            due_date: String(i.due_date || '').slice(0, 10),
          })),
        );
      }
    } catch (err) {
      void showError('Load Failed', err instanceof Error ? err.message : 'Unable to fetch student fees');
    } finally {
      setLoadingConfig(false);
    }
  };

  const handleCollectSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!collectForm.student_id) {
      void showError('Student Required', 'Select a student to collect fees.');
      return;
    }
    const targetSummary = collectSummaries.find((s) => s.application_id === collectForm.application_id) || collectSummaries[0];
    if (targetSummary && Number(targetSummary.balance_due) <= 0.005) {
      void showError('Already Paid', 'All fees for this course have already been paid in full.');
      return;
    }
    const numericAmount = Number(collectForm.amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0 || numericAmount > MAX_FEE_AMOUNT) {
      void showError('Invalid Amount', 'Enter an amount greater than zero and no more than ₹100,000,000.');
      return;
    }
    if (collectForm.reference.trim().length > 150 || collectForm.notes.trim().length > 500) {
      void showError('Input too long', 'Reference is limited to 150 characters and notes to 500.');
      return;
    }
    if (targetSummary && numericAmount > Number(targetSummary.balance_due) + 0.005) {
      void showError('Amount Exceeds Due', `Payment exceeds remaining balance due (${moneyLabel(targetSummary.balance_due)}).`);
      return;
    }
    const fingerprint = `${collectForm.student_id}|${collectForm.application_id || ''}|${numericAmount.toFixed(2)}|${collectForm.method}|${collectForm.payment_category}`;
    let keyToSend = collectIdempotencyKey;
    if (collectAttemptRef.current) {
      if (collectAttemptRef.current.fingerprint === fingerprint) {
        keyToSend = collectAttemptRef.current.key;
      } else {
        keyToSend = createIdempotencyKey();
      }
    } else if (!keyToSend) {
      keyToSend = createIdempotencyKey();
    }
    if (keyToSend !== collectIdempotencyKey) {
      setCollectIdempotencyKey(keyToSend);
    }
    collectAttemptRef.current = { fingerprint, key: keyToSend };

    setIsCollecting(true);
    try {
      const res = await collectFeePayment({
        student_id: collectForm.student_id,
        application_id: collectForm.application_id || null,
        amount: numericAmount,
        method: collectForm.method,
        reference: collectForm.reference.trim(),
        payment_category: collectForm.payment_category,
        notes: collectForm.notes.trim(),
        paid_at: collectForm.paid_at || undefined,
        idempotency_key: keyToSend,
      });
      setShowCollectModal(false);
      setCollectIdempotencyKey('');
      collectAttemptRef.current = null;
      setCollectSummaries([]);
      setCollectForm({
        student_id: '',
        application_id: '',
        amount: '',
        method: 'cash',
        payment_category: 'fee',
        reference: '',
        paid_at: new Date().toISOString().slice(0, 10),
        notes: '',
      });
      void showSuccess('Collected', res?.message || 'Fee payment recorded and receipt generated.');
      await loadLedger();
    } catch (err) {
      void showError('Collection Failed', err instanceof Error ? err.message : 'Unable to record payment');
    } finally {
      setIsCollecting(false);
    }
  };

  const handleUpdatePayment = async (e: FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    const amount = Number(editForm.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > MAX_FEE_AMOUNT) {
      void showError('Invalid Amount', 'Enter an amount greater than zero and no more than ₹100,000,000.');
      return;
    }
    if (editForm.reference.trim().length > 150 || editForm.notes.trim().length > 500) {
      void showError('Input too long', 'Reference is limited to 150 characters and notes to 500.');
      return;
    }
    setIsUpdatingPay(true);
    try {
      await updateFeePayment(editTarget.id, {
        amount,
        method: editForm.method,
        reference: editForm.reference,
        paid_at: editForm.paid_at || undefined,
        notes: editForm.notes,
      });
      setEditTarget(null);
      void showSuccess('Updated', 'Payment transaction corrected and balances recalculated.');
      await loadLedger();
    } catch (err) {
      void showError('Update Failed', err instanceof Error ? err.message : 'Unable to update payment');
    } finally {
      setIsUpdatingPay(false);
    }
  };

  const handleCancelPayment = async (e: FormEvent) => {
    e.preventDefault();
    if (!cancelTarget) return;
    if (cancelReason.trim().length < 3 || cancelReason.trim().length > 500) {
      void showError('Invalid cancellation reason', 'Enter a reason between 3 and 500 characters.');
      return;
    }
    setIsCancellingPay(true);
    try {
      await cancelFeePayment(cancelTarget.id, cancelReason.trim());
      setCancelTarget(null);
      setCancelReason('');
      void showSuccess('Cancelled', 'Payment voided and balance recalculated.');
      await loadLedger();
    } catch (err) {
      void showError('Cancellation Failed', err instanceof Error ? err.message : 'Unable to cancel payment');
    } finally {
      setIsCancellingPay(false);
    }
  };

  const handleApplyQuickDiscount = async () => {
    if (!configAppId) return;
    const numericAmount = Number(quickAdjAmount || 0);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0 || numericAmount > MAX_FEE_AMOUNT || !hasAtMostTwoDecimals(numericAmount)) {
      void showError('Invalid Amount', 'Enter a discount greater than zero, no more than ₹100,000,000, and with at most two decimal places.');
      return;
    }
    if (quickAdjTitle.trim() && (quickAdjTitle.trim().length < 2 || quickAdjTitle.trim().length > 150)) {
      void showError('Invalid title', 'Discount title must be between 2 and 150 characters.');
      return;
    }
    setIsApplyingDiscount(true);
    try {
      await addStudentFeeAdjustment(configStudentId, {
        application_id: configAppId,
        adjustment_type: 'discount',
        title: quickAdjTitle.trim() || 'Discount',
        amount: numericAmount,
      });
      setQuickAdjTitle('');
      setQuickAdjAmount('');
      void showSuccess('Applied', 'Discount applied.');
      await loadStudentConfig(configStudentId);
    } catch (err: unknown) {
      void showError(
        'Cannot Apply Discount',
        err instanceof Error ? err.message : 'Unable to apply discount',
      );
    } finally {
      setIsApplyingDiscount(false);
    }
  };

  const handleDownloadRowReceipt = (row: FeeLedgerRow) => {
    const receiptNo = row.receipt_no || `RCPT-${row.id.slice(0, 6).toUpperCase()}`;
    const tpl = findConfiguredTemplate(sysSettings, 'payment_receipt');
    const html = renderDocumentHtmlTemplate(
      tpl?.body_html ||
        `<div style="border:1px solid #cbd5e1;padding:20px;font-family:Arial,sans-serif;"><h2 style="margin:0 0 8px;">{{institute_name}} — FEE PAYMENT RECEIPT</h2><p><strong>Receipt No:</strong> {{receipt_no}} | <strong>Date:</strong> {{payment_date}}</p><p><strong>Student:</strong> {{student_name}} ({{student_id}})</p><p><strong>Course:</strong> {{course_name}}</p><p><strong>Amount Paid:</strong> {{amount}} ({{payment_mode}})</p><p><strong>Total Paid:</strong> {{total_paid}} | <strong>Balance Due:</strong> {{balance_due}} | <strong>Next Due Date:</strong> {{next_due_date}}</p><p style="margin-top:20px;text-align:right;"><strong>{{signatory}}</strong></p></div>`,
      {
        institute_name: 'Educational Institute',
        student_name: row.student_name,
        student_id: row.student_code || '—',
        course_name: row.course_name || 'Course Fee',
        batch_name: row.batch_name || '—',
        receipt_no: receiptNo,
        amount: moneyLabel(row.amount),
        total_paid: moneyLabel(row.net_paid ?? row.amount),
        balance_due: moneyLabel(row.balance_due ?? 0),
        next_due_date: row.next_due_date || '—',
        payment_mode: (row.method || row.provider || 'Cash').replace(/_/g, ' ').toUpperCase(),
        payment_date: row.paid_at,
        signatory: tpl?.signatory || 'Accounts Officer',
        accent_color: tpl?.accent_color || '#0f766e',
      },
    );
    downloadRenderedDocumentPdf({
      fileName: `${receiptNo}.pdf`,
      instituteName: 'Educational Institute',
      documentTitle: tpl?.title || 'FEE PAYMENT RECEIPT',
      renderedHtml: html,
    });
  };

  return (
    <>
      <PageMeta title="Fees & Payments | Management" />
      <main className="space-y-5">

        {/* Summary KPI Cards */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="card p-4">
            <p className="text-xs text-default-500">Total Received ({ledgerSummary.transaction_count} Txns, {ledgerSummary.cancelled_count} Voided)</p>
            <p className="mt-1 text-2xl font-bold text-emerald-700">{moneyLabel(ledgerSummary.total_collected)}</p>
          </div>
          <div className="card p-4">
            <p className="text-xs text-default-500">Online Received</p>
            <p className="mt-1 text-2xl font-bold text-blue-700">{moneyLabel(ledgerSummary.online_total)}</p>
          </div>
          <div className="card p-4">
            <p className="text-xs text-default-500">Offline Received</p>
            <p className="mt-1 text-2xl font-bold text-indigo-700">{moneyLabel(ledgerSummary.offline_total)}</p>
          </div>
          <div className="card p-4">
            <p className="text-xs text-default-500">Pending Clearance</p>
            <p className="mt-1 text-2xl font-bold text-amber-700">{moneyLabel(ledgerSummary.pending_clearance_total)}</p>
          </div>
        </div>


        {/* Action & Tab Bar */}
        <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm space-y-3">
          <div className="flex flex-wrap xl:flex-nowrap items-center justify-between gap-2">
            <div className="flex flex-wrap lg:flex-nowrap items-center gap-2">
              <div className="relative w-full sm:w-52 xl:w-56 shrink-0">
                <LuSearch className="pointer-events-none absolute left-3 top-2.5 size-4 text-default-400" />
                <input
                  className="form-input w-full pl-9 text-sm"
                  placeholder="Search receipt no, student, ref..."
                  value={filters.search}
                  onChange={(e) => updateLedgerFilters({ search: e.target.value })}
                />
              </div>
              <SearchableSelect
                className="form-input text-sm"
                value={filters.source}
                onChange={(e) => updateLedgerFilters({ source: e.target.value })}
              >
                <option value="all">All Sources</option>
                <option value="online">Online</option>
                <option value="offline">Offline</option>
              </SearchableSelect>
              <SearchableSelect
                className="form-input text-sm"
                value={filters.method}
                onChange={(e) => updateLedgerFilters({ method: e.target.value })}
              >
                <option value="all">All Payment Modes</option>
                <option value="cash">Cash</option>
                <option value="cheque">Cheque</option>
                <option value="dd">DD</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="pos">Card / POS</option>
                <option value="card">Card</option>
                <option value="upi">UPI</option>
                <option value="razorpay">Online (Razorpay)</option>
              </SearchableSelect>
              <SearchableSelect
                className="form-input text-sm"
                value={filters.course_id}
                onChange={(e) => updateLedgerFilters({ course_id: e.target.value })}
              >
                <option value="">All Courses</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </SearchableSelect>
              <SearchableSelect
                className="form-input text-sm"
                value={filters.status}
                onChange={(e) => updateLedgerFilters({ status: e.target.value })}
              >
                <option value="all">All Statuses</option>
                <option value="paid">Paid / Active</option>
                <option value="pending">Pending Clearance</option>
                <option value="awaiting_payment">Awaiting Payment (Online)</option>
                <option value="failed">Bounced / Failed</option>
                <option value="cancelled">Cancelled / Void</option>
              </SearchableSelect>
            </div>
            <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void loadLedger()}
                disabled={loadingLedger}
                className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50 disabled:opacity-50 whitespace-nowrap"
              >
                <LuRefreshCw className={`size-4 ${loadingLedger ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              {canCollectFee && (
                <button
                  type="button"
                  onClick={() => {
                    if (!collectIdempotencyKey && !collectAttemptRef.current) {
                      setCollectIdempotencyKey(createIdempotencyKey());
                    }
                    setShowCollectModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-primary/90 disabled:opacity-50 whitespace-nowrap"
                >
                  <LuPlus className="size-4" />Collect Fee Payment
                </button>
              )}
            </div>
          </div>

          {activeTab === 'ledger' && (
            <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-default-100 text-sm text-default-700">
              <label className="flex items-center gap-1.5">
                From:
                <input
                  type="date"
                  className="form-input text-sm"
                  value={filters.date_from}
                  onChange={(e) => updateLedgerFilters({ date_from: e.target.value })}
                />
              </label>
              <label className="flex items-center gap-1.5">
                To:
                <input
                  type="date"
                  className="form-input text-sm"
                  value={filters.date_to}
                  onChange={(e) => updateLedgerFilters({ date_to: e.target.value })}
                />
              </label>
            </div>
          )}
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-5 border-b border-default-200">
          <button
            type="button"
            onClick={() => setActiveTab('ledger')}
            className={`inline-flex items-center gap-1.5 border-b-2 pb-2.5 text-sm font-semibold transition ${
              activeTab === 'ledger' ? 'border-primary text-primary' : 'border-transparent text-default-500 hover:text-default-800'
            }`}
          >
            <LuWallet className="size-4" />Payment Ledger
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('configure')}
            className={`inline-flex items-center gap-1.5 border-b-2 pb-2.5 text-sm font-semibold transition ${
              activeTab === 'configure' ? 'border-primary text-primary' : 'border-transparent text-default-500 hover:text-default-800'
            }`}
          >
            <LuSettings2 className="size-4" />Student Fee Assignment
          </button>
        </div>

        {/* TAB 1: PAYMENT LEDGER */}
        {activeTab === 'ledger' && (
          <section className="card p-5 space-y-4">

            {loadingLedger ? (
              <p className="py-8 text-center text-sm text-default-500">Loading payment ledger...</p>
            ) : ledger.length === 0 ? (
              <p className="py-8 text-center text-sm text-default-500">No transactions matched your filters.</p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-default-200">
                <table className="w-full text-start text-sm">
                  <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                    <tr>
                      <th className="px-3 py-2.5">Receipt No</th>
                      <th className="px-3 py-2.5">Student &amp; Course</th>
                      <th className="px-3 py-2.5">Date</th>
                      <th className="px-3 py-2.5">Type</th>
                      <th className="px-3 py-2.5">Mode &amp; Ref</th>
                      <th className="px-3 py-2.5 text-right">Amount</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-default-100 text-sm text-default-800">
                    {ledgerPagination.pageItems.map((row) => {
                      const isOnlineRow =
                        row.source === 'online' ||
                        (row.provider || '').toLowerCase() === 'razorpay' ||
                        ['razorpay', 'online'].includes((row.method || '').toLowerCase());
                      const rowStatusLower = (row.status || '').toLowerCase();
                      const isPendingChequeDd =
                        !row.cancelled_at &&
                        rowStatusLower === 'pending' &&
                        !isOnlineRow &&
                        ['cheque', 'dd'].includes((row.method || '').toLowerCase());
                      const isOnlinePending =
                        !row.cancelled_at &&
                        ['pending', 'created'].includes(rowStatusLower) &&
                        isOnlineRow;
                      return (
                      <tr key={row.id} className={row.cancelled_at ? 'bg-rose-50/40 opacity-75' : ''}>
                        <td className="px-3 py-2.5 text-sm font-medium text-default-800">
                          {row.receipt_no || row.id.slice(0, 8).toUpperCase()}
                        </td>
                        <td className="px-3 py-2.5">
                          <p className="font-semibold text-default-900">
                            {row.student_id ? (
                              <Link to={`/students/${row.student_id}`} className="text-default-900 hover:text-primary">
                                {row.student_name}
                              </Link>
                            ) : (
                              row.student_name
                            )}
                          </p>
                          <p className="text-[13px] text-default-500">{row.course_name || '—'} · {row.student_code}</p>
                        </td>
                        <td className="px-3 py-2.5 text-sm font-medium text-default-800">{row.paid_at}</td>
                        <td className="px-3 py-2.5 capitalize text-sm">
                          <span className="rounded bg-default-100 px-2 py-0.5 text-xs font-medium text-default-800">
                            {(row.payment_category || 'fee').replace(/_/g, ' ')}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-sm">
                          <div className="flex items-center gap-1.5">
                            <span className="capitalize font-medium text-default-800">{(row.method || row.provider || '—').replace(/_/g, ' ')}</span>
                            <span className={`rounded px-1.5 py-0.5 text-xs font-semibold uppercase ${row.source === 'online' ? 'bg-default-100 text-default-800' : 'bg-default-100 text-default-700'}`}>
                              {row.source || (row.provider === 'razorpay' ? 'online' : 'offline')}
                            </span>
                          </div>
                          {row.reference && <span className="block text-[13px] text-default-500">Ref: {row.reference}</span>}
                          {row.received_by_name && <span className="block text-[13px] text-default-500">By: {row.received_by_name}</span>}
                        </td>
                        <td className="px-3 py-2.5 text-right font-semibold text-default-900">
                          {moneyLabel(row.amount)}
                          {Number(row.refunded_amount || 0) > 0 && (
                            <span className="block text-[13px] font-normal text-rose-600">
                              Refunded: {moneyLabel(row.refunded_amount)}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-sm">
                          {row.cancelled_at ? (
                            <span className="rounded-full bg-rose-100 px-2 py-0.5 font-medium text-rose-700" title={row.cancellation_reason || ''}>
                              Cancelled
                            </span>
                          ) : isPendingChequeDd ? (
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-800">
                              Pending Clearance
                            </span>
                          ) : isOnlinePending ? (
                            <span className="rounded-full bg-sky-100 px-2 py-0.5 font-medium text-sky-800">
                              Awaiting Payment
                            </span>
                          ) : rowStatusLower === 'failed' ? (
                            <span className="rounded-full bg-rose-100 px-2 py-0.5 font-medium text-rose-700">
                              {!isOnlineRow && ['cheque', 'dd'].includes((row.method || '').toLowerCase()) ? 'Bounced' : 'Failed'}
                            </span>
                          ) : (
                            <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-medium capitalize text-emerald-700">
                              {row.status.replace(/_/g, ' ')}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {isPendingChequeDd && canEditFee && (
                              <>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      const r = await clearOrBouncePayment(row.id, { action: 'clear' });
                                      void showSuccess('Cleared', r.message);
                                      await loadLedger();
                                    } catch (err) {
                                      void showError('Clearance Failed', err instanceof Error ? err.message : 'Unable to clear receipt');
                                    }
                                  }}
                                  className="btn btn-sm border border-emerald-200 bg-emerald-50 text-emerald-700"
                                >
                                  Clear
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      const r = await clearOrBouncePayment(row.id, { action: 'bounce', notes: 'Cheque/DD bounced' });
                                      void showSuccess('Marked Bounced', r.message);
                                      await loadLedger();
                                    } catch (err) {
                                      void showError('Action Failed', err instanceof Error ? err.message : 'Unable to bounce receipt');
                                    }
                                  }}
                                  className="btn btn-sm border border-amber-200 bg-amber-50 text-amber-800"
                                >
                                  Bounce
                                </button>
                              </>
                            )}
                            {isOnlinePending ? (
                              <>
                                {canEditFee && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      try {
                                        const r = await checkOnlinePaymentStatus(row.id);
                                        void showSuccess('Status Checked', r.message);
                                        await loadLedger();
                                      } catch (err) {
                                        void showError('Check Failed', err instanceof Error ? err.message : 'Unable to check payment status');
                                      }
                                    }}
                                    className="btn btn-sm border border-sky-200 bg-sky-50 text-sky-700"
                                  >
                                    Check status
                                  </button>
                                )}
                                {canDeleteFee && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setCancelTarget(row);
                                      setCancelReason('');
                                    }}
                                    className="btn btn-sm border border-rose-200 bg-rose-50 text-rose-700"
                                    title="Cancel pending online payment"
                                  >
                                    Cancel
                                  </button>
                                )}
                              </>
                            ) : !row.cancelled_at && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleDownloadRowReceipt(row)}
                                  className="btn btn-sm border border-default-200 bg-white text-default-700"
                                  title="Download Receipt PDF"
                                >
                                  <LuDownload className="size-3.5" />
                                </button>
                                {canEditFee && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditTarget(row);
                                      setEditForm({
                                        amount: String(row.amount),
                                        method: row.method || 'cash',
                                        reference: row.reference || '',
                                        paid_at: row.paid_at,
                                        notes: row.notes || '',
                                      });
                                    }}
                                    className="inline-flex size-8 items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-amber-600 transition hover:bg-amber-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                                    title="Correct Payment"
                                  >
                                  <LuPencil className="size-4" />
                                </button>
                                )}
                                {canDeleteFee && rowStatusLower !== 'failed' && Number(row.refunded_amount || 0) <= 0 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setCancelTarget(row);
                                      setCancelReason('');
                                    }}
                                    className="btn btn-sm border border-rose-200 bg-rose-50 text-rose-700"
                                    title="Void / Cancel Payment"
                                  >
                                    Void
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
                <Pagination
                  currentPage={ledgerPagination.currentPage}
                  pageSize={ledgerPagination.pageSize}
                  totalItems={ledgerPagination.totalItems}
                  onPageChange={ledgerPagination.setPage}
                />
              </div>
            )}
          </section>
        )}

        {/* TAB 2: STUDENT FEE CONFIGURATION & ASSIGNMENT */}
        {activeTab === 'configure' && (
          <section className="card p-5 space-y-5">
            <div className="flex flex-wrap items-end gap-4">
              <label className="block flex-1 min-w-64 text-sm font-medium">
                Select Student to Configure Fees &amp; Installment Schedule
                <SearchableSelect
                  className="form-input mt-1 w-full"
                  value={configStudentId}
                  onChange={(e) => {
                    setConfigStudentId(e.target.value);
                    void loadStudentConfig(e.target.value);
                  }}
                >
                  <option value="">Choose a student...</option>
                  {students.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.name} ({st.student_id || st.app_no}) — {st.course_name || 'Course'}
                    </option>
                  ))}
                </SearchableSelect>
              </label>
            </div>

            {loadingConfig && <p className="text-sm text-default-500">Loading student fee details...</p>}

            {!loadingConfig && configProfile && (
              <div className="space-y-6">
                {/* Summary strip */}
                <div className="grid gap-3 sm:grid-cols-4 rounded-xl bg-default-50 p-4 border border-default-200 text-xs">
                  <div>
                    <span className="text-default-500">Net Payable</span>
                    <p className="text-base font-semibold text-default-900">{moneyLabel(configProfile.fee_summary?.net_payable)}</p>
                  </div>
                  <div>
                    <span className="text-default-500">Discounts</span>
                    <p className="text-base font-semibold text-emerald-700">
                      -{moneyLabel((configProfile.fee_summary?.discount_total || 0) + (configProfile.fee_summary?.waiver_total || 0))}
                    </p>
                  </div>
                  <div>
                    <span className="text-default-500">Paid</span>
                    <p className="text-base font-semibold text-default-900">{moneyLabel(configProfile.fee_summary?.net_paid)}</p>
                  </div>
                  <div>
                    <span className="text-default-500">Balance Due</span>
                    <p className="text-base font-semibold text-amber-700">{moneyLabel(configProfile.fee_summary?.balance_due)}</p>
                  </div>
                </div>

                {/* Custom Student Fee Items */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold">Student-Specific Fee Structure &amp; Waivers</h3>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setCustomItems((prev) => [
                            ...prev,
                            { name: 'Custom Fee', component_type: 'other', amount: 0, tax_percent: 0, due_date: '', is_waived: false },
                          ])
                        }
                        className="btn btn-sm border border-default-200 bg-white"
                      >
                        <LuPlus className="me-1 size-3.5" />Add Custom Line Item
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!configAppId) return;
                          if (customItems.some(item =>
                            !item.name.trim() ||
                            item.name.trim().length > 150 ||
                            !Number.isFinite(item.amount) ||
                            item.amount < 0 ||
                            item.amount > MAX_FEE_AMOUNT ||
                            !hasAtMostTwoDecimals(item.amount) ||
                            (item.tax_percent !== undefined && (!Number.isFinite(item.tax_percent) || item.tax_percent < 0 || item.tax_percent > 100))
                          )) {
                            void showError('Invalid fee item', 'Each fee item needs a name (up to 150 characters), an amount from 0 to ₹100,000,000, and tax from 0 to 100%.');
                            return;
                          }
                          await saveStudentFeeItems(configStudentId, configAppId, customItems);
                          void showSuccess('Saved', 'Student fee structure updated.');
                          await loadStudentConfig(configStudentId);
                        }}
                        className="btn btn-sm bg-primary text-white"
                      >
                        Save Fee Items
                      </button>
                    </div>
                  </div>
                  <div className="space-y-2">
                    {customItems.map((it, idx) => (
                      <div key={idx} className="grid gap-2 sm:grid-cols-6 items-center rounded-lg border border-default-200 p-2.5 text-xs">
                        <input
                          className="form-input sm:col-span-2"
                          maxLength={150}
                          value={it.name}
                          onChange={(e) => setCustomItems((prev) => prev.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)))}
                        />
                        <input
                          type="number"
                          min="0"
                          max={MAX_FEE_AMOUNT}
                          step="0.01"
                          className="form-input"
                          value={it.amount}
                          onChange={(e) => setCustomItems((prev) => prev.map((x, i) => (i === idx ? { ...x, amount: Number(e.target.value) } : x)))}
                        />
                        <input
                          type="date"
                          className="form-input"
                          value={it.due_date || ''}
                          onChange={(e) => setCustomItems((prev) => prev.map((x, i) => (i === idx ? { ...x, due_date: e.target.value } : x)))}
                        />
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(it.is_waived)}
                            onChange={(e) => setCustomItems((prev) => prev.map((x, i) => (i === idx ? { ...x, is_waived: e.target.checked } : x)))}
                          />
                          Waived
                        </label>
                        <button
                          type="button"
                          onClick={() => setCustomItems((prev) => prev.filter((_, i) => i !== idx))}
                          className="inline-flex size-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                        >
                                  <LuTrash2 className="size-4" />
                                </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Custom / Cadence Installment Plan Builder */}
                <div className="grid gap-6 lg:grid-cols-2 border-t border-default-200 pt-5">
                  <div className="space-y-3">
                    <h3 className="text-sm font-semibold">Installment Configuration</h3>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block text-xs font-medium">Frequency
                        <SearchableSelect
                          className="form-input mt-1 w-full"
                          value={planCadence}
                          onChange={(e) => setPlanCadence(e.target.value as any)}
                        >
                          <option value="one_time">One-Time</option>
                          <option value="monthly">Monthly</option>
                          <option value="quarterly">Quarterly</option>
                          <option value="half_yearly">Half-Yearly</option>
                          <option value="custom">Custom Dates &amp; Amounts</option>
                        </SearchableSelect>
                      </label>
                      {planCadence !== 'one_time' && planCadence !== 'custom' && (
                        <label className="block text-xs font-medium">Installment Count
                          <input
                            type="number"
                            min="2"
                            max="24"
                            step="1"
                            className="form-input mt-1 w-full"
                            value={planCount}
                            onChange={(e) => setPlanCount(e.target.value)}
                          />
                        </label>
                      )}
                      {planCadence !== 'custom' && (
                        <label className="block text-xs font-medium">First Due Date
                          <input
                            type="date"
                            className="form-input mt-1 w-full"
                            value={planFirstDate}
                            onChange={(e) => setPlanFirstDate(e.target.value)}
                          />
                        </label>
                      )}
                    </div>
                    {planCadence === 'custom' && (
                      <div className="space-y-2">
                        {customInstallments.map((ci, idx) => (
                          <div key={idx} className="flex gap-2 items-center">
                            <input
                              className="form-input text-sm flex-1"
                              maxLength={120}
                              placeholder={`Installment ${idx + 1}`}
                              value={ci.title}
                              onChange={(e) => setCustomInstallments((p) => p.map((x, i) => (i === idx ? { ...x, title: e.target.value } : x)))}
                            />
                            <input
                              type="number"
                              min="0"
                              max={MAX_FEE_AMOUNT}
                              step="0.01"
                              className="form-input text-sm w-28"
                              value={ci.amount}
                              onChange={(e) => setCustomInstallments((p) => p.map((x, i) => (i === idx ? { ...x, amount: e.target.value } : x)))}
                            />
                            <input
                              type="date"
                              className="form-input text-sm w-36"
                              value={ci.due_date}
                              onChange={(e) => setCustomInstallments((p) => p.map((x, i) => (i === idx ? { ...x, due_date: e.target.value } : x)))}
                            />
                          </div>
                        ))}
                        <button
                          type="button"
                          onClick={() =>
                            setCustomInstallments((p) => [
                              ...p,
                              { title: `Installment ${p.length + 1}`, amount: '0', due_date: planFirstDate },
                            ])
                          }
                          className="text-xs font-semibold text-primary hover:underline"
                        >
                          + Add Custom Installment Row
                        </button>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        if (!configAppId) return;
                        const count = Number(planCount || 1);
                        if (!Number.isInteger(count) || count < 1 || count > 24) {
                          void showError('Invalid installment count', 'Choose between 1 and 24 installments.');
                          return;
                        }
                        if (planCadence === 'custom' && (
                          customInstallments.length > 24 ||
                          customInstallments.some(item =>
                            item.title.length > 120 ||
                            !Number.isFinite(Number(item.amount)) ||
                            Number(item.amount) < 0 ||
                            Number(item.amount) > MAX_FEE_AMOUNT ||
                            !hasAtMostTwoDecimals(Number(item.amount)) ||
                            !item.due_date
                          )
                        )) {
                          void showError('Invalid installments', 'Each custom installment needs a valid date, an amount from 0 to ₹100,000,000, and a title no longer than 120 characters.');
                          return;
                        }
                        await saveStudentFeePlan(configStudentId, {
                          application_id: configAppId,
                          cadence: planCadence,
                          installment_count: Number(planCount || 1),
                          first_due_date: planFirstDate,
                          custom_installments:
                            planCadence === 'custom'
                              ? customInstallments.map((c) => ({
                                  title: c.title,
                                  amount: Number(c.amount || 0),
                                  due_date: c.due_date,
                                }))
                              : undefined,
                        });
                        void showSuccess('Saved', 'Installment schedule applied.');
                        await loadStudentConfig(configStudentId);
                      }}
                      className="btn btn-sm bg-primary text-white"
                    >
                      Save Installment Schedule
                    </button>
                  </div>

                  {/* Quick Discount */}
                  <div className="space-y-3">
                    <h3 className="text-sm font-semibold">Quick Discount</h3>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <SearchableSelect
                        className="form-input text-sm"
                        value={quickAdjType}
                        onChange={(e) => setQuickAdjType(e.target.value as 'discount')}
                      >
                        <option value="discount">Discount</option>
                      </SearchableSelect>
                      <input
                        className="form-input text-sm"
                        placeholder="Adjustment title"
                        value={quickAdjTitle}
                        onChange={(e) => setQuickAdjTitle(e.target.value)}
                      />
                      <input
                        type="number"
                        min="0.01"
                        max={MAX_FEE_AMOUNT}
                        step="0.01"
                        className="form-input text-sm"
                        placeholder="Amount ₹"
                        value={quickAdjAmount}
                        onChange={(e) => setQuickAdjAmount(e.target.value)}
                      />
                    </div>
                    <button
                      type="button"
                      disabled={isApplyingDiscount}
                      onClick={() => void handleApplyQuickDiscount()}
                      className="btn btn-sm bg-emerald-600 text-white disabled:opacity-50"
                    >
                      {isApplyingDiscount ? 'Applying...' : 'Apply Discount'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </section>
        )}
      </main>

      {/* Collect Payment Modal */}
      {showCollectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setShowCollectModal(false); }}>
          <form onSubmit={(e) => void handleCollectSubmit(e)} className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">Collect Fee Payment</h2>
              <button type="button" onClick={() => setShowCollectModal(false)}><LuX className="size-4" /></button>
            </div>
            <label className="block text-sm font-medium">Student *
              <SearchableSelect
                required
                className="form-input mt-1 w-full"
                value={collectForm.student_id}
                onChange={(e) => {
                  const nextId = e.target.value;
                  const st = students.find((s) => s.id === nextId);
                  setCollectForm({
                    ...collectForm,
                    student_id: nextId,
                    application_id: st?.application_id || '',
                    amount: '',
                  });
                  setCollectSummaries([]);
                  if (nextId) {
                    setLoadingCollectSummaries(true);
                    void getStudentProfile(nextId)
                      .then((prof) => {
                        const sums = prof.fee_summaries && prof.fee_summaries.length > 0
                          ? prof.fee_summaries.map((s) => ({
                              application_id: s.application_id,
                              course_id: s.course_id,
                              course_name: s.course_name,
                              balance_due: Number(s.balance_due || 0),
                            }))
                          : prof.fee_summary
                            ? [{
                                application_id: prof.student.application_id || st?.application_id || '',
                                course_id: prof.student.course_id,
                                course_name: prof.student.course_name,
                                balance_due: Number(prof.fee_summary.balance_due || 0),
                              }]
                            : [];
                        setCollectSummaries(sums);
                        const payable = sums.find((s) => Number(s.balance_due) > 0.005) || sums[0];
                        if (payable) {
                          setCollectForm((prev) => ({
                            ...prev,
                            application_id: payable.application_id || prev.application_id,
                            amount: Number(payable.balance_due) > 0.005 ? String(Math.round(Number(payable.balance_due) * 100) / 100) : '',
                          }));
                        }
                      })
                      .catch(() => {})
                      .finally(() => setLoadingCollectSummaries(false));
                  }
                }}
              >
                <option value="">Select student...</option>
                {students.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.name} ({st.student_id || st.app_no}) — {st.course_name || 'Course'}
                  </option>
                ))}
              </SearchableSelect>
            </label>
            {collectForm.student_id && (
              loadingCollectSummaries ? (
                <p className="text-[13px] text-default-500">Checking remaining course balance...</p>
              ) : collectSummaries.length > 0 && (
                <div className="space-y-2">
                  {collectSummaries.length > 1 && (
                    <label className="block text-sm font-medium">Course Enrollment *
                      <SearchableSelect
                        className="form-input mt-1 w-full"
                        value={collectForm.application_id}
                        onChange={(e) => {
                          const s = collectSummaries.find((x) => x.application_id === e.target.value);
                          setCollectForm({
                            ...collectForm,
                            application_id: e.target.value,
                            amount: s && Number(s.balance_due) > 0.005 ? String(Math.round(Number(s.balance_due) * 100) / 100) : '',
                          });
                        }}
                      >
                        {collectSummaries.map((s) => (
                          <option key={s.application_id} value={s.application_id} disabled={Number(s.balance_due) <= 0.005}>
                            {s.course_name || 'Course'} ({Number(s.balance_due) <= 0.005 ? 'Paid in Full' : `Due: ${moneyLabel(s.balance_due)}`})
                          </option>
                        ))}
                      </SearchableSelect>
                    </label>
                  )}
                  {(() => {
                    const activeSum = collectSummaries.find((s) => s.application_id === collectForm.application_id) || collectSummaries[0];
                    if (!activeSum) return null;
                    if (Number(activeSum.balance_due) <= 0.005) {
                      return (
                        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                          All fees for {activeSum.course_name || 'this course'} have already been paid in full. Further payments are blocked.
                        </div>
                      );
                    }
                    return (
                      <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                        Remaining Balance Due for <strong>{activeSum.course_name || 'Course'}</strong>: <strong>{moneyLabel(activeSum.balance_due)}</strong>
                      </div>
                    );
                  })()}
                </div>
              )
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm font-medium">Payment Type
                <SearchableSelect className="form-input mt-1 w-full" value={collectForm.payment_category} onChange={(e) => setCollectForm({ ...collectForm, payment_category: e.target.value as any })}>
                  <option value="fee">Regular Fee</option>
                  <option value="advance">Advance Payment</option>
                </SearchableSelect>
              </label>
              <label className="block text-sm font-medium">Payment Date
                <input type="date" className="form-input mt-1 w-full" value={collectForm.paid_at} onChange={(e) => setCollectForm({ ...collectForm, paid_at: e.target.value })} />
              </label>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm font-medium">Amount (INR) *
                <input type="number" min="1" max={MAX_FEE_AMOUNT} step="0.01" required className="form-input mt-1 w-full" value={collectForm.amount} onChange={(e) => setCollectForm({ ...collectForm, amount: e.target.value })} />
              </label>
              <label className="block text-sm font-medium">Payment Mode
                <SearchableSelect className="form-input mt-1 w-full" value={collectForm.method} onChange={(e) => setCollectForm({ ...collectForm, method: e.target.value })}>
                  <option value="cash">Cash (Paid)</option>
                  <option value="cheque">Cheque (Pending Clearance)</option>
                  <option value="dd">DD (Pending Clearance)</option>
                  <option value="bank_transfer">Bank Transfer / NEFT / RTGS (Paid)</option>
                  <option value="pos">Card / POS (Paid)</option>
                  <option value="upi">UPI (Paid)</option>
                  <option value="online">Online Gateway</option>
                </SearchableSelect>
                <span className="mt-1 block text-[13px] text-default-500">
                  Initial status (auto): <strong>{['cheque', 'dd'].includes(collectForm.method) ? 'Pending Clearance' : collectForm.method === 'online' ? 'Awaiting Payment' : 'Paid'}</strong>
                </span>
              </label>
            </div>
            <label className="block text-sm font-medium">Reference / UTR / Cheque No
              <input maxLength={150} className="form-input mt-1 w-full" value={collectForm.reference} onChange={(e) => setCollectForm({ ...collectForm, reference: e.target.value })} />
            </label>
            <label className="block text-sm font-medium">Notes
              <input maxLength={500} className="form-input mt-1 w-full" value={collectForm.notes} onChange={(e) => setCollectForm({ ...collectForm, notes: e.target.value })} />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowCollectModal(false)} className="btn border border-default-200">Cancel</button>
              <button
                type="submit"
                disabled={
                  isCollecting ||
                  (() => {
                    const activeSum = collectSummaries.find((s) => s.application_id === collectForm.application_id) || collectSummaries[0];
                    return Boolean(activeSum && Number(activeSum.balance_due) <= 0.005);
                  })()
                }
                className="btn bg-primary text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isCollecting ? 'Saving...' : 'Collect & Generate Receipt'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit / Correct Payment Modal */}
      {editTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setEditTarget(null); }}>
          <form onSubmit={(e) => void handleUpdatePayment(e)} className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">Correct Payment Entry</h2>
              <button type="button" onClick={() => setEditTarget(null)}><LuX className="size-4" /></button>
            </div>
            <label className="block text-sm font-medium">Amount (INR)
              <input type="number" min="1" max={MAX_FEE_AMOUNT} step="0.01" required className="form-input mt-1 w-full" value={editForm.amount} onChange={(e) => setEditForm({ ...editForm, amount: e.target.value })} />
            </label>
            <label className="block text-sm font-medium">Payment Mode
              <SearchableSelect className="form-input mt-1 w-full" value={editForm.method} onChange={(e) => setEditForm({ ...editForm, method: e.target.value })}>
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="cheque">Cheque</option>
                <option value="card">Card</option>
                <option value="online">Online</option>
              </SearchableSelect>
            </label>
            <label className="block text-sm font-medium">Payment Date
              <input type="date" className="form-input mt-1 w-full" value={editForm.paid_at} onChange={(e) => setEditForm({ ...editForm, paid_at: e.target.value })} />
            </label>
            <label className="block text-sm font-medium">Reference
              <input maxLength={150} className="form-input mt-1 w-full" value={editForm.reference} onChange={(e) => setEditForm({ ...editForm, reference: e.target.value })} />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditTarget(null)} className="btn border border-default-200">Cancel</button>
              <button type="submit" disabled={isUpdatingPay} className="btn bg-primary text-white">{isUpdatingPay ? 'Saving...' : 'Save Correction'}</button>
            </div>
          </form>
        </div>
      )}

      {/* Cancel / Void Modal */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setCancelTarget(null); }}>
          <form onSubmit={(e) => void handleCancelPayment(e)} className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-rose-700">Void Payment ({cancelTarget.receipt_no || cancelTarget.student_name})</h2>
              <button type="button" onClick={() => setCancelTarget(null)}><LuX className="size-4" /></button>
            </div>
            <label className="block text-sm font-medium">Cancellation Reason *
              <textarea required minLength={3} maxLength={500} rows={3} className="form-input mt-1 w-full" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCancelTarget(null)} className="btn border border-default-200">Back</button>
              <button type="submit" disabled={isCancellingPay} className="btn bg-rose-600 text-white">{isCancellingPay ? 'Cancelling...' : 'Confirm Void'}</button>
            </div>
          </form>
        </div>
      )}
    </>
  );
};

export default FeesAndPaymentsPage;
