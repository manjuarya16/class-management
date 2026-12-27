import { jsPDF } from 'jspdf';
import type { StudentLoginResult, StudentPublishedExamResult } from '@/interfaces/studentInterface';

const formatNumber = (value: number | string | null) =>
  value === null
    ? '—'
    : new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(Number(value) || 0);

const formatDate = (value: string | null) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date);
};

export const downloadReportCard = (
  result: StudentPublishedExamResult,
  student: StudentLoginResult
) => {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const left = 14;
  const right = pageWidth - 14;
  const accent: [number, number, number] = [37, 99, 235];
  let y = 18;

  pdf.setFillColor(...accent);
  pdf.rect(0, 0, pageWidth, 5, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(16);
  pdf.setTextColor(...accent);
  pdf.text(student.institute_name || 'Student Report Card', left, y);
  y += 9;
  pdf.setFontSize(13);
  pdf.text('EXAMINATION REPORT CARD', left, y);
  y += 8;

  pdf.setTextColor(15, 23, 42);
  pdf.setFontSize(11);
  pdf.text(result.exam_title, left, y);
  y += 6;
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.text(
    [result.exam_category_name, result.academic_year].filter(Boolean).join(' - ') || 'Examination',
    left,
    y
  );
  y += 6;
  pdf.text(
    [result.course_name, result.batch_name].filter(Boolean).join(' - ') ||
      'Course details unavailable',
    left,
    y
  );
  y += 9;

  pdf.setDrawColor(203, 213, 225);
  pdf.line(left, y, right, y);
  y += 7;
  pdf.setFont('helvetica', 'bold');
  pdf.text(`Student: ${student.name}`, left, y);
  pdf.setFont('helvetica', 'normal');
  pdf.text(`Application No: ${student.application_no || '-'}`, 115, y);
  y += 7;
  pdf.text(`Published: ${formatDate(result.published_at)}`, left, y);
  y += 10;

  const summary = [
    ['Total Marks', `${formatNumber(result.total_marks)} / ${formatNumber(result.max_marks)}`],
    ['Percentage', `${formatNumber(result.percentage)}%`],
    ['Grade', result.grade || '-'],
    ['Rank', result.rank > 0 ? `#${result.rank}` : 'Not ranked'],
    ['Result', result.result_status === 'pass' ? 'Pass' : 'Fail'],
  ];
  const boxWidth = (right - left) / summary.length;
  summary.forEach(([label, value], index) => {
    const x = left + index * boxWidth;
    pdf.setFillColor(241, 245, 249);
    pdf.roundedRect(x + 1, y, boxWidth - 2, 18, 1.5, 1.5, 'F');
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7);
    pdf.setTextColor(100, 116, 139);
    pdf.text(label, x + 3, y + 6);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.setTextColor(15, 23, 42);
    pdf.text(pdf.splitTextToSize(value, boxWidth - 6), x + 3, y + 12);
  });
  y += 27;

  const drawTableHeader = () => {
    pdf.setFillColor(226, 232, 240);
    pdf.rect(left, y - 5, right - left, 9, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.setTextColor(51, 65, 85);
    pdf.text('Subject', left + 2, y);
    pdf.text('Max', 105, y);
    pdf.text('Marks', 124, y);
    pdf.text('Grade', 151, y);
    pdf.text('Result', 173, y);
    y += 7;
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(15, 23, 42);
  };
  drawTableHeader();

  result.subject_results.forEach(subject => {
    const subjectLines = pdf.splitTextToSize(subject.subject_name || 'Subject', 78);
    const rowHeight = Math.max(8, subjectLines.length * 4.5);
    if (y + rowHeight > pageHeight - 18) {
      pdf.addPage();
      y = 18;
      drawTableHeader();
    }
    pdf.setFontSize(8);
    pdf.text(subjectLines, left + 2, y);
    pdf.text(formatNumber(subject.max_marks), 105, y);
    pdf.text(
      subject.obtained_marks === null ? 'Absent' : formatNumber(subject.obtained_marks),
      124,
      y
    );
    pdf.text(subject.grade || '-', 151, y);
    pdf.text(subject.result_status || '-', 173, y);
    y += rowHeight;
    pdf.setDrawColor(226, 232, 240);
    pdf.line(left, y - 2, right, y - 2);
  });

  pdf.setFontSize(8);
  pdf.setTextColor(100, 116, 139);
  pdf.text('Generated from published examination results.', left, pageHeight - 10);
  const fileName = `${student.name}-${result.exam_title}-Report-Card`
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  pdf.save(`${fileName || 'Student-Report-Card'}.pdf`);
};
