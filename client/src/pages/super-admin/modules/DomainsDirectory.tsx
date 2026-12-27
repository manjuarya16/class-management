import { useMemo, useState, type FormEvent } from 'react';
import SearchableSelect from '@/components/SearchableSelect';
import axios from 'axios';
import { CalendarDays, Copy, CreditCard, ExternalLink, Mail, RefreshCw, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import PageMeta from '@/components/PageMeta';
import SuperAdminLayout from '@/layouts/SuperAdminLayout';
import superAdminApi from '@/services/superAdminApi';
import { showSuccess } from '@/utils/swal';
import { openTenantSupportSession } from '@/utils/tenantSupportAccess';
import { getTenantLoginUrl } from '@/utils/tenantUrl';
import SuperAdminTablePagination from './SuperAdminTablePagination';

interface DomainRecord {
  id: string;
  data: Record<string, unknown>;
}

interface DomainsDirectoryProps {
  records: DomainRecord[];
  loading: boolean;
  errorMessage: string;
  canOpenTenant: boolean;
  canUpdateTrialDays: boolean;
  canSendPaymentLink: boolean;
  onRefresh: () => Promise<void>;
}

type SortKey = 'name' | 'domain' | 'created' | 'expiry';

interface DomainView {
  id: string;
  name: string;
  slug: string;
  host: string;
  loginUrl: string;
  paymentUrl: string;
  email: string;
  planName: string;
  planCode: string;
  status: string;
  subscriptionStatus: string;
  trialStart: string;
  trialEnd: string;
  planTrialDays: number;
  expiry: string;
  created: string;
}

interface ApiResponse<T> {
  success: boolean;
  message?: string;
  data?: T;
}

interface PendingPaymentInvoice {
  id: string;
  invoice_number: string;
  amount: string;
  currency: string;
  due_date: string | null;
}

const getString = (value: unknown): string => (typeof value === 'string' ? value : '');

const getInitialTrialDays = (domain: DomainView): number => {
  const start = Date.parse(`${domain.trialStart.slice(0, 10)}T00:00:00Z`);
  const end = Date.parse(`${domain.trialEnd.slice(0, 10)}T00:00:00Z`);
  if (Number.isFinite(start) && Number.isFinite(end) && end > start) {
    return Math.round((end - start) / 86_400_000);
  }
  return domain.planTrialDays > 0 ? domain.planTrialDays : 14;
};

const calculateTrialEndDate = (startDate: string, days: number): string => {
  const start = Date.parse(`${startDate.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isInteger(days) || days < 1 || days > 365) return '';
  return new Date(start + days * 86_400_000).toISOString().slice(0, 10);
};

const getTenantUrls = (slug: string) => {
  const loginUrl = new URL(getTenantLoginUrl(slug));
  const paymentUrl = new URL(loginUrl);
  paymentUrl.pathname = '/payment';
  return {
    host: loginUrl.host,
    loginUrl: loginUrl.toString(),
    paymentUrl: paymentUrl.toString(),
  };
};

const getDomainStatus = (value: unknown): string => {
  if (value === false) return 'Suspended';
  const status = getString(value).trim().toLowerCase().replaceAll('_', ' ');
  if (status === 'active') return 'Active';
  if (status === 'trial') return 'Trial';
  if (status === 'expired') return 'Expired';
  if (status === 'past due') return 'Past Due';
  if (status === 'suspended' || status === 'inactive' || status === 'cancelled') return 'Suspended';
  return status ? status.replace(/\b\w/g, (letter) => letter.toUpperCase()) : 'Unknown';
};

const formatDate = (value: string): string => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'short', day: 'numeric' }).format(date);
};

const formatPaymentAmount = (amount: string, currency: string): string => {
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

const dateSortValue = (value: string): number => {
  const timestamp = Date.parse(value);
  return Number.isNaN(timestamp) ? Number.MAX_SAFE_INTEGER : timestamp;
};

const getDaysUntilDate = (value: string): number | null => {
  const expiry = Date.parse(`${value.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(expiry)) return null;
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((expiry - today) / 86_400_000);
};

const DomainsDirectory = ({
  records,
  loading,
  errorMessage,
  canOpenTenant,
  canUpdateTrialDays,
  canSendPaymentLink,
  onRefresh,
}: DomainsDirectoryProps) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [planFilter, setPlanFilter] = useState('All');
  const [createdDate, setCreatedDate] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('name');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(7);
  const [copyNotice, setCopyNotice] = useState('');
  const [copyError, setCopyError] = useState('');
  const [tenantAccessError, setTenantAccessError] = useState('');
  const [openingTenantId, setOpeningTenantId] = useState<string | null>(null);
  const [selectedTrialDomain, setSelectedTrialDomain] = useState<DomainView | null>(null);
  const [trialDaysInput, setTrialDaysInput] = useState('14');
  const [trialDaysError, setTrialDaysError] = useState('');
  const [updatingTrialDays, setUpdatingTrialDays] = useState(false);
  const [paymentLinkDomain, setPaymentLinkDomain] = useState<DomainView | null>(null);
  const [pendingPaymentInvoices, setPendingPaymentInvoices] = useState<PendingPaymentInvoice[]>([]);
  const [selectedPaymentInvoiceId, setSelectedPaymentInvoiceId] = useState('');
  const [loadingPaymentInvoices, setLoadingPaymentInvoices] = useState(false);
  const [sendingPaymentLink, setSendingPaymentLink] = useState(false);
  const [paymentLinkError, setPaymentLinkError] = useState('');
  const [paymentLinkNotice, setPaymentLinkNotice] = useState('');

  const domains = useMemo(
    (): DomainView[] =>
      records.map((record) => {
        const slug = getString(record.data.slug);
        const tenantUrls = slug ? getTenantUrls(slug) : null;
        const status = getDomainStatus(record.data.computed_status ?? record.data.status);
        return {
          id: record.id,
          name: getString(record.data.institution_name) || 'Unnamed institution',
          slug,
          host: tenantUrls?.host || '',
          loginUrl: tenantUrls?.loginUrl || '',
          paymentUrl: tenantUrls?.paymentUrl || '',
          email: getString(record.data.email),
          planName: getString(record.data.plan_name),
          planCode: getString(record.data.plan_code),
          status,
          subscriptionStatus: getString(record.data.subscription_status),
          trialStart: getString(record.data.subscription_starts_at),
          trialEnd: getString(record.data.trial_ends_at),
          planTrialDays: Number(record.data.plan_trial_days) || 0,
          expiry: getString(record.data.subscription_expiry_date),
          created: getString(record.data.created_at),
        };
      }),
    [records]
  );

  const statusOptions = [...new Set(domains.map((domain) => domain.status))].sort();
  const planOptions = Array.from(
    new Map(
      domains.map((domain) => [
        domain.planCode || domain.planName || '__no_plan__',
        domain.planName || 'No plan',
      ])
    )
  );

  const filteredDomains = domains.filter((domain) => {
    const query = search.trim().toLowerCase();
    const matchesSearch =
      !query ||
      domain.name.toLowerCase().includes(query) ||
      domain.slug.toLowerCase().includes(query) ||
      domain.host.toLowerCase().includes(query) ||
      domain.email.toLowerCase().includes(query);
    const matchesStatus = statusFilter === 'All' || domain.status === statusFilter;
    const planKey = domain.planCode || domain.planName || '__no_plan__';
    const matchesPlan = planFilter === 'All' || planKey === planFilter;
    const matchesCreatedDate = !createdDate || domain.created.slice(0, 10) === createdDate;
    return matchesSearch && matchesStatus && matchesPlan && matchesCreatedDate;
  });

  const sortedDomains = [...filteredDomains].sort((a, b) => {
    let comparison = 0;
    if (sortBy === 'name') comparison = a.name.localeCompare(b.name);
    else if (sortBy === 'domain') comparison = a.host.localeCompare(b.host);
    else if (sortBy === 'created') comparison = dateSortValue(a.created) - dateSortValue(b.created);
    else comparison = dateSortValue(a.expiry) - dateSortValue(b.expiry);
    return sortOrder === 'asc' ? comparison : -comparison;
  });

  const totalPages = Math.max(1, Math.ceil(sortedDomains.length / pageSize));
  const page = Math.min(currentPage, totalPages);
  const startIndex = (page - 1) * pageSize;
  const pageDomains = sortedDomains.slice(startIndex, startIndex + pageSize);
  const activeCount = domains.filter((domain) => domain.status === 'Active').length;
  const trialCount = domains.filter((domain) => domain.status === 'Trial').length;
  const inactiveCount = domains.filter((domain) => ['Expired', 'Suspended', 'Past Due'].includes(domain.status)).length;

  const resetFilters = () => {
    setSearch('');
    setStatusFilter('All');
    setPlanFilter('All');
    setCreatedDate('');
    setSortBy('name');
    setSortOrder('asc');
    setCurrentPage(1);
  };

  const copyUrl = async (url: string, label: string) => {
    setCopyError('');
    setCopyNotice('');
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard access is unavailable in this browser.');
      await navigator.clipboard.writeText(url);
      setCopyNotice(`${label} copied.`);
    } catch (error: unknown) {
      setCopyError(error instanceof Error ? error.message : `Unable to copy the ${label.toLowerCase()}.`);
    }
  };

  const openTenant = async (domain: DomainView) => {
    if (!canOpenTenant || !domain.slug) return;
    setTenantAccessError('');
    setOpeningTenantId(domain.id);
    try {
      await openTenantSupportSession(domain.id, domain.slug);
    } catch (error: unknown) {
      setTenantAccessError(error instanceof Error ? error.message : 'Unable to open the tenant workspace.');
    } finally {
      setOpeningTenantId(null);
    }
  };

  const openPaymentLinkDialog = async (domain: DomainView) => {
    setPaymentLinkDomain(domain);
    setPendingPaymentInvoices([]);
    setSelectedPaymentInvoiceId('');
    setPaymentLinkError('');
    setPaymentLinkNotice('');
    if (!domain.email) {
      setPaymentLinkError('Add an institution email address before sending a payment link.');
      return;
    }

    setLoadingPaymentInvoices(true);
    try {
      const response = await superAdminApi.get<ApiResponse<PendingPaymentInvoice[]>>(
        `/admin/modules/domains/${encodeURIComponent(domain.id)}/pending-invoices`
      );
      if (!response.data.success) {
        throw new Error(response.data.message || 'Pending invoices could not be loaded.');
      }
      const invoices = response.data.data ?? [];
      setPendingPaymentInvoices(invoices);
      setSelectedPaymentInvoiceId(invoices[0]?.id ?? '');
      if (invoices.length === 0) {
        setPaymentLinkError('There are no pending invoices for this institution. Create an invoice in Payments & Invoices first.');
      }
    } catch (error: unknown) {
      const message = axios.isAxiosError<ApiResponse<unknown>>(error)
        ? error.response?.data.message || error.message
        : error instanceof Error
          ? error.message
          : 'Unable to load pending invoices right now.';
      setPaymentLinkError(message);
    } finally {
      setLoadingPaymentInvoices(false);
    }
  };

  const sendPaymentLink = async () => {
    if (!paymentLinkDomain || !selectedPaymentInvoiceId || sendingPaymentLink) return;
    setPaymentLinkError('');
    setSendingPaymentLink(true);
    try {
      const response = await superAdminApi.post<ApiResponse<unknown>>(
        `/admin/modules/domains/${encodeURIComponent(paymentLinkDomain.id)}/payment-link`,
        { invoice_id: selectedPaymentInvoiceId }
      );
      if (!response.data.success) {
        throw new Error(response.data.message || 'Payment link email could not be sent.');
      }
      const message = response.data.message || `Payment link sent to ${paymentLinkDomain.email}.`;
      setPaymentLinkDomain(null);
      setPaymentLinkNotice(message);
      void showSuccess(message);
    } catch (error: unknown) {
      const message = axios.isAxiosError<ApiResponse<unknown>>(error)
        ? error.response?.data.message || error.message
        : error instanceof Error
          ? error.message
          : 'Payment link email could not be sent.';
      setPaymentLinkError(message);
    } finally {
      setSendingPaymentLink(false);
    }
  };

  const closeTrialDaysDialog = () => {
    if (updatingTrialDays) return;
    setSelectedTrialDomain(null);
    setTrialDaysError('');
  };

  const submitTrialDays = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedTrialDomain) return;

    const trialDays = Number(trialDaysInput);
    if (!Number.isInteger(trialDays) || trialDays < 1 || trialDays > 365) {
      setTrialDaysError('Enter a trial duration between 1 and 365 days.');
      return;
    }

    setTrialDaysError('');
    setUpdatingTrialDays(true);
    try {
      const response = await superAdminApi.put<ApiResponse<{ trial_ends_at: string }>>(
        `/admin/modules/domains/${selectedTrialDomain.id}/trial-days`,
        { trial_days: trialDays }
      );
      if (!response.data.success) {
        throw new Error(response.data.message || 'The trial duration could not be updated.');
      }

      setSelectedTrialDomain(null);
      void showSuccess(response.data.message || 'Trial duration updated successfully.');
      await onRefresh();
    } catch (error: unknown) {
      const message = axios.isAxiosError<ApiResponse<unknown>>(error)
        ? error.response?.data.message || error.message
        : error instanceof Error
          ? error.message
          : 'Unable to update the trial duration right now.';
      setTrialDaysError(message);
    } finally {
      setUpdatingTrialDays(false);
    }
  };

  const previewTrialEndDate = selectedTrialDomain
    ? calculateTrialEndDate(selectedTrialDomain.trialStart, Number(trialDaysInput))
    : '';
  const selectedPaymentInvoice = pendingPaymentInvoices.find(
    (invoice) => invoice.id === selectedPaymentInvoiceId
  );

  const metrics = [
    { label: 'Total domains', value: domains.length, color: 'text-slate-900' },
    { label: 'Active & live', value: activeCount, color: 'text-emerald-700' },
    { label: 'Trial subdomains', value: trialCount, color: 'text-amber-700' },
    { label: 'Expired / inactive', value: inactiveCount, color: 'text-rose-700' },
  ];

  return (
    <>
      <PageMeta title="Domains & Subdomains | Super Admin" />
      <SuperAdminLayout activeSection="domains">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-primary">Platform administration</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">Institution Domains &amp; Subdomains</h1>
            <p className="mt-2 max-w-3xl text-sm text-slate-500">Search and manage tenant portal links generated from institution slugs.</p>
          </div>
          <button
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            disabled={loading}
            onClick={() => void onRefresh()}
            type="button"
          >
            <RefreshCw className={`size-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {metrics.map((metric) => (
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" key={metric.label}>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{metric.label}</p>
              <p className={`mt-1 text-2xl font-bold ${metric.color}`}>{metric.value}</p>
            </section>
          ))}
        </div>

        {(errorMessage || tenantAccessError || copyError || (!paymentLinkDomain && paymentLinkError)) && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">
            {errorMessage || tenantAccessError || copyError || paymentLinkError}
          </div>
        )}
        {copyNotice && <p className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{copyNotice}</p>}
        {paymentLinkNotice && <p className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800" role="status">{paymentLinkNotice}</p>}

        <section className="mb-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-7">
            <label className="xl:col-span-2">
              <span className="mb-1 block text-xs font-semibold text-slate-600">Search domain / institution</span>
              <span className="relative block">
                <Search aria-hidden="true" className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                <input
                  className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm outline-none focus:border-blue-500"
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setCurrentPage(1);
                  }}
                  placeholder="Domain, slug, name, or email"
                  value={search}
                />
              </span>
            </label>
            <label>
              <span className="mb-1 block text-xs font-semibold text-slate-600">Status</span>
              <SearchableSelect className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" onChange={(event) => { setStatusFilter(event.target.value); setCurrentPage(1); }} value={statusFilter}>
                <option value="All">All statuses</option>
                {statusOptions.map((status) => <option key={status} value={status}>{status}</option>)}
              </SearchableSelect>
            </label>
            <label>
              <span className="mb-1 block text-xs font-semibold text-slate-600">Subscription plan</span>
              <SearchableSelect className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" onChange={(event) => { setPlanFilter(event.target.value); setCurrentPage(1); }} value={planFilter}>
                <option value="All">All plans</option>
                {planOptions.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </SearchableSelect>
            </label>
            <label>
              <span className="mb-1 block text-xs font-semibold text-slate-600">Select Date</span>
              <span className="relative block">
                <CalendarDays aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                <input
                  aria-label="Filter by institution registration date"
                  className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm"
                  onChange={(event) => { setCreatedDate(event.target.value); setCurrentPage(1); }}
                  type="date"
                  value={createdDate}
                />
              </span>
            </label>
            <label>
              <span className="mb-1 block text-xs font-semibold text-slate-600">Sort by</span>
              <select className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" onChange={(event) => setSortBy(event.target.value as SortKey)} value={sortBy}>
                <option value="name">Institution name</option>
                <option value="domain">Domain / subdomain</option>
                <option value="created">Registration date</option>
                <option value="expiry">Validity / expiry</option>
              </select>
            </label>
            <div className="flex items-end gap-2">
              <button
                className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                onClick={() => setSortOrder((current) => current === 'asc' ? 'desc' : 'asc')}
                type="button"
              >
                {sortOrder === 'asc' ? 'Ascending' : 'Descending'}
              </button>
              <button className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50" onClick={resetFilters} type="button">
                Reset
              </button>
            </div>
          </div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
            <h2 className="font-semibold text-slate-900">Domains &amp; Subdomains List <span className="ml-1 text-xs font-medium text-slate-500">({filteredDomains.length})</span></h2>
            <label className="flex items-center gap-2 text-xs text-slate-500">
              Rows per page
              <SearchableSelect className="rounded-lg border border-slate-200 px-2 py-1 text-slate-700" onChange={(event) => { setPageSize(Number(event.target.value)); setCurrentPage(1); }} value={pageSize}>
                {[7, 14, 21, 35].map((size) => <option key={size} value={size}>{size}</option>)}
              </SearchableSelect>
            </label>
          </div>
          {loading ? (
            <p className="px-5 py-12 text-center text-sm text-slate-500">Loading domains…</p>
          ) : pageDomains.length === 0 ? (
            <p className="px-5 py-12 text-center text-sm text-slate-500">No domains match these filters.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1050px] text-left text-sm">
                <thead className="bg-default-100 text-sm text-default-700">
                  <tr>
                    <th className="px-4 py-3.5 font-semibold">Domain / tenant URL</th>
                    <th className="px-4 py-3.5 font-semibold">Institution</th>
                    <th className="px-3 py-3.5 font-semibold">Plan</th>
                    <th className="px-3 py-3.5 text-center font-semibold">Status</th>
                    <th className="px-3 py-3.5 text-center font-semibold">Protocol</th>
                    <th className="px-3 py-3.5 font-semibold">Validity</th>
                    <th className="px-4 py-3.5 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-default-200">
                  {pageDomains.map((domain) => {
                    const validityDate = domain.subscriptionStatus === 'trial'
                      ? domain.trialEnd
                      : domain.expiry;
                    const daysUntilExpiry = validityDate ? getDaysUntilDate(validityDate) : null;
                    const expired = daysUntilExpiry !== null && daysUntilExpiry < 0;
                    const planTypeLabel = domain.subscriptionStatus === 'trial'
                      ? 'Trial plan'
                      : domain.subscriptionStatus === 'active'
                        ? 'Active plan'
                        : domain.subscriptionStatus
                          ? getDomainStatus(domain.subscriptionStatus)
                          : 'No subscription assigned';
                    const expiryLabel = daysUntilExpiry === null
                      ? ''
                      : domain.subscriptionStatus === 'trial'
                        ? daysUntilExpiry > 0
                          ? `Trial ends in ${daysUntilExpiry} day${daysUntilExpiry === 1 ? '' : 's'}`
                          : daysUntilExpiry === 0
                            ? 'Trial ends today'
                            : `Trial ended ${Math.abs(daysUntilExpiry)} day${daysUntilExpiry === -1 ? '' : 's'} ago`
                        : daysUntilExpiry > 0
                          ? `Expires in ${daysUntilExpiry} day${daysUntilExpiry === 1 ? '' : 's'}`
                          : daysUntilExpiry === 0
                            ? 'Expires today'
                            : `Expired ${Math.abs(daysUntilExpiry)} day${daysUntilExpiry === -1 ? '' : 's'} ago`;
                    const statusClass = domain.status === 'Active'
                      ? 'bg-emerald-50 text-emerald-700'
                      : domain.status === 'Trial'
                        ? 'bg-amber-50 text-amber-700'
                        : ['Expired', 'Past Due'].includes(domain.status)
                          ? 'bg-rose-50 text-rose-700'
                          : 'bg-slate-100 text-slate-700';
                    const protocol = window.location.protocol === 'https:' ? 'HTTPS / SSL' : 'HTTP / Dev';
                    const hasTrialUpdateAction =
                      canUpdateTrialDays && domain.subscriptionStatus === 'trial';
                    const hasPaymentLinkAction = canSendPaymentLink;
                    return (
                      <tr className="align-top transition hover:bg-default-50" key={domain.id}>
                        <td className="whitespace-nowrap px-4 py-3.5">
                          {domain.loginUrl && canOpenTenant ? (
                            <button
                              className="font-mono font-semibold text-primary hover:underline disabled:opacity-60"
                              disabled={openingTenantId === domain.id}
                              onClick={() => void openTenant(domain)}
                              type="button"
                            >
                              {domain.host}
                            </button>
                          ) : domain.loginUrl ? (
                            <a className="font-mono font-semibold text-primary hover:underline" href={domain.loginUrl} rel="noreferrer" target="_blank">
                              {domain.host}
                            </a>
                          ) : <span className="text-slate-400">—</span>}
                          <div className="mt-1 flex items-center gap-1 text-xs text-slate-400">
                            <span className="font-mono">Slug: {domain.slug || '—'}</span>
                            {domain.loginUrl && (
                              <button aria-label={`Copy login URL for ${domain.name}`} className="rounded p-1 hover:bg-slate-100 hover:text-primary" onClick={() => void copyUrl(domain.loginUrl, 'Tenant login URL')} title="Copy tenant login URL" type="button">
                                <Copy className="size-3" />
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5">
                          <Link className="font-medium text-slate-800 hover:text-primary" to={`/super-admin/institutions/${domain.id}`}>{domain.name}</Link>
                          <p className="mt-0.5 text-xs text-slate-400">{domain.email || 'No email listed'}</p>
                        </td>
                        <td className="whitespace-nowrap px-3 py-3.5 text-slate-700">
                          <p>{domain.planName || 'No plan'}</p>
                          <p className="mt-1 text-xs text-slate-400">{planTypeLabel}</p>
                        </td>
                        <td className="whitespace-nowrap px-3 py-3.5 text-center">
                          <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${statusClass}`}>{domain.status}</span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-3.5 text-center text-xs text-slate-600">{protocol}</td>
                        <td className={`whitespace-nowrap px-3 py-3.5 text-xs ${expired ? 'font-semibold text-rose-600' : 'text-slate-600'}`}>
                          {validityDate ? (
                            <>
                              <p>{formatDate(validityDate)}</p>
                              {expiryLabel && <p className={`mt-1 ${expired ? 'text-rose-600' : 'text-slate-500'}`}>{expiryLabel}</p>}
                            </>
                          ) : (
                            <span className="italic text-slate-400">No expiry date</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5">
                          {(domain.loginUrl || domain.paymentUrl || hasTrialUpdateAction || hasPaymentLinkAction) ? (
                            <div className="flex items-center gap-1">
                              {domain.loginUrl && canOpenTenant ? (
                                <button
                                  aria-label={`Open tenant portal for ${domain.name}`}
                                  className="inline-flex size-9 items-center justify-center rounded-md text-default-600 transition hover:bg-default-100 hover:text-default-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50"
                                  disabled={openingTenantId === domain.id}
                                  onClick={() => void openTenant(domain)}
                                  title={openingTenantId === domain.id ? 'Opening tenant portal' : 'Open tenant portal'}
                                  type="button"
                                >
                                  {openingTenantId === domain.id
                                    ? <RefreshCw aria-hidden="true" className="size-4 animate-spin" />
                                    : <ExternalLink aria-hidden="true" className="size-4" />}
                                </button>
                              ) : domain.loginUrl ? (
                                <a
                                  aria-label={`Open tenant portal for ${domain.name}`}
                                  className="inline-flex size-9 items-center justify-center rounded-md text-default-600 transition hover:bg-default-100 hover:text-default-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                  href={domain.loginUrl}
                                  rel="noreferrer"
                                  target="_blank"
                                  title="Open tenant portal"
                                >
                                  <ExternalLink aria-hidden="true" className="size-4" />
                                </a>
                              ) : null}
                              {domain.paymentUrl && (
                                <button
                                  aria-label={`Copy payment portal URL for ${domain.name}`}
                                  className="inline-flex size-9 items-center justify-center rounded-md text-default-600 transition hover:bg-default-100 hover:text-default-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                  onClick={() => void copyUrl(domain.paymentUrl, 'Payment portal URL')}
                                  title="Copy payment portal URL"
                                  type="button"
                                >
                                  <CreditCard aria-hidden="true" className="size-4" />
                                </button>
                              )}
                              {hasPaymentLinkAction && (
                                <button
                                  aria-label={`Send payment link to ${domain.name}`}
                                  className="inline-flex size-9 items-center justify-center rounded-md text-default-600 transition hover:bg-default-100 hover:text-default-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                  onClick={() => void openPaymentLinkDialog(domain)}
                                  title="Send payment link"
                                  type="button"
                                >
                                  <Mail aria-hidden="true" className="size-4" />
                                </button>
                              )}
                              {hasTrialUpdateAction && (
                                <button
                                  aria-label={`Update trial days for ${domain.name}`}
                                  className="inline-flex size-9 items-center justify-center rounded-md text-default-600 transition hover:bg-default-100 hover:text-default-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                  onClick={() => {
                                    setSelectedTrialDomain(domain);
                                    setTrialDaysInput(String(getInitialTrialDays(domain)));
                                    setTrialDaysError('');
                                  }}
                                  title="Update trial days"
                                  type="button"
                                >
                                  <CalendarDays aria-hidden="true" className="size-4" />
                                </button>
                              )}
                            </div>
                          ) : (
                            <span className="text-default-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {!loading && sortedDomains.length > 0 && (
            <SuperAdminTablePagination
              firstItem={startIndex + 1}
              lastItem={Math.min(startIndex + pageSize, sortedDomains.length)}
              onPageChange={setCurrentPage}
              page={page}
              totalItems={sortedDomains.length}
              totalPages={totalPages}
            />
          )}
        </section>
        {selectedTrialDomain && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/40 p-4">
            <section
              aria-labelledby="trial-days-dialog-title"
              aria-modal="true"
              className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl"
              role="dialog"
            >
              <h2 className="text-lg font-semibold text-slate-900" id="trial-days-dialog-title">
                Update trial days
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Set the total trial duration for {selectedTrialDomain.name}, counted from{' '}
                {selectedTrialDomain.trialStart.slice(0, 10)}.
              </p>
              <form className="mt-5 space-y-4" onSubmit={(event) => void submitTrialDays(event)}>
                <label className="block text-sm font-medium text-slate-700" htmlFor="trial-days-input">
                  Trial duration (days)
                  <input
                    autoFocus
                    className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-primary"
                    id="trial-days-input"
                    max="365"
                    min="1"
                    onChange={(event) => setTrialDaysInput(event.target.value)}
                    required
                    type="number"
                    value={trialDaysInput}
                  />
                </label>
                <div className="rounded-xl border border-blue-100 bg-blue-50 px-3 py-2.5">
                  <p className="text-xs font-medium text-slate-600">Trial end date</p>
                  <p className="mt-0.5 text-sm font-semibold text-slate-900">
                    {previewTrialEndDate ? formatDate(previewTrialEndDate) : 'Enter a duration from 1 to 365 days.'}
                  </p>
                </div>
                {trialDaysError && (
                  <p className="text-sm text-red-700" role="alert">{trialDaysError}</p>
                )}
                <div className="flex justify-end gap-2">
                  <button
                    className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                    disabled={updatingTrialDays}
                    onClick={closeTrialDaysDialog}
                    type="button"
                  >
                    Cancel
                  </button>
                  <button
                    className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-blue-600 disabled:opacity-60"
                    disabled={updatingTrialDays}
                    type="submit"
                  >
                    {updatingTrialDays ? 'Saving…' : 'Save trial days'}
                  </button>
                </div>
              </form>
            </section>
          </div>
        )}
        {paymentLinkDomain && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/40 p-4">
            <section
              aria-labelledby="payment-link-dialog-title"
              aria-modal="true"
              className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl"
              role="dialog"
            >
              <h2 className="text-lg font-semibold text-slate-900" id="payment-link-dialog-title">
                Send payment link
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Choose a pending invoice for {paymentLinkDomain.name}. The payment link will be emailed to:
              </p>
              <p className="mt-2 rounded-xl border border-blue-100 bg-blue-50 px-3 py-2 text-sm font-medium text-blue-900">
                {paymentLinkDomain.email || 'No institution email is listed.'}
              </p>

              {loadingPaymentInvoices ? (
                <p className="mt-5 rounded-xl bg-slate-50 p-4 text-center text-sm text-slate-600" role="status">
                  Loading pending invoices…
                </p>
              ) : pendingPaymentInvoices.length > 0 ? (
                <>
                  <label className="mt-5 block text-sm font-medium text-slate-700" htmlFor="payment-link-invoice">
                    Pending invoice
                    <SearchableSelect
                      className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-primary"
                      id="payment-link-invoice"
                      onChange={(event) => setSelectedPaymentInvoiceId(event.target.value)}
                      value={selectedPaymentInvoiceId}
                    >
                      {pendingPaymentInvoices.map((invoice) => (
                        <option key={invoice.id} value={invoice.id}>
                          {invoice.invoice_number} — {formatPaymentAmount(invoice.amount, invoice.currency)}
                        </option>
                      ))}
                    </SearchableSelect>
                  </label>
                  {selectedPaymentInvoice && (
                    <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm">
                      <p className="font-semibold text-slate-800">
                        {formatPaymentAmount(selectedPaymentInvoice.amount, selectedPaymentInvoice.currency)}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {selectedPaymentInvoice.due_date
                          ? `Due ${formatDate(selectedPaymentInvoice.due_date)}`
                          : 'Due upon receipt'}
                      </p>
                    </div>
                  )}
                </>
              ) : null}

              {paymentLinkError && (
                <p className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
                  {paymentLinkError}
                </p>
              )}
              <div className="mt-5 flex justify-end gap-2">
                <button
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                  disabled={sendingPaymentLink}
                  onClick={() => {
                    setPaymentLinkDomain(null);
                    setPaymentLinkError('');
                  }}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-blue-600 disabled:cursor-not-allowed disabled:opacity-60"
                  disabled={
                    loadingPaymentInvoices ||
                    sendingPaymentLink ||
                    !selectedPaymentInvoiceId ||
                    !paymentLinkDomain.email
                  }
                  onClick={() => void sendPaymentLink()}
                  type="button"
                >
                  {sendingPaymentLink ? 'Sending…' : 'Send email'}
                </button>
              </div>
            </section>
          </div>
        )}
      </SuperAdminLayout>
    </>
  );
};

export default DomainsDirectory;
