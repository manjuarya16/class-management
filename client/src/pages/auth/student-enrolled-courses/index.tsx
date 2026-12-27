import { useEffect, useState } from 'react';
import { BookOpen, CalendarDays, Clock3, GraduationCap, MapPin, UserRound } from 'lucide-react';
import StudentPortalPage from '@/pages/auth/student-portal/StudentPortalPage';
import { getStudentEnrolledCourses } from '@/store/studentStore';
import type { StudentPortalEnrolledCourse as EnrolledCourse } from '@/interfaces/studentInterface';

const richContentClassName =
  'break-words text-sm leading-6 text-default-700 [&_a]:font-medium [&_a]:text-primary [&_a]:underline [&_h1]:mb-3 [&_h1]:text-xl [&_h1]:font-semibold [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-semibold [&_h3]:mb-2 [&_h3]:font-semibold [&_img]:max-w-full [&_li]:mb-1 [&_ol]:my-3 [&_ol]:list-decimal [&_ol]:ps-6 [&_p]:mb-3 [&_table]:w-full [&_td]:border [&_td]:border-default-200 [&_td]:p-2 [&_th]:border [&_th]:border-default-200 [&_th]:p-2 [&_ul]:my-3 [&_ul]:list-disc [&_ul]:ps-6';

const formatDate = (value: string | null): string => {
  if (!value) return 'Not scheduled';
  const date = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(date);
};

const formatDays = (value: string[] | string | null): string => {
  if (Array.isArray(value)) return value.join(', ') || 'Not scheduled';
  if (typeof value === 'string' && value.trim()) {
    try {
      const parsed: unknown = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed.join(', ') || 'Not scheduled';
    } catch {
      return value;
    }
    return value;
  }
  return 'Not scheduled';
};

const StudentEnrolledCourses = () => {
  const [courses, setCourses] = useState<EnrolledCourse[]>([]);
  const [loading, setLoading] = useState(true);
  const [accessMessage, setAccessMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    getStudentEnrolledCourses()
      .then((courseData) => {
        if (active) setCourses(courseData);
      })
      .catch((reason: unknown) => {
        if (!active) return;
        const msg = reason instanceof Error ? reason.message : 'Unable to load enrolled course details.';
        if (msg.toLowerCase().includes('approved')) {
          setAccessMessage(msg);
        } else {
          setError(msg);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  return (
    <StudentPortalPage title="Enrolled Courses & Batches">
      {() => (
        <div className="space-y-5">
          {loading ? (
            <div className="card p-5 text-sm text-default-500">Loading enrolled courses...</div>
          ) : error ? (
            <div className="card p-5 text-sm text-red-600" role="alert">{error}</div>
          ) : accessMessage ? (
            <div className="card p-5">
              <div className="flex items-start gap-3">
                <span className="rounded-lg bg-amber-50 p-2 text-amber-600"><GraduationCap className="size-5" /></span>
                <div>
                  <h2 className="font-semibold text-default-900">Enrollment details are not available yet</h2>
                  <p className="mt-1 text-sm text-default-500">{accessMessage}</p>
                </div>
              </div>
            </div>
          ) : courses.length === 0 ? (
            <div className="card p-5 text-sm text-default-500">No enrolled course details are available.</div>
          ) : (
            courses.map(course => (
              <section key={course.application_id} className="card p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-default-200 pb-4">
                  <div className="flex items-start gap-3">
                    <span className="rounded-lg bg-primary/10 p-2.5 text-primary"><BookOpen className="size-5" /></span>
                    <div>
                      <p className="text-xs font-medium uppercase tracking-wide text-default-500">Enrolled course</p>
                      <h2 className="mt-1 text-lg font-semibold text-default-900">{course.course_name || 'Course details pending'}</h2>
                      <p className="mt-1 text-sm text-default-500">{[course.course_code, course.course_level].filter(Boolean).join(' · ') || 'Programme information'}</p>
                    </div>
                  </div>
                  <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold capitalize text-emerald-700">{course.application_status.replace(/_/g, ' ')}</span>
                </div>

                {course.course_description && (
                  <div
                    className={`mt-4 ${richContentClassName}`}
                    dangerouslySetInnerHTML={{ __html: course.course_description }}
                  />
                )}

                <div className="mt-5 border-t border-default-200 pt-4">
                  <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-default-800">
                    <BookOpen className="size-4 text-primary" />
                    Course subjects
                    <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                      {course.course_subjects.length}
                    </span>
                  </h3>
                  {course.course_subjects.length > 0 ? (
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {course.course_subjects.map(subject => (
                        <article key={subject.id} className="rounded-lg border border-default-200 bg-default-50/50 p-3">
                          <div className="flex items-start justify-between gap-2">
                            <h4 className="font-medium text-default-900">{subject.name}</h4>
                            <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${
                              subject.is_mandatory
                                ? 'bg-primary/10 text-primary'
                                : 'bg-default-100 text-default-600'
                            }`}>
                              {subject.is_mandatory ? 'Mandatory' : 'Elective'}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-default-500">
                            {[subject.code, subject.type, subject.credits != null ? `${subject.credits} credits` : null]
                              .filter(Boolean)
                              .join(' · ') || 'Subject details'}
                          </p>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-default-500">No subjects have been added to this course yet.</p>
                  )}
                </div>

                <div className="mt-5">
                  <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-default-800"><GraduationCap className="size-4 text-primary" /> Batch details</h3>
                  <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
                    <div><dt className="text-default-500">Batch</dt><dd className="mt-1 font-medium text-default-900">{course.batch_name || 'Batch allocation pending'}</dd></div>
                    <div><dt className="text-default-500">Batch code</dt><dd className="mt-1 font-medium text-default-900">{course.batch_code || '—'}</dd></div>
                    <div><dt className="text-default-500">Branch</dt><dd className="mt-1 flex items-center gap-1.5 font-medium text-default-900"><MapPin className="size-4 text-default-400" />{course.branch_name || '—'}</dd></div>
                    <div><dt className="text-default-500">Batch dates</dt><dd className="mt-1 flex items-center gap-1.5 font-medium text-default-900"><CalendarDays className="size-4 text-default-400" />{formatDate(course.start_date)} – {formatDate(course.end_date)}</dd></div>
                    <div><dt className="text-default-500">Class time</dt><dd className="mt-1 flex items-center gap-1.5 font-medium text-default-900"><Clock3 className="size-4 text-default-400" />{course.start_time || course.end_time ? `${course.start_time || '—'} – ${course.end_time || '—'}` : 'Not scheduled'}</dd></div>
                    <div><dt className="text-default-500">Days</dt><dd className="mt-1 font-medium text-default-900">{formatDays(course.days_of_week)}</dd></div>
                    <div><dt className="text-default-500">Classroom</dt><dd className="mt-1 font-medium text-default-900">{course.classroom || 'Not assigned'}</dd></div>
                    <div><dt className="text-default-500">Teacher</dt><dd className="mt-1 flex items-center gap-1.5 font-medium text-default-900"><UserRound className="size-4 text-default-400" />{course.teacher_name || 'Not assigned'}</dd></div>
                    <div><dt className="text-default-500">Application reference</dt><dd className="mt-1 font-medium text-default-900">{course.application_no}</dd></div>
                  </dl>
                </div>
              </section>
            ))
          )}
        </div>
      )}
    </StudentPortalPage>
  );
};

export default StudentEnrolledCourses;
