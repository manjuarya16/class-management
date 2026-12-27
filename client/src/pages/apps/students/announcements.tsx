import { useEffect, useMemo, useState } from 'react';
import { Eye, EyeOff, Pencil, Plus, Trash2 } from 'lucide-react';
import { LuArrowDownUp, LuRefreshCw, LuSearch } from 'react-icons/lu';
import { Link } from 'react-router-dom';
import PageMeta from '@/components/PageMeta';
import { SearchableSelect } from '@/components/SearchableSelect';
import Pagination, { DEFAULT_PAGE_SIZE } from '@/components/Pagination';
import DeleteConfirmModal from '@/components/DeleteConfirmModal';
import {
  deleteAnnouncement,
  getInstituteAnnouncements,
  updateAnnouncementStatus,
  type Announcement,
} from '@/services/announcementService';
import { sanitizeRichHtml } from '@/utils/sanitizeRichHtml';
import { showError, showSuccess } from '@/utils/swal';

const pageSize = DEFAULT_PAGE_SIZE;

const formatDate = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
};

const getAnnouncementPreview = (message: string) => {
  const parsed = new DOMParser().parseFromString(sanitizeRichHtml(message), 'text/html');
  return (parsed.body.textContent || '').replace(/\s+/g, ' ').trim();
};

const InstituteAnnouncements = () => {
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Announcement | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);
  const [sortNewestFirst, setSortNewestFirst] = useState(true);
  const [error, setError] = useState('');

  const filteredAnnouncements = useMemo(() => {
    const query = search.trim().toLowerCase();
    return announcements
      .filter(announcement =>
        (statusFilter === 'all' || announcement.status === statusFilter) &&
        (!query || `${announcement.title} ${getAnnouncementPreview(announcement.message)}`.toLowerCase().includes(query)),
      )
      .sort((left, right) => sortNewestFirst
        ? right.published_at.localeCompare(left.published_at)
        : left.published_at.localeCompare(right.published_at));
  }, [announcements, search, sortNewestFirst, statusFilter]);
  const pageCount = Math.max(1, Math.ceil(filteredAnnouncements.length / pageSize));
  const paginatedAnnouncements = useMemo(
    () => filteredAnnouncements.slice((page - 1) * pageSize, page * pageSize),
    [filteredAnnouncements, page],
  );

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    getInstituteAnnouncements()
      .then(items => { if (active) setAnnouncements(items); })
      .catch(reason => {
        if (active) setError(reason instanceof Error ? reason.message : 'Unable to load announcements.');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [refreshKey]);

  useEffect(() => {
    setPage(current => Math.min(current, pageCount));
  }, [pageCount]);

  const handleStatusChange = async (announcement: Announcement) => {
    if (!announcement.status) return;
    const nextStatus = announcement.status === 'active' ? 'inactive' : 'active';
    setUpdatingId(announcement.id);
    setError('');
    try {
      await updateAnnouncementStatus(announcement.id, nextStatus);
      setAnnouncements(current => current.map(item =>
        item.id === announcement.id ? { ...item, status: nextStatus } : item,
      ));
      showSuccess(nextStatus === 'active' ? 'Announcement published' : 'Announcement hidden');
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Please try again.';
      setError(message);
      showError('Unable to update announcement', message);
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteAnnouncement(deleteTarget.id);
      setAnnouncements(current => current.filter(item => item.id !== deleteTarget.id));
      setDeleteTarget(null);
      showSuccess('Announcement deleted', `"${deleteTarget.title}" has been deleted.`);
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Please try again.';
      setError(message);
      showError('Unable to delete announcement', message);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <PageMeta title="Student Announcements" />
      <main className="space-y-5">
        <section className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <label className="relative w-full sm:w-80 shrink-0">
                <LuSearch className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-default-400" />
                <input
                  type="search"
                  aria-label="Search announcements"
                  className="w-full rounded-lg border border-default-200 py-2 ps-9 pe-3 text-sm text-default-800 placeholder-default-400 outline-none focus:border-primary"
                  placeholder="Search announcement title, message..."
                  value={search}
                  onChange={event => {
                    setSearch(event.target.value);
                    setPage(1);
                  }}
                />
              </label>
              <SearchableSelect
                aria-label="Filter announcements by status"
                className="rounded-lg border border-default-200 bg-white px-3 py-2 text-sm text-default-700 outline-none focus:border-primary"
                style={{ width: '10rem' }}
                value={statusFilter}
                onChange={event => {
                  setStatusFilter(event.target.value as typeof statusFilter);
                  setPage(1);
                }}
              >
                <option value="all">All statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </SearchableSelect>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setRefreshKey(current => current + 1)}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3.5 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50 disabled:opacity-50 whitespace-nowrap"
              >
                <LuRefreshCw className={`size-4 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              <Link
                to="/students/announcements/create"
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-primary/90 whitespace-nowrap"
              >
                <Plus className="size-4" />
                Create announcement
              </Link>
            </div>
          </div>
        </section>

        <section className="overflow-hidden rounded-xl border border-default-200 bg-white shadow-sm">
          {error && <p role="alert" className="border-b border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">{error}</p>}

          <div className="overflow-x-auto">
            <table className="w-full text-start text-sm">
              <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                <tr className="whitespace-nowrap text-sm font-semibold uppercase tracking-wide text-default-500">
                  <th scope="col" className="px-3 py-3 text-start">Announcement</th>
                  <th scope="col" className="px-3 py-3 text-start">
                    <button type="button" onClick={() => setSortNewestFirst(current => !current)} className="inline-flex items-center gap-1">
                      Published <LuArrowDownUp className="size-3" />
                    </button>
                  </th>
                  <th scope="col" className="px-3 py-3 text-start">Hide after</th>
                  <th scope="col" className="px-3 py-3 text-start">Status</th>
                  <th scope="col" className="px-3 py-3 text-end">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-default-100 text-sm text-default-800">
                {loading ? (
                  <tr><td colSpan={5} className="px-4 py-12 text-center text-sm text-default-500">Loading announcements...</td></tr>
                ) : filteredAnnouncements.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-12 text-center text-sm text-default-500">
                      {error && announcements.length === 0
                        ? 'Unable to load announcements.'
                        : announcements.length === 0
                          ? 'No announcements yet. Create one to share it with students.'
                          : 'No announcements match these filters.'}
                    </td>
                  </tr>
                ) : paginatedAnnouncements.map(announcement => {
                  const preview = getAnnouncementPreview(announcement.message);
                  return (
                    <tr key={announcement.id} className="align-middle">
                      <td className="max-w-xl px-3 py-4">
                        <p className="font-semibold text-default-900">{announcement.title}</p>
                        <p className="mt-1 truncate text-default-500" title={preview}>{preview}</p>
                      </td>
                      <td className="whitespace-nowrap px-3 py-4 text-default-600">{formatDate(announcement.published_at)}</td>
                      <td className="whitespace-nowrap px-3 py-4 text-default-600">
                        {announcement.expires_at ? formatDate(announcement.expires_at) : 'No expiry'}
                      </td>
                      <td className="px-3 py-4">
                        <span className={`rounded-full px-2.5 py-1 text-xs font-medium capitalize ${
                          announcement.status === 'active'
                            ? 'bg-green-50 text-green-700'
                            : 'bg-default-100 text-default-600'
                        }`}>{announcement.status}</span>
                      </td>
                      <td className="px-3 py-4">
                        <div className="flex justify-end gap-1">
                          <Link
                            to={`/students/announcements/edit/${announcement.id}`}
                            aria-label={`Edit ${announcement.title}`}
                            title="Edit announcement"
                            className="btn flex size-8 items-center justify-center rounded-full border border-default-200 bg-white text-default-600 hover:text-primary"
                          >
                            <Pencil className="size-4" />
                          </Link>
                          <button
                            type="button"
                            disabled={updatingId === announcement.id}
                            onClick={() => void handleStatusChange(announcement)}
                            aria-label={announcement.status === 'active' ? `Hide ${announcement.title}` : `Publish ${announcement.title}`}
                            title={announcement.status === 'active' ? 'Hide from students' : 'Publish to students'}
                            className="btn flex size-8 items-center justify-center rounded-full border border-default-200 bg-white text-default-600 hover:text-primary disabled:opacity-50"
                          >
                            {announcement.status === 'active' ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(announcement)}
                            aria-label={`Delete ${announcement.title}`}
                            title="Delete announcement"
                            className="inline-flex size-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                          >
                                  <Trash2 className="size-4" />
                                </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <Pagination
            currentPage={page}
            pageSize={pageSize}
            totalItems={filteredAnnouncements.length}
            onPageChange={setPage}
            itemLabel="announcements"
          />
        </section>
      </main>
      <DeleteConfirmModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
        title="Delete announcement?"
        description={deleteTarget ? `Delete "${deleteTarget.title}"? This will remove it from student portals.` : undefined}
        confirmText="Delete"
        isLoading={deleting}
      />
    </>
  );
};

export default InstituteAnnouncements;
