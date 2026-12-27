import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  LuArrowLeft,


  LuDownload,
  LuPrinter,
  LuRefreshCw,
  LuTrendingUp,
  LuTriangleAlert,
  LuUsers,
} from 'react-icons/lu';
import { jsPDF } from 'jspdf';
import PageMeta from '@/components/PageMeta';
import { SearchableSelect } from '@/components/SearchableSelect';
import { getExamResultVerification, getStudentExams } from '@/store/studentStore';
import type { ExamResultVerificationData, StudentExamSchedule } from '@/interfaces/studentInterface';
import { showError } from '@/utils/swal';

const formatNumber = (value: number, maximumFractionDigits = 2) =>
  new Intl.NumberFormat('en-IN', { maximumFractionDigits }).format(Number(value) || 0);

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

const SubjectWisePerformanceReports = () => {
  const [exams, setExams] = useState<StudentExamSchedule[]>([]);
  const [selectedExamId, setSelectedExamId] = useState('');
  const [data, setData] = useState<ExamResultVerificationData | null>(null);
  const [loadingExams, setLoadingExams] = useState(true);
  const [loadingReport, setLoadingReport] = useState(false);
  const [error, setError] = useState('');

  const examOptions = useMemo(() => {
    const groups = new Map<string, StudentExamSchedule>();
    exams
      .filter(exam => exam.status !== 'draft')
      .forEach(exam => {
        const key = getExamGroupKey(exam);
        if (!groups.has(key)) groups.set(key, exam);
      });
    return [...groups.values()];
  }, [exams]);

  const loadExams = async () => {
    setLoadingExams(true);
    setError('');
    try {
      const result = await getStudentExams();
      setExams(result);
      const options = new Map<string, StudentExamSchedule>();
      result
        .filter(exam => exam.status !== 'draft')
        .forEach(exam => {
          const key = getExamGroupKey(exam);
          if (!options.has(key)) options.set(key, exam);
        });
      setSelectedExamId(current =>
        current && [...options.values()].some(exam => exam.id === current)
          ? current
          : [...options.values()][0]?.id || ''
      );
    } catch (reason) {
      const message =
        reason instanceof Error ? reason.message : 'Unable to load subject-wise reports.';
      setError(message);
      void showError('Load Failed', message);
    } finally {
      setLoadingExams(false);
    }
  };

  useEffect(() => {
    void loadExams();
  }, []);

  useEffect(() => {
    if (!selectedExamId) {
      setData(null);
      return;
    }
    let active = true;
    setLoadingReport(true);
    setError('');
    getExamResultVerification(selectedExamId)
      .then(result => {
        if (active) setData(result);
      })
      .catch(reason => {
        if (!active) return;
        const message =
          reason instanceof Error ? reason.message : 'Unable to load subject-wise performance.';
        setError(message);
        void showError('Report Failed', message);
      })
      .finally(() => {
        if (active) setLoadingReport(false);
      });
    return () => {
      active = false;
    };
  }, [selectedExamId]);

  const subjectReports = useMemo(() => {
    if (!data) return [];
    return data.subjects.map(subject => {
      const scores = data.calculated_results
        .map(result => {
          const subjectResult = result.subject_results.find(item => item.exam_id === subject.id);
          if (
            !subjectResult ||
            subjectResult.result_status === 'absent' ||
            subjectResult.obtained_marks === null
          ) {
            return null;
          }
          const obtained = Number(subjectResult.obtained_marks);
          const maximum = Number(subject.max_marks) || Number(subjectResult.max_marks);
          return {
            obtained,
            maximum,
            percentage: maximum > 0 ? (obtained / maximum) * 100 : 0,
            status: subjectResult.result_status,
          };
        })
        .filter((score): score is NonNullable<typeof score> => score !== null);

      const presentCount = scores.length;
      const passCount = scores.filter(score => score.status === 'pass').length;
      const failCount = scores.filter(score => score.status === 'fail').length;
      const absentCount = data.calculated_results.length - presentCount;
      const averagePercentage =
        presentCount > 0
          ? scores.reduce((total, score) => total + score.percentage, 0) / presentCount
          : 0;
      const highest = presentCount > 0
        ? Math.max(...scores.map(score => score.percentage))
        : 0;
      const lowest = presentCount > 0
        ? Math.min(...scores.map(score => score.percentage))
        : 0;

      return {
        id: subject.id,
        name: subject.subject_name,
        maxMarks: subject.max_marks,
        presentCount,
        absentCount,
        passCount,
        failCount,
        averagePercentage,
        highest,
        lowest,
        passRate: presentCount > 0 ? (passCount / presentCount) * 100 : 0,
      };
    });
  }, [data]);

  const downloadReport = () => {
    if (!data) return;
    const pdf = new jsPDF();
    let y = 18;
    pdf.setFontSize(18);
    pdf.text('Subject-wise Performance Report', 14, y);
    y += 10;
    pdf.setFontSize(11);
    pdf.text(data.exam.title, 14, y);
    y += 7;
    pdf.setFontSize(9);
    pdf.text(
      `${data.exam.course_name || 'Course'} · ${data.exam.batch_name || 'All batches'}`,
      14,
      y
    );
    y += 11;

    pdf.setFont('helvetica', 'bold');
    pdf.text('Subject', 14, y);
    pdf.text('Avg %', 82, y);
    pdf.text('Pass', 105, y);
    pdf.text('Absent', 125, y);
    pdf.text('Highest', 150, y);
    pdf.text('Lowest', 177, y);
    y += 4;
    pdf.line(14, y, 196, y);
    y += 7;
    pdf.setFont('helvetica', 'normal');

    subjectReports.forEach(subject => {
      if (y > pdf.internal.pageSize.getHeight() - 20) {
        pdf.addPage();
        y = 18;
      }
      pdf.text(pdf.splitTextToSize(subject.name, 60), 14, y);
      pdf.text(`${formatNumber(subject.averagePercentage)}%`, 82, y);
      pdf.text(`${subject.passCount}/${subject.presentCount}`, 105, y);
      pdf.text(String(subject.absentCount), 125, y);
      pdf.text(`${formatNumber(subject.highest)}%`, 150, y);
      pdf.text(`${formatNumber(subject.lowest)}%`, 177, y);
      y += 9;
    });
    pdf.save(`Subject_Wise_Performance_${data.exam.title.replace(/[^a-z0-9_-]/gi, '_')}.pdf`);
  };

  const strongestSubject = subjectReports.reduce<(typeof subjectReports)[number] | undefined>(
    (best, subject) =>
      !best || subject.averagePercentage > best.averagePercentage ? subject : best,
    undefined
  );
  const lowestSubject = subjectReports.reduce<(typeof subjectReports)[number] | undefined>(
    (lowest, subject) =>
      !lowest || subject.averagePercentage < lowest.averagePercentage ? subject : lowest,
    undefined
  );

  return (
    <>
      <PageMeta title="Subject-wise Performance Reports | Examinations" />
      <main className="space-y-5">
        <div className="flex flex-col justify-end gap-4 sm:flex-row sm:items-start">
          <div className="flex flex-wrap gap-2 print:hidden">
            <button
              type="button"
              onClick={() => void loadExams()}
              className="btn border border-default-200 bg-white text-default-700"
            >
              <LuRefreshCw className="me-2 size-4" />Refresh
            </button>
            <button
              type="button"
              onClick={downloadReport}
              disabled={!data}
              className="btn inline-flex items-center bg-primary text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              <LuDownload className="me-2 size-4" />Download PDF
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              disabled={!data}
              className="btn inline-flex items-center border border-default-200 bg-white text-default-700 disabled:opacity-50"
            >
              <LuPrinter className="me-2 size-4" />Print
            </button>
            <Link to="/students/exams" className="btn border border-default-200 bg-white text-default-700">
              <LuArrowLeft className="me-2 size-4" />Back
            </Link>
          </div>
        </div>

        {error && (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </p>
        )}

        <section className="card p-4">
          <label className="block max-w-xl text-sm font-medium text-default-700">
            Select Exam
            <SearchableSelect
              className="form-select mt-1.5 w-full"
              value={selectedExamId}
              onChange={event => setSelectedExamId(event.target.value)}
              disabled={loadingExams}
            >
              <option value="">Select an exam</option>
              {examOptions.map(exam => (
                <option key={exam.id} value={exam.id}>
                  {exam.title}
                  {exam.course_name ? ` · ${exam.course_name}` : ''}
                  {exam.batch_name ? ` · ${exam.batch_name}` : ''}
                </option>
              ))}
            </SearchableSelect>
          </label>
        </section>

        {loadingExams || loadingReport ? (
          <section className="card p-10 text-center text-sm text-default-500">
            Loading subject-wise performance report...
          </section>
        ) : data ? (
          <div className="space-y-5">
            <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <article className="card p-4">
                <p className="text-xs text-default-500">Subjects</p>
                <p className="mt-1 text-xl font-semibold text-default-900">{data.subjects.length}</p>
              </article>
              <article className="card p-4">
                <p className="text-xs text-default-500">Students in Report</p>
                <p className="mt-1 text-xl font-semibold text-default-900">
                  {data.calculated_results.length}
                </p>
              </article>
              <article className="card p-4">
                <p className="text-xs text-default-500">Strongest Subject</p>
                <p className="mt-1 font-semibold text-default-900">
                  {strongestSubject?.name || '—'}
                </p>
              </article>
              <article className="card p-4">
                <p className="text-xs text-default-500">Needs Attention</p>
                <p className="mt-1 font-semibold text-amber-700">
                  {lowestSubject?.name || '—'}
                </p>
              </article>
            </section>

            {!data.is_published ? (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                This exam report is based on available calculated data. Publish the exam results for the
                final student report.
              </p>
            ) : null}

            <section className="card overflow-hidden">
              <div className="border-b border-default-200 px-4 py-3">
                <h2 className="font-semibold text-default-900">Subject Performance Summary</h2>
                <p className="mt-1 text-xs text-default-500">
                  {data.exam.title}
                  {data.exam.course_name ? ` · ${data.exam.course_name}` : ''}
                  {data.exam.batch_name ? ` · ${data.exam.batch_name}` : ''}
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-start text-sm">
                  <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                    <tr>
                      <th className="px-4 py-3">Subject</th>
                      <th className="px-4 py-3">Max Marks</th>
                      <th className="px-4 py-3">Average Score</th>
                      <th className="px-4 py-3">Pass / Present</th>
                      <th className="px-4 py-3">Pass Rate</th>
                      <th className="px-4 py-3">Absent</th>
                      <th className="px-4 py-3">Highest</th>
                      <th className="px-4 py-3">Lowest</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-default-100 text-sm text-default-800">
                    {subjectReports.map(subject => (
                      <tr key={subject.id}>
                        <td className="px-4 py-3 font-medium text-default-900">{subject.name}</td>
                        <td className="px-4 py-3">{formatNumber(subject.maxMarks)}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <div className="h-2 w-24 overflow-hidden rounded-full bg-default-100">
                              <div
                                className="h-full rounded-full bg-primary"
                                style={{ width: `${Math.min(100, subject.averagePercentage)}%` }}
                              />
                            </div>
                            <span className="font-semibold">
                              {formatNumber(subject.averagePercentage)}%
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3">{subject.passCount} / {subject.presentCount}</td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-full px-2 py-1 text-xs font-medium ${
                              subject.passRate >= 75
                                ? 'bg-emerald-50 text-emerald-700'
                                : subject.passRate >= 50
                                  ? 'bg-amber-50 text-amber-700'
                                  : 'bg-rose-50 text-rose-700'
                            }`}
                          >
                            {formatNumber(subject.passRate)}%
                          </span>
                        </td>
                        <td className="px-4 py-3">{subject.absentCount}</td>
                        <td className="px-4 py-3">{formatNumber(subject.highest)}%</td>
                        <td className="px-4 py-3">{formatNumber(subject.lowest)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="grid gap-4 lg:grid-cols-2">
              <article className="card p-4">
                <div className="flex items-center gap-2">
                  <LuTrendingUp className="size-4 text-emerald-600" />
                  <h3 className="font-semibold text-default-900">Best Performing Subject</h3>
                </div>
                <p className="mt-3 text-lg font-semibold text-default-900">
                  {strongestSubject?.name || 'Not available'}
                </p>
                {strongestSubject && (
                  <p className="mt-1 text-sm text-default-500">
                    Average score {formatNumber(strongestSubject.averagePercentage)}% with{' '}
                    {formatNumber(strongestSubject.passRate)}% pass rate.
                  </p>
                )}
              </article>
              <article className="card p-4">
                <div className="flex items-center gap-2">
                  <LuTriangleAlert className="size-4 text-amber-600" />
                  <h3 className="font-semibold text-default-900">Subject Requiring Attention</h3>
                </div>
                <p className="mt-3 text-lg font-semibold text-default-900">
                  {lowestSubject?.name || 'Not available'}
                </p>
                {lowestSubject && (
                  <p className="mt-1 text-sm text-default-500">
                    Average score {formatNumber(lowestSubject.averagePercentage)}% with{' '}
                    {formatNumber(lowestSubject.passRate)}% pass rate.
                  </p>
                )}
              </article>
            </section>
          </div>
        ) : (
          <section className="card p-10 text-center">
            <LuUsers className="mx-auto size-8 text-default-300" />
            <h2 className="mt-3 font-semibold text-default-900">No performance report selected</h2>
            <p className="mt-1 text-sm text-default-500">
              Select an exam to view subject-wise performance.
            </p>
          </section>
        )}
      </main>
    </>
  );
};

export default SubjectWisePerformanceReports;
