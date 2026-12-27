import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ClipboardCheck, Eye, LoaderCircle, Search } from 'lucide-react';
import PageMeta from '@/components/PageMeta';
import { SearchableSelect } from '@/components/SearchableSelect';
import Pagination from '@/components/Pagination';
import { usePagination } from '@/components/usePagination';
import { type Assignment, type AssignmentSubmission } from '@/interfaces/assignmentInterface';
import { useAssignmentStore } from '@/store';
const getAssignments = () => useAssignmentStore.getState().fetchAssignments();
const getAssignmentSubmissions = (id: string) => useAssignmentStore.getState().fetchAssignmentSubmissions(id);

type AssignmentTrackingFilter = AssignmentSubmission['tracking_status'] | 'submitted_late' | 'all';

const trackingStatusLabels: Record<AssignmentSubmission['tracking_status'], string> = {
  not_submitted: 'Not submitted',
  draft: 'Draft saved',
  awaiting_evaluation: 'Awaiting evaluation',
  evaluated: 'Evaluated',
};

const trackingStatusStyles: Record<AssignmentSubmission['tracking_status'], string> = {
  not_submitted: 'border-default-200 bg-default-50 text-default-600',
  draft: 'border-violet-200 bg-violet-50 text-violet-700',
  awaiting_evaluation: 'border-blue-200 bg-blue-50 text-blue-700',
  evaluated: 'border-emerald-200 bg-emerald-50 text-emerald-700',
};

const formatDate = (value: string) =>
  new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));

const AssignmentSubmissionList = () => {
  const { assignmentId } = useParams<{ assignmentId: string }>();
  const [assignment, setAssignment] = useState<Assignment | null>(null);
  const [submissions, setSubmissions] = useState<AssignmentSubmission[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<AssignmentTrackingFilter>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    if (!assignmentId) {
      setError('Assignment was not specified.');
      setLoading(false);
      return () => { active = false; };
    }

    Promise.all([getAssignments(), getAssignmentSubmissions(assignmentId)])
      .then(([assignments, data]) => {
        if (!active) return;
        const foundAssignment = assignments.find(item => item.id === assignmentId);
        if (!foundAssignment) {
          setError('Assignment not found or you do not have access to it.');
          return;
        }
        setAssignment(foundAssignment);
        setSubmissions(data);
      })
      .catch(reason => {
        if (active) setError(reason instanceof Error ? reason.message : 'Unable to load assignment submissions.');
      })
      .finally(() => { if (active) setLoading(false); });

    return () => { active = false; };
  }, [assignmentId]);

  const filteredSubmissions = useMemo(() => {
    const query = search.trim().toLowerCase();
    return submissions.filter(submission =>
      (!query || [submission.student_name, submission.applicant_name, submission.application_no, submission.student_email, submission.student_phone]
        .some(value => value?.toLowerCase().includes(query))) &&
      (statusFilter === 'all' ||
        (statusFilter === 'submitted_late' ? submission.is_late : submission.tracking_status === statusFilter)),
    );
  }, [search, statusFilter, submissions]);
  const {
    currentPage,
    pageItems: pageSubmissions,
    pageSize,
    setPage,
    totalItems,
  } = usePagination(filteredSubmissions);

  const trackingCounts = useMemo(() => submissions.reduce((counts, student) => {
    counts.total += 1;
    if (student.tracking_status === 'not_submitted' || student.tracking_status === 'draft') {
      counts.notSubmitted += 1;
    } else {
      counts.submitted += 1;
    }
    if (student.is_late) counts.late += 1;
    if (student.tracking_status === 'awaiting_evaluation') counts.awaitingEvaluation += 1;
    if (student.tracking_status === 'evaluated') counts.evaluated += 1;
    return counts;
  }, { total: 0, submitted: 0, notSubmitted: 0, late: 0, awaitingEvaluation: 0, evaluated: 0 }), [submissions]);

  return (
    <>
      <PageMeta title="Assignment tracking | Academics" />
      <main className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center justify-end">
          <Link to="/academics/assignments" className="inline-flex items-center gap-2 rounded-lg border border-default-200 px-4 py-2.5 text-sm font-medium text-default-700 hover:bg-default-50">
            <ArrowLeft className="size-4" /> Assignment list
          </Link>
        </div>

        {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
        {assignment && (
          <section className="rounded-xl border border-default-200 bg-white p-5 shadow-sm">
            <h2 className="font-semibold text-default-900">{assignment.title}</h2>
            <p className="mt-1 text-sm text-default-500">
              {assignment.course_name}
              {assignment.subject_name ? ` · ${assignment.subject_name}` : ''}
              {assignment.batch_name ? ` · ${assignment.batch_name}` : ''}
              {' · '}Due {formatDate(assignment.due_at)}
            </p>
          </section>
        )}

        {!loading && !error && <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
          {[
            { label: 'Eligible students', count: trackingCounts.total, color: 'text-default-900' },
            { label: 'Submitted total', count: trackingCounts.submitted, color: 'text-primary' },
            { label: 'Not submitted', count: trackingCounts.notSubmitted, color: 'text-default-700' },
            { label: 'Submitted late', count: trackingCounts.late, color: 'text-amber-700' },
            { label: 'Awaiting evaluation', count: trackingCounts.awaitingEvaluation, color: 'text-blue-700' },
            { label: 'Evaluated', count: trackingCounts.evaluated, color: 'text-emerald-700' },
          ].map(stat => (
            <div key={stat.label} className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
              <p className="text-sm text-default-500">{stat.label}</p>
              <p className={`mt-2 text-2xl font-semibold ${stat.color}`}>{stat.count}</p>
            </div>
          ))}
        </section>}

        <section className="overflow-hidden rounded-xl border border-default-200 bg-white shadow-sm">
          <div className="flex flex-col gap-4 border-b border-default-200 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-semibold text-default-900">Student tracking</h2>
              <p className="text-sm text-default-500">
                {loading ? 'Loading eligible students...' : `${trackingCounts.total} students in this assignment’s course, branch, and batch scope`}
              </p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <label className="relative w-full sm:w-80 shrink-0">
                <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-default-400" />
                <input
                  type="search"
                  value={search}
                  onChange={event => {
                    setSearch(event.target.value);
                    setPage(1);
                  }}
                  placeholder="Search students..."
                  aria-label="Search students"
                  className="w-full rounded-lg border border-default-200 py-2 ps-9 pe-3 text-sm outline-none focus:border-primary sm:w-64"
                />
              </label>
              <label>
                <span className="sr-only">Filter by submission status</span>
                <SearchableSelect
                  value={statusFilter}
                  onChange={event => {
                    setStatusFilter(event.target.value as AssignmentTrackingFilter);
                    setPage(1);
                  }}
                  className="w-full rounded-lg border border-default-200 ps-3 pe-8 py-2 text-sm sm:w-52"
                >
                  <option value="all">All statuses</option>
                  {Object.entries(trackingStatusLabels).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                  <option value="submitted_late">Submitted late</option>
                </SearchableSelect>
              </label>
            </div>
          </div>

          {loading ? (
            <div className="flex items-center justify-center gap-2 p-12 text-sm text-default-500">
              <LoaderCircle className="size-4 animate-spin" /> Loading submissions...
            </div>
          ) : !error && submissions.length === 0 ? (
            <div className="p-12 text-center">
              <ClipboardCheck className="mx-auto size-9 text-default-300" />
              <p className="mt-3 font-medium text-default-800">No eligible students found</p>
              <p className="mt-1 text-sm text-default-500">No approved students are currently enrolled in the assignment’s course, branch, and batch.</p>
            </div>
          ) : filteredSubmissions.length === 0 ? (
            <div className="p-12 text-center text-sm text-default-500">No students match the current search or status filter.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-start text-sm">
                <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                  <tr>
                    <th className="px-4 py-3.5 text-start">Student</th>
                    <th className="px-4 py-3.5 text-start">Application number</th>
                    <th className="px-4 py-3.5 text-start">Submission date</th>
                    <th className="px-4 py-3.5 text-center">Attachments</th>
                    <th className="px-4 py-3.5 text-start">Review status</th>
                    <th className="px-4 py-3.5 text-end">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-default-100 text-sm text-default-800">
                  {pageSubmissions.map(submission => (
                    <tr key={submission.id} className="transition hover:bg-default-50/60">
                      <td className="px-4 py-3.5">
                        <div className="font-semibold text-default-900">{submission.student_name || submission.applicant_name || 'Student'}</div>
                        <div className="mt-0.5 text-[13px] text-default-500">{submission.student_email || submission.student_phone || 'Contact details unavailable'}</div>
                      </td>
                      <td className="px-4 py-3.5 text-default-600">{submission.application_no || '—'}</td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-sm text-default-600">
                        {submission.submission_status === 'submitted' && submission.submitted_at
                          ? formatDate(submission.submitted_at)
                          : submission.tracking_status === 'draft' ? 'Draft saved' : '—'}
                      </td>
                      <td className="px-4 py-3.5 text-center">{submission.attachments.length}</td>
                      <td className="px-4 py-3.5">
                        <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${trackingStatusStyles[submission.tracking_status]}`}>
                          {trackingStatusLabels[submission.tracking_status]}
                        </span>
                        {submission.is_late && (
                          <span className="ms-2 inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700">Late</span>
                        )}
                        {submission.tracking_status === 'evaluated' && (
                          <span className="ms-2 text-[13px] text-default-500">{submission.score} / {submission.max_score}</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-end">
                        {submission.submission_status === 'submitted' && submission.submission_id ? (
                          <Link to={`/academics/assignments/${assignmentId}/submissions/${submission.submission_id}`} className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 px-3 py-1.5 text-xs font-medium text-default-700 hover:bg-default-50">
                            <Eye className="size-3.5" /> Review
                          </Link>
                        ) : <span className="text-xs text-default-400">—</span>}
                      </td>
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

export default AssignmentSubmissionList;
