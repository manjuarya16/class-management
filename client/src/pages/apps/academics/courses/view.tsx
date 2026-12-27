import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  LuArrowLeft,
  LuBookOpen,
  LuClock,
  LuCreditCard,
  LuEye,
  LuLayers,
  LuMapPin,
  LuPencil,
} from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import { type Course } from '@/interfaces/courseInterface';
import { useCourseStore } from '@/store';
const getCourseById = (id: string) => useCourseStore.getState().fetchCourseById(id);
import { usePermissions } from '@/utils/permissions';
import { sanitizeRichHtml } from '@/utils/sanitizeRichHtml';

const statusBadgeClass = (status: string) => {
  switch (status.toLowerCase()) {
    case 'active':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'inactive':
      return 'bg-amber-50 text-amber-700 border-amber-200';
    case 'discontinued':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    default:
      return 'bg-default-100 text-default-700 border-default-200';
  }
};

const moneyLabel = (amount: number | string | undefined) =>
  `₹${Number(amount || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const CourseView = () => {
  const { courseId } = useParams<{ courseId: string }>();
  const { can } = usePermissions();
  const canEditCourse = can('courses', 'can_edit');

  const [course, setCourse] = useState<Course | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showFullDescription, setShowFullDescription] = useState(false);
  const [showFullSyllabus, setShowFullSyllabus] = useState(false);

  useEffect(() => {
    if (!courseId) {
      setError('Invalid course ID.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    getCourseById(courseId)
      .then((data) => setCourse(data))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load course details.'))
      .finally(() => setLoading(false));
  }, [courseId]);

  const branchNames =
    Array.isArray(course?.branches) && course.branches.length > 0
      ? course.branches.map((b) => b.name).join(', ')
      : course?.branch_name || 'All Branches';

  return (
    <main className="p-4 sm:p-6 space-y-6">
      <PageMeta title={course ? `${course.name} - Course Details` : 'Course Details'} />

      <section className="card p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <Link
            to="/academics/courses"
            className="btn btn-sm border border-default-200 bg-white text-default-700 hover:bg-default-50"
          >
            <LuArrowLeft className="me-1.5 size-4" />
            Back
          </Link>
          {course && (
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold text-default-900">{course.name}</h1>
                <span className="rounded bg-default-100 px-2 py-0.5 font-mono text-xs font-semibold text-default-700">
                  {course.code}
                </span>
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${statusBadgeClass(
                    course.status,
                  )}`}
                >
                  {course.status}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-default-500">
                {course.category || 'Uncategorized'} · {course.level}
              </p>
            </div>
          )}
        </div>

        {course && canEditCourse && (
          <Link to={`/academics/courses/edit/${course.id}`} className="btn btn-sm bg-primary text-white">
            <LuPencil className="me-1.5 size-4" />
            Edit Course
          </Link>
        )}
      </section>

      {loading ? (
        <div className="card p-8 text-center text-sm text-default-500">Loading course details...</div>
      ) : error || !course ? (
        <div className="card p-8 text-center text-sm text-rose-600">{error || 'Course not found.'}</div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="card p-4">
              <div className="flex items-center gap-2 text-xs text-default-500">
                <LuClock className="size-4 text-primary" />
                Duration &amp; Mode
              </div>
              <p className="mt-1 font-semibold text-default-900">
                {course.duration_value} {course.duration_unit}
              </p>
              <p className="text-xs text-default-500">Mode: {course.mode}</p>
            </div>

            <div className="card p-4">
              <div className="flex items-center gap-2 text-xs text-default-500">
                <LuMapPin className="size-4 text-primary" />
                Branches
              </div>
              <p className="mt-1 font-semibold text-default-900 line-clamp-2">{branchNames}</p>
              <p className="text-xs text-default-500">{course.is_public ? 'Public Catalog' : 'Internal Only'}</p>
            </div>

            <div className="card p-4">
              <div className="flex items-center gap-2 text-xs text-default-500">
                <LuCreditCard className="size-4 text-primary" />
                Course Fee
              </div>
              <p className="mt-1 font-semibold text-emerald-700">{moneyLabel(course.total_fees)}</p>
              <p className="text-xs text-default-500">
                Payable on apply: {moneyLabel(course.payable_on_apply_fees)}
              </p>
            </div>

            <div className="card p-4">
              <div className="flex items-center gap-2 text-xs text-default-500">
                <LuLayers className="size-4 text-primary" />
                Counts
              </div>
              <p className="mt-1 font-semibold text-default-900">
                {course.subjects?.length ?? course.subject_count ?? 0} Subjects ·{' '}
                {course.batches?.length ?? course.batch_count ?? 0} Batches
              </p>
              <p className="text-xs text-default-500">{course.student_count ?? 0} Students</p>
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <section className="card p-5 space-y-3">
              <h2 className="text-sm font-semibold text-default-900 flex items-center gap-1.5">
                <LuBookOpen className="size-4 text-primary" /> Course Overview
              </h2>
              <div className="space-y-2.5 text-xs">
                <div>
                  <span className="font-semibold text-default-700 block">Description</span>
                  {course.description ? (
                    <div>
                      <div
                        className={`mt-1 text-xs leading-relaxed text-default-600 [&_ul]:list-disc [&_ul]:ps-5 [&_ol]:list-decimal [&_ol]:ps-5 [&_p]:mb-1.5 [&_li]:mb-0.5 ${
                          showFullDescription ? '' : 'line-clamp-4'
                        }`}
                        dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(course.description) }}
                      />
                      {course.description.length > 220 && (
                        <button
                          type="button"
                          onClick={() => setShowFullDescription((prev) => !prev)}
                          className="mt-1 text-xs font-semibold text-primary hover:underline"
                        >
                          {showFullDescription ? 'Read less' : 'Read more'}
                        </button>
                      )}
                    </div>
                  ) : (
                    <p className="mt-0.5 text-default-600">No description provided.</p>
                  )}
                </div>
                {course.eligibility && (
                  <div>
                    <span className="font-semibold text-default-700 block">Eligibility</span>
                    <p className="mt-0.5 text-default-600 whitespace-pre-line">{course.eligibility}</p>
                  </div>
                )}
                {course.prerequisites && (
                  <div>
                    <span className="font-semibold text-default-700 block">Prerequisites</span>
                    <p className="mt-0.5 text-default-600 whitespace-pre-line">{course.prerequisites}</p>
                  </div>
                )}
                {course.syllabus && (
                  <div>
                    <span className="font-semibold text-default-700 block">Syllabus</span>
                    <div>
                      <div
                        className={`mt-1 text-xs leading-relaxed text-default-600 [&_ul]:list-disc [&_ul]:ps-5 [&_ol]:list-decimal [&_ol]:ps-5 [&_p]:mb-1.5 [&_li]:mb-0.5 ${
                          showFullSyllabus ? '' : 'line-clamp-4'
                        }`}
                        dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(course.syllabus) }}
                      />
                      {course.syllabus.length > 220 && (
                        <button
                          type="button"
                          onClick={() => setShowFullSyllabus((prev) => !prev)}
                          className="mt-1 text-xs font-semibold text-primary hover:underline"
                        >
                          {showFullSyllabus ? 'Read less' : 'Read more'}
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </section>

            <section className="card p-5 space-y-3">
              <h2 className="text-sm font-semibold text-default-900">
                Fee Components ({course.fee_components?.length ?? 0})
              </h2>
              {!course.fee_components || course.fee_components.length === 0 ? (
                <p className="py-4 text-center text-xs text-default-500">No fee components configured.</p>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-default-200">
                  <table className="w-full text-start text-sm">
                    <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                      <tr>
                        <th className="px-3 py-2">Component</th>
                        <th className="px-3 py-2">Branch</th>
                        <th className="px-3 py-2 text-right">Amount</th>
                        <th className="px-3 py-2 text-right">Tax %</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-default-100 text-sm text-default-800">
                      {course.fee_components.map((fc, idx) => (
                        <tr key={fc.id || idx}>
                          <td className="px-3 py-2 font-medium text-default-900">
                            {fc.name}
                            <span className="block text-[11px] text-default-500">{fc.component_type}</span>
                          </td>
                          <td className="px-3 py-2">{fc.branch_name || 'All Branches'}</td>
                          <td className="px-3 py-2 text-right font-semibold">{moneyLabel(fc.amount)}</td>
                          <td className="px-3 py-2 text-right">{Number(fc.tax_percent || 0)}%</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="border-t border-default-200 bg-default-50 font-semibold text-default-900">
                      <tr>
                        <td colSpan={2} className="px-3 py-2">
                          Total Fees
                        </td>
                        <td className="px-3 py-2 text-right text-emerald-700">
                          {moneyLabel(
                            course.total_fees ??
                              course.fee_components.reduce(
                                (sum, fc) =>
                                  sum + Number(fc.amount || 0) * (1 + Number(fc.tax_percent || 0) / 100),
                                0,
                              ),
                          )}
                        </td>
                        <td className="px-3 py-2" />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </section>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <section className="card p-5 space-y-3">
              <h2 className="text-sm font-semibold text-default-900">
                Subjects ({course.subjects?.length ?? 0})
              </h2>
              {!course.subjects || course.subjects.length === 0 ? (
                <p className="py-4 text-center text-[13px] text-default-500">No subjects mapped to this course.</p>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-default-200">
                  <table className="w-full text-start text-sm">
                    <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                      <tr>
                        <th className="px-3 py-2">Code</th>
                        <th className="px-3 py-2">Subject Name</th>
                        <th className="px-3 py-2">Type</th>
                        <th className="px-3 py-2 text-right">Credits</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-default-100 text-sm text-default-800">
                      {course.subjects.map((sub) => (
                        <tr key={sub.id}>
                          <td className="px-3 py-2 ">{sub.code}</td>
                          <td className="px-3 py-2 font-medium text-default-900">{sub.name}</td>
                          <td className="px-3 py-2 capitalize">{sub.type}</td>
                          <td className="px-3 py-2 text-right">{sub.credits}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="card p-5 space-y-3">
              <h2 className="text-sm font-semibold text-default-900">
                Batches ({course.batches?.length ?? 0})
              </h2>
              {!course.batches || course.batches.length === 0 ? (
                <p className="py-4 text-center text-[13px] text-default-500">No batches created for this course yet.</p>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-default-200">
                  <table className="w-full text-start text-sm">
                    <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                      <tr>
                        <th className="px-3 py-2">Batch</th>
                        <th className="px-3 py-2">Seats</th>
                        <th className="px-3 py-2">Status</th>
                        <th className="px-3 py-2 text-right">View</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-default-100 text-sm text-default-800">
                      {course.batches.map((b) => (
                        <tr key={b.id}>
                          <td className="px-3 py-2 font-medium text-default-900">
                            {b.name}
                            <span className="block text-[11px] text-default-500">{b.code}</span>
                          </td>
                          <td className="px-3 py-2">
                            {b.filled_seats} / {b.capacity}
                          </td>
                          <td className="px-3 py-2">{b.status}</td>
                          <td className="px-3 py-2 text-right">
                            <Link
                              to={`/academics/batches/view/${b.id}`}
                              className="inline-flex size-8 items-center justify-center rounded-lg border border-blue-200 bg-blue-50 text-primary transition hover:bg-primary hover:text-white"
                              title="View Batch"
                            >
                                  <LuEye className="size-4" />
                                </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </main>
  );
};

export default CourseView;
