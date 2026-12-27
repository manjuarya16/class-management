import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  LuArrowLeft,
  LuCheck,


  LuDownload,
  LuRefreshCw,
  LuTriangleAlert,
} from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import { getExamResultVerification, getStudentExams, publishExamGroupResults, unpublishExamGroupResults } from '@/store/studentStore';
import type { ExamResultVerificationData, StudentExamSchedule } from '@/interfaces/studentInterface';
import { downloadExamResultReports } from '@/utils/examResultExport';
import { showConfirm, showError, showSuccess } from '@/utils/swal';

const getExamGroupKey = (exam: StudentExamSchedule) =>
  JSON.stringify(
    exam.branch_ids?.length
      ? [
          exam.title,
          exam.course_id || '',
          exam.batch_id || '',
          exam.exam_type_id || '',
          exam.academic_year || '',
          [...exam.branch_ids].sort(),
        ]
      : [
    exam.title,
    exam.course_id || '',
    exam.batch_id || '',
    exam.exam_type_id || '',
    exam.academic_year || '',
      ],
  );

const ResultProcessingPublication = () => {
  const [exams, setExams] = useState<StudentExamSchedule[]>([]);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [updatingPublicationId, setUpdatingPublicationId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  const loadExams = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setExams((await getStudentExams()).filter(exam => exam.status !== 'draft'));
    } catch (reason) {
      const message =
        reason instanceof Error ? reason.message : 'Unable to load examination results.';
      setError(message);
      void showError('Load Failed', message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadExams();
  }, [loadExams]);

  const examGroups = useMemo(() => {
    const unique = new Map<string, StudentExamSchedule>();
    exams.forEach(exam => {
      const key = getExamGroupKey(exam);
      if (!unique.has(key)) unique.set(key, exam);
    });
    return [...unique.values()];
  }, [exams]);

  const filteredExams = useMemo(() => {
    const term = search.trim().toLowerCase();
    return examGroups.filter(exam =>
      !term ||
      [exam.title, exam.course_name, exam.batch_name, exam.exam_category_name]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(term)
    );
  }, [examGroups, search]);

  const handleDownloadAll = async () => {
    const examsWithResults = examGroups.filter(exam => exam.workflow_results_calculated);
    if (downloading || examsWithResults.length === 0) return;
    setDownloading(true);
    setError('');
    try {
      const reports: ExamResultVerificationData[] = [];
      for (let index = 0; index < examsWithResults.length; index += 4) {
        const batch = await Promise.all(
          examsWithResults.slice(index, index + 4).map(exam => getExamResultVerification(exam.id))
        );
        reports.push(...batch);
      }
      downloadExamResultReports(reports, 'All_Exam_Results.xlsx');
      const reportCount = reports.filter(report => report.calculated_results.length > 0).length;
      void showSuccess(
        'Report Downloaded',
        `Downloaded complete results for ${reportCount} examination${reportCount === 1 ? '' : 's'}.`
      );
    } catch (reason) {
      const message =
        reason instanceof Error ? reason.message : 'Unable to download all examination results.';
      setError(message);
      void showError('Download Failed', message);
    } finally {
      setDownloading(false);
    }
  };

  const handlePublish = async (exam: StudentExamSchedule) => {
    setUpdatingPublicationId(exam.id);
    setError('');
    try {
      const result = await publishExamGroupResults(exam.id);
      setExams(current =>
        current.map(item =>
          item.id === exam.id ? { ...item, workflow_results_published: true } : item
        )
      );
      void showSuccess('Results Published', result.message);
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Unable to publish results.';
      setError(message);
      void showError('Publish Failed', message);
    } finally {
      setUpdatingPublicationId(null);
    }
  };

  const handleUnpublish = async (exam: StudentExamSchedule) => {
    const confirmed = await showConfirm(
      'Unpublish exam results?',
      `${exam.title} will no longer be marked as published. Calculated marks and rankings will be retained.`,
      'Non-Publish Results'
    );
    if (!confirmed) return;

    setUpdatingPublicationId(exam.id);
    setError('');
    try {
      const result = await unpublishExamGroupResults(exam.id);
      setExams(current =>
        current.map(item =>
          item.id === exam.id ? { ...item, workflow_results_published: false } : item
        )
      );
      void showSuccess('Results Unpublished', result.message);
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Unable to unpublish results.';
      setError(message);
      void showError('Unpublish Failed', message);
    } finally {
      setUpdatingPublicationId(null);
    }
  };

  return (
    <>
      <PageMeta title="Publish Result / Non-Publish Result All | Examination" />
      <main className="space-y-5">
        <div className="flex flex-col justify-end gap-4 sm:flex-row sm:items-start">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void loadExams()}
              disabled={loading}
              className="btn border border-default-200 bg-white text-default-700 disabled:opacity-50"
            >
              <LuRefreshCw className="me-2 size-4" />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => void handleDownloadAll()}
              disabled={
                loading ||
                downloading ||
                !examGroups.some(exam => exam.workflow_results_calculated)
              }
              className="btn border border-default-200 bg-white text-default-700 disabled:opacity-50"
            >
              <LuDownload className="me-2 size-4" />
              {downloading ? 'Preparing Download...' : 'Download All Details'}
            </button>
            <Link
              to="/students/exams"
              className="btn border border-default-200 bg-white text-default-700"
            >
              <LuArrowLeft className="me-2 size-4" />
              Back to Exams
            </Link>
          </div>
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {error}
          </p>
        )}

        <section className="card p-4">
          <label className="block max-w-md text-sm font-medium text-default-700">
            Search Examination
            <input
              type="search"
              className="form-input mt-1.5 w-full"
              value={search}
              onChange={event => setSearch(event.target.value)}
              placeholder="Search exam, course or batch"
            />
          </label>
        </section>

        <section className="card overflow-hidden">
          <div className="border-b border-default-200 px-4 py-3">
            <h2 className="font-semibold text-default-900">Examination Results</h2>
            <p className="mt-1 text-xs text-default-500">
              Includes both published and non-published calculated results.
            </p>
          </div>
          {loading ? (
            <p className="p-10 text-center text-sm text-default-500">Loading examinations...</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-start text-sm">
                <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                  <tr>
                    <th className="px-4 py-3">Examination</th>
                    <th className="px-4 py-3">Course / Batch</th>
                    <th className="px-4 py-3">Exam Status</th>
                    <th className="px-4 py-3">Results</th>
                    <th className="px-4 py-3">Publication</th>
                    <th className="px-4 py-3 text-end">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-default-100 text-sm text-default-800">
                  {filteredExams.map(exam => {
                    const isPublished = Boolean(exam.workflow_results_published);
                    const canPublish =
                      Boolean(exam.workflow_results_calculated) &&
                      Boolean(exam.result_publishing) &&
                      (!exam.enable_student_ranking || Boolean(exam.workflow_ranking_generated));
                    const isUpdating = updatingPublicationId === exam.id;

                    return (
                      <Fragment key={exam.id}>
                        <tr>
                          <td className="px-4 py-3">
                            <span className="font-medium text-default-900">{exam.title}</span>
                            <span className="block text-[13px] text-default-500">
                              {[exam.exam_category_name, exam.academic_year]
                                .filter(Boolean)
                                .join(' · ') || 'Examination'}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            {exam.course_name || '—'}
                            {exam.batch_name ? ` · ${exam.batch_name}` : ' · All batches'}
                          </td>
                          <td className="px-4 py-3">
                            <span className="rounded-full bg-default-100 px-2 py-1 text-xs font-medium">
                              {exam.exam_status || exam.status || 'Active'}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            {exam.workflow_results_calculated ? (
                              <span className="inline-flex items-center gap-1 text-emerald-700">
                                <LuCheck className="size-3.5" />Calculated
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-amber-700">
                                <LuTriangleAlert className="size-3.5" />Not calculated
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`font-medium ${
                                isPublished ? 'text-emerald-700' : 'text-amber-700'
                              }`}
                            >
                              {isPublished ? 'Published' : 'Not published'}
                            </span>
                            <span className="block text-[13px] text-default-500">
                              {exam.result_publishing
                                ? 'Publishing enabled'
                                : 'Publishing disabled in settings'}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap justify-end gap-2">
                              {exam.workflow_results_calculated ? (
                                <Link
                                  to={`/students/exams/result-processing/${encodeURIComponent(exam.id)}`}
                                  className="btn btn-sm border border-default-200 bg-white text-default-700"
                                >
                                  View Details
                                </Link>
                              ) : (
                                <button
                                  type="button"
                                  disabled
                                  className="btn btn-sm border border-default-200 bg-white text-default-400"
                                  title="Calculate results before viewing details"
                                >
                                  View Details
                                </button>
                              )}
                              {isPublished ? (
                                <button
                                  type="button"
                                  onClick={() => void handleUnpublish(exam)}
                                  disabled={isUpdating}
                                  className="btn btn-sm border border-amber-300 bg-amber-50 text-amber-800 disabled:opacity-50"
                                >
                                  {isUpdating ? 'Updating...' : 'Non-Publish'}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => void handlePublish(exam)}
                                  disabled={!canPublish || isUpdating}
                                  title={
                                    !exam.workflow_results_calculated
                                      ? 'Calculate results first'
                                      : !exam.result_publishing
                                        ? 'Enable result publishing in exam configuration'
                                        : exam.enable_student_ranking &&
                                            !exam.workflow_ranking_generated
                                          ? 'Generate ranking first'
                                          : undefined
                                  }
                                  className="btn btn-sm bg-primary text-white disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  {isUpdating ? 'Publishing...' : 'Publish'}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>

                      </Fragment>
                    );
                  })}
                  {filteredExams.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-default-500">
                        No examinations found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </>
  );
};

export default ResultProcessingPublication;
