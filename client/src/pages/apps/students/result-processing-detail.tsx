import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { LuArrowLeft, LuDownload, LuRefreshCw } from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import ExamCalculatedResultsTable from '@/components/ExamCalculatedResultsTable';
import { getExamResultVerification } from '@/store/studentStore';
import type { ExamResultVerificationData } from '@/interfaces/studentInterface';
import { downloadExamResultReports } from '@/utils/examResultExport';

const ResultProcessingDetail = () => {
  const { examId = '' } = useParams();
  const [report, setReport] = useState<ExamResultVerificationData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setError('');
    getExamResultVerification(examId)
      .then(data => {
        if (active) setReport(data);
      })
      .catch(reason => {
        if (active) {
          setError(reason instanceof Error ? reason.message : 'Unable to load examination results.');
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [examId]);

  const downloadDetails = () => {
    if (!report) return;
    const title = [report.exam.title, report.exam.batch_name].filter(Boolean).join('_');
    const fileTitle = title.replace(/[^a-z0-9_-]+/gi, '_').replace(/^_+|_+$/g, '');
    downloadExamResultReports([report], `${fileTitle || 'Exam'}_Results.xlsx`);
  };

  return (
    <>
      <PageMeta title="Exam Result Details | Examinations & Results" />
      <main className="space-y-5">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            <Link to="/students/exams/result-processing" className="btn border border-default-200 bg-white text-default-700">
              <LuArrowLeft className="me-1.5 size-4" />Back to Results
            </Link>
            {report && <button type="button" onClick={downloadDetails} className="btn bg-primary text-white"><LuDownload className="me-1.5 size-4" />Download Details</button>}
          </div>
        </header>

        {isLoading ? (
          <section className="card flex min-h-48 items-center justify-center gap-2 p-6 text-sm text-default-500">
            <LuRefreshCw className="size-4 animate-spin" />Loading result details...
          </section>
        ) : error ? (
          <section className="card p-6 text-sm text-red-700">{error}</section>
        ) : report ? (
          <>
            <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <div className="card p-4"><p className="text-xs text-default-500">Course / Batch</p><p className="mt-1 font-semibold text-default-900">{[report.exam.course_name, report.exam.batch_name].filter(Boolean).join(' / ') || 'All batches'}</p></div>
              <div className="card p-4"><p className="text-xs text-default-500">Academic Year</p><p className="mt-1 font-semibold text-default-900">{report.exam.academic_year || '—'}</p></div>
              <div className="card p-4"><p className="text-xs text-default-500">Students / Subjects</p><p className="mt-1 font-semibold text-default-900">{report.calculated_results.length} students · {report.subjects.length} subjects</p></div>
              <div className="card p-4"><p className="text-xs text-default-500">Publication</p><p className={`mt-1 font-semibold ${report.is_published ? 'text-emerald-700' : 'text-amber-700'}`}>{report.is_published ? 'Published' : 'Not published'}</p></div>
            </section>

            <section className="card overflow-hidden">
              <div className="border-b border-default-200 px-4 py-3">
                <h2 className="font-semibold text-default-900">Calculated Results</h2>
                <p className="mt-0.5 text-xs text-default-500">
                  {report.calculated_at ? `Calculated ${new Date(report.calculated_at).toLocaleString()}` : 'Calculated student marks and rankings.'}
                </p>
              </div>
              {report.calculated_results.length ? (
                <div className="p-4"><ExamCalculatedResultsTable data={report} /></div>
              ) : (
                <p className="p-10 text-center text-sm text-default-500">No calculated result details are available for this exam.</p>
              )}
            </section>
          </>
        ) : null}
      </main>
    </>
  );
};

export default ResultProcessingDetail;
