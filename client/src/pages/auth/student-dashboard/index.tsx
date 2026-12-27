import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BellRing, BookOpen, CalendarClock, CalendarDays, GraduationCap, Megaphone, UserRound } from 'lucide-react';
import PageMeta from '@/components/PageMeta';
import type { StudentLoginResult } from '@/interfaces/studentInterface';
import { getStudentPortalProfile } from '@/store/studentStore';
import { getStudentAnnouncements, type Announcement } from '@/services/announcementService';
import { sanitizeRichHtml } from '@/utils/sanitizeRichHtml';

const formatAnnouncementDate = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
};

const StudentDashboard = () => {
  const navigate = useNavigate();
  const [student, setStudent] = useState<StudentLoginResult | null>(null);
  const [hasApprovedEnrollment, setHasApprovedEnrollment] = useState(false);
  const [statusRefreshError, setStatusRefreshError] = useState('');
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [announcementsLoading, setAnnouncementsLoading] = useState(true);
  const [announcementsError, setAnnouncementsError] = useState('');

  useEffect(() => {
    const token = localStorage.getItem('studentToken');
    const savedStudent = localStorage.getItem('studentUser');
    if (!token || !savedStudent) {
      navigate('/student/login', { replace: true });
      return;
    }
    try {
      const sessionStudent = JSON.parse(savedStudent) as StudentLoginResult;
      setStudent(sessionStudent);
      setHasApprovedEnrollment(['approved', 'admitted'].includes(String(sessionStudent.application_status || '').toLowerCase()));
      let active = true;
      let requestPending = false;
      const refreshApplicationStatus = async () => {
        if (requestPending || document.visibilityState === 'hidden') return;
        requestPending = true;
        try {
          const profileData = await getStudentPortalProfile();
          if (!active || !profileData.student?.application_status) return;
          const applicationStatus = profileData.student.application_status;
          setStudent(current => current ? { ...current, application_status: applicationStatus } : current);
          setHasApprovedEnrollment(['approved', 'admitted'].includes(applicationStatus.toLowerCase()));
          setStatusRefreshError('');
          const currentStudent = JSON.parse(localStorage.getItem('studentUser') || '{}') as StudentLoginResult;
          localStorage.setItem('studentUser', JSON.stringify({
            ...currentStudent,
            application_status: applicationStatus,
          }));
          window.dispatchEvent(new Event('student-status-updated'));
        } catch {
          if (active) setStatusRefreshError('Could not refresh the latest application status.');
        } finally {
          requestPending = false;
        }
      };

      void refreshApplicationStatus();
      const refreshOnFocus = () => void refreshApplicationStatus();
      const refreshOnVisibility = () => {
        if (document.visibilityState === 'visible') void refreshApplicationStatus();
      };
      const refreshInterval = window.setInterval(() => void refreshApplicationStatus(), 30_000);
      window.addEventListener('focus', refreshOnFocus);
      document.addEventListener('visibilitychange', refreshOnVisibility);
      return () => {
        active = false;
        window.clearInterval(refreshInterval);
        window.removeEventListener('focus', refreshOnFocus);
        document.removeEventListener('visibilitychange', refreshOnVisibility);
      };
    } catch {
      localStorage.removeItem('studentToken');
      localStorage.removeItem('studentUser');
      navigate('/student/login', { replace: true });
    }
  }, [navigate]);

  useEffect(() => {
    let active = true;
    getStudentAnnouncements()
      .then(items => { if (active) setAnnouncements(items); })
      .catch((reason: unknown) => {
        if (active) {
          setAnnouncementsError(reason instanceof Error ? reason.message : 'Unable to load announcements.');
        }
      })
      .finally(() => { if (active) setAnnouncementsLoading(false); });
    return () => { active = false; };
  }, []);

  if (!student) return null;

  const status = student.application_status.replace(/_/g, ' ');
  return (
    <>
      <PageMeta title="Student Dashboard" />
      <main className="bg-default-100">
        <div className="mx-auto max-w-7xl px-5 py-10 sm:px-8">
          <section className="rounded-xl bg-gradient-to-r from-blue-900 to-blue-700 p-7 text-white shadow-sm sm:p-10">
            <p className="text-sm font-medium text-blue-200">STUDENT DASHBOARD</p>
            <h1 className="mt-2 text-3xl font-semibold">Welcome, {student.name}</h1>
            <p className="mt-2 text-blue-100">Here is the latest information about your admission application.</p>
          </section>

          <section className="mt-8 grid gap-5 md:grid-cols-2 xl:grid-cols-4">
            <article className="rounded-xl border border-default-200 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-3 text-primary"><BookOpen className="size-5" /><h2 className="text-sm font-medium text-default-500">Application reference</h2></div>
              <p className="mt-4 text-lg font-semibold text-default-900">{student.application_no}</p>
            </article>
            <article className="rounded-xl border border-default-200 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-3 text-primary"><CalendarDays className="size-5" /><h2 className="text-sm font-medium text-default-500">Application status</h2></div>
              <p className="mt-4 inline-flex rounded-full bg-blue-50 px-3 py-1 text-sm font-semibold capitalize text-blue-700">{status}</p>
              {statusRefreshError && <p role="status" className="mt-2 text-xs text-amber-700">{statusRefreshError}</p>}
            </article>
            <article className="rounded-xl border border-default-200 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-3 text-primary"><GraduationCap className="size-5" /><h2 className="text-sm font-medium text-default-500">Programme</h2></div>
              <p className="mt-4 text-lg font-semibold text-default-900">{student.course_name || 'Pending allocation'}</p>
            </article>
            <article className="rounded-xl border border-default-200 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-3 text-primary"><UserRound className="size-5" /><h2 className="text-sm font-medium text-default-500">Student email</h2></div>
              <p className="mt-4 break-all text-base font-semibold text-default-900">{student.email}</p>
            </article>
          </section>

          {hasApprovedEnrollment && (
            <Link
              to="/student/enrolled-courses"
              className="mt-5 flex items-center justify-between gap-4 rounded-xl border border-primary/20 bg-white p-5 shadow-sm transition hover:border-primary/50 hover:shadow"
            >
              <div className="flex items-center gap-3">
                <span className="rounded-lg bg-primary/10 p-2.5 text-primary"><BookOpen className="size-5" /></span>
                <div>
                  <h2 className="font-semibold text-default-900">Enrolled Courses & Batches</h2>
                  <p className="mt-1 text-sm text-default-500">View your course, branch, batch schedule, classroom and teacher details.</p>
                </div>
              </div>
              <span className="shrink-0 text-sm font-semibold text-primary">View details</span>
            </Link>
          )}

          <section className="mt-8 rounded-xl border border-default-200 bg-white p-6 shadow-sm sm:p-8">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <span className="rounded-lg bg-primary/10 p-2.5 text-primary"><BellRing className="size-5" /></span>
                <div>
                  <h2 className="font-semibold text-default-900">Institute announcements</h2>
                  <p className="mt-1 text-sm text-default-500">The latest updates from your institute.</p>
                </div>
              </div>
              <Link to="/student/announcements" className="shrink-0 text-sm font-semibold text-primary hover:underline">
                View all
              </Link>
            </div>
            <div className="mt-5 divide-y divide-default-200">
              {announcementsLoading ? (
                <p className="py-3 text-sm text-default-500">Loading announcements...</p>
              ) : announcementsError ? (
                <p role="alert" className="py-3 text-sm text-red-600">{announcementsError}</p>
              ) : announcements.length === 0 ? (
                <div className="flex items-center gap-2 py-3 text-sm text-default-500">
                  <Megaphone className="size-4" />No current announcements.
                </div>
              ) : announcements.slice(0, 3).map(announcement => (
                <article key={announcement.id} className="py-4 first:pt-0 last:pb-0">
                  <h3 className="font-medium text-default-900">{announcement.title}</h3>
                  <div
                    className="prose prose-sm mt-1 line-clamp-3 max-w-none break-words text-default-600 [&_p]:m-0 [&_ul]:my-1 [&_ol]:my-1"
                    dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(announcement.message) }}
                  />
                  <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-default-500">
                    <CalendarClock className="size-3.5" />{formatAnnouncementDate(announcement.published_at)}
                  </p>
                </article>
              ))}
            </div>
          </section>

          <section className="mt-8 rounded-xl border border-default-200 bg-white p-6 shadow-sm sm:p-8">
            <h2 className="text-lg font-semibold text-default-900">Admission details</h2>
            <dl className="mt-5 grid gap-5 text-sm sm:grid-cols-2">
              <div><dt className="text-default-500">Branch</dt><dd className="mt-1 font-medium text-default-900">{student.branch_name || 'Not selected'}</dd></div>
              <div><dt className="text-default-500">Batch</dt><dd className="mt-1 font-medium text-default-900">{student.batch_name || 'Not selected'}</dd></div>
            </dl>
            <p className="mt-6 border-t border-default-200 pt-5 text-sm text-default-500">For application updates or assistance, please contact {student.institute_name}.</p>
          </section>
        </div>
      </main>
    </>
  );
};

export default StudentDashboard;
