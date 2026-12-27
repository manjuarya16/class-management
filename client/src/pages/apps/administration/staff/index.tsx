import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  LuBookOpen,
  LuBriefcase,
  LuBuilding2,
  LuCircleCheck,
  LuEye,
  LuGauge,
  LuGraduationCap,
  LuIdCard,
  LuPencil,
  LuPlus,
  LuQrCode,
  LuRefreshCw,
  LuSearch,
  LuTrash2,
  LuUsers,

} from 'react-icons/lu';
import { getStaffAttendanceCardQrToken } from '@/services/attendanceService';
import PageMeta from '@/components/PageMeta';
import { SearchableSelect } from '@/components/SearchableSelect';
import Pagination from '@/components/Pagination';
import { usePagination } from '@/components/usePagination';
import DeleteConfirmModal from '@/components/DeleteConfirmModal';
import { usePermissions } from '@/utils/permissions';
import { showError, showSuccess } from '@/utils/swal';
import { getFullPhotoUrl } from '@/store/admissionStore';
import { type Branch } from '@/interfaces/branchInterface';
import { useBranchStore } from '@/store';
const getBranches = (params?: { for_dropdown?: boolean; for_transfer?: boolean }) => useBranchStore.getState().fetchBranches(params);
import { type Course, type Subject } from '@/interfaces/courseInterface';
import { useCourseStore } from '@/store';
const getCourses = (params?: { for_admission?: boolean; active_only?: boolean }) => useCourseStore.getState().fetchCourses(params);
const getSubjects = (params?: { active_only?: boolean }) => useCourseStore.getState().fetchSubjects(params);
import { getSystemSettings, type InstituteSystemSettingsPayload } from '@/services/systemSettingsService';
import { deleteStaff, deleteStaffDepartment, getStaffDepartments, getStaffList, updateStaffStatus, upsertStaffByUserId } from '@/store/staffStore';
import type { StaffDepartmentItem, StaffProfileItem } from '@/interfaces/staffInterface';
import StaffIdCardModal from './components/StaffIdCardModal';
import StaffUserQrModal from './components/StaffUserQrModal';

type TabKey = 'teachers' | 'non_teaching' | 'departments' | 'workload';

const statusBadgeMap: Record<string, string> = {
  active: 'bg-emerald-50 text-emerald-700',
  probation: 'bg-sky-50 text-sky-700',
  on_leave: 'bg-amber-50 text-amber-700',
  resigned: 'bg-rose-50 text-rose-700',
  terminated: 'bg-rose-100 text-rose-800',
  inactive: 'bg-default-100 text-default-600',
};

const StaffManagementPage = () => {
  const { can } = usePermissions();
  const canAdd = can('administration.staff', 'can_add');
  const canEdit = can('administration.staff', 'can_edit');
  const canDelete = can('administration.staff', 'can_delete');

  const [activeTab, setActiveTab] = useState<TabKey>('teachers');
  const [staffList, setStaffList] = useState<StaffProfileItem[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [departments, setDepartments] = useState<StaffDepartmentItem[]>([]);
  const [systemPayload, setSystemPayload] = useState<InstituteSystemSettingsPayload | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [branchFilter, setBranchFilter] = useState('');

  const [idCardTarget, setIdCardTarget] = useState<StaffProfileItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StaffProfileItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Departments delete state
  const [deptDeleteTarget, setDeptDeleteTarget] = useState<StaffDepartmentItem | null>(null);
  const [qrTargetStaff, setQrTargetStaff] = useState<StaffProfileItem | null>(null);
  const [isDeletingDept, setIsDeletingDept] = useState(false);

  const loadAll = useCallback(async () => {
    setIsLoading(true);
    try {
      const [sList, brList, cList, subList, deptList, sysRes] = await Promise.all([
        getStaffList({
          status: statusFilter,
          branch_id: branchFilter || undefined,
        }),
        getBranches().catch(() => []),
        getCourses().catch(() => []),
        getSubjects().catch(() => []),
        getStaffDepartments().catch(() => []),
        getSystemSettings().catch(() => null),
      ]);
      setStaffList(sList);
      setBranches(brList);
      setCourses(cList);
      setSubjects(subList);
      setDepartments(deptList);
      if (sysRes) setSystemPayload(sysRes);
    } catch (err) {
      void showError('Load Failed', err instanceof Error ? err.message : 'Unable to load staff management data');
    } finally {
      setIsLoading(false);
    }
  }, [statusFilter, branchFilter]);

  const handleDeleteDepartment = async () => {
    if (!deptDeleteTarget) return;
    setIsDeletingDept(true);
    try {
      await deleteStaffDepartment(deptDeleteTarget.id);
      showSuccess('Deleted', `Department "${deptDeleteTarget.name}" removed.`);
      setDeptDeleteTarget(null);
      await loadAll();
    } catch (err: any) {
      showError('Delete Failed', err?.response?.data?.message || err?.message || 'Unable to delete department');
    } finally {
      setIsDeletingDept(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const filteredStaff = useMemo(() => {
    const q = search.trim().toLowerCase();
    const targetStaffType = activeTab === 'non_teaching' ? 'non_teaching' : 'teaching';
    return staffList.filter(s => {
      if ((activeTab === 'teachers' || activeTab === 'non_teaching') && s.staff_type !== targetStaffType) {
        return false;
      }
      if (!q) return true;
      return (
        s.full_name.toLowerCase().includes(q) ||
        s.employee_id.toLowerCase().includes(q) ||
        (s.email || '').toLowerCase().includes(q) ||
        (s.department || '').toLowerCase().includes(q) ||
        (s.designation || '').toLowerCase().includes(q) ||
        (s.user_role_name || '').toLowerCase().includes(q)
      );
    });
  }, [staffList, search, activeTab]);
  const staffPagination = usePagination(filteredStaff);
  const departmentPagination = usePagination(departments);

  const metrics = useMemo(() => {
    const total = staffList.length;
    const teaching = staffList.filter(s => s.staff_type === 'teaching');
    const nonTeaching = staffList.filter(s => s.staff_type === 'non_teaching');
    const active = staffList.filter(s => s.employment_status === 'active').length;
    const avgLoad =
      teaching.length > 0
        ? Math.round(
            (teaching.reduce((acc, s) => acc + Number(s.workload?.weekly_hours || 0), 0) / teaching.length) * 10,
          ) / 10
        : 0;
    return { total, teachingCount: teaching.length, nonTeachingCount: nonTeaching.length, active, avgLoad };
  }, [staffList]);

  const teachingStaff = useMemo(
    () => staffList.filter(s => s.staff_type === 'teaching'),
    [staffList],
  );

  const handleQuickStatusToggle = async (staff: StaffProfileItem, nextStatus: StaffProfileItem['employment_status']) => {
    try {
      if (staff.has_staff_profile === false && staff.user_id) {
        await upsertStaffByUserId(staff.user_id, {
          employment_status: nextStatus,
          staff_type: staff.staff_type,
          full_name: staff.full_name,
          employee_id: staff.employee_id,
        });
      } else {
        await updateStaffStatus(staff.id, { employment_status: nextStatus });
      }
      showSuccess('Status Updated', `${staff.full_name} marked as ${nextStatus.replace('_', ' ')}.`);
      await loadAll();
    } catch (err) {
      showError('Update Failed', err instanceof Error ? err.message : 'Could not change status');
    }
  };

  const handleDeleteStaff = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await deleteStaff(deleteTarget.id);
      showSuccess('Removed', `Removed ${deleteTarget.full_name} from both Teachers & Staff and Users & Roles.`);
      setDeleteTarget(null);
      await loadAll();
    } catch (err) {
      showError('Delete Failed', err instanceof Error ? err.message : 'Unable to delete staff profile');
    } finally {
      setIsDeleting(false);
    }
  };

  const courseNameMap = useMemo(() => new Map(courses.map(c => [c.id, c.name])), [courses]);
  const subjectNameMap = useMemo(() => new Map(subjects.map(s => [s.id, s.name])), [subjects]);

  return (
    <>
      <PageMeta title="Teacher & Staff Management | Administration" />
      <main className="space-y-6">

        {/* KPI Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm flex items-center gap-3.5">
            <span className="flex size-11 items-center justify-center rounded-xl bg-blue-50 text-primary">
              <LuUsers className="size-5" />
            </span>
            <div>
              <p className="text-xs font-medium text-default-500">Total Registered Staff</p>
              <p className="text-xl font-bold text-default-900">{metrics.total}</p>
            </div>
          </div>
          <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm flex items-center gap-3.5">
            <span className="flex size-11 items-center justify-center rounded-xl bg-purple-50 text-purple-600">
              <LuGraduationCap className="size-5" />
            </span>
            <div>
              <p className="text-xs font-medium text-default-500">Teaching / Non-Teaching</p>
              <p className="text-xl font-bold text-default-900">
                {metrics.teachingCount} <span className="text-xs font-normal text-default-400">/ {metrics.nonTeachingCount}</span>
              </p>
            </div>
          </div>
          <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm flex items-center gap-3.5">
            <span className="flex size-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <LuCircleCheck className="size-5" />
            </span>
            <div>
              <p className="text-xs font-medium text-default-500">Active Employees</p>
              <p className="text-xl font-bold text-default-900">{metrics.active}</p>
            </div>
          </div>
          <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm flex items-center gap-3.5">
            <span className="flex size-11 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <LuGauge className="size-5" />
            </span>
            <div>
              <p className="text-xs font-medium text-default-500">Avg Weekly Teaching Load</p>
              <p className="text-xl font-bold text-default-900">{metrics.avgLoad} hrs/wk</p>
            </div>
          </div>
        </div>




        {/* Unified Toolbar: Search, Filters & Actions */}
        <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap xl:flex-nowrap items-center justify-between gap-2">
            <div className="flex flex-wrap lg:flex-nowrap items-center gap-2">
              <div className="relative w-full sm:w-52 xl:w-56 shrink-0">
                <LuSearch className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-default-400" />
                <input
                  type="text"
                  value={search}
                  onChange={e => {
                    setSearch(e.target.value);
                    staffPagination.setPage(1);
                  }}
                  placeholder={`Search ${activeTab === 'teachers' ? 'teachers' : 'staff'} by ID, name, role...`}
                  className="w-full rounded-lg border border-default-200 bg-default-50/50 pl-9 pr-3 py-2 text-sm text-default-800 outline-none focus:border-primary focus:bg-white"
                />
              </div>
              <SearchableSelect
                  value={statusFilter}
                  onChange={e => setStatusFilter(e.target.value)}
                  className="rounded-lg border border-default-200 bg-white ps-3 pe-8 py-2 text-sm text-default-700 outline-none focus:border-primary"
                >
                  <option value="all">All Statuses</option>
                  <option value="active">Active</option>
                  <option value="probation">Probation</option>
                  <option value="on_leave">On Leave</option>
                  <option value="resigned">Resigned</option>
                  <option value="terminated">Terminated</option>
                  <option value="inactive">Inactive</option>
                </SearchableSelect>
                <SearchableSelect
                  value={branchFilter}
                  onChange={e => setBranchFilter(e.target.value)}
                  className="rounded-lg border border-default-200 bg-white px-3 py-2 text-sm text-default-700 outline-none focus:border-primary"
                >
                  <option value="">All Branches</option>
                  {branches.map(b => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </SearchableSelect>
            </div>
            <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void loadAll()}
                disabled={isLoading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50 disabled:opacity-50 whitespace-nowrap"
              >
                <LuRefreshCw className={`size-4 ${isLoading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              <Link
              to="/administration/staff/assignments"
              className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50 disabled:opacity-50 whitespace-nowrap"
            >
              Assignments &amp; History
            </Link>
            <Link
              to="/administration/staff/workload"
              className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50 whitespace-nowrap"
            >
              <LuGauge className="size-4" />
              Workload &amp; Substitutes
            </Link>
            {canAdd && (
              <Link
                to="/administration/users/create?redirect=/administration/staff"
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-primary/90 whitespace-nowrap"
              >
                <LuPlus className="size-4" />
                Add Staff User
              </Link>
            )}
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="border-b border-default-200">
          <nav className="flex flex-wrap gap-5" aria-label="Staff tabs">
            {[
              { id: 'teachers', label: `Teachers (${metrics.teachingCount})`, icon: LuGraduationCap },
              { id: 'non_teaching', label: `Non-Teaching Staff (${metrics.nonTeachingCount})`, icon: LuBriefcase },
              { id: 'departments', label: `Departments (${departments.length})`, icon: LuBuilding2 },
              { id: 'workload', label: 'Teacher Workload', icon: LuGauge },
            ].map(tab => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab.id as TabKey);
                    staffPagination.setPage(1);
                  }}
                  className={`inline-flex items-center gap-2 border-b-2 pb-3 text-sm font-semibold transition ${
                    active
                      ? 'border-primary text-primary'
                      : 'border-transparent text-default-500 hover:text-default-800'
                  }`}
                >
                  <Icon className="size-4" />
                  {tab.label}
                </button>
              );
            })}
          </nav>
        </div>

        {/* TAB 1 & 2: SEPARATE TEACHERS & NON-TEACHING STAFF LISTINGS */}
        {(activeTab === 'teachers' || activeTab === 'non_teaching') && (
          <div className="space-y-4">
            <div className="rounded-xl border border-default-200 bg-white shadow-sm overflow-hidden">
              {isLoading ? (
                <div className="py-16 text-center text-sm text-default-500">Loading records...</div>
              ) : filteredStaff.length === 0 ? (
                <div className="py-16 text-center">
                  <LuUsers className="mx-auto size-12 text-default-300" />
                  <h3 className="mt-3 text-base font-semibold text-default-800">
                    No {activeTab === 'teachers' ? 'teachers' : 'non-teaching staff'} found
                  </h3>
                  <p className="mt-1 text-sm text-default-500">
                    Create or assign users under Administration &gt; Users &amp; Roles to list them here automatically.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-start text-sm">
                    <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                      <tr>
                        <th className="px-4 py-3.5">{activeTab === 'teachers' ? 'Teacher' : 'Staff Member'}</th>
                        <th className="px-4 py-3.5">Department &amp; Role</th>
                        {activeTab === 'teachers' && (
                          <th className="px-4 py-3.5">Academic Allocations</th>
                        )}
                        {activeTab === 'non_teaching' && <th className="px-4 py-3.5">Employment &amp; Joining</th>}
                        <th className="px-4 py-3.5">Status</th>
                        <th className="px-4 py-3.5 text-end">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-default-100 text-sm text-default-800">
                      {staffPagination.pageItems.map(staff => {
                        const photoSrc = getFullPhotoUrl(staff.photo_url);
                        const wl = staff.workload;
                        return (
                          <tr key={staff.id} className="hover:bg-default-50/70">
                            <td className="px-4 py-3.5">
                              <div className="flex items-center gap-3">
                                {photoSrc ? (
                                  <img
                                    src={photoSrc}
                                    alt={staff.full_name}
                                    className="size-10 rounded-full object-cover border border-default-200"
                                  />
                                ) : (
                                  <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-blue-100 text-xs font-semibold text-default-800">
                                    {staff.full_name.slice(0, 2).toUpperCase()}
                                  </div>
                                )}
                                <div>
                                  <Link
                                    to={`/administration/staff/${staff.id}`}
                                    className="font-semibold text-default-900 hover:text-primary"
                                  >
                                    {staff.full_name}
                                  </Link>
                                  <div className="flex flex-wrap items-center gap-1.5 text-[13px] text-default-500">
                                    <span className="font-semibold text-default-800">{staff.employee_id}</span>
                                    <span>•</span>
                                    <span>{staff.email || staff.phone || 'No contact'}</span>
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3.5 text-sm">
                              <div className="font-semibold text-default-800">{staff.designation || 'Staff Member'}</div>
                              <div className="text-default-500">{staff.department || 'General'}</div>
                              <span
                                className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${
                                  staff.staff_type === 'teaching'
                                    ? 'bg-default-100 text-default-700'
                                    : 'bg-default-100 text-default-700'
                                }`}
                              >
                                {staff.user_role_name || (staff.staff_type === 'teaching' ? 'Teacher' : 'Staff')}
                              </span>
                            </td>
                            {activeTab === 'teachers' && (
                              <td className="px-4 py-3.5 text-sm">
                                <div className="space-y-0.5">
                                  <div className="text-default-800">
                                    <b>{wl?.assigned_courses_count ?? staff.course_ids.length}</b> Courses ·{' '}
                                    <b>{wl?.assigned_batches_count ?? staff.batch_ids.length}</b> Batches
                                  </div>
                                  <div className="text-default-500">
                                    <b>{wl?.assigned_subjects_count ?? staff.subject_ids.length}</b> Subjects
                                  </div>
                                </div>
                              </td>
                            )}
                            {activeTab === 'non_teaching' && (
                              <td className="px-4 py-3.5 text-sm text-default-600">
                                <div className="font-medium capitalize text-default-800">
                                  {(staff.employment_type || 'full_time').replace('_', ' ')}
                                </div>
                                <div className="text-default-500">
                                  Joined:{' '}
                                  {staff.joining_date ? String(staff.joining_date).slice(0, 10) : 'Not recorded'}
                                </div>
                              </td>
                            )}
                            <td className="px-4 py-3.5 text-sm">
                              <span
                                className={`inline-flex rounded-full px-2.5 py-0.5 font-semibold capitalize ${
                                  statusBadgeMap[staff.employment_status] || 'bg-default-100 text-default-700'
                                }`}
                              >
                                {staff.employment_status.replace('_', ' ')}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 text-end">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setIdCardTarget(staff)}
                                  className="inline-flex items-center gap-1 rounded border border-teal-200 bg-teal-50 px-2 py-1 text-xs font-semibold text-teal-700 hover:bg-teal-100"
                                  title="Generate Dynamic ID Card"
                                >
                                  <LuIdCard className="size-3.5" />
                                  ID
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setQrTargetStaff(staff)}
                                  className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
                                  title="View Attendance QR Code"
                                >
                                  <LuQrCode className="size-3.5" />
                                  QR
                                </button>
                                <Link
                                  to={`/administration/staff/${staff.id}`}
                                  className="inline-flex size-8 items-center justify-center rounded-lg border border-blue-200 bg-blue-50 text-primary transition hover:bg-primary hover:text-white"
                                  title="View Profile"
                                >
                                  <LuEye className="size-4" />
                                </Link>
                                {canEdit && staff.user_id && (
                                  <Link
                                    to={`/administration/users/edit/${staff.user_id}?redirect=/administration/staff`}
                                    className="inline-flex size-8 items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-amber-600 transition hover:bg-amber-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                                    title="Edit User & Staff Profile"
                                  >
                                  <LuPencil className="size-4" />
                                </Link>
                                )}
                                {canEdit && (
                                  <SearchableSelect
                                    aria-label={`Change status for ${staff.full_name}`}
                                    value={staff.employment_status}
                                    onChange={e =>
                                      void handleQuickStatusToggle(
                                        staff,
                                        e.target.value as StaffProfileItem['employment_status'],
                                      )
                                    }
                                    className="rounded border border-default-200 bg-white ps-3 pe-8 py-1 text-xs font-medium"
                                  >
                                    <option value="active">Active</option>
                                    <option value="probation">Probation</option>
                                    <option value="on_leave">On Leave</option>
                                    <option value="resigned">Resigned</option>
                                    <option value="terminated">Terminated</option>
                                    <option value="inactive">Inactive</option>
                                  </SearchableSelect>
                                )}
                                {canDelete && (
                                  <button
                                    type="button"
                                    onClick={() => setDeleteTarget(staff)}
                                    className="inline-flex size-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                                    title="Delete from Teachers/Staff & Users"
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
              )}
              <Pagination
                currentPage={staffPagination.currentPage}
                pageSize={staffPagination.pageSize}
                totalItems={staffPagination.totalItems}
                onPageChange={staffPagination.setPage}
              />
            </div>
          </div>
        )}

        {/* TAB 2: WORKLOAD */}
        {activeTab === 'workload' && (
          <div className="rounded-xl border border-default-200 bg-white p-5 shadow-sm space-y-4">
            <div>
              <h2 className="text-base font-semibold text-default-900">Faculty Workload & Utilization</h2>
              <p className="text-[13px] text-default-500">
                Compare weekly scheduled hours against each teacher&apos;s maximum weekly capacity across courses, subjects, and batches.
              </p>
            </div>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {teachingStaff.map(t => {
                const wl = t.workload;
                const util = wl?.utilization_pct || 0;
                const statusTone =
                  util > 100
                    ? 'border-rose-300 bg-rose-50/40'
                    : util >= 75
                      ? 'border-emerald-200 bg-emerald-50/20'
                      : 'border-default-200';
                return (
                  <div key={t.id} className={`rounded-xl border p-4 space-y-3 ${statusTone}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <Link to={`/administration/staff/${t.id}`} className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3.5 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50 disabled:opacity-50 whitespace-nowrap">
                          {t.full_name}
                        </Link>
                        <p className="text-[13px] text-default-500">{t.designation || 'Teacher'} • {t.department || 'Faculty'}</p>
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                          util > 100
                            ? 'bg-rose-100 text-rose-700'
                            : util >= 75
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-blue-100 text-default-800'
                        }`}
                      >
                        {util > 100 ? 'Overloaded' : util >= 75 ? 'Optimal' : 'Available'}
                      </span>
                    </div>
                    <div>
                      <div className="flex justify-between text-xs font-medium mb-1">
                        <span>Weekly Hours: {wl?.weekly_hours ?? 0} / {wl?.max_weekly_hours ?? t.max_weekly_hours} hrs</span>
                        <span>{util}%</span>
                      </div>
                      <div className="h-2 rounded-full bg-default-200 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${util > 100 ? 'bg-rose-500' : util >= 75 ? 'bg-emerald-500' : 'bg-blue-500'}`}
                          style={{ width: `${Math.min(100, util)}%` }}
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-2 pt-1 text-center text-xs">
                      <div className="rounded bg-default-50 p-1.5">
                        <div className="font-semibold text-default-900">{wl?.assigned_courses_count ?? t.course_ids.length}</div>
                        <div className="text-default-500">Courses</div>
                      </div>
                      <div className="rounded bg-default-50 p-1.5">
                        <div className="font-semibold text-default-900">{wl?.assigned_subjects_count ?? t.subject_ids.length}</div>
                        <div className="text-default-500">Subjects</div>
                      </div>
                      <div className="rounded bg-default-50 p-1.5">
                        <div className="font-semibold text-default-900">{wl?.weekly_slots ?? 0}</div>
                        <div className="text-default-500">Classes/Wk</div>
                      </div>
                    </div>
                    {t.course_ids.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {t.course_ids.slice(0, 3).map(cid => (
                          <span key={cid} className="inline-flex items-center gap-1 rounded bg-blue-50 px-2 py-0.5 text-xs font-medium text-default-800">
                            <LuBookOpen className="size-2.5" />
                            {courseNameMap.get(cid) || 'Course'}
                          </span>
                        ))}
                        {t.subject_ids.slice(0, 3).map(sid => (
                          <span key={sid} className="rounded bg-purple-50 px-2 py-0.5 text-xs font-medium text-default-700">
                            {subjectNameMap.get(sid) || 'Subject'}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
              {teachingStaff.length === 0 && (
                <p className="col-span-full py-10 text-center text-sm text-default-500">
                  No teaching faculty registered yet.
                </p>
              )}
            </div>
          </div>
        )}

        {/* DEPARTMENTS CRUD */}
        {activeTab === 'departments' && (
          <div className="space-y-4">
            <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-semibold text-default-900">Institute Departments</h2>
                <p className="text-[13px] text-default-500">
                  Manage departments for your institute. These appear dynamically in the User &amp; Staff forms.
                </p>
              </div>
              {canAdd && (
                <Link
                  to={`/administration/departments/create?redirect=${encodeURIComponent('/administration/staff')}`}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-primary/90"
                >
                  <LuPlus className="size-4" />
                  Add Department
                </Link>
              )}
            </div>

            <div className="rounded-xl border border-default-200 bg-white shadow-sm overflow-hidden">
              {departments.length === 0 ? (
                <div className="py-16 text-center">
                  <LuBuilding2 className="mx-auto size-12 text-default-300" />
                  <h3 className="mt-3 text-base font-semibold text-default-800">No departments added yet</h3>
                  <p className="mt-1 text-sm text-default-500">
                    Add departments (e.g. IT Department, HR Department, Accounts Department) for your institute.
                  </p>
                  {canAdd && (
                    <Link
                      to={`/administration/departments/create?redirect=${encodeURIComponent('/administration/staff')}`}
                      className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-white hover:bg-primary/90"
                    >
                      <LuPlus className="size-4" />
                      Add First Department
                    </Link>
                  )}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-start text-sm">
                    <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                      <tr>
                        <th className="px-4 py-3.5">Department Name</th>
                        <th className="px-4 py-3.5">Description</th>
                        <th className="px-4 py-3.5">Staff Count</th>
                        <th className="px-4 py-3.5">Status</th>
                        <th className="px-4 py-3.5 text-end">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-default-100 text-sm text-default-800">
                      {departmentPagination.pageItems.map(dept => (
                        <tr key={dept.id} className="hover:bg-default-50/70 text-sm">
                          <td className="px-4 py-3.5 font-semibold text-default-900">{dept.name}</td>
                          <td className="px-4 py-3.5 text-default-600 max-w-xs truncate">
                            {dept.description || '—'}
                          </td>
                          <td className="px-4 py-3.5 font-semibold text-default-800">{dept.staff_count ?? 0}</td>
                          <td className="px-4 py-3.5">
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${
                                dept.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-default-100 text-default-600'
                              }`}
                            >
                              {dept.is_active ? 'Active' : 'Inactive'}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 text-end">
                            <div className="inline-flex items-center gap-1.5">
                              {canEdit && (
                                <Link
                                  to={`/administration/departments/edit/${dept.id}?redirect=${encodeURIComponent('/administration/staff')}`}
                                  className="inline-flex size-8 items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-amber-600 transition hover:bg-amber-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                                  title="Edit Department"
                                >
                                  <LuPencil className="size-4" />
                                </Link>
                              )}
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => setDeptDeleteTarget(dept)}
                                  className="inline-flex size-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                                  title="Delete Department"
                                >
                                  <LuTrash2 className="size-4" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <Pagination
                currentPage={departmentPagination.currentPage}
                pageSize={departmentPagination.pageSize}
                totalItems={departmentPagination.totalItems}
                onPageChange={departmentPagination.setPage}
              />
            </div>
          </div>
        )}

      </main>

      <DeleteConfirmModal
        isOpen={Boolean(deptDeleteTarget)}
        title="Delete Department"
        description={
          deptDeleteTarget
            ? `Are you sure you want to delete "${deptDeleteTarget.name}"? Existing staff assigned to it will keep their text label until reassigned.`
            : undefined
        }
        isLoading={isDeletingDept}
        onClose={() => setDeptDeleteTarget(null)}
        onConfirm={() => void handleDeleteDepartment()}
      />

      <DeleteConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Delete Teacher / Staff Account"
        description={
          deleteTarget
            ? `Are you sure you want to delete ${deleteTarget.full_name} (${deleteTarget.employee_id})? This removes both their Teachers & Staff record and their linked Users & Roles login account, uploaded documents, and assignment history.`
            : undefined
        }
        isLoading={isDeleting}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleDeleteStaff()}
      />

      {idCardTarget && (
        <StaffIdCardModal
          staff={idCardTarget}
          instituteName={systemPayload?.institute_profile?.name}
          instituteAddress={(systemPayload?.institute_profile?.settings?.address as string | undefined) ?? null}
          institutePhone={systemPayload?.institute_profile?.phone}
          systemSettings={systemPayload?.settings}
          onClose={() => setIdCardTarget(null)}
        />
      )}

      {qrTargetStaff && (
        <StaffUserQrModal
          title={qrTargetStaff.full_name}
          subtitle={`${qrTargetStaff.employee_id || 'Staff'} · ${qrTargetStaff.designation || qrTargetStaff.user_role_name || 'Faculty / Staff'}`}
          initialToken={qrTargetStaff.attendance_qr_token}
          fetchToken={() => getStaffAttendanceCardQrToken(qrTargetStaff.id)}
          onClose={() => setQrTargetStaff(null)}
        />
      )}
    </>
  );
};

export default StaffManagementPage;
