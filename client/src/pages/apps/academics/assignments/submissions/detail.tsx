import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowDownToLine,
  ArrowLeft,
  CalendarDays,
  Check,

  FileText,
  LoaderCircle,
  Mail,
  Phone,
  Save,
  UserRound,
} from 'lucide-react';
import PageMeta from '@/components/PageMeta';
import { showError, showSuccess } from '@/utils/swal';
import { sanitizeRichHtml } from '@/utils/sanitizeRichHtml';
import { type Assignment, type AssignmentSubmission } from '@/interfaces/assignmentInterface';
import { useAssignmentStore } from '@/store';
const downloadAssignmentFile = (assignmentId: string, file: Parameters<ReturnType<typeof useAssignmentStore.getState>['downloadAssignmentFile']>[1]) => useAssignmentStore.getState().downloadAssignmentFile(assignmentId, file);
const getAssignments = () => useAssignmentStore.getState().fetchAssignments();
const getAssignmentSubmissions = (id: string) => useAssignmentStore.getState().fetchAssignmentSubmissions(id);
const gradeAssignmentSubmission = (assignmentId: string, submissionId: string, input: { score: number; feedback: string }) => useAssignmentStore.getState().gradeAssignmentSubmission(assignmentId, submissionId, input);

const formatDate = (value: string) =>
  new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));

const AssignmentSubmissionReview = () => {
  const { assignmentId, submissionId } = useParams<{ assignmentId: string; submissionId: string }>();
  const [assignment, setAssignment] = useState<Assignment | null>(null);
  const [submission, setSubmission] = useState<AssignmentSubmission | null>(null);
  const [score, setScore] = useState('');
  const [feedback, setFeedback] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    if (!assignmentId || !submissionId) {
      setError('Assignment or submission was not specified.');
      setLoading(false);
      return () => { active = false; };
    }

    Promise.all([getAssignments(), getAssignmentSubmissions(assignmentId)])
      .then(([assignments, submissions]) => {
        if (!active) return;
        const foundAssignment = assignments.find(item => item.id === assignmentId);
        const foundSubmission = submissions.find(item => item.submission_id === submissionId && item.submission_status === 'submitted');
        if (!foundAssignment || !foundSubmission) {
          setError('Submission not found or you do not have access to it.');
          return;
        }
        setAssignment(foundAssignment);
        setSubmission(foundSubmission);
        setScore(foundSubmission.score === null ? '' : String(foundSubmission.score));
        setFeedback(foundSubmission.feedback || '');
      })
      .catch(reason => {
        if (active) setError(reason instanceof Error ? reason.message : 'Unable to load submission details.');
      })
      .finally(() => { if (active) setLoading(false); });

    return () => { active = false; };
  }, [assignmentId, submissionId]);

  const handleSaveReview = async (event: FormEvent) => {
    event.preventDefault();
    if (!assignment || !submission) return;
    const numericScore = Number(score);
    if (score.trim() === '' || !Number.isFinite(numericScore) || numericScore < 0 || numericScore > Number(submission.max_score)) {
      showError('Invalid score', `Enter a score from 0 to ${submission.max_score}.`);
      return;
    }

    setSaving(true);
    try {
      await gradeAssignmentSubmission(assignment.id, submission.id, {
        score: numericScore,
        feedback: feedback.trim(),
      });
      setSubmission(current => current ? {
        ...current,
        score: numericScore,
        feedback: feedback.trim(),
        graded_at: new Date().toISOString(),
      } : current);
      showSuccess('Review saved', 'The grade and feedback are now available to the student.');
    } catch (reason) {
      showError('Unable to save review', reason instanceof Error ? reason.message : 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const downloadFile = async (file: AssignmentSubmission['attachments'][number]) => {
    if (!assignment) return;
    try {
      await downloadAssignmentFile(assignment.id, file);
    } catch (reason) {
      showError('Unable to download submission file', reason instanceof Error ? reason.message : 'Please try again.');
    }
  };

  const studentName = submission?.student_name || submission?.applicant_name || 'Student';
  const scorePercent = submission && Number(submission.max_score) > 0 && score.trim() !== ''
    ? Math.min(100, Math.max(0, (Number(score) / Number(submission.max_score)) * 100))
    : 0;

  return (
    <>
      <PageMeta title="Review submission | Academics" />
      <main className="space-y-5 pb-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center justify-end">
          <Link to={`/academics/assignments/${assignmentId}/submissions`} className="inline-flex items-center gap-2 rounded-xl border border-default-200 bg-white px-4 py-2.5 text-sm font-medium text-default-700 shadow-sm transition hover:border-primary/30 hover:bg-primary/5 hover:text-primary">
            <ArrowLeft className="size-4" /> All submissions
          </Link>
        </div>

        {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
        {loading ? (
          <div className="flex items-center justify-center gap-2 rounded-xl border border-default-200 bg-white p-12 text-sm text-default-500">
            <LoaderCircle className="size-4 animate-spin" /> Loading submission...
          </div>
        ) : assignment && submission ? (
          <>
            <section className="rounded-2xl border border-primary/15 bg-gradient-to-r from-primary/[0.08] via-white to-indigo-50/70 p-5 shadow-sm sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-default-500">
                    {assignment.course_name}{assignment.subject_name ? ` · ${assignment.subject_name}` : ''}
                  </p>
                  <h2 className="mt-1 text-lg font-semibold text-default-900">{assignment.title}</h2>
                  <p className="mt-1 text-sm text-default-500">
                    {assignment.batch_name ? `${assignment.batch_name} · ` : ''}
                    Due {formatDate(assignment.due_at)} · Maximum score {assignment.max_score}
                  </p>
                </div>
                {submission.is_late && <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700">Submitted late</span>}
              </div>
            </section>

            <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.25fr)_minmax(360px,0.75fr)]">
              <div className="space-y-5">
                <section className="overflow-hidden rounded-2xl border border-default-200 bg-white shadow-sm">
                  <header className="flex items-center justify-between border-b border-default-100 bg-default-50/70 px-5 py-4">
                    <div><h2 className="font-semibold text-default-900">Student details</h2><p className="mt-0.5 text-xs text-default-500">Submission received {formatDate(submission.submitted_at)}</p></div>
                    <span className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary"><UserRound className="size-5" /></span>
                  </header>
                  <dl className="grid gap-3 p-4 sm:grid-cols-2 sm:p-5">
                    <div className="flex items-start gap-3 rounded-xl bg-default-50/80 p-3.5">
                      <UserRound className="mt-0.5 size-4 text-primary" />
                      <div><dt className="text-xs text-default-500">Student name</dt><dd className="mt-0.5 text-sm font-medium text-default-900">{studentName}</dd></div>
                    </div>
                    <div className="flex items-start gap-3 rounded-xl bg-default-50/80 p-3.5">
                      <FileText className="mt-0.5 size-4 text-primary" />
                      <div><dt className="text-xs text-default-500">Application number</dt><dd className="mt-0.5 text-sm font-medium text-default-900">{submission.application_no || 'Not available'}</dd></div>
                    </div>
                    <div className="flex items-start gap-3 rounded-xl bg-default-50/80 p-3.5">
                      <Mail className="mt-0.5 size-4 text-primary" />
                      <div><dt className="text-xs text-default-500">Email</dt><dd className="mt-0.5 break-all text-sm font-medium text-default-900">{submission.student_email || 'Not provided'}</dd></div>
                    </div>
                    <div className="flex items-start gap-3 rounded-xl bg-default-50/80 p-3.5">
                      <Phone className="mt-0.5 size-4 text-primary" />
                      <div><dt className="text-xs text-default-500">Phone</dt><dd className="mt-0.5 text-sm font-medium text-default-900">{submission.student_phone || 'Not provided'}</dd></div>
                    </div>
                    <div className="flex items-start gap-3 rounded-xl bg-default-50/80 p-3.5 sm:col-span-2">
                      <CalendarDays className="mt-0.5 size-4 text-primary" />
                      <div><dt className="text-xs text-default-500">Submitted on</dt><dd className="mt-0.5 text-sm font-medium text-default-900">{formatDate(submission.submitted_at)}</dd></div>
                    </div>
                  </dl>
                </section>

                <section className="overflow-hidden rounded-2xl border border-default-200 bg-white shadow-sm">
                  <header className="flex items-center justify-between border-b border-default-100 bg-default-50/70 px-5 py-4">
                    <div><h2 className="font-semibold text-default-900">Student submission</h2><p className="mt-0.5 text-xs text-default-500">Review the response and any attached work</p></div>
                    <span className="flex size-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600"><FileText className="size-5" /></span>
                  </header>
                  <div className="space-y-4 p-4 sm:p-5">
                    {submission.answer ? (
                      <div
                        className="prose max-w-none break-words rounded-lg bg-default-50 p-4 text-sm leading-6 text-default-700 [&_a]:font-medium [&_a]:text-primary [&_a]:underline [&_h1]:mb-3 [&_h1]:text-xl [&_h1]:font-semibold [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-semibold [&_h3]:mb-2 [&_h3]:font-semibold [&_li]:mb-1 [&_ol]:my-3 [&_ol]:list-decimal [&_ol]:ps-6 [&_p]:mb-3 [&_table]:w-full [&_td]:border [&_td]:border-default-200 [&_td]:p-2 [&_th]:border [&_th]:border-default-200 [&_th]:p-2 [&_ul]:my-3 [&_ul]:list-disc [&_ul]:ps-6"
                        dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(submission.answer) }}
                      />
                    ) : (
                      <div className="min-h-24 rounded-lg bg-default-50 p-4 text-sm leading-6 text-default-500">
                        No written answer was included.
                      </div>
                    )}
                    {submission.attachments.length > 0 && (
                      <div>
                        <h3 className="mb-2 text-sm font-medium text-default-800">Attached files</h3>
                        <div className="flex flex-wrap gap-2">
                          {submission.attachments.map(file => (
                            <button key={file.id} type="button" onClick={() => void downloadFile(file)} className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 px-3 py-2 text-sm text-default-700 hover:bg-default-50">
                              <ArrowDownToLine className="size-4" /> {file.file_name}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </section>
              </div>

              <section className="h-fit overflow-hidden rounded-2xl border border-default-200 bg-white shadow-sm xl:sticky xl:top-5">
                <header className="border-b border-default-100 bg-gradient-to-r from-primary/[0.07] to-white px-5 py-4">
                  <div className="flex items-center gap-3"><span className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary"><Check className="size-5" /></span><div><h2 className="font-semibold text-default-900">Grade and review</h2><p className="mt-0.5 text-sm text-default-500">Visible to the student after saving</p></div></div>
                </header>
                <form onSubmit={handleSaveReview} className="space-y-5 p-4 sm:p-5">
                  {submission.graded_at && (
                    <div className="rounded-xl border border-blue-100 bg-blue-50 px-3.5 py-3 text-xs font-medium text-blue-800">
                      Last reviewed {formatDate(submission.graded_at)}
                    </div>
                  )}
                  <label className="block text-sm font-medium text-default-700">
                    Score <span className="font-normal text-default-500">(out of {submission.max_score})</span>
                    <input
                      required
                      type="number"
                      min="0"
                      max={submission.max_score}
                      step="0.01"
                      value={score}
                      onChange={event => setScore(event.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-default-200 bg-white px-3.5 py-3 text-sm shadow-sm outline-none transition focus:border-primary focus:ring-4 focus:ring-primary/10"
                    />
                    <div aria-hidden="true" className="mt-3 space-y-2 px-1">
                      <div className="flex items-center justify-between gap-3 text-xs leading-5 text-default-500"><span>Score preview</span><span className="shrink-0 font-semibold text-default-700">{score.trim() === '' ? '—' : `${score} / ${submission.max_score}`}</span></div>
                      <div className="h-2 overflow-hidden rounded-full bg-default-100"><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${scorePercent}%` }} /></div>
                    </div>
                  </label>
                  <label className="block text-sm font-medium text-default-700">
                    Feedback / review
                    <textarea
                      rows={7}
                      maxLength={10000}
                      value={feedback}
                      onChange={event => setFeedback(event.target.value)}
                      placeholder="Write feedback for the student..."
                      className="mt-1.5 w-full resize-y rounded-xl border border-default-200 bg-white px-3.5 py-3 text-sm leading-6 shadow-sm outline-none transition focus:border-primary focus:ring-4 focus:ring-primary/10"
                    />
                  </label>
                  <button disabled={saving} type="submit" className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-60">
                    {saving ? <LoaderCircle className="size-4 animate-spin" /> : submission.graded_at ? <Save className="size-4" /> : <Check className="size-4" />}
                    {saving ? 'Saving review...' : 'Save grade and review'}
                  </button>
                </form>
              </section>
            </div>
          </>
        ) : null}
      </main>
    </>
  );
};

export default AssignmentSubmissionReview;
