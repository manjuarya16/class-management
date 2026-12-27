import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  LuBuilding2,
  LuCircleCheck,
  LuPencil,
  LuPlus,
  LuRefreshCw,
  LuSearch,
  LuTrash2,
  LuUsers,
  LuWrench,
  LuX,
} from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import { SearchableSelect } from '@/components/SearchableSelect';
import Pagination, { DEFAULT_PAGE_SIZE } from '@/components/Pagination';
import type { Classroom } from '@/interfaces/classroomInterface';
import { useClassroomStore } from '@/store';
const getClassrooms = () => useClassroomStore.getState().fetchClassrooms();
const deleteClassroom = (id: string) => useClassroomStore.getState().deleteClassroom(id);
import { showConfirm, showError, showSuccess } from '@/utils/swal';
import { usePermissions } from '@/utils/permissions';

const pageSize = DEFAULT_PAGE_SIZE;
type ActiveFilter = 'All' | 'Active' | 'Inactive';

const sortClassrooms = (items: Classroom[]) =>
  [...items].sort((left, right) => left.name.localeCompare(right.name));

const getInitials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(part => part[0]?.toUpperCase())
    .join('');

const ClassroomsPage = () => {
  const { canAny } = usePermissions();
  const canAddClassroom = canAny([['courses', 'can_add'], ['batches', 'can_add']]);
  const canEditClassroom = canAny([['courses', 'can_edit'], ['batches', 'can_edit']]);
  const canDeleteClassroom = canAny([['courses', 'can_delete'], ['batches', 'can_delete']]);
  const navigate = useNavigate();
  const location = useLocation();
  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState<ActiveFilter>('All');
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState(() => {
    const state = location.state as { classroomNotice?: unknown } | null;
    return typeof state?.classroomNotice === 'string' ? state.classroomNotice : '';
  });

  const filteredClassrooms = classrooms.filter(classroom => {
    const query = search.trim().toLowerCase();
    const matchesSearch =
      query.length === 0 ||
      [
        classroom.name,
        classroom.code,
        classroom.branch_name || '',
        classroom.branch_code || '',
        classroom.building_block,
        classroom.room_number,
        classroom.classroom_type,
        classroom.availability_status || '',
        classroom.maintenance_status,
        classroom.facilities.join(' '),
      ]
        .join(' ')
        .toLowerCase()
        .includes(query);
    const matchesActive =
      activeFilter === 'All' ||
      (activeFilter === 'Active' ? classroom.is_active : !classroom.is_active);
    return matchesSearch && matchesActive;
  });

  const pageCount = Math.max(1, Math.ceil(filteredClassrooms.length / pageSize));
  const paginatedClassrooms = filteredClassrooms.slice((page - 1) * pageSize, page * pageSize);



  useEffect(() => {
    setPage(current => Math.min(current, pageCount));
  }, [pageCount]);

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setLoadError('');
    getClassrooms()
      .then(items => {
        if (active) setClassrooms(sortClassrooms(items));
      })
      .catch(error => {
        if (active) {
          setLoadError(error instanceof Error ? error.message : 'Unable to load classrooms.');
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshKey]);

  const handleDelete = async (classroom: Classroom) => {
    const confirmed = await showConfirm(
      'Delete classroom?',
      `${classroom.name} (${classroom.code}) will be deleted.`,
      'Delete Classroom'
    );
    if (!confirmed) return;

    try {
      await deleteClassroom(classroom.id);
      setClassrooms(current => current.filter(item => item.id !== classroom.id));
      void showSuccess('Classroom Deleted', `${classroom.name} was deleted.`);
    } catch (error) {
      void showError(
        'Delete Failed',
        error instanceof Error ? error.message : 'Unable to delete classroom.'
      );
    }
  };

  return (
    <>
      <PageMeta title="Classroom Management | Academics" />
      <main className="space-y-5">
        {/* Stats Row */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-default-200 bg-card p-4 shadow-xs">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-default-500">Total Classrooms</p>
                <p className="mt-1 text-2xl font-bold text-default-900">{classrooms.length}</p>
                <p className="mt-1 text-xs text-default-500">Registered rooms &amp; labs</p>
              </div>
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <LuBuilding2 className="size-5" />
              </span>
            </div>
          </div>
          <div className="rounded-xl border border-default-200 bg-card p-4 shadow-xs">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-default-500">Active Rooms</p>
                <p className="mt-1 text-2xl font-bold text-emerald-600">{classrooms.filter(c => c.is_active).length}</p>
                <p className="mt-1 text-xs text-emerald-600">Ready for scheduling</p>
              </div>
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600">
                <LuCircleCheck className="size-5" />
              </span>
            </div>
          </div>
          <div className="rounded-xl border border-default-200 bg-card p-4 shadow-xs">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-default-500">Total Capacity</p>
                <p className="mt-1 text-2xl font-bold text-amber-600">{classrooms.reduce((sum, c) => sum + Number(c.seating_capacity || 0), 0)}</p>
                <p className="mt-1 text-xs text-amber-600">Combined seating</p>
              </div>
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-amber-500/10 text-amber-600">
                <LuUsers className="size-5" />
              </span>
            </div>
          </div>
          <div className="rounded-xl border border-default-200 bg-card p-4 shadow-xs">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-default-500">Maintenance</p>
                <p className="mt-1 text-2xl font-bold text-rose-600">{classrooms.filter(c => c.maintenance_status && c.maintenance_status.toLowerCase() !== 'good').length}</p>
                <p className="mt-1 text-xs text-rose-600">Needs attention</p>
              </div>
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-rose-500/10 text-rose-600">
                <LuWrench className="size-5" />
              </span>
            </div>
          </div>
        </section>

        {notice && (
          <div
            role="status"
            className="flex items-center justify-between gap-3 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700"
          >
            <span>{notice}</span>
            <button
              type="button"
              aria-label="Dismiss message"
              onClick={() => setNotice('')}
              className="rounded-lg p-1.5 text-default-500 hover:bg-default-100 hover:text-default-800"
            >
              <LuX className="size-4" />
            </button>
          </div>
        )}

        {loadError && (
          <p
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {loadError}
          </p>
        )}

        <section className="card overflow-hidden">
          <div className="border-b border-default-200 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex w-full max-w-2xl flex-col gap-2 sm:flex-row sm:items-center">
                <label className="relative w-full sm:w-80 shrink-0">
                  <LuSearch className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-default-500" />
                  <input
                    type="search"
                    className="form-input form-input-sm w-full ps-9 pe-3"
                    placeholder="Search classrooms..."
                    value={search}
                    onChange={event => {
                      setSearch(event.target.value);
                      setPage(1);
                    }}
                  />
                </label>
                <SearchableSelect
                  aria-label="Filter by active status"
                  className="form-input form-input-sm shrink-0 bg-white text-sm text-default-700"
                  style={{ width: '10rem' }}
                  value={activeFilter}
                  onChange={event => {
                    setActiveFilter(event.target.value as ActiveFilter);
                    setPage(1);
                  }}
                >
                  <option value="All">All statuses</option>
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </SearchableSelect>
              </div>
              <div className="ms-auto flex items-center gap-2">
                <button
                  type="button"
                  title="Refresh list"
                  aria-label="Refresh classroom list"
                  onClick={() => setRefreshKey(current => current + 1)}
                  disabled={isLoading}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3.5 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50 disabled:opacity-50"
                >
                  <LuRefreshCw className={`size-4 ${isLoading ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
                {canAddClassroom && (
                  <button
                    type="button"
                    onClick={() => navigate('/academics/classrooms/create')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-primary/90"
                  >
                    <LuPlus className="size-4" />
                    Add Classroom
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-start text-sm">
              <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                <tr>
                  <th className="px-4 py-3.5 text-start">Classroom</th>
                  <th className="px-4 py-3.5 text-start">Branch &amp; Location</th>
                  <th className="px-4 py-3.5 text-start">Capacity</th>
                  <th className="px-4 py-3.5 text-start">Availability</th>
                  <th className="px-4 py-3.5 text-start">Status</th>
                  <th className="px-4 py-3.5 text-end">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-default-100 text-sm text-default-800">
                {isLoading ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-12 text-center text-sm text-default-500">
                      Loading classrooms...
                    </td>
                  </tr>
                ) : loadError ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-12 text-center text-sm text-red-600">
                      {loadError}
                    </td>
                  </tr>
                ) : paginatedClassrooms.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-12 text-center text-sm text-default-500">
                      {classrooms.length === 0
                        ? 'No classrooms found. Add a classroom to get started.'
                        : 'No classrooms match these filters.'}
                    </td>
                  </tr>
                ) : (
                  paginatedClassrooms.map(classroom => (
                    <tr
                      key={classroom.id}
                      className="transition hover:bg-default-50/60"
                    >
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-3">
                          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-xs font-semibold text-emerald-700">
                            {getInitials(classroom.name)}
                          </span>
                          <div>
                            <p className="font-semibold text-default-900">{classroom.name}</p>
                            <p className="mt-0.5 text-[13px] text-default-500">
                              <span className="text-default-500">{classroom.code}</span> · {classroom.classroom_type}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-medium text-default-800">
                          {classroom.branch_name || 'Institute-wide'}
                        </p>
                        <p className="mt-0.5 text-[13px] text-default-500">
                          {classroom.building_block ? `${classroom.building_block} · ` : ''}
                          Room {classroom.room_number}
                          {classroom.floor !== null ? ` · Floor ${classroom.floor}` : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 font-semibold text-emerald-700 whitespace-nowrap">
                        {classroom.seating_capacity} seats
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                            classroom.availability_status === 'Available'
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                              : classroom.availability_status === 'Occupied'
                                ? 'border-cyan-200 bg-cyan-50 text-cyan-700'
                                : classroom.availability_status === 'Unavailable'
                                  ? 'border-red-200 bg-red-50 text-red-700'
                                  : 'border-default-200 bg-default-50 text-default-600'
                          }`}
                        >
                          {classroom.availability_status || 'Not set'}
                        </span>
                        {classroom.maintenance_status && (
                          <p className="mt-1 text-[13px] text-default-500">Condition: {classroom.maintenance_status}</p>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${
                            classroom.is_active
                              ? 'border-purple-200 bg-default-100 text-default-800'
                              : 'border-default-200 bg-default-50 text-default-600'
                          }`}
                        >
                          {classroom.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center justify-end gap-1.5">
                          {canEditClassroom && (
                            <button
                              type="button"
                              title="Edit classroom"
                              aria-label={`Edit ${classroom.name}`}
                              onClick={() =>
                                navigate(`/academics/classrooms/edit/${classroom.id}`)
                              }
                              className="inline-flex size-8 items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-amber-600 transition hover:bg-amber-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                            >
                                  <LuPencil className="size-4" />
                                </button>
                          )}
                          {canDeleteClassroom && (
                            <button
                              type="button"
                              title="Delete classroom"
                              aria-label={`Delete ${classroom.name}`}
                              onClick={() => void handleDelete(classroom)}
                              className="inline-flex size-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                            >
                                  <LuTrash2 className="size-4" />
                                </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <Pagination
            currentPage={page}
            pageSize={pageSize}
            totalItems={filteredClassrooms.length}
            onPageChange={setPage}
            itemLabel="classrooms"
          />
        </section>
      </main>
    </>
  );
};

export default ClassroomsPage;
