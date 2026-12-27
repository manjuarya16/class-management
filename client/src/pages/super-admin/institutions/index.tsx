import { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import {
  CalendarDays,
  CircleAlert,
  ExternalLink,
  Eye,
  Pencil,
  Plus,
  RefreshCw,
  Search,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import PageMeta from '@/components/PageMeta';
import SuperAdminLayout from '@/layouts/SuperAdminLayout';
import type { Institution } from '@/interfaces/institution';
import type { InstitutionsResponse } from '@/interfaces/institutionsResponse';
import type { SuperAdminUser } from '@/interfaces/superAdminUser';
import superAdminApi from '@/services/superAdminApi';
import { hasSuperAdminPermission } from '@/utils/superAdminPermissions';
import { openTenantSupportSession } from '@/utils/tenantSupportAccess';
import SuperAdminTablePagination from '../modules/SuperAdminTablePagination';

const getAdminUser = (): SuperAdminUser | null => {
  try {
    const saved = sessionStorage.getItem('super_admin_user');
    return saved ? (JSON.parse(saved) as SuperAdminUser) : null;
  } catch {
    return null;
  }
};

const getInstitutionStatus = (institution: Institution): string => {
  const status = institution.computed_status || institution.subscription_status;
  if (status) return status;
  if (typeof institution.status === 'boolean') return institution.status ? 'Active' : 'Suspended';
  return typeof institution.status === 'string' ? institution.status : 'Unknown';
};

const getStatusClass = (status: string): string => {
  const normalized = status.toLowerCase();
  if (normalized.includes('trial')) return 'border-primary/20 bg-primary/10 text-primary';
  if (normalized === 'active' || normalized.startsWith('active ')) {
    return 'border-emerald-200 bg-emerald-50 text-emerald-700';
  }
  if (
    normalized.includes('inactive') ||
    normalized.includes('expired') ||
    normalized.includes('suspend')
  ) {
    return 'border-amber-200 bg-amber-50 text-amber-700';
  }
  return 'border-default-200 bg-default-50 text-default-600';
};

const formatDate = (date: string | null | undefined): string => {
  if (!date) return '—';
  const parsedDate = new Date(date);
  return Number.isNaN(parsedDate.getTime())
    ? '—'
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(parsedDate);
};

const getCreatedAtTime = (date: string | null | undefined): number => {
  if (!date) return 0;
  const timestamp = Date.parse(date);
  return Number.isNaN(timestamp) ? 0 : timestamp;
};

const InstitutionsPage = () => {
  const admin = useMemo(getAdminUser, []);
  const canView = hasSuperAdminPermission(admin, 'platform.organizations.view');
  const canCreate = hasSuperAdminPermission(admin, 'platform.organizations.create');
  const canEdit = hasSuperAdminPermission(admin, 'platform.organizations.edit');
  const [institutions, setInstitutions] = useState<Institution[]>([]);
  const [search, setSearch] = useState('');
  const [createdDate, setCreatedDate] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [openingTenantId, setOpeningTenantId] = useState<string | null>(null);
  const pageSize = 7;

  const loadInstitutions = useCallback(async () => {
    if (!canView) {
      setLoading(false);
      setError('You do not have permission to view institutions.');
      return;
    }

    setLoading(true);
    setError('');
    try {
      const { data } = await superAdminApi.get<InstitutionsResponse>('/admin/institutions');
      if (!data.success || !Array.isArray(data.data)) {
        throw new Error(data.message || 'The server returned an invalid institution list.');
      }
      setInstitutions(data.data);
      setPage(1);
    } catch (loadError: unknown) {
      const message = axios.isAxiosError<{ message?: string }>(loadError)
        ? loadError.response?.status === 401
          ? 'Your super admin session is missing or expired. Please sign in again.'
          : loadError.response?.status === 403
            ? 'You do not have permission to view institutions.'
            : loadError.response?.data?.message || 'Could not load institutions. Please try again.'
        : loadError instanceof Error
          ? loadError.message
          : 'Could not load institutions. Please try again.';
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [canView]);

  useEffect(() => {
    void loadInstitutions();
  }, [loadInstitutions]);

  const openTenantLogin = async (institution: Institution) => {
    if (!institution.slug) return;
    setOpeningTenantId(String(institution.id));
    setError('');
    try {
      await openTenantSupportSession(String(institution.id), institution.slug);
    } catch (loginError: unknown) {
      setError(loginError instanceof Error ? loginError.message : 'Unable to open the tenant workspace.');
    } finally {
      setOpeningTenantId(null);
    }
  };

  const filteredInstitutions = useMemo(() => {
    const query = search.trim().toLowerCase();
    return institutions
      .filter(institution => {
        const matchesSearch =
          !query ||
          [institution.name, institution.email, institution.slug]
            .filter((value): value is string => Boolean(value))
            .some(value => value.toLowerCase().includes(query));
        const matchesDate = !createdDate || institution.created_at?.slice(0, 10) === createdDate;
        return matchesSearch && matchesDate;
      })
      .sort(
        (left, right) =>
          getCreatedAtTime(right.created_at) - getCreatedAtTime(left.created_at)
      );
  }, [createdDate, institutions, search]);

  const totalPages = Math.max(1, Math.ceil(filteredInstitutions.length / pageSize));
  const visibleInstitutions = filteredInstitutions.slice((page - 1) * pageSize, page * pageSize);
  const firstItem = filteredInstitutions.length === 0 ? 0 : (page - 1) * pageSize + 1;
  const lastItem = Math.min(page * pageSize, filteredInstitutions.length);

  useEffect(() => {
    setPage(current => Math.min(current, totalPages));
  }, [totalPages]);

  return (
    <>
      <PageMeta title="Institutions | Super Admin" />
      <SuperAdminLayout activeSection="institutions">
        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-primary">
              Platform administration
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">
              Institutions
            </h1>
            <p className="mt-2 text-sm text-slate-500">
              Manage institution accounts, plans, and access.
            </p>
          </div>
          <button
            className="inline-flex items-center gap-2 rounded-md border border-default-200 bg-white px-3 py-2 text-sm font-medium text-default-700 transition hover:bg-default-50 disabled:opacity-60"
            disabled={loading}
            onClick={() => void loadInstitutions()}
            type="button"
          >
            <RefreshCw aria-hidden="true" className={`size-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {error && (
          <div
            className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"
            role="alert"
          >
            <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <section className="overflow-hidden rounded-lg border border-default-200 bg-white shadow-sm">
          <div className="flex flex-col gap-3 border-b border-default-200 p-4 sm:flex-row sm:items-center">
            <label className="relative block w-full sm:max-w-xs">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-default-400"
              />
              <input
                aria-label="Search institutions"
                className="w-full rounded-md border border-default-200 py-2 pl-9 pr-3 text-sm text-default-800 outline-none transition placeholder:text-default-400 focus:border-primary focus:ring-2 focus:ring-primary/10"
                onChange={event => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
                placeholder="Search for..."
                type="search"
                value={search}
              />
            </label>
            <label className="relative block w-full sm:max-w-[220px]">
              <CalendarDays
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-default-400"
              />
              <input
                aria-label="Filter by institution registration date"
                className="w-full rounded-md border border-default-200 py-2 pl-9 pr-3 text-sm text-default-600 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/10"
                onChange={event => {
                  setCreatedDate(event.target.value);
                  setPage(1);
                }}
                type="date"
                value={createdDate}
              />
            </label>
            {canCreate && (
              <Link
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-600 sm:ml-auto"
                to="/super-admin/institutions/new"
              >
                <Plus aria-hidden="true" className="size-4" />
                Add institution
              </Link>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[800px] text-left text-sm">
              <thead className="bg-default-100 text-sm text-default-700">
                <tr>
                  <th className="px-5 py-3.5 font-semibold">Institution</th>
                  <th className="px-5 py-3.5 font-semibold">Type</th>
                  <th className="px-5 py-3.5 font-semibold">Plan</th>
                  <th className="px-5 py-3.5 font-semibold">Status</th>
                  <th className="px-5 py-3.5 font-semibold">Renewal date</th>
                  <th className="px-5 py-3.5 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-default-200">
                {loading ? (
                  <tr>
                    <td className="px-5 py-12 text-center text-default-500" colSpan={6}>
                      Loading institutions…
                    </td>
                  </tr>
                ) : !canView ? (
                  <tr>
                    <td className="px-5 py-12 text-center text-default-500" colSpan={6}>
                      You do not have permission to view institutions.
                    </td>
                  </tr>
                ) : institutions.length === 0 && error ? (
                  <tr>
                    <td className="px-5 py-12 text-center text-default-500" colSpan={6}>
                      The institution list could not be loaded.
                    </td>
                  </tr>
                ) : visibleInstitutions.length === 0 ? (
                  <tr>
                    <td className="px-5 py-12 text-center text-default-500" colSpan={6}>
                      {institutions.length === 0
                        ? 'No institutions found.'
                        : 'No institutions match your filters.'}
                    </td>
                  </tr>
                ) : (
                  visibleInstitutions.map(institution => {
                    const status = getInstitutionStatus(institution);
                    return (
                      <tr className="transition hover:bg-default-50" key={institution.id}>
                        <td className="px-5 py-4">
                          <Link
                            className="font-medium text-default-900 hover:text-primary"
                            to={`/super-admin/institutions/${institution.id}`}
                          >
                            {institution.name}
                          </Link>
                          <p className="mt-1 text-xs text-default-500">
                            {institution.email || institution.slug || '—'}
                          </p>
                        </td>
                        <td className="px-5 py-4 text-default-700">
                          {institution.institute_type || '—'}
                        </td>
                        <td className="px-5 py-4 text-default-700">
                          {institution.plan_name || institution.plan_code || '—'}
                        </td>
                        <td className="px-5 py-4">
                          <span
                            className={`inline-flex rounded-md border px-2.5 py-1 text-xs font-medium ${getStatusClass(status)}`}
                          >
                            {status}
                          </span>
                        </td>
                        <td className="px-5 py-4 text-default-600">
                          {formatDate(institution.subscription_expiry_date)}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <Link
                              aria-label={`View ${institution.name}`}
                              className="inline-flex size-9 items-center justify-center rounded-md text-default-600 transition hover:bg-default-100 hover:text-default-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                              title="View institution"
                              to={`/super-admin/institutions/${institution.id}`}
                            >
                              <Eye aria-hidden="true" className="size-4" />
                            </Link>
                            {canEdit && (
                              <Link
                                aria-label={`Edit ${institution.name}`}
                                className="inline-flex size-9 items-center justify-center rounded-md text-default-600 transition hover:bg-blue-50 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                                title="Edit institution"
                                to={`/super-admin/institutions/${institution.id}/edit`}
                              >
                                <Pencil aria-hidden="true" className="size-4" />
                              </Link>
                            )}
                            {institution.slug && (
                              <button
                                aria-label={`Open tenant workspace for ${institution.name}`}
                                className="inline-flex size-9 items-center justify-center rounded-md text-default-600 transition hover:bg-default-100 hover:text-default-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50"
                                disabled={openingTenantId === String(institution.id)}
                                onClick={() => void openTenantLogin(institution)}
                                title={openingTenantId === String(institution.id) ? 'Opening workspace' : 'Open tenant workspace'}
                                type="button"
                              >
                                {openingTenantId === String(institution.id)
                                  ? <RefreshCw aria-hidden="true" className="size-4 animate-spin" />
                                  : <ExternalLink aria-hidden="true" className="size-4" />}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          {!loading && filteredInstitutions.length > 0 && (
            <SuperAdminTablePagination
              firstItem={firstItem}
              lastItem={lastItem}
              onPageChange={setPage}
              page={page}
              totalItems={filteredInstitutions.length}
              totalPages={totalPages}
            />
          )}
        </section>
      </SuperAdminLayout>
    </>
  );
};

export default InstitutionsPage;
