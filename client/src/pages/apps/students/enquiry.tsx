import { useEffect, useMemo, useState } from 'react';
import SearchableSelect from '@/components/SearchableSelect';
import { Link } from 'react-router-dom';
import {
  LuBellRing,


  LuEye,
  LuPlus,
  LuRefreshCw,
  LuRotateCcw,
  LuSearch,
  LuSquarePen,
  LuTrash2,
  LuTrendingUp,
  LuX,

} from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import Pagination, { DEFAULT_PAGE_SIZE } from '@/components/Pagination';
import { deleteEnquiry, getEnquiries, getEnquiryStaffOptions, reopenEnquiry } from '@/store/enquiryStore';
import type { EnquiryStaffOption } from '@/interfaces/enquiryInterface';
import type { Enquiry } from './enquiryData';
import { showError, showSuccess } from '@/utils/swal';
import { usePermissions } from '@/utils/permissions';

const statusStyles: Record<string, string> = {
  new: 'bg-sky-100 text-sky-700',
  contacted: 'bg-amber-100 text-amber-700',
  'follow-up': 'bg-amber-100 text-amber-700',
  interested: 'bg-green-100 text-green-700',
  converted: 'bg-violet-100 text-violet-700',
  lost: 'bg-red-100 text-red-700',
  draft: 'bg-default-100 text-default-600',
};

const formatSourceLabel = (source: string) =>
  (source || 'portal').replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

const Enquiry = () => {
  const { can } = usePermissions();
  const canAddEnquiry = can('admissions', 'can_add');
  const canDeleteEnquiry = can('admissions', 'can_delete');
  const [enquiries, setEnquiries] = useState<Enquiry[]>([]);
  const [staffOptions, setStaffOptions] = useState<EnquiryStaffOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [counsellorFilter, setCounsellorFilter] = useState('all');
  const [reminderFilter, setReminderFilter] = useState<'all' | 'due_today' | 'overdue'>('all');
  const [page, setPage] = useState(1);
  const pageSize = DEFAULT_PAGE_SIZE;
  const [enquiryToDelete, setEnquiryToDelete] = useState<Enquiry | null>(null);
  const [isDeletingEnquiry, setIsDeletingEnquiry] = useState(false);

  const todayIso = new Date().toISOString().slice(0, 10);

  const reminderStats = useMemo(() => {
    let dueToday = 0;
    let overdue = 0;
    for (const enq of enquiries) {
      const st = enq.status.toLowerCase();
      if (st === 'converted' || st === 'lost' || !enq.nextFollowUpInput) continue;
      if (enq.nextFollowUpInput === todayIso) dueToday += 1;
      else if (enq.nextFollowUpInput < todayIso) overdue += 1;
    }
    return { dueToday, overdue };
  }, [enquiries, todayIso]);

  const sourceOptions = useMemo(
    () => Array.from(new Set(enquiries.map((e) => e.source || 'portal'))),
    [enquiries],
  );
  const filteredEnquiries = useMemo(() => {
    const query = search.trim().toLowerCase();
    return enquiries.filter((enquiry) => {
      const matchesQuery =
        !query ||
        [
          enquiry.inquiryId,
          enquiry.studentName,
          enquiry.parentName,
          enquiry.mobile,
          enquiry.email,
          enquiry.interestedClass,
          enquiry.source,
          enquiry.assignedTo,
          enquiry.status,
        ].some((value) => value?.toLowerCase().includes(query));

      const st = enquiry.status.toLowerCase();
      const matchesStatus = statusFilter === 'all' || st === statusFilter;
      const matchesSource = sourceFilter === 'all' || (enquiry.source || 'portal') === sourceFilter;
      const matchesCounsellor =
        counsellorFilter === 'all' ||
        (counsellorFilter === 'unassigned' ? !enquiry.assignedToId : enquiry.assignedToId === counsellorFilter);

      let matchesReminder = true;
      if (reminderFilter === 'due_today') {
        matchesReminder =
          st !== 'converted' && st !== 'lost' && enquiry.nextFollowUpInput === todayIso;
      } else if (reminderFilter === 'overdue') {
        matchesReminder =
          st !== 'converted' &&
          st !== 'lost' &&
          Boolean(enquiry.nextFollowUpInput) &&
          enquiry.nextFollowUpInput! < todayIso;
      }

      return matchesQuery && matchesStatus && matchesSource && matchesCounsellor && matchesReminder;
    });
  }, [enquiries, search, statusFilter, sourceFilter, counsellorFilter, reminderFilter, todayIso]);


  const pageEnquiries = filteredEnquiries.slice((page - 1) * pageSize, page * pageSize);

  const handleDeleteEnquiry = async () => {
    if (!enquiryToDelete) return;

    setIsDeletingEnquiry(true);
    try {
      await deleteEnquiry(enquiryToDelete.id);
      setEnquiries((current) => current.filter((enquiry) => enquiry.id !== enquiryToDelete.id));
      setPage((current) => Math.min(current, Math.max(1, Math.ceil((filteredEnquiries.length - 1) / pageSize))));
      showSuccess('Deleted Successfully', 'Enquiry deleted successfully.');
      setEnquiryToDelete(null);
    } catch (error: unknown) {
      showError('Delete Failed', error instanceof Error ? error.message : 'Unable to delete enquiry');
    } finally {
      setIsDeletingEnquiry(false);
    }
  };

  const loadEnquiries = async () => {
    setIsLoading(true);
    setLoadError('');
    try {
      const [records, staff] = await Promise.all([
        getEnquiries(),
        getEnquiryStaffOptions().catch(() => []),
      ]);
      setEnquiries(records);
      setStaffOptions(staff);
    } catch (error: unknown) {
      setLoadError(error instanceof Error ? error.message : 'Unable to retrieve enquiries');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadEnquiries();
  }, []);

  const [reopeningId, setReopeningId] = useState<string | null>(null);

  const handleReopen = async (enquiry: Enquiry) => {
    setReopeningId(enquiry.id);
    try {
      const updated = await reopenEnquiry(enquiry.id);
      setEnquiries((current) =>
        current.map((item) =>
          item.id === enquiry.id ? { ...item, status: updated.status || 'contacted' } : item,
        ),
      );
      void showSuccess('Enquiry Reopened', `${enquiry.studentName}'s enquiry has been reopened.`);
    } catch (error: unknown) {
      void showError(
        'Reopen Failed',
        error instanceof Error ? error.message : 'Unable to reopen enquiry',
      );
    } finally {
      setReopeningId(null);
    }
  };

  return (
    <>
      <PageMeta title="Enquiry" />
      <main className="space-y-5">
        {/* Stats Row */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-default-200 bg-card p-4 shadow-xs">
            <p className="text-xs font-semibold uppercase tracking-wide text-default-500">Total Enquiries</p>
            <p className="mt-1 text-2xl font-bold text-default-900">{enquiries.length}</p>
            <p className="mt-1 text-xs text-default-500">All recorded enquiries</p>
          </div>
          <div className="rounded-xl border border-default-200 bg-card p-4 shadow-xs">
            <p className="text-xs font-semibold uppercase tracking-wide text-default-500">Open / Active</p>
            <p className="mt-1 text-2xl font-bold text-amber-600">{enquiries.filter(e => !['converted', 'lost'].includes(e.status.toLowerCase())).length}</p>
            <p className="mt-1 text-xs text-amber-600">In follow-up pipeline</p>
          </div>
          <div className="rounded-xl border border-default-200 bg-card p-4 shadow-xs">
            <p className="text-xs font-semibold uppercase tracking-wide text-default-500">Follow-up Due</p>
            <p className="mt-1 text-2xl font-bold text-rose-600">{enquiries.filter(e => !['converted', 'lost'].includes(e.status.toLowerCase()) && Boolean(e.nextFollowUpInput) && e.nextFollowUpInput! <= todayIso).length}</p>
            <p className="mt-1 text-xs text-rose-600">Due today or overdue</p>
          </div>
          <div className="rounded-xl border border-default-200 bg-card p-4 shadow-xs">
            <p className="text-xs font-semibold uppercase tracking-wide text-default-500">Converted</p>
            <p className="mt-1 text-2xl font-bold text-emerald-600">{enquiries.filter(e => e.status.toLowerCase() === 'converted').length}</p>
            <p className="mt-1 text-xs text-emerald-600">Admitted students</p>
          </div>
        </section>

        {(reminderStats.overdue > 0 || reminderStats.dueToday > 0) && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <div className="flex items-center gap-2.5">
              <LuBellRing className="size-5 shrink-0 text-amber-700" />
              <div>
                <p className="font-semibold">Follow-up Reminders</p>
                <p className="text-xs text-amber-800">
                  <b>{reminderStats.overdue}</b> overdue follow-up(s) � <b>{reminderStats.dueToday}</b> due today
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {reminderStats.overdue > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setReminderFilter((cur) => (cur === 'overdue' ? 'all' : 'overdue'));
                    setPage(1);
                  }}
                  className={`btn btn-sm ${reminderFilter === 'overdue' ? 'bg-rose-700 text-white' : 'bg-rose-600 text-white hover:bg-rose-700'}`}
                >
                  Overdue ({reminderStats.overdue})
                </button>
              )}
              {reminderStats.dueToday > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setReminderFilter((cur) => (cur === 'due_today' ? 'all' : 'due_today'));
                    setPage(1);
                  }}
                  className={`btn btn-sm ${reminderFilter === 'due_today' ? 'bg-amber-700 text-white' : 'bg-amber-600 text-white hover:bg-amber-700'}`}
                >
                  Due Today ({reminderStats.dueToday})
                </button>
              )}
              {reminderFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setReminderFilter('all')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3.5 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50 disabled:opacity-50 whitespace-nowrap"
                >
                  Show All
                </button>
              )}
            </div>
          </div>
        )}

        {/* Filter & Action Toolbar */}
        <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap xl:flex-nowrap items-center justify-between gap-2">
            <div className="flex flex-wrap lg:flex-nowrap items-center gap-2">
              <div className="relative w-full sm:w-56 xl:w-64 shrink-0">
                <LuSearch className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-default-400" />
                <input
                  className="w-full rounded-lg border border-default-200 py-2 pe-3 ps-9 text-sm text-default-800 placeholder-default-400 outline-none focus:border-primary"
                  type="search"
                  placeholder="Search student, parent, mobile, source..."
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setPage(1);
                  }}
                />
              </div>

              <SearchableSelect
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                className="rounded-lg border border-default-200 bg-white px-3 py-2 text-sm text-default-700 outline-none focus:border-primary min-w-[130px]"
              >
                <option value="all">All Statuses</option>
                <option value="new">New</option>
                <option value="contacted">Contacted</option>
                <option value="interested">Interested</option>
                <option value="converted">Converted</option>
                <option value="lost">Lost</option>
              </SearchableSelect>

              <SearchableSelect
                aria-label="Filter by source"
                value={sourceFilter}
                onChange={(e) => {
                  setSourceFilter(e.target.value);
                  setPage(1);
                }}
                className="rounded-lg border border-default-200 bg-white px-3 py-2 text-sm text-default-700 outline-none focus:border-primary min-w-[130px]"
              >
                <option value="all">All Sources</option>
                {sourceOptions.map((src) => (
                  <option key={src} value={src}>{formatSourceLabel(src)}</option>
                ))}
              </SearchableSelect>

              <SearchableSelect
                aria-label="Filter by counsellor"
                value={counsellorFilter}
                onChange={(e) => {
                  setCounsellorFilter(e.target.value);
                  setPage(1);
                }}
                className="rounded-lg border border-default-200 bg-white px-3 py-2 text-sm text-default-700 outline-none focus:border-primary min-w-[145px]"
              >
                <option value="all">All Counsellors</option>
                <option value="unassigned">Unassigned</option>
                {staffOptions.map((st) => (
                  <option key={st.id} value={st.id}>{st.name}</option>
                ))}
              </SearchableSelect>
            </div>

            <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void loadEnquiries()}
                disabled={isLoading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50 disabled:opacity-50 whitespace-nowrap"
              >
                <LuRefreshCw className={`size-4 ${isLoading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              <Link
                to="/students/enquiry/reports"
                className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50 disabled:opacity-50 whitespace-nowrap"
              >
                <LuTrendingUp className="size-4" />
                Reports
              </Link>
              {canAddEnquiry && (
                <Link
                  to="/students/enquiry/create"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-primary/90 whitespace-nowrap"
                >
                  <LuPlus className="size-4" />
                  Add Enquiry
                </Link>
              )}
            </div>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-default-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
              <table className="w-full text-start text-sm">
                <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                  <tr>
                    <th className="px-4 py-3.5 text-start">Student</th>
                    <th className="px-4 py-3.5 text-start">Course</th>
                    <th className="px-4 py-3.5 text-start">Source &amp; Counsellor</th>
                    <th className="px-4 py-3.5 text-start">Next Follow-up</th>
                    <th className="px-4 py-3.5 text-start">Status</th>
                    <th className="px-4 py-3.5 text-end">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-default-100 text-sm text-default-800">
                  {isLoading ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-sm text-default-500">
                        Loading enquiries...
                      </td>
                    </tr>
                  ) : loadError ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-sm text-danger">
                        {loadError}
                      </td>
                    </tr>
                  ) : filteredEnquiries.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-sm text-default-500">
                        {enquiries.length ? 'No enquiries match your filters.' : 'No enquiries found.'}
                      </td>
                    </tr>
                  ) : (
                    pageEnquiries.map((enquiry) => {
                      const st = enquiry.status.toLowerCase();
                      const isOpen = st !== 'converted' && st !== 'lost';
                      const isOverdue = isOpen && Boolean(enquiry.nextFollowUpInput) && enquiry.nextFollowUpInput! < todayIso;
                      const isDueToday = isOpen && enquiry.nextFollowUpInput === todayIso;
                      const initials = enquiry.studentName
                        .trim()
                        .split(/\s+/)
                        .filter(Boolean)
                        .slice(0, 2)
                        .map((p) => p[0]?.toUpperCase() || '')
                        .join('') || 'S';
                      return (
                        <tr key={enquiry.id} className="transition hover:bg-default-50/60">
                          <td className="px-4 py-3.5">
                            <div className="flex items-center gap-3">
                              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-xs font-semibold text-emerald-700">
                                {initials}
                              </span>
                              <div>
                                <p className="font-semibold text-default-900">{enquiry.studentName}</p>
                                <p className="mt-0.5 text-[13px] text-default-500">
                                  <span className="text-default-500">{enquiry.inquiryId || '-'}</span> · {enquiry.mobile}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3.5 font-medium text-default-800">
                            {enquiry.courseName || enquiry.interestedClass || '-'}
                          </td>
                          <td className="px-4 py-3.5">
                            <span className="inline-flex rounded-md border border-default-200 bg-default-50 px-2.5 py-0.5 text-xs font-medium text-default-700">
                              {formatSourceLabel(enquiry.source)}
                            </span>
                            <p className="mt-1 text-[13px] text-default-500">
                              {enquiry.assignedTo || 'Unassigned'}
                            </p>
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1.5 text-sm font-semibold ${
                                isOverdue
                                  ? 'text-rose-600'
                                  : isDueToday
                                    ? 'text-amber-600'
                                    : st === 'converted'
                                      ? 'text-emerald-700'
                                      : 'text-default-700 font-medium'
                              }`}
                            >
                              {enquiry.nextFollowUpInput && (
                                <LuBellRing
                                  className={`size-3.5 shrink-0 ${
                                    isOverdue ? 'text-rose-500' : isDueToday ? 'text-amber-500' : 'text-emerald-600'
                                  }`}
                                  aria-hidden="true"
                                />
                              )}
                              <span>{enquiry.nextFollowUp}</span>
                            </span>
                            {isOverdue && (
                              <span className="ms-2 rounded-full bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-700">
                                Overdue
                              </span>
                            )}
                            {isDueToday && (
                              <span className="ms-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                                Due Today
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${statusStyles[st] ?? 'bg-default-100 text-default-700'}`}
                            >
                              {enquiry.status}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 text-end">
                            <div className="flex items-center gap-2">
                              <Link
                                to={`/students/enquiry/${encodeURIComponent(enquiry.id)}/edit`}
                                className="inline-flex size-8 items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-amber-600 transition hover:bg-amber-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                                aria-label={`Edit ${enquiry.inquiryId || enquiry.studentName}`}
                              >
                                  <LuSquarePen className="size-4" />
                                </Link>
                              <Link
                                to={`/students/enquiry/${encodeURIComponent(enquiry.id)}`}
                                state={enquiry}
                                className="inline-flex size-8 items-center justify-center rounded-lg border border-blue-200 bg-blue-50 text-primary transition hover:bg-primary hover:text-white"
                                aria-label={`View ${enquiry.id}`}
                              >
                                  <LuEye className="size-4" />
                                </Link>
                              {st === 'lost' && (
                                <button
                                  type="button"
                                  className="flex size-8 items-center justify-center rounded-md bg-amber-100 text-amber-700 hover:bg-amber-200 disabled:opacity-50"
                                  title="Reopen Enquiry"
                                  aria-label={`Reopen ${enquiry.inquiryId || enquiry.studentName}`}
                                  onClick={() => void handleReopen(enquiry)}
                                  disabled={reopeningId === enquiry.id}
                                >
                                  <LuRotateCcw className="size-3.5" />
                                </button>
                              )}
                              {canDeleteEnquiry && (
                                <button
                                  type="button"
                                  className="inline-flex size-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                                  aria-label={`Delete ${enquiry.inquiryId || enquiry.studentName}`}
                                  onClick={() => setEnquiryToDelete(enquiry)}
                                  disabled={isDeletingEnquiry}
                                >
                                  <LuTrash2 className="size-4" />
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

            <Pagination
              currentPage={page}
              pageSize={pageSize}
              totalItems={filteredEnquiries.length}
              onPageChange={setPage}
              itemLabel="enquiries"
            />
        </div>
      </main>
      {enquiryToDelete && (
        <div
          className="fixed inset-0 z-80 flex items-center justify-center bg-black/50 p-3"
          role="presentation"
          onMouseDown={(event) => {
            if (!isDeletingEnquiry && event.target === event.currentTarget) {
              setEnquiryToDelete(null);
            }
          }}
        >
          <div
            className="relative w-full max-w-sm rounded-xl border border-default-200 bg-card px-6 py-8 shadow-xl"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-enquiry-title"
            aria-describedby="delete-enquiry-description"
          >
            <button
              type="button"
              className="absolute right-3 top-3 size-5 text-default-800"
              aria-label="Close dialog"
              disabled={isDeletingEnquiry}
              onClick={() => setEnquiryToDelete(null)}
            >
              <LuX className="size-5" />
            </button>
            <div className="text-center">
              <h2 id="delete-enquiry-title" className="mb-1 text-lg font-semibold text-default-800">
                Delete enquiry?
              </h2>
              <p id="delete-enquiry-description" className="text-sm text-default-500">
                This permanently deletes {enquiryToDelete.inquiryId || enquiryToDelete.studentName},
                its follow-up history, and associated notifications. Linked applications remain but
                lose their enquiry link.
              </p>
              <div className="mt-5 flex justify-center gap-2">
                <button
                  type="button"
                  className="btn bg-transparent text-default-700"
                  disabled={isDeletingEnquiry}
                  onClick={() => setEnquiryToDelete(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn bg-danger text-white"
                  disabled={isDeletingEnquiry}
                  onClick={handleDeleteEnquiry}
                >
                  {isDeletingEnquiry ? 'Deleting...' : 'Delete Enquiry'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default Enquiry;
