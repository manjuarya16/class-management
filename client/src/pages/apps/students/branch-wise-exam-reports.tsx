import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  LuArrowLeft,
  LuChartBar,

  LuDownload,
  LuPrinter,
  LuRefreshCw,
  LuUsers,
} from 'react-icons/lu';
import { jsPDF } from 'jspdf';
import PageMeta from '@/components/PageMeta';
import { SearchableSelect } from '@/components/SearchableSelect';
import { getExamResultVerification, getStudentExamEnrollments, getStudentExams } from '@/store/studentStore';
import type { ExamEnrollmentStudent, ExamResultVerificationData, StudentExamEnrollmentData, StudentExamSchedule } from '@/interfaces/studentInterface';
import { showError } from '@/utils/swal';

type BranchReport = {
  branchName: string;
  enrolledCount: number;
  resultCount: number;
  pendingCount: number;
  passCount: number;
  failCount: number;
  absentSubjectCount: number;
  averageMarks: number;
  averagePercentage: number;
  passRate: number;
};

type BranchReportAccumulator = {
  branchName: string;
  enrolledCount: number;
  resultCount: number;
  passCount: number;
  failCount: number;
  absentSubjectCount: number;
  totalMarks: number;
  totalPercentage: number;
};

const formatNumber = (value: number | string, maximumFractionDigits = 2) =>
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
        ]
  );

const isReportStudent = (student: ExamEnrollmentStudent) =>
  student.is_eligible && student.is_enrolled && !student.is_rejected;

const BranchWiseExamReports = () => {
  const [exams, setExams] = useState<StudentExamSchedule[]>([]);
  const [selectedExamId, setSelectedExamId] = useState('');
  const [report, setReport] = useState<ExamResultVerificationData | null>(null);
  const [enrollmentData, setEnrollmentData] = useState<StudentExamEnrollmentData | null>(null);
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

  const loadExams = useCallback(async () => {
    setLoadingExams(true);
    setError('');
    try {
      const result = await getStudentExams();
      const options = new Map<string, StudentExamSchedule>();
      result
        .filter(exam => exam.status !== 'draft')
        .forEach(exam => {
          const key = getExamGroupKey(exam);
          if (!options.has(key)) options.set(key, exam);
        });
      setExams(result);
      setSelectedExamId(current =>
        current && [...options.values()].some(exam => exam.id === current)
          ? current
          : [...options.values()][0]?.id || ''
      );
    } catch (reason) {
      const message =
        reason instanceof Error ? reason.message : 'Unable to load exams for branch reports.';
      setError(message);
      void showError('Load Failed', message);
    } finally {
      setLoadingExams(false);
    }
  }, []);

  useEffect(() => {
    void loadExams();
  }, [loadExams]);

  useEffect(() => {
    if (!selectedExamId) {
      setReport(null);
      setEnrollmentData(null);
      setLoadingReport(false);
      return;
    }

    let active = true;
    setLoadingReport(true);
    setError('');
    setReport(null);
    setEnrollmentData(null);
    Promise.all([
      getExamResultVerification(selectedExamId),
      getStudentExamEnrollments(selectedExamId),
    ])
      .then(([result, enrollments]) => {
        if (!active) return;
        setReport(result);
        setEnrollmentData(enrollments);
      })
      .catch(reason => {
        if (!active) return;
        const message =
          reason instanceof Error ? reason.message : 'Unable to load branch-wise exam results.';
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

  const branchReports = useMemo<BranchReport[]>(() => {
    if (!report || !enrollmentData) return [];

    const resultsByStudent = new Map(
      report.calculated_results.map(result => [result.student_id, result])
    );
    const branches = new Map<string, BranchReportAccumulator>();

    enrollmentData.students.filter(isReportStudent).forEach(student => {
      const branchName = student.branch_name?.trim() || 'Unassigned';
      const branch = branches.get(branchName) || {
        branchName,
        enrolledCount: 0,
        resultCount: 0,
        passCount: 0,
        failCount: 0,
        absentSubjectCount: 0,
        totalMarks: 0,
        totalPercentage: 0,
      };
      branch.enrolledCount += 1;

      const result = resultsByStudent.get(student.id);
      if (result) {
        branch.resultCount += 1;
        branch.passCount += result.result_status === 'pass' ? 1 : 0;
        branch.failCount += result.result_status === 'fail' ? 1 : 0;
        branch.absentSubjectCount += result.absent_subject_count;
        branch.totalMarks += Number(result.total_marks) || 0;
        branch.totalPercentage += Number(result.percentage) || 0;
      }

      branches.set(branchName, branch);
    });

    return [...branches.values()]
      .map(branch => {
        const gradedCount = branch.passCount + branch.failCount;
        return {
          branchName: branch.branchName,
          enrolledCount: branch.enrolledCount,
          resultCount: branch.resultCount,
          pendingCount: Math.max(0, branch.enrolledCount - branch.resultCount),
          passCount: branch.passCount,
          failCount: branch.failCount,
          absentSubjectCount: branch.absentSubjectCount,
          averageMarks: branch.resultCount > 0 ? branch.totalMarks / branch.resultCount : 0,
          averagePercentage:
            branch.resultCount > 0 ? branch.totalPercentage / branch.resultCount : 0,
          passRate: gradedCount > 0 ? (branch.passCount / gradedCount) * 100 : 0,
        };
      })
      .sort((left, right) => left.branchName.localeCompare(right.branchName));
  }, [enrollmentData, report]);

  const summary = useMemo(() => {
    const totals = branchReports.reduce(
      (result, branch) => ({
        enrolled: result.enrolled + branch.enrolledCount,
        results: result.results + branch.resultCount,
        passed: result.passed + branch.passCount,
        failed: result.failed + branch.failCount,
      }),
      { enrolled: 0, results: 0, passed: 0, failed: 0 }
    );
    const graded = totals.passed + totals.failed;
    return {
      branchCount: branchReports.length,
      enrolled: totals.enrolled,
      results: totals.results,
      passRate: graded > 0 ? (totals.passed / graded) * 100 : 0,
    };
  }, [branchReports]);

  const downloadReport = () => {
    if (!report || branchReports.length === 0) return;
    const pdf = new jsPDF({ orientation: 'landscape' });
    let y = 16;
    pdf.setFontSize(16);
    pdf.text('Branch-wise Exam Report', 12, y);
    y += 8;
    pdf.setFontSize(10);
    pdf.text(report.exam.title, 12, y);
    y += 6;
    pdf.text(
      `${report.exam.course_name || 'Course'} · ${report.exam.batch_name || 'All batches'}`,
      12,
      y
    );
    y += 10;

    const headers = [
      ['Branch', 12],
      ['Enrolled', 82],
      ['Results', 108],
      ['Pending', 133],
      ['Pass', 157],
      ['Fail', 178],
      ['Absent subjects', 199],
      ['Avg marks', 230],
      ['Avg %', 254],
      ['Pass rate', 274],
    ] as const;
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    headers.forEach(([label, x]) => pdf.text(label, x, y));
    y += 5;
    pdf.line(12, y, 285, y);
    y += 7;
    pdf.setFont('helvetica', 'normal');

    branchReports.forEach(branch => {
      if (y > pdf.internal.pageSize.getHeight() - 15) {
        pdf.addPage();
        y = 18;
      }
      pdf.text(pdf.splitTextToSize(branch.branchName, 64)[0] || 'Branch', 12, y);
      pdf.text(String(branch.enrolledCount), 82, y);
      pdf.text(String(branch.resultCount), 108, y);
      pdf.text(String(branch.pendingCount), 133, y);
      pdf.text(String(branch.passCount), 157, y);
      pdf.text(String(branch.failCount), 178, y);
      pdf.text(String(branch.absentSubjectCount), 199, y);
      pdf.text(formatNumber(branch.averageMarks), 230, y);
      pdf.text(`${formatNumber(branch.averagePercentage)}%`, 254, y);
      pdf.text(`${formatNumber(branch.passRate)}%`, 274, y);
      y += 8;
    });

    const safeTitle = report.exam.title.replace(/[^a-z0-9_-]/gi, '_');
    pdf.save(`Branch_Wise_Exam_Report_${safeTitle}.pdf`);
  };

  return (
    <>
      <PageMeta title="Branch-wise Exam Reports | Examinations" />
      <main className="space-y-5">
        <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div className="flex items-start gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <LuChartBar className="size-6" />
            </span>
          </div>
          <div className="flex flex-wrap gap-2 print:hidden">
            <button
              type="button"
              onClick={() => void loadExams()}
              disabled={loadingExams}
              className="btn border border-default-200 bg-white text-default-700 disabled:opacity-50"
            >
              <LuRefreshCw className="me-2 size-4" />
              Refresh
            </button>
            <button
              type="button"
              onClick={downloadReport}
              disabled={!report || branchReports.length === 0}
              className="btn inline-flex items-center bg-primary text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              <LuDownload className="me-2 size-4" />
              Download PDF
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              disabled={!report || branchReports.length === 0}
              className="btn inline-flex items-center border border-default-200 bg-white text-default-700 disabled:opacity-50"
            >
              <LuPrinter className="me-2 size-4" />
              Print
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

        {error && (
          <p
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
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
                  {exam.academic_year ? ` · ${exam.academic_year}` : ''}
                </option>
              ))}
            </SearchableSelect>
          </label>
        </section>

        {loadingExams || loadingReport ? (
          <section className="card p-10 text-center text-sm text-default-500">
            Loading branch-wise exam report...
          </section>
        ) : report && enrollmentData ? (
          <div className="space-y-5">
            <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <article className="card p-4">
                <p className="text-xs text-default-500">Branches</p>
                <p className="mt-1 text-xl font-semibold text-default-900">{summary.branchCount}</p>
              </article>
              <article className="card p-4">
                <p className="text-xs text-default-500">Enrolled students</p>
                <p className="mt-1 text-xl font-semibold text-default-900">{summary.enrolled}</p>
              </article>
              <article className="card p-4">
                <p className="text-xs text-default-500">Calculated results</p>
                <p className="mt-1 text-xl font-semibold text-default-900">{summary.results}</p>
              </article>
              <article className="card p-4">
                <p className="text-xs text-default-500">Overall pass rate</p>
                <p className="mt-1 text-xl font-semibold text-default-900">
                  {formatNumber(summary.passRate)}%
                </p>
              </article>
            </section>

            {!report.is_published && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                This report uses available calculated results. Publish the exam results to finalize
                the student report.
              </p>
            )}

            <section className="card overflow-hidden">
              <div className="border-b border-default-200 px-4 py-3">
                <h2 className="font-semibold text-default-900">Branch performance summary</h2>
                <p className="mt-1 text-xs text-default-500">
                  {report.exam.title}
                  {report.exam.course_name ? ` · ${report.exam.course_name}` : ''}
                  {report.exam.batch_name ? ` · ${report.exam.batch_name}` : ''}
                </p>
              </div>
              {branchReports.length === 0 ? (
                <div className="p-8 text-center">
                  <LuUsers className="mx-auto size-8 text-default-300" />
                  <h3 className="mt-3 font-semibold text-default-900">No branch data available</h3>
                  <p className="mt-1 text-sm text-default-500">
                    Enrolled students with branch details will appear here.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-start text-sm">
                    <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                      <tr>
                        <th className="px-4 py-3">Branch</th>
                        <th className="px-4 py-3">Enrolled</th>
                        <th className="px-4 py-3">Results</th>
                        <th className="px-4 py-3">Pending</th>
                        <th className="px-4 py-3">Pass</th>
                        <th className="px-4 py-3">Fail</th>
                        <th className="px-4 py-3">Absent subjects</th>
                        <th className="px-4 py-3">Average marks</th>
                        <th className="px-4 py-3">Average %</th>
                        <th className="px-4 py-3">Pass rate</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-default-100 text-sm text-default-800">
                      {branchReports.map(branch => (
                        <tr key={branch.branchName}>
                          <td className="px-4 py-3 font-medium text-default-900">
                            {branch.branchName}
                          </td>
                          <td className="px-4 py-3">{branch.enrolledCount}</td>
                          <td className="px-4 py-3">{branch.resultCount}</td>
                          <td className="px-4 py-3">{branch.pendingCount}</td>
                          <td className="px-4 py-3 text-emerald-700">{branch.passCount}</td>
                          <td className="px-4 py-3 text-rose-700">{branch.failCount}</td>
                          <td className="px-4 py-3">{branch.absentSubjectCount}</td>
                          <td className="px-4 py-3">{formatNumber(branch.averageMarks)}</td>
                          <td className="px-4 py-3">{formatNumber(branch.averagePercentage)}%</td>
                          <td className="px-4 py-3">{formatNumber(branch.passRate)}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        ) : (
          <section className="card p-10 text-center">
            <LuUsers className="mx-auto size-8 text-default-300" />
            <h2 className="mt-3 font-semibold text-default-900">No report selected</h2>
            <p className="mt-1 text-sm text-default-500">
              Select an exam to view results by branch.
            </p>
          </section>
        )}
      </main>
    </>
  );
};

export default BranchWiseExamReports;
