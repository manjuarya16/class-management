import { useEffect, useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  LuArrowLeft,
  LuBookOpen,
  LuCircleCheck,
  LuPlus,
  LuRefreshCw,
  LuSearch,
  LuPencil,
  LuTrash2,
  LuLayers,
  LuBookMarked,
} from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import Pagination, { DEFAULT_PAGE_SIZE } from '@/components/Pagination';
import { SearchableSelect } from '@/components/SearchableSelect';
import { showSuccess, showError } from '@/utils/swal';
import DeleteConfirmModal from '@/components/DeleteConfirmModal';
import { MultiSelectAutocomplete, type MultiSelectOption } from '@/components/MultiSelectAutocomplete';
import { usePermissions } from '@/utils/permissions';
import { type Subject, type Course } from '@/interfaces/courseInterface';
import { useCourseStore } from '@/store';
const getSubjects = (params?: { active_only?: boolean }) => useCourseStore.getState().fetchSubjects(params);
const deleteSubject = (id: string) => useCourseStore.getState().deleteSubject(id);
const getCourses = (params?: { for_admission?: boolean; active_only?: boolean }) => useCourseStore.getState().fetchCourses(params);
const updateSubjectCourses = (subjectId: string, courseIds: string[]) => useCourseStore.getState().updateSubjectCourses(subjectId, courseIds);

const typeColors: Record<string, string> = {
  Core: 'bg-blue-50 text-blue-700 border-blue-200',
  Theory: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  Practical: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  Elective: 'bg-amber-50 text-amber-700 border-amber-200',
};

const SubjectManagement = () => {
  const { can } = usePermissions();
  const canAddSubject = can('academics.subjects', 'can_add');
  const canEditSubject = can('academics.subjects', 'can_edit');
  const canDeleteSubject = can('academics.subjects', 'can_delete');
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [allCourses, setAllCourses] = useState<Course[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Subject Courses Inline View
  const [selectedSubjectForCourses, setSelectedSubjectForCourses] = useState<Subject | null>(null);
  const [subjectCourseSearch, setSubjectCourseSearch] = useState('');
  const [selectedSubjectCourseIds, setSelectedSubjectCourseIds] = useState<string[]>([]);
  const [isSavingSubjectCourses, setIsSavingSubjectCourses] = useState(false);

  // Filters
  const [search, setSearch] = useState('');
  const [selectedType, setSelectedType] = useState('All');
  const [selectedStatus, setSelectedStatus] = useState('All');

  // Delete Confirmation State
  const [deleteTargetSubject, setDeleteTargetSubject] = useState<Subject | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadSubjects = async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const [data, coursesData] = await Promise.all([
        getSubjects(),
        getCourses().catch(() => []),
      ]);
      setSubjects(data);
      setAllCourses(coursesData);
      if (selectedSubjectForCourses) {
        const refreshed = data.find(s => s.id === selectedSubjectForCourses.id) || null;
        setSelectedSubjectForCourses(refreshed);
        if (refreshed) {
          setSelectedSubjectCourseIds((refreshed.courses || []).map(c => c.id));
        }
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to retrieve subjects');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadSubjects();
  }, []);

  const handleDelete = (sub: Subject) => {
    setDeleteTargetSubject(sub);
  };

  const confirmDelete = async () => {
    if (!deleteTargetSubject) return;
    setIsDeleting(true);
    try {
      await deleteSubject(deleteTargetSubject.id);
      showSuccess('Subject Deleted', `Subject "${deleteTargetSubject.name}" has been deleted.`);
      setDeleteTargetSubject(null);
      await loadSubjects();
    } catch (err: unknown) {
      const msg = (err as any)?.response?.data?.message || (err instanceof Error ? err.message : 'Error deleting subject');
      setDeleteTargetSubject(null);
      showError('Cannot Delete Subject', msg);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleOpenSubjectCourses = (sub: Subject) => {
    setSelectedSubjectForCourses(sub);
    setSelectedSubjectCourseIds((sub.courses || []).map(c => c.id));
    setSubjectCourseSearch('');
  };

  const handleSaveSubjectCourses = async () => {
    if (!selectedSubjectForCourses) return;
    setIsSavingSubjectCourses(true);
    try {
      await updateSubjectCourses(selectedSubjectForCourses.id, selectedSubjectCourseIds);
      const data = await getSubjects();
      setSubjects(data);
      const refreshed = data.find(s => s.id === selectedSubjectForCourses.id) || null;
      setSelectedSubjectForCourses(refreshed);
      if (refreshed) {
        setSelectedSubjectCourseIds((refreshed.courses || []).map(c => c.id));
      }
      showSuccess('Courses Updated', `Course assignments updated for "${selectedSubjectForCourses.name}".`);
    } catch (err: unknown) {
      showError('Error updating courses', err instanceof Error ? err.message : 'Failed to update course assignments');
    } finally {
      setIsSavingSubjectCourses(false);
    }
  };

  const handleUnassignCourseFromSubject = async (courseId: string, courseName: string) => {
    if (!selectedSubjectForCourses) return;
    const nextIds = (selectedSubjectForCourses.courses || [])
      .map(c => c.id)
      .filter(id => id !== courseId);
    setIsSavingSubjectCourses(true);
    try {
      await updateSubjectCourses(selectedSubjectForCourses.id, nextIds);
      const data = await getSubjects();
      setSubjects(data);
      const refreshed = data.find(s => s.id === selectedSubjectForCourses.id) || null;
      setSelectedSubjectForCourses(refreshed);
      setSelectedSubjectCourseIds(nextIds);
      showSuccess('Course Unassigned', `Removed "${courseName}" from "${selectedSubjectForCourses.name}".`);
    } catch (err: unknown) {
      showError('Error unassigning course', err instanceof Error ? err.message : 'Failed to unassign course');
    } finally {
      setIsSavingSubjectCourses(false);
    }
  };

  const [page, setPage] = useState(1);
  const pageSize = DEFAULT_PAGE_SIZE;

  const filteredSubjects = useMemo(() => {
    return subjects.filter(s => {
      const matchSearch =
        !search.trim() ||
        s.name.toLowerCase().includes(search.toLowerCase()) ||
        s.code.toLowerCase().includes(search.toLowerCase());
      const matchType = selectedType === 'All' || s.type === selectedType;
      const matchStatus = selectedStatus === 'All' || s.status.toLowerCase() === selectedStatus.toLowerCase();
      return matchSearch && matchType && matchStatus;
    });
  }, [subjects, search, selectedType, selectedStatus]);

  useEffect(() => {
    setPage(1);
  }, [search, selectedType, selectedStatus]);

  const pageCount = Math.max(1, Math.ceil(filteredSubjects.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const pageSubjects = filteredSubjects.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <>
      <PageMeta title="Subject Management | Admin Portal" />
      <main className="space-y-5">
        {selectedSubjectForCourses ? (
          <div className="space-y-5">
            <div className="rounded-xl border border-default-200 bg-white p-5 shadow-sm">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3.5">
                  <button
                    type="button"
                    onClick={() => setSelectedSubjectForCourses(null)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3.5 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50 disabled:opacity-50 whitespace-nowrap"
                  >
                    <LuArrowLeft className="size-4 text-primary" /> Back to Subjects
                  </button>
                  <div>
                    <h2 className="text-lg font-bold text-default-900 flex items-center gap-2">
                      <LuLayers className="size-5 text-purple-600" />
                      Assigned Courses: {selectedSubjectForCourses.name}
                    </h2>
                    <p className="text-xs text-default-500 font-mono mt-0.5">
                      Subject Code: {selectedSubjectForCourses.code} • Assigned Courses:{' '}
                      {(selectedSubjectForCourses.courses || []).length}
                    </p>
                  </div>
                </div>

                <div className="relative">
                  <LuSearch className="absolute start-3 top-1/2 size-3.5 -translate-y-1/2 text-default-400" />
                  <input
                    type="text"
                    value={subjectCourseSearch}
                    onChange={e => setSubjectCourseSearch(e.target.value)}
                    placeholder="Filter assigned courses..."
                    className="rounded-lg border border-default-200 py-1.5 pe-3 ps-8 text-xs text-default-800 placeholder-default-400 outline-none focus:border-primary w-64"
                  />
                </div>
              </div>

              {canEditSubject && (
                <div className="mt-4 border-t border-default-100 pt-4">
                  <label className="block text-xs font-semibold text-default-700 mb-1.5">
                    Assign / Unassign Courses
                  </label>
                  <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start">
                    <div className="flex-1">
                      <MultiSelectAutocomplete
                        options={allCourses.map(
                          (course): MultiSelectOption => ({
                            value: course.id,
                            label: course.name,
                            badge: course.code,
                            subtitle: [course.category, course.level].filter(Boolean).join(' • '),
                          }),
                        )}
                        value={selectedSubjectCourseIds}
                        onChange={setSelectedSubjectCourseIds}
                        placeholder="Select courses for this subject..."
                        searchPlaceholder="Search courses by name or code..."
                        emptyText="No courses found"
                        disabled={isSavingSubjectCourses}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleSaveSubjectCourses}
                      disabled={isSavingSubjectCourses}
                      className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-primary/90 disabled:opacity-50"
                    >
                      {isSavingSubjectCourses ? 'Saving...' : 'Save Courses'}
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="overflow-hidden rounded-xl border border-default-200 bg-white shadow-sm">
              {(() => {
                const q = subjectCourseSearch.trim().toLowerCase();
                const assignedCourses = (selectedSubjectForCourses.courses || []).filter(
                  c =>
                    !q ||
                    c.name.toLowerCase().includes(q) ||
                    c.code.toLowerCase().includes(q) ||
                    (c.category && c.category.toLowerCase().includes(q)),
                );
                if (assignedCourses.length === 0) {
                  return (
                    <div className="py-16 text-center">
                      <LuLayers className="mx-auto size-10 text-default-300" />
                      <h4 className="mt-3 text-base font-semibold text-default-800">
                        No courses assigned
                      </h4>
                      <p className="mt-1 text-xs text-default-500">
                        {canEditSubject
                          ? 'Use the selector above to assign this subject to courses.'
                          : 'This subject is not currently assigned to any courses.'}
                      </p>
                    </div>
                  );
                }
                return (
                  <div className="overflow-x-auto">
                    <table className="w-full text-start text-sm">
                      <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                        <tr>
                          <th className="px-4 py-3.5 text-start">Code</th>
                          <th className="px-4 py-3.5 text-start">Course Name</th>
                          <th className="px-4 py-3.5 text-start">Category & Level</th>
                          <th className="px-4 py-3.5 text-start">Status</th>
                          {canEditSubject && <th className="px-4 py-3.5 text-end">Action</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-default-100 text-sm text-default-800">
                        {assignedCourses.map(course => (
                          <tr key={course.id} className="hover:bg-default-50/60">
                            <td className="px-4 py-3.5 text-sm font-semibold text-default-600">
                              {course.code}
                            </td>
                            <td className="px-4 py-3.5 font-semibold text-default-900">
                              {course.name}
                            </td>
                            <td className="px-4 py-3.5 text-sm">
                              <p className="font-medium text-default-800">{course.category || 'General'}</p>
                              <p className="text-default-500">{course.level || '—'}</p>
                            </td>
                            <td className="px-4 py-3.5">
                              <span
                                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${
                                  course.status.toLowerCase() === 'active'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-default-100 text-default-700'
                                }`}
                              >
                                {course.status}
                              </span>
                            </td>
                            {canEditSubject && (
                              <td className="px-4 py-3.5 text-end">
                                <button
                                  type="button"
                                  onClick={() => handleUnassignCourseFromSubject(course.id, course.name)}
                                  disabled={isSavingSubjectCourses}
                                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                                  title="Unassign course from subject"
                                >
                                  Unassign
                                </button>
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              })()}
            </div>
          </div>
        ) : (
          <>
        {/* Stats Row */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-default-200 bg-card p-4 shadow-xs">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[13px] font-semibold uppercase tracking-wide text-default-500">Total Subjects</p>
                <p className="mt-1 text-2xl font-semibold text-default-900">{subjects.length}</p>
                <p className="mt-1 text-[13px] text-default-500">All curriculum subjects</p>
              </div>
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <LuBookMarked className="size-5" />
              </span>
            </div>
          </div>
          <div className="rounded-xl border border-default-200 bg-card p-4 shadow-xs">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[13px] font-semibold uppercase tracking-wide text-default-500">Active Subjects</p>
                <p className="mt-1 text-2xl font-semibold text-emerald-600">
                  {subjects.filter(s => s.status.toLowerCase() === 'active').length}
                </p>
                <p className="mt-1 text-xs text-emerald-600">Available for courses</p>
              </div>
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600">
                <LuCircleCheck className="size-5" />
              </span>
            </div>
          </div>
          <div className="rounded-xl border border-default-200 bg-card p-4 shadow-xs">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[13px] font-semibold uppercase tracking-wide text-default-500">Core / Theory</p>
                <p className="mt-1 text-2xl font-semibold text-amber-600">
                  {subjects.filter(s => ['Core', 'Theory'].includes(s.type)).length}
                </p>
                <p className="mt-1 text-xs text-amber-600">Foundational subjects</p>
              </div>
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-amber-500/10 text-amber-600">
                <LuBookOpen className="size-5" />
              </span>
            </div>
          </div>
          <div className="rounded-xl border border-default-200 bg-card p-4 shadow-xs">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[13px] font-semibold uppercase tracking-wide text-default-500">Course Links</p>
                <p className="mt-1 text-2xl font-semibold text-violet-600">
                  {subjects.filter(s => Number(s.course_count || 0) > 0).length}
                </p>
                <p className="mt-1 text-xs text-violet-600">Assigned to courses</p>
              </div>
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-violet-500/10 text-violet-600">
                <LuLayers className="size-5" />
              </span>
            </div>
          </div>
        </section>

        {/* Filter & Action Toolbar */}
        <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
              <div className="relative w-full sm:w-80 shrink-0">
                <LuSearch className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-default-400" />
                <input
                  type="text"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Search subjects by code or title..."
                  className="w-full rounded-lg border border-default-200 py-2 pe-3 ps-9 text-sm text-default-800 placeholder-default-400 outline-none focus:border-primary focus:ring-0"
                />
              </div>
              <SearchableSelect
                value={selectedType}
                onChange={e => setSelectedType(e.target.value)}
                className="rounded-lg border border-default-200 bg-white ps-3 pe-8 py-2 text-sm font-medium text-default-700 outline-none"
              >
                <option value="All">All Types</option>
                <option value="Core">Core</option>
                <option value="Theory">Theory</option>
                <option value="Practical">Practical</option>
                <option value="Elective">Elective</option>
              </SearchableSelect>

              <SearchableSelect
                value={selectedStatus}
                onChange={e => setSelectedStatus(e.target.value)}
                className="rounded-lg border border-default-200 bg-white ps-3 pe-8 py-2 text-sm font-medium text-default-700 outline-none"
              >
                <option value="All">All Status</option>
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </SearchableSelect>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void loadSubjects()}
                disabled={isLoading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3.5 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50 disabled:opacity-50"
              >
                <LuRefreshCw className={`size-4 ${isLoading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              <Link
                to="/academics/courses"
                className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3.5 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50 disabled:opacity-50 whitespace-nowrap"
              >
                <LuLayers className="size-4 text-primary" />
                Course Catalog
              </Link>
              {canAddSubject && (
                <Link
                  to="/academics/subjects/create"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-primary/90"
                >
                  <LuPlus className="size-4" />
                  New Subject
                </Link>
              )}
            </div>
          </div>
        </div>

        {/* Subjects Table */}
        <div className="overflow-hidden rounded-xl border border-default-200 bg-white shadow-sm">
          {isLoading ? (
            <div className="py-16 text-center text-sm text-default-500">Loading subjects...</div>
          ) : errorMsg ? (
            <div className="py-12 text-center text-sm text-rose-600">{errorMsg}</div>
          ) : filteredSubjects.length === 0 ? (
            <div className="py-16 text-center">
              <LuBookMarked className="mx-auto size-10 text-default-300" />
              <h3 className="mt-3 text-base font-semibold text-default-800">No subjects found</h3>
              <p className="mt-1 text-sm text-default-500">Create subjects to assign them to courses and batches.</p>
              <Link
                to="/academics/subjects/create"
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary/90"
              >
                <LuPlus className="size-4" /> Add Subject
              </Link>
            </div>
          ) : (
            <>
            <div className="overflow-x-auto">
              <table className="w-full text-start text-sm">
                <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                  <tr>
                    <th className="px-4 py-3.5 text-start">Code</th>
                    <th className="px-4 py-3.5 text-start">Subject Name</th>
                    <th className="px-4 py-3.5 text-start">Type</th>
                    <th className="px-4 py-3.5 text-center">Credits</th>
                    <th className="px-4 py-3.5 text-center">Assigned Courses</th>
                    <th className="px-4 py-3.5 text-start">Status</th>
                    <th className="px-4 py-3.5 text-end">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-default-100 text-sm text-default-800">
                  {pageSubjects.map(sub => {
                    const typeBadge = typeColors[sub.type] || 'bg-default-100 text-default-700 border-default-200';
                    return (
                      <tr key={sub.id} className="transition hover:bg-default-50/60">
                        <td className="px-4 py-3.5 text-sm font-medium text-default-800">
                          {sub.code}
                        </td>
                        <td className="px-4 py-3.5">
                          <p className="font-semibold text-default-900">{sub.name}</p>
                          {sub.description && (
                            <p className="line-clamp-1 text-[13px] text-default-500">{sub.description}</p>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${typeBadge}`}>
                            {sub.type}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-center font-medium text-default-800">
                          {sub.credits}
                        </td>
                        <td className="px-4 py-3.5 text-center">
                          <button
                            type="button"
                            onClick={() => handleOpenSubjectCourses(sub)}
                            className="inline-flex items-center justify-center rounded-full bg-purple-50 px-2.5 py-0.5 text-xs font-semibold text-default-700 hover:bg-purple-100 transition"
                            title="Click to view and assign/unassign courses"
                          >
                            {sub.course_count || 0} courses
                          </button>
                        </td>
                        <td className="px-4 py-3.5">
                          <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            sub.status.toLowerCase() === 'active' ? 'bg-emerald-100 text-emerald-800' : 'bg-default-100 text-default-700'
                          }`}>
                            {sub.status}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-end">
                          <div className="flex items-center justify-end gap-1.5">
                            {canEditSubject && (
                              <Link
                                to={`/academics/subjects/edit/${sub.id}`}
                                className="inline-flex size-8 items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-amber-600 transition hover:bg-amber-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                                title="Edit Subject"
                              >
                                  <LuPencil className="size-4" />
                                </Link>
                            )}
                            {canDeleteSubject && (
                              <button
                                type="button"
                                onClick={() => handleDelete(sub)}
                                className="inline-flex size-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                                title="Delete Subject"
                              >
                                  <LuTrash2 className="size-4" />
                                </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination
              currentPage={safePage}
              pageSize={DEFAULT_PAGE_SIZE}
              totalItems={filteredSubjects.length}
              onPageChange={setPage}
              itemLabel="subjects"
            />
          </>
          )}
        </div>
          </>
        )}

        {/* DELETE CONFIRMATION MODAL (THEME-ALIGNED) */}
        <DeleteConfirmModal
          isOpen={Boolean(deleteTargetSubject)}
          onClose={() => setDeleteTargetSubject(null)}
          onConfirm={confirmDelete}
          title="Are you sure?"
          description={
            deleteTargetSubject
              ? `Are you certain you want to delete subject "${deleteTargetSubject.name}" (${deleteTargetSubject.code})?`
              : 'Are you certain you want to delete this record?'
          }
          isLoading={isDeleting}
        />
      </main>
    </>
  );
};

export default SubjectManagement;
