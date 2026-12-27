import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { LuArrowLeft, LuSave } from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import { SearchableSelect } from '@/components/SearchableSelect';
import { getExamResultsRoster, markStudentExamAbsent, saveBulkExamResults } from '@/store/studentStore';
import type { StudentExamSchedule } from '@/interfaces/studentInterface';
import { getGrades, type Grade } from '@/services/gradeService';
import { showError, showSuccess } from '@/utils/swal';

type ExamResultRow = {
  student_uuid: string;
  student_code: string;
  name: string;
  roll_number?: string | null;
  attendanceStatus: 'present' | 'absent' | null;
  obtained_marks: string;
  absent: boolean;
  remarks: string;
  grade: string;
  saved: boolean;
};

const getGrade = (row: ExamResultRow, exam: StudentExamSchedule, grades: Grade[]) => {
  if (row.absent) return 'AB';
  if (!row.obtained_marks.trim()) return row.grade || '—';
  const marks = Number(row.obtained_marks);
  if (!Number.isFinite(marks) || exam.max_marks <= 0) return '—';
  const activeGrades = grades.filter(grade => grade.status === 'active');
  if (marks < exam.passing_marks) {
    return activeGrades.find(grade => grade.grade.trim().toUpperCase() === 'F')?.grade || 'F';
  }
  const percentage = Number(((marks / exam.max_marks) * 100).toFixed(2));
  return (
    activeGrades.find(
      grade =>
        percentage >= Number(grade.marks_from) &&
        percentage <= Number(grade.marks_upto)
    )?.grade || '—'
  );
};

const formatExamDate = (value: string | null) => {
  if (!value) return 'Not scheduled';
  const [year, month, day] = value.slice(0, 10).split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('en-IN');
};

const StudentExamResults = () => {
  const { examId } = useParams<{ examId: string }>();
  const [exam, setExam] = useState<StudentExamSchedule | null>(null);
  const [rows, setRows] = useState<ExamResultRow[]>([]);
  const [grades, setGrades] = useState<Grade[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [attendanceSavingId, setAttendanceSavingId] = useState<string | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!examId) {
      setLoading(false);
      setError('Exam ID is missing.');
      return;
    }

    let active = true;
    setLoading(true);
    setError('');
    setExam(null);
    setRows([]);
    Promise.all([getExamResultsRoster(examId), getGrades()])
      .then(([result, gradeRules]) => {
        if (!active) return;
        setExam(result.exam);
        setGrades(gradeRules);
        setRows(
          result.students.map(student => {
            const attendanceStatus = student.attendance_status;
            const hasAttendanceStatus =
              attendanceStatus !== null && attendanceStatus !== undefined;
            const conflictingSavedAbsence =
              attendanceStatus === 'present' && student.result_status === 'absent';
            return {
              student_uuid: student.student_uuid,
              student_code: student.student_code,
              name: student.name,
              roll_number: student.roll_number,
              attendanceStatus: student.attendance_status || null,
              obtained_marks:
                student.obtained_marks !== null && student.obtained_marks !== undefined
                  ? String(student.obtained_marks)
                  : '',
              absent: hasAttendanceStatus
                ? attendanceStatus === 'absent'
                : student.result_status === 'absent',
              remarks: student.remarks || '',
              grade: student.grade || '',
              saved: Boolean(student.result_id) && !conflictingSavedAbsence,
            };
          })
        );
        setHasUnsavedChanges(
          result.students.some(
            student =>
              student.attendance_status === 'present' &&
              student.result_status === 'absent'
          )
        );
      })
      .catch(reason => {
        if (!active) return;
        const message = reason instanceof Error ? reason.message : 'Unable to load exam students.';
        setError(message);
        void showError('Load Failed', message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [examId]);

  const enteredCount = useMemo(
    () => rows.filter(row => row.absent || row.obtained_marks.trim() !== '').length,
    [rows]
  );
  const absentCount = useMemo(() => rows.filter(row => row.absent).length, [rows]);
  const pendingCount = rows.length - enteredCount;

  const updateRow = (
    studentId: string,
    updates: Partial<Pick<ExamResultRow, 'obtained_marks' | 'remarks'>>
  ) => {
    setRows(current =>
      current.map(row =>
        row.student_uuid === studentId ? { ...row, ...updates, saved: false } : row
      )
    );
    setHasUnsavedChanges(true);
  };

  const handleMarkStudentAbsent = async (studentId: string) => {
    if (!examId) return;
    setAttendanceSavingId(studentId);
    try {
      const attendance = await markStudentExamAbsent(examId, studentId);
      setRows(current =>
        current.map(row =>
          row.student_uuid === studentId
            ? {
                ...row,
                attendanceStatus: attendance.status,
                absent: attendance.status === 'absent',
                saved: false,
              }
            : row
        )
      );
      setHasUnsavedChanges(true);
    } catch (reason) {
      void showError(
        'Attendance Update Failed',
        reason instanceof Error ? reason.message : 'Unable to mark student absent.'
      );
    } finally {
      setAttendanceSavingId(null);
    }
  };

  const saveResults = async () => {
    if (!examId || !exam) return;
    const invalidMarks = rows.some(row => {
      if (row.absent || !row.obtained_marks.trim()) return false;
      const marks = Number(row.obtained_marks);
      return !Number.isFinite(marks) || marks < 0 || marks > exam.max_marks;
    });
    if (invalidMarks) {
      void showError(
        'Invalid Marks',
        `Enter marks between 0 and ${exam.max_marks} for each student.`
      );
      return;
    }

    const payload = rows
      .filter(row => row.absent || row.obtained_marks.trim() !== '')
      .map(row => ({
        student_id: row.student_uuid,
        obtained_marks: row.absent ? null : Number(row.obtained_marks),
        result_status: row.absent ? ('absent' as const) : undefined,
        remarks: row.remarks,
      }));
    if (payload.length === 0) {
      void showError('No Marks Entered', 'Enter marks or mark absent for at least one student.');
      return;
    }

    setSaving(true);
    try {
      const message = await saveBulkExamResults(examId, payload);
      setRows(current =>
        current.map(row =>
          row.absent || row.obtained_marks.trim() ? { ...row, saved: true } : row
        )
      );
      setLastSavedAt(new Date());
      setHasUnsavedChanges(false);
      void showSuccess('Marks Saved', message);
    } catch (reason) {
      void showError(
        'Save Failed',
        reason instanceof Error ? reason.message : 'Unable to save marks.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageMeta title={exam ? `Enter Marks | ${exam.title}` : 'Enter Exam Marks'} />
      <main className="space-y-5">
        <div className="flex flex-wrap items-start justify-end gap-3">
          <Link
            to="/students/exams"
            className="btn inline-flex items-center gap-2 border border-default-200 bg-white text-default-700"
          >
            <LuArrowLeft className="size-4" />
            Back to Exams
          </Link>
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {error}
          </p>
        )}

        {loading ? (
          <p className="py-12 text-center text-sm text-default-500">Loading exam students...</p>
        ) : exam ? (
          <>
            <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.8fr)_340px]">
              <section className="card overflow-hidden">
                <div className="grid gap-5 p-5 sm:grid-cols-2 lg:grid-cols-4">
                  {[
                    ['Examination', exam.exam_category_name || 'Exam'],
                    ['Subject', exam.subject_name || exam.subject_label || 'All subjects'],
                    ['Class', exam.course_name || '—'],
                    ['Section', exam.batch_name || '—'],
                    ['Maximum Marks', String(exam.max_marks)],
                    ['Pass Marks', String(exam.passing_marks)],
                    ['Total Students', String(rows.length)],
                    ['Marking Type', 'Numeric'],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <p className="text-xs text-default-500">{label}</p>
                      <p className="mt-1 font-medium text-default-900">{value}</p>
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-x-8 gap-y-2 border-t border-default-200 px-5 py-3 text-xs">
                  <span className="text-default-600">
                    Students <strong className="ms-1 text-default-900">{rows.length}</strong>
                  </span>
                  <span className="text-default-600">
                    Marks Entered <strong className="ms-1 text-emerald-600">{enteredCount}</strong>
                  </span>
                  <span className="text-default-600">
                    Pending <strong className="ms-1 text-amber-600">{pendingCount}</strong>
                  </span>
                  <span className="text-default-600">
                    Absent <strong className="ms-1 text-red-600">{absentCount}</strong>
                  </span>
                  <span className="text-default-600">
                    {lastSavedAt
                      ? `Last saved ${lastSavedAt.toLocaleTimeString(undefined, {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}`
                      : rows.some(row => row.saved)
                        ? 'Existing marks loaded'
                        : 'Not saved yet'}
                  </span>
                </div>
              </section>

              <aside className="card overflow-hidden">
                <h2 className="border-b border-default-200 px-4 py-3 text-sm font-semibold text-default-900">
                  Exam Information
                </h2>
                <dl className="divide-y divide-default-100 text-sm">
                  {[
                    ['Exam Name', exam.title],
                    ['Subject', exam.subject_name || exam.subject_label || 'All subjects'],
                    ['Teacher', exam.invigilator || '—'],
                    ['Maximum Marks', String(exam.max_marks)],
                    ['Passing Marks', String(exam.passing_marks)],
                    ['Exam Date', formatExamDate(exam.exam_date)],
                    ['Grading Method', exam.grading_system || 'Standard Grading'],
                  ].map(([label, value]) => (
                    <div key={label} className="flex items-start justify-between gap-3 px-4 py-2.5">
                      <dt className="text-default-500">{label}</dt>
                      <dd className="text-right font-medium text-default-800">{value}</dd>
                    </div>
                  ))}
                </dl>
              </aside>
            </div>

            <section className="card min-w-0 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-default-200 px-4 py-3">
                <h2 className="font-semibold text-default-900">
                  Marks Entry{exam.course_name ? ` — ${exam.course_name}` : ''}
                  {exam.batch_name ? ` · ${exam.batch_name}` : ''}
                </h2>
                <div className="flex items-center gap-3 text-xs">
                  <span className="rounded-full bg-primary/10 px-2.5 py-1 font-medium text-primary">
                    {exam.subject_name || exam.subject_label || 'All subjects'} · Max{' '}
                    {exam.max_marks}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-1 font-medium ${
                      hasUnsavedChanges
                        ? 'bg-amber-50 text-amber-700'
                        : 'bg-emerald-50 text-emerald-700'
                    }`}
                  >
                    {hasUnsavedChanges ? 'Unsaved Changes' : 'All Changes Saved'}
                  </span>
                </div>
              </div>

              {rows.length === 0 ? (
                <p className="py-12 text-center text-sm text-default-500">
                  No eligible active students found for this exam.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-start text-sm">
                    <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                      <tr>
                        <th className="px-3 py-3">Roll No</th>
                        <th className="px-3 py-3">Student</th>
                        <th className="px-3 py-3">Admission No</th>
                        <th className="px-3 py-3">Attendance</th>
                        <th className="px-3 py-3">Marks</th>
                        <th className="px-3 py-3">Grade</th>
                        <th className="px-3 py-3">Remarks</th>
                        <th className="px-3 py-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-default-100 text-sm text-default-800">
                      {rows.map(row => {
                        const grade = getGrade(row, exam, grades);
                        const status = row.absent
                          ? 'Absent'
                          : row.saved
                            ? 'Saved'
                            : row.obtained_marks.trim()
                              ? 'Unsaved'
                              : 'Pending';
                        return (
                          <tr
                            key={row.student_uuid}
                            className={row.absent ? 'bg-amber-50/70' : undefined}
                          >
                            <td className="whitespace-nowrap px-3 py-3 text-default-600">
                              {row.roll_number || '—'}
                            </td>
                            <td className="whitespace-nowrap px-3 py-3 font-medium text-default-900">
                              {row.name}
                            </td>
                            <td className="whitespace-nowrap px-3 py-3 text-default-600">
                              {row.student_code}
                            </td>
                            <td className="px-3 py-3">
                              {row.attendanceStatus ? (
                                <span
                                  aria-label={`${row.name} attendance: ${row.attendanceStatus}`}
                                  className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
                                    row.attendanceStatus === 'present'
                                      ? 'bg-emerald-50 text-emerald-700'
                                      : 'bg-amber-50 text-amber-700'
                                  }`}
                                >
                                  {row.attendanceStatus === 'present' ? 'Present' : 'Absent'}
                                </span>
                              ) : (
                                <label>
                                  <span className="sr-only">{row.name} attendance</span>
                                  <SearchableSelect
                                    className="form-input w-32 py-1.5 text-sm"
                                    value="not_marked"
                                    disabled={attendanceSavingId !== null}
                                    onChange={event => {
                                      if (event.target.value === 'absent') {
                                        void handleMarkStudentAbsent(row.student_uuid);
                                      }
                                    }}
                                  >
                                    <option value="not_marked">
                                      {attendanceSavingId === row.student_uuid
                                        ? 'Saving...'
                                        : 'Not Marked'}
                                    </option>
                                    <option value="absent">Absent</option>
                                  </SearchableSelect>
                                </label>
                              )}
                            </td>
                            <td className="px-3 py-3">
                              <div className="flex w-36 items-center rounded-md border border-default-200 focus-within:border-primary">
                                <input
                                  type="number"
                                  min="0"
                                  max={exam.max_marks}
                                  step="0.5"
                                  disabled={row.absent}
                                  className="form-input min-w-0 border-0 py-1.5 text-sm focus:ring-0 disabled:bg-default-100"
                                  value={row.absent ? '' : row.obtained_marks}
                                  aria-label={`Marks for ${row.name}`}
                                  onChange={event =>
                                    updateRow(row.student_uuid, {
                                      obtained_marks: event.target.value,
                                    })
                                  }
                                />
                                <span className="shrink-0 border-s border-default-200 bg-default-50 px-2 py-2 text-xs text-default-500">
                                  /{exam.max_marks}
                                </span>
                              </div>
                            </td>
                            <td className="px-3 py-3">
                              <span className="rounded bg-primary/10 px-2 py-1 text-xs font-semibold text-primary">
                                {grade}
                              </span>
                            </td>
                            <td className="px-3 py-3">
                              <label className="sr-only" htmlFor={`${row.student_uuid}-remarks`}>
                                {row.name} remarks
                              </label>
                              <input
                                id={`${row.student_uuid}-remarks`}
                                className="form-input min-w-40 py-1.5 text-sm"
                                placeholder="Optional remarks"
                                value={row.remarks}
                                onChange={event =>
                                  updateRow(row.student_uuid, { remarks: event.target.value })
                                }
                              />
                            </td>
                            <td className="whitespace-nowrap px-3 py-3">
                              <span
                                className={`rounded-full px-2 py-1 text-xs font-medium ${
                                  status === 'Saved'
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : status === 'Absent'
                                      ? 'bg-amber-50 text-amber-700'
                                      : status === 'Pending'
                                        ? 'bg-default-100 text-default-600'
                                        : 'bg-default-100 text-default-800'
                                }`}
                              >
                                {status}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              <footer className="flex flex-wrap justify-end gap-3 border-t border-default-200 px-4 py-4">
                <button
                  type="button"
                  disabled={saving || rows.length === 0}
                  onClick={() => void saveResults()}
                  className="btn inline-flex items-center bg-primary text-white disabled:opacity-60"
                >
                  <LuSave className="me-1.5 size-4" />
                  {saving ? 'Saving...' : 'Save Marks'}
                </button>
              </footer>
            </section>
          </>
        ) : null}
      </main>
    </>
  );
};

export default StudentExamResults;
