import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  LuArrowLeft,
  LuAward,
  LuCheck,


  LuRefreshCw,
  LuTriangleAlert,
} from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import { calculateExamGroupResults, getExamResultVerification, saveExamSubjectVerification } from '@/store/studentStore';
import type { ExamResultVerificationData } from '@/interfaces/studentInterface';
import { showError, showSuccess } from '@/utils/swal';

const formatExamDate = (value: string | null) => {
  if (!value) return 'Not scheduled';
  const [year, month, day] = value.slice(0, 10).split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('en-IN');
};

const formatNumber = (value: number | string, maximumFractionDigits = 2) =>
  new Intl.NumberFormat('en-IN', { maximumFractionDigits }).format(Number(value) || 0);

const formatDateTime = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('en-IN');
};

const StudentExamResultVerification = () => {
  const { examId } = useParams<{ examId: string }>();
  const [data, setData] = useState<ExamResultVerificationData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [verifiedSubjectIds, setVerifiedSubjectIds] = useState<string[]>([]);
  const [savingVerification, setSavingVerification] = useState(false);
  const [calculating, setCalculating] = useState(false);

  const loadReview = useCallback(async () => {
    if (!examId) {
      setLoadError('Exam ID is missing.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError('');
    try {
      const result = await getExamResultVerification(examId);
      setData(result);
      setVerifiedSubjectIds(
        result.subjects.filter(subject => subject.result_verified).map(subject => subject.id)
      );
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Unable to load exam verification.';
      setLoadError(message);
      void showError('Load Failed', message);
    } finally {
      setLoading(false);
    }
  }, [examId]);

  useEffect(() => {
    void loadReview();
  }, [loadReview]);

  const completedSubjectCount = useMemo(
    () => data?.subjects.filter(subject => subject.pending_count === 0).length || 0,
    [data?.subjects]
  );
  const allSubjectsVerified =
    data !== null &&
    data.subjects.length > 0 &&
    data.subjects.every(subject => verifiedSubjectIds.includes(subject.id));
  const canCalculate = Boolean(
    data?.is_complete && allSubjectsVerified && !calculating && !savingVerification
  );

  const toggleVerified = async (subjectId: string) => {
    if (!examId || savingVerification || calculating) return;
    const wasVerified = verifiedSubjectIds.includes(subjectId);
    const nextVerified = !wasVerified;
    setVerifiedSubjectIds(current =>
      nextVerified
        ? [...current, subjectId]
        : current.filter(id => id !== subjectId)
    );
    setSavingVerification(true);
    setLoadError('');
    try {
      await saveExamSubjectVerification(examId, subjectId, nextVerified);
    } catch (reason) {
      setVerifiedSubjectIds(current =>
        wasVerified
          ? current.includes(subjectId)
            ? current
            : [...current, subjectId]
          : current.filter(id => id !== subjectId)
      );
      const message =
        reason instanceof Error ? reason.message : 'Unable to save subject verification.';
      setLoadError(message);
      void showError('Verification Save Failed', message);
    } finally {
      setSavingVerification(false);
    }
  };

  const handleCalculate = async () => {
    if (!examId || !canCalculate) return;
    setCalculating(true);
    try {
      const result = await calculateExamGroupResults(examId, verifiedSubjectIds);
      setData(current =>
        current
          ? {
              ...current,
              calculated_at: result.calculated_at,
              is_published: false,
              published_at: null,
              calculated_results: result.calculated_results,
            }
          : current
      );
      void showSuccess('Results Calculated', result.message);
    } catch (reason) {
      const message =
        reason instanceof Error ? reason.message : 'Unable to calculate exam results.';
      setLoadError(message);
      void showError('Calculation Failed', message);
      void loadReview();
    } finally {
      setCalculating(false);
    }
  };

  return (
    <>
      <PageMeta title={data ? `Marks Review | ${data.exam.title}` : 'Marks Review'} />
      <main className="space-y-5">
        <div className="flex flex-col justify-end gap-4 sm:flex-row sm:items-start">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void loadReview()}
              disabled={loading || savingVerification}
              className="btn border border-default-200 bg-white text-default-700 disabled:opacity-50"
            >
              <LuRefreshCw className="me-2 size-4" />Refresh
            </button>
            <Link to="/students/exams" className="btn border border-default-200 bg-white text-default-700">
              <LuArrowLeft className="me-2 size-4" />Back to Exams
            </Link>
          </div>
        </div>

        {loadError && (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {loadError}
          </p>
        )}

        {loading ? (
          <section className="card p-10 text-center text-sm text-default-500">
            Loading exam marks and attendance...
          </section>
        ) : data ? (
          <>
            <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {[
                ['Examination', data.exam.title],
                ['Course / Batch', `${data.exam.course_name || '—'}${data.exam.batch_name ? ` · ${data.exam.batch_name}` : ''}`],
                ['Subjects Verified', `${verifiedSubjectIds.length} / ${data.subjects.length}`],
                ['Eligible Students', String(data.student_count)],
              ].map(([label, value]) => (
                <article key={label} className="card p-4">
                  <p className="text-xs text-default-500">{label}</p>
                  <p className="mt-1 font-semibold text-default-900">{value}</p>
                </article>
              ))}
            </section>

            {data.calculated_at && (
              <p className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
                <LuCheck className="size-4 shrink-0" />
                Results last calculated {formatDateTime(data.calculated_at)}. Editing any subject marks
                or attendance will clear this calculation.
              </p>
            )}

            <section className="card overflow-hidden">
              <div className="flex flex-col justify-between gap-3 border-b border-default-200 p-4 sm:flex-row sm:items-center">
                <div>
                  <h2 className="font-semibold text-default-900">Subject Marks &amp; Attendance Verification</h2>
                  <p className="mt-1 text-xs text-default-500">
                    Every enrolled student needs a mark or an absent record for each subject.
                  </p>
                </div>
                <span className="text-xs text-default-500">
                  {completedSubjectCount} of {data.subjects.length} subjects have complete records
                </span>
              </div>

              {data.subjects.length === 0 ? (
                <p className="px-4 py-10 text-center text-sm text-default-500">
                  No subject schedules were found for this exam.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-start text-sm">
                    <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                      <tr>
                        <th className="px-4 py-3">Subject</th>
                        <th className="px-4 py-3">Exam Date</th>
                        <th className="px-4 py-3">Marks Entered</th>
                        <th className="px-4 py-3">Absent</th>
                        <th className="px-4 py-3">Attendance Accounted</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Verify</th>
                        <th className="px-4 py-3">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-default-100 text-sm text-default-800">
                      {data.subjects.map(subject => {
                        const complete = subject.pending_count === 0;
                        const verified = verifiedSubjectIds.includes(subject.id);
                        return (
                          <tr key={subject.id}>
                            <td className="px-4 py-3">
                              <span className="font-medium text-default-900">{subject.subject_name}</span>
                              <span className="block text-[13px] text-default-500">
                                {subject.subject_code || 'No subject code'} · Max {formatNumber(subject.max_marks)}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3">{formatExamDate(subject.exam_date)}</td>
                            <td className="px-4 py-3">
                              {subject.marks_count} / {data.student_count}
                            </td>
                            <td className="px-4 py-3">{subject.absent_count}</td>
                            <td className="px-4 py-3">
                              {subject.result_count} / {data.student_count}
                            </td>
                            <td className="px-4 py-3">
                              {complete ? (
                                <span className="rounded-full bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700">
                                  Complete
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-1 text-xs font-medium text-amber-700">
                                  <LuTriangleAlert className="size-3.5" />
                                  {subject.pending_count} pending
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <label className="inline-flex items-center gap-2 text-xs text-default-700">
                                <input
                                  type="checkbox"
                                  checked={verified}
                                  disabled={!complete || calculating || savingVerification}
                                  onChange={() => void toggleVerified(subject.id)}
                                  aria-label={`Verify marks and attendance for ${subject.subject_name}`}
                                />
                                Reviewed
                              </label>
                            </td>
                            <td className="px-4 py-3">
                              <Link
                                to={`/students/exams/${encodeURIComponent(subject.id)}/marks`}
                                className="text-xs font-medium text-primary hover:underline"
                              >
                                Review marks
                              </Link>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="flex flex-col justify-between gap-3 border-t border-default-200 p-4 sm:flex-row sm:items-center">
                <p className="text-[13px] text-default-500">
                  Attendance is accounted for when a student has a saved present mark or an absent record.
                </p>
                <button
                  type="button"
                  onClick={() => void handleCalculate()}
                  disabled={!canCalculate}
                  className="btn inline-flex items-center justify-center bg-primary text-white disabled:cursor-not-allowed disabled:opacity-50"
                  title={
                    !data.is_complete
                      ? 'Complete marks and attendance for every subject first'
                      : !allSubjectsVerified
                        ? 'Review and verify every subject first'
                        : undefined
                  }
                >
                  <LuAward className="me-2 size-4" />
                  {calculating ? 'Calculating...' : 'Verify & Calculate Results'}
                </button>
              </div>
            </section>

            {data.calculated_at && data.calculated_results.length > 0 && examId && (
              <div className="flex justify-end">
                <Link
                  to={`/students/exams/${encodeURIComponent(examId)}/results-publish`}
                  className="btn border border-primary/30 bg-white text-primary hover:bg-primary/5"
                >
                  View Results &amp; Publish
                </Link>
              </div>
            )}
          </>
        ) : null}
      </main>
    </>
  );
};

export default StudentExamResultVerification;
