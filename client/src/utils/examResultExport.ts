import * as XLSX from 'xlsx';
import type { ExamResultVerificationData } from '@/interfaces/studentInterface';

const formatDateTime = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('en-IN');
};

const formatNumber = (value: number | string) =>
  new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(Number(value) || 0);

const createWorksheet = (data: ExamResultVerificationData) => {
  const subjectHeaders = data.subjects.map(
    subject => `${subject.subject_name} (${formatNumber(subject.max_marks)} max)`
  );
  const rows = data.calculated_results.map(result => [
    data.ranking_generated_at && data.exam.enable_student_ranking && result.rank > 0
      ? result.rank
      : '—',
    result.roll_number || result.student_code || '—',
    result.name,
    ...data.subjects.map(subject => {
      const subjectResult = result.subject_results.find(item => item.exam_id === subject.id);
      if (!subjectResult) return '—';
      if (subjectResult.result_status === 'absent') return 'Absent';
      if (subjectResult.obtained_marks === null) return '—';
      return `${formatNumber(subjectResult.obtained_marks)} / ${formatNumber(subjectResult.max_marks)}`;
    }),
    Number(result.total_marks),
    Number(result.max_marks),
    Number(result.percentage),
    result.grade,
    `${result.attended_subject_count} / ${result.subject_count}`,
    result.absent_subject_count,
    result.result_status === 'pass' ? 'Pass' : 'Fail',
  ]);
  const worksheet = XLSX.utils.aoa_to_sheet([
    ['Examination', data.exam.title],
    ['Course', data.exam.course_name || '—'],
    ['Batch', data.exam.batch_name || 'All batches'],
    ['Academic year', data.exam.academic_year || '—'],
    ['Calculated', data.calculated_at ? formatDateTime(data.calculated_at) : '—'],
    ['Ranking generated', data.ranking_generated_at ? formatDateTime(data.ranking_generated_at) : '—'],
    ['Published', data.published_at ? formatDateTime(data.published_at) : 'Not published'],
    [],
    [
      'Rank',
      'Roll number',
      'Student',
      ...subjectHeaders,
      'Total marks',
      'Maximum marks',
      'Percentage',
      'Grade',
      'Attendance',
      'Absent subjects',
      'Result',
    ],
    ...rows,
  ]);
  worksheet['!cols'] = [
    { wch: 9 },
    { wch: 18 },
    { wch: 28 },
    ...data.subjects.map(() => ({ wch: 24 })),
    { wch: 15 },
    { wch: 15 },
    { wch: 13 },
    { wch: 10 },
    { wch: 14 },
    { wch: 14 },
    { wch: 12 },
  ];
  return worksheet;
};

const getSheetName = (data: ExamResultVerificationData, index: number, usedNames: Set<string>) => {
  const baseName = [data.exam.title, data.exam.batch_name].filter(Boolean).join(' - ');
  const safeName = (baseName || `Exam ${index + 1}`)
    .replace(/[\\/?*:[\]]/g, '_')
    .slice(0, 31);
  let name = safeName;
  let suffix = 2;
  while (usedNames.has(name)) {
    const suffixText = ` ${suffix}`;
    name = `${safeName.slice(0, 31 - suffixText.length)}${suffixText}`;
    suffix += 1;
  }
  usedNames.add(name);
  return name;
};

export const downloadExamResultReports = (
  reports: ExamResultVerificationData[],
  fileName = 'Exam_Results.xlsx'
) => {
  const availableReports = reports.filter(report => report.calculated_results.length > 0);
  if (availableReports.length === 0) {
    throw new Error('No calculated exam results are available to download.');
  }

  const workbook = XLSX.utils.book_new();
  const usedSheetNames = new Set<string>();
  availableReports.forEach((report, index) => {
    XLSX.utils.book_append_sheet(
      workbook,
      createWorksheet(report),
      getSheetName(report, index, usedSheetNames)
    );
  });
  XLSX.writeFile(workbook, fileName);
};
