import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {

  LuCalendarClock,
  LuChartBar,
  LuCircleCheck,
  LuDownload,
  LuGauge,
  LuPlus,
  LuSlidersHorizontal,
  LuTrash2,
  LuTriangleAlert,
  LuUserPlus,
} from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import { SearchableSelect } from '@/components/SearchableSelect';
import { usePermissions } from '@/utils/permissions';
import { showError, showSuccess } from '@/utils/swal';
import { type Branch } from '@/interfaces/branchInterface';
import { useBranchStore } from '@/store';
const getBranches = (params?: { for_dropdown?: boolean; for_transfer?: boolean }) => useBranchStore.getState().fetchBranches(params);
import { type Batch } from '@/interfaces/batchInterface';
import { useBatchStore } from '@/store';
const getBatches = (filters?: Parameters<ReturnType<typeof useBatchStore.getState>['fetchBatches']>[0]) => useBatchStore.getState().fetchBatches(filters);
import { type Subject } from '@/interfaces/courseInterface';
import { useCourseStore } from '@/store';
const getSubjects = (params?: { active_only?: boolean }) => useCourseStore.getState().fetchSubjects(params);
import { getSystemSettings } from '@/services/systemSettingsService';
import { createSubstitution, createTimetableSlot, deleteSubstitution, deleteTimetableSlot, getStaffDepartments, getStaffList, getSubstitutions, getTimetableSlots, getWorkloadOverview, getWorkloadReports, updateSubstitutionStatus, updateTeacherWorkloadLimits } from '@/store/staffStore';
import type { StaffDepartmentItem, StaffProfileItem, TeacherSubstitutionItem, TeacherWorkloadOverviewItem, TimetableSlotItem, WorkloadOverviewPayload, WorkloadReportsPayload } from '@/interfaces/staffInterface';

type TabKey = 'overview' | 'timetable' | 'substitutes' | 'reports';

const WEEKDAYS = [
  { value: 1, label: 'Monday' },
  { value: 2, label: 'Tuesday' },
  { value: 3, label: 'Wednesday' },
  { value: 4, label: 'Thursday' },
  { value: 5, label: 'Friday' },
  { value: 6, label: 'Saturday' },
  { value: 7, label: 'Sunday' },
];

const STATUS_BADGE: Record<TeacherWorkloadOverviewItem['workload_status'], string> = {
  overloaded: 'bg-rose-100 text-rose-700',
  underloaded: 'bg-amber-100 text-amber-800',
  optimal: 'bg-emerald-100 text-emerald-700',
};

const exportCsv = (filename: string, headers: string[], rows: Array<Array<string | number>>) => {
  const escape = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
};

const TeacherWorkloadPage = () => {
  const { canAny } = usePermissions();
  const canEdit = canAny([
    ['users_roles', 'can_add'],
    ['users_roles', 'can_edit'],
    ['batches', 'can_edit'],
  ]);

  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [isLoading, setIsLoading] = useState(true);

  const [overview, setOverview] = useState<WorkloadOverviewPayload | null>(null);
  const [reports, setReports] = useState<WorkloadReportsPayload | null>(null);
  const [substitutions, setSubstitutions] = useState<TeacherSubstitutionItem[]>([]);
  const [slots, setSlots] = useState<TimetableSlotItem[]>([]);
  const [staffList, setStaffList] = useState<StaffProfileItem[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [departments, setDepartments] = useState<StaffDepartmentItem[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [defaultAcademicYear, setDefaultAcademicYear] = useState('2026-2027');

  // Filters
  const [branchFilter, setBranchFilter] = useState('');
  const [deptFilter, setDeptFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  // Limits modal
  const [limitTarget, setLimitTarget] = useState<TeacherWorkloadOverviewItem | null>(null);
  const [maxPeriodsInput, setMaxPeriodsInput] = useState('24');
  const [minPeriodsInput, setMinPeriodsInput] = useState('12');
  const [maxHoursInput, setMaxHoursInput] = useState('24');
  const [isSavingLimits, setIsSavingLimits] = useState(false);

  // Teacher-wise weekly timetable state
  const [selectedTeacherId, setSelectedTeacherId] = useState('');
  const [slotBatchId, setSlotBatchId] = useState('');
  const [slotSubjectId, setSlotSubjectId] = useState('');
  const [slotDay, setSlotDay] = useState(1);
  const [slotPeriodNo, setSlotPeriodNo] = useState('1');
  const [slotPeriodsCount, setSlotPeriodsCount] = useState('1');
  const [slotStart, setSlotStart] = useState('09:00');
  const [slotEnd, setSlotEnd] = useState('09:45');
  const [slotRoom, setSlotRoom] = useState('');
  const [slotType, setSlotType] = useState('lecture');
  const [isAddingSlot, setIsAddingSlot] = useState(false);

  // Substitute state
  const [subDateFilter, setSubDateFilter] = useState('');
  const [subOrigStaffId, setSubOrigStaffId] = useState('');
  const [subStaffId, setSubStaffId] = useState('');
  const [subDate, setSubDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [subSlotId, setSubSlotId] = useState('');
  const [subStart, setSubStart] = useState('09:00');
  const [subEnd, setSubEnd] = useState('09:45');
  const [subPeriodNo, setSubPeriodNo] = useState('1');
  const [subBatchId, setSubBatchId] = useState('');
  const [subSubjectId, setSubSubjectId] = useState('');
  const [subReason, setSubReason] = useState('');
  const [isCreatingSub, setIsCreatingSub] = useState(false);

  // Report sub-tab
  const [reportKind, setReportKind] = useState<'teacher' | 'subject'>('teacher');

  const loadAll = useCallback(async () => {
    setIsLoading(true);
    try {
      const [ov, rep, subs, slList, stList, brList, deptList, bList, subList, sysRes] = await Promise.all([
        getWorkloadOverview({
          branch_id: branchFilter || undefined,
          department: deptFilter !== 'all' ? deptFilter : undefined,
          status: statusFilter !== 'all' ? statusFilter : undefined,
        }),
        getWorkloadReports({
          branch_id: branchFilter || undefined,
          department: deptFilter !== 'all' ? deptFilter : undefined,
        }),
        getSubstitutions({ date: subDateFilter || undefined }),
        getTimetableSlots(),
        getStaffList({ staff_type: 'teaching' }).catch(() => []),
        getBranches().catch(() => []),
        getStaffDepartments().catch(() => []),
        getBatches().catch(() => []),
        getSubjects().catch(() => []),
        getSystemSettings().catch(() => null),
      ]);

      setOverview(ov);
      setReports(rep);
      setSubstitutions(subs);
      setSlots(slList);
      setStaffList(stList);
      setBranches(brList);
      setDepartments(deptList);
      setBatches(bList);
      setSubjects(subList);

      const curYear = sysRes?.settings?.academic_year?.current_year;
      if (curYear) setDefaultAcademicYear(curYear);

      if (!selectedTeacherId && stList.length > 0) {
        setSelectedTeacherId(stList[0].id);
      }
    } catch (err) {
      void showError('Load Failed', err instanceof Error ? err.message : 'Unable to load teacher workload data');
    } finally {
      setIsLoading(false);
    }
  }, [branchFilter, deptFilter, statusFilter, subDateFilter, selectedTeacherId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const teacherWeeklySlots = useMemo(() => {
    if (!selectedTeacherId) return [];
    const teacher = staffList.find((s) => s.id === selectedTeacherId);
    return slots.filter(
      (sl) =>
        !sl.class_date &&
        (sl.staff_id === selectedTeacherId || (teacher?.user_id && sl.teacher_user_id === teacher.user_id)),
    );
  }, [slots, selectedTeacherId, staffList]);

  const originalTeacherSlots = useMemo(() => {
    if (!subOrigStaffId) return [];
    const teacher = staffList.find((s) => s.id === subOrigStaffId);
    return slots.filter(
      (sl) =>
        !sl.class_date &&
        (sl.staff_id === subOrigStaffId || (teacher?.user_id && sl.teacher_user_id === teacher.user_id)),
    );
  }, [slots, subOrigStaffId, staffList]);

  const openLimitsModal = (t: TeacherWorkloadOverviewItem) => {
    setLimitTarget(t);
    setMaxPeriodsInput(String(t.total_periods));
    setMinPeriodsInput(String(t.min_weekly_periods));
    setMaxHoursInput(String(t.max_weekly_hours));
  };

  const handleSaveLimits = async (e: FormEvent) => {
    e.preventDefault();
    if (!limitTarget) return;
    setIsSavingLimits(true);
    try {
      await updateTeacherWorkloadLimits(limitTarget.staff_id, {
        max_weekly_periods: Number(maxPeriodsInput),
        min_weekly_periods: Number(minPeriodsInput),
        max_weekly_hours: Number(maxHoursInput),
      });
      showSuccess('Updated', `Period limits updated for ${limitTarget.full_name}.`);
      setLimitTarget(null);
      await loadAll();
    } catch (err: any) {
      void showError('Update Failed', err?.response?.data?.message || err?.message || 'Unable to update limits');
    } finally {
      setIsSavingLimits(false);
    }
  };

  const handleAllocatePeriod = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedTeacherId || !slotBatchId) {
      void showError('Required Fields', 'Select a teacher and batch/section to allocate a teaching period.');
      return;
    }
    setIsAddingSlot(true);
    try {
      await createTimetableSlot({
        staff_id: selectedTeacherId,
        batch_id: slotBatchId,
        subject_id: slotSubjectId || null,
        schedule_type: 'weekly',
        day_of_week: slotDay,
        start_time: slotStart,
        end_time: slotEnd,
        room_no: slotRoom.trim(),
        slot_type: slotType,
        academic_year: defaultAcademicYear,
        period_number: Number(slotPeriodNo || 1),
        periods_count: Number(slotPeriodsCount || 1),
      });
      showSuccess('Period Allocated', 'Teaching period added to teacher weekly timetable.');
      setSlotRoom('');
      await loadAll();
    } catch (err: any) {
      void showError('Allocation Failed', err?.response?.data?.message || err?.message || 'Schedule conflict or error');
    } finally {
      setIsAddingSlot(false);
    }
  };

  const handleDeleteSlot = async (slotId: string) => {
    try {
      await deleteTimetableSlot(slotId);
      showSuccess('Removed', 'Timetable period removed.');
      await loadAll();
    } catch (err: any) {
      void showError('Delete Failed', err?.response?.data?.message || err?.message || 'Unable to remove slot');
    }
  };

  const handleSelectSubSlot = (slotId: string) => {
    setSubSlotId(slotId);
    const found = slots.find((s) => s.id === slotId);
    if (found) {
      setSubStart(found.start_time);
      setSubEnd(found.end_time);
      setSubBatchId(found.batch_id || '');
      setSubSubjectId(found.subject_id || '');
    }
  };

  const handleCreateSub = async (e: FormEvent) => {
    e.preventDefault();
    if (!subOrigStaffId || !subStaffId || !subDate) {
      void showError('Required Fields', 'Select original teacher, substitute teacher, and date.');
      return;
    }
    setIsCreatingSub(true);
    try {
      await createSubstitution({
        timetable_slot_id: subSlotId || null,
        original_staff_id: subOrigStaffId,
        substitute_staff_id: subStaffId,
        substitution_date: subDate,
        start_time: subStart || null,
        end_time: subEnd || null,
        period_number: subPeriodNo ? Number(subPeriodNo) : null,
        batch_id: subBatchId || null,
        subject_id: subSubjectId || null,
        reason: subReason.trim() || null,
      });
      showSuccess('Substitute Assigned', 'Substitute teacher assigned without schedule conflicts.');
      setSubSlotId('');
      setSubReason('');
      await loadAll();
    } catch (err: any) {
      void showError('Assignment Failed', err?.response?.data?.message || err?.message || 'Unable to assign substitute');
    } finally {
      setIsCreatingSub(false);
    }
  };

  const summary = overview?.summary;

  return (
    <>
      <PageMeta title="Teacher Workload Management | Administration" />
      <main className="space-y-5">
        {/* Header */}
        <div className="rounded-xl border border-default-200 bg-white p-5 shadow-sm flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-end">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/administration/staff/assignments"
              className="btn border border-default-200 bg-white text-default-700 hover:bg-default-50 text-xs"
            >
              Staff Assignments &amp; History
            </Link>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-medium text-default-500">Teaching Faculty</p>
            <p className="mt-1 text-2xl font-bold text-default-900">{summary?.total_teachers ?? 0}</p>
          </div>
          <div className="rounded-xl border border-rose-200 bg-rose-50/40 p-4 shadow-sm">
            <p className="text-xs font-medium text-rose-700 flex items-center gap-1">
              <LuTriangleAlert className="size-3.5" /> Overloaded
            </p>
            <p className="mt-1 text-2xl font-bold text-rose-700">{summary?.overloaded_count ?? 0}</p>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-4 shadow-sm">
            <p className="text-xs font-medium text-amber-800">Underloaded</p>
            <p className="mt-1 text-2xl font-bold text-amber-800">{summary?.underloaded_count ?? 0}</p>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 shadow-sm">
            <p className="text-xs font-medium text-emerald-700 flex items-center gap-1">
              <LuCircleCheck className="size-3.5" /> Optimal Load
            </p>
            <p className="mt-1 text-2xl font-bold text-emerald-800">{summary?.optimal_count ?? 0}</p>
          </div>
          <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-4 shadow-sm">
            <p className="text-xs font-medium text-blue-700">Allocated / Total Periods</p>
            <p className="mt-1 text-2xl font-bold text-blue-800">
              {summary?.total_allocated_periods ?? 0} / {summary?.total_capacity_periods ?? 0}
            </p>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm space-y-4">
          <div className="flex flex-wrap gap-2 border-b border-default-200 pb-3">
            {[
              { id: 'overview', label: 'Period Allocation & Load', icon: LuGauge },
              { id: 'timetable', label: 'Teacher Weekly Timetable', icon: LuCalendarClock },
              { id: 'substitutes', label: 'Substitute Assignments', icon: LuUserPlus },
              { id: 'reports', label: 'Workload Reports', icon: LuChartBar },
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
                  <Icon className="size-4" />
                  {t.label}
                </button>
              );
            })}
          </div>

          {(activeTab === 'overview' || activeTab === 'reports') && (
            <div className="grid gap-3 sm:grid-cols-3">
              <SearchableSelect value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)} className="form-input text-xs">
                <option value="">All Branches</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </SearchableSelect>
              <SearchableSelect value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)} className="form-input text-xs">
                <option value="all">All Departments</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.name}>{d.name}</option>
                ))}
              </SearchableSelect>
              {activeTab === 'overview' && (
                <SearchableSelect value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="form-input text-xs">
                  <option value="all">All Load Statuses</option>
                  <option value="overloaded">Overloaded Only</option>
                  <option value="underloaded">Underloaded Only</option>
                  <option value="optimal">Optimal Only</option>
                </SearchableSelect>
              )}
            </div>
          )}
        </div>

        {/* TAB 1: PERIOD ALLOCATION & LOAD */}
        {activeTab === 'overview' && (
          <div className="rounded-xl border border-default-200 bg-white shadow-sm overflow-hidden">
            {isLoading ? (
              <div className="p-8 text-center text-xs text-default-500">Loading workload metrics...</div>
            ) : !overview?.teachers.length ? (
              <div className="p-10 text-center text-xs text-default-500">No teaching staff match the selected filters.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-start text-sm">
                  <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                    <tr>
                      <th className="px-4 py-3">Teacher</th>
                      <th className="px-4 py-3">Total Periods (Max)</th>
                      <th className="px-4 py-3">Allocated Periods</th>
                      <th className="px-4 py-3">Remaining Periods</th>
                      <th className="px-4 py-3">Weekly Hours</th>
                      <th className="px-4 py-3">Utilization</th>
                      <th className="px-4 py-3">Load Status</th>
                      <th className="px-4 py-3 text-end">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-default-100 text-sm text-default-800">
                    {overview.teachers.map((t) => (
                      <tr key={t.staff_id} className="hover:bg-default-50/60">
                        <td className="px-4 py-3">
                          <Link to={`/administration/staff/${t.staff_id}`} className="font-semibold text-default-900 hover:text-primary">
                            {t.full_name}
                          </Link>
                          <div className="text-[13px] text-default-500">
                            {t.employee_id} • {t.department || 'Faculty'}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-semibold text-default-800">
                          {t.total_periods} <span className="text-xs text-default-400">(Min {t.min_weekly_periods})</span>
                        </td>
                        <td className="px-4 py-3 font-semibold text-default-800">{t.allocated_periods}</td>
                        <td className="px-4 py-3 font-semibold text-default-800">
                          {t.overload_periods > 0 ? (
                            <span className="text-rose-600">+{t.overload_periods} over</span>
                          ) : (
                            <span>{t.remaining_periods} left</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-default-700">{t.weekly_hours} hrs</td>
                        <td className="px-4 py-3 w-40">
                          <div className="flex items-center gap-2">
                            <div className="h-2 flex-1 rounded-full bg-default-200 overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  t.workload_status === 'overloaded'
                                    ? 'bg-rose-500'
                                    : t.workload_status === 'underloaded'
                                      ? 'bg-amber-500'
                                      : 'bg-emerald-500'
                                }`}
                                style={{ width: `${Math.min(100, t.utilization_pct)}%` }}
                              />
                            </div>
                            <span className="font-semibold text-xs">{t.utilization_pct}%</span>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold capitalize ${STATUS_BADGE[t.workload_status]}`}>
                            {t.workload_status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-end">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedTeacherId(t.staff_id);
                                setActiveTab('timetable');
                              }}
                              className="rounded border border-blue-200 bg-blue-50 px-2 py-1 text-xs font-semibold text-default-800 hover:bg-blue-100"
                            >
                              Timetable
                            </button>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => openLimitsModal(t)}
                                className="rounded border border-default-200 bg-white p-1.5 text-default-700 hover:bg-default-50"
                                title="Edit Period Limits"
                              >
                                <LuSlidersHorizontal className="size-3.5" />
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

        {/* TAB 2: TEACHER WEEKLY TIMETABLE */}
        {activeTab === 'timetable' && (
          <div className="grid gap-5 lg:grid-cols-3">
            {/* Allocate Period Form */}
            {canEdit && (
              <form onSubmit={handleAllocatePeriod} className="rounded-xl border border-default-200 bg-white p-5 shadow-sm space-y-3 h-fit">
                <h2 className="text-sm font-semibold text-default-900 flex items-center gap-1.5">
                  <LuPlus className="size-4 text-primary" /> Allocate Teaching Period
                </h2>
                <div className="space-y-3 text-xs">
                  <div>
                    <label className="block font-semibold text-default-700 mb-1">Teacher *</label>
                    <SearchableSelect
                      value={selectedTeacherId}
                      onChange={(e) => setSelectedTeacherId(e.target.value)}
                      placeholder="Select Teacher"
                      options={staffList.map((s) => ({ value: s.id, label: `${s.full_name} (${s.employee_id})` }))}
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-default-700 mb-1">Batch / Section *</label>
                    <SearchableSelect value={slotBatchId} onChange={(e) => setSlotBatchId(e.target.value)} className="form-input w-full text-xs" required>
                      <option value="">Select Batch / Section</option>
                      {batches.map((b) => (
                        <option key={b.id} value={b.id}>{b.name} ({b.code})</option>
                      ))}
                    </SearchableSelect>
                  </div>
                  <div>
                    <label className="block font-semibold text-default-700 mb-1">Subject</label>
                    <SearchableSelect value={slotSubjectId} onChange={(e) => setSlotSubjectId(e.target.value)} className="form-input w-full text-xs">
                      <option value="">Select Subject</option>
                      {subjects.map((s) => (
                        <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
                      ))}
                    </SearchableSelect>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-semibold text-default-700 mb-1">Weekday</label>
                      <SearchableSelect value={slotDay} onChange={(e) => setSlotDay(Number(e.target.value))} className="form-input w-full text-xs">
                        {WEEKDAYS.map((d) => (
                          <option key={d.value} value={d.value}>{d.label}</option>
                        ))}
                      </SearchableSelect>
                    </div>
                    <div>
                      <label className="block font-semibold text-default-700 mb-1">Period #</label>
                      <input type="number" min={1} max={15} value={slotPeriodNo} onChange={(e) => setSlotPeriodNo(e.target.value)} className="form-input w-full text-xs" />
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block font-semibold text-default-700 mb-1">Start</label>
                      <input type="time" value={slotStart} onChange={(e) => setSlotStart(e.target.value)} className="form-input w-full text-xs" required />
                    </div>
                    <div>
                      <label className="block font-semibold text-default-700 mb-1">End</label>
                      <input type="time" value={slotEnd} onChange={(e) => setSlotEnd(e.target.value)} className="form-input w-full text-xs" required />
                    </div>
                    <div>
                      <label className="block font-semibold text-default-700 mb-1">Periods</label>
                      <input type="number" min={1} max={6} value={slotPeriodsCount} onChange={(e) => setSlotPeriodsCount(e.target.value)} className="form-input w-full text-xs" />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-semibold text-default-700 mb-1">Type</label>
                      <SearchableSelect value={slotType} onChange={(e) => setSlotType(e.target.value)} className="form-input w-full text-xs">
                        <option value="lecture">Lecture</option>
                        <option value="lab">Lab</option>
                        <option value="tutorial">Tutorial</option>
                        <option value="doubt_session">Doubt Session</option>
                      </SearchableSelect>
                    </div>
                    <div>
                      <label className="block font-semibold text-default-700 mb-1">Room</label>
                      <input value={slotRoom} onChange={(e) => setSlotRoom(e.target.value)} placeholder="Room 101" className="form-input w-full text-xs" />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={isAddingSlot}
                    className="btn w-full bg-primary text-white hover:bg-primary/90 text-xs disabled:opacity-60"
                  >
                    {isAddingSlot ? 'Allocating...' : 'Allocate Period'}
                  </button>
                </div>
              </form>
            )}

            {/* Weekly Grid */}
            <div className={`rounded-xl border border-default-200 bg-white p-5 shadow-sm space-y-4 ${canEdit ? 'lg:col-span-2' : 'lg:col-span-3'}`}>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-default-900">Teacher Weekly Timetable</h2>
                  <p className="text-[13px] text-default-500">Inspect and manage weekly recurring periods per teacher.</p>
                </div>
                <div className="w-full sm:w-64">
                  <SearchableSelect
                    value={selectedTeacherId}
                    onChange={(e) => setSelectedTeacherId(e.target.value)}
                    placeholder="Select Teacher"
                    options={staffList.map((s) => ({ value: s.id, label: `${s.full_name} (${s.employee_id})` }))}
                  />
                </div>
              </div>

              <div className="space-y-3">
                {WEEKDAYS.slice(0, 6).map((day) => {
                  const daySlots = teacherWeeklySlots
                    .filter((s) => s.day_of_week === day.value)
                    .sort((a, b) => a.start_time.localeCompare(b.start_time));
                  return (
                    <div key={day.value} className="rounded-lg border border-default-200 overflow-hidden">
                      <div className="bg-default-50 px-3.5 py-2 text-xs font-semibold text-default-800 flex items-center justify-between">
                        <span>{day.label}</span>
                        <span className="text-[13px] font-medium text-default-500">{daySlots.length} slot(s)</span>
                      </div>
                      {daySlots.length === 0 ? (
                        <div className="px-3.5 py-2.5 text-xs text-default-400">No periods scheduled</div>
                      ) : (
                        <div className="divide-y divide-default-150">
                          {daySlots.map((sl) => (
                            <div key={sl.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
                              <div>
                                <span className="font-semibold text-default-800">{sl.start_time} – {sl.end_time}</span>
                                <span className="mx-2 text-default-300">|</span>
                                <span className="font-semibold text-default-900">{sl.subject_name || 'Subject'}</span>
                                <span className="text-default-500"> • {sl.batch_name} ({sl.course_name || 'Course'})</span>
                                {sl.room_no && <span className="text-default-400"> • Room {sl.room_no}</span>}
                              </div>
                              {canEdit && (
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteSlot(sl.id)}
                                  className="inline-flex size-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                                  title="Remove Period"
                                >
                                  <LuTrash2 className="size-4" />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: SUBSTITUTE TEACHER ASSIGNMENTS */}
        {activeTab === 'substitutes' && (
          <div className="grid gap-5 lg:grid-cols-3">
            {canEdit && (
              <form onSubmit={handleCreateSub} className="rounded-xl border border-default-200 bg-white p-5 shadow-sm space-y-3 h-fit text-xs">
                <h2 className="text-sm font-semibold text-default-900 flex items-center gap-1.5">
                  <LuUserPlus className="size-4 text-primary" /> Assign Substitute Teacher
                </h2>
                <div>
                  <label className="block font-semibold text-default-700 mb-1">Absent / Original Teacher *</label>
                  <SearchableSelect
                    value={subOrigStaffId}
                    onChange={(e) => {
                      setSubOrigStaffId(e.target.value);
                      setSubSlotId('');
                    }}
                    placeholder="Select Original Teacher"
                    options={staffList.map((s) => ({ value: s.id, label: `${s.full_name} (${s.employee_id})` }))}
                  />
                </div>
                {originalTeacherSlots.length > 0 && (
                  <div>
                    <label className="block font-semibold text-default-700 mb-1">Pick Timetable Slot (Auto-fill)</label>
                    <SearchableSelect value={subSlotId} onChange={(e) => handleSelectSubSlot(e.target.value)} className="form-input w-full text-xs">
                      <option value="">Manual entry / Custom slot</option>
                      {originalTeacherSlots.map((sl) => (
                        <option key={sl.id} value={sl.id}>
                          {WEEKDAYS.find((d) => d.value === sl.day_of_week)?.label} {sl.start_time}-{sl.end_time} • {sl.batch_name} ({sl.subject_name || 'Class'})
                        </option>
                      ))}
                    </SearchableSelect>
                  </div>
                )}
                <div>
                  <label className="block font-semibold text-default-700 mb-1">Substitute Teacher *</label>
                  <SearchableSelect
                    value={subStaffId}
                    onChange={(e) => setSubStaffId(e.target.value)}
                    placeholder="Select Substitute Teacher"
                    options={staffList
                      .filter((s) => s.id !== subOrigStaffId)
                      .map((s) => ({ value: s.id, label: `${s.full_name} (${s.employee_id})` }))}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-semibold text-default-700 mb-1">Date *</label>
                    <input type="date" value={subDate} onChange={(e) => setSubDate(e.target.value)} className="form-input w-full text-xs" required />
                  </div>
                  <div>
                    <label className="block font-semibold text-default-700 mb-1">Period #</label>
                    <input type="number" min={1} max={15} value={subPeriodNo} onChange={(e) => setSubPeriodNo(e.target.value)} className="form-input w-full text-xs" />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-semibold text-default-700 mb-1">Start Time</label>
                    <input type="time" value={subStart} onChange={(e) => setSubStart(e.target.value)} className="form-input w-full text-xs" />
                  </div>
                  <div>
                    <label className="block font-semibold text-default-700 mb-1">End Time</label>
                    <input type="time" value={subEnd} onChange={(e) => setSubEnd(e.target.value)} className="form-input w-full text-xs" />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-semibold text-default-700 mb-1">Batch / Section</label>
                    <SearchableSelect value={subBatchId} onChange={(e) => setSubBatchId(e.target.value)} className="form-input w-full text-xs">
                      <option value="">Select Batch</option>
                      {batches.map((b) => (
                        <option key={b.id} value={b.id}>{b.name}</option>
                      ))}
                    </SearchableSelect>
                  </div>
                  <div>
                    <label className="block font-semibold text-default-700 mb-1">Subject</label>
                    <SearchableSelect value={subSubjectId} onChange={(e) => setSubSubjectId(e.target.value)} className="form-input w-full text-xs">
                      <option value="">Select Subject</option>
                      {subjects.map((s) => (
                        <option key={s.id} value={s.id}>{s.name}</option>
                      ))}
                    </SearchableSelect>
                  </div>
                </div>
                <div>
                  <label className="block font-semibold text-default-700 mb-1">Reason</label>
                  <input value={subReason} onChange={(e) => setSubReason(e.target.value)} placeholder="e.g. Medical leave" className="form-input w-full text-xs" />
                </div>
                <button
                  type="submit"
                  disabled={isCreatingSub}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3.5 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50 disabled:opacity-50 whitespace-nowrap"
                >
                  {isCreatingSub ? 'Assigning...' : 'Assign Substitute'}
                </button>
              </form>
            )}

            <div className={`rounded-xl border border-default-200 bg-white shadow-sm overflow-hidden ${canEdit ? 'lg:col-span-2' : 'lg:col-span-3'}`}>
              <div className="border-b border-default-200 bg-default-50 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-default-900">Substitute Teacher Schedule</h2>
                <input
                  type="date"
                  value={subDateFilter}
                  onChange={(e) => setSubDateFilter(e.target.value)}
                  className="form-input text-xs"
                />
              </div>
              {substitutions.length === 0 ? (
                <div className="p-10 text-center text-[13px] text-default-500">No substitute assignments recorded.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-start text-sm">
                    <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                      <tr>
                        <th className="px-4 py-2.5">Date &amp; Time</th>
                        <th className="px-4 py-2.5">Original Teacher</th>
                        <th className="px-4 py-2.5">Substitute Teacher</th>
                        <th className="px-4 py-2.5">Batch &amp; Subject</th>
                        <th className="px-4 py-2.5">Status</th>
                        {canEdit && <th className="px-4 py-2.5 text-end">Actions</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-default-100 text-sm text-default-800">
                      {substitutions.map((s) => (
                        <tr key={s.id} className="hover:bg-default-50/60">
                          <td className="px-4 py-2.5">
                            <div className="font-semibold text-default-900">{s.substitution_date?.slice(0, 10)}</div>
                            <div className="text-xs text-default-800">
                              {s.start_time && s.end_time ? `${s.start_time}–${s.end_time}` : '—'}
                            </div>
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="font-medium text-default-800">{s.original_teacher_name}</div>
                            {s.reason && <div className="text-xs text-default-400">{s.reason}</div>}
                          </td>
                          <td className="px-4 py-2.5 font-semibold text-emerald-700">{s.substitute_teacher_name}</td>
                          <td className="px-4 py-2.5">
                            <div>{s.batch_name || '—'}</div>
                            <div className="text-[13px] text-default-500">{s.subject_name || '—'}</div>
                          </td>
                          <td className="px-4 py-2.5">
                            {canEdit ? (
                              <SearchableSelect
                                value={s.status}
                                onChange={(e) =>
                                  void updateSubstitutionStatus(s.id, e.target.value as 'assigned' | 'completed' | 'cancelled').then(loadAll)
                                }
                                className="rounded border border-default-200 bg-white ps-3 pe-8 py-1 text-xs"
                              >
                                <option value="assigned">Assigned</option>
                                <option value="completed">Completed</option>
                                <option value="cancelled">Cancelled</option>
                              </SearchableSelect>
                            ) : (
                              <span className="capitalize">{s.status}</span>
                            )}
                          </td>
                          {canEdit && (
                            <td className="px-4 py-2.5 text-end">
                              <button
                                type="button"
                                onClick={() => void deleteSubstitution(s.id).then(loadAll)}
                                className="inline-flex size-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                  <LuTrash2 className="size-4" />
                                </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: WORKLOAD REPORTS */}
        {activeTab === 'reports' && (
          <div className="rounded-xl border border-default-200 bg-white shadow-sm overflow-hidden">
            <div className="border-b border-default-200 bg-default-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setReportKind('teacher')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    reportKind === 'teacher' ? 'bg-primary text-white' : 'bg-white border border-default-200 text-default-700'
                  }`}
                >
                  Teacher-Wise Workload Report
                </button>
                <button
                  type="button"
                  onClick={() => setReportKind('subject')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    reportKind === 'subject' ? 'bg-primary text-white' : 'bg-white border border-default-200 text-default-700'
                  }`}
                >
                  Subject-Wise Workload Report
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!reports) return;
                  if (reportKind === 'teacher') {
                    exportCsv(
                      'teacher-workload-report.csv',
                      ['Employee ID', 'Teacher', 'Department', 'Total Periods', 'Allocated', 'Remaining', 'Weekly Hours', 'Utilization %', 'Status', 'Substitutions Taken'],
                      reports.teacher_wise.map((r) => [
                        r.employee_id,
                        r.full_name,
                        r.department,
                        r.total_periods,
                        r.allocated_periods,
                        r.remaining_periods,
                        r.weekly_hours,
                        r.utilization_pct,
                        r.workload_status,
                        r.substitutions_taken,
                      ]),
                    );
                  } else {
                    exportCsv(
                      'subject-workload-report.csv',
                      ['Subject Code', 'Subject', 'Course', 'Teachers', 'Batches', 'Total Slots', 'Total Periods', 'Weekly Hours'],
                      reports.subject_wise.map((r) => [
                        r.subject_code,
                        r.subject_name,
                        r.course_name,
                        r.teacher_names.join('; '),
                        r.batches_count,
                        r.total_slots,
                        r.total_periods,
                        r.total_weekly_hours,
                      ]),
                    );
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3 py-1.5 text-xs font-semibold text-default-700 hover:bg-default-50"
              >
                <LuDownload className="size-3.5" /> Export CSV
              </button>
            </div>

            {reportKind === 'teacher' ? (
              <div className="overflow-x-auto">
                <table className="w-full text-start text-sm">
                  <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                    <tr>
                      <th className="px-4 py-3">Teacher</th>
                      <th className="px-4 py-3">Department</th>
                      <th className="px-4 py-3">Total Periods</th>
                      <th className="px-4 py-3">Allocated</th>
                      <th className="px-4 py-3">Remaining</th>
                      <th className="px-4 py-3">Weekly Hrs</th>
                      <th className="px-4 py-3">Utilization</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Subs Taken / Given</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-default-100 text-sm text-default-800">
                    {(reports?.teacher_wise || []).map((r) => (
                      <tr key={r.staff_id} className="hover:bg-default-50/60">
                        <td className="px-4 py-3 font-semibold text-default-900">
                          {r.full_name} <span className="text-xs text-default-400">({r.employee_id})</span>
                        </td>
                        <td className="px-4 py-3 text-default-600">{r.department}</td>
                        <td className="px-4 py-3">{r.total_periods}</td>
                        <td className="px-4 py-3 font-semibold text-default-800">{r.allocated_periods}</td>
                        <td className="px-4 py-3">{r.remaining_periods}</td>
                        <td className="px-4 py-3">{r.weekly_hours} hrs</td>
                        <td className="px-4 py-3 font-semibold">{r.utilization_pct}%</td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold capitalize ${STATUS_BADGE[r.workload_status]}`}>
                            {r.workload_status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-default-600">{r.substitutions_taken} / {r.substitutions_given}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-start text-sm">
                  <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                    <tr>
                      <th className="px-4 py-3">Subject</th>
                      <th className="px-4 py-3">Course</th>
                      <th className="px-4 py-3">Assigned Teachers</th>
                      <th className="px-4 py-3">Batches</th>
                      <th className="px-4 py-3">Weekly Slots</th>
                      <th className="px-4 py-3">Total Periods</th>
                      <th className="px-4 py-3">Weekly Hours</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-default-100 text-sm text-default-800">
                    {(reports?.subject_wise || []).map((r) => (
                      <tr key={r.subject_id} className="hover:bg-default-50/60">
                        <td className="px-4 py-3 font-semibold text-default-900">
                          {r.subject_name} <span className="text-xs text-default-400">({r.subject_code})</span>
                        </td>
                        <td className="px-4 py-3 text-default-600">{r.course_name}</td>
                        <td className="px-4 py-3 text-default-700">{r.teacher_names.join(', ') || 'Unassigned'}</td>
                        <td className="px-4 py-3">{r.batches_count}</td>
                        <td className="px-4 py-3">{r.total_slots}</td>
                        <td className="px-4 py-3 font-semibold text-default-800">{r.total_periods}</td>
                        <td className="px-4 py-3">{r.total_weekly_hours} hrs</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Edit Workload Limits Modal */}
      {limitTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white shadow-xl border border-default-200 overflow-hidden">
            <div className="border-b border-default-200 px-5 py-3.5 bg-default-50 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-default-900">Configure Period Limits — {limitTarget.full_name}</h3>
              <button type="button" onClick={() => setLimitTarget(null)} className="text-xs text-default-500">Close</button>
            </div>
            <form onSubmit={handleSaveLimits} className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-default-700 mb-1">Maximum Weekly Periods (Overload Threshold)</label>
                <input
                  type="number"
                  min={1}
                  max={80}
                  value={maxPeriodsInput}
                  onChange={(e) => setMaxPeriodsInput(e.target.value)}
                  className="form-input w-full text-xs"
                  required
                />
              </div>
              <div>
                <label className="block font-semibold text-default-700 mb-1">Minimum Weekly Periods (Underload Threshold)</label>
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={minPeriodsInput}
                  onChange={(e) => setMinPeriodsInput(e.target.value)}
                  className="form-input w-full text-xs"
                  required
                />
              </div>
              <div>
                <label className="block font-semibold text-default-700 mb-1">Maximum Weekly Hours</label>
                <input
                  type="number"
                  min={1}
                  max={80}
                  step="0.5"
                  value={maxHoursInput}
                  onChange={(e) => setMaxHoursInput(e.target.value)}
                  className="form-input w-full text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-default-200">
                <button type="button" onClick={() => setLimitTarget(null)} className="btn border border-default-200 bg-white text-default-700 text-xs">
                  Cancel
                </button>
                <button type="submit" disabled={isSavingLimits} className="btn bg-primary text-white hover:bg-primary/90 text-xs">
                  {isSavingLimits ? 'Saving...' : 'Save Limits'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};

export default TeacherWorkloadPage;
