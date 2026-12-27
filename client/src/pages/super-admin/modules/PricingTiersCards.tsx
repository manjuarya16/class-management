import { useEffect, useState } from 'react';
import { Check, Plus, RefreshCw } from 'lucide-react';

interface PricingTierRecord {
  id: string;
  data: Record<string, unknown>;
}

interface PricingTiersCardsProps {
  records: PricingTierRecord[];
  loading: boolean;
  error: string;
  notice: string;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  togglingId: string | null;
  onRefresh: () => Promise<void>;
  onCreate: () => void;
  onEdit: (record: PricingTierRecord) => void;
  onDelete: (record: PricingTierRecord) => void;
  onToggleActive: (record: PricingTierRecord) => Promise<void>;
}

const formatPrice = (amount: unknown, currency: unknown): string => {
  const numericAmount = Number(amount);
  const currencyCode = typeof currency === 'string' ? currency.toUpperCase() : '';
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

const getBillingInterval = (value: unknown): string => {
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
      return 'billing interval unavailable';
  }
};

const PricingTiersCards = ({
  records,
  loading,
  error,
  notice,
  canCreate,
  canEdit,
  canDelete,
  togglingId,
  onRefresh,
  onCreate,
  onEdit,
  onDelete,
  onToggleActive,
}: PricingTiersCardsProps) => {
  const [page, setPage] = useState(1);
  const pageSize = 9;
  const totalPages = Math.max(1, Math.ceil(records.length / pageSize));

  useEffect(() => {
    setPage((current) => Math.min(current, totalPages));
  }, [totalPages]);

  const visibleRecords = records.slice((page - 1) * pageSize, page * pageSize);

  return (
    <div>
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-primary">Platform administration</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">Pricing Tiers</h1>
            <p className="mt-2 max-w-3xl text-sm text-slate-500">
              Review plan prices, billing intervals, included features, and trial periods.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              disabled={loading}
              onClick={() => void onRefresh()}
              type="button"
            >
              <RefreshCw className={`size-4 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            {canCreate && (
              <button
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-3 py-2 text-sm font-semibold text-white hover:bg-blue-600"
                onClick={onCreate}
                type="button"
              >
                <Plus className="size-4" />
                Add pricing tier
              </button>
            )}
          </div>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">
            {error}
          </div>
        )}
        {notice && (
          <p className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
            {notice}
          </p>
        )}

        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
            Loading pricing tiers…
          </div>
        ) : records.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center">
            <p className="font-medium text-slate-800">No pricing tiers yet</p>
            <p className="mt-1 text-sm text-slate-500">Add a tier to make plans available for subscription management.</p>
          </div>
        ) : (
          <>
            <div className="grid gap-5 sm:grid-cols-2 2xl:grid-cols-3">
              {visibleRecords.map((record, index) => {
                const features = Array.isArray(record.data.features)
                  ? record.data.features.filter((feature): feature is string => typeof feature === 'string')
                  : [];
                const isActive = record.data.is_active === true;
                const trialDays = Number(record.data.trial_days);
                const name = typeof record.data.name === 'string' ? record.data.name : 'Pricing tier';
                const description = typeof record.data.description === 'string' && record.data.description
                  ? record.data.description
                  : 'No plan description provided.';

                return (
                  <article
                    className={`flex min-w-0 flex-col rounded-2xl border bg-white p-6 text-slate-900 shadow-sm ${
                      records.length === 3 && index === 1
                        ? 'border-primary/40 shadow-blue-100'
                        : 'border-slate-200'
                    }`}
                    key={record.id}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">
                          Subscription plan
                        </p>
                        <h2 className="mt-3 text-2xl font-semibold text-slate-900">{name}</h2>
                      </div>
                      {canEdit ? (
                        <button
                          aria-checked={isActive}
                          aria-label={`${isActive ? 'Deactivate' : 'Activate'} ${name}`}
                          className={`inline-flex items-center gap-2 rounded-full px-2.5 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                            isActive ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                          disabled={loading || togglingId !== null}
                          onClick={() => void onToggleActive(record)}
                          role="switch"
                          title={isActive ? 'Deactivate pricing tier' : 'Activate pricing tier'}
                          type="button"
                        >
                          {isActive ? 'Active' : 'Inactive'}
                          <span className={`relative h-4 w-7 rounded-full transition-colors ${
                            isActive ? 'bg-emerald-600' : 'bg-slate-400'
                          }`}>
                            <span className={`absolute left-0.5 top-0.5 size-3 rounded-full bg-white shadow-sm transition-transform ${
                              isActive ? 'translate-x-3' : 'translate-x-0'
                            }`} />
                          </span>
                        </button>
                      ) : (
                        <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                          isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'
                        }`}>
                          {isActive ? 'Active' : 'Inactive'}
                        </span>
                      )}
                    </div>

                    <div className="mt-4 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                      <strong className="text-3xl font-bold tracking-tight text-slate-900">
                        {formatPrice(record.data.amount, record.data.currency)}
                      </strong>
                      <span className="text-sm text-slate-500">{getBillingInterval(record.data.billing_interval)}</span>
                    </div>

                    <p className="mt-4 min-h-12 text-sm leading-6 text-slate-600">{description}</p>
                    <ul className="mt-5 grid gap-3">
                      {features.map((feature, featureIndex) => (
                        <li className="flex gap-2.5 text-sm text-slate-700" key={`${record.id}-${featureIndex}`}>
                          <Check aria-hidden="true" className="mt-0.5 shrink-0 text-primary" size={17} />
                          <span>{feature}</span>
                        </li>
                      ))}
                      {features.length === 0 && (
                        <li className="text-sm text-slate-500">No features listed.</li>
                      )}
                    </ul>

                    <div className="mt-auto flex items-center justify-between gap-3 border-t border-slate-100 pt-5">
                      <span className="text-xs text-slate-500">
                        {Number.isFinite(trialDays) ? `${trialDays}-day trial` : 'Trial not set'}
                      </span>
                      <div className="flex gap-2">
                        {canEdit && (
                          <button
                            className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            onClick={() => onEdit(record)}
                            type="button"
                          >
                            Edit
                          </button>
                        )}
                        {canDelete && (
                          <button
                            className="rounded-lg border border-rose-200 px-3 py-2 text-xs font-medium text-rose-700 hover:bg-rose-50"
                            onClick={() => onDelete(record)}
                            type="button"
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            {records.length > pageSize && (
              <div className="mt-5 flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600">
                <span>Page {page} of {totalPages}</span>
                <div className="flex gap-2">
                  <button
                    className="rounded-lg border border-slate-200 px-3 py-1.5 disabled:opacity-40"
                    disabled={page <= 1}
                    onClick={() => setPage((current) => current - 1)}
                    type="button"
                  >
                    Previous
                  </button>
                  <button
                    className="rounded-lg border border-slate-200 px-3 py-1.5 disabled:opacity-40"
                    disabled={page >= totalPages}
                    onClick={() => setPage((current) => current + 1)}
                    type="button"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </>
        )}
    </div>
  );
};

export default PricingTiersCards;
