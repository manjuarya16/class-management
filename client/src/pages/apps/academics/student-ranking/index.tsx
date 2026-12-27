import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  LuAward,
  LuCalendarDays,
  LuCircleCheck,

  LuClock3,
  LuPlus,
  LuRefreshCw,
  LuSearch,
  LuTrash2,
  LuPencil,
  LuLayers3,
} from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import { SearchableSelect } from '@/components/SearchableSelect';
import {
  deleteRankingSystem,
  getRankingSystems,
  type RankingSystem,
  type RankingSystemStatus,
} from '@/services/rankingSystemService';
import { showConfirm, showError, showSuccess } from '@/utils/swal';

const statusStyles: Record<RankingSystemStatus, string> = {
  active: 'bg-emerald-50 text-emerald-700',
  pending: 'bg-amber-50 text-amber-700',
  completed: 'bg-blue-50 text-blue-700',
  inactive: 'bg-rose-50 text-rose-700',
  scheduled: 'bg-violet-50 text-violet-700',
};

const formatDate = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

const StudentRankingSystems = () => {
  const [systems, setSystems] = useState<RankingSystem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | RankingSystemStatus>('all');

  const loadSystems = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      setSystems(await getRankingSystems());
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Unable to load ranking systems.';
      setLoadError(message);
      void showError('Load Failed', message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSystems();
  }, [loadSystems]);

  const filteredSystems = useMemo(() => {
    const query = search.trim().toLowerCase();
    return systems.filter(system => {
      const matchesStatus = statusFilter === 'all' || system.status === statusFilter;
      const matchesSearch =
        !query ||
        [system.name, system.reference_code, system.description].some(value =>
          value.toLowerCase().includes(query)
        );
      return matchesStatus && matchesSearch;
    });
  }, [search, statusFilter, systems]);

  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const activeCount = systems.filter(system => system.status === 'active').length;
  const pendingCount = systems.filter(system => system.status === 'pending').length;
  const thisMonthCount = systems.filter(system => new Date(system.created_at) >= monthStart).length;

  const handleDelete = async (system: RankingSystem) => {
    const confirmed = await showConfirm(
      'Delete ranking system?',
      `“${system.name}” will be permanently deleted.`,
      'Delete Ranking System'
    );
    if (!confirmed) return;

    try {
      await deleteRankingSystem(system.id);
      setSystems(current => current.filter(item => item.id !== system.id));
      void showSuccess('Ranking System Deleted', `${system.name} has been deleted.`);
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Unable to delete ranking system.';
      setLoadError(message);
      void showError('Delete Failed', message);
    }
  };

  const summaryCards = [
    { label: 'Total Records', value: systems.length, Icon: LuLayers3, style: 'bg-violet-50 text-violet-600' },
    { label: 'Active', value: activeCount, Icon: LuCircleCheck, style: 'bg-emerald-50 text-emerald-600' },
    { label: 'Pending', value: pendingCount, Icon: LuClock3, style: 'bg-amber-50 text-amber-600' },
    { label: 'This Month', value: thisMonthCount, Icon: LuCalendarDays, style: 'bg-blue-50 text-primary' },
  ];

  return (
    <>
      <PageMeta title="Student Ranking Configuration | Academics" />
      <main className="space-y-5">
        <div className="flex flex-col justify-end gap-4 sm:flex-row sm:items-center">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void loadSystems()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-primary/90 disabled:opacity-50 whitespace-nowrap"
            >
              <LuRefreshCw className="me-2 size-4" />Refresh
            </button>
            <Link to="/academics/student-ranking/create" className="btn bg-primary text-white">
              <LuPlus className="me-2 size-4" />Add Ranking System
            </Link>
          </div>
        </div>

        {loadError && (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {loadError}
          </p>
        )}

        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Ranking system summary">
          {summaryCards.map(({ label, value, Icon, style }) => (
            <article key={label} className="card flex flex-row items-center justify-between p-4">
              <div>
                <p className="text-xs text-default-500">{label}</p>
                <p className="mt-1 text-xl font-semibold text-default-900">{loading ? '—' : value}</p>
              </div>
              <span className={`flex size-10 items-center justify-center rounded-lg ${style}`}>
                <Icon className="size-5" />
              </span>
            </article>
          ))}
        </section>

        <section className="space-y-4">
          <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h2 className="font-semibold text-default-900">Ranking Systems</h2>
              <p className="mt-1 text-xs text-default-500">Manage student ranking configurations for your institution.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <label className="relative w-full sm:w-80 shrink-0">
                <LuSearch className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-default-400" />
                <input
                  className="form-input w-full ps-9"
                  value={search}
                  onChange={event => setSearch(event.target.value)}
                  placeholder="Search name or reference"
                  aria-label="Search ranking systems"
                />
              </label>
              <SearchableSelect
                className="form-select min-w-36 border border-default-200 outline-none focus:border-default-300 focus:ring-0"
                value={statusFilter}
                onChange={event => setStatusFilter(event.target.value as 'all' | RankingSystemStatus)}
                aria-label="Filter by status"
              >
                <option value="all">All statuses</option>
                <option value="active">Active</option>
                <option value="pending">Pending</option>
                <option value="completed">Completed</option>
                <option value="inactive">Inactive</option>
                <option value="scheduled">Scheduled</option>
              </SearchableSelect>
            </div>
          </div>

          {loading ? (
            <p className="py-12 text-center text-sm text-default-500">Loading ranking systems...</p>
          ) : filteredSystems.length === 0 ? (
            <div className="py-12 text-center">
              <LuAward className="mx-auto size-10 text-default-300" />
              <h3 className="mt-3 font-semibold text-default-800">
                {systems.length ? 'No matching ranking systems' : 'No ranking systems yet'}
              </h3>
              <p className="mt-1 text-sm text-default-500">
                {systems.length ? 'Try another search or status filter.' : 'Create a ranking system to get started.'}
              </p>
              {!systems.length && (
                <Link to="/academics/student-ranking/create" className="btn mt-4 bg-primary text-white">
                  <LuPlus className="me-2 size-4" />Add Ranking System
                </Link>
              )}
            </div>
          ) : (
            <div className="grid gap-5 md:grid-cols-2 2xl:grid-cols-3">
              {filteredSystems.map(system => (
                <article key={system.id} className="flex h-full flex-col rounded-xl border border-default-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
                  <div className="flex items-start gap-3">
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-pink-50 text-pink-600">
                      <LuAward className="size-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <h3 className="font-semibold text-default-900">{system.name}</h3>
                        <span className={`rounded-full px-2 py-1 text-xs font-semibold capitalize ${statusStyles[system.status]}`}>
                          {system.status}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-default-500">Reference {system.reference_code}</p>
                    </div>
                  </div>
                  <p className="mt-4 min-h-10 text-sm text-default-600">
                    {system.description || 'No description provided.'}
                  </p>
                  <div className="mt-4 flex items-center justify-between border-t border-default-100 pt-3 text-xs text-default-500">
                    <span>Updated</span>
                    <time dateTime={system.updated_at}>{formatDate(system.updated_at)}</time>
                  </div>
                  <div className="mt-auto flex gap-2 pt-4">
                    <Link
                      to={`/academics/student-ranking/${encodeURIComponent(system.id)}/edit`}
                      className="btn flex-1 border border-default-200 bg-default-50 text-default-700"
                    >
                      <LuPencil className="me-2 size-4" />Edit
                    </Link>
                    <button
                      type="button"
                      onClick={() => void handleDelete(system)}
                      aria-label={`Delete ${system.name}`}
                      className="inline-flex size-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                    >
                                  <LuTrash2 className="size-4" />
                                </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </main>
    </>
  );
};

export default StudentRankingSystems;
