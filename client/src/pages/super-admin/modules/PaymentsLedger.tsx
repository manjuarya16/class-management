import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { CalendarDays, CreditCard, Download, Search, Trash2 } from 'lucide-react';
import { jsPDF } from 'jspdf';
import {
  createPlatformBillingOrder,
  getOfflinePackagePaymentProof,
  reviewOfflinePackagePayment,
  verifyPlatformBillingPayment,
  type OfflinePackagePaymentProof,
} from '@/services/platformBillingPaymentService';
import { openRazorpayCheckout } from '@/utils/razorpayCheckout';
import SuperAdminTablePagination from './SuperAdminTablePagination';

interface PaymentRecord {
  id: string;
  data: Record<string, unknown>;
}

interface PaymentFilters {
  search: string;
  status: string;
  dueFrom: string;
  dueTo: string;
}

interface PaymentsLedgerProps {
  records: PaymentRecord[];
  loading: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canCollect: boolean;
  onPaymentComplete: () => Promise<void>;
  onDelete: (record: PaymentRecord) => void;
}

const pageSize = 7;

const getString = (value: unknown): string => typeof value === 'string' || typeof value === 'number'
  ? String(value)
  : '';

const dateKey = (value: unknown): string => getString(value).slice(0, 10);

const getPaymentMethodLabel = (value: unknown): string => {
  const method = getString(value);
  switch (method) {
    case 'package_offline':
      return 'Package · Offline proof';
    case 'package_razorpay':
      return 'Package · Razorpay';
    case 'package_installment':
      return 'Package · Installment';
    default:
      return method || '—';
  }
};

const formatDate = (value: unknown): string => {
  const key = dateKey(value);
  if (!key) return '—';
  const date = new Date(`${key}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? '—'
    : new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
};

const formatAmount = (amount: unknown, currency: unknown): string => {
  const numericAmount = Number(amount);
  const currencyCode = getString(currency).toUpperCase();
  if (!Number.isFinite(numericAmount) || !/^[A-Z]{3}$/.test(currencyCode)) return 'Amount unavailable';
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: currencyCode,
      maximumFractionDigits: 2,
    }).format(numericAmount);
  } catch {
    return `${currencyCode} ${numericAmount.toFixed(2)}`;
  }
};

const getStatusClass = (status: string): string => {
  switch (status.toLowerCase()) {
    case 'paid':
      return 'border-emerald-200 bg-emerald-50 text-emerald-700';
    case 'pending':
      return 'border-amber-200 bg-amber-50 text-amber-700';
    case 'failed':
    case 'refunded':
      return 'border-rose-200 bg-rose-50 text-rose-700';
    case 'void':
      return 'border-slate-200 bg-slate-100 text-slate-600';
    default:
      return 'border-primary/20 bg-primary/10 text-primary';
  }
};

const emptyFilters: PaymentFilters = { search: '', status: '', dueFrom: '', dueTo: '' };

const PaymentsLedger = ({
  records,
  loading,
  canEdit,
  canDelete,
  canCollect,
  onPaymentComplete,
  onDelete,
}: PaymentsLedgerProps) => {
  const [draftFilters, setDraftFilters] = useState<PaymentFilters>(emptyFilters);
  const [filters, setFilters] = useState<PaymentFilters>(emptyFilters);
  const [page, setPage] = useState(1);
  const [processingPaymentId, setProcessingPaymentId] = useState<string | null>(null);
  const [paymentError, setPaymentError] = useState('');
  const [paymentNotice, setPaymentNotice] = useState('');
  const [proofPayment, setProofPayment] = useState<OfflinePackagePaymentProof | null>(null);
  const [proofPaymentId, setProofPaymentId] = useState<string | null>(null);
  const [proofLoading, setProofLoading] = useState(false);
  const [proofReviewNote, setProofReviewNote] = useState('');
  const [proofReviewBusy, setProofReviewBusy] = useState(false);
  const today = new Date().toLocaleDateString('en-CA');

  const counts = useMemo(() => {
    const paid = records.filter((record) => getString(record.data.status).toLowerCase() === 'paid').length;
    const pending = records.filter((record) => getString(record.data.status).toLowerCase() === 'pending').length;
    const overdue = records.filter((record) => {
      const dueDate = dateKey(record.data.due_date);
      return getString(record.data.status).toLowerCase() === 'pending' && dueDate && dueDate < today;
    }).length;
    return { total: records.length, paid, pending, overdue };
  }, [records, today]);

  const filteredRecords = useMemo(() => {
    const searchTerm = filters.search.trim().toLowerCase();
    return records.filter((record) => {
      const status = getString(record.data.status).toLowerCase();
      const dueDate = dateKey(record.data.due_date);
      if (filters.status && status !== filters.status) return false;
      if (filters.dueFrom && (!dueDate || dueDate < filters.dueFrom)) return false;
      if (filters.dueTo && (!dueDate || dueDate > filters.dueTo)) return false;
      if (!searchTerm) return true;

      return [
        record.data.invoice_number,
        record.data.institution_name,
        record.data.reference_number,
        record.data.payment_method,
        record.data.amount,
        record.data.status,
      ].some((value) => getString(value).toLowerCase().includes(searchTerm));
    });
  }, [filters, records]);

  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / pageSize));
  const visibleRecords = filteredRecords.slice((page - 1) * pageSize, page * pageSize);
  const firstItem = filteredRecords.length === 0 ? 0 : (page - 1) * pageSize + 1;
  const lastItem = Math.min(page * pageSize, filteredRecords.length);

  useEffect(() => {
    setPage((current) => Math.min(current, totalPages));
  }, [totalPages]);

  const updateDraft = (key: keyof PaymentFilters, value: string) => {
    setDraftFilters((current) => ({ ...current, [key]: value }));
  };

  const applyFilters = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFilters(draftFilters);
    setPage(1);
  };

  const clearFilters = () => {
    setDraftFilters(emptyFilters);
    setFilters(emptyFilters);
    setPage(1);
  };

  const startOnlinePayment = async (record: PaymentRecord) => {
    setProcessingPaymentId(record.id);
    setPaymentError('');
    setPaymentNotice('');
    try {
      const order = await createPlatformBillingOrder(record.id);
      if (order.already_paid) {
        setPaymentNotice(`Invoice ${order.invoice_number || ''} is already paid. The ledger has been refreshed.`);
        await onPaymentComplete();
        return;
      }
      if (!order.key_id || !order.order_id || !order.amount || !order.currency) {
        throw new Error('The server returned incomplete Razorpay checkout details.');
      }

      const result = await openRazorpayCheckout({
        key: order.key_id,
        amount: order.amount,
        currency: order.currency,
        name: 'Class Management Platform',
        description: `Invoice ${order.invoice_number || ''}`,
        order_id: order.order_id,
        prefill: {
          name: order.institution_name || undefined,
          email: order.institution_email || undefined,
        },
        theme: { color: '#2563eb' },
      });
      if (!result) {
        setPaymentNotice('Checkout was closed. This invoice is still pending and can be paid later.');
        return;
      }

      await verifyPlatformBillingPayment(record.id, result);
      setPaymentNotice('Payment verified successfully. The ledger has been refreshed.');
      await onPaymentComplete();
    } catch (error: unknown) {
      setPaymentError(error instanceof Error ? error.message : 'Unable to complete online payment.');
    } finally {
      setProcessingPaymentId(null);
    }
  };

  const openOfflineProof = async (record: PaymentRecord) => {
    setProofPaymentId(record.id);
    setProofPayment(null);
    setProofReviewNote('');
    setPaymentError('');
    setProofLoading(true);
    try {
      setProofPayment(await getOfflinePackagePaymentProof(record.id));
    } catch (error: unknown) {
      setPaymentError(error instanceof Error ? error.message : 'Unable to load payment proof.');
      setProofPaymentId(null);
    } finally {
      setProofLoading(false);
    }
  };

  const reviewOfflineProof = async (decision: 'approved' | 'rejected') => {
    if (!proofPaymentId || proofReviewBusy) return;
    setProofReviewBusy(true);
    setPaymentError('');
    try {
      await reviewOfflinePackagePayment(proofPaymentId, decision, proofReviewNote.trim() || undefined);
      setProofPayment(null);
      setProofPaymentId(null);
      setPaymentNotice(decision === 'approved'
        ? 'Offline payment verified. The payment ledger has been refreshed.'
        : 'Payment proof rejected. The institute can upload a corrected proof.');
      try {
        await onPaymentComplete();
      } catch {
        setPaymentError('The proof review was saved, but the ledger could not refresh. Reload the page to see the latest status.');
      }
    } catch (error: unknown) {
      setPaymentError(error instanceof Error ? error.message : 'Unable to review payment proof.');
    } finally {
      setProofReviewBusy(false);
    }
  };

  const downloadInvoice = (record: PaymentRecord) => {
    setPaymentError('');
    setPaymentNotice('');
    try {
      const invoiceNumber = getString(record.data.invoice_number).trim();
      const institutionName = getString(record.data.institution_name).trim();
      const institutionType = getString(record.data.institution_type).trim();
      const registrationNumber = getString(record.data.institution_registration_no).trim();
      const institutionEmail = getString(record.data.institution_email).trim();
      const institutionPhone = getString(record.data.institution_phone).trim();
      const institutionWebsite = getString(record.data.institution_website).trim();
      const subscriptionStatus = getString(record.data.subscription_status).toLowerCase();
      const amount = Number(record.data.amount);
      const currencyCode = getString(record.data.currency).toUpperCase();
      if (subscriptionStatus === 'trial') {
        throw new Error('Invoices are not generated for trial subscriptions.');
      }
      if (!invoiceNumber) throw new Error('This payment record has no invoice number.');
      if (!Number.isFinite(amount) || amount < 0 || !/^[A-Z]{3}$/.test(currencyCode)) {
        throw new Error('This invoice has an invalid amount or currency.');
      }

      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pageWidth = pdf.internal.pageSize.getWidth();
      const margin = 18;
      const right = pageWidth - margin;
      const amountText = formatAmount(amount, currencyCode);
      const statusValue = getString(record.data.status).toLowerCase();
      const status = statusValue.replaceAll('_', ' ').toUpperCase() || 'UNKNOWN';
      const paymentMethod = getPaymentMethodLabel(record.data.payment_method);
      const packageName = getString(record.data.package_name).trim();
      const isPackagePayment = record.data.is_package_payment === true
        || getString(record.data.payment_method).startsWith('package_')
        || Boolean(getString(record.data.package_plan_id))
        || Boolean(packageName);
      const installmentNumber = Number(record.data.installment_number);
      const installmentCount = Number(record.data.installment_count);
      const hasInstallmentDetails = Number.isInteger(installmentNumber)
        && installmentNumber > 0
        && Number.isInteger(installmentCount)
        && installmentCount > 0;
      const amountPaid = Number(record.data.paid_amount);
      const amountPending = Number(record.data.pending_amount);
      if (!Number.isFinite(amountPaid) || amountPaid < 0 || !Number.isFinite(amountPending) || amountPending < 0) {
        throw new Error('This invoice is missing its paid and pending amount details. Apply the latest billing migration and reload.');
      }
      const description = isPackagePayment
        ? packageName ? `Platform package payment - ${packageName}` : 'Platform package payment'
        : record.data.subscription_id
          ? 'Platform subscription invoice'
          : 'Platform services';

      pdf.setFillColor(6, 78, 59);
      pdf.rect(0, 0, pageWidth, 46, 'F');
      pdf.setFillColor(16, 185, 129);
      pdf.rect(0, 44, pageWidth, 2, 'F');
      pdf.setTextColor(255, 255, 255);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(15);
      pdf.text('CLASS MANAGEMENT PLATFORM', margin, 17);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(9);
      pdf.text('PLATFORM SERVICES', margin, 25);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(22);
      pdf.text('INVOICE', right, 17, { align: 'right' });
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(10);
      pdf.text(`Invoice no. ${invoiceNumber}`, right, 26, { align: 'right' });

      pdf.setTextColor(6, 78, 59);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(10);
      pdf.text('BILL TO', margin, 57);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(12);
      const institutionNameLines = pdf.splitTextToSize(institutionName || 'Institution', 90) as string[];
      pdf.setTextColor(15, 23, 42);
      pdf.text(institutionNameLines, margin, 65);

      const recipientDetails = [
        institutionType
          ? `Organization type: ${institutionType.toLowerCase() === 'ngo' ? 'NGO' : institutionType}`
          : '',
        registrationNumber ? `Registration no.: ${registrationNumber}` : '',
        institutionEmail ? `Email: ${institutionEmail}` : '',
        institutionPhone ? `Phone: ${institutionPhone}` : '',
        institutionWebsite ? `Website: ${institutionWebsite}` : '',
      ].filter(Boolean);
      let recipientY = 65 + institutionNameLines.length * 5 + 3;
      pdf.setFontSize(9);
      pdf.setTextColor(71, 85, 105);
      for (const detail of recipientDetails) {
        const detailLines = pdf.splitTextToSize(detail, 95) as string[];
        pdf.text(detailLines, margin, recipientY);
        recipientY += detailLines.length * 4.5;
      }

      const metadata: Array<[string, string]> = [
        ['Invoice date', formatDate(record.data.created_at || new Date().toISOString())],
        ['Status', status],
        ...(isPackagePayment && hasInstallmentDetails
          ? [['Installment', `${installmentNumber} of ${installmentCount}`] as [string, string]]
          : []),
        [
          isPackagePayment ? 'Installment due date' : 'Due date',
          getString(record.data.due_date).trim()
            ? formatDate(record.data.due_date)
            : isPackagePayment ? 'Not set' : '—',
        ],
        ['Amount paid', formatAmount(amountPaid, currencyCode)],
        ['Amount pending', formatAmount(amountPending, currencyCode)],
        ['Paid date', formatDate(record.data.paid_at)],
      ];
      let metadataY = 57;
      for (const [label, value] of metadata) {
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(9);
        pdf.setTextColor(100, 116, 139);
        pdf.text(label, right - 58, metadataY);
        pdf.setFont('helvetica', 'normal');
        pdf.setTextColor(15, 23, 42);
        pdf.text(value, right, metadataY, { align: 'right' });
        metadataY += 8;
      }

      const tableTop = Math.max(118, recipientY + 8, metadataY + 5);
      pdf.setFillColor(241, 245, 249);
      pdf.roundedRect(margin, tableTop, pageWidth - margin * 2, 12, 2, 2, 'F');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9);
      pdf.setTextColor(71, 85, 105);
      pdf.text('DESCRIPTION', margin + 4, tableTop + 8);
      pdf.text('AMOUNT', right - 4, tableTop + 8, { align: 'right' });

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(10);
      pdf.setTextColor(15, 23, 42);
      const descriptionLines = pdf.splitTextToSize(description, 110) as string[];
      pdf.text(descriptionLines, margin + 4, tableTop + 23);
      pdf.text(amountText, right - 4, tableTop + 23, { align: 'right' });
      const rowBottom = tableTop + 17 + Math.max(descriptionLines.length * 5, 6);
      pdf.setDrawColor(226, 232, 240);
      pdf.line(margin, rowBottom, right, rowBottom);

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(11);
      pdf.text('TOTAL', right - 48, rowBottom + 12);
      pdf.setFontSize(14);
      pdf.text(amountText, right - 4, rowBottom + 12, { align: 'right' });

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(9);
      pdf.setTextColor(71, 85, 105);
      pdf.text(`Payment method: ${paymentMethod}`, margin, rowBottom + 28);
      const reference = getString(record.data.reference_number);
      if (reference) pdf.text(`Reference: ${reference}`, margin, rowBottom + 36);
      pdf.setFontSize(8);
      pdf.text('Computer-generated invoice. Please quote the invoice number for billing enquiries.', margin, 276);

      const safeInvoiceNumber = invoiceNumber.replace(/[^\w.-]+/g, '-');
      pdf.save(`${safeInvoiceNumber || record.id}.pdf`);
      setPaymentNotice(`Invoice ${invoiceNumber} downloaded.`);
    } catch (error: unknown) {
      setPaymentError(error instanceof Error ? error.message : 'Unable to generate this invoice PDF.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Total invoices', value: counts.total, className: 'text-slate-900' },
          { label: 'Paid', value: counts.paid, className: 'text-emerald-700' },
          { label: 'Pending', value: counts.pending, className: 'text-amber-700' },
          { label: 'Overdue', value: counts.overdue, className: 'text-rose-700' },
        ].map((item) => (
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" key={item.label}>
            <p className="text-sm font-medium text-slate-500">{item.label}</p>
            <p className={`mt-2 text-2xl font-semibold ${item.className}`}>{item.value}</p>
          </div>
        ))}
      </div>

      <div className="flex items-start gap-3 rounded-xl border border-blue-100 bg-blue-50 p-4 text-sm text-blue-900">
        <CalendarDays aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <p>Standard invoices can be paid through the platform Razorpay account. Package offline proofs are reviewed here, and package installments are collected through the institute package page. Online payments are marked paid only after verification.</p>
      </div>
      {paymentError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800" role="alert">
          {paymentError}
        </div>
      )}
      {paymentNotice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800" role="status">
          {paymentNotice}
        </div>
      )}

      <form
        className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 xl:grid-cols-5"
        onSubmit={applyFilters}
      >
        <label className="text-xs font-medium text-slate-600">
          Search payments
          <span className="relative mt-1 block">
            <Search aria-hidden="true" className="absolute left-3 top-2.5 size-4 text-slate-400" />
            <input
              className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
              onChange={(event) => updateDraft('search', event.target.value)}
              placeholder="Invoice, institution, reference"
              value={draftFilters.search}
            />
          </span>
        </label>
        <label className="text-xs font-medium text-slate-600">
          Status
          <select
            className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
            onChange={(event) => updateDraft('status', event.target.value)}
            value={draftFilters.status}
          >
            <option value="">All statuses</option>
            <option value="pending">Pending</option>
            <option value="paid">Paid</option>
            <option value="failed">Failed</option>
            <option value="refunded">Refunded</option>
            <option value="void">Void</option>
          </select>
        </label>
        <label className="text-xs font-medium text-slate-600">
          Due from
          <input
            className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
            onChange={(event) => updateDraft('dueFrom', event.target.value)}
            type="date"
            value={draftFilters.dueFrom}
          />
        </label>
        <label className="text-xs font-medium text-slate-600">
          Due to
          <input
            className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
            onChange={(event) => updateDraft('dueTo', event.target.value)}
            type="date"
            value={draftFilters.dueTo}
          />
        </label>
        <div className="flex items-end gap-2">
          <button className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-blue-600" type="submit">
            Apply
          </button>
          <button
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
            onClick={clearFilters}
            type="button"
          >
            Clear
          </button>
        </div>
      </form>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-1 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-semibold text-slate-900">Payment records</h2>
            <p className="mt-1 text-xs text-slate-500">{filteredRecords.length} matching invoices</p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="bg-default-100 text-sm text-default-700">
              <tr>
                <th className="px-5 py-3 font-semibold">Invoice</th>
                <th className="px-5 py-3 font-semibold">Institution</th>
                <th className="px-5 py-3 font-semibold">Amount</th>
                <th className="px-5 py-3 font-semibold">Status</th>
                <th className="px-5 py-3 font-semibold">Method / Reference</th>
                <th className="px-5 py-3 font-semibold">Due date</th>
                <th className="px-5 py-3 font-semibold">Paid date</th>
                <th className="px-5 py-3 text-right font-semibold">Invoice / Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-default-200">
              {loading ? (
                <tr>
                  <td className="px-5 py-12 text-center text-slate-500" colSpan={8}>
                    Loading payments…
                  </td>
                </tr>
              ) : visibleRecords.length === 0 ? (
                <tr>
                  <td className="px-5 py-12 text-center text-slate-500" colSpan={8}>
                    {records.length === 0 ? 'No payment records yet.' : 'No payments match these filters.'}
                  </td>
                </tr>
              ) : visibleRecords.map((record) => {
                const status = getString(record.data.status) || 'unknown';
                const reference = getString(record.data.reference_number);
                const paymentMethod = getString(record.data.payment_method);
                const isLegacyPackagePayment = getString(record.data.notes).startsWith('{"purpose":"package_upgrade"');
                const isPackagePayment = paymentMethod.startsWith('package_') || isLegacyPackagePayment;
                const isTrialSubscription = getString(record.data.subscription_status).toLowerCase() === 'trial';
                return (
                  <tr className="transition hover:bg-default-50" key={record.id}>
                    <td className="px-5 py-4 font-medium text-slate-900">{getString(record.data.invoice_number) || '—'}</td>
                    <td className="px-5 py-4 text-slate-700">{getString(record.data.institution_name) || '—'}</td>
                    <td className="whitespace-nowrap px-5 py-4 font-semibold text-slate-900">
                      {formatAmount(record.data.amount, record.data.currency)}
                    </td>
                    <td className="px-5 py-4">
                      <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-medium capitalize ${getStatusClass(status)}`}>
                        {status.replaceAll('_', ' ')}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-slate-600">
                      <span className="block">{getPaymentMethodLabel(record.data.payment_method)}</span>
                      {reference && (
                        <span className="mt-1 block text-xs text-slate-400">{reference}</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-5 py-4 text-slate-600">{formatDate(record.data.due_date)}</td>
                    <td className="whitespace-nowrap px-5 py-4 text-slate-600">{formatDate(record.data.paid_at)}</td>
                    <td className="px-5 py-3.5 text-right">
                        <div className="flex items-center justify-end gap-2">
                          {isTrialSubscription && (
                            <span
                              className="text-xs font-medium text-slate-500"
                              title="Invoice downloads are unavailable for trial subscriptions"
                            >
                              Trial — no invoice
                            </span>
                          )}
                          {!isTrialSubscription && (
                            <button
                              aria-label={`Download invoice ${getString(record.data.invoice_number) || 'record'} as PDF`}
                              className="inline-flex size-9 items-center justify-center rounded-md text-default-600 transition hover:bg-emerald-50 hover:text-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                              onClick={() => downloadInvoice(record)}
                              title="Download invoice PDF"
                              type="button"
                            >
                              <Download aria-hidden="true" className="size-4" />
                            </button>
                          )}
                          {canEdit && paymentMethod === 'package_offline' && status.toLowerCase() === 'pending' && (
                            <button
                              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 px-3 py-2 text-xs font-semibold text-amber-800 transition hover:bg-amber-50 disabled:cursor-not-allowed disabled:opacity-60"
                              disabled={proofLoading || proofReviewBusy}
                              onClick={() => void openOfflineProof(record)}
                              type="button"
                            >
                              {proofPaymentId === record.id ? 'Loading proof…' : 'Review proof'}
                            </button>
                          )}
                          {canCollect && !isPackagePayment && status.toLowerCase() === 'pending' && (
                            <button
                              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 px-3 py-2 text-xs font-semibold text-blue-700 transition hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-60"
                              disabled={processingPaymentId !== null}
                              onClick={() => void startOnlinePayment(record)}
                              type="button"
                            >
                              <CreditCard aria-hidden="true" className="size-4" />
                              {processingPaymentId === record.id ? 'Processing…' : 'Pay online'}
                            </button>
                          )}
                          {!isPackagePayment && canDelete && (
                            <div className="flex items-center gap-1">
                              <button
                                aria-label={`Delete invoice ${getString(record.data.invoice_number) || 'record'}`}
                                className="inline-flex size-9 items-center justify-center rounded-md text-rose-600 transition hover:bg-rose-50 hover:text-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                                onClick={() => onDelete(record)}
                                title="Delete"
                                type="button"
                              >
                                <Trash2 aria-hidden="true" className="size-4" />
                              </button>
                            </div>
                          )}
                        </div>
                      </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {filteredRecords.length > 0 && (
          <SuperAdminTablePagination
            firstItem={firstItem}
            lastItem={lastItem}
            onPageChange={setPage}
            page={page}
            totalItems={filteredRecords.length}
            totalPages={totalPages}
          />
        )}
      </section>
      {proofPaymentId && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/50 p-4">
          <section
            aria-labelledby="offline-proof-review-title"
            aria-modal="true"
            className="my-auto w-full max-w-2xl rounded-2xl bg-white p-5 shadow-xl sm:p-7"
            role="dialog"
          >
            <div className="mb-5 flex items-start justify-between gap-4">
              <div>
                <h2 className="text-xl font-semibold text-slate-900" id="offline-proof-review-title">Review Offline Payment</h2>
                {proofPayment && (
                  <p className="mt-1 text-sm text-slate-500">
                    {proofPayment.invoice_number} · {proofPayment.package_name} · installment {proofPayment.installment_number}/{proofPayment.installment_count} · {formatAmount(proofPayment.amount, proofPayment.currency)}
                  </p>
                )}
              </div>
              <button
                aria-label="Close payment proof review"
                className="rounded-lg px-3 py-1 text-slate-500 hover:bg-slate-100"
                disabled={proofReviewBusy}
                onClick={() => { setProofPaymentId(null); setProofPayment(null); }}
                type="button"
              >
                Close
              </button>
            </div>
            {proofLoading && <p className="py-10 text-center text-sm text-slate-500">Loading payment proof…</p>}
            {proofPayment && (
              <>
                {proofPayment.content_type.startsWith('image/') ? (
                  <img
                    alt={`Payment proof for ${proofPayment.invoice_number}`}
                    className="max-h-[55vh] w-full rounded-xl border border-slate-200 object-contain"
                    src={proofPayment.proof_data_url}
                  />
                ) : (
                  <a
                    className="block rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm font-medium text-blue-800 underline"
                    href={proofPayment.proof_data_url}
                    rel="noreferrer"
                    target="_blank"
                  >
                    Open PDF proof: {proofPayment.file_name}
                  </a>
                )}
                {proofPayment.status === 'rejected' && (
                  <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800" role="status">
                    This proof was already rejected. The institute must submit a corrected proof before it can be approved.
                  </p>
                )}
                <label className="mt-4 block text-sm font-medium text-slate-700">
                  Review note (optional)
                  <textarea
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    maxLength={1000}
                    onChange={(event) => setProofReviewNote(event.target.value)}
                    rows={3}
                    value={proofReviewNote}
                  />
                </label>
                {proofPayment.status === 'pending' && (
                  <div className="mt-5 flex flex-col-reverse justify-end gap-2 sm:flex-row">
                  <button
                    className="rounded-lg border border-rose-200 px-4 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-60"
                    disabled={proofReviewBusy}
                    onClick={() => void reviewOfflineProof('rejected')}
                    type="button"
                  >
                    Reject proof
                  </button>
                  <button
                    className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                    disabled={proofReviewBusy}
                    onClick={() => void reviewOfflineProof('approved')}
                    type="button"
                  >
                    {proofReviewBusy ? 'Saving review…' : 'Approve & verify payment'}
                  </button>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
};

export default PaymentsLedger;
