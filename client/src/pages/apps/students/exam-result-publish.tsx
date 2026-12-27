import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  LuArrowLeft,
  LuCheck,

  LuDownload,
  LuGlobe,
  LuRefreshCw,
  LuTriangleAlert,
} from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import ExamCalculatedResultsTable from '@/components/ExamCalculatedResultsTable';
import { getExamResultVerification, publishExamGroupResults } from '@/store/studentStore';
import type { ExamResultVerificationData } from '@/interfaces/studentInterface';
import { showError, showSuccess } from '@/utils/swal';
import { downloadExamResultReports } from '@/utils/examResultExport';

const formatDateTime = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('en-IN');
};

const StudentExamResultPublish = () => {
  const { examId } = useParams<{ examId: string }>();
  const [data, setData] = useState<ExamResultVerificationData | null>(null);
  const [loading, setLoading] = useState(true);
  const [publishing, setPublishing] = useState(false);
  const [loadError, setLoadError] = useState('');

  const loadResults = useCallback(async () => {
    if (!examId) {
      setLoadError('Exam ID is missing.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError('');
    try {
      setData(await getExamResultVerification(examId));
    } catch (reason) {
      const message =
        reason instanceof Error ? reason.message : 'Unable to load calculated exam results.';
      setLoadError(message);
      void showError('Load Failed', message);
    } finally {
      setLoading(false);
    }
  }, [examId]);

  useEffect(() => {
    void loadResults();
  }, [loadResults]);

  const downloadReport = () => {
    if (!data || data.calculated_results.length === 0) return;
    try {
      const fileTitle = data.exam.title.replace(/[^a-z0-9_-]+/gi, '_').replace(/^_+|_+$/g, '');
      downloadExamResultReports([data], `${fileTitle || 'Exam'}_Results.xlsx`);
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Unable to download the report.';
      void showError('Download Failed', message);
    }
  };

  const handlePublish = async () => {
    if (
      !examId ||
      !data?.calculated_at ||
      !data.exam.result_publishing ||
      (data.exam.enable_student_ranking && !data.ranking_generated_at) ||
      data.is_published ||
      publishing
    ) {
      return;
    }
    setPublishing(true);
    try {
      const result = await publishExamGroupResults(examId);
      setData(current =>
        current
          ? {
              ...current,
              is_published: true,
              published_at: result.published_at,
              calculated_results: result.calculated_results,
            }
          : current
      );
      void showSuccess('Results Published', result.message);
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Unable to publish exam results.';
      setLoadError(message);
      void showError('Publish Failed', message);
      void loadResults();
    } finally {
      setPublishing(false);
    }
  };

  return (
    <>
      <PageMeta title={data ? `Publish Results | ${data.exam.title}` : 'Publish Results'} />
      <main className="space-y-5">
        <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div className="flex items-start gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <LuGlobe className="size-6" />
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void loadResults()}
              disabled={loading}
              className="btn border border-default-200 bg-white text-default-700 disabled:opacity-50"
            >
              <LuRefreshCw className="me-2 size-4" />
              Refresh
            </button>
            <Link to="/students/exams" className="btn border border-default-200 bg-white text-default-700">
              <LuArrowLeft className="me-2 size-4" />
              Back to Exams
            </Link>
          </div>
        </header>

        {loadError && (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {loadError}
          </p>
        )}

        {loading ? (
          <section className="card p-10 text-center text-sm text-default-500">
            Loading calculated results...
          </section>
        ) : data ? (
          <>
            <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {[
                ['Examination', data.exam.title],
                [
                  'Course / Batch',
                  `${data.exam.course_name || '—'}${data.exam.batch_name ? ` · ${data.exam.batch_name}` : ''}`,
                ],
                ['Students', String(data.calculated_results.length)],
                ['Status', data.is_published ? 'Published' : 'Not published'],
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
                Results calculated {formatDateTime(data.calculated_at)}.
                {data.ranking_generated_at
                  ? ` Ranking generated ${formatDateTime(data.ranking_generated_at)}.`
                  : ''}
                {data.is_published && data.published_at
                  ? ` Published ${formatDateTime(data.published_at)}.`
                  : ''}
              </p>
            )}

            {data.calculated_results.length > 0 ? (
              <>
                <ExamCalculatedResultsTable data={data} />
                {!data.ranking_generated_at && data.exam.enable_student_ranking && (
                  <section className="card flex flex-col items-start justify-between gap-3 p-5 sm:flex-row sm:items-center">
                    <p className="text-sm text-amber-700">
                      Generate the ranking before publishing these results.
                    </p>
                    {examId && (
                      <Link
                        to={`/students/exams/${encodeURIComponent(examId)}/results-publish`}
                        className="btn border border-primary bg-white text-primary"
                      >
                        Generate Ranking
                      </Link>
                    )}
                  </section>
                )}
                {!data.exam.result_publishing && (
                  <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                    Result publishing is disabled in this exam configuration.
                  </p>
                )}
                <section className="card flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
                  <div>
                    <h2 className="font-semibold text-default-900">Publish Exam Results</h2>
                    <p className="mt-1 text-sm text-default-600">
                      {data.calculated_results.length} students are included. Rankings are based on{' '}
                      {data.exam.calculate_percentage ? 'overall percentage' : 'total marks'}.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={downloadReport}
                      className="btn inline-flex shrink-0 items-center justify-center border border-default-200 bg-white text-default-700"
                    >
                      <LuDownload className="me-2 size-4" />
                      Download Report
                    </button>
                    <button
                      type="button"
                      onClick={() => void handlePublish()}
                      disabled={
                        publishing ||
                        data.is_published ||
                        !data.exam.result_publishing ||
                        !data.calculated_at ||
                        (data.exam.enable_student_ranking && !data.ranking_generated_at)
                      }
                      className="btn inline-flex shrink-0 items-center justify-center bg-primary text-white disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <LuGlobe className="me-2 size-4" />
                      {data.is_published ? 'Results Published' : publishing ? 'Publishing...' : 'Publish Results'}
                    </button>
                  </div>
                </section>
              </>
            ) : (
              <section className="card flex flex-col items-center gap-3 p-10 text-center">
                <LuTriangleAlert className="size-8 text-amber-600" />
                <div>
                  <h2 className="font-semibold text-default-900">Results are not calculated yet</h2>
                  <p className="mt-1 text-sm text-default-500">
                    Review and verify each subject before calculating student results.
                  </p>
                </div>
                {examId && (
                  <Link
                    to={`/students/exams/${encodeURIComponent(examId)}/verify-results`}
                    className="btn bg-primary text-white"
                  >
                    Open Marks Review
                  </Link>
                )}
              </section>
            )}
          </>
        ) : null}
      </main>
    </>
  );
};

export default StudentExamResultPublish;
