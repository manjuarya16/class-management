import { useEffect, useState } from 'react';
import AttendanceQrCode from '@/components/AttendanceQrCode';
import StudentPortalPage from '@/pages/auth/student-portal/StudentPortalPage';
import {
  getStudentAttendanceQrToken,
  getStudentPortalAttendance,
  type StudentPortalAttendanceEntry,
  type StudentDailyAttendance,
} from '@/services/attendanceService';
import type { StudentAttendanceSummary as AttendanceSummary } from '@/interfaces/studentInterface';

const StudentAttendance = () => {
  const [attendance, setAttendance] = useState<StudentPortalAttendanceEntry[]>([]);
  const [dailyAttendance, setDailyAttendance] = useState<StudentDailyAttendance | null>(null);
  const [summary, setSummary] = useState<AttendanceSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    getStudentPortalAttendance()
      .then((data) => {
        if (!active) return;
        setAttendance(data.attendance);
        setDailyAttendance(data.daily_attendance);
        setSummary(data.summary);
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : 'Unable to load attendance.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  return (
    <StudentPortalPage title="My Attendance" description="View campus check-in/out and lecture attendance history.">
      {() => (
        <div className="space-y-5">
          {error && <p role="alert" className="rounded-lg bg-danger/10 p-3 text-sm text-danger">{error}</p>}
          <AttendanceQrCode
            title="My attendance QR code"
            description="This permanent code matches your student ID card. Show it at campus entry and exit; your teacher records attendance for each lecture."
            issueToken={getStudentAttendanceQrToken}
            autoRefresh={false}
          />
          <section className="card p-4">
            <h2 className="font-semibold">Campus check-in / check-out today</h2>
            {dailyAttendance ? (
              <div className="mt-3 grid gap-3 text-sm sm:grid-cols-3">
                <p><span className="text-default-500">Date: </span>{dailyAttendance.attendance_date}</p>
                <p><span className="text-default-500">Check-in: </span>{new Date(dailyAttendance.check_in_time).toLocaleTimeString()}</p>
                <p><span className="text-default-500">Check-out: </span>{dailyAttendance.check_out_time
                  ? new Date(dailyAttendance.check_out_time).toLocaleTimeString()
                  : 'Not recorded yet'}</p>
              </div>
            ) : (
              <p className="mt-2 text-sm text-default-500">Your campus check-in has not been recorded today.</p>
            )}
          </section>
          {summary && (
            <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {[
                ['Attendance', `${summary.attendance_percentage}%`],
                ['Present', summary.present],
                ['Absent', summary.absent],
                ['Late', summary.late],
              ].map(([label, value]) => (
                <article key={label} className="card p-4">
                  <p className="text-sm text-default-500">{label}</p>
                  <p className="mt-2 text-2xl font-semibold text-default-900">{value}</p>
                </article>
              ))}
            </section>
          )}
          <section className="card p-4">
            <h2 className="mb-3 font-semibold">Subject-wise Lecture Attendance</h2>
            {loading ? (
              <p className="py-8 text-center text-sm text-default-500">Loading attendance...</p>
            ) : attendance.length === 0 ? (
              <p className="py-8 text-center text-sm text-default-500">No attendance records have been marked yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-default-50 text-xs text-default-500">
                    <tr>
                      <th className="px-3 py-2.5">Date</th>
                      <th className="px-3 py-2.5">Course / Batch</th>
                      <th className="px-3 py-2.5">Subject</th>
                      <th className="px-3 py-2.5">Teacher</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3 py-2.5">Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-default-100">
                    {attendance.map((entry, index) => (
                      <tr key={`${entry.attendance_date}-${entry.subject_name || 'daily'}-${entry.lecture_start_time || index}`}>
                        <td className="px-3 py-2.5">{entry.attendance_date}</td>
                        <td className="px-3 py-2.5">{[entry.course_name, entry.batch_name].filter(Boolean).join(' / ') || '—'}</td>
                        <td className="px-3 py-2.5">
                          {entry.subject_name || 'Daily'}
                          {entry.lecture_start_time && (
                            <span className="block text-xs text-default-500">
                              {entry.lecture_start_time.slice(0, 5)}–{entry.lecture_end_time?.slice(0, 5)}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5">{entry.teacher_name || '—'}</td>
                        <td className="px-3 py-2.5 capitalize">{entry.status.replace('_', ' ')}</td>
                        <td className="px-3 py-2.5">{entry.remarks || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </StudentPortalPage>
  );
};

export default StudentAttendance;
