import { useEffect, useState } from 'react';
import PageMeta from '@/components/PageMeta';

import { getAttendanceReportSummary } from '@/services/attendanceService';
import { showError } from '@/utils/swal';

const ReportsPage = () => {
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [summary, setSummary] = useState<{
    students: Record<string, string>;
    teachers: Record<string, string>;
    staff: Record<string, string>;
  } | null>(null);

  useEffect(() => {
    getAttendanceReportSummary(date)
      .then(setSummary)
      .catch((error: unknown) => void showError('Load Failed', error instanceof Error ? error.message : 'Unable to load reports'));
  }, [date]);

  const cards = summary ? [
    ['Students Present', summary.students.present || '0'],
    ['Students Absent', summary.students.absent || '0'],
    ['Students Late', summary.students.late || '0'],
    ['Students on Leave', summary.students.leave_count || '0'],
    ['Teachers Present', summary.teachers.present || '0'],
    ['Teachers Absent', summary.teachers.absent || '0'],
    ['Staff Present', summary.staff.present || '0'],
    ['Staff Absent', summary.staff.absent || '0'],
  ] : [];

  return (
    <>
      <PageMeta title="Attendance Reports" />
      <main className="space-y-5">
        <div className="flex flex-wrap items-center justify-end gap-3">
          <input className="form-input" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
        </div>
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {cards.map(([label, value]) => (
            <div className="card p-4" key={label}>
              <p className="text-sm text-default-500">{label}</p>
              <p className="mt-1 text-2xl font-semibold text-default-900">{value}</p>
            </div>
          ))}
        </section>
      </main>
    </>
  );
};

export default ReportsPage;
