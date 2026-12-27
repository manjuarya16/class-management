import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  LuAward,
  LuBookOpen,
  LuCalendarCheck,
  LuCalendarClock,
  LuClipboardCheck,
  LuFileUp,
  LuGauge,
  LuLayers,
  LuMegaphone,
  LuTrendingUp,
  LuUsers,
} from 'react-icons/lu';
import AttendanceQrCode from '@/components/AttendanceQrCode';
import PageMeta from '@/components/PageMeta';
import { showError } from '@/utils/swal';
import { getFullPhotoUrl } from '@/store/admissionStore';
import { getTeacherDashboard } from '@/store/teacherPortalStore';
import { getEmployeeAttendanceQrToken } from '@/services/attendanceService';
import type { TeacherDashboardData } from '@/interfaces/teacherPortalInterface';
import { usePermissions } from '@/utils/permissions';

const TeacherDashboardPage = () => {
  const { can } = usePermissions();
  const [data, setData] = useState<TeacherDashboardData | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;
    getTeacherDashboard()
      .then(res => {
        if (active) setData(res);
      })
      .catch(err => {
        if (active) showError('Load Failed', err instanceof Error ? err.message : 'Unable to load Teacher Dashboard');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (isLoading) {
    return <div className="card p-6 text-sm text-default-500">Loading Teacher Dashboard...</div>;
  }

  const profile = data?.profile;
  const stats = data?.stats;
  const photoSrc = getFullPhotoUrl(profile?.photo_url);
  const loadPct =
    stats && stats.max_weekly_hours > 0
      ? Math.round((stats.weekly_hours / stats.max_weekly_hours) * 100)
      : 0;

  return (
    <>
      <PageMeta title="Teacher Dashboard | Teacher Portal" />
      <main className="space-y-6">
        {/* Welcome Header */}
        <div className="rounded-xl border border-default-200 bg-white p-5 shadow-sm flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-4">
            {photoSrc ? (
              <img src={photoSrc} alt={profile?.full_name} className="size-14 rounded-full object-cover border border-default-200" />
            ) : (
              <div className="flex size-14 items-center justify-center rounded-full bg-blue-100 text-base font-bold text-blue-700">
                {(profile?.full_name || 'TF').slice(0, 2).toUpperCase()}
              </div>
            )}
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold text-default-900">
                  Welcome, {profile?.full_name || 'Faculty'}
                </h1>
                {profile?.employee_id && (
                  <span className="rounded-full bg-blue-50 px-2.5 py-0.5 font-mono text-xs font-semibold text-blue-700">
                    {profile.employee_id}
                  </span>
                )}
              </div>
              <p className="text-xs text-default-500 mt-0.5">
                {profile?.designation || 'Teacher'} {profile?.department ? `• ${profile.department}` : ''} • Today is{' '}
                <b>{data?.today_weekday_name}</b>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {can('attendance', 'can_view') && (
              <Link to="/teacher/attendance" className="btn bg-primary text-white hover:bg-primary/90">
                <LuCalendarCheck className="me-1.5 size-4" /> Mark Attendance
              </Link>
            )}
            {can('teacher_portal', 'can_add') && (
              <Link to="/teacher/study-materials" className="btn border border-default-200 bg-white text-default-700 hover:bg-default-50">
                <LuFileUp className="me-1.5 size-4" /> Upload Material
              </Link>
            )}
          </div>
        </div>

        <AttendanceQrCode
          title="My teacher attendance QR code"
          description="Show this code to your institution administrator or attendance scanner for daily check-in and check-out."
          issueToken={getEmployeeAttendanceQrToken}
          autoRefresh={false}
        />

        {/* Empty Allocation Notice */}
        {(stats?.assigned_courses ?? 0) === 0 && (stats?.assigned_batches ?? 0) === 0 && (
          <div className="rounded-xl border border-dashed border-default-300 bg-white px-5 py-4 text-center text-sm text-default-500">
            No courses or batches assigned yet.
          </div>
        )}

        {/* KPI Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <Link to="/teacher/courses" className="rounded-xl border border-default-200 bg-white p-4 shadow-sm hover:border-blue-300 transition">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-default-500">Assigned Courses</span>
              <LuBookOpen className="size-5 text-primary" />
            </div>
            <p className="mt-2 text-2xl font-bold text-default-900">{stats?.assigned_courses ?? 0}</p>
          </Link>

          <Link to="/teacher/batches" className="rounded-xl border border-default-200 bg-white p-4 shadow-sm hover:border-blue-300 transition">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-default-500">Assigned Batches</span>
              <LuLayers className="size-5 text-primary" />
            </div>
            <p className="mt-2 text-2xl font-bold text-default-900">{stats?.assigned_batches ?? 0}</p>
          </Link>

          <Link to="/teacher/students" className="rounded-xl border border-default-200 bg-white p-4 shadow-sm hover:border-blue-300 transition">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-default-500">My Students</span>
              <LuUsers className="size-5 text-emerald-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-default-900">{stats?.total_students ?? 0}</p>
          </Link>

          <Link to="/teacher/timetable" className="rounded-xl border border-default-200 bg-white p-4 shadow-sm hover:border-blue-300 transition">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-default-500">Weekly Teaching Load</span>
              <LuGauge className="size-5 text-purple-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-default-900">
              {stats?.weekly_hours ?? 0} <span className="text-sm font-normal text-default-500">/ {stats?.max_weekly_hours ?? 24} hrs ({loadPct}%)</span>
            </p>
          </Link>

          <Link to="/teacher/assignments" className="rounded-xl border border-default-200 bg-white p-4 shadow-sm hover:border-blue-300 transition">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-default-500">Pending Evaluations</span>
              <LuClipboardCheck className="size-5 text-amber-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-default-900">{stats?.pending_evaluations ?? 0}</p>
          </Link>
        </div>

        {/* Quick Portal Shortcuts */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
          {[
            { label: 'Courses', to: '/teacher/courses', icon: LuBookOpen, moduleKey: 'courses' },
            { label: 'Batches', to: '/teacher/batches', icon: LuLayers, moduleKey: 'batches' },
            { label: 'Timetable', to: '/teacher/timetable', icon: LuCalendarClock, moduleKey: 'teacher_portal' },
            { label: 'Students', to: '/teacher/students', icon: LuUsers, moduleKey: 'students' },
            { label: 'Attendance', to: '/teacher/attendance', icon: LuCalendarCheck, moduleKey: 'attendance' },
            { label: 'Exams & Marks', to: '/teacher/exams', icon: LuAward, moduleKey: 'examinations' },
            { label: 'Assignments', to: '/teacher/assignments', icon: LuClipboardCheck, moduleKey: 'learning' },
            { label: 'Performance', to: '/teacher/performance', icon: LuTrendingUp, moduleKey: 'examinations' },
          ]
            .filter(item => can(item.moduleKey, 'can_view'))
            .map(item => {
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                className="flex flex-col items-center justify-center gap-2 rounded-xl border border-default-200 bg-white p-3.5 text-center text-xs font-semibold text-default-700 shadow-2xs hover:border-blue-400 hover:text-primary transition"
              >
                <Icon className="size-5 text-primary" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>

        <div className="grid gap-5 lg:grid-cols-2">
          {/* Today's Classes */}
          <section className="rounded-xl border border-default-200 bg-white overflow-hidden shadow-sm">
            <div className="flex items-center justify-between border-b border-default-200 bg-default-50 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <LuCalendarClock className="size-4 text-primary" />
                <h2 className="text-sm font-bold text-default-900">Today&apos;s Classes ({data?.today_weekday_name})</h2>
              </div>
              <Link to="/teacher/timetable" className="text-xs font-semibold text-primary hover:underline">
                Full Weekly Timetable
              </Link>
            </div>
            <div className="p-4">
              {data?.today_schedule && data.today_schedule.length > 0 ? (
                <div className="space-y-2.5">
                  {data.today_schedule.map(sl => (
                    <div key={sl.id} className="flex items-center justify-between rounded-lg border border-default-150 bg-default-50/50 px-3.5 py-2.5 text-xs">
                      <div>
                        <p className="font-bold text-default-900">{sl.batch_name || 'Batch'} {sl.subject_name ? `• ${sl.subject_name}` : ''}</p>
                        <p className="text-default-500">{sl.course_name || 'Course'} {sl.room_no ? `• ${sl.room_no}` : ''}</p>
                        {sl.is_substitution_assignment && (
                          <p className="mt-1 text-[10px] font-semibold text-blue-700">Substitute lecture</p>
                        )}
                      </div>
                      <span className="rounded-md bg-blue-50 px-2.5 py-1 font-mono font-semibold text-blue-700">
                        {sl.start_time} – {sl.end_time}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="py-8 text-center text-xs text-default-500">No timetable classes scheduled for today.</p>
              )}
            </div>
          </section>

          {/* Recent Announcements */}
          <section className="rounded-xl border border-default-200 bg-white overflow-hidden shadow-sm">
            <div className="flex items-center justify-between border-b border-default-200 bg-default-50 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <LuMegaphone className="size-4 text-primary" />
                <h2 className="text-sm font-bold text-default-900">Announcements &amp; Notifications</h2>
              </div>
              <Link to="/teacher/announcements" className="text-xs font-semibold text-primary hover:underline">
                View All
              </Link>
            </div>
            <div className="p-4">
              {data?.recent_announcements && data.recent_announcements.length > 0 ? (
                <div className="space-y-2.5">
                  {data.recent_announcements.map(ann => (
                    <div key={ann.id} className="rounded-lg border border-default-150 px-3.5 py-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-default-900">{ann.title}</span>
                        <span className="rounded bg-default-100 px-2 py-0.5 text-[10px] uppercase text-default-600">
                          {ann.priority || 'normal'}
                        </span>
                      </div>
                      <p className="mt-1 text-default-600 line-clamp-2">{ann.content}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="py-8 text-center text-xs text-default-500">No recent announcements.</p>
              )}
            </div>
          </section>
        </div>
      </main>
    </>
  );
};

export default TeacherDashboardPage;
