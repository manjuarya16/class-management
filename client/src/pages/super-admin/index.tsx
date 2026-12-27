import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import {
  Building2,
  CircleAlert,
  CreditCard,
  Plus,
  RefreshCw,
  ShieldCheck,
  Users,
  Zap,
} from 'lucide-react';
import PageMeta from '@/components/PageMeta';
import SuperAdminLayout from '@/layouts/SuperAdminLayout';
import type { SuperAdminUser } from '@/interfaces/superAdminUser';
import type { Institution } from '@/interfaces/institution';
import type { InstitutionsResponse } from '@/interfaces/institutionsResponse';
import superAdminApi from '@/services/superAdminApi';
import { hasSuperAdminPermission } from '@/utils/superAdminPermissions';

const getInstitutionStatus = (institution: Institution): string => {
  const status = institution.computed_status || institution.subscription_status;
  if (status) return status;
  if (typeof institution.status === 'boolean') {
    return institution.status ? 'Active' : 'Suspended';
  }
  if (typeof institution.status === 'string') return institution.status;
  return 'Unknown';
};

const SuperAdminDashboard = () => {
  const admin = useMemo(() => {
    try {
      const saved = sessionStorage.getItem('super_admin_user');
      return saved ? (JSON.parse(saved) as SuperAdminUser) : null;
    } catch {
      return null;
    }
  }, []);
  const canViewInstitutions = hasSuperAdminPermission(admin, 'platform.organizations.view');
  const canCreateInstitutions = hasSuperAdminPermission(admin, 'platform.organizations.create');
  const [institutions, setInstitutions] = useState<Institution[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadInstitutions = useCallback(async () => {
    if (!canViewInstitutions) {
      setLoading(false);
      setError('You do not have permission to view institutions.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const { data } = await superAdminApi.get<InstitutionsResponse>('/admin/institutions');
      if (!data.success || !Array.isArray(data.data)) {
        throw new Error(data.message || 'The server returned an invalid institution list.');
      }
      setInstitutions(data.data);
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
  }, [canViewInstitutions]);

  useEffect(() => {
    void loadInstitutions();
  }, [loadInstitutions]);

  const counts = useMemo(() => {
    return institutions.reduce(
      (summary, institution) => {
        const status = getInstitutionStatus(institution).toLowerCase();
        if (status.includes('trial')) summary.trials += 1;
        else if (status.includes('active')) summary.active += 1;
        else if (status.includes('expired') || status.includes('suspend')) summary.attention += 1;
        return summary;
      },
      { active: 0, trials: 0, attention: 0 }
    );
  }, [institutions]);

  const statCards = [
    { label: 'Total institutions', value: institutions.length, icon: Building2, color: 'blue' },
    { label: 'Active institutions', value: counts.active, icon: ShieldCheck, color: 'emerald' },
    { label: 'Trial institutions', value: counts.trials, icon: Users, color: 'violet' },
    { label: 'Needs attention', value: counts.attention, icon: CreditCard, color: 'amber' },
  ] as const;

  return (
    <>
      <PageMeta title="Super Admin Dashboard" />
      <SuperAdminLayout activeSection="dashboard">
        <div id="overview">
            <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-primary">
                  Super Admin · Platform overview
                </p>
                <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">
                  SaaS Executive Dashboard
                </h1>
                <p className="mt-2 text-sm text-slate-500">
                  Monitor institution tenants and their current status from one place.
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                <button
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                  disabled={loading}
                  onClick={() => void loadInstitutions()}
                  type="button"
                >
                  <RefreshCw aria-hidden="true" className={`size-4 ${loading ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
                {canCreateInstitutions && (
                  <Link
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-600"
                    to="/super-admin/institutions/new"
                  >
                    <Plus aria-hidden="true" className="size-4" />
                    Add institution
                  </Link>
                )}
              </div>
            </div>

            <section
              aria-label="Super admin quick actions"
              className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <div className="flex items-center gap-2">
                <span className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Zap aria-hidden="true" className="size-4" />
                </span>
                <span className="text-xs font-bold text-slate-800">
                  Super Admin Quick Actions
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {canViewInstitutions && (
                  <Link
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
                    to="/super-admin/institutions"
                  >
                    <Building2 aria-hidden="true" className="size-4" />
                    Manage institutions
                  </Link>
                )}
              </div>
            </section>

            {error && (
              <div
                className="mb-6 flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 sm:flex-row sm:items-center sm:justify-between"
                role="alert"
              >
                <span className="flex items-start gap-2">
                  <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                  {error}
                </span>
                <button
                  className="shrink-0 font-semibold underline underline-offset-2"
                  onClick={() => void loadInstitutions()}
                  type="button"
                >
                  Try again
                </button>
              </div>
            )}

            {canViewInstitutions && (
            <>
            <section aria-label="Institution statistics" className="mb-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {statCards.map(({ label, value, icon: Icon, color }) => (
                <article
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
                  key={label}
                >
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium text-slate-500">{label}</p>
                    <span
                      className={`flex size-10 items-center justify-center rounded-xl ${
                        color === 'blue'
                          ? 'bg-primary/10 text-primary'
                          : color === 'emerald'
                            ? 'bg-emerald-50 text-emerald-700'
                            : color === 'violet'
                              ? 'bg-violet-50 text-violet-700'
                              : 'bg-amber-50 text-amber-700'
                      }`}
                    >
                      <Icon aria-hidden="true" className="size-5" />
                    </span>
                  </div>
                  <p className="mt-5 text-3xl font-semibold tracking-tight text-slate-950">
                    {loading ? '—' : value.toLocaleString()}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">Live institution data</p>
                </article>
              ))}
            </section>

            </>
            )}

            <p className="mt-6 text-center text-xs text-slate-400">
              Class Management · Super Admin Portal
            </p>
        </div>
      </SuperAdminLayout>
    </>
  );
};

export default SuperAdminDashboard;
