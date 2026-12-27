import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, BellRing, CalendarClock, Megaphone } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import StudentPortalPage from '@/pages/auth/student-portal/StudentPortalPage';
import { getStudentAnnouncements, type Announcement } from '@/services/announcementService';
import { sanitizeRichHtml } from '@/utils/sanitizeRichHtml';

const richContentClassName =
  'prose max-w-none break-words whitespace-pre-wrap text-sm leading-6 text-default-700 [&_a]:font-medium [&_a]:text-primary [&_a]:underline [&_h1]:mb-3 [&_h1]:text-xl [&_h1]:font-semibold [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-semibold [&_h3]:mb-2 [&_h3]:font-semibold [&_li]:mb-1 [&_ol]:my-3 [&_ol]:list-decimal [&_ol]:ps-6 [&_p]:mb-3 [&_table]:w-full [&_td]:border [&_td]:border-default-200 [&_td]:p-2 [&_th]:border [&_th]:border-default-200 [&_th]:p-2 [&_ul]:my-3 [&_ul]:list-disc [&_ul]:ps-6';

const formatDate = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
};

const getAnnouncementPreview = (message: string) => {
  const parsed = new DOMParser().parseFromString(sanitizeRichHtml(message), 'text/html');
  return (parsed.body.textContent || '').replace(/\s+/g, ' ').trim();
};

const StudentAnnouncements = () => {
  const { announcementId } = useParams<{ announcementId: string }>();
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const selectedAnnouncement = announcements.find(announcement => announcement.id === announcementId);

  useEffect(() => {
    let active = true;
    getStudentAnnouncements()
      .then(items => { if (active) setAnnouncements(items); })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : 'Unable to load announcements.');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  return (
    <StudentPortalPage
      title={announcementId ? 'Announcement details' : 'Announcements'}
      description={announcementId ? undefined : 'Updates and notices from your institute.'}
    >
      {() => (
        <div className="space-y-4">
          {announcementId && (
            <Link to="/student/announcements" className="inline-flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-medium text-primary transition hover:bg-primary/5 hover:underline">
              <ArrowLeft className="size-4" />Back to announcements
            </Link>
          )}
          {loading ? (
            <section className="card p-5 text-sm text-default-500">Loading announcements...</section>
          ) : error ? (
            <section className="card p-5 text-sm text-red-600" role="alert">{error}</section>
          ) : announcementId ? (
            selectedAnnouncement ? (
              <article className="overflow-hidden rounded-2xl border border-default-200 bg-white shadow-sm">
                <header className="relative overflow-hidden border-b border-default-200 bg-gradient-to-br from-primary/10 via-white to-white px-5 py-6 sm:px-8 sm:py-8">
                  <div className="pointer-events-none absolute -right-10 -top-20 size-56 rounded-full border-[28px] border-primary/5" />
                  <div className="relative flex items-start gap-4">
                    <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary ring-1 ring-primary/10 sm:size-14"><Megaphone className="size-6" /></span>
                    <div className="min-w-0 text-left">
                      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">Institute announcement</p>
                      <h2 className="mt-2 break-words text-xl font-semibold leading-tight text-default-900 sm:text-2xl">{selectedAnnouncement.title}</h2>
                      <p className="mt-3 inline-flex flex-wrap items-center gap-2 text-sm text-default-500">
                        <CalendarClock className="size-4 shrink-0 text-primary" />
                        <span>Published {formatDate(selectedAnnouncement.published_at)}</span>
                      </p>
                    </div>
                  </div>
                </header>
                <div
                  className={`${richContentClassName} max-w-4xl px-5 py-6 sm:px-8 sm:py-8`}
                  dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(selectedAnnouncement.message) }}
                />
              </article>
            ) : (
              <section className="card p-5">
                <p className="text-sm text-default-600">This announcement is no longer available.</p>
                <Link to="/student/announcements" className="mt-3 inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline">
                  <ArrowLeft className="size-4" />Back to announcements
                </Link>
              </section>
            )
          ) : (
            <div className="space-y-4">
              <div className="flex items-center gap-2 px-1">
                <BellRing className="size-5 text-primary" />
                <h2 className="text-base font-semibold text-default-900">Latest announcements</h2>
              </div>
              {announcements.length === 0 ? (
                <section className="card p-5">
                  <div className="flex items-start gap-3 rounded-lg bg-default-50 p-4">
                    <Megaphone className="mt-0.5 size-5 shrink-0 text-default-400" />
                    <p className="text-sm text-default-600">There are no current announcements from your institute.</p>
                  </div>
                </section>
              ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {announcements.map(announcement => (
                    <Link
                      key={announcement.id}
                      to={`/student/announcements/${encodeURIComponent(announcement.id)}`}
                      className="card group flex h-full flex-col p-5 transition hover:border-primary/30 hover:shadow-md"
                    >
                      <div className="flex items-start gap-3">
                        <span className="mt-0.5 rounded-lg bg-primary/10 p-2 text-primary"><Megaphone className="size-4" /></span>
                        <h3 className="font-semibold text-default-900 group-hover:text-primary">{announcement.title}</h3>
                      </div>
                      <p className="mt-3 line-clamp-2 text-sm leading-6 text-default-600">
                        {getAnnouncementPreview(announcement.message)}
                      </p>
                      <div className="mt-auto flex items-center justify-between gap-2 pt-4">
                        <p className="inline-flex min-w-0 items-center gap-1.5 text-xs text-default-500">
                          <CalendarClock className="size-3.5 shrink-0" />
                          <span className="truncate">{formatDate(announcement.published_at)}</span>
                        </p>
                        <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-primary">
                          Read <ArrowRight className="size-3.5" />
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </StudentPortalPage>
  );
};

export default StudentAnnouncements;
