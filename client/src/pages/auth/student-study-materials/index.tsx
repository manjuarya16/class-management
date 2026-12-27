import { useEffect, useState } from 'react';
import { BookOpen, Download, FileText, GraduationCap } from 'lucide-react';
import StudentPortalPage from '@/pages/auth/student-portal/StudentPortalPage';
import { getFullPhotoUrl } from '@/store/admissionStore';
import { getStudentStudyMaterialCourses } from '@/store/studentStore';
import type { StudentStudyMaterialCourse as StudyMaterialCourse } from '@/interfaces/studentInterface';

const richContentClassName =
  'break-words text-sm leading-6 text-default-700 [&_a]:font-medium [&_a]:text-primary [&_a]:underline [&_h1]:mb-3 [&_h1]:text-xl [&_h1]:font-semibold [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-semibold [&_h3]:mb-2 [&_h3]:font-semibold [&_img]:max-w-full [&_li]:mb-1 [&_ol]:my-3 [&_ol]:list-decimal [&_ol]:ps-6 [&_p]:mb-3 [&_table]:w-full [&_td]:border [&_td]:border-default-200 [&_td]:p-2 [&_th]:border [&_th]:border-default-200 [&_th]:p-2 [&_ul]:my-3 [&_ul]:list-disc [&_ul]:ps-6';

const getSafeDownloadUrl = (value: string | null): string | null => {
  if (!value?.trim()) return null;
  try {
    const url = new URL(value.trim(), window.location.origin);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
};

const StudentStudyMaterials = () => {
  const [courses, setCourses] = useState<StudyMaterialCourse[]>([]);
  const [loading, setLoading] = useState(true);
  const [accessMessage, setAccessMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    getStudentStudyMaterialCourses()
      .then((courseData) => {
        if (active) setCourses(courseData);
      })
      .catch((reason: unknown) => {
        if (!active) return;
        const msg = reason instanceof Error ? reason.message : 'Unable to load your study materials.';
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
    <StudentPortalPage title="Study Material Downloads">
      {() => (
        <div className="space-y-6">
          {loading ? (
            <div className="space-y-5" aria-label="Loading study materials">
              <div className="h-40 animate-pulse rounded-2xl bg-default-100" />
              <div className="grid gap-5 lg:grid-cols-2">
                <div className="h-72 animate-pulse rounded-2xl bg-default-100" />
                <div className="h-72 animate-pulse rounded-2xl bg-default-100" />
              </div>
            </div>
          ) : error ? (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-700" role="alert">
              <h2 className="font-semibold">We couldn’t load your study materials</h2>
              <p className="mt-1">{error}</p>
            </div>
          ) : accessMessage ? (
            <div className="overflow-hidden rounded-2xl border border-amber-200 bg-white shadow-sm">
              <div className="flex items-start gap-4 bg-gradient-to-r from-amber-50 to-white p-6">
                <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                  <GraduationCap className="size-6" />
                </span>
                <div>
                  <h2 className="text-lg font-semibold text-default-900">Your course materials are on the way</h2>
                  <p className="mt-1 max-w-2xl text-sm leading-6 text-default-600">{accessMessage}</p>
                </div>
              </div>
            </div>
          ) : courses.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-default-300 bg-white px-6 py-12 text-center shadow-sm">
              <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                <BookOpen className="size-7" />
              </span>
              <h2 className="mt-4 text-lg font-semibold text-default-900">No course materials yet</h2>
              <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-default-500">
                Study guides, syllabus details, and learning resources will appear here once they’re available for your course.
              </p>
            </div>
          ) : (
            courses.map(course => {
              const brochureUrl = getSafeDownloadUrl(course.brochure_url);
              return (
                <article key={course.application_id} className="overflow-hidden rounded-2xl border border-default-200 bg-white shadow-sm">
                  <header className="relative overflow-hidden bg-gradient-to-br from-[#102956] via-[#174887] to-[#2878d5] p-6 text-white sm:p-8">
                    <div className="pointer-events-none absolute -right-12 -top-24 size-72 rounded-full border-[36px] border-white/5" />
                    <div className="relative flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-start gap-4">
                        <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/20">
                          <BookOpen className="size-7" />
                        </span>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-blue-100">Your study space</p>
                            <span className="rounded-full bg-emerald-300/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-100 ring-1 ring-emerald-100/25">Enrolled course</span>
                          </div>
                          <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
                            {course.course_name || 'Course details pending'}
                          </h2>
                          <p className="mt-2 text-sm text-blue-100">
                            {[course.course_code, course.course_level].filter(Boolean).join(' · ') || `Application ${course.application_no}`}
                          </p>
                        </div>
                      </div>
                      {brochureUrl && (
                        <a
                          href={brochureUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex min-h-11 items-center justify-center gap-2 self-start rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-primary shadow-sm transition hover:bg-blue-50 sm:self-center"
                        >
                          <Download className="size-4" />Download brochure
                        </a>
                      )}
                    </div>
                  </header>

                  <div className="grid gap-5 p-5 sm:p-6 lg:grid-cols-2">
                    <section className="overflow-hidden rounded-2xl border border-default-200">
                      <div className="flex items-center gap-3 border-b border-default-200 bg-default-50/70 px-4 py-3.5">
                        <span className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                          <GraduationCap className="size-5" />
                        </span>
                        <div>
                          <h3 className="text-sm font-semibold text-default-900">Course overview</h3>
                          <p className="text-xs text-default-500">Description &amp; syllabus</p>
                        </div>
                      </div>
                      <div className="p-4 sm:p-5">
                        {course.course_description ? (
                          <div className={richContentClassName} dangerouslySetInnerHTML={{ __html: course.course_description }} />
                        ) : (
                          <p className="rounded-xl bg-default-50 p-4 text-sm leading-6 text-default-500">No course description is available yet.</p>
                        )}
                      </div>
                    </section>

                    <section className="overflow-hidden rounded-2xl border border-default-200">
                      <div className="flex items-center gap-3 border-b border-default-200 bg-default-50/70 px-4 py-3.5">
                        <span className="flex size-9 items-center justify-center rounded-lg bg-violet-50 text-violet-700">
                          <FileText className="size-5" />
                        </span>
                        <div>
                          <h3 className="text-sm font-semibold text-default-900">Syllabus &amp; modules</h3>
                          <p className="text-xs text-default-500">Topics covered in your course</p>
                        </div>
                      </div>
                      <div className="max-h-[34rem] overflow-y-auto p-4 sm:p-5">
                        {course.course_syllabus?.trim() ? (
                          <div className={richContentClassName} dangerouslySetInnerHTML={{ __html: course.course_syllabus }} />
                        ) : (
                          <p className="rounded-xl bg-default-50 p-4 text-sm leading-6 text-default-500">No syllabus details have been added for this course yet.</p>
                        )}
                      </div>
                    </section>

                    <section className="overflow-hidden rounded-2xl border border-default-200 lg:col-span-2">
                      <div className="flex items-center gap-3 border-b border-default-200 bg-default-50/70 px-4 py-3.5">
                        <span className="flex size-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                          <BookOpen className="size-5" />
                        </span>
                        <div>
                          <h3 className="text-sm font-semibold text-default-900">Learning resources</h3>
                          <p className="text-xs text-default-500">Course materials shared by your institute</p>
                        </div>
                      </div>
                      <div className="p-4 sm:p-5 space-y-4">
                        {course.uploaded_materials && course.uploaded_materials.length > 0 && (
                          <div className="space-y-2.5">
                            <p className="text-xs font-semibold uppercase tracking-wide text-default-500">
                              Uploaded Study Materials &amp; Notes
                            </p>
                            <div className="grid gap-2.5 sm:grid-cols-2">
                              {course.uploaded_materials.map(mat => {
                                const href = getFullPhotoUrl(mat.file_url) || getSafeDownloadUrl(mat.external_url || null);
                                return (
                                  <div key={mat.id} className="flex items-center justify-between gap-3 rounded-xl border border-default-200 bg-default-50/50 p-3 text-xs">
                                    <div className="min-w-0">
                                      <p className="truncate font-semibold text-default-900">{mat.title}</p>
                                      <p className="text-[11px] text-default-500 uppercase">
                                        {mat.material_type.replace('_', ' ')} {mat.uploaded_by_name ? `• ${mat.uploaded_by_name}` : ''}
                                      </p>
                                    </div>
                                    {href && (
                                      <a
                                        href={href}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1.5 font-semibold text-blue-700 hover:bg-blue-100"
                                      >
                                        <Download className="size-3.5" /> Open
                                      </a>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                        {course.materials_resources?.trim() ? (
                          <div className={richContentClassName} dangerouslySetInnerHTML={{ __html: course.materials_resources }} />
                        ) : !course.uploaded_materials?.length ? (
                          <p className="rounded-xl bg-default-50 p-4 text-sm leading-6 text-default-500">No learning resources have been added for this course yet.</p>
                        ) : null}
                      </div>
                    </section>
                  </div>
                </article>
              );
            })
          )}
        </div>
      )}
    </StudentPortalPage>
  );
};

export default StudentStudyMaterials;
