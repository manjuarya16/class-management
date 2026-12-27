import { useEffect, useState } from 'react';
import axios from 'axios';
import { LuCalendarDays, LuCheckCheck, LuCreditCard, LuCrown, LuGoal, LuGraduationCap, LuLandmark, LuLuggage, LuPaperclip, LuX } from 'react-icons/lu';
import { API } from '@/config';
import { showError, showSuccess, showWarning } from '@/utils/swal';
import {
  getPackageOfflinePaymentProof,
  getPackageInstallments,
  submitPackageOfflinePayment,
  type PackageInstallment,
  type PackageOfflinePaymentProof,
} from '@/services/platformPackagePaymentService';

type PricingTier = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  amount: string;
  currency: string;
  billing_interval: string;
  features: unknown;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
  trial_days: number;
};

type PricingTiersResponse = {
  success: boolean;
  message?: string;
  data?: PricingTier[];
};

type CurrentSubscription = {
  id: string;
  pricing_tier_id: string;
  status: string;
  name: string;
  amount: string;
  currency: string;
  billing_interval: string;
  sort_order: number;
};

type CurrentSubscriptionResponse = {
  success: boolean;
  message?: string;
  data: CurrentSubscription | null;
};

type PackageOrderResponse = {
  success: boolean;
  message?: string;
  data?: {
    key_id: string;
    order_id: string;
    amount: number;
    currency: string;
    package_name: string;
  };
};

type InstallmentsResponse = {
  success: boolean;
  message?: string;
  data?: PackageInstallment[];
};

type PaymentChoice = 'online' | 'offline' | 'emi';

const loadRazorpayCheckout = (): Promise<boolean> => new Promise(resolve => {
  if ((window as any).Razorpay) return resolve(true);
  const script = document.createElement('script');
  script.src = 'https://checkout.razorpay.com/v1/checkout.js';
  script.onload = () => resolve(true);
  script.onerror = () => resolve(false);
  document.body.appendChild(script);
});

const planIcons = [LuGoal, LuGraduationCap, LuCrown, LuLuggage];

const formatPrice = (amount: string, currency: string): string => {
  const numericAmount = Number(amount);
  const currencyCode = currency.toUpperCase();
  if (!Number.isFinite(numericAmount) || !/^[A-Z]{3}$/.test(currencyCode)) return 'Price unavailable';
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

const getPaymentMethodLabel = (method: string | null): string => {
  switch (method) {
    case 'package_razorpay':
    case 'razorpay':
      return 'Razorpay';
    case 'package_offline':
      return 'Offline payment';
    case 'package_installment':
      return 'Awaiting payment';
    default:
      return method?.replaceAll('_', ' ') || 'Not recorded';
  }
};

const getBillingInterval = (value: string): string => {
  switch (value) {
    case 'monthly':
      return 'per month';
    case 'quarterly':
      return 'per quarter';
    case 'yearly':
      return 'per year';
    case 'one_time':
      return 'one-time';
    default:
      return 'Billing interval unavailable';
  }
};

const getFeatures = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((feature): feature is string => typeof feature === 'string') : [];

const readFileAsDataUrl = (file: File): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => typeof reader.result === 'string'
    ? resolve(reader.result)
    : reject(new Error('Unable to read the selected payment proof.'));
  reader.onerror = () => reject(new Error('Unable to read the selected payment proof.'));
  reader.readAsDataURL(file);
});

const formatPaymentDate = (value: string | null): string => {
  if (!value) return '—';
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? '—'
    : new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
};

const Pricing = () => {
  const [tiers, setTiers] = useState<PricingTier[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState<'pricing' | 'history'>('pricing');
  const [busyTierId, setBusyTierId] = useState<string | null>(null);
  const [currentSubscription, setCurrentSubscription] = useState<CurrentSubscription | null>(null);
  const [installments, setInstallments] = useState<PackageInstallment[]>([]);
  const [paymentHistoryLoading, setPaymentHistoryLoading] = useState(true);
  const [paymentHistoryError, setPaymentHistoryError] = useState('');
  const [selectedTier, setSelectedTier] = useState<PricingTier | null>(null);
  const [selectedInstallment, setSelectedInstallment] = useState<PackageInstallment | null>(null);
  const [selectedTransaction, setSelectedTransaction] = useState<PackageInstallment | null>(null);
  const [proofLoadingId, setProofLoadingId] = useState<string | null>(null);
  const [viewingProof, setViewingProof] = useState<PackageOfflinePaymentProof | null>(null);
  const [paymentChoice, setPaymentChoice] = useState<PaymentChoice>('online');
  const [emiPaymentMethod, setEmiPaymentMethod] = useState<'online' | 'offline'>('online');
  const [emiCount, setEmiCount] = useState(3);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [submittingPayment, setSubmittingPayment] = useState(false);

  const refreshInstallments = async () => {
    setPaymentHistoryLoading(true);
    try {
      setInstallments(await getPackageInstallments());
      setPaymentHistoryError('');
    } catch (reason: unknown) {
      const message = axios.isAxiosError<InstallmentsResponse>(reason)
        ? reason.response?.data?.message || 'Unable to load payment history.'
        : reason instanceof Error ? reason.message : 'Unable to load payment history.';
      setPaymentHistoryError(message);
    } finally {
      setPaymentHistoryLoading(false);
    }
  };

  const viewPaymentProof = async (paymentId: string) => {
    if (proofLoadingId) return;
    setProofLoadingId(paymentId);
    try {
      setViewingProof(await getPackageOfflinePaymentProof(paymentId));
    } catch (reason: unknown) {
      const message = axios.isAxiosError<{ message?: string }>(reason)
        ? reason.response?.data?.message || 'Unable to load payment proof.'
        : reason instanceof Error ? reason.message : 'Unable to load payment proof.';
      showError('Payment Proof Unavailable', message);
    } finally {
      setProofLoadingId(null);
    }
  };

  useEffect(() => {
    let active = true;
    Promise.all([
      API.get<PricingTiersResponse>('/public/pricing-tiers'),
      API.get<CurrentSubscriptionResponse>('/payment-gateway/package/current'),
    ])
      .then(([{ data }, currentResponse]) => {
        if (!data.success || !Array.isArray(data.data)) {
          throw new Error(data.message || 'Unable to load pricing packages.');
        }
        if (!currentResponse.data.success) throw new Error(currentResponse.data.message || 'Unable to load the current package.');
        if (active) setTiers(data.data);
        if (active) setCurrentSubscription(currentResponse.data.data);
      })
      .catch((reason: unknown) => {
        if (!active) return;
        setError(axios.isAxiosError<PricingTiersResponse>(reason)
          ? reason.response?.data?.message || 'Unable to load pricing packages.'
          : reason instanceof Error ? reason.message : 'Unable to load pricing packages.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    void refreshInstallments();
    return () => { active = false; };
  }, []);

  const closePaymentDialog = () => {
    if (submittingPayment || busyTierId) return;
    setSelectedTier(null);
    setSelectedInstallment(null);
    setProofFile(null);
  };

  const openTierPaymentDialog = (tier: PricingTier) => {
    setSelectedTier(tier);
    setSelectedInstallment(null);
    setPaymentChoice('online');
    setEmiPaymentMethod('online');
    setEmiCount(3);
    setProofFile(null);
  };

  const openInstallmentPaymentDialog = (installment: PackageInstallment) => {
    setSelectedTier(null);
    setSelectedInstallment(installment);
    setPaymentChoice('online');
    setProofFile(null);
  };

  const buyPackage = async (tier: PricingTier | undefined, count: number, paymentId?: string) => {
    if (busyTierId) return;
    if (tier && currentSubscription && ['active', 'trial'].includes(currentSubscription.status) && !isHigherPackage(tier, currentSubscription)) {
      showWarning('Package Upgrade Required', 'You can only select a package higher than your current package.');
      return;
    }
    const busyId = tier?.id || paymentId || 'package-payment';
    setBusyTierId(busyId);
    setSelectedTier(null);
    setSelectedInstallment(null);
    try {
      const scriptLoaded = await loadRazorpayCheckout();
      if (!scriptLoaded) throw new Error('Unable to load Razorpay checkout. Check your internet connection and try again.');
      const { data } = await API.post<PackageOrderResponse>('/payment-gateway/package/create-order', {
        ...(paymentId ? { payment_id: paymentId } : { pricing_tier_id: tier!.id, installment_count: count }),
      });
      if (!data.success || !data.data) throw new Error(data.message || 'Unable to start package payment.');
      const order = data.data;
      const checkout = new (window as any).Razorpay({
        key: order.key_id,
        amount: order.amount,
        currency: order.currency,
        name: 'Institute Package Upgrade',
        description: order.package_name,
        order_id: order.order_id,
        handler: async (payment: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => {
          try {
            const result = await API.post<{ success: boolean; message?: string }>('/payment-gateway/package/verify', payment);
            if (!result.data.success) throw new Error(result.data.message || 'Unable to verify the package payment.');
            let subscriptionRefreshFailed = false;
            try {
              const currentResult = await API.get<CurrentSubscriptionResponse>('/payment-gateway/package/current');
              if (currentResult.data.success) setCurrentSubscription(currentResult.data.data);
              else subscriptionRefreshFailed = true;
            } catch {
              subscriptionRefreshFailed = true;
            }
            await refreshInstallments();
            if (subscriptionRefreshFailed) {
              showWarning('Payment Verified', 'Your payment was verified. Refresh the page to update the package status.');
            } else {
              showSuccess('Payment Successful', result.data.message || `${order.package_name} package activated successfully.`);
            }
          } catch (verificationError: unknown) {
            showError('Payment Verification Failed', axios.isAxiosError<{ message?: string }>(verificationError)
              ? verificationError.response?.data?.message || 'Unable to verify the package payment.'
              : verificationError instanceof Error ? verificationError.message : 'Unable to verify the package payment.');
          } finally {
            setBusyTierId(null);
          }
        },
        modal: { ondismiss: () => setBusyTierId(null) },
        theme: { color: '#2f80ed' },
      });
      checkout.on('payment.failed', (event: { error?: { description?: string } }) => {
        setBusyTierId(null);
        showError('Payment Failed', event.error?.description || 'Razorpay could not complete this payment.');
      });
      checkout.open();
    } catch (reason: unknown) {
      setBusyTierId(null);
      const message = axios.isAxiosError<PackageOrderResponse>(reason)
        ? reason.response?.data?.message || 'Unable to start package payment.'
        : reason instanceof Error ? reason.message : 'Unable to start package payment.';
      if (message.toLowerCase().includes('session')) showWarning('Sign In Required', message);
      else showError('Payment Setup Failed', message);
    }
  };

  const submitPaymentChoice = async () => {
    if (submittingPayment || busyTierId) return;
    const offline = paymentChoice === 'offline' ||
      (paymentChoice === 'emi' && emiPaymentMethod === 'offline');
    const count = paymentChoice === 'emi' ? emiCount : 1;
    if (!offline) {
      await buyPackage(selectedTier || undefined, count, selectedInstallment?.id);
      return;
    }
    if (!proofFile) {
      showWarning('Payment Proof Required', 'Choose a JPG, PNG, WEBP, or PDF proof of payment.');
      return;
    }
    if (!['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(proofFile.type)) {
      showWarning('Unsupported File', 'Upload a JPG, PNG, WEBP, or PDF payment proof.');
      return;
    }
    if (proofFile.size > 5 * 1024 * 1024) {
      showWarning('File Too Large', 'Payment proof must be no larger than 5 MB.');
      return;
    }
    setSubmittingPayment(true);
    try {
      const proofDataUrl = await readFileAsDataUrl(proofFile);
      const message = await submitPackageOfflinePayment({
        ...(selectedInstallment ? { payment_id: selectedInstallment.id } : { pricing_tier_id: selectedTier!.id }),
        installment_count: count,
        file_name: proofFile.name,
        proof_data_url: proofDataUrl,
      });
      setSelectedTier(null);
      setSelectedInstallment(null);
      setProofFile(null);
      await refreshInstallments();
      showSuccess('Payment Proof Submitted', message);
    } catch (reason: unknown) {
      showError(
        'Payment Submission Failed',
        axios.isAxiosError<{ message?: string }>(reason)
          ? reason.response?.data?.message || 'Unable to submit offline payment proof.'
          : reason instanceof Error ? reason.message : 'Unable to submit offline payment proof.'
      );
    } finally {
      setSubmittingPayment(false);
    }
  };

  const isHigherPackage = (tier: Pick<PricingTier, 'sort_order' | 'amount' | 'billing_interval'>, current: Pick<CurrentSubscription, 'sort_order' | 'amount' | 'billing_interval'>) => {
    const monthlyPrice = (amount: string, interval: string) => Number(amount) / (interval === 'yearly' ? 12 : interval === 'quarterly' ? 3 : 1);
    return tier.sort_order > current.sort_order ||
      (tier.sort_order === current.sort_order && monthlyPrice(tier.amount, tier.billing_interval) > monthlyPrice(current.amount, current.billing_interval));
  };

  return (
    <>
      <div
        className="mb-6 flex flex-wrap gap-1 border-b border-default-200"
        role="tablist"
        aria-label="Package sections"
      >
        {(
          [
            ['pricing', 'Pricing'],
            ['history', 'Transaction History'],
          ] as const
        ).map(([tab, label]) => (
          <button
            key={tab}
            type="button"
            role="tab"
            id={tab === 'pricing' ? 'package-pricing-tab' : 'package-history-tab'}
            aria-selected={activeTab === tab}
            aria-controls={
              tab === 'pricing' ? 'package-pricing-panel' : 'package-transactions-panel'
            }
            onClick={() => setActiveTab(tab)}
            className={`-mb-px px-4 py-3 text-sm font-medium transition ${
              activeTab === tab
                ? 'border-b-2 border-primary text-primary'
                : 'border-b-2 border-transparent text-default-500 hover:text-default-800'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <section
        id="package-pricing-panel"
        role="tabpanel"
        aria-labelledby="package-pricing-tab"
        hidden={activeTab !== 'pricing'}
      >
        {loading ? (
          <div className="card mb-6 p-8 text-center text-sm text-default-500">
            Loading pricing packages...
          </div>
        ) : error ? (
          <p role="alert" className="card mb-6 p-5 text-sm text-red-700">
            {error}
          </p>
        ) : tiers.length === 0 ? (
          <div className="card mb-6 p-8 text-center text-sm text-default-500">
            No active pricing packages are available.
          </div>
        ) : (
          <div className="mx-auto mb-6 flex max-w-7xl flex-wrap justify-center gap-5">
            {tiers.map((tier, index) => {
              const Icon = planIcons[index % planIcons.length] ?? LuGraduationCap;
              const features = getFeatures(tier.features);
              const subscriptionStatus = currentSubscription?.status.trim().toLowerCase();
              const hasActiveSubscription = ['active', 'trial'].includes(subscriptionStatus ?? '');
              const isCurrent =
                currentSubscription?.pricing_tier_id.toLowerCase() === tier.id.toLowerCase() &&
                hasActiveSubscription;
              const isDowngrade = Boolean(
                currentSubscription &&
                  hasActiveSubscription &&
                  !isCurrent &&
                  !isHigherPackage(tier, currentSubscription)
              );

              return (
                <article key={tier.id} className="card relative w-full max-w-[23rem] overflow-hidden">
                  <div className="card-body flex h-full flex-col">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <h2 className="flex min-w-0 items-center gap-1.5">
                        <Icon className="size-5 shrink-0 text-primary" />
                        <span className="truncate text-lg font-semibold text-default-800">
                          {tier.name}
                        </span>
                      </h2>
                    </div>
                    {isCurrent && subscriptionStatus === 'active' && (
                      <span
                        aria-label="Active package"
                        className="absolute -right-9 top-5 z-10 w-32 rotate-45 bg-emerald-600 py-1 text-center text-xs font-semibold text-white shadow-sm"
                      >
                        Active
                      </span>
                    )}
                    <p className="mb-4 text-default-500">
                      {tier.description || 'No description provided.'}
                    </p>
                    <div className="mb-4 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                      <strong className="text-4xl font-normal text-default-800">
                        {formatPrice(tier.amount, tier.currency)}
                      </strong>
                      <small className="text-base text-default-500">
                        {getBillingInterval(tier.billing_interval)}
                      </small>
                    </div>

                    <ul className="mt-2 flex flex-col gap-3 text-sm">
                      {features.length > 0 ? (
                        features.map((feature, featureIndex) => (
                          <li
                            key={`${tier.id}-${featureIndex}`}
                            className="flex items-center gap-2.5"
                          >
                            <LuCheckCheck
                              aria-hidden="true"
                              className="size-4 shrink-0 text-success"
                            />
                            <span className="text-default-900">{feature}</span>
                          </li>
                        ))
                      ) : (
                        <li className="text-default-500">No features listed.</li>
                      )}
                    </ul>

                    <div className="mt-auto border-t border-default-200 pt-4">
                      <p className="text-sm text-default-500">
                        {tier.trial_days > 0 ? `${tier.trial_days}-day trial` : 'No trial included'}
                      </p>
                      <button
                        type="button"
                        className="btn mt-4 w-full bg-primary text-white hover:bg-primary/90"
                        disabled={Boolean(busyTierId) || isCurrent || isDowngrade}
                        onClick={() => openTierPaymentDialog(tier)}
                      >
                        {busyTierId === tier.id
                          ? 'Preparing payment...'
                          : isCurrent
                            ? 'Current Package'
                            : isDowngrade
                              ? 'Unavailable'
                              : currentSubscription
                                ? 'Upgrade'
                                : 'Buy Now'}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section
        className="card mb-6"
        id="package-transactions-panel"
        role="tabpanel"
        aria-labelledby="package-history-tab"
        hidden={activeTab !== 'history'}
      >
        <div className="card-body">
          <div className="mb-4">
            <h2 className="text-lg font-semibold text-default-800">Transaction History</h2>
            <p className="mt-1 text-sm text-default-500">
              Track offline payment verification and remaining monthly installments here.
            </p>
          </div>
          {paymentHistoryError && (
            <p className="mb-3 text-sm text-red-700" role="alert">
              {paymentHistoryError}
            </p>
          )}
          {paymentHistoryLoading ? (
            <p className="text-sm text-default-500">Loading transaction history...</p>
          ) : installments.length === 0 ? (
            <p className="text-sm text-default-500">No package transactions yet.</p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-default-200">
              <table className="w-full min-w-[760px] border-collapse text-left text-sm">
                <thead className="bg-default-50 text-default-600">
                  <tr>
                    <th className="px-4 py-3 font-medium">Package</th>
                    <th className="px-4 py-3 font-medium">Invoice</th>
                    <th className="px-4 py-3 font-medium">Due date</th>
                    <th className="px-4 py-3 font-medium">Amount</th>
                    <th className="px-4 py-3 font-medium">Payment method</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-default-200">
                  {installments.map(installment => {
                    const isAwaitingApproval = installment.proof_status === 'pending';
                    const statusLabel = installment.status === 'paid'
                      ? 'Paid'
                      : isAwaitingApproval
                        ? 'Awaiting verification'
                        : installment.proof_status === 'rejected' ? 'Proof rejected' : 'Pending';
                    const statusClass = installment.status === 'paid'
                      ? 'bg-emerald-100 text-emerald-700'
                      : isAwaitingApproval
                        ? 'bg-blue-100 text-blue-700'
                        : installment.proof_status === 'rejected'
                          ? 'bg-rose-100 text-rose-700'
                          : 'bg-amber-100 text-amber-700';
                    return (
                      <tr
                        aria-label={`View transaction ${installment.invoice_number}`}
                        className="cursor-pointer bg-white transition hover:bg-default-50 focus-within:bg-default-50"
                        key={installment.id}
                        onClick={() => setSelectedTransaction(installment)}
                        onKeyDown={event => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            setSelectedTransaction(installment);
                          }
                        }}
                        tabIndex={0}
                      >
                        <td className="px-4 py-3 font-medium text-default-800">
                          {installment.package_name} · {installment.installment_number}/{installment.installment_count}
                        </td>
                        <td className="px-4 py-3 text-default-500">{installment.invoice_number}</td>
                        <td className="px-4 py-3 text-default-500">{formatPaymentDate(installment.due_date)}</td>
                        <td className="px-4 py-3 text-default-800">{formatPrice(installment.amount, installment.currency)}</td>
                        <td className="px-4 py-3 text-default-500">{getPaymentMethodLabel(installment.payment_method)}</td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${statusClass}`}>
                            {statusLabel}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {selectedTransaction && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center overflow-y-auto bg-black/50 p-4">
          <section
            aria-labelledby="package-transaction-title"
            aria-modal="true"
            className="my-auto w-full max-w-xl rounded-2xl bg-white p-5 shadow-xl sm:p-7"
            role="dialog"
          >
            <div className="mb-5 flex items-start justify-between gap-4">
              <div>
                <h2 className="text-xl font-semibold text-default-800" id="package-transaction-title">
                  Transaction details
                </h2>
                <p className="mt-1 text-sm text-default-500">{selectedTransaction.package_name}</p>
              </div>
              <button
                aria-label="Close transaction details"
                className="rounded-lg p-2 text-default-500 hover:bg-default-100"
                onClick={() => setSelectedTransaction(null)}
                type="button"
              >
                <LuX aria-hidden="true" className="size-5" />
              </button>
            </div>
            <dl className="grid gap-4 border-y border-default-200 py-5 sm:grid-cols-2">
              <div><dt className="text-sm text-default-500">Invoice number</dt><dd className="mt-1 font-medium text-default-800">{selectedTransaction.invoice_number}</dd></div>
              <div><dt className="text-sm text-default-500">Installment</dt><dd className="mt-1 font-medium text-default-800">{selectedTransaction.installment_number} of {selectedTransaction.installment_count}</dd></div>
              <div><dt className="text-sm text-default-500">Due date</dt><dd className="mt-1 font-medium text-default-800">{formatPaymentDate(selectedTransaction.due_date)}</dd></div>
              <div><dt className="text-sm text-default-500">Amount</dt><dd className="mt-1 font-medium text-default-800">{formatPrice(selectedTransaction.amount, selectedTransaction.currency)}</dd></div>
              <div><dt className="text-sm text-default-500">Payment method</dt><dd className="mt-1 font-medium capitalize text-default-800">{getPaymentMethodLabel(selectedTransaction.payment_method)}</dd></div>
              <div><dt className="text-sm text-default-500">Payment status</dt><dd className="mt-1 font-medium capitalize text-default-800">{selectedTransaction.status.replaceAll('_', ' ')}</dd></div>
              <div><dt className="text-sm text-default-500">Proof status</dt><dd className="mt-1 font-medium capitalize text-default-800">{selectedTransaction.proof_status?.replaceAll('_', ' ') || 'No proof submitted'}</dd></div>
              {selectedTransaction.review_note && (
                <div className="sm:col-span-2"><dt className="text-sm text-default-500">Review note</dt><dd className="mt-1 font-medium text-rose-700">{selectedTransaction.review_note}</dd></div>
              )}
            </dl>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              {selectedTransaction.proof_status && (
                <button
                  className="btn border border-default-200 text-default-700 hover:bg-default-50"
                  disabled={proofLoadingId !== null}
                  onClick={() => void viewPaymentProof(selectedTransaction.id)}
                  type="button"
                >
                  <LuPaperclip aria-hidden="true" className="mr-1.5 size-4" />
                  {proofLoadingId === selectedTransaction.id ? 'Loading proof...' : 'View attached proof'}
                </button>
              )}
              {(() => {
                const earlierUnpaid = installments.some(item =>
                  item.plan_id === selectedTransaction.plan_id &&
                  item.installment_number < selectedTransaction.installment_number && item.status !== 'paid'
                );
                const canPay = selectedTransaction.status === 'pending' && !earlierUnpaid && selectedTransaction.proof_status !== 'pending';
                return canPay ? (
                  <button
                    className="btn bg-primary text-white hover:bg-primary/90"
                    disabled={Boolean(busyTierId)}
                    onClick={() => {
                      const transaction = selectedTransaction;
                      setSelectedTransaction(null);
                      openInstallmentPaymentDialog(transaction);
                    }}
                    type="button"
                  >
                    Pay installment
                  </button>
                ) : null;
              })()}
            </div>
          </section>
        </div>
      )}

      {(selectedTier || selectedInstallment) && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/50 p-4">
          <section
            aria-labelledby="package-payment-title"
            aria-modal="true"
            className="my-auto w-full max-w-2xl rounded-2xl bg-white p-5 shadow-xl sm:p-7"
            role="dialog"
          >
            <div className="mb-5 flex items-start justify-between gap-4">
              <div>
                <h2 className="text-xl font-semibold text-slate-900" id="package-payment-title">
                  Select Payment Method
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  {selectedTier
                    ? `${selectedTier.name} · ${formatPrice(selectedTier.amount, selectedTier.currency)}`
                    : `${selectedInstallment?.package_name} · ${formatPrice(selectedInstallment?.amount || '0', selectedInstallment?.currency || 'INR')}`}
                </p>
              </div>
              <button
                aria-label="Close payment options"
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                disabled={submittingPayment || Boolean(busyTierId)}
                onClick={closePaymentDialog}
                type="button"
              >
                <LuX aria-hidden="true" className="size-5" />
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <button
                aria-pressed={paymentChoice === 'online'}
                className={`rounded-xl border p-4 text-left transition ${paymentChoice === 'online' ? 'border-primary bg-primary/5 ring-2 ring-primary/20' : 'border-slate-200 hover:border-slate-300'}`}
                onClick={() => setPaymentChoice('online')}
                type="button"
              >
                <LuCreditCard aria-hidden="true" className="mb-2 size-5 text-primary" />
                <span className="block font-semibold text-slate-900">Online Payment</span>
                <span className="mt-1 block text-sm font-medium text-emerald-700">Instant</span>
                <span className="mt-2 block text-sm text-slate-600">
                  Pay using Razorpay – UPI, Cards, Net Banking and supported payment methods.
                </span>
              </button>
              <button
                aria-pressed={paymentChoice === 'offline'}
                className={`rounded-xl border p-4 text-left transition disabled:cursor-not-allowed disabled:opacity-50 ${paymentChoice === 'offline' ? 'border-primary bg-primary/5 ring-2 ring-primary/20' : 'border-slate-200 hover:border-slate-300'}`}
                disabled={Boolean(
                  selectedInstallment &&
                    ['package_razorpay', 'razorpay'].includes(
                      selectedInstallment.payment_method || ''
                    )
                )}
                onClick={() => setPaymentChoice('offline')}
                type="button"
              >
                <LuLandmark aria-hidden="true" className="mb-2 size-5 text-primary" />
                <span className="block font-semibold text-slate-900">Offline Payment</span>
                <span className="mt-1 block text-sm font-medium text-amber-700">
                  Admin verification
                </span>
                <span className="mt-2 block text-sm text-slate-600">
                  Bank Transfer, NEFT, RTGS, Cheque or Cash. Upload payment proof for verification.
                </span>
              </button>
              {selectedTier && (
                <button
                  aria-pressed={paymentChoice === 'emi'}
                  className={`rounded-xl border p-4 text-left transition sm:col-span-2 ${paymentChoice === 'emi' ? 'border-primary bg-primary/5 ring-2 ring-primary/20' : 'border-slate-200 hover:border-slate-300'}`}
                  onClick={() => setPaymentChoice('emi')}
                  type="button"
                >
                  <LuCalendarDays aria-hidden="true" className="mb-2 size-5 text-primary" />
                  <span className="block font-semibold text-slate-900">Partial Payment / EMI</span>
                  <span className="mt-2 block text-sm text-slate-600">
                    Pay an initial installment, then pay the remaining balance monthly. The package
                    activates after the first payment is verified.
                  </span>
                </button>
              )}
            </div>

            {paymentChoice === 'emi' && selectedTier && (
              <div className="mt-4 grid gap-4 rounded-xl bg-slate-50 p-4 sm:grid-cols-2">
                <label className="text-sm font-medium text-slate-700">
                  Monthly installments
                  <select
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    onChange={event => setEmiCount(Number(event.target.value))}
                    value={emiCount}
                  >
                    {[3, 6, 12].map(count => (
                      <option key={count} value={count}>
                        {count} equal monthly payments
                      </option>
                    ))}
                  </select>
                </label>
                <fieldset>
                  <legend className="text-sm font-medium text-slate-700">
                    First installment payment
                  </legend>
                  <div className="mt-2 flex gap-2">
                    {(['online', 'offline'] as const).map(method => (
                      <button
                        aria-pressed={emiPaymentMethod === method}
                        className={`rounded-lg border px-3 py-2 text-sm ${emiPaymentMethod === method ? 'border-primary bg-white text-primary' : 'border-slate-300 bg-white text-slate-600'}`}
                        key={method}
                        onClick={() => setEmiPaymentMethod(method)}
                        type="button"
                      >
                        {method === 'online' ? 'Razorpay' : 'Offline proof'}
                      </button>
                    ))}
                  </div>
                </fieldset>
              </div>
            )}

            {(paymentChoice === 'offline' ||
              (paymentChoice === 'emi' && emiPaymentMethod === 'offline')) && (
              <label className="mt-4 block text-sm font-medium text-slate-700">
                Upload payment proof (JPG, PNG, WEBP, PDF; max 5 MB)
                <input
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white p-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:font-medium"
                  onChange={event => setProofFile(event.target.files?.[0] || null)}
                  type="file"
                />
              </label>
            )}

            <div className="mt-6 flex flex-col-reverse justify-end gap-2 sm:flex-row">
              <button
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                disabled={submittingPayment || Boolean(busyTierId)}
                onClick={closePaymentDialog}
                type="button"
              >
                Cancel
              </button>
              <button
                className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-60"
                disabled={submittingPayment || Boolean(busyTierId)}
                onClick={() => void submitPaymentChoice()}
                type="button"
              >
                {submittingPayment
                  ? 'Submitting proof...'
                  : paymentChoice === 'offline' ||
                      (paymentChoice === 'emi' && emiPaymentMethod === 'offline')
                    ? 'Submit for verification'
                    : 'Continue to Razorpay'}
              </button>
            </div>
          </section>
        </div>
      )}

      {viewingProof && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center overflow-y-auto bg-black/50 p-4">
          <section
            aria-labelledby="package-payment-proof-title"
            aria-modal="true"
            className="my-auto w-full max-w-3xl rounded-2xl bg-white p-5 shadow-xl sm:p-7"
            role="dialog"
          >
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <h2 className="text-xl font-semibold text-slate-900" id="package-payment-proof-title">
                  Attached Payment Proof
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  {viewingProof.file_name} · {viewingProof.status.replaceAll('_', ' ')}
                </p>
              </div>
              <button
                aria-label="Close payment proof"
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                onClick={() => setViewingProof(null)}
                type="button"
              >
                <LuX aria-hidden="true" className="size-5" />
              </button>
            </div>
            {viewingProof.content_type.startsWith('image/') ? (
              <img
                alt={`Payment proof: ${viewingProof.file_name}`}
                className="max-h-[65vh] w-full rounded-lg border border-slate-200 object-contain"
                src={viewingProof.proof_data_url}
              />
            ) : (
              <iframe
                className="h-[65vh] w-full rounded-lg border border-slate-200"
                src={viewingProof.proof_data_url}
                title={`Payment proof: ${viewingProof.file_name}`}
              />
            )}
            {viewingProof.review_note && (
              <p className="mt-3 text-sm text-rose-700">Review note: {viewingProof.review_note}</p>
            )}
            <a
              className="mt-4 inline-flex rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary/90"
              download={viewingProof.file_name}
              href={viewingProof.proof_data_url}
            >
              Download proof
            </a>
          </section>
        </div>
      )}
    </>
  );
};

export default Pricing;
