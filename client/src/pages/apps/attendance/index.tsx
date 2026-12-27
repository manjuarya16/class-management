import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LuCalendarCheck, LuScan, LuSave } from 'react-icons/lu';
import AttendanceQrScanner from '@/components/AttendanceQrScanner';
import PageMeta from '@/components/PageMeta';
import type { Branch } from '@/interfaces/branchInterface';
import { useBranchStore } from '@/store';
import { SearchableSelect } from '@/components/SearchableSelect';
import {
  getEmployeeAttendance,
  getEmployeeAttendanceRange,
  getLectureAttendanceHistory,
  scanAttendanceQrToken,
  saveEmployeeAttendance,
  type EmployeeAttendanceRow,
  type EmployeeAttendanceRangeRow,
  type LectureAttendanceHistoryRow,
  type LectureAttendanceScheduleOption,
} from '@/services/attendanceService';
import { showError, showSuccess } from '@/utils/swal';
import { usePermissions } from '@/utils/permissions';

const getBranches = (params?: { for_dropdown?: boolean; for_transfer?: boolean }) =>
  useBranchStore.getState().fetchBranches(params);

type Category = 'teacher' | 'staff';
type AttendanceView = 'daily' | 'lecture';
type FilterOption = { id: string; name: string };

const getLocalDateValue = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

const getAttendanceTimestamp = (attendanceDate: string) => {
  const now = new Date();
  const timestamp = new Date(`${attendanceDate}T00:00:00`);
  timestamp.setHours(now.getHours(), now.getMinutes(), now.getSeconds(), now.getMilliseconds());
  return timestamp.toISOString();
};

const hasCompleteAttendanceTimes = (row: EmployeeAttendanceRow) =>
  Boolean(row.check_in_time && row.check_out_time);

const getEffectiveAttendanceStatus = (row: EmployeeAttendanceRow) =>
  hasCompleteAttendanceTimes(row) ? 'present' : row.attendance_status ?? null;

const isScannerMarkedAttendance = (row: EmployeeAttendanceRow) =>
  /^attendance marked via scanner\b/i.test(row.remarks?.trim() || '');

const withManualAttendanceSource = (remarks: string | null | undefined, markerName: string) => {
  const source = `Attendance marked by ${markerName}`;
  const currentRemark = remarks?.trim() || '';
  const previousSource = /^(?:Attendance marked manually|Attendance marked by [^:]+)(?::\s*)?/i;
  if (!currentRemark) return source;
  const note = currentRemark.replace(previousSource, '').trim();
  return previousSource.test(currentRemark)
    ? note ? `${source}: ${note}` : source
    : `${source}: ${currentRemark}`;
};

const employeeAttendanceOptions = [
  { value: 'present', label: 'Present' },
  { value: 'absent', label: 'Absent' },
  { value: 'late', label: 'Late' },
  { value: 'leave', label: 'Leave' },
  { value: 'half_day', label: 'Half Day' },
] as const;

const AttendancePage = () => {
  const { can, user } = usePermissions();
  const canMarkAttendance = can('attendance', 'can_add') || can('attendance', 'can_edit');
  const [attendanceView, setAttendanceView] = useState<AttendanceView>('daily');
  const [category, setCategory] = useState<Category>('teacher');
  const [startDate, setStartDate] = useState(getLocalDateValue);
  const [endDate, setEndDate] = useState(getLocalDateValue);
  const [branchFilter, setBranchFilter] = useState('');
  const [branches, setBranches] = useState<Branch[]>([]);
  const [employeeFilter, setEmployeeFilter] = useState('');
  const [rows, setRows] = useState<EmployeeAttendanceRow[]>([]);
  const [rangeEntries, setRangeEntries] = useState<EmployeeAttendanceRangeRow[]>([]);
  const [lectureEntries, setLectureEntries] = useState<LectureAttendanceHistoryRow[]>([]);
  const [lectureSlots, setLectureSlots] = useState<LectureAttendanceScheduleOption[]>([]);
  const [lectureFilters, setLectureFilters] = useState({
    teacher: '',
    course: '',
    batch: '',
    subject: '',
  });
  const [drafts, setDrafts] = useState<Record<string, EmployeeAttendanceRow>>({});
  const [dirtyEmployeeIds, setDirtyEmployeeIds] = useState<Set<string>>(() => new Set());
  const [holiday, setHoliday] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showQrScanner, setShowQrScanner] = useState(false);
  const lectureRequestSequence = useRef(0);
  const isRangeMode = startDate !== endDate;
  const isEditableDailyView = attendanceView === 'daily' && !isRangeMode;

  useEffect(() => {
    let active = true;
    getBranches({ for_dropdown: true })
      .then((branchList) => {
        if (active) setBranches(branchList);
      })
      .catch((error: unknown) => {
        if (active) {
          void showError('Branches Failed', error instanceof Error ? error.message : 'Unable to load branches');
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const loadDailyAttendance = useCallback(async () => {
    setLoading(true);
    try {
      if (startDate !== endDate) {
        const [rangeResult, employeeResult] = await Promise.all([
          getEmployeeAttendanceRange(category, startDate, endDate),
          getEmployeeAttendance(category, endDate),
        ]);
        setRows(employeeResult.employees);
        setRangeEntries(rangeResult.entries);
        setHoliday(false);
        setDrafts(Object.fromEntries(employeeResult.employees.map((row) => [
          row.id,
          { ...row },
        ])));
        setDirtyEmployeeIds(new Set());
      } else {
        const result = await getEmployeeAttendance(category, startDate);
        setRows(result.employees);
        setRangeEntries([]);
        setHoliday(result.holiday);
        setDrafts(Object.fromEntries(result.employees.map((row) => [
          row.id,
          { ...row },
        ])));
        setDirtyEmployeeIds(new Set());
      }
    } catch (error) {
      setRows([]);
      setRangeEntries([]);
      setDrafts({});
      setDirtyEmployeeIds(new Set());
      void showError('Load Failed', error instanceof Error ? error.message : 'Unable to load attendance');
    } finally {
      setLoading(false);
    }
  }, [category, endDate, startDate]);

  const loadLectureAttendance = useCallback(async () => {
    const requestSequence = ++lectureRequestSequence.current;
    setLoading(true);
    try {
      const result = await getLectureAttendanceHistory(startDate, endDate, {
        teacher_id: lectureFilters.teacher || undefined,
        course_id: lectureFilters.course || undefined,
        batch_id: lectureFilters.batch || undefined,
        subject_id: lectureFilters.subject || undefined,
      });
      if (requestSequence !== lectureRequestSequence.current) return;
      setLectureEntries(result.entries);
      setLectureSlots(result.slots);
    } catch (error) {
      if (requestSequence !== lectureRequestSequence.current) return;
      setLectureEntries([]);
      setLectureSlots([]);
      void showError('Load Failed', error instanceof Error ? error.message : 'Unable to load lecture attendance');
    } finally {
      if (requestSequence === lectureRequestSequence.current) setLoading(false);
    }
  }, [endDate, lectureFilters.batch, lectureFilters.course, lectureFilters.subject, lectureFilters.teacher, startDate]);

  useEffect(() => {
    if (attendanceView === 'daily') void loadDailyAttendance();
    else void loadLectureAttendance();
  }, [attendanceView, loadDailyAttendance, loadLectureAttendance]);

  useEffect(() => {
    if (attendanceView === 'daily') lectureRequestSequence.current += 1;
  }, [attendanceView]);

  useEffect(() => {
    if (!isEditableDailyView) setShowQrScanner(false);
  }, [isEditableDailyView]);

  const updateDraft = (id: string, patch: Partial<EmployeeAttendanceRow>) => {
    const marksAttendance = 'attendance_status' in patch
      || 'check_in_time' in patch
      || 'check_out_time' in patch;
    const currentDraft = drafts[id] || rows.find((row) => row.id === id);
    const nextPatch = marksAttendance
      ? {
        ...patch,
        remarks: withManualAttendanceSource(
          patch.remarks ?? currentDraft?.remarks,
          user?.name?.trim() || 'user',
        ),
      }
      : patch;
    setDrafts((current) => ({
      ...current,
      [id]: { ...current[id], ...nextPatch } as EmployeeAttendanceRow,
    }));
    setDirtyEmployeeIds((current) => new Set(current).add(id));
  };

  const save = async () => {
    if (isRangeMode) {
      void showError('Select One Date', 'Set the start and end dates to the same day to edit attendance.');
      return;
    }
    if (holiday) {
      void showError('Holiday', 'Attendance cannot be marked on an institute holiday.');
      return;
    }
    const visibleEmployeeIds = new Set(visibleRows.map((row) => row.id));
    const entries = rows.filter((row) => visibleEmployeeIds.has(row.id) && dirtyEmployeeIds.has(row.id)).flatMap((row) => {
      const draft = drafts[row.id] || row;
      if (isScannerMarkedAttendance(row)) return [];
      const status = getEffectiveAttendanceStatus(draft);
      if (!status) return [];
      return [{
        employee_id: row.id,
        status,
        check_in_time: draft.check_in_time || null,
        check_out_time: draft.check_out_time || null,
        break_minutes: draft.break_minutes || 0,
        remarks: draft.remarks || '',
      }];
    });
    if (entries.length === 0) {
      void showError('No Changes', 'Select a status or update attendance details before saving.');
      return;
    }
    setSaving(true);
    try {
      const message = await saveEmployeeAttendance({
        category,
        attendance_date: startDate,
        branch_id: branchFilter || null,
        entries,
      });
      const refreshed = await getEmployeeAttendance(category, startDate);
      const refreshedById = new Map(refreshed.employees.map((row) => [row.id, row]));
      const unconfirmedEntries = entries.filter(
        (entry) => refreshedById.get(entry.employee_id)?.attendance_status !== entry.status,
      );
      if (unconfirmedEntries.length > 0) {
        setRows(refreshed.employees);
        setHoliday(refreshed.holiday);
        void showError(
          'Save Not Confirmed',
          `The server did not return ${unconfirmedEntries.length} saved attendance status${unconfirmedEntries.length === 1 ? '' : 'es'}. Your edits are still on the page.`,
        );
        return;
      }
      setRows(refreshed.employees);
      setRangeEntries([]);
      setHoliday(refreshed.holiday);
      setDrafts(Object.fromEntries(refreshed.employees.map((row) => [
        row.id,
        dirtyEmployeeIds.has(row.id) && !entries.some((entry) => entry.employee_id === row.id)
          ? drafts[row.id] || row
          : { ...row },
      ])));
      const savedEmployeeIds = new Set(entries.map((entry) => entry.employee_id));
      setDirtyEmployeeIds((current) => new Set([...current].filter((id) => !savedEmployeeIds.has(id))));
      void showSuccess('Saved', message);
    } catch (error) {
      void showError('Save Failed', error instanceof Error ? error.message : 'Unable to save attendance');
    } finally {
      setSaving(false);
    }
  };

  const handleQrScan = useCallback(async (token: string) => {
    const result = await scanAttendanceQrToken(token, 'employee');
    await loadDailyAttendance();
    return result.message;
  }, [loadDailyAttendance]);

  const rowsForBranch = branchFilter
    ? rows.filter((row) => !row.branch_ids?.length || row.branch_ids.includes(branchFilter))
    : rows;
  const rangeEntriesForBranch = branchFilter
    ? rangeEntries.filter((row) => !row.branch_ids?.length || row.branch_ids.includes(branchFilter))
    : rangeEntries;
  const visibleRows = employeeFilter
    ? rowsForBranch.filter((row) => row.id === employeeFilter)
    : rowsForBranch;
  const visibleRangeEntries = employeeFilter
    ? rangeEntriesForBranch.filter((row) => row.id === employeeFilter)
    : rangeEntriesForBranch;
  const lectureFilterRows: LectureAttendanceScheduleOption[] = useMemo(() => [
    ...lectureSlots,
    ...lectureEntries.map((entry) => ({
      timetable_slot_id: null,
      teacher_id: entry.teacher_id,
      teacher_name: entry.teacher_name,
      course_id: entry.course_id,
      course_name: entry.course_name,
      batch_id: entry.batch_id,
      batch_name: entry.batch_name,
      subject_id: entry.subject_id,
      subject_name: entry.subject_name,
      lecture_start_time: null,
      lecture_end_time: null,
    })),
  ], [lectureEntries, lectureSlots]);
  const lectureFilterOptions = useMemo(() => {
    const uniqueOptions = (values: Array<{ id?: string | null; name?: string | null }>): FilterOption[] => {
      const options = new Map<string, string>();
      values.forEach((value) => {
        if (value.id && value.name) options.set(value.id, value.name);
      });
      return Array.from(options, ([id, name]) => ({ id, name }))
        .sort((a, b) => a.name.localeCompare(b.name));
    };
    const courseRows = lectureFilterRows.filter((row) =>
      !lectureFilters.teacher || row.teacher_id === lectureFilters.teacher,
    );
    const batchRows = courseRows.filter((row) =>
      !lectureFilters.course || row.course_id === lectureFilters.course,
    );
    const subjectRows = batchRows.filter((row) =>
      !lectureFilters.batch || row.batch_id === lectureFilters.batch,
    );
    return {
      teachers: uniqueOptions(lectureFilterRows.map((row) => ({ id: row.teacher_id, name: row.teacher_name }))),
      courses: uniqueOptions(courseRows.map((row) => ({ id: row.course_id, name: row.course_name }))),
      batches: uniqueOptions(batchRows.map((row) => ({ id: row.batch_id, name: row.batch_name }))),
      subjects: uniqueOptions(subjectRows.map((row) => ({ id: row.subject_id, name: row.subject_name }))),
    };
  }, [lectureFilterRows, lectureFilters.batch, lectureFilters.course, lectureFilters.teacher]);
  const visibleLectureEntries = lectureEntries;
  const hasLectureFilters = Object.values(lectureFilters).some(Boolean);

  return (
    <>
      <PageMeta
        title={attendanceView === 'lecture'
          ? 'Teacher Subject Attendance'
          : `${category === 'teacher' ? 'Teacher' : 'Staff'} Attendance`}
      />
      <main className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {!isEditableDailyView ? (
            <p className="text-sm text-default-500">
              {attendanceView === 'lecture'
                ? 'Lecture attendance history is read-only.'
                : 'Date-range history is read-only. Set the same start and end date to scan or edit attendance.'}
            </p>
          ) : canMarkAttendance ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="btn border border-primary/30 text-primary"
                onClick={() => setShowQrScanner((visible) => !visible)}
              >
                <LuScan className="me-1.5 size-4" />
                {showQrScanner ? 'Close QR scanner' : 'Scan QR to Mark Attendance'}
              </button>
              <button
                type="button"
                className="btn bg-primary text-white disabled:opacity-60"
                disabled={saving || loading || visibleRows.length === 0 || holiday}
                onClick={() => void save()}
              >
                <LuSave className="me-1.5 size-4" />
                {saving
                  ? 'Saving...'
                  : `Save Attendance${dirtyEmployeeIds.size > 0 ? ` (${dirtyEmployeeIds.size})` : ''}`}
              </button>
            </div>
          ) : null}
        </div>

        {showQrScanner && isEditableDailyView && (
          <AttendanceQrScanner
            title="Scan employee attendance QR"
            memberType="staff"
            description="The first scan records check-in and the next scan records check-out. Only active employees from this institution can be marked."
            onScan={handleQrScan}
          />
        )}

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            aria-pressed={attendanceView === 'daily'}
            className={`btn ${attendanceView === 'daily' ? 'bg-primary text-white' : 'border border-default-200 text-default-700'}`}
            onClick={() => setAttendanceView('daily')}
          >
            Daily Attendance
          </button>
          <button
            type="button"
            aria-pressed={attendanceView === 'lecture'}
            className={`btn ${attendanceView === 'lecture' ? 'bg-primary text-white' : 'border border-default-200 text-default-700'}`}
            onClick={() => setAttendanceView('lecture')}
          >
            Teacher Subject Attendance
          </button>
        </div>

        <section className={`card grid gap-3 p-4 sm:grid-cols-2 ${attendanceView === 'daily' ? 'lg:grid-cols-5' : 'lg:grid-cols-4'}`}>
          {attendanceView === 'daily' && (
            <label className="text-sm font-medium">
              Employee Category
              <SearchableSelect
                className="form-input mt-1 w-full"
                value={category}
                onChange={(event) => {
                  setCategory(event.target.value as Category);
                  setEmployeeFilter('');
                }}
              >
                <option value="teacher">Teachers</option>
                <option value="staff">Staff</option>
              </SearchableSelect>
            </label>
          )}
          <label className="text-sm font-medium">
            Start Date
            <input
              className="form-input mt-1 w-full"
              type="date"
              value={startDate}
              max={endDate}
              required
              onChange={(event) => {
                const nextDate = event.target.value;
                if (!nextDate) return;
                setStartDate(nextDate);
                if (nextDate > endDate) setEndDate(nextDate);
              }}
            />
          </label>
          <label className="text-sm font-medium">
            End Date
            <input
              className="form-input mt-1 w-full"
              type="date"
              value={endDate}
              min={startDate}
              required
              onChange={(event) => {
                const nextDate = event.target.value;
                if (!nextDate) return;
                setEndDate(nextDate);
                if (nextDate < startDate) setStartDate(nextDate);
              }}
            />
          </label>
          {attendanceView === 'daily' ? (
            <label className="text-sm font-medium">
              Filter by Branch
              <select
                className="form-input mt-1 w-full"
                value={branchFilter}
                onChange={(event) => {
                  setBranchFilter(event.target.value);
                  setEmployeeFilter('');
                }}
              >
                <option value="">All branches</option>
                {branches.map((branch) => (
                  <option key={branch.id} value={branch.id}>{branch.name}</option>
                ))}
              </select>
            </label>
          ) : null}
          {attendanceView === 'daily' ? (
            <label className="text-sm font-medium">
              Filter by {category === 'teacher' ? 'Teacher' : 'Staff'}
              <SearchableSelect
                className="form-input mt-1 w-full"
                value={employeeFilter}
                onChange={(event) => setEmployeeFilter(event.target.value)}
              >
                <option value="">All {category === 'teacher' ? 'teachers' : 'staff'}</option>
                {rowsForBranch.map((row) => (
                  <option key={row.id} value={row.id}>{row.name}</option>
                ))}
              </SearchableSelect>
            </label>
          ) : (
            <>
              <label className="text-sm font-medium">
                Filter by Teacher
                <SearchableSelect
                  className="form-input mt-1 w-full"
                  value={lectureFilters.teacher}
                  onChange={(event) => setLectureFilters({
                    teacher: event.target.value,
                    course: '',
                    batch: '',
                    subject: '',
                  })}
                >
                  <option value="">All teachers</option>
                  {lectureFilterOptions.teachers.map((option) => (
                    <option key={option.id} value={option.id}>{option.name}</option>
                  ))}
                </SearchableSelect>
              </label>
              <label className="text-sm font-medium">
                Filter by Course
                <SearchableSelect
                  className="form-input mt-1 w-full"
                  value={lectureFilters.course}
                  onChange={(event) => setLectureFilters((current) => ({
                    ...current,
                    course: event.target.value,
                    batch: '',
                    subject: '',
                  }))}
                >
                  <option value="">All courses</option>
                  {lectureFilterOptions.courses.map((option) => (
                    <option key={option.id} value={option.id}>{option.name}</option>
                  ))}
                </SearchableSelect>
              </label>
              <label className="text-sm font-medium">
                Filter by Batch
                <SearchableSelect
                  className="form-input mt-1 w-full"
                  value={lectureFilters.batch}
                  onChange={(event) => setLectureFilters((current) => ({
                    ...current,
                    batch: event.target.value,
                    subject: '',
                  }))}
                >
                  <option value="">All batches</option>
                  {lectureFilterOptions.batches.map((option) => (
                    <option key={option.id} value={option.id}>{option.name}</option>
                  ))}
                </SearchableSelect>
              </label>
              <label className="text-sm font-medium">
                Filter by Subject
                <SearchableSelect
                  className="form-input mt-1 w-full"
                  value={lectureFilters.subject}
                  onChange={(event) => setLectureFilters((current) => ({
                    ...current,
                    subject: event.target.value,
                  }))}
                >
                  <option value="">All subjects</option>
                  {lectureFilterOptions.subjects.map((option) => (
                    <option key={option.id} value={option.id}>{option.name}</option>
                  ))}
                </SearchableSelect>
              </label>
            </>
          )}
          {attendanceView === 'daily' && holiday && (
            <p className="flex items-center rounded-lg border border-amber-200 bg-amber-50 px-3 text-sm text-amber-800">
              This date is configured as a holiday.
            </p>
          )}
        </section>

        <section className="card p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 font-semibold">
              <LuCalendarCheck className="size-4 text-primary" />
              {attendanceView === 'lecture'
                ? 'Teacher Subject Attendance Register'
                : `${category === 'teacher' ? 'Teacher' : 'Staff'} Attendance Register`}
            </h2>
          </div>
          {isEditableDailyView && canMarkAttendance && (
            <p className="mb-3 text-sm text-default-500">
              Scan an employee QR code, select a status, or use Check In and Check Out below, then select Save Attendance.
            </p>
          )}
          {attendanceView === 'lecture' ? (
            loading ? (
              <p className="py-8 text-center text-sm text-default-500">Loading lecture attendance...</p>
            ) : visibleLectureEntries.length === 0 ? (
              <p className="py-8 text-center text-sm text-default-500">
                {hasLectureFilters
                  ? 'No teacher subject attendance records match the selected filters.'
                  : 'No teacher subject attendance records were found for this date range.'}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-start text-sm">
                  <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                    <tr>
                      <th className="px-3 py-2.5">Date</th>
                      <th className="px-3 py-2.5">Teacher</th>
                      <th className="px-3 py-2.5">Course / Batch</th>
                      <th className="px-3 py-2.5">Subject</th>
                      <th className="px-3 py-2.5">Marked At</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3 py-2.5">Marked By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-default-100 text-sm text-default-800">
                    {visibleLectureEntries.map((entry) => (
                      <tr key={`${entry.attendance_date}-${entry.teacher_id}-${entry.batch_id}-${entry.subject_id}`}>
                        <td className="px-3 py-2.5">{new Date(`${entry.attendance_date}T00:00:00`).toLocaleDateString()}</td>
                        <td className="px-3 py-2.5">{entry.teacher_name || '—'}</td>
                        <td className="px-3 py-2.5">
                          <p>{entry.course_name || '—'}</p>
                          <p className="text-[13px] text-default-500">{entry.batch_name}</p>
                        </td>
                        <td className="px-3 py-2.5">{entry.subject_name || '—'}</td>
                        <td className="px-3 py-2.5">
                          {new Date(entry.marked_at).toLocaleTimeString()}
                        </td>
                        <td className="px-3 py-2.5 capitalize">{entry.attendance_status.replace('_', ' ')}</td>
                        <td className="px-3 py-2.5">{entry.marked_by_name || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : (
            loading ? (
              <p className="py-8 text-center text-sm text-default-500">Loading employees...</p>
            ) : isRangeMode && visibleRangeEntries.length === 0 ? (
              <p className="py-8 text-center text-sm text-default-500">No attendance records were found in this date range.</p>
            ) : !isRangeMode && rows.length === 0 ? (
              <p className="py-8 text-center text-sm text-default-500">No active employees match this category.</p>
            ) : !isRangeMode && visibleRows.length === 0 ? (
              <p className="py-8 text-center text-sm text-default-500">No employee matches this filter.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-start text-sm">
                  <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                    <tr>
                      {isRangeMode && <th className="px-3 py-2.5">Date</th>}
                      <th className="px-3 py-2.5">Employee</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3 py-2.5">Check In</th>
                      <th className="px-3 py-2.5">Check Out</th>
                      <th className="px-3 py-2.5">Break (minutes)</th>
                      <th className="px-3 py-2.5">Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-default-100 text-sm text-default-800">
                    {isRangeMode ? visibleRangeEntries.map((row) => (
                      <tr key={`${row.attendance_date}-${row.id}`}>
                        <td className="px-3 py-2.5">{new Date(`${row.attendance_date}T00:00:00`).toLocaleDateString()}</td>
                        <td className="px-3 py-2.5">
                          <p className="font-medium">{row.name}</p>
                          <p className="text-[13px] text-default-500">{row.designation || row.role_name || 'Employee'}</p>
                        </td>
                        <td className="px-3 py-2.5 capitalize">{row.attendance_status || '—'}</td>
                        <td className="px-3 py-2.5">{row.check_in_time ? new Date(row.check_in_time).toLocaleTimeString() : '—'}</td>
                        <td className="px-3 py-2.5">{row.check_out_time ? new Date(row.check_out_time).toLocaleTimeString() : '—'}</td>
                        <td className="px-3 py-2.5">{row.break_minutes ?? 0}</td>
                        <td className="px-3 py-2.5">{row.remarks || '—'}</td>
                      </tr>
                    )) : visibleRows.map((row) => {
                      const draft = drafts[row.id] || row;
                      return (
                        <tr key={row.id}>
                          <td className="px-3 py-2.5">
                            <p className="font-medium">{row.name}</p>
                            <p className="text-xs text-default-500">{row.designation || row.role_name || 'Employee'}</p>
                            {isScannerMarkedAttendance(row) && (
                              <p className="text-xs font-medium text-default-500">Scanner recorded · locked</p>
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex flex-wrap gap-1.5">
                              {employeeAttendanceOptions.map(({ value, label }) => {
                                const isSelected = getEffectiveAttendanceStatus(draft) === value;
                                return (
                                  <button
                                    key={value}
                                    type="button"
                                    aria-pressed={isSelected}
                                    disabled={isScannerMarkedAttendance(row) || hasCompleteAttendanceTimes(draft) || saving || loading || holiday}
                                    onClick={() => updateDraft(row.id, {
                                      attendance_status: value,
                                      ...(value === 'present' || value === 'late' || value === 'half_day'
                                        ? { check_in_time: draft.check_in_time || getAttendanceTimestamp(startDate) }
                                        : { check_in_time: null, check_out_time: null }),
                                    })}
                                    className={`rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                                      isSelected
                                        ? value === 'present'
                                          ? 'border-emerald-600 bg-emerald-600 text-white'
                                          : value === 'absent'
                                            ? 'border-rose-600 bg-rose-600 text-white'
                                            : 'border-amber-600 bg-amber-600 text-white'
                                        : 'border-default-200 bg-white text-default-600 hover:bg-default-50'
                                    } disabled:cursor-not-allowed disabled:opacity-60`}
                                  >
                                    {label}
                                  </button>
                                );
                              })}
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                className="btn border border-primary/30 px-2.5 py-1.5 text-xs text-primary disabled:opacity-60"
                                disabled={isScannerMarkedAttendance(row) || saving || loading || holiday || Boolean(draft.check_in_time)}
                                onClick={() => updateDraft(row.id, {
                                  check_in_time: getAttendanceTimestamp(startDate),
                                  attendance_status: 'present',
                                })}
                              >
                                {draft.check_in_time ? 'Checked In' : 'Check In'}
                              </button>
                              {draft.check_in_time && (
                                <span className="text-xs text-default-500">
                                  {new Date(draft.check_in_time).toLocaleTimeString()}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                className="btn border border-primary/30 px-2.5 py-1.5 text-xs text-primary disabled:opacity-60"
                                disabled={isScannerMarkedAttendance(row) || saving || loading || holiday || !draft.check_in_time || Boolean(draft.check_out_time)}
                                onClick={() => updateDraft(row.id, {
                                  check_out_time: getAttendanceTimestamp(startDate),
                                  attendance_status: 'present',
                                })}
                              >
                                {draft.check_out_time ? 'Checked Out' : 'Check Out'}
                              </button>
                              {draft.check_out_time && (
                                <span className="text-xs text-default-500">
                                  {new Date(draft.check_out_time).toLocaleTimeString()}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <input
                              className="form-input w-24 text-sm"
                              type="number"
                              min="0"
                              max="1440"
                              disabled={isScannerMarkedAttendance(row) || saving || loading || holiday}
                              value={draft.break_minutes || 0}
                              onChange={(event) => updateDraft(row.id, { break_minutes: Number(event.target.value) })}
                            />
                          </td>
                          <td className="px-3 py-2.5">
                            <input
                              className="form-input min-w-44 text-xs"
                              disabled={isScannerMarkedAttendance(row) || saving || loading || holiday}
                              value={draft.remarks || ''}
                              onChange={(event) => updateDraft(row.id, { remarks: event.target.value })}
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )
          )}
        </section>
        {isEditableDailyView && canMarkAttendance && dirtyEmployeeIds.size > 0 && (
          <div className="sticky bottom-0 z-20 flex flex-wrap items-center justify-between gap-3 border-t border-default-200 bg-white/95 px-4 py-3 shadow-lg backdrop-blur">
            <p className="text-sm font-medium text-default-700">
              {dirtyEmployeeIds.size} unsaved attendance change{dirtyEmployeeIds.size === 1 ? '' : 's'}
            </p>
            <button
              type="button"
              className="btn bg-primary text-white disabled:opacity-60"
              disabled={saving || loading || holiday}
              onClick={() => void save()}
            >
              <LuSave className="me-1.5 size-4" />
              {saving ? 'Saving...' : `Save Attendance (${dirtyEmployeeIds.size})`}
            </button>
          </div>
        )}
      </main >
    </>
  );
};

export default AttendancePage;
