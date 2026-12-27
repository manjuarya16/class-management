import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Download, FileText } from 'lucide-react';
import StudentPortalPage from '@/pages/auth/student-portal/StudentPortalPage';
import { getStudentExamSchedules, getStudentPublishedResults } from '@/store/studentStore';
import type {
  StudentPortalExamSchedule as StudentExamSchedule,
  StudentPublishedExamResult,
} from '@/interfaces/studentInterface';
import { downloadReportCard } from './reportCard';

const formatNumber = (value: number | string | null) =>
  value === null
    ? '—'
    : new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(Number(value) || 0);

const formatDate = (value: string | null) => {
  if (!value) return '—';
  const date = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' }).format(date);
};

const StudentMarksResultDetail = () => {
  const { examId = '' } = useParams<{ examId: string }>();
  const [results, setResults] = useState<StudentPublishedExamResult[]>([]);
  const [schedules, setSchedules] = useState<StudentExamSchedule[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([getStudentPublishedResults(), getStudentExamSchedules()])
      .then(([publishedResults, examSchedules]) => {
        if (!active) return;
        setResults(publishedResults);
        setSchedules(examSchedules);
      })
      .catch(reason => {
        if (active) {
          setError(
            reason instanceof Error ? reason.message : 'Unable to load examination result.'
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const result = results.find(item => item.exam_id === examId) || null;
  const pendingExam = schedules.find(schedule => schedule.id === examId) || null;

  return (
    <StudentPortalPage
      title="Result Details"
      description="View your published marks and subject-wise result."
    >
      {student => (
        <div className="space-y-5">
          <Link
            to="/student/marks-results"
            className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline"
          >
            <ArrowLeft className="size-4" />
            Back to Marks and Results
          </Link>

          {loading ? (
            <div className="card p-5 text-sm text-default-500">Loading result details...</div>
          ) : error ? (
            <div className="card p-5 text-sm text-red-600" role="alert">
              {error}
            </div>
          ) : result ? (
            <>
              <section className="card flex flex-wrap items-start justify-between gap-4 p-5">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-default-500">
                    {result.exam_category_name || 'Examination'}
                    {result.academic_year ? ` · ${result.academic_year}` : ''}
                  </p>
                  <h1 className="mt-1 text-xl font-semibold text-default-900">
                    {result.exam_title}
                  </h1>
                  <p className="mt-1 text-sm text-default-500">
                    {[result.course_name, result.batch_name].filter(Boolean).join(' · ') ||
                      'Course details unavailable'}
                  </p>
                  <p className="mt-1 text-sm text-default-500">
                    Examination date: {formatDate(result.exam_date)}
                    <span className="mx-2">·</span>
                    Published: {formatDate(result.published_at)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${
                      result.result_status === 'pass'
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-rose-50 text-rose-700'
                    }`}
                  >
                    {result.result_status === 'pass' ? 'Pass' : 'Fail'}
                  </span>
                  <button
                    type="button"
                    onClick={() => downloadReportCard(result, student)}
                    className="btn inline-flex items-center gap-2 bg-primary text-white"
                  >
                    <Download className="size-4" />
                    Download Report Card
                  </button>
                </div>
              </section>

              <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                {[
                  ['Total Marks', `${formatNumber(result.total_marks)} / ${formatNumber(result.max_marks)}`],
                  ['Percentage', `${formatNumber(result.percentage)}%`],
                  ['Grade', result.grade || '—'],
                  ['Rank', result.rank > 0 ? `#${result.rank}` : 'Not ranked'],
                  ['Subjects Attended', `${result.attended_subject_count} / ${result.subject_count}`],
                ].map(([label, value]) => (
                  <article key={label} className="card p-4">
                    <p className="text-xs text-default-500">{label}</p>
                    <p className="mt-1 font-semibold text-default-900">{value}</p>
                  </article>
                ))}
              </section>

              <section className="card overflow-hidden">
                <div className="border-b border-default-200 px-4 py-3 sm:px-5">
                  <h2 className="font-semibold text-default-900">Subject-wise Marks</h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] text-left text-sm">
                    <thead className="bg-default-50 text-xs font-semibold text-default-600">
                      <tr>
                        <th className="px-4 py-3">Subject</th>
                        <th className="px-4 py-3">Exam Date</th>
                        <th className="px-4 py-3">Marks</th>
                        <th className="px-4 py-3">Grade</th>
                        <th className="px-4 py-3">Result</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-default-100">
                      {result.subject_results.map(subject => (
                        <tr key={subject.exam_id}>
                          <td className="px-4 py-3 font-medium text-default-900">
                            {subject.subject_name}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-default-600">
                            {formatDate(subject.exam_date)}
                          </td>
                          <td className="px-4 py-3">
                            {subject.obtained_marks === null
                              ? `Absent / ${formatNumber(subject.max_marks)}`
                              : `${formatNumber(subject.obtained_marks)} / ${formatNumber(subject.max_marks)}`}
                          </td>
                          <td className="px-4 py-3">{subject.grade || '—'}</td>
                          <td className="px-4 py-3 capitalize">
                            {subject.result_status || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          ) : pendingExam ? (
            <section className="card p-6">
              <div className="flex items-start gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                  <FileText className="size-5" />
                </span>
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-default-500">
                    {pendingExam.exam_category_name || 'Examination'}
                    {pendingExam.academic_year ? ` · ${pendingExam.academic_year}` : ''}
                  </p>
                  <h1 className="mt-1 text-lg font-semibold text-default-900">
                    {pendingExam.title}
                  </h1>
                  <p className="mt-1 text-sm text-default-500">
                    {[pendingExam.course_name, pendingExam.batch_name]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
                    Your result for this examination has not been published yet. Please check
                    again later.
                  </p>
                </div>
              </div>
            </section>
          ) : (
            <div className="card p-8 text-center">
              <FileText className="mx-auto size-9 text-default-300" />
              <h1 className="mt-3 font-semibold text-default-900">Result not found</h1>
              <p className="mt-1 text-sm text-default-500">
                This result is unavailable or does not belong to your student account.
              </p>
            </div>
          )}
        </div>
      )}
    </StudentPortalPage>
  );
};

export default StudentMarksResultDetail;
