import { useEffect, useState } from 'react';
import { LuChevronLeft, LuChevronRight } from 'react-icons/lu';
import Pagination from '@/components/Pagination';
import { usePagination } from '@/components/usePagination';
import AttendanceQrCode from '@/components/AttendanceQrCode';

import PageMeta from '@/components/PageMeta';
import {
  getEmployeeAttendanceQrToken,
  getMyEmployeeAttendance,
  type EmployeeAttendanceHistoryEntry,
} from '@/services/attendanceService';

type AttendanceSummary = {
  total: number;
  present: number;
  absent: number;
  late: number;
  leave: number;
  half_day: number;
};

const formatTime = (value?: string | null) => value
  ? new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  : '—';

const MyAttendancePage = () => {
  const [year, setYear] = useState(new Date().getFullYear());
  const [category, setCategory] = useState<'teacher' | 'staff'>('staff');
  const [attendance, setAttendance] = useState<EmployeeAttendanceHistoryEntry[]>([]);
  const [summary, setSummary] = useState<AttendanceSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const {
    currentPage,
    pageItems: pageAttendance,
    pageSize,
    setPage,
    totalItems,
  } = usePagination(attendance);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    getMyEmployeeAttendance(year)
      .then((data) => {
        if (!active) return;
        setCategory(data.category);
        setAttendance(data.attendance);
        setSummary(data.summary);
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : 'Unable to load attendance.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [year]);

  return (
    <>
      <PageMeta title="My Attendance" />
      <main className="space-y-5">
        <AttendanceQrCode
          title="My employee attendance QR code"
          description="Use this permanent code for daily check-in and check-out. Show it to your institution administrator."
          issueToken={getEmployeeAttendanceQrToken}
          autoRefresh={false}
        />
        <section className="card p-4">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h2 className="font-semibold capitalize">{category} Attendance</h2>
              <p className="text-sm text-default-500">Your attendance records for {year}</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="btn size-9 border border-default-200"
                aria-label="Previous year"
                disabled={year <= 1900}
                onClick={() => {
                  setPage(1);
                  setYear((current) => current - 1);
                }}
              >
                <LuChevronLeft className="size-4" />
              </button>
              <span className="min-w-12 text-center font-semibold">{year}</span>
              <button
                type="button"
                className="btn size-9 border border-default-200"
                aria-label="Next year"
                disabled={year >= 9998}
                onClick={() => {
                  setPage(1);
                  setYear((current) => current + 1);
                }}
              >
                <LuChevronRight className="size-4" />
              </button>
            </div>
          </div>
          {error && <p role="alert" className="mb-4 rounded-lg bg-danger/10 p-3 text-sm text-danger">{error}</p>}
          {summary && (
            <div className="mb-5 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {([
                ['Total', summary.total],
                ['Present', summary.present],
                ['Absent', summary.absent],
                ['Late', summary.late],
                ['Leave', summary.leave],
                ['Half day', summary.half_day],
              ] as const).map(([label, count]) => (
                <article key={label} className="rounded-lg border border-default-200 p-3">
                  <p className="text-xs text-default-500">{label}</p>
                  <p className="mt-1 text-xl font-semibold text-default-900">{count}</p>
                </article>
              ))}
            </div>
          )}
          {loading ? (
            <p className="py-8 text-center text-sm text-default-500">Loading attendance...</p>
          ) : attendance.length === 0 ? (
            <p className="py-8 text-center text-sm text-default-500">No attendance records were found for {year}.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-start text-sm">
                <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                  <tr>
                    <th className="px-3 py-2.5">Date</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5">Check in</th>
                    <th className="px-3 py-2.5">Check out</th>
                    <th className="px-3 py-2.5">Working time</th>
                    <th className="px-3 py-2.5">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-default-100 text-sm text-default-800">
                  {pageAttendance.map((entry) => (
                    <tr key={entry.attendance_date}>
                      <td className="px-3 py-2.5">{entry.attendance_date}</td>
                      <td className="px-3 py-2.5 capitalize">{entry.status.replace('_', ' ')}</td>
                      <td className="px-3 py-2.5">{formatTime(entry.check_in_time)}</td>
                      <td className="px-3 py-2.5">{formatTime(entry.check_out_time)}</td>
                      <td className="px-3 py-2.5">{Math.floor(entry.working_minutes / 60)}h {entry.working_minutes % 60}m</td>
                      <td className="px-3 py-2.5">{entry.remarks || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {!loading && (
            <Pagination
              currentPage={currentPage}
              pageSize={pageSize}
              totalItems={totalItems}
              onPageChange={setPage}
            />
          )}
        </section>
      </main>
    </>
  );
};

export default MyAttendancePage;
