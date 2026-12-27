import type { ExamResultVerificationData } from '@/interfaces/studentInterface';

type Props = {
  data: ExamResultVerificationData;
};

const formatNumber = (value: number | string, maximumFractionDigits = 2) =>
  new Intl.NumberFormat('en-IN', { maximumFractionDigits }).format(Number(value) || 0);

const ExamCalculatedResultsTable = ({ data }: Props) => (
  <section className="card overflow-hidden">
    <div className="border-b border-default-200 p-4">
      <h2 className="font-semibold text-default-900">Calculated Student Results</h2>
      <p className="mt-1 text-xs text-default-500">
        Overall results and individual marks across all {data.subjects.length} subjects.
      </p>
    </div>
    <div className="overflow-x-auto">
      <table className="w-full min-w-[980px] text-left text-sm">
        <thead className="bg-default-50 text-xs text-default-600">
          <tr>
            <th className="px-4 py-3">Rank</th>
            <th className="px-4 py-3">Student</th>
            {data.subjects.map(subject => (
              <th key={subject.id} className="min-w-36 px-4 py-3">
                <span className="block">{subject.subject_name}</span>
                <span className="font-normal text-default-400">
                  Max {formatNumber(subject.max_marks)}
                </span>
              </th>
            ))}
            <th className="px-4 py-3">Total Marks</th>
            <th className="px-4 py-3">Percentage</th>
            <th className="px-4 py-3">Grade</th>
            <th className="px-4 py-3">Attendance</th>
            <th className="px-4 py-3">Result</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-default-100">
          {data.calculated_results.map(result => (
            <tr key={result.student_id}>
              <td className="px-4 py-3 font-semibold text-default-900">
                {data.ranking_generated_at && data.exam.enable_student_ranking && result.rank > 0
                  ? `#${result.rank}`
                  : '—'}
              </td>
              <td className="px-4 py-3">
                <span className="font-medium text-default-900">{result.name}</span>
                <span className="block text-xs text-default-500">
                  {result.roll_number || result.student_code || '—'}
                </span>
              </td>
              {data.subjects.map(subject => {
                const subjectResult = result.subject_results.find(item => item.exam_id === subject.id);
                return (
                  <td key={subject.id} className="whitespace-nowrap px-4 py-3">
                    {!subjectResult ? (
                      '—'
                    ) : subjectResult.result_status === 'absent' ? (
                      <span className="text-amber-700">Absent</span>
                    ) : (
                      `${formatNumber(subjectResult.obtained_marks ?? 0)} / ${formatNumber(subjectResult.max_marks)}`
                    )}
                  </td>
                );
              })}
              <td className="px-4 py-3">
                {formatNumber(result.total_marks)} / {formatNumber(result.max_marks)}
              </td>
              <td className="px-4 py-3">{formatNumber(result.percentage)}%</td>
              <td className="px-4 py-3 font-semibold">{result.grade}</td>
              <td className="px-4 py-3">
                {result.attended_subject_count} / {result.subject_count}
                {result.absent_subject_count > 0 && (
                  <span className="block text-xs text-amber-700">
                    {result.absent_subject_count} absent
                  </span>
                )}
              </td>
              <td className="px-4 py-3">
                <span
                  className={`rounded-full px-2 py-1 text-xs font-medium ${
                    result.result_status === 'pass'
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-rose-50 text-rose-700'
                  }`}
                >
                  {result.result_status === 'pass' ? 'Pass' : 'Fail'}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </section>
);

export default ExamCalculatedResultsTable;
