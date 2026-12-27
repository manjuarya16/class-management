import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { LuBookOpen, LuCalendarCheck, LuExternalLink, LuFileUp, LuLayers, LuUsers } from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import { showError } from '@/utils/swal';
import { getFullPhotoUrl } from '@/store/admissionStore';
import { getTeacherCoursesBatches } from '@/store/teacherPortalStore';
import type { TeacherCoursesBatchesData } from '@/interfaces/teacherPortalInterface';
import { usePermissions } from '@/utils/permissions';

type TeacherCoursesBatchesPageProps = {
  view: 'courses' | 'batches';
};

const TeacherCoursesBatchesPage = ({ view }: TeacherCoursesBatchesPageProps) => {
  const { can } = usePermissions();
  const viewTitle = view === 'courses' ? 'Courses' : 'Batches';
  const [data, setData] = useState<TeacherCoursesBatchesData | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;
    getTeacherCoursesBatches()
      .then(res => {
        if (active) setData(res);
      })
      .catch(err => {
        if (active) showError('Load Failed', err instanceof Error ? err.message : 'Unable to load assigned courses & batches');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (isLoading) {
    return <div className="card p-6 text-sm text-default-500">Loading assigned courses and batches...</div>;
  }

  return (
    <>
      <PageMeta title={`Assigned ${viewTitle} | Teacher Portal`} />
      <main className="space-y-6">

        {/* Assigned Batches */}
        {view === 'batches' && (
          <section className="space-y-3">
            <h2 className="text-sm font-bold uppercase text-default-600 flex items-center gap-2">
              <LuLayers className="size-4 text-primary" /> Assigned Batches ({data?.batches.length ?? 0})
            </h2>
            {data?.batches.length ? (
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {data.batches.map(batch => (
                  <div key={batch.id} className="rounded-xl border border-default-200 bg-white p-4 shadow-sm flex flex-col justify-between space-y-3">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="font-bold text-default-900">{batch.name}</h3>
                          <p className="text-xs text-default-500">{batch.course_name || 'Course'} {batch.branch_name ? `• ${batch.branch_name}` : ''}</p>
                        </div>
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700 capitalize">
                          {batch.status || 'Active'}
                        </span>
                      </div>
                      <div className="mt-3 space-y-1 text-xs text-default-600">
                        <p><b>Enrolled Students:</b> {batch.enrolled_students ?? 0} / {batch.capacity ?? 30}</p>
                        {(batch.start_time || batch.end_time) && (
                          <p><b>Timings:</b> {batch.start_time || '—'} – {batch.end_time || '—'}</p>
                        )}
                        {batch.days_of_week && batch.days_of_week.length > 0 && (
                          <p><b>Days:</b> {batch.days_of_week.join(', ')}</p>
                        )}
                        {batch.classroom && <p><b>Room:</b> {batch.classroom}</p>}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2 pt-2 border-t border-default-150">
                      {can('students', 'can_view') && (
                        <Link to={`/teacher/students?batch_id=${batch.id}`} className="inline-flex items-center gap-1 rounded bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100">
                          <LuUsers className="size-3.5" /> Students
                        </Link>
                      )}
                      {can('attendance', 'can_view') && (
                        <Link to="/teacher/attendance" className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100">
                          <LuCalendarCheck className="size-3.5" /> Attendance
                        </Link>
                      )}
                      {can('teacher_portal', 'can_view') && (
                        <Link to="/teacher/study-materials" className="inline-flex items-center gap-1 rounded bg-purple-50 px-2.5 py-1 text-xs font-semibold text-purple-700 hover:bg-purple-100">
                          <LuFileUp className="size-3.5" /> Materials
                        </Link>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-default-300 bg-white py-10 text-center text-sm text-default-500">
                No batches assigned yet.
              </div>
            )}
          </section>
        )}

        {/* Assigned Courses */}
        {view === 'courses' && (
          <section className="space-y-3">
            <h2 className="text-sm font-bold uppercase text-default-600 flex items-center gap-2">
              <LuBookOpen className="size-4 text-primary" /> Assigned Courses ({data?.courses.length ?? 0})
            </h2>
            {data?.courses.length ? (
              <div className="grid gap-4 md:grid-cols-2">
                {data.courses.map(course => (
                  <div key={course.id} className="rounded-xl border border-default-200 bg-white p-4 shadow-sm space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-bold text-default-900">{course.name}</h3>
                        <p className="text-xs text-default-500">
                          {course.code} {course.level_name ? `• ${course.level_name}` : ''} {course.mode ? `• ${course.mode}` : ''}
                        </p>
                      </div>
                      {course.brochure_url && (
                        <a
                          href={getFullPhotoUrl(course.brochure_url) || undefined}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                        >
                          <LuExternalLink className="size-3.5" /> Brochure PDF
                        </a>
                      )}
                    </div>
                    {course.syllabus && (
                      <p className="text-xs text-default-600 line-clamp-3">{course.syllabus.replace(/<[^>]+>/g, '')}</p>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-default-300 bg-white py-8 text-center text-sm text-default-500">
                No courses allocated yet.
              </div>
            )}
          </section>
        )}

        {/* Assigned Subjects */}
        {view === 'courses' && data?.subjects && data.subjects.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-sm font-bold uppercase text-default-600">Allocated Subjects ({data.subjects.length})</h2>
            <div className="flex flex-wrap gap-2">
              {data.subjects.map(sub => (
                <div key={sub.id} className="rounded-lg border border-default-200 bg-white px-3.5 py-2 text-xs shadow-2xs">
                  <span className="font-bold text-default-900">{sub.name}</span>{' '}
                  <span className="font-mono text-primary">({sub.code})</span>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    </>
  );
};

export default TeacherCoursesBatchesPage;
