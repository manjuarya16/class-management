import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {

  LuArrowRightLeft,
  LuBookOpen,
  LuCalendar,
  LuHistory,
  LuPlus,
  LuSearch,
  LuTrash2,
  LuUserCheck,
} from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import { SearchableSelect } from '@/components/SearchableSelect';
import DeleteConfirmModal from '@/components/DeleteConfirmModal';
import { usePermissions } from '@/utils/permissions';
import { showError, showSuccess } from '@/utils/swal';
import { type Branch } from '@/interfaces/branchInterface';
import { useBranchStore } from '@/store';
const getBranches = (params?: { for_dropdown?: boolean; for_transfer?: boolean }) => useBranchStore.getState().fetchBranches(params);
import { type Batch } from '@/interfaces/batchInterface';
import { useBatchStore } from '@/store';
const getBatches = (filters?: Parameters<ReturnType<typeof useBatchStore.getState>['fetchBatches']>[0]) => useBatchStore.getState().fetchBatches(filters);
import { type Course, type Subject } from '@/interfaces/courseInterface';
import { useCourseStore } from '@/store';
const getCourses = (params?: { for_admission?: boolean; active_only?: boolean }) => useCourseStore.getState().fetchCourses(params);
const getSubjects = (params?: { active_only?: boolean }) => useCourseStore.getState().fetchSubjects(params);
import { getSystemSettings } from '@/services/systemSettingsService';
import { createStaffAssignment, deleteStaffAssignment, getAllStaffHistory, getStaffAssignments, getStaffList, transferOrReassignStaff } from '@/store/staffStore';
import type { StaffAssignmentRecord, StaffHistoryAuditItem, StaffProfileItem } from '@/interfaces/staffInterface';

type TabKey = 'assignments' | 'transfers' | 'history';

const ROLE_LABELS: Record<StaffAssignmentRecord['role_type'], string> = {
  class_teacher: 'Class Teacher',
  subject_teacher: 'Subject Teacher',
  co_teacher: 'Co-Teacher',
  lab_instructor: 'Lab Instructor',
  mentor: 'Mentor',
};

const STATUS_BADGE: Record<string, string> = {
  active: 'bg-emerald-50 text-emerald-700',
  transferred: 'bg-amber-50 text-amber-700',
  reassigned: 'bg-sky-50 text-sky-700',
  completed: 'bg-default-100 text-default-700',
  cancelled: 'bg-rose-50 text-rose-700',
};

const formatDate = (val?: string | null) => {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return val;
  return new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(d);
};

const StaffAssignmentsHistoryPage = () => {
  const { canAny } = usePermissions();
  const canEdit = canAny([
    ['users_roles', 'can_add'],
    ['users_roles', 'can_edit'],
    ['batches', 'can_edit'],
  ]);
  const canDelete = canAny([
    ['users_roles', 'can_delete'],
    ['users_roles', 'can_edit'],
  ]);

  const [activeTab, setActiveTab] = useState<TabKey>('assignments');
  const [isLoading, setIsLoading] = useState(true);

  const [staffList, setStaffList] = useState<StaffProfileItem[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [assignments, setAssignments] = useState<StaffAssignmentRecord[]>([]);
  const [historyLogs, setHistoryLogs] = useState<StaffHistoryAuditItem[]>([]);
  const [defaultAcademicYear, setDefaultAcademicYear] = useState('2026-2027');

  // Filters
  const [yearFilter, setYearFilter] = useState('all');
  const [staffFilter, setStaffFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [branchFilter, setBranchFilter] = useState('');
  const [search, setSearch] = useState('');

  // Create Assignment Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [formStaffId, setFormStaffId] = useState('');
  const [formYear, setFormYear] = useState('2026-2027');
  const [formBranchId, setFormBranchId] = useState('');
  const [formSectionLabel, setFormSectionLabel] = useState('');
  const [formCourseId, setFormCourseId] = useState('');
  const [formBatchId, setFormBatchId] = useState('');
  const [formSubjectId, setFormSubjectId] = useState('');
  const [formRoleType, setFormRoleType] = useState<StaffAssignmentRecord['role_type']>('subject_teacher');
  const [formPeriods, setFormPeriods] = useState('6');
  const [formStartDate, setFormStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [formNotes, setFormNotes] = useState('');

  // Transfer / Reassign Modal
  const [transferTarget, setTransferTarget] = useState<StaffAssignmentRecord | null>(null);
  const [actionType, setActionType] = useState<'transfer' | 'reassign'>('reassign');
  const [toStaffId, setToStaffId] = useState('');
  const [effectiveDate, setEffectiveDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [transferReason, setTransferReason] = useState('');
  const [newBranchId, setNewBranchId] = useState('');
  const [newSectionLabel, setNewSectionLabel] = useState('');
  const [newBatchId, setNewBatchId] = useState('');
  const [newSubjectId, setNewSubjectId] = useState('');
  const [newPeriods, setNewPeriods] = useState('');
  const [isTransferring, setIsTransferring] = useState(false);

  // Delete Modal
  const [deleteTarget, setDeleteTarget] = useState<StaffAssignmentRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadAll = useCallback(async () => {
    setIsLoading(true);
    try {
      const [sList, brList, cList, bList, subList, assignList, histList, sysRes] = await Promise.all([
        getStaffList().catch(() => []),
        getBranches().catch(() => []),
        getCourses().catch(() => []),
        getBatches().catch(() => []),
        getSubjects().catch(() => []),
        getStaffAssignments({
          academic_year: yearFilter !== 'all' ? yearFilter : undefined,
          staff_id: staffFilter || undefined,
          status: statusFilter !== 'all' ? statusFilter : undefined,
          branch_id: branchFilter || undefined,
        }),
        getAllStaffHistory({
          staff_id: staffFilter || undefined,
          search: search.trim() || undefined,
        }),
        getSystemSettings().catch(() => null),
      ]);

      setStaffList(sList);
      setBranches(brList);
      setCourses(cList);
      setBatches(bList);
      setSubjects(subList);
      setAssignments(assignList);
      setHistoryLogs(histList);
      const curYear = sysRes?.settings?.academic_year?.current_year;
      if (curYear) {
        setDefaultAcademicYear(curYear);
        setFormYear((prev) => (prev === '2026-2027' ? curYear : prev));
      }
    } catch (err) {
      void showError('Load Failed', err instanceof Error ? err.message : 'Unable to load staff assignment records');
    } finally {
      setIsLoading(false);
    }
  }, [yearFilter, staffFilter, statusFilter, branchFilter, search]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const academicYears = useMemo(() => {
    const set = new Set<string>([defaultAcademicYear, '2025-2026', '2026-2027', '2027-2028']);
    assignments.forEach((a) => {
      if (a.academic_year) set.add(a.academic_year);
    });
    return Array.from(set).sort().reverse();
  }, [assignments, defaultAcademicYear]);

  const filteredAssignments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assignments.filter((a) => {
      if (!q) return true;
      return (
        (a.staff_name || '').toLowerCase().includes(q) ||
        (a.staff_employee_id || '').toLowerCase().includes(q) ||
        (a.section_label || '').toLowerCase().includes(q) ||
        (a.batch_name || '').toLowerCase().includes(q) ||
        (a.course_name || '').toLowerCase().includes(q) ||
        (a.subject_name || '').toLowerCase().includes(q)
      );
    });
  }, [assignments, search]);

  const transferRecords = useMemo(
    () =>
      filteredAssignments.filter(
        (a) => a.status === 'transferred' || a.status === 'reassigned' || Boolean(a.previous_assignment_id),
      ),
    [filteredAssignments],
  );

  const summary = useMemo(() => {
    const active = assignments.filter((a) => a.status === 'active').length;
    const transferred = assignments.filter((a) => a.status === 'transferred' || a.status === 'reassigned').length;
    const uniqueTeachers = new Set(assignments.filter((a) => a.status === 'active').map((a) => a.staff_id)).size;
    return { total: assignments.length, active, transferred, uniqueTeachers };
  }, [assignments]);

  const handleCreateAssignment = async (e: FormEvent) => {
    e.preventDefault();
    if (!formStaffId || !formYear.trim()) {
      void showError('Required Fields', 'Please select a teacher/staff member and academic year.');
      return;
    }
    setIsSaving(true);
    try {
      await createStaffAssignment({
        staff_id: formStaffId,
        academic_year: formYear.trim(),
        branch_id: formBranchId || null,
        section_label: formSectionLabel.trim() || null,
        course_id: formCourseId || null,
        batch_id: formBatchId || null,
        subject_id: formSubjectId || null,
        role_type: formRoleType,
        periods_per_week: Number(formPeriods || 0),
        start_date: formStartDate || null,
        notes: formNotes.trim() || null,
      });
      showSuccess('Assignment Saved', 'Teacher assignment record added for the academic year.');
      setShowCreateModal(false);
      setFormSectionLabel('');
      setFormNotes('');
      await loadAll();
    } catch (err: any) {
      void showError('Save Failed', err?.response?.data?.message || err?.message || 'Unable to save assignment');
    } finally {
      setIsSaving(false);
    }
  };

  const openTransferModal = (rec: StaffAssignmentRecord, mode: 'transfer' | 'reassign') => {
    setTransferTarget(rec);
    setActionType(mode);
    setToStaffId('');
    setEffectiveDate(new Date().toISOString().slice(0, 10));
    setTransferReason('');
    setNewBranchId(rec.branch_id || '');
    setNewSectionLabel(rec.section_label || '');
    setNewBatchId(rec.batch_id || '');
    setNewSubjectId(rec.subject_id || '');
    setNewPeriods(String(rec.periods_per_week || 0));
  };

  const handleTransferSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!transferTarget) return;
    if (!transferReason.trim()) {
      void showError('Reason Required', 'Please provide a reason for transfer or reassignment.');
      return;
    }
    if (actionType === 'reassign' && !toStaffId) {
      void showError('Target Teacher Required', 'Please select the teacher receiving this assignment.');
      return;
    }
    setIsTransferring(true);
    try {
      await transferOrReassignStaff(transferTarget.id, {
        action_type: actionType,
        effective_date: effectiveDate,
        reason: transferReason.trim(),
        to_staff_id: actionType === 'reassign' ? toStaffId : null,
        new_branch_id: newBranchId || null,
        new_section_label: newSectionLabel.trim() || null,
        new_batch_id: newBatchId || null,
        new_subject_id: newSubjectId || null,
        new_periods_per_week: newPeriods ? Number(newPeriods) : undefined,
      });
      showSuccess(
        actionType === 'transfer' ? 'Transferred' : 'Reassigned',
        actionType === 'transfer'
          ? 'Teacher transfer recorded and previous assignment archived.'
          : 'Assignment reassigned to new teacher and history updated.',
      );
      setTransferTarget(null);
      await loadAll();
    } catch (err: any) {
      void showError('Action Failed', err?.response?.data?.message || err?.message || 'Unable to complete transfer/reassignment');
    } finally {
      setIsTransferring(false);
    }
  };

  const handleDeleteAssignment = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await deleteStaffAssignment(deleteTarget.id);
      showSuccess('Deleted', 'Assignment record removed.');
      setDeleteTarget(null);
      await loadAll();
    } catch (err: any) {
      void showError('Delete Failed', err?.response?.data?.message || err?.message || 'Unable to delete record');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <>
      <PageMeta title="Staff History & Assignment Records | Administration" />
      <main className="space-y-5">
        {/* Header */}
        <div className="rounded-xl border border-default-200 bg-white p-5 shadow-sm flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-end">

          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/administration/staff/workload"
              className="btn border border-default-200 bg-white text-default-700 hover:bg-default-50 text-xs"
            >
              Teacher Workload
            </Link>
            {canEdit && (
              <button
                type="button"
                onClick={() => setShowCreateModal(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3.5 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50 disabled:opacity-50 whitespace-nowrap"
              >
                <LuPlus className="size-4" />
                Assign Teacher
              </button>
            )}
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-medium text-default-500">Total Assignment Records</p>
            <p className="mt-1 text-2xl font-bold text-default-900">{summary.total}</p>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 shadow-sm">
            <p className="text-xs font-medium text-emerald-700">Active Assignments</p>
            <p className="mt-1 text-2xl font-bold text-emerald-800">{summary.active}</p>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-4 shadow-sm">
            <p className="text-xs font-medium text-amber-700">Transfers &amp; Reassignments</p>
            <p className="mt-1 text-2xl font-bold text-amber-800">{summary.transferred}</p>
          </div>
          <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-4 shadow-sm">
            <p className="text-xs font-medium text-blue-700">Active Assigned Teachers</p>
            <p className="mt-1 text-2xl font-bold text-blue-800">{summary.uniqueTeachers}</p>
          </div>
        </div>

        {/* Tabs + Filters */}
        <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-default-200 pb-3">
            <div className="flex flex-wrap gap-2">
              {[
                { id: 'assignments', label: 'Academic Year Assignments', icon: LuBookOpen },
                { id: 'transfers', label: 'Transfers & Reassignments', icon: LuArrowRightLeft },
                { id: 'history', label: 'Employment & History Log', icon: LuHistory },
              ].map((t) => {
                const Icon = t.icon;
                const active = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id as TabKey)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      active ? 'bg-primary text-white' : 'bg-default-100 text-default-700 hover:bg-default-200'
                    }`}
                  >
                    <Icon className="size-3.5" />
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="relative">
              <LuSearch className="absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-default-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search teacher, class, subject..."
                className="form-input w-full pl-8 text-xs"
              />
            </div>
            <SearchableSelect value={yearFilter} onChange={(e) => setYearFilter(e.target.value)} className="form-input text-xs">
              <option value="all">All Academic Years</option>
              {academicYears.map((y) => (
                <option key={y} value={y}>
                  AY {y}
                </option>
              ))}
            </SearchableSelect>
            <SearchableSelect
              value={staffFilter}
              onChange={(e) => setStaffFilter(e.target.value)}
              placeholder="All Teachers / Staff"
              options={[
                { value: '', label: 'All Teachers / Staff' },
                ...staffList.map((s) => ({ value: s.id, label: `${s.full_name} (${s.employee_id})` })),
              ]}
            />
            <SearchableSelect value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="form-input text-xs">
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="transferred">Transferred</option>
              <option value="reassigned">Reassigned</option>
              <option value="completed">Completed</option>
            </SearchableSelect>
            <SearchableSelect value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)} className="form-input text-xs">
              <option value="">All Branches</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </SearchableSelect>
          </div>
        </div>

        {/* TAB 1: ACADEMIC YEAR ASSIGNMENTS */}
        {activeTab === 'assignments' && (
          <div className="rounded-xl border border-default-200 bg-white shadow-sm overflow-hidden">
            {isLoading ? (
              <div className="p-8 text-center text-xs text-default-500">Loading assignment records...</div>
            ) : filteredAssignments.length === 0 ? (
              <div className="p-12 text-center space-y-2">
                <LuUserCheck className="mx-auto size-10 text-default-300" />
                <p className="text-sm font-semibold text-default-800">No assignment records found</p>
                <p className="text-xs text-default-500">
                  Click &quot;Assign Teacher&quot; to record class, section, and subject assignments by academic year.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-start text-sm">
                  <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                    <tr>
                      <th className="px-4 py-3">Teacher &amp; Status</th>
                      <th className="px-4 py-3">Academic Year</th>
                      <th className="px-4 py-3">Class / Section / Batch</th>
                      <th className="px-4 py-3">Course &amp; Subject</th>
                      <th className="px-4 py-3">Role &amp; Periods</th>
                      <th className="px-4 py-3">Tenure</th>
                      <th className="px-4 py-3">Record Status</th>
                      <th className="px-4 py-3 text-end">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-default-100 text-sm text-default-800">
                    {filteredAssignments.map((rec) => (
                      <tr key={rec.id} className="hover:bg-default-50/60">
                        <td className="px-4 py-3">
                          <Link to={`/administration/staff/${rec.staff_id}`} className="font-semibold text-default-900 hover:text-primary">
                            {rec.staff_name}
                          </Link>
                          <div className="text-[13px] text-default-500">
                            {rec.staff_employee_id} • Joined {formatDate(rec.staff_joining_date)}
                          </div>
                          <span className="inline-block mt-0.5 rounded bg-default-100 px-1.5 py-0.5 text-xs capitalize text-default-600">
                            {rec.staff_employment_status?.replace('_', ' ') || 'active'}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-semibold text-default-800">
                          <span className="inline-flex items-center gap-1">
                            <LuCalendar className="size-3" /> {rec.academic_year}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-default-900">
                            {rec.branch_name || 'All Branches'}
                            {rec.section_label ? ` • Sec ${rec.section_label}` : ''}
                          </div>
                          <div className="text-[13px] text-default-500">{rec.batch_name || '—'}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-default-900">{rec.subject_name || '—'}</div>
                          <div className="text-[13px] text-default-500">{rec.course_name || '—'}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-default-800">{ROLE_LABELS[rec.role_type] || rec.role_type}</div>
                          <div className="text-[13px] text-default-500">{rec.periods_per_week} periods / wk</div>
                        </td>
                        <td className="px-4 py-3 text-sm text-default-600">
                          <div>From: {formatDate(rec.start_date)}</div>
                          {rec.end_date && <div>To: {formatDate(rec.end_date)}</div>}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold capitalize ${
                              STATUS_BADGE[rec.status] || 'bg-default-100 text-default-700'
                            }`}
                          >
                            {rec.status}
                          </span>
                          {rec.reassigned_to_staff_name && (
                            <div className="text-[13px] text-default-500 mt-0.5">
                              To: {rec.reassigned_to_staff_name}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-end">
                          <div className="inline-flex items-center gap-1.5">
                            {canEdit && rec.status === 'active' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openTransferModal(rec, 'transfer')}
                                  className="rounded border border-amber-200 bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-700 hover:bg-amber-100"
                                  title="Transfer Teacher"
                                >
                                  Transfer
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openTransferModal(rec, 'reassign')}
                                  className="rounded border border-sky-200 bg-sky-50 px-2 py-1 text-xs font-semibold text-sky-700 hover:bg-sky-100"
                                  title="Reassign to Another Teacher"
                                >
                                  Reassign
                                </button>
                              </>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(rec)}
                                className="inline-flex size-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                                title="Delete Assignment"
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
          </div>
        )}

        {/* TAB 2: TRANSFERS & REASSIGNMENTS */}
        {activeTab === 'transfers' && (
          <div className="rounded-xl border border-default-200 bg-white shadow-sm overflow-hidden">
            <div className="border-b border-default-200 bg-default-50 px-4 py-3">
              <h2 className="text-sm font-semibold text-default-900">Teacher Transfers &amp; Reassignments</h2>
              <p className="text-[13px] text-default-500">
                Tracks every transfer across branches/classes and reassignments between teachers with effective dates and reasons.
              </p>
            </div>
            {transferRecords.length === 0 ? (
              <div className="p-10 text-center text-[13px] text-default-500">
                No transfer or reassignment records yet. Use the &quot;Transfer&quot; or &quot;Reassign&quot; actions on any active assignment.
              </div>
            ) : (
              <div className="divide-y divide-default-150">
                {transferRecords.map((rec) => (
                  <div key={rec.id} className="p-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between text-xs">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-semibold uppercase ${
                            STATUS_BADGE[rec.status] || 'bg-default-100 text-default-700'
                          }`}
                        >
                          {rec.previous_assignment_id && rec.status === 'active' ? 'New Post-Transfer Assignment' : rec.status}
                        </span>
                        <span className="font-semibold text-default-900">{rec.staff_name}</span>
                        <span className="text-default-400">({rec.staff_employee_id})</span>
                        <span className="text-default-800 font-semibold">AY {rec.academic_year}</span>
                      </div>
                      <p className="text-default-700">
                        {rec.branch_name || 'All Branches'} {rec.section_label ? `• Sec ${rec.section_label}` : ''} •{' '}
                        {rec.batch_name || 'Batch'} • {rec.subject_name || 'Subject'}
                      </p>
                      {rec.transfer_reason && (
                        <p className="text-default-500">Reason: {rec.transfer_reason}</p>
                      )}
                      {rec.reassigned_to_staff_name && (
                        <p className="text-sky-700 font-medium">
                          Reassigned to: {rec.reassigned_to_staff_name} ({rec.reassigned_to_employee_id})
                        </p>
                      )}
                    </div>
                    <div className="text-right text-[13px] text-default-500 shrink-0">
                      <div>Start: {formatDate(rec.start_date)}</div>
                      {rec.end_date && <div>Effective End: {formatDate(rec.end_date)}</div>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: EMPLOYMENT & HISTORY LOG */}
        {activeTab === 'history' && (
          <div className="rounded-xl border border-default-200 bg-white shadow-sm overflow-hidden">
            <div className="border-b border-default-200 bg-default-50 px-4 py-3">
              <h2 className="text-sm font-semibold text-default-900">Employment &amp; Assignment Audit Trail</h2>
              <p className="text-[13px] text-default-500">
                Chronological history of joining, status changes, assignments, transfers, and workload updates.
              </p>
            </div>
            {historyLogs.length === 0 ? (
              <div className="p-10 text-center text-[13px] text-default-500">No history entries found.</div>
            ) : (
              <div className="divide-y divide-default-150">
                {historyLogs.map((item) => (
                  <div key={item.id} className="px-4 py-3 flex items-start justify-between gap-4 text-xs">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-blue-50 px-2 py-0.5 text-xs font-semibold uppercase text-default-800">
                          {item.event_type.replace(/_/g, ' ')}
                        </span>
                        {item.staff_name && (
                          <Link to={`/administration/staff/${item.staff_id}`} className="font-semibold text-default-900 hover:text-primary">
                            {item.staff_name} ({item.staff_employee_id})
                          </Link>
                        )}
                        {item.employment_status && (
                          <span className="rounded bg-default-100 px-1.5 py-0.5 text-xs capitalize text-default-600">
                            {item.employment_status.replace('_', ' ')}
                          </span>
                        )}
                      </div>
                      <p className="font-medium text-default-800">{item.title}</p>
                      <p className="text-[13px] text-default-500">
                        Joined: {formatDate(item.joining_date)} {item.performed_by_name ? `• By ${item.performed_by_name}` : ''}
                      </p>
                    </div>
                    <span className="shrink-0 text-xs text-default-400">{formatDate(item.created_at)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Create Assignment Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-2xl rounded-xl bg-white shadow-xl border border-default-200 overflow-hidden">
            <div className="border-b border-default-200 px-5 py-3.5 flex items-center justify-between bg-default-50">
              <h3 className="text-sm font-semibold text-default-900">New Academic Year Teacher Assignment</h3>
              <button type="button" onClick={() => setShowCreateModal(false)} className="text-xs text-default-500 hover:text-default-800">
                Close
              </button>
            </div>
            <form onSubmit={handleCreateAssignment} className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-default-700 mb-1">Teacher / Staff *</label>
                  <SearchableSelect
                    value={formStaffId}
                    onChange={(e) => setFormStaffId(e.target.value)}
                    placeholder="Select Teacher"
                    options={staffList.map((s) => ({
                      value: s.id,
                      label: `${s.full_name} (${s.employee_id})`,
                    }))}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-default-700 mb-1">Academic Year *</label>
                  <input
                    value={formYear}
                    onChange={(e) => setFormYear(e.target.value)}
                    placeholder="e.g. 2026-2027"
                    className="form-input w-full text-xs"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-default-700 mb-1">Branch</label>
                  <SearchableSelect value={formBranchId} onChange={(e) => setFormBranchId(e.target.value)} className="form-input w-full text-xs">
                    <option value="">All / Default Branch</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </SearchableSelect>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-default-700 mb-1">Section Label</label>
                  <input
                    value={formSectionLabel}
                    onChange={(e) => setFormSectionLabel(e.target.value)}
                    placeholder="e.g. Section A, Morning"
                    className="form-input w-full text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-default-700 mb-1">Batch / Section</label>
                  <SearchableSelect value={formBatchId} onChange={(e) => setFormBatchId(e.target.value)} className="form-input w-full text-xs">
                    <option value="">Select Batch</option>
                    {batches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.code})
                      </option>
                    ))}
                  </SearchableSelect>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-default-700 mb-1">Course</label>
                  <SearchableSelect value={formCourseId} onChange={(e) => setFormCourseId(e.target.value)} className="form-input w-full text-xs">
                    <option value="">Select Course</option>
                    {courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </SearchableSelect>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-default-700 mb-1">Subject</label>
                  <SearchableSelect value={formSubjectId} onChange={(e) => setFormSubjectId(e.target.value)} className="form-input w-full text-xs">
                    <option value="">Select Subject</option>
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.code})
                      </option>
                    ))}
                  </SearchableSelect>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-default-700 mb-1">Assignment Role</label>
                  <SearchableSelect
                    value={formRoleType}
                    onChange={(e) => setFormRoleType(e.target.value as StaffAssignmentRecord['role_type'])}
                    className="form-input w-full text-xs"
                  >
                    <option value="subject_teacher">Subject Teacher</option>
                    <option value="class_teacher">Class Teacher</option>
                    <option value="co_teacher">Co-Teacher</option>
                    <option value="lab_instructor">Lab Instructor</option>
                    <option value="mentor">Mentor</option>
                  </SearchableSelect>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-default-700 mb-1">Periods / Week</label>
                  <input
                    type="number"
                    min={0}
                    max={60}
                    value={formPeriods}
                    onChange={(e) => setFormPeriods(e.target.value)}
                    className="form-input w-full text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-default-700 mb-1">Effective Start Date</label>
                  <input
                    type="date"
                    value={formStartDate}
                    onChange={(e) => setFormStartDate(e.target.value)}
                    className="form-input w-full text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-default-700 mb-1">Notes</label>
                  <input
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                    placeholder="Optional remarks"
                    className="form-input w-full text-xs"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-default-200">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="btn border border-default-200 bg-white text-default-700 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="btn bg-primary text-white hover:bg-primary/90 text-xs disabled:opacity-60"
                >
                  {isSaving ? 'Saving...' : 'Save Assignment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Transfer / Reassign Modal */}
      {transferTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-xl rounded-xl bg-white shadow-xl border border-default-200 overflow-hidden">
            <div className="border-b border-default-200 px-5 py-3.5 flex items-center justify-between bg-default-50">
              <h3 className="text-sm font-semibold text-default-900">
                {actionType === 'transfer' ? 'Transfer Teacher Assignment' : 'Reassign to Another Teacher'}
              </h3>
              <button type="button" onClick={() => setTransferTarget(null)} className="text-xs text-default-500 hover:text-default-800">
                Close
              </button>
            </div>
            <form onSubmit={handleTransferSubmit} className="p-5 space-y-4 max-h-[80vh] overflow-y-auto text-xs">
              <div className="rounded-lg bg-default-50 border border-default-200 p-3">
                <p className="font-semibold text-default-900">
                  Current: {transferTarget.staff_name} ({transferTarget.staff_employee_id})
                </p>
                <p className="text-default-600">
                  AY {transferTarget.academic_year} • {transferTarget.branch_name || 'Branch'} {transferTarget.section_label ? `(${transferTarget.section_label})` : ''} • {transferTarget.subject_name || 'Subject'}
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {actionType === 'reassign' && (
                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-default-700 mb-1">Reassign To Teacher *</label>
                    <SearchableSelect
                      value={toStaffId}
                      onChange={(e) => setToStaffId(e.target.value)}
                      placeholder="Select Incoming Teacher"
                      options={staffList
                        .filter((s) => s.id !== transferTarget.staff_id)
                        .map((s) => ({ value: s.id, label: `${s.full_name} (${s.employee_id})` }))}
                    />
                  </div>
                )}

                <div>
                  <label className="block font-semibold text-default-700 mb-1">Effective Date *</label>
                  <input
                    type="date"
                    value={effectiveDate}
                    onChange={(e) => setEffectiveDate(e.target.value)}
                    className="form-input w-full text-xs"
                    required
                  />
                </div>

                <div>
                  <label className="block font-semibold text-default-700 mb-1">New Periods / Week</label>
                  <input
                    type="number"
                    min={0}
                    max={60}
                    value={newPeriods}
                    onChange={(e) => setNewPeriods(e.target.value)}
                    className="form-input w-full text-xs"
                  />
                </div>

                {actionType === 'transfer' && (
                  <>
                    <div>
                      <label className="block font-semibold text-default-700 mb-1">New Branch</label>
                      <SearchableSelect value={newBranchId} onChange={(e) => setNewBranchId(e.target.value)} className="form-input w-full text-xs">
                        <option value="">Keep / None</option>
                        {branches.map((b) => (
                          <option key={b.id} value={b.id}>{b.name}</option>
                        ))}
                      </SearchableSelect>
                    </div>
                    <div>
                      <label className="block font-semibold text-default-700 mb-1">New Section Label</label>
                      <input
                        value={newSectionLabel}
                        onChange={(e) => setNewSectionLabel(e.target.value)}
                        className="form-input w-full text-xs"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-default-700 mb-1">New Batch</label>
                      <SearchableSelect value={newBatchId} onChange={(e) => setNewBatchId(e.target.value)} className="form-input w-full text-xs">
                        <option value="">Keep / None</option>
                        {batches.map((b) => (
                          <option key={b.id} value={b.id}>{b.name}</option>
                        ))}
                      </SearchableSelect>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-default-700 mb-1">New Subject</label>
                      <SearchableSelect value={newSubjectId} onChange={(e) => setNewSubjectId(e.target.value)} className="form-input w-full text-xs">
                        <option value="">Keep / None</option>
                        {subjects.map((s) => (
                          <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
                        ))}
                      </SearchableSelect>
                    </div>
                  </>
                )}

                <div className="sm:col-span-2">
                  <label className="block font-semibold text-default-700 mb-1">Reason for {actionType === 'transfer' ? 'Transfer' : 'Reassignment'} *</label>
                  <textarea
                    rows={3}
                    value={transferReason}
                    onChange={(e) => setTransferReason(e.target.value)}
                    placeholder="Enter administrative reason..."
                    className="form-input w-full text-xs"
                    required
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-default-200">
                <button
                  type="button"
                  onClick={() => setTransferTarget(null)}
                  className="btn border border-default-200 bg-white text-default-700 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isTransferring}
                  className="btn bg-primary text-white hover:bg-primary/90 text-xs disabled:opacity-60"
                >
                  {isTransferring ? 'Processing...' : actionType === 'transfer' ? 'Confirm Transfer' : 'Confirm Reassignment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <DeleteConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Delete Assignment Record"
        description={
          deleteTarget
            ? `Are you sure you want to delete this assignment record for ${deleteTarget.staff_name} (AY ${deleteTarget.academic_year})?`
            : undefined
        }
        isLoading={isDeleting}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleDeleteAssignment()}
      />
    </>
  );
};

export default StaffAssignmentsHistoryPage;
