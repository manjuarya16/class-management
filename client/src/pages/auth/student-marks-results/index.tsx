import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, CircleCheck, Clock3, Download, Eye, FileText, TrendingUp } from 'lucide-react';
import StudentPortalPage from '@/pages/auth/student-portal/StudentPortalPage';
import { getStudentExamSchedules, getStudentPublishedResults } from '@/store/studentStore';
import type {
  StudentPortalExamSchedule as StudentExamSchedule,
  StudentPublishedExamResult,
  StudentResultExaminationGroup as ExaminationGroup,
  StudentResultListItem as ResultListItem,
} from '@/interfaces/studentInterface';
import { downloadReportCard } from './reportCard';

const dateKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`;

const formatMonthYear = (value: string | null) => {
  if (!value) return '—';
  const date = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(undefined, {
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(date);
};

const getScheduleGroupKey = (schedule: StudentExamSchedule) =>
  JSON.stringify([
    schedule.title,
    schedule.course_id,
    schedule.batch_id || '',
    schedule.exam_type_id || '',
    schedule.academic_year || '',
    [...(schedule.branch_ids?.length
      ? schedule.branch_ids
      : schedule.branch_id
        ? [schedule.branch_id]
        : [])].sort(),
  ]);

const StudentMarksResults = () => {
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
            reason instanceof Error ? reason.message : 'Unable to load marks and results.'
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

  const resultRows = useMemo(() => {
    const groups = new Map<string, ExaminationGroup>();
    schedules.forEach(schedule => {
      const key = getScheduleGroupKey(schedule);
      const group = groups.get(key) || { key, schedules: [], dates: [] };
      group.schedules.push(schedule);
      groups.set(key, group);
    });

    groups.forEach(group => {
      group.schedules.sort((left, right) =>
        (left.exam_date || '').localeCompare(right.exam_date || '')
      );
      group.dates = group.schedules
        .map(schedule => schedule.exam_date?.slice(0, 10) || '')
        .filter(Boolean)
        .sort();
    });

    const scheduleGroups = Array.from(groups.values());
    const publishedIds = new Set(results.map(result => result.exam_id));
    const publishedRows: ResultListItem[] = results.map(result => {
      const group = scheduleGroups.find(item =>
        item.schedules.some(schedule => schedule.id === result.exam_id)
      );
      const firstDate = group?.dates[0] || result.exam_date;
      const lastDate = group?.dates[group.dates.length - 1] || firstDate;
      return {
        examId: result.exam_id,
        title: result.exam_title,
        date:
          firstDate && lastDate && firstDate !== lastDate
            ? `${formatMonthYear(firstDate)} – ${formatMonthYear(lastDate)}`
            : formatMonthYear(firstDate),
        sortDate: lastDate || '',
        result,
      };
    });

    const today = dateKey(new Date());
    const pendingRows: ResultListItem[] = scheduleGroups
      .filter(group => {
        const isCancelled = group.schedules.some(schedule =>
          ['cancelled', 'canceled'].includes(schedule.status.toLowerCase())
        );
        const hasPublishedResult = group.schedules.some(schedule =>
          publishedIds.has(schedule.id)
        );
        return (
          !isCancelled &&
          !hasPublishedResult &&
          group.dates.length > 0 &&
          group.dates.every(date => date < today)
        );
      })
      .map(group => {
        const firstDate = group.dates[0] || '';
        const lastDate = group.dates[group.dates.length - 1] || firstDate;
        const firstSchedule = group.schedules[0]!;
        return {
          examId: firstSchedule.id,
          title: firstSchedule.title,
          date:
            firstDate !== lastDate
              ? `${formatMonthYear(firstDate)} – ${formatMonthYear(lastDate)}`
              : formatMonthYear(firstDate),
          sortDate: lastDate,
          result: null,
        };
      });

    return [...publishedRows, ...pendingRows].sort((left, right) =>
      right.sortDate.localeCompare(left.sortDate)
    );
  }, [results, schedules]);

  const summary = useMemo(() => {
    const publishedPercentages = results.map(result => Number(result.percentage));
    return {
      totalAttended: resultRows.length,
      published: results.length,
      pending: resultRows.filter(row => row.result === null).length,
      averagePercentage: publishedPercentages.length
        ? publishedPercentages.reduce((total, percentage) => total + percentage, 0) /
          publishedPercentages.length
        : null,
    };
  }, [resultRows, results]);

  return (
    <StudentPortalPage
      title="Marks and Results"
      description="Review your examination results and download published report cards."
    >
      {student => (
        <div className="space-y-5">
          {loading ? (
            <div className="card p-5 text-sm text-default-500">Loading marks and results...</div>
          ) : error ? (
            <div className="card p-5 text-sm text-red-600" role="alert">
              {error}
            </div>
          ) : (
            <>
              <section
                className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
                aria-label="Marks and results summary"
              >
                {[
                  {
                    label: 'Total Exams Attended',
                    value: summary.totalAttended,
                    Icon: CalendarDays,
                    style: 'bg-primary/10 text-primary',
                  },
                  {
                    label: 'Results Published',
                    value: summary.published,
                    Icon: CircleCheck,
                    style: 'bg-emerald-50 text-emerald-600',
                  },
                  {
                    label: 'Results Pending',
                    value: summary.pending,
                    Icon: Clock3,
                    style: 'bg-amber-50 text-amber-600',
                  },
                  {
                    label: 'Average Percentage',
                    value:
                      summary.averagePercentage === null
                        ? '—'
                        : `${new Intl.NumberFormat(undefined, {
                            maximumFractionDigits: 2,
                          }).format(summary.averagePercentage)}%`,
                    Icon: TrendingUp,
                    style: 'bg-violet-50 text-violet-600',
                  },
                ].map(item => (
                  <article key={item.label} className="card flex items-center justify-between p-4">
                    <div>
                      <p className="text-xs text-default-500">{item.label}</p>
                      <p className="mt-1 text-xl font-semibold text-default-900">{item.value}</p>
                    </div>
                    <span
                      className={`flex size-10 items-center justify-center rounded-lg ${item.style}`}
                    >
                      <item.Icon className="size-5" />
                    </span>
                  </article>
                ))}
              </section>

              <section className="card overflow-hidden" aria-labelledby="student-result-list-title">
                <div className="border-b border-default-200 px-4 py-3 sm:px-5">
                  <h2
                    id="student-result-list-title"
                    className="font-semibold text-default-900"
                  >
                    Examination Results
                  </h2>
                </div>
                {resultRows.length === 0 ? (
                  <div className="p-8 text-center">
                    <FileText className="mx-auto size-9 text-default-300" />
                    <h3 className="mt-3 font-semibold text-default-900">
                      No examination results yet
                    </h3>
                    <p className="mt-1 text-sm text-default-500">
                      Your results will appear here after you complete an examination.
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[640px] text-left text-sm">
                      <thead className="bg-default-50 text-xs font-semibold text-default-600">
                        <tr>
                          <th className="px-4 py-3">Examination</th>
                          <th className="px-4 py-3">Date</th>
                          <th className="px-4 py-3">Result Status</th>
                          <th className="px-4 py-3 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-default-100">
                        {resultRows.map(row => (
                          <tr key={row.examId} className="hover:bg-default-50">
                            <td className="px-4 py-3 font-medium text-default-900">
                              <Link
                                to={`/student/marks-results/${encodeURIComponent(row.examId)}`}
                                className="hover:text-primary hover:underline"
                              >
                                {row.title}
                              </Link>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-default-600">
                              {row.date}
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                                  row.result
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : 'bg-amber-50 text-amber-700'
                                }`}
                              >
                                {row.result ? 'Published' : 'Pending'}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center justify-end gap-2">
                                <Link
                                  to={`/student/marks-results/${encodeURIComponent(row.examId)}`}
                                  className="btn h-8 gap-1.5 border border-default-200 bg-white px-2.5 text-xs text-default-700 hover:bg-default-50"
                                >
                                  <Eye className="size-3.5" />
                                  {row.result ? 'View Result' : 'View'}
                                </Link>
                                {row.result && (
                                  <button
                                    type="button"
                                    onClick={() => downloadReportCard(row.result!, student)}
                                    className="btn h-8 gap-1.5 bg-primary px-2.5 text-xs text-white"
                                  >
                                    <Download className="size-3.5" />
                                    Download Report
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      )}
    </StudentPortalPage>
  );
};

export default StudentMarksResults;
