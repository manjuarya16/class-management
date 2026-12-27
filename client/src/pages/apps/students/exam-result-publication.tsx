import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  LuArrowLeft,
  LuCheck,

  LuGlobe,
  LuRefreshCw,
  LuTriangleAlert,
} from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import ExamCalculatedResultsTable from '@/components/ExamCalculatedResultsTable';
import { generateExamGroupRanking, getExamResultVerification } from '@/store/studentStore';
import type { ExamResultVerificationData } from '@/interfaces/studentInterface';
import { showError, showSuccess } from '@/utils/swal';

const formatDateTime = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('en-IN');
};

const StudentExamResultPublication = () => {
  const { examId } = useParams<{ examId: string }>();
  const [data, setData] = useState<ExamResultVerificationData | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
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

  const handleGenerateRanking = async () => {
    if (
      !examId ||
      !data?.calculated_at ||
      !data.exam.enable_student_ranking ||
      data.ranking_generated_at ||
      data.is_published ||
      generating
    ) {
      return;
    }
    setGenerating(true);
    try {
      const result = await generateExamGroupRanking(examId);
      void showSuccess('Ranking Generated', result.message);
      await loadResults();
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Unable to generate exam rankings.';
      setLoadError(message);
      void showError('Ranking Generation Failed', message);
      void loadResults();
    } finally {
      setGenerating(false);
    }
  };

  return (
    <>
      <PageMeta title={data ? `Generate Ranking | ${data.exam.title}` : 'Generate Ranking'} />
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
            <Link
              to="/students/exams"
              className="btn border border-default-200 bg-white text-default-700"
            >
              <LuArrowLeft className="me-2 size-4" />
              Back to Exams
            </Link>
          </div>
        </header>

        {loadError && (
          <p
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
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
                ['Ranking', data.ranking_generated_at ? 'Generated' : 'Not generated'],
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
              </p>
            )}

            {data.calculated_results.length > 0 ? (
              <>
                <ExamCalculatedResultsTable data={data} />

                <section className="card overflow-hidden">
                  <div className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
                    <div>
                      <div className="flex items-center gap-2">
                        <LuGlobe className="size-5 text-primary" />
                        <h2 className="font-semibold text-default-900">Ranking Generation</h2>
                      </div>
                      <p className="mt-1 text-sm text-default-600">
                        {data.student_count} eligible students are included. Rankings use{' '}
                        {data.exam.calculate_percentage ? 'overall percentage' : 'total marks'}
                        .
                      </p>
                      {!data.exam.enable_student_ranking && (
                        <p className="mt-2 text-sm text-amber-700">
                          Student ranking is disabled in this exam configuration.
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleGenerateRanking()}
                      disabled={
                        generating ||
                        data.ranking_generated_at !== null ||
                        data.is_published ||
                        !data.exam.enable_student_ranking ||
                        !data.calculated_at ||
                        !data.is_complete ||
                        data.subjects.some(subject => !subject.result_verified)
                      }
                      className="btn inline-flex shrink-0 items-center justify-center bg-primary text-white disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <LuGlobe className="me-2 size-4" />
                      {generating ? 'Generating...' : 'Generate Ranking'}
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
                    Review and verify each subject before calculating the student results.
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

export default StudentExamResultPublication;
