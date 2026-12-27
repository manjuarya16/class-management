import { useCallback, useEffect, useMemo, useState } from 'react';
import SearchableSelect from '@/components/SearchableSelect';
import Pagination from '@/components/Pagination';
import { usePagination } from '@/components/usePagination';
import { useSearchParams } from 'react-router-dom';
import { LuCalendarCheck, LuCheck, LuScan, LuSave } from 'react-icons/lu';
import AttendanceQrScanner from '@/components/AttendanceQrScanner';
import PageMeta from '@/components/PageMeta';
import { type BatchOption, type CourseOption } from '@/interfaces/courseInterface';
import { useCourseStore } from '@/store';
const getCourseBatches = (courseId: string, branchId?: string) => useCourseStore.getState().fetchCourseBatches(courseId, branchId);
const getCourseOptions = () => useCourseStore.getState().fetchCourseOptions();
import { type BranchOption } from '@/interfaces/courseInterface';
import {
  getStudentAttendance,
  getMyTeacherSubjectAttendanceHistory,
  scanAttendanceQrToken,
  scanTeacherSubjectAttendanceQr,
  saveStudentAttendance,
  type StudentAttendanceRow,
  type TeacherAssignedBatch,
  type TeacherSubjectAttendanceHistoryRow,
} from '@/services/attendanceService';
import { getTeacherCoursesBatches } from '@/store/teacherPortalStore';
import { showError, showSuccess } from '@/utils/swal';
import { useBranchStore } from '@/store';
const getBranches = (params?: { for_dropdown?: boolean; for_transfer?: boolean }) => useBranchStore.getState().fetchBranches(params);
import { isTeacherPortalUser, usePermissions } from '@/utils/permissions';

type AttendanceStatus = 'present' | 'absent' | 'late' | 'leave' | 'excused';
type AttendanceDraft = { status: AttendanceStatus | null; remarks: string; markedAt: string | null };
type AssignedTeacherSubject = { id: string; name: string; code?: string | null };

const getLocalDateValue = () => {
  const today = new Date();
  const month = String(today.getMonth() + 1).padStart(2, '0');
  const day = String(today.getDate()).padStart(2, '0');
  return `${today.getFullYear()}-${month}-${day}`;
};

const getSavedAttendanceRemark = (remark: string | null | undefined, markedByName: string | null | undefined) => {
  const savedRemark = remark?.trim() || '';
  const markerName = markedByName?.trim();
  if (!markerName || /^Attendance marked via scanner\b/i.test(savedRemark)) return savedRemark;

  const source = `Attendance marked by ${markerName}`;
  const previousSource = /^(?:Attendance marked manually|Attendance marked by teacher|Attendance marked by [^:]+)(?::\s*)?/i;
  if (!savedRemark) return source;
  const note = savedRemark.replace(previousSource, '').trim();
  return previousSource.test(savedRemark)
    ? note ? `${source}: ${note}` : source
    : `${source}: ${savedRemark}`;
};

const createAttendanceDrafts = (students: StudentAttendanceRow[]): Record<string, AttendanceDraft> =>
  Object.fromEntries(students.map((student) => [
    student.id,
    {
      status: student.attendance_status || null,
      remarks: getSavedAttendanceRemark(student.attendance_remarks, student.attendance_marked_by_name),
      markedAt: student.attendance_marked_at || null,
    },
  ]));

const StudentAttendancePage = () => {
  const [searchParams] = useSearchParams();
  const openScannerFromUrl = searchParams.get('scanner') === 'qr';
  const { can, user, isFullAdmin } = usePermissions();
  const isTeacherUser = !isFullAdmin && isTeacherPortalUser(user);
  const canMarkAttendance = isTeacherUser || can('attendance', 'can_add') || can('attendance', 'can_edit');
  const canScanAttendance = isFullAdmin;
  const attendanceSource = isTeacherUser
    ? `Attendance marked by ${user?.name?.trim() || 'teacher'}`
    : 'Attendance marked manually';
  const withAttendanceSource = (remark: string) => {
    const trimmed = remark.trim();
    if (!trimmed) return attendanceSource;
    if (trimmed === attendanceSource || trimmed.startsWith(`${attendanceSource}:`)) return trimmed;
    return `${attendanceSource}: ${trimmed}`;
  };

  const [date, setDate] = useState(getLocalDateValue);
  const [branchId, setBranchId] = useState('');
  const [courseId, setCourseId] = useState('');
  const [batchId, setBatchId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [courses, setCourses] = useState<CourseOption[]>([]);
  const [batches, setBatches] = useState<BatchOption[]>([]);
  const [assignedBatches, setAssignedBatches] = useState<TeacherAssignedBatch[]>([]);
  const [assignedSubjects, setAssignedSubjects] = useState<AssignedTeacherSubject[]>([]);
  const [showQrScanner, setShowQrScanner] = useState(false);
  const [showTeacherQrScanner, setShowTeacherQrScanner] = useState(false);
  const [teacherAttendanceTab, setTeacherAttendanceTab] = useState<'all' | 'students' | 'teachers'>('students');
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [roster, setRoster] = useState<StudentAttendanceRow[]>([]);
  const [teacherSubjectHistory, setTeacherSubjectHistory] = useState<TeacherSubjectAttendanceHistoryRow[]>([]);
  const [isTeacherHistoryLoading, setIsTeacherHistoryLoading] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, AttendanceDraft>>({});
  const [recentHistory, setRecentHistory] = useState<Array<{
    id: string;
    attendance_date: string;
    status: string;
    remarks?: string | null;
    student_uuid: string;
    student_code: string;
    student_name: string;
    roll_number?: string | null;
    branch_name?: string | null;
    course_name?: string | null;
    batch_name?: string | null;
  }>>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [savingStudentStatuses, setSavingStudentStatuses] = useState<Record<string, boolean>>({});
  const isSavingStudentStatus = Object.values(savingStudentStatuses).some(Boolean);

  useEffect(() => {
    if (openScannerFromUrl) setShowQrScanner(true);
  }, [openScannerFromUrl]);

  const byBranch = useMemo(() => {
    const summaries = new Map<string, {
      branch_id: string | null;
      branch_name: string;
      present_count: number;
      late_count: number;
      absent_count: number;
      total_marked: number;
    }>();

    for (const student of roster) {
      const branchIdForStudent = student.branch_id || null;
      const branchKey = branchIdForStudent || 'unassigned';
      let summary = summaries.get(branchKey);
      if (!summary) {
        summary = {
          branch_id: branchIdForStudent,
          branch_name: branches.find((branch) => branch.id === branchIdForStudent)?.name || 'Main / unassigned',
          present_count: 0,
          late_count: 0,
          absent_count: 0,
          total_marked: 0,
        };
        summaries.set(branchKey, summary);
      }

      switch (student.attendance_status) {
        case 'present':
          summary.present_count += 1;
          summary.total_marked += 1;
          break;
        case 'late':
          summary.late_count += 1;
          summary.total_marked += 1;
          break;
        case 'absent':
          summary.absent_count += 1;
          summary.total_marked += 1;
          break;
        case 'leave':
        case 'excused':
          summary.total_marked += 1;
          break;
      }
    }

    return Array.from(summaries.values()).map((summary) => ({
      ...summary,
      attendance_rate: summary.total_marked === 0
        ? 0
        : Math.round(((summary.present_count + summary.late_count) / summary.total_marked) * 100),
    }));
  }, [branches, roster]);
  const visibleBatches = useMemo(
    () => isTeacherUser
      ? assignedBatches.filter((batch) => batch.course_id === courseId)
      : batches,
    [assignedBatches, batches, courseId, isTeacherUser],
  );
  const availableSubjects = useMemo(() => {
    const batch = assignedBatches.find((item) => item.id === batchId);
    if (!batch) return [];
    const batchSubjectIds = new Set(batch.subject_ids || []);
    return assignedSubjects
      .filter((subject) => batchSubjectIds.has(subject.id))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [assignedBatches, assignedSubjects, batchId]);
  const selectedAssignedBatch = assignedBatches.find((batch) => batch.id === batchId);
  const selectedAssignedSubject = availableSubjects.find((subject) => subject.id === subjectId);
  const selectedCourseName = courses.find((course) => course.id === courseId)?.name;
  const hasUnmarkedRows = roster.some((row) => !row.attendance_status);
  const rowsReadyToSave = roster.filter((row) => !row.attendance_status && Boolean(drafts[row.id]?.status));
  const {
    currentPage,
    pageItems: pageRoster,
    pageSize,
    setPage,
    totalItems,
  } = usePagination(roster);

  useEffect(() => {
    setPage(1);
  }, [batchId, branchId, courseId, date, setPage, subjectId]);

  useEffect(() => {
    getBranches().then(setBranches).catch(() => undefined);
    if (isTeacherUser) {
      getTeacherCoursesBatches()
        .then((data) => {
          setCourses(data.courses.map((course) => ({
            id: course.id,
            code: course.code || '',
            name: course.name,
          })));
          setAssignedBatches(data.batches.map((batch) => ({
            id: batch.id,
            name: batch.name,
            code: batch.code || null,
            course_id: batch.course_id || null,
            branch_id: batch.branch_id || null,
            course_name: batch.course_name || null,
            subject_ids: batch.subject_ids || [],
          })));
          setAssignedSubjects(data.subjects.map((subject) => ({
            id: subject.id,
            name: subject.name,
            code: subject.code || null,
          })));
        })
        .catch((error: unknown) => {
          void showError('Load Failed', error instanceof Error ? error.message : 'Unable to load assigned courses, batches, and subjects');
        });
    } else {
      getCourseOptions().then(setCourses).catch(() => undefined);
    }
  }, [isTeacherUser]);

  useEffect(() => {
    if (isTeacherUser || !courseId) {
      setBatches([]);
      if (!courseId) setBatchId('');
      return;
    }
    getCourseBatches(courseId).then(setBatches).catch(() => setBatches([]));
  }, [courseId, isTeacherUser]);

  useEffect(() => {
    if (!isTeacherUser || !courseId) return;
    const assignedToCourse = assignedBatches.filter((batch) => batch.course_id === courseId);
    if (assignedToCourse.length === 1) setBatchId(assignedToCourse[0].id);
    else setBatchId('');
  }, [isTeacherUser, assignedBatches, courseId]);

  useEffect(() => {
    if (!isTeacherUser) return;
    if (courses.length === 1) setCourseId(courses[0].id);
    else if (courseId && !courses.some((course) => course.id === courseId)) setCourseId('');
  }, [isTeacherUser, courses, courseId]);

  useEffect(() => {
    if (!availableSubjects.some((subject) => subject.id === subjectId)) {
      setSubjectId('');
    }
  }, [availableSubjects, subjectId]);

  const loadRoster = useCallback(async () => {
    if (isTeacherUser && (!batchId || !subjectId)) {
      setRoster([]);
      setDrafts({});
      setRecentHistory([]);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const res = await getStudentAttendance({
        attendance_date: date,
        branch_id: branchId || undefined,
        course_id: courseId || undefined,
        batch_id: batchId || undefined,
        subject_id: isTeacherUser ? subjectId : undefined,
      });
      setRoster(res.roster);
      setRecentHistory([]);
      setDrafts(createAttendanceDrafts(res.roster));
    } catch (err: unknown) {
      void showError('Load Failed', err instanceof Error ? err.message : 'Unable to load attendance roster');
    } finally {
      setIsLoading(false);
    }
  }, [date, branchId, courseId, batchId, isTeacherUser, subjectId]);

  useEffect(() => {
    void loadRoster();
  }, [loadRoster]);

  const markAllStatus = (status: AttendanceStatus) => {
    const markedAt = new Date().toISOString();
    setDrafts((cur) => {
      const next = { ...cur };
      for (const row of roster) {
        if (row.attendance_status) continue;
        next[row.id] = {
          status,
          remarks: withAttendanceSource(next[row.id]?.remarks || ''),
          markedAt,
        };
      }
      return next;
    });
  };

  const handleSave = async () => {
    if (rowsReadyToSave.length === 0) return;
    const entries: Array<{ student_id: string; status: AttendanceStatus; remarks: string; marked_at: string }> = [];
    for (const row of rowsReadyToSave) {
      const draft = drafts[row.id];
      if (!draft?.status) continue;
      entries.push({
        student_id: row.id,
        status: draft.status,
        remarks: withAttendanceSource(draft.remarks),
        marked_at: draft.markedAt || new Date().toISOString(),
      });
    }

    setIsSaving(true);
    try {
      const attendanceParams = {
        attendance_date: date,
        branch_id: branchId || undefined,
        course_id: courseId || undefined,
        batch_id: batchId || undefined,
        subject_id: isTeacherUser ? subjectId : undefined,
      };
      const msg = await saveStudentAttendance({
        attendance_date: date,
        branch_id: branchId || null,
        course_id: courseId || null,
        batch_id: batchId || null,
        subject_id: isTeacherUser ? subjectId : null,
        timetable_slot_id: null,
        entries,
      });
      let refreshedRoster: StudentAttendanceRow[];
      try {
        const refreshed = await getStudentAttendance(attendanceParams);
        refreshedRoster = refreshed.roster;
      } catch (verificationError: unknown) {
        void showError(
          'Save Not Confirmed',
          `Attendance was submitted, but the updated roster could not be verified. Your selections are still on the page. ${verificationError instanceof Error ? verificationError.message : ''}`,
        );
        return;
      }

      const refreshedById = new Map(refreshedRoster.map((student) => [student.id, student]));
      const unconfirmedEntries = entries.filter(
        (entry) => refreshedById.get(entry.student_id)?.attendance_status !== entry.status,
      );
      setRoster(refreshedRoster);
      setRecentHistory([]);
      const refreshedDrafts = createAttendanceDrafts(refreshedRoster);
      if (unconfirmedEntries.length > 0) {
        const unconfirmedIds = new Set(unconfirmedEntries.map((entry) => entry.student_id));
        setDrafts((current) => Object.fromEntries(refreshedRoster.map((student) => [
          student.id,
          unconfirmedIds.has(student.id) ? current[student.id] || refreshedDrafts[student.id] : refreshedDrafts[student.id],
        ])));
        void showError(
          'Save Not Confirmed',
          `The refreshed roster did not confirm attendance for ${unconfirmedEntries.length} student${unconfirmedEntries.length === 1 ? '' : 's'}. Your selections are still on the page.`,
        );
        return;
      }
      setDrafts(refreshedDrafts);
      const attendanceContext = isTeacherUser && selectedAssignedBatch && selectedAssignedSubject
        ? `${selectedCourseName || selectedAssignedBatch.course_name || 'Course'} · ${selectedAssignedBatch.name} · ${selectedAssignedSubject.name} · ${date}`
        : 'selected class';
      void showSuccess('Saved', `${msg} Attendance recorded for ${attendanceContext}.`);
    } catch (err: unknown) {
      void showError('Save Failed', err instanceof Error ? err.message : 'Unable to save attendance');
    } finally {
      setIsSaving(false);
    }
  };

  const saveTeacherStudentStatus = async (
    student: StudentAttendanceRow,
    status: AttendanceStatus,
    entry: AttendanceDraft,
  ) => {
    if (!isTeacherUser || student.attendance_status || isSaving || isSavingStudentStatus) return;
    const markedAt = new Date().toISOString();
    const remarks = withAttendanceSource(entry.remarks);
    const savedDraft = { ...entry, status, remarks, markedAt };
    setDrafts((current) => ({ ...current, [student.id]: savedDraft }));
    setSavingStudentStatuses((current) => ({ ...current, [student.id]: true }));
    try {
      await saveStudentAttendance({
        attendance_date: date,
        branch_id: branchId || null,
        course_id: courseId || null,
        batch_id: batchId || null,
        subject_id: subjectId,
        timetable_slot_id: null,
        entries: [{ student_id: student.id, status, remarks, marked_at: markedAt }],
      });
      setRoster((current) => current.map((row) => row.id === student.id
        ? {
          ...row,
          attendance_status: status,
          attendance_remarks: remarks,
          attendance_marked_at: markedAt,
          attendance_marked_by_name: user?.name?.trim() || null,
        }
        : row));
    } catch (error: unknown) {
      await loadRoster();
      void showError('Save Failed', error instanceof Error ? error.message : 'Unable to save student attendance');
    } finally {
      setSavingStudentStatuses((current) => {
        const next = { ...current };
        delete next[student.id];
        return next;
      });
    }
  };

  const handleStatusSelection = (
    student: StudentAttendanceRow,
    status: AttendanceStatus,
    entry: AttendanceDraft,
  ) => {
    if (isTeacherUser) {
      void saveTeacherStudentStatus(student, status, entry);
      return;
    }
    setDrafts((current) => ({
      ...current,
      [student.id]: {
        ...entry,
        status,
        remarks: withAttendanceSource(entry.remarks),
        markedAt: new Date().toISOString(),
      },
    }));
  };

  const loadTeacherSubjectHistory = useCallback(async () => {
    if (!isTeacherUser) {
      setTeacherSubjectHistory([]);
      return;
    }
    setIsTeacherHistoryLoading(true);
    try {
      setTeacherSubjectHistory(await getMyTeacherSubjectAttendanceHistory());
    } catch (error: unknown) {
      void showError('History Load Failed', error instanceof Error ? error.message : 'Unable to load your subject attendance history');
    } finally {
      setIsTeacherHistoryLoading(false);
    }
  }, [isTeacherUser]);

  useEffect(() => {
    void loadTeacherSubjectHistory();
  }, [loadTeacherSubjectHistory]);

  const handleQrScan = useCallback(async (token: string) => {
    const scan = await scanAttendanceQrToken(token, isTeacherUser ? 'student' : 'any');
    if (!isTeacherUser || !batchId || !subjectId || !scan.result.student_id) {
      await loadRoster();
      return scan.message;
    }

    try {
      const currentRoster = await getStudentAttendance({
        attendance_date: date,
        branch_id: branchId || undefined,
        course_id: courseId || undefined,
        batch_id: batchId,
        subject_id: subjectId,
      });
      const student = currentRoster.roster.find((row) => row.id === scan.result.student_id);
      if (!student) {
        await loadRoster();
        return `${scan.message} Subject attendance was not marked because this student is not in the selected batch and subject.`;
      }
      if (student.attendance_status) {
        await loadRoster();
        return `${scan.message} Subject attendance is already marked ${student.attendance_status}; the existing status was kept.`;
      }

      const savedMessage = await saveStudentAttendance({
        attendance_date: date,
        branch_id: branchId || null,
        course_id: courseId || null,
        batch_id: batchId,
        subject_id: subjectId,
        timetable_slot_id: null,
        entries: [{ student_id: student.id, status: 'present', remarks: 'Attendance marked via scanner' }],
      });
      await loadRoster();
      return `${scan.message} ${savedMessage}`;
    } catch (error: unknown) {
      await loadRoster();
      const detail = error instanceof Error ? error.message : 'Unable to save subject attendance.';
      throw new Error(`${scan.message} Campus attendance was recorded, but subject attendance could not be marked: ${detail}`);
    }
  }, [isTeacherUser, batchId, subjectId, date, branchId, courseId, loadRoster]);

  const handleTeacherQrScan = useCallback(async (token: string) => {
    if (!isTeacherUser || !batchId || !subjectId) {
      throw new Error('Select your assigned batch and subject before scanning your teacher QR.');
    }
    const message = await scanTeacherSubjectAttendanceQr({
      token,
      attendance_date: date,
      course_id: courseId || null,
      batch_id: batchId,
      subject_id: subjectId,
    });
    await loadTeacherSubjectHistory();
    return message;
  }, [isTeacherUser, batchId, subjectId, date, courseId, loadTeacherSubjectHistory]);

  return (
    <>
      <PageMeta title={isTeacherUser ? 'Teacher Subject Attendance' : 'Student Attendance'} />
      <main className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-2">
            {isTeacherUser && teacherAttendanceTab !== 'students' && canMarkAttendance && (
              <button
                type="button"
                onClick={() => {
                  setShowQrScanner(false);
                  setShowTeacherQrScanner((visible) => !visible);
                }}
                disabled={!batchId || !subjectId}
                className="btn border border-emerald-300 text-emerald-700 disabled:opacity-60"
              >
                <LuScan className="me-1.5 size-4" />
                {showTeacherQrScanner ? 'Close Own QR Scanner' : 'Scan Own QR for Subject'}
              </button>
            )}
            {(isTeacherUser || canScanAttendance)
              && (!isTeacherUser || teacherAttendanceTab !== 'teachers')
              && canMarkAttendance && (
              <button
                type="button"
                onClick={() => {
                  setShowTeacherQrScanner(false);
                  setShowQrScanner((visible) => !visible);
                }}
                className="btn border border-primary/30 text-primary"
              >
                <LuScan className="me-1.5 size-4" />
                {showQrScanner ? 'Close QR scanner' : isTeacherUser ? 'Scan Student ID QR' : 'Campus Check-In/Out QR'}
              </button>
            )}
            {(!isTeacherUser || teacherAttendanceTab !== 'teachers') && (
              <>
                <button
                  type="button"
                  onClick={() => markAllStatus('present')}
                  disabled={!canMarkAttendance || !hasUnmarkedRows || isSavingStudentStatus}
                  className="btn border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                >
                  <LuCheck className="me-1.5 size-4" />Mark All Present
                </button>
                <button
                  type="button"
                  onClick={() => void handleSave()}
                  disabled={!canMarkAttendance || isSaving || isSavingStudentStatus || rowsReadyToSave.length === 0 || (isTeacherUser && (!batchId || !subjectId))}
                  className="btn bg-primary text-white disabled:opacity-60"
                >
                  <LuSave className="me-1.5 size-4" />{isSaving ? 'Saving...' : `Save Attendance${rowsReadyToSave.length ? ` (${rowsReadyToSave.length})` : ''}`}
                </button>
              </>
            )}
          </div>
        </div>

        {/* Filters */}
        <section className="card p-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {isTeacherUser && (
            <p className="sm:col-span-2 lg:col-span-5 text-sm font-medium text-default-700">
              Select an assigned course, batch, and subject. Individual status selections save immediately; Mark All Present selections are saved with Save Attendance.
            </p>
          )}
          <label className="text-sm font-medium text-default-700">Attendance Date
            <input type="date" className="form-input mt-1 w-full" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          {!isTeacherUser && (
            <label className="text-sm font-medium text-default-700">Filter by Branch
              <SearchableSelect className="form-input mt-1 w-full" value={branchId} onChange={(e) => setBranchId(e.target.value)}>
                <option value="">All Branches</option>
                {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </SearchableSelect>
            </label>
          )}
          <label className="text-sm font-medium text-default-700">{isTeacherUser ? 'Assigned Course' : 'Filter by Course'}
            <SearchableSelect className="form-input mt-1 w-full" value={courseId} onChange={(e) => { setCourseId(e.target.value); setBatchId(''); setSubjectId(''); }}>
              <option value="" disabled={isTeacherUser}>{isTeacherUser ? 'Select an assigned course' : 'All Courses'}</option>
              {courses.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.code})</option>)}
            </SearchableSelect>
          </label>
          <label className="text-sm font-medium text-default-700">{isTeacherUser ? 'Assigned Batch' : 'Filter by Batch'}
            <SearchableSelect className="form-input mt-1 w-full" disabled={!courseId} value={batchId} onChange={(e) => { setBatchId(e.target.value); setSubjectId(''); }}>
              <option value="" disabled={isTeacherUser}>
                {isTeacherUser ? (courseId ? 'Select an assigned batch' : 'Select a course first') : 'All Batches'}
              </option>
              {visibleBatches.map((b) => (
                <option key={b.id} value={b.id}>{b.name}{b.code ? ` (${b.code})` : ''}</option>
              ))}
            </SearchableSelect>
          </label>
          {isTeacherUser && (
            <label className="text-sm font-medium text-default-700">Subject
              <SearchableSelect
                className="form-input mt-1 w-full"
                disabled={!batchId || availableSubjects.length === 0}
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
              >
                <option value="">
                  {!batchId ? 'Select a batch first' : availableSubjects.length ? 'Select a subject' : 'No assigned subjects for this batch'}
                </option>
                {availableSubjects.map((subject) => (
                  <option key={subject.id} value={subject.id}>{subject.name}</option>
                ))}
              </SearchableSelect>
            </label>
          )}
        </section>

        {isTeacherUser && (
          <section
            aria-live="polite"
            className={`rounded-lg border p-3 ${
              selectedAssignedBatch && selectedAssignedSubject
                ? 'border-primary/20 bg-primary/5 text-default-800'
                : 'border-amber-200 bg-amber-50 text-amber-800'
            }`}
          >
            <p className="text-xs font-semibold uppercase tracking-wide">Attendance target</p>
            {selectedAssignedBatch && selectedAssignedSubject ? (
              <>
                <p className="mt-1 text-sm font-semibold">
                  {selectedCourseName || selectedAssignedBatch.course_name || 'Course'} · {selectedAssignedBatch.name} · {selectedAssignedSubject.name}
                </p>
                <p className="mt-0.5 text-xs">{date} · Student QR scans mark that student present; your own QR records your teacher attendance for this subject.</p>
              </>
            ) : (
              <p className="mt-1 text-sm">
                Select a course, then a batch, then a subject in the selection panel above.
              </p>
            )}
          </section>
        )}

        {showQrScanner && (
          (!isTeacherUser || teacherAttendanceTab !== 'teachers') && (
          <AttendanceQrScanner
            title={isTeacherUser ? 'Scan Student ID QR' : 'Campus Check-In/Out Scanner'}
            memberType={isTeacherUser ? 'student' : 'any'}
            description={isTeacherUser
              ? 'Scan the permanent QR code on a student ID card. With the course, batch, and subject selected above, this records campus check-in/out and marks subject attendance.'
              : 'This scanner records daily campus entry and exit only; it does not mark subject attendance. To record subject attendance, close the scanner, select a course, batch, and subject, then mark the student roster.'}
            onScan={handleQrScan}
          />
          )
        )}

        {showTeacherQrScanner && isTeacherUser && teacherAttendanceTab !== 'students' && (
          <AttendanceQrScanner
            title="Scan Your Teacher QR"
            memberType="staff"
            description={`Scan your own permanent teacher ID-card QR to record your attendance as present for ${selectedAssignedSubject?.name || 'the selected subject'} on ${date}. QR subject attendance can only be recorded for today and does not mark student attendance or daily campus check-in/out.`}
            onScan={handleTeacherQrScan}
          />
        )}

        {isTeacherUser && (
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Attendance categories">
            {([
              { value: 'all', label: 'All', count: roster.length + teacherSubjectHistory.length },
              { value: 'students', label: 'Students', count: roster.length },
              { value: 'teachers', label: 'Teachers', count: teacherSubjectHistory.length },
            ] as const).map((tab) => {
              const isSelected = teacherAttendanceTab === tab.value;
              const controls = tab.value === 'all'
                ? 'teacher-attendance-students-panel teacher-attendance-teachers-panel'
                : `teacher-attendance-${tab.value}-panel`;
              return (
                <button
                  key={tab.value}
                  id={`teacher-attendance-${tab.value}-tab`}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  aria-controls={controls}
                  onClick={() => {
                    setTeacherAttendanceTab(tab.value);
                    if (tab.value === 'students') setShowTeacherQrScanner(false);
                    if (tab.value === 'teachers') setShowQrScanner(false);
                  }}
                  className={`rounded-lg border px-3 py-2 text-sm font-medium transition ${
                    isSelected
                      ? 'border-primary bg-primary text-white'
                      : 'border-default-200 bg-white text-default-600 hover:bg-default-50'
                  }`}
                >
                  {tab.label}
                  <span className={`ms-2 rounded-full px-1.5 py-0.5 text-xs ${
                    isSelected ? 'bg-white/20 text-white' : 'bg-default-100 text-default-600'
                  }`}>
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {isTeacherUser && teacherAttendanceTab !== 'students' && (
          <section
            id="teacher-attendance-teachers-panel"
            role="tabpanel"
            aria-labelledby={`teacher-attendance-${teacherAttendanceTab === 'all' ? 'all' : 'teachers'}-tab`}
            className="card p-4"
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-semibold text-default-800">My Subject Attendance History</h2>
                <p className="mt-0.5 text-xs text-default-500">Showing your latest 50 teacher QR attendance records.</p>
              </div>
              <button
                type="button"
                onClick={() => void loadTeacherSubjectHistory()}
                disabled={isTeacherHistoryLoading}
                className="btn border border-default-200 text-default-700 disabled:opacity-60"
              >
                {isTeacherHistoryLoading ? 'Refreshing...' : 'Refresh'}
              </button>
            </div>
            {isTeacherHistoryLoading && teacherSubjectHistory.length === 0 ? (
              <p className="py-5 text-center text-sm text-default-500">Loading your subject attendance history...</p>
            ) : teacherSubjectHistory.length === 0 ? (
              <p className="py-5 text-center text-sm text-default-500">
                No subject attendance records yet. Scan your teacher QR after selecting a subject.
              </p>
            ) : (
              <div className="max-h-80 overflow-auto rounded-lg border border-default-200">
                <table className="w-full text-left text-sm">
                  <thead className="sticky top-0 bg-default-50 text-xs text-default-500">
                    <tr>
                      <th className="px-3 py-2.5">Date</th>
                      <th className="px-3 py-2.5">Course / Batch</th>
                      <th className="px-3 py-2.5">Subject</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3 py-2.5">Scanned At</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-default-100">
                    {teacherSubjectHistory.map((record) => (
                      <tr key={record.id}>
                        <td className="whitespace-nowrap px-3 py-2.5 text-xs">{record.attendance_date}</td>
                        <td className="px-3 py-2.5 text-xs">
                          {[record.course_name, record.batch_name].filter(Boolean).join(' · ') || '—'}
                        </td>
                        <td className="px-3 py-2.5 text-xs">{record.subject_name}</td>
                        <td className="px-3 py-2.5 text-xs font-medium capitalize text-emerald-700">{record.status}</td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-xs">
                          {new Date(record.check_in_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {byBranch.length > 0 && (!isTeacherUser || teacherAttendanceTab !== 'teachers') && (
          <section
            className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
            aria-label={isTeacherUser ? 'Student attendance summary' : undefined}
          >
            {byBranch.map((br, i) => (
              <div key={`${br.branch_id || 'main'}-${i}`} className="card p-3.5 border border-default-200">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-default-700 truncate">{br.branch_name}</span>
                  <span className="text-xs font-bold text-emerald-700">{br.attendance_rate}%</span>
                </div>
                <p className="mt-1 text-xs text-default-500">
                  Present: {br.present_count} · Late: {br.late_count} · Absent: {br.absent_count} ({br.total_marked} marked)
                </p>
              </div>
            ))}
          </section>
        )}

        {/* Daily Roster */}
        <section
          className="card p-4"
          hidden={isTeacherUser && teacherAttendanceTab === 'teachers'}
          id={isTeacherUser ? 'teacher-attendance-students-panel' : undefined}
          role={isTeacherUser ? 'tabpanel' : undefined}
          aria-labelledby={isTeacherUser
            ? `teacher-attendance-${teacherAttendanceTab === 'all' ? 'all' : 'students'}-tab`
            : undefined}
        >
          <h2 className="mb-3 flex items-center gap-2 font-semibold text-default-800">
            <LuCalendarCheck className="size-4 text-primary" /> {isTeacherUser ? 'Subject Roster' : 'Daily Roster'} ({roster.length} Active Students)
          </h2>
          {isTeacherUser && selectedAssignedSubject && (
            <p className="mb-3 text-sm text-default-600">
              Selected subject: <span className="font-medium">{selectedAssignedSubject.name}</span>
            </p>
          )}
          {isLoading ? (
            <p className="py-6 text-center text-sm text-default-500">Loading student roster...</p>
          ) : roster.length === 0 ? (
            <p className="py-6 text-center text-sm text-default-500">
              {isTeacherUser && !batchId
                ? 'Select an assigned batch to continue.'
                : isTeacherUser && !subjectId
                  ? 'Select an assigned subject for this batch to continue.'
                  : isTeacherUser
                    ? 'No active students are enrolled in this batch for the selected subject and date.'
                    : 'No active students match the selected course/batch.'}
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-default-200">
              <table className="w-full text-start text-sm">
                <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                  <tr>
                    <th className="px-3.5 py-2.5">Student</th>
                    <th className="px-3.5 py-2.5">Roll No / ID</th>
                    <th className="px-3.5 py-2.5">Course / Batch</th>
                    {isTeacherUser && <th className="px-3.5 py-2.5">Mark Time</th>}
                    <th className="px-3.5 py-2.5">Attendance Status</th>
                    <th className="px-3.5 py-2.5">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-default-100">
                  {pageRoster.map((st) => {
                    const entry = drafts[st.id] || { status: null, remarks: '', markedAt: null };
                    const markedAt = entry.markedAt || st.attendance_marked_at;
                    const isAttendanceRecorded = Boolean(st.attendance_status);
                    return (
                      <tr key={st.id}>
                        <td className="px-3.5 py-2.5 font-medium">{st.name}</td>
                        <td className="px-3.5 py-2.5 text-xs text-default-600">{st.roll_number || st.student_id}</td>
                        <td className="px-3.5 py-2.5 text-xs">{[st.course_name, st.batch_name].filter(Boolean).join(' · ') || '—'}</td>
                        {isTeacherUser && (
                          <td className="px-3.5 py-2.5 text-xs whitespace-nowrap">
                            {markedAt
                              ? new Date(markedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
                              : '—'}
                          </td>
                        )}
                        <td className="px-3.5 py-2.5">
                          <div className="flex flex-wrap gap-1.5">
                            {(['present', 'absent', 'late', 'leave', 'excused'] as AttendanceStatus[]).map((option) => (
                              <button
                                key={option}
                                type="button"
                                disabled={isAttendanceRecorded || isSaving || isSavingStudentStatus}
                                title={isAttendanceRecorded ? 'Attendance already recorded' : undefined}
                                onClick={() => handleStatusSelection(st, option, entry)}
                                className={`rounded-md border px-2.5 py-1 text-xs font-medium capitalize transition ${entry.status === option
                                    ? option === 'present'
                                      ? 'border-emerald-600 bg-emerald-600 text-white'
                                      : option === 'absent'
                                        ? 'border-rose-600 bg-rose-600 text-white'
                                        : 'border-amber-600 bg-amber-600 text-white'
                                    : 'border-default-200 bg-white text-default-600 hover:bg-default-50'
                                  } ${isAttendanceRecorded
                                    ? entry.status === option
                                      ? 'cursor-not-allowed'
                                      : 'cursor-not-allowed opacity-50'
                                    : 'disabled:cursor-not-allowed disabled:opacity-60'}`}
                              >
                                {option}
                              </button>
                            ))}
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5">
                          <input
                            className="form-input text-sm py-1 w-full max-w-[200px]"
                            disabled={isAttendanceRecorded}
                            placeholder="Optional remark..."
                            maxLength={530}
                            value={entry.remarks}
                            onChange={(e) => setDrafts((cur) => ({
                              ...cur,
                              [st.id]: { ...entry, remarks: withAttendanceSource(e.target.value) },
                            }))}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {!isLoading && roster.length > 0 && (
            <Pagination
              currentPage={currentPage}
              pageSize={pageSize}
              totalItems={totalItems}
              onPageChange={setPage}
            />
          )}
        </section>

        {/* Recent Attendance Log */}
        {recentHistory.length > 0 && (
          <section className="card p-4">
            <h2 className="mb-3 font-semibold text-default-800">Recent Attendance Records</h2>
            <div className="overflow-x-auto rounded-lg border border-default-200 max-h-80">
              <table className="w-full text-start text-sm">
                <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                  <tr>
                    <th className="px-3 py-2">Date</th>
                    <th className="px-3 py-2">Student</th>
                    <th className="px-3 py-2">Course / Batch</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-default-100 text-sm text-default-800">
                  {recentHistory.map((item) => (
                    <tr key={item.id}>
                      <td className="px-3 py-2">{new Date(item.attendance_date).toLocaleDateString('en-IN')}</td>
                      <td className="px-3 py-2 font-medium">{item.student_name}</td>
                      <td className="px-3 py-2 text-sm">{[item.course_name, item.batch_name].filter(Boolean).join(' · ') || '—'}</td>
                      <td className="px-3 py-2 capitalize font-medium">{item.status}</td>
                      <td className="px-3 py-2 text-sm text-default-500">{item.remarks || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>
    </>
  );
};

export default StudentAttendancePage;
