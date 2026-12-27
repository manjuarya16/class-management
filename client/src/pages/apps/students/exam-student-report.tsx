import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { LuArrowLeft, LuDownload, LuPrinter, LuTrophy } from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import { jsPDF } from 'jspdf';
import { getExamResultVerification } from '@/store/studentStore';
import type { ExamResultVerificationData } from '@/interfaces/studentInterface';
import {
  DEFAULT_RESULT_REPORT_TEXT,
  DEFAULT_RESULT_REPORT_THEME_COLORS_BY_KEY,
  getExamResultReportTemplate,
  resolveResultReportThemeColors,
  type ResultReportTemplateSettings,
} from '@/services/examResultReportTemplateService';
import { showError } from '@/utils/swal';

const defaultReportTemplate: ResultReportTemplateSettings = {
  template_key: 'classic',
  text_config: DEFAULT_RESULT_REPORT_TEXT,
  custom_theme_colors: DEFAULT_RESULT_REPORT_THEME_COLORS_BY_KEY.classic,
};

const formatNumber = (value: number | string) =>
  new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(Number(value) || 0);

const formatDateTime = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('en-IN');
};

const downloadExamReport = (
  data: ExamResultVerificationData,
  studentResult: ExamResultVerificationData['calculated_results'][number],
  template: ResultReportTemplateSettings
) => {
  const pdf = new jsPDF();
  const text = { ...DEFAULT_RESULT_REPORT_TEXT, ...template.text_config };
  const colors = resolveResultReportThemeColors(
    template.template_key,
    template.custom_theme_colors
  );
  const modern = template.template_key === 'modern';
  const formal = template.template_key === 'formal';
  const compact = template.template_key === 'compact';
  const rgb = (hex: string): [number, number, number] => [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
  const accent = rgb(colors.accent);
  const surface = rgb(colors.surface);
  const headerTextColor: [number, number, number] = modern ? [255, 255, 255] : accent;
  const pageHeight = pdf.internal.pageSize.getHeight();
  let y = 18;

  pdf.setFillColor(...accent);
  pdf.rect(0, 0, 210, 4, 'F');
  pdf.setFillColor(...(modern ? accent : surface));
  pdf.rect(14, 10, 182, 13, 'F');
  if (formal) {
    pdf.setDrawColor(...accent);
    pdf.setLineWidth(0.7);
    pdf.rect(8, 8, 194, 281);
  }
  pdf.setTextColor(...headerTextColor);
  pdf.setFontSize(compact ? 16 : 18);
  pdf.text(text.reportTitle, 14, y);
  pdf.setTextColor(0, 0, 0);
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
  y += 9;
  pdf.setFontSize(10);
  pdf.text(`Student: ${studentResult.name}`, 14, y);
  pdf.text(`Roll No: ${studentResult.roll_number || '—'}`, 115, y);
  y += 7;
  pdf.text(`Student ID: ${studentResult.student_code || '—'}`, 14, y);
  pdf.text(`Published: ${data.published_at ? formatDateTime(data.published_at) : '—'}`, 115, y);
  y += 10;
  pdf.setFont('helvetica', 'bold');
  pdf.setFillColor(...surface);
  pdf.rect(14, y - 5, 182, 9, 'F');
  pdf.setTextColor(...accent);
  pdf.text(text.subjectTableHeading, 14, y);
  pdf.setTextColor(0, 0, 0);
  y += 7;
  pdf.text('Subject', 14, y);
  pdf.text('Max', 105, y);
  pdf.text('Marks', 125, y);
  pdf.text('Grade', 155, y);
  pdf.text('Status', 177, y);
  y += 3;
  pdf.line(14, y, 196, y);
  y += 7;
  pdf.setFont('helvetica', 'normal');

  data.subjects.forEach(subject => {
    const subjectLines = pdf.splitTextToSize(subject.subject_name, 82);
    const rowHeight = Math.max(8, subjectLines.length * 5);
    if (y + rowHeight > pageHeight - 22) {
      pdf.addPage();
      y = 18;
    }
    const subjectResult = studentResult.subject_results.find(
      result => result.exam_id === subject.id
    );
    const absent = subjectResult?.result_status === 'absent';
    pdf.text(subjectLines.length ? subjectLines : ['Subject'], 14, y);
    pdf.text(formatNumber(subject.max_marks), 105, y);
    pdf.text(
      absent
        ? 'Absent'
        : subjectResult?.obtained_marks !== null && subjectResult?.obtained_marks !== undefined
          ? formatNumber(subjectResult.obtained_marks)
          : '—',
      125,
      y
    );
    pdf.text(subjectResult?.grade || '—', 155, y);
    pdf.text(
      absent
        ? 'Absent'
        : subjectResult?.result_status
          ? subjectResult.result_status === 'pass'
            ? 'Pass'
            : 'Fail'
          : 'Not recorded',
      177,
      y
    );
    y += rowHeight;
  });

  if (y > pageHeight - 55) {
    pdf.addPage();
    y = 18;
  } else {
    y += 2;
  }
  pdf.line(14, y, 196, y);
  y += 8;
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(...accent);
  pdf.text(
    `${text.totalMarksLabel}: ${formatNumber(studentResult.total_marks)} / ${formatNumber(studentResult.max_marks)}`,
    14,
    y
  );
  pdf.text(`${text.percentageLabel}: ${formatNumber(studentResult.percentage)}%`, 100, y);
  y += 7;
  pdf.text(`${text.gradeLabel}: ${studentResult.grade}`, 14, y);
  pdf.text(
    `${text.resultLabel}: ${studentResult.result_status === 'pass' ? 'Pass' : 'Fail'}`,
    100,
    y
  );
  y += 7;
  if (text.showRank) {
    pdf.text(
      `${text.rankLabel}: ${
        data.exam.enable_student_ranking && studentResult.rank > 0
          ? `#${studentResult.rank}`
          : 'Not configured'
      }`,
      14,
      y
    );
  }
  if (text.showAttendance) {
    pdf.text(
      `${text.attendanceLabel}: ${studentResult.attended_subject_count} / ${studentResult.subject_count}`,
      text.showRank ? 100 : 14,
      y
    );
  }
  pdf.setTextColor(0, 0, 0);

  const safeName = (studentResult.student_code || studentResult.name).replace(/[^a-z0-9_-]/gi, '_');
  pdf.save(`${safeName}_Exam_Result_Report.pdf`);
};

const StudentExamReport = () => {
  const { examId, studentId } = useParams<{ examId: string; studentId: string }>();
  const [data, setData] = useState<ExamResultVerificationData | null>(null);
  const [template, setTemplate] = useState<ResultReportTemplateSettings>(defaultReportTemplate);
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
    Promise.all([getExamResultVerification(examId), getExamResultReportTemplate(examId)])
      .then(([result, savedTemplate]) => {
        if (!active) return;
        setData(result);
        setTemplate(savedTemplate || defaultReportTemplate);
      })
      .catch(reason => {
        if (!active) return;
        const message = reason instanceof Error ? reason.message : 'Unable to load exam report.';
        setError(message);
        void showError('Report Failed', message);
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
  const reportReady = Boolean(data?.is_published && studentResult);
  const enrollmentUrl = `/students/exams/${encodeURIComponent(examId || '')}/enrollments`;
  const reportText = { ...DEFAULT_RESULT_REPORT_TEXT, ...template.text_config };
  const reportColors = resolveResultReportThemeColors(
    template.template_key,
    template.custom_theme_colors
  );
  const modernLayout = template.template_key === 'modern';
  const formalLayout = template.template_key === 'formal';
  const compactLayout = template.template_key === 'compact';
  const reportHeaderTextColor = modernLayout ? '#ffffff' : undefined;

  return (
    <>
      <PageMeta title={data ? `Exam Report | ${data.exam.title}` : 'Student Exam Report'} />
      <main className="space-y-5">
        <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start print:hidden">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() =>
                data && studentResult && downloadExamReport(data, studentResult, template)
              }
              disabled={!reportReady || !data || !studentResult}
              className="btn inline-flex items-center bg-primary text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              <LuDownload className="me-2 size-4" />
              Download PDF
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              disabled={!reportReady}
              className="btn inline-flex items-center bg-primary text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              <LuPrinter className="me-2 size-4" />
              Print / Save PDF
            </button>
            <Link
              to={enrollmentUrl}
              className="btn border border-default-200 bg-white text-default-700"
            >
              <LuArrowLeft className="me-2 size-4" />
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
            Loading student result report...
          </section>
        ) : data && reportReady && studentResult ? (
          <article
            className={`card mx-auto max-w-5xl ${
              compactLayout ? 'space-y-3 p-3 sm:p-5' : 'space-y-5 p-5 sm:p-8'
            } ${
              formalLayout ? 'border-4 border-double' : 'border-2'
            } print:border-0 print:p-0 print:shadow-none`}
            style={{ borderColor: reportColors.accent }}
          >
            <div
              className="flex flex-col justify-between gap-4 rounded-lg border-b border-default-200 px-4 py-4 pb-5 sm:flex-row sm:items-start"
              style={{
                backgroundColor: modernLayout ? reportColors.accent : reportColors.surface,
                color: reportHeaderTextColor,
              }}
            >
              <div>
                <p
                  className="text-xs font-semibold uppercase tracking-wide"
                  style={{ color: modernLayout ? '#ffffff' : reportColors.accent }}
                >
                  {reportText.reportTitle}
                </p>
                <h2
                  className="mt-1 text-xl font-semibold"
                  style={{ color: reportHeaderTextColor || '#111827' }}
                >
                  {data.exam.title}
                </h2>
                <p
                  className="mt-1 text-sm"
                  style={{ color: modernLayout ? 'rgba(255,255,255,0.82)' : '#64748b' }}
                >
                  {data.exam.course_name || '—'}
                  {data.exam.batch_name ? ` · ${data.exam.batch_name}` : ' · All batches'}
                  {data.exam.exam_category_name ? ` · ${data.exam.exam_category_name}` : ''}
                </p>
              </div>
              <div className="text-sm sm:text-right">
                <p className="font-semibold" style={{ color: reportHeaderTextColor || '#111827' }}>
                  {studentResult.name}
                </p>
                <p
                  className="mt-1"
                  style={{ color: modernLayout ? 'rgba(255,255,255,0.82)' : '#64748b' }}
                >
                  Roll No: {studentResult.roll_number || '—'}
                  {studentResult.student_code ? ` · Student ID: ${studentResult.student_code}` : ''}
                </p>
                {data.published_at && (
                  <p
                    className="mt-1 text-xs"
                    style={{ color: modernLayout ? 'rgba(255,255,255,0.75)' : '#94a3b8' }}
                  >
                    Published {formatDateTime(data.published_at)}
                  </p>
                )}
                <p
                  className="mt-1 text-xs font-semibold"
                  style={{ color: reportHeaderTextColor || reportColors.accent }}
                >
                  {reportText.resultLabel}:{' '}
                  {studentResult.result_status === 'pass' ? 'Pass' : 'Fail'}
                </p>
              </div>
            </div>

            <section>
              <h3
                className="mb-2 text-sm font-semibold text-default-900"
                style={{ color: reportColors.accent }}
              >
                {reportText.summaryHeading}
              </h3>
              <div
                className="grid gap-3 sm:grid-cols-2"
                style={{
                  gridTemplateColumns: `repeat(auto-fit, minmax(140px, 1fr))`,
                }}
              >
                {[
                  [
                    reportText.totalMarksLabel,
                    `${formatNumber(studentResult.total_marks)} / ${formatNumber(studentResult.max_marks)}`,
                  ],
                  [reportText.percentageLabel, `${formatNumber(studentResult.percentage)}%`],
                  [reportText.gradeLabel, studentResult.grade],
                  ...(reportText.showRank
                    ? [
                        [
                          reportText.rankLabel,
                          data.exam.enable_student_ranking && studentResult.rank > 0
                            ? `#${studentResult.rank}`
                            : 'Not configured',
                        ],
                      ]
                    : []),
                  ...(reportText.showAttendance
                    ? [
                        [
                          reportText.attendanceLabel,
                          `${studentResult.attended_subject_count} / ${studentResult.subject_count}`,
                        ],
                      ]
                    : []),
                ].map(([label, value]) => (
                  <div
                    key={label}
                    className={`rounded-lg border border-default-200 ${
                      compactLayout ? 'p-2' : 'p-3'
                    }`}
                    style={{ backgroundColor: reportColors.surface }}
                  >
                    <p className="text-xs text-default-500">{label}</p>
                    <p className="mt-1 font-semibold text-default-900">{value}</p>
                  </div>
                ))}
              </div>
            </section>

            {studentResult.absent_subject_count > 0 && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                Absent for {studentResult.absent_subject_count} subject
                {studentResult.absent_subject_count === 1 ? '' : 's'}.
              </p>
            )}

            <section className="overflow-hidden rounded-lg border border-default-200">
              <div
                className="border-b border-default-200 px-4 py-3"
                style={{ backgroundColor: reportColors.surface }}
              >
                <h3 className="font-semibold text-default-900">{reportText.subjectTableHeading}</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-start text-sm">
                  <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600"
                    style={{ backgroundColor: reportColors.surface }}
                  >
                    <tr>
                      <th className="px-4 py-3">Subject</th>
                      <th className="px-4 py-3">Maximum Marks</th>
                      <th className="px-4 py-3">Obtained Marks</th>
                      <th className="px-4 py-3">Grade</th>
                      <th className="px-4 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-default-100 text-sm text-default-800">
                    {data.subjects.map(subject => {
                      const subjectResult = studentResult.subject_results.find(
                        result => result.exam_id === subject.id
                      );
                      const absent = subjectResult?.result_status === 'absent';
                      return (
                        <tr key={subject.id}>
                          <td className="px-4 py-3 font-medium text-default-900">
                            {subject.subject_name}
                          </td>
                          <td className="px-4 py-3">{formatNumber(subject.max_marks)}</td>
                          <td className="px-4 py-3">
                            {absent
                              ? 'Absent'
                              : subjectResult?.obtained_marks !== null &&
                                  subjectResult?.obtained_marks !== undefined
                                ? formatNumber(subjectResult.obtained_marks)
                                : '—'}
                          </td>
                          <td className="px-4 py-3 font-semibold">{subjectResult?.grade || '—'}</td>
                          <td className="px-4 py-3">
                            {absent
                              ? 'Absent'
                              : subjectResult?.result_status
                                ? subjectResult.result_status === 'pass'
                                  ? 'Pass'
                                  : 'Fail'
                                : 'Not recorded'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            <p className="flex items-center gap-2 border-t border-default-200 pt-4 text-xs text-default-500">
              <LuTrophy className="size-4 text-primary" />
              This report contains marks and grades for all {data.subjects.length} subjects.
            </p>
          </article>
        ) : data && !data.is_published ? (
          <section className="card p-8 text-center">
            <h2 className="font-semibold text-default-900">Results are not published yet</h2>
            <p className="mt-1 text-sm text-default-500">
              Generate the ranking and publish the exam results before creating student reports.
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
            <Link
              to={enrollmentUrl}
              className="btn mt-4 border border-default-200 bg-white text-default-700"
            >
              Back to Exam Students
            </Link>
          </section>
        ) : null}
      </main>
    </>
  );
};

export default StudentExamReport;
