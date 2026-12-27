import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { LuExternalLink, LuFileText, LuFileUp, LuPlus, LuTrash2 } from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import { SearchableSelect } from '@/components/SearchableSelect';
import { showError, showSuccess, showWarning } from '@/utils/swal';
import { getFullPhotoUrl } from '@/store/admissionStore';
import { sanitizeRichHtml } from '@/utils/sanitizeRichHtml';
import { type Course, type Subject } from '@/interfaces/courseInterface';
import { useCourseStore } from '@/store';
const getCourses = (params?: { for_admission?: boolean; active_only?: boolean }) => useCourseStore.getState().fetchCourses(params);
const getSubjects = (params?: { active_only?: boolean }) => useCourseStore.getState().fetchSubjects(params);
import { createStudyMaterial, deleteStudyMaterial, getStudyMaterials, getTeacherCoursesBatches } from '@/store/teacherPortalStore';
import type { StudyMaterialItem } from '@/interfaces/teacherPortalInterface';
import { usePermissions } from '@/utils/permissions';

const TeacherStudyMaterialsPage = () => {
  const { isFullAdmin, can } = usePermissions();
  const canAddMaterial = can('teacher_portal', 'can_add');
  const canDeleteMaterial = can('teacher_portal', 'can_delete');
  const [materials, setMaterials] = useState<StudyMaterialItem[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [courseFilter, setCourseFilter] = useState('');
  const [title, setTitle] = useState('');
  const [courseId, setCourseId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [materialType, setMaterialType] = useState('notes');
  const [description, setDescription] = useState('');
  const [externalUrl, setExternalUrl] = useState('');
  const [file, setFile] = useState<File | null>(null);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [mats, meta, allCourses, allSubjects] = await Promise.all([
        getStudyMaterials({ course_id: courseFilter || undefined }),
        getTeacherCoursesBatches().catch(() => null),
        isFullAdmin ? getCourses().catch(() => []) : Promise.resolve([]),
        getSubjects().catch(() => []),
      ]);
      setMaterials(mats);
      const effectiveCourses = (isFullAdmin ? allCourses : (meta?.courses as Course[] | undefined)) || [];
      setCourses(effectiveCourses);
      setSubjects(allSubjects);
      if (!courseId && effectiveCourses.length > 0) {
        setCourseId(effectiveCourses[0].id);
      }
    } catch (err) {
      showError('Load Failed', err instanceof Error ? err.message : 'Unable to load study materials');
    } finally {
      setIsLoading(false);
    }
  }, [courseFilter, isFullAdmin]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !courseId) {
      showWarning('Required', 'Please enter a title and select a course.');
      return;
    }
    if (title.trim().length > 200 || description.trim().length > 2000 || externalUrl.trim().length > 2048) {
      showWarning('Input too long', 'Title must be at most 200 characters, description 2,000, and resource URL 2,048.');
      return;
    }
    if (!file && !externalUrl.trim()) {
      showWarning('Attachment Required', 'Please upload a study material file OR provide a video/resource URL.');
      return;
    }
    if (externalUrl.trim() && !/^https?:\/\/\S+$/i.test(externalUrl.trim())) {
      showWarning('Invalid resource URL', 'Enter a valid web address beginning with http:// or https://.');
      return;
    }

    setIsSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('title', title.trim());
      fd.append('course_id', courseId);
      if (subjectId) fd.append('subject_id', subjectId);
      fd.append('material_type', materialType);
      if (description.trim()) fd.append('description', description.trim());
      if (externalUrl.trim()) fd.append('external_url', externalUrl.trim());
      if (file) fd.append('file', file);

      await createStudyMaterial(fd);
      showSuccess('Published', `"${title}" uploaded and made available to students.`);
      setTitle('');
      setDescription('');
      setExternalUrl('');
      setFile(null);
      await loadData();
    } catch (err: any) {
      showError('Upload Failed', err?.response?.data?.message || err?.message || 'Unable to upload study material');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteStudyMaterial(id);
      showSuccess('Removed', 'Study material deleted.');
      await loadData();
    } catch (err) {
      showError('Failed', err instanceof Error ? err.message : 'Unable to delete material');
    }
  };

  const courseResources = courses.flatMap(course => {
    const content = course.extra?.materials_resources;
    if (
      typeof content !== 'string'
      || !content.trim()
      || (courseFilter && course.id !== courseFilter)
    ) {
      return [];
    }
    return [{ course, content }];
  });

  return (
    <>
      <PageMeta title="Study Material Uploads | Teacher Portal" />
      <main className="w-full space-y-6">

        {/* Upload Form */}
        {canAddMaterial && (
        <form onSubmit={handleSubmit} className="rounded-xl border border-default-200 bg-white p-8 shadow-sm space-y-5">
          <h2 className="text-3xl font-bold text-default-900">
            Upload study material
          </h2>
          <div className="space-y-5">
            <div>
              <label className="block text-xl font-semibold text-default-900">Title *</label>
              <input
                type="text"
                required
                maxLength={200}
                value={title}
                onChange={e => setTitle(e.target.value)}
                placeholder="e.g. Unit 3 Organic Chemistry Notes"
                className="form-input mt-2 w-full px-4 py-3 text-lg"
              />
            </div>
            <div className="grid gap-4 md:grid-cols-3">
              <div>
                <label className="block text-xl font-semibold text-default-900">Course *</label>
                <SearchableSelect
                  value={courseId}
                  onChange={e => setCourseId(e.target.value)}
                  className="form-input mt-2 w-full px-4 py-3 text-lg"
                >
                  <option value="">Select a course</option>
                  {courses.map(c => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </SearchableSelect>
              </div>
              <div>
                <label className="block text-xl font-semibold text-default-900">Subject</label>
                <SearchableSelect
                  value={subjectId}
                  onChange={e => setSubjectId(e.target.value)}
                  className="form-input mt-2 w-full px-4 py-3 text-lg"
                >
                  <option value="">General</option>
                  {subjects.map(s => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </SearchableSelect>
              </div>
              <div>
                <label className="block text-xl font-semibold text-default-900">Material type</label>
                <SearchableSelect
                  value={materialType}
                  onChange={e => setMaterialType(e.target.value)}
                  className="form-input mt-2 w-full px-4 py-3 text-lg"
                >
                  <option value="notes">Lecture notes</option>
                  <option value="slides">Presentation slides</option>
                  <option value="ebook">Reference book / e-book</option>
                  <option value="question_bank">Question bank / practice sheet</option>
                  <option value="video_link">Recorded lecture / link</option>
                  <option value="other">Other resource</option>
                </SearchableSelect>
              </div>
            </div>
            <div className="rounded-lg border-2 border-dashed border-primary/60 bg-orange-50/40 px-5 py-8 text-center">
              <LuFileUp className="mx-auto size-9 text-primary" strokeWidth={2} />
              <div className="mt-2 text-xl font-bold text-default-900">Upload file</div>
              <div className="mt-1 text-lg text-default-500">PDF, DOC, PPT, image or ZIP</div>
              <div className="mt-3 flex flex-wrap items-center justify-center gap-3 text-lg">
                <label className="cursor-pointer rounded-lg bg-primary px-6 py-3 font-semibold text-white shadow-sm transition hover:bg-primary/90">
                  Choose File
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx,.ppt,.pptx,image/*,.zip"
                    onChange={e => {
                      const selectedFile = e.target.files?.[0] || null;
                      if (selectedFile && selectedFile.size > 20 * 1024 * 1024) {
                        showWarning('File too large', 'Study material files must be 20 MB or smaller.');
                        e.target.value = '';
                        setFile(null);
                        return;
                      }
                      setFile(selectedFile);
                    }}
                    className="hidden"
                  />
                </label>
                <span className={file ? 'max-w-xs truncate text-lg text-default-700' : 'text-lg text-default-500'}>
                  {file ? file.name : 'No file chosen'}
                </span>
              </div>
            </div>
            <div>
              <label className="block text-xl font-semibold text-default-900">Or video / web link</label>
              <input
                type="url"
                maxLength={2048}
                value={externalUrl}
                onChange={e => setExternalUrl(e.target.value)}
                placeholder="https://..."
                className="form-input mt-2 w-full px-4 py-3 text-lg"
              />
            </div>
            <div>
              <label className="block text-xl font-semibold text-default-900">Description</label>
              <input
                type="text"
                maxLength={2000}
                value={description}
                onChange={e => setDescription(e.target.value)}
                placeholder="Topics covered or instructions for students"
                className="form-input mt-2 w-full px-4 py-3 text-lg"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-lg text-default-500">* Required. Add a file or a link.</p>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-5 py-3 text-lg font-medium text-white shadow-xs transition hover:bg-primary/90 disabled:opacity-50 whitespace-nowrap"
            >
              <LuPlus className="me-1.5 size-4" />
              {isSubmitting ? 'Uploading...' : 'Publish Study Material'}
            </button>
          </div>
        </form>
        )}

        <section className="overflow-hidden rounded-xl border border-default-200 bg-white shadow-sm">
          <div className="border-b border-default-200 bg-default-50 px-5 py-3">
            <h2 className="text-sm font-bold text-default-900">
              Course Materials &amp; Learning Resources ({courseResources.length})
            </h2>
          </div>
          {isLoading ? (
            <div className="py-8 text-center text-sm text-default-500">Loading course resources...</div>
          ) : courseResources.length === 0 ? (
            <div className="py-8 text-center text-sm text-default-500">
              No course materials or learning resources have been added yet.
            </div>
          ) : (
            <div className="divide-y divide-default-150">
              {courseResources.map(({ course, content }) => (
                <article key={course.id} className="space-y-2 px-5 py-4">
                  <div>
                    <h3 className="text-sm font-semibold text-default-900">{course.name}</h3>
                    {course.code && <p className="text-xs text-default-500">{course.code}</p>}
                  </div>
                  <div
                    className="break-words text-sm leading-6 text-default-700 [&_a]:font-medium [&_a]:text-primary [&_a]:underline [&_li]:mb-1 [&_ol]:my-3 [&_ol]:list-decimal [&_ol]:ps-6 [&_p]:mb-3 [&_ul]:my-3 [&_ul]:list-disc [&_ul]:ps-6"
                    dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(content) }}
                  />
                </article>
              ))}
            </div>
          )}
        </section>

        {/* Materials List */}
        <div className="rounded-xl border border-default-200 bg-white shadow-sm overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-default-200 bg-default-50 px-5 py-3">
            <h2 className="text-sm font-bold text-default-900">Published Study Materials ({materials.length})</h2>
            <SearchableSelect
              value={courseFilter}
              onChange={e => setCourseFilter(e.target.value)}
              className="rounded-lg border border-default-200 bg-white px-3 py-1.5 text-xs"
            >
              <option value="">All Courses</option>
              {courses.map(c => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </SearchableSelect>
          </div>
          {isLoading ? (
            <div className="py-12 text-center text-sm text-default-500">Loading study materials...</div>
          ) : courses.length === 0 && materials.length === 0 ? (
            <div className="py-12 text-center text-sm text-default-500">No courses assigned yet.</div>
          ) : materials.length === 0 ? (
            <div className="py-12 text-center text-sm text-default-500">No separately uploaded study materials yet.</div>
          ) : (
            <div className="divide-y divide-default-150">
              {materials.map(mat => {
                const fileHref = getFullPhotoUrl(mat.file_url);
                return (
                  <div key={mat.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs hover:bg-default-50/50">
                    <div className="flex items-start gap-3">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-primary">
                        <LuFileText className="size-4" />
                      </span>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-default-900">{mat.title}</span>
                          <span className="rounded-full bg-purple-50 px-2 py-0.5 text-xs font-semibold uppercase text-purple-700">
                            {mat.material_type.replace('_', ' ')}
                          </span>
                        </div>
                        <p className="text-default-600 mt-0.5">
                          {mat.course_name || 'Course'}
                          {mat.batch_name ? ` • ${mat.batch_name}` : ''}
                          {mat.subject_name ? ` • ${mat.subject_name}` : ''}
                        </p>
                        {mat.description && <p className="text-default-500 mt-0.5">{mat.description}</p>}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      {fileHref && (
                        <a
                          href={fileHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-2.5 py-1 font-semibold text-blue-700 hover:bg-blue-100"
                        >
                          <LuExternalLink className="size-3.5" /> {mat.file_name || 'Open File'}
                        </a>
                      )}
                      {mat.external_url && (
                        <a
                          href={mat.external_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700 hover:bg-emerald-100"
                        >
                          <LuExternalLink className="size-3.5" /> Resource Link
                        </a>
                      )}
                      {canDeleteMaterial && (
                      <button
                        type="button"
                        onClick={() => void handleDelete(mat.id)}
                        className="inline-flex size-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                        title="Delete"
                      >
                                  <LuTrash2 className="size-4" />
                                </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>
    </>
  );
};

export default TeacherStudyMaterialsPage;
