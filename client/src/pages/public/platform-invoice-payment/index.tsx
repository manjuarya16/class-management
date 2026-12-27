import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import axios from 'axios';
import { CheckCircle2, CreditCard, ShieldCheck } from 'lucide-react';
import PageMeta from '@/components/PageMeta';
import { API } from '@/config';
import { openRazorpayCheckout } from '@/utils/razorpayCheckout';

interface ApiResponse<T> {
  success: boolean;
  message?: string;
  data?: T;
}

interface PaymentLinkDetails {
  invoice_number: string;
  amount: string;
  currency: string;
  due_date: string | null;
  institution_name: string;
  status: string;
}

interface CheckoutOrder {
  already_paid: boolean;
  key_id?: string;
  order_id?: string;
  amount?: number;
  currency?: string;
  invoice_number?: string;
  institution_name?: string;
}

const formatCurrency = (amount: string, currency: string): string => {
  const numericAmount = Number(amount);
  if (!Number.isFinite(numericAmount)) return `${currency} ${amount}`;
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      maximumFractionDigits: 2,
    }).format(numericAmount);
  } catch {
    return `${currency} ${numericAmount.toFixed(2)}`;
  }
};

const getApiError = (error: unknown): string =>
  axios.isAxiosError<ApiResponse<unknown>>(error)
    ? error.response?.data.message || 'The payment request could not be completed.'
    : error instanceof Error
      ? error.message
      : 'The payment request could not be completed.';

const PlatformInvoicePayment = () => {
  const { invoiceId } = useParams();
  const [details, setDetails] = useState<PaymentLinkDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState(false);
  const [paid, setPaid] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!invoiceId) {
      setError('This payment link is incomplete.');
      setLoading(false);
      return;
    }

    let active = true;
    void API.get<ApiResponse<PaymentLinkDetails>>(
      `/public/platform-billing/payments/${encodeURIComponent(invoiceId)}`
    ).then(({ data }) => {
      if (!data.success || !data.data) {
        throw new Error(data.message || 'Invoice details could not be loaded.');
      }
      if (!active) return;
      setDetails(data.data);
      setPaid(data.data.status === 'paid');
    }).catch((loadError: unknown) => {
      if (active) setError(getApiError(loadError));
    }).finally(() => {
      if (active) setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [invoiceId]);

  const startPayment = async () => {
    if (!invoiceId) return;
    setPaying(true);
    setError('');
    setNotice('');
    try {
      const { data } = await API.post<ApiResponse<CheckoutOrder>>(
        `/public/platform-billing/payments/${encodeURIComponent(invoiceId)}/order`
      );
      if (!data.success || !data.data) {
        throw new Error(data.message || 'Checkout could not be started.');
      }
      const order = data.data;
      if (order.already_paid) {
        setPaid(true);
        setNotice('This invoice has already been paid.');
        return;
      }
      if (!order.key_id || !order.order_id || !order.amount || !order.currency) {
        throw new Error('Checkout details are incomplete. Please contact support.');
      }

      const result = await openRazorpayCheckout({
        key: order.key_id,
        amount: order.amount,
        currency: order.currency,
        name: 'Class Management Platform',
        description: `Invoice ${order.invoice_number || details?.invoice_number || ''}`,
        order_id: order.order_id,
        prefill: {
          name: order.institution_name || details?.institution_name,
        },
        theme: { color: '#2563eb' },
      });
      if (!result) {
        setNotice('Checkout was closed. Your invoice is still pending; you can use this link again.');
        return;
      }

      const verification = await API.post<ApiResponse<{ status: string }>>(
        `/public/platform-billing/payments/${encodeURIComponent(invoiceId)}/verify`,
        result
      );
      if (!verification.data.success) {
        throw new Error(verification.data.message || 'The payment could not be verified.');
      }
      setPaid(true);
      setNotice('Payment received and verified. Thank you.');
    } catch (paymentError: unknown) {
      setError(getApiError(paymentError));
    } finally {
      setPaying(false);
    }
  };

  return (
    <>
      <PageMeta title="Invoice Payment | Class Management" />
      <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-slate-50 px-4 py-10">
        <div aria-hidden="true" className="pointer-events-none absolute -left-32 -top-40 size-[30rem] rounded-full bg-blue-200/50 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-48 -right-32 size-[34rem] rounded-full bg-indigo-200/40 blur-3xl" />
        <section className="relative w-full max-w-lg overflow-hidden rounded-3xl border border-white bg-white shadow-[0_24px_70px_rgba(30,64,175,0.14)]">
          <div aria-hidden="true" className="h-1.5 bg-gradient-to-r from-sky-400 via-blue-600 to-indigo-500" />
          <div className="p-6 sm:p-9">
            <header className="text-center">
              <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-lg shadow-blue-600/20">
                <CreditCard aria-hidden="true" className="size-7" />
              </span>
              <h1 className="mt-5 text-2xl font-bold tracking-tight text-slate-900">Secure invoice payment</h1>
              <p className="mt-2 text-sm text-slate-500">Pay your Class Management platform invoice online.</p>
            </header>

            {loading ? (
              <p className="mt-8 rounded-xl bg-slate-50 p-4 text-center text-sm text-slate-600" role="status">
                Loading invoice details…
              </p>
            ) : details ? (
              <div className="mt-8 rounded-2xl border border-slate-200 bg-slate-50/80 p-5">
                <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Invoice</p>
                    <p className="mt-1 font-semibold text-slate-900">{details.invoice_number}</p>
                  </div>
                  <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold capitalize text-amber-700">
                    {details.status.replaceAll('_', ' ')}
                  </span>
                </div>
                <p className="mt-4 text-sm text-slate-500">Institution</p>
                <p className="mt-1 font-medium text-slate-900">{details.institution_name}</p>
                <div className="mt-5 flex items-end justify-between gap-4">
                  <p className="text-sm text-slate-500">
                    {details.due_date ? `Due ${details.due_date}` : 'Due upon receipt'}
                  </p>
                  <p className="text-2xl font-bold tracking-tight text-slate-900">
                    {formatCurrency(details.amount, details.currency)}
                  </p>
                </div>
              </div>
            ) : null}

            {error && (
              <p className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800" role="alert">
                {error}
              </p>
            )}
            {notice && (
              <p className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800" role="status">
                {notice}
              </p>
            )}
            {paid ? (
              <div className="mt-6 flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3.5 text-sm font-semibold text-white">
                <CheckCircle2 aria-hidden="true" className="size-5" />
                Payment complete
              </div>
            ) : details?.status === 'pending' ? (
              <button
                className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-4 py-3.5 text-sm font-semibold text-white shadow-lg shadow-blue-600/20 transition hover:from-blue-700 hover:to-indigo-700 focus:outline-none focus:ring-4 focus:ring-blue-500/25 disabled:cursor-not-allowed disabled:opacity-60"
                disabled={paying || loading}
                onClick={() => void startPayment()}
                type="button"
              >
                <CreditCard aria-hidden="true" className="size-4" />
                {paying ? 'Connecting to secure checkout…' : 'Pay invoice'}
              </button>
            ) : details ? (
              <p className="mt-6 rounded-xl bg-slate-100 px-4 py-3 text-center text-sm text-slate-600">
                This invoice is no longer available for payment.
              </p>
            ) : null}

            <div className="mt-6 flex items-center justify-center gap-2 border-t border-slate-100 pt-5 text-xs text-slate-500">
              <ShieldCheck aria-hidden="true" className="size-4 text-blue-600" />
              Secure checkout powered by Razorpay
            </div>
          </div>
        </section>
      </main>
    </>
  );
};

export default PlatformInvoicePayment;
