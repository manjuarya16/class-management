import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  LuArrowLeft,

  LuCircleCheck,
  LuTrendingUp,
  LuTriangleAlert,
} from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import { getExamResultVerification } from '@/store/studentStore';
import type { ExamResultVerificationData } from '@/interfaces/studentInterface';
import { showError } from '@/utils/swal';

const formatNumber = (value: number | string) =>
  new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(Number(value) || 0);

const formatExamDate = (value: string | null) => (value ? value.slice(0, 10) : '—');

const StudentExamPerformanceAnalysis = () => {
  const { examId, studentId } = useParams<{ examId: string; studentId: string }>();
  const [data, setData] = useState<ExamResultVerificationData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!examId || !studentId) {
      setLoading(false);
      setError('Exam or student ID is missing.');
      return;
    }

    let active = true;
    setLoading(true);
    setError('');
    getExamResultVerification(examId)
      .then(result => {
        if (active) setData(result);
      })
      .catch(reason => {
        if (!active) return;
        const message =
          reason instanceof Error ? reason.message : 'Unable to load student performance.';
        setError(message);
        void showError('Performance Analysis Failed', message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [examId, studentId]);

  const studentResult = useMemo(
    () => data?.calculated_results.find(result => result.student_id === studentId),
    [data?.calculated_results, studentId]
  );
  const analysis = useMemo(() => {
    if (!data || !studentResult) return null;

    const subjects = data.subjects.map(subject => {
      const result = studentResult.subject_results.find(item => item.exam_id === subject.id);
      const maximum = Number(subject.max_marks);
      const passingMarks = Number(subject.passing_marks);
      const absent = result?.result_status === 'absent';
      const obtained =
        absent || result?.obtained_marks === null || result?.obtained_marks === undefined
          ? null
          : Number(result.obtained_marks);
      const status =
        result?.result_status ??
        (obtained === null ? null : obtained >= passingMarks ? 'pass' : 'fail');

      return {
        id: subject.id,
        name: subject.subject_name,
        code: subject.subject_code,
        examDate: subject.exam_date,
        obtained,
        maximum,
        passingMarks,
        percentage: obtained === null || maximum <= 0 ? null : (obtained / maximum) * 100,
        grade: result?.grade || (absent ? 'AB' : null),
        status,
      };
    });
    const markedSubjects = subjects.filter(
      (subject): subject is (typeof subjects)[number] & { obtained: number; percentage: number } =>
        subject.obtained !== null && subject.percentage !== null
    );
    const strongest = markedSubjects.reduce<(typeof markedSubjects)[number] | null>(
      (best, subject) => (!best || subject.percentage > best.percentage ? subject : best),
      null
    );
    const needsImprovement = markedSubjects.reduce<(typeof markedSubjects)[number] | null>(
      (lowest, subject) => (!lowest || subject.percentage < lowest.percentage ? subject : lowest),
      null
    );
    const passedCount = subjects.filter(subject => subject.status === 'pass').length;
    const failedCount = subjects.filter(subject => subject.status === 'fail').length;
    const absentCount = subjects.filter(subject => subject.status === 'absent').length;
    const pendingCount = subjects.filter(subject => subject.status === null).length;
    const evaluatedCount = passedCount + failedCount;
    let summary = 'Good academic performance recorded in this exam.';
    if (markedSubjects.length === 0) {
      summary = 'No subject marks have been recorded for this student yet.';
    } else if (Number(studentResult.percentage) < 40) {
      summary = 'Additional academic support is recommended to improve overall performance.';
    } else if (Number(studentResult.percentage) < 60) {
      summary = 'Performance is developing. Focused preparation can improve the final outcome.';
    } else if (Number(studentResult.percentage) >= 75) {
      summary = 'Excellent performance. Keep maintaining consistency across subjects.';
    }

    return {
      subjects,
      strongest,
      needsImprovement,
      passedCount,
      failedCount,
      absentCount,
      pendingCount,
      evaluatedCount,
      summary,
    };
  }, [data, studentResult]);

  const enrollmentUrl = `/students/exams/${encodeURIComponent(examId || '')}/enrollments`;
  const reportUrl = `/students/exams/${encodeURIComponent(examId || '')}/students/${encodeURIComponent(studentId || '')}/report`;
  const analysisReady = Boolean(data?.is_published && studentResult && analysis);

  return (
    <>
      <PageMeta
        title={
          studentResult
            ? `Performance Analysis | ${studentResult.name}`
            : 'Student Performance Analysis'
        }
      />
      <main className="space-y-5">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            <Link
              to={reportUrl}
              className="btn inline-flex items-center gap-2 border border-default-200 bg-white text-default-700"
            >
              <LuArrowLeft className="size-4" />
              Student Report
            </Link>
            <Link
              to={enrollmentUrl}
              className="btn inline-flex items-center gap-2 border border-default-200 bg-white text-default-700"
            >
              Back to Students
            </Link>
          </div>
        </header>

        {error && (
          <p
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {error}
          </p>
        )}

        {loading ? (
          <section className="card p-10 text-center text-sm text-default-500">
            Loading student performance...
          </section>
        ) : analysisReady && data && studentResult && analysis ? (
          <>
            <section className="card flex flex-wrap items-start justify-between gap-4 p-5">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-primary">
                  {data.exam.title}
                </p>
                <h2 className="mt-1 text-xl font-semibold text-default-900">
                  {studentResult.name}
                </h2>
                <p className="mt-1 text-sm text-default-500">
                  {data.exam.course_name || '—'}
                  {data.exam.batch_name ? ` · ${data.exam.batch_name}` : ' · All batches'}
                  {studentResult.roll_number ? ` · ${studentResult.roll_number}` : ''}
                  {studentResult.student_code ? ` · ID ${studentResult.student_code}` : ''}
                  {data.exam.academic_year ? ` · ${data.exam.academic_year}` : ''}
                </p>
              </div>
              <div className="grid gap-2 text-sm sm:grid-cols-3 lg:grid-cols-5">
                {[
                  [
                    'Total Marks',
                    `${formatNumber(studentResult.total_marks)} / ${formatNumber(studentResult.max_marks)}`,
                  ],
                  ['Overall Percentage', `${formatNumber(studentResult.percentage)}%`],
                  ['Overall Grade', studentResult.grade],
                  [
                    'Rank',
                    data.exam.enable_student_ranking && studentResult.rank > 0
                      ? `#${studentResult.rank}`
                      : 'Not configured',
                  ],
                  [
                    'Attendance',
                    `${studentResult.attended_subject_count} / ${studentResult.subject_count}`,
                  ],
                ].map(([label, value]) => (
                  <div
                    key={label}
                    className="rounded-lg border border-default-200 bg-default-50 px-3 py-2"
                  >
                    <p className="text-xs text-default-500">{label}</p>
                    <p className="mt-1 font-semibold text-default-900">{value}</p>
                  </div>
                ))}
              </div>
            </section>

            <section className="card overflow-hidden">
              <div className="flex items-center gap-2 border-b border-default-200 px-5 py-4">
                <LuTrendingUp className="size-5 text-primary" />
                <h2 className="font-semibold text-default-900">Subject Performance</h2>
              </div>
              <div className="grid gap-3 p-5 sm:grid-cols-2 xl:grid-cols-5">
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4">
                  <div className="flex items-center gap-2 text-xs font-medium text-emerald-700">
                    <LuCircleCheck className="size-4" />
                    Strongest Subject
                  </div>
                  <p className="mt-2 font-semibold text-default-900">
                    {analysis.strongest?.name || 'No recorded marks'}
                  </p>
                  <p className="mt-1 text-sm text-emerald-700">
                    {analysis.strongest
                      ? `${formatNumber(analysis.strongest.percentage)}% score`
                      : '—'}
                  </p>
                </div>

                <div className="rounded-lg border border-amber-200 bg-amber-50 p-4">
                  <div className="flex items-center gap-2 text-xs font-medium text-amber-700">
                    <LuTriangleAlert className="size-4" />
                    Needs Improvement
                  </div>
                  <p className="mt-2 font-semibold text-default-900">
                    {analysis.needsImprovement?.name || 'No recorded marks'}
                  </p>
                  <p className="mt-1 text-sm text-amber-700">
                    {analysis.needsImprovement
                      ? `${formatNumber(analysis.needsImprovement.percentage)}% score`
                      : '—'}
                  </p>
                </div>

                <div className="rounded-lg border border-primary/20 bg-primary/5 p-4">
                  <p className="text-xs font-medium text-primary">Subject Pass Rate</p>
                  <p className="mt-2 text-xl font-semibold text-default-900">
                    {analysis.passedCount} / {analysis.evaluatedCount}
                  </p>
                  <p className="mt-1 text-sm text-default-500">
                    {analysis.evaluatedCount > 0
                      ? `${formatNumber((analysis.passedCount / analysis.evaluatedCount) * 100)}% passed`
                      : 'No subjects recorded'}
                  </p>
                </div>
                <div className="rounded-lg border border-rose-200 bg-rose-50 p-4">
                  <p className="text-xs font-medium text-rose-700">Failed Subjects</p>
                  <p className="mt-2 text-xl font-semibold text-default-900">
                    {analysis.failedCount}
                  </p>
                  <p className="mt-1 text-sm text-default-500">
                    {analysis.evaluatedCount} evaluated
                  </p>
                </div>
                <div className="rounded-lg border border-default-200 bg-default-50 p-4">
                  <p className="text-xs font-medium text-default-600">Absent / Not Recorded</p>
                  <p className="mt-2 text-xl font-semibold text-default-900">
                    {analysis.absentCount} / {analysis.pendingCount}
                  </p>
                  <p className="mt-1 text-sm text-default-500">Absent / pending subjects</p>
                </div>
              </div>

              <div className="border-t border-default-200 px-5 py-4">
                <p className="text-sm text-default-700">{analysis.summary}</p>
                {analysis.subjects.length > 0 ? (
                  <section className="mt-5 overflow-hidden rounded-lg border border-default-200">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-default-200 bg-default-50 px-4 py-3">
                      <h3 className="font-semibold text-default-900">Subject-wise Marks Details</h3>
                      <span className="text-xs text-default-500">
                        {analysis.subjects.length} subject
                        {analysis.subjects.length === 1 ? '' : 's'}
                      </span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-start text-sm">
                        <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                          <tr>
                            <th className="px-4 py-3">Subject</th>
                            <th className="px-4 py-3">Exam Date</th>
                            <th className="px-4 py-3">Maximum Marks</th>
                            <th className="px-4 py-3">Passing Marks</th>
                            <th className="px-4 py-3">Obtained Marks</th>
                            <th className="px-4 py-3">Score</th>
                            <th className="px-4 py-3">Grade</th>
                            <th className="px-4 py-3">Result</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-default-100 text-sm text-default-800">
                          {analysis.subjects.map(subject => {
                            const isAbsent = subject.status === 'absent';
                            const statusLabel =
                              subject.status === 'pass'
                                ? 'Pass'
                                : subject.status === 'fail'
                                  ? 'Fail'
                                  : isAbsent
                                    ? 'Absent'
                                    : 'Not recorded';
                            const statusClass =
                              subject.status === 'pass'
                                ? 'bg-emerald-50 text-emerald-700'
                                : subject.status === 'fail'
                                  ? 'bg-rose-50 text-rose-700'
                                  : isAbsent
                                    ? 'bg-amber-50 text-amber-700'
                                    : 'bg-default-100 text-default-600';

                            return (
                              <tr key={subject.id}>
                                <td className="px-4 py-3">
                                  <p className="font-medium text-default-900">{subject.name}</p>
                                  {subject.code && (
                                    <p className="mt-0.5 text-[13px] text-default-500">
                                      Code: {subject.code}
                                    </p>
                                  )}
                                </td>
                                <td className="px-4 py-3 text-default-600">
                                  {formatExamDate(subject.examDate)}
                                </td>
                                <td className="px-4 py-3">{formatNumber(subject.maximum)}</td>
                                <td className="px-4 py-3">{formatNumber(subject.passingMarks)}</td>
                                <td className="px-4 py-3 font-semibold text-default-900">
                                  {isAbsent
                                    ? 'Absent'
                                    : subject.obtained === null
                                      ? '—'
                                      : formatNumber(subject.obtained)}
                                </td>
                                <td className="px-4 py-3">
                                  {subject.percentage === null ? (
                                    <span className="text-default-400">—</span>
                                  ) : (
                                    <div className="min-w-24">
                                      <div className="mb-1 flex justify-between gap-2 text-xs">
                                        <span>{formatNumber(subject.percentage)}%</span>
                                        <span className="text-default-400">
                                          {formatNumber(subject.obtained ?? 0)} /{' '}
                                          {formatNumber(subject.maximum)}
                                        </span>
                                      </div>
                                      <div className="h-1.5 overflow-hidden rounded-full bg-default-100">
                                        <div
                                          className={`h-full rounded-full ${
                                            subject.status === 'pass'
                                              ? 'bg-emerald-500'
                                              : 'bg-rose-500'
                                          }`}
                                          style={{
                                            width: `${Math.min(100, Math.max(0, subject.percentage))}%`,
                                          }}
                                        />
                                      </div>
                                    </div>
                                  )}
                                </td>
                                <td className="px-4 py-3 font-semibold">{subject.grade || '—'}</td>
                                <td className="px-4 py-3">
                                  <span
                                    className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${statusClass}`}
                                  >
                                    {statusLabel}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </section>
                ) : (
                  <p className="mt-4 rounded-lg bg-default-50 px-4 py-3 text-sm text-default-500">
                    No subjects are configured for this exam.
                  </p>
                )}
              </div>
            </section>
          </>
        ) : data && !data.is_published ? (
          <section className="card p-8 text-center">
            <h2 className="font-semibold text-default-900">Results are not published yet</h2>
            <p className="mt-1 text-sm text-default-500">
              Publish the exam results before viewing student performance analysis.
            </p>
            <Link
              to={`/students/exams/${encodeURIComponent(examId || '')}/verify-results`}
              className="btn mt-4 inline-flex bg-primary text-white"
            >
              Go to Result Verification
            </Link>
          </section>
        ) : data ? (
          <section className="card p-8 text-center">
            <h2 className="font-semibold text-default-900">No eligible result found</h2>
            <p className="mt-1 text-sm text-default-500">
              This student is not included in the published results for this exam.
            </p>
          </section>
        ) : null}
      </main>
    </>
  );
};

export default StudentExamPerformanceAnalysis;
