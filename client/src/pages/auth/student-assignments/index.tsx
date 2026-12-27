import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import axios from 'axios';
import { ArrowDownToLine, ArrowLeft, ArrowRight, Award, CircleCheck, ClipboardCheck, Clock3, FileText, LoaderCircle, Save, Search, Send } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import RichHtmlEditor from '@/components/RichHtmlEditor';
import StudentPortalPage from '@/pages/auth/student-portal/StudentPortalPage';
import { sanitizeRichHtml } from '@/utils/sanitizeRichHtml';
import { type AssignmentFile, type StudentAssignment } from '@/interfaces/assignmentInterface';
import type { StudentAssignmentStatusFilter as AssignmentStatusFilter } from '@/interfaces/studentInterface';
import { useAssignmentStore } from '@/store';
const downloadStudentAssignmentFile = (assignmentId: string, file: Parameters<ReturnType<typeof useAssignmentStore.getState>['downloadStudentAssignmentFile']>[1]) => useAssignmentStore.getState().downloadStudentAssignmentFile(assignmentId, file);
const getStudentAssignments = () => useAssignmentStore.getState().fetchStudentAssignments();
const saveStudentAssignmentDraft = (assignmentId: string, input: Parameters<ReturnType<typeof useAssignmentStore.getState>['saveStudentAssignmentDraft']>[1]) => useAssignmentStore.getState().saveStudentAssignmentDraft(assignmentId, input);
const submitStudentAssignment = (assignmentId: string, input: Parameters<ReturnType<typeof useAssignmentStore.getState>['submitStudentAssignment']>[1]) => useAssignmentStore.getState().submitStudentAssignment(assignmentId, input);
import { showError, showSuccess } from '@/utils/swal';

const allowedTypes = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'image/jpeg',
  'image/png',
  'text/plain',
]);

const formatDate = (value: string) =>
  new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));

const richContentClassName =
  'prose max-w-none break-words text-sm leading-6 text-default-700 [&_a]:font-medium [&_a]:text-primary [&_a]:underline [&_h1]:mb-3 [&_h1]:text-xl [&_h1]:font-semibold [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-semibold [&_h3]:mb-2 [&_h3]:font-semibold [&_li]:mb-1 [&_ol]:my-3 [&_ol]:list-decimal [&_ol]:ps-6 [&_p]:mb-3 [&_table]:w-full [&_td]:border [&_td]:border-default-200 [&_td]:p-2 [&_th]:border [&_th]:border-default-200 [&_th]:p-2 [&_ul]:my-3 [&_ul]:list-disc [&_ul]:ps-6';

const readFile = (file: File): Promise<{ file_name: string; mime_type: string; content_base64: string }> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const encoded = result.slice(result.indexOf(',') + 1);
      if (!encoded) {
        reject(new Error(`Unable to read ${file.name}`));
        return;
      }
      resolve({ file_name: file.name, mime_type: file.type, content_base64: encoded });
    };
    reader.onerror = () => reject(new Error(`Unable to read ${file.name}`));
    reader.readAsDataURL(file);
  });

const StudentAssignments = () => {
  const { assignmentId } = useParams<{ assignmentId: string }>();
  const [assignments, setAssignments] = useState<StudentAssignment[]>([]);
  const [assignmentSearch, setAssignmentSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<AssignmentStatusFilter>('all');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [files, setFiles] = useState<Record<string, File[]>>({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState<string | null>(null);
  const [savingDraft, setSavingDraft] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [accessMessage, setAccessMessage] = useState('');

  const loadAssignments = async () => {
    setError('');
    const data = await getStudentAssignments();
    setAssignments(data);
    setAnswers(Object.fromEntries(data.map(item => [item.id, item.answer || ''])));
  };

  useEffect(() => {
    let active = true;
    getStudentAssignments()
      .then(data => {
        if (!active) return;
        setAssignments(data);
        setAnswers(Object.fromEntries(data.map(item => [item.id, item.answer || ''])));
      })
      .catch((reason: unknown) => {
        if (!active) return;
        if (axios.isAxiosError<{ message?: string }>(reason) && reason.response?.status === 403) {
          setAccessMessage(reason.response.data?.message || 'Assignments are available to enrolled students.');
        } else {
          setError(reason instanceof Error ? reason.message : 'Unable to load your assignments.');
        }
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const onFilesChange = (assignmentId: string, event: ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(event.target.files || []);
    if (selected.length > 5) {
      showError('Too many files', 'Choose no more than five attachments.');
      event.target.value = '';
      return;
    }
    if (selected.some(file => !allowedTypes.has(file.type))) {
      showError('Unsupported file', 'Use PDF, Office documents, JPEG, PNG, or plain text files.');
      event.target.value = '';
      return;
    }
    if (selected.some(file => file.size > 5 * 1024 * 1024) ||
      selected.reduce((total, file) => total + file.size, 0) > 8 * 1024 * 1024) {
      showError('File size limit', 'Each file must be 5 MB or less and total attachments must not exceed 8 MB.');
      event.target.value = '';
      return;
    }
    setFiles(current => ({ ...current, [assignmentId]: selected }));
  };

  const handleSubmit = async (event: FormEvent, assignment: StudentAssignment) => {
    event.preventDefault();
    const selectedFiles = files[assignment.id] || [];
    const answer = answers[assignment.id] || '';
    if (!answer.trim() && selectedFiles.length === 0 && assignment.submission_attachments.length === 0) {
      showError('Submission is empty', 'Enter your answer or attach a file.');
      return;
    }
    setSubmitting(assignment.id);
    try {
      const attachments = await Promise.all(selectedFiles.map(readFile));
      await submitStudentAssignment(assignment.id, { answer, attachments });
      showSuccess('Assignment submitted', 'Your work has been submitted successfully.');
      setFiles(current => ({ ...current, [assignment.id]: [] }));
      await loadAssignments();
    } catch (reason) {
      showError('Unable to submit assignment', reason instanceof Error ? reason.message : 'Please try again.');
    } finally {
      setSubmitting(null);
    }
  };

  const handleSaveDraft = async (assignment: StudentAssignment) => {
    const answer = answers[assignment.id] || '';
    const selectedFiles = files[assignment.id] || [];
    if (!answer.trim() && selectedFiles.length === 0 && assignment.submission_attachments.length === 0) {
      showError('Draft is empty', 'Enter your answer or attach a file before saving the draft.');
      return;
    }

    setSavingDraft(assignment.id);
    try {
      const attachments = await Promise.all(selectedFiles.map(readFile));
      await saveStudentAssignmentDraft(assignment.id, { answer, attachments });
      showSuccess('Draft saved', 'Your assignment draft was saved. You can continue editing it before submitting.');
      setFiles(current => ({ ...current, [assignment.id]: [] }));
      await loadAssignments();
    } catch (reason) {
      showError('Unable to save draft', reason instanceof Error ? reason.message : 'Please try again.');
    } finally {
      setSavingDraft(null);
    }
  };

  const downloadFile = async (assignmentId: string, file: AssignmentFile) => {
    try {
      await downloadStudentAssignmentFile(assignmentId, file);
    } catch (reason) {
      showError('Unable to download attachment', reason instanceof Error ? reason.message : 'Please try again.');
    }
  };

  const selectedAssignment = assignments.find(assignment => assignment.id === assignmentId);
  const assignmentStats = useMemo(() => {
    const graded = assignments.filter(assignment => Boolean(assignment.graded_at));
    const scored = graded.filter(assignment => assignment.score !== null && Number(assignment.max_score) > 0);
    const averageScore = scored.length
      ? scored.reduce((total, assignment) => total + (Number(assignment.score) / Number(assignment.max_score)) * 100, 0) / scored.length
      : null;

    return {
      total: assignments.length,
      notSubmitted: assignments.filter(assignment => !assignment.submission_id).length,
      drafts: assignments.filter(assignment => assignment.submission_status === 'draft').length,
      awaitingReview: assignments.filter(assignment => assignment.submission_status === 'submitted' && !assignment.graded_at).length,
      graded: graded.length,
      averageScore,
    };
  }, [assignments]);

  const filteredAssignments = useMemo(() => {
    const query = assignmentSearch.trim().toLowerCase();
    return assignments.filter(assignment => {
      const matchesSearch = !query || [
        assignment.title,
        assignment.course_name,
        assignment.subject_name,
        assignment.batch_name,
      ].some(value => value?.toLowerCase().includes(query));
      const matchesStatus = statusFilter === 'all' ||
        (statusFilter === 'not_submitted' && !assignment.submission_id) ||
        (statusFilter === 'draft' && assignment.submission_status === 'draft') ||
        (statusFilter === 'awaiting_review' && assignment.submission_status === 'submitted' && !assignment.graded_at) ||
        (statusFilter === 'graded' && Boolean(assignment.graded_at));
      return matchesSearch && matchesStatus;
    });
  }, [assignmentSearch, assignments, statusFilter]);

  const stats = [
    { label: 'Total assignments', value: assignmentStats.total, icon: ClipboardCheck, iconClass: 'bg-blue-50 text-blue-500' },
    { label: 'Not submitted', value: assignmentStats.notSubmitted, icon: Clock3, iconClass: 'bg-amber-50 text-amber-500' },
    { label: 'Drafts', value: assignmentStats.drafts, icon: FileText, iconClass: 'bg-purple-50 text-purple-500' },
    { label: 'Awaiting review', value: assignmentStats.awaitingReview, icon: FileText, iconClass: 'bg-purple-50 text-purple-500' },
    { label: 'Graded', value: assignmentStats.graded, icon: CircleCheck, iconClass: 'bg-green-50 text-green-500' },
    { label: 'Average score', value: assignmentStats.averageScore === null ? '—' : `${assignmentStats.averageScore.toFixed(1)}%`, icon: Award, iconClass: 'bg-rose-50 text-rose-500' },
  ];

  return (
    <StudentPortalPage title={assignmentId ? 'Assignment details' : 'Assignments'}>
      {() => (
        <div className="space-y-5">
          {loading ? (
            <div className="card p-5 text-sm text-default-500">Loading assignments...</div>
          ) : error ? (
            <div className="card p-5 text-sm text-red-600" role="alert">{error}</div>
          ) : accessMessage ? (
            <div className="card p-5 text-sm text-default-600">{accessMessage}</div>
          ) : assignmentId && assignments.length === 0 ? (
            <div className="card p-8 text-center">
              <ClipboardCheck className="mx-auto size-9 text-default-300" />
              <p className="mt-3 font-medium text-default-800">No assignments available</p>
              <p className="mt-1 text-sm text-default-500">Active assignments for your enrolled courses will appear here.</p>
              <Link to="/student/assignments" className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline">
                <ArrowLeft className="size-4" /> Back to assignments
              </Link>
            </div>
          ) : assignmentId && !selectedAssignment ? (
            <div className="card p-8 text-center">
              <p className="font-medium text-default-800">Assignment not found</p>
              <p className="mt-1 text-sm text-default-500">This assignment may no longer be available.</p>
              <Link to="/student/assignments" className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline">
                <ArrowLeft className="size-4" /> Back to assignments
              </Link>
            </div>
          ) : assignmentId && selectedAssignment ? (
            (() => {
              const assignment = selectedAssignment;
              const isGraded = Boolean(assignment.graded_at);
              const isSubmitted = assignment.submission_status === 'submitted';
              const isDraft = assignment.submission_status === 'draft';
              const selectedFiles = files[assignment.id] || [];
              return (
                <div className="space-y-4">
                  <Link to="/student/assignments" className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline">
                    <ArrowLeft className="size-4" /> Back to assignments
                  </Link>
                  <header className="relative overflow-hidden rounded-2xl border border-blue-100 bg-gradient-to-br from-blue-50 via-white to-indigo-50 p-5 shadow-sm sm:p-7">
                    <div className="pointer-events-none absolute -right-10 -top-12 size-48 rounded-full bg-blue-100/50 blur-3xl" />
                    <div className="relative flex flex-wrap items-start justify-between gap-5">
                    <div className="flex items-start gap-3">
                      <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-white text-primary shadow-sm ring-1 ring-blue-100">
                        <ClipboardCheck className="size-5" />
                      </span>
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-primary">
                          {assignment.course_name}{assignment.subject_name ? ` · ${assignment.subject_name}` : ''}
                        </p>
                        <h2 className="mt-1 text-xl font-bold tracking-tight text-default-900 sm:text-2xl">{assignment.title}</h2>
                        <div className="mt-3 flex flex-wrap gap-2 text-xs font-medium text-default-600">
                          <span className="rounded-full border border-white bg-white/80 px-3 py-1.5">Due {formatDate(assignment.due_at)}</span>
                          <span className="rounded-full border border-white bg-white/80 px-3 py-1.5">Maximum score {assignment.max_score}</span>
                          {assignment.batch_name && <span className="rounded-full border border-white bg-white/80 px-3 py-1.5">{assignment.batch_name}</span>}
                        </div>
                      </div>
                    </div>
                    <span className={`inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-semibold shadow-sm ring-1 ring-inset ${isGraded ? 'bg-blue-50 text-blue-700 ring-blue-200' : isSubmitted ? 'bg-emerald-50 text-emerald-700 ring-emerald-200' : isDraft ? 'bg-purple-50 text-purple-700 ring-purple-200' : new Date(assignment.due_at) < new Date() ? 'bg-amber-50 text-amber-700 ring-amber-200' : 'bg-white text-default-700 ring-default-200'}`}>
                      <span className={`size-2 rounded-full ${isGraded ? 'bg-blue-500' : isSubmitted ? 'bg-emerald-500' : isDraft ? 'bg-purple-500' : new Date(assignment.due_at) < new Date() ? 'bg-amber-500' : 'bg-default-400'}`} />
                      {isGraded ? 'Graded' : isSubmitted ? (assignment.is_late ? 'Submitted late' : 'Submitted') : isDraft ? 'Draft' : new Date(assignment.due_at) < new Date() ? 'Past due · late submissions accepted' : 'Not submitted'}
                    </span>
                    </div>
                  </header>

                  <section className="card overflow-hidden">
                    <div className="flex items-center gap-3 border-b border-default-100 bg-default-50/70 px-5 py-4 sm:px-6">
                      <span className="flex size-9 items-center justify-center rounded-xl bg-primary/10 text-primary"><FileText className="size-4" /></span>
                      <div><h3 className="text-sm font-semibold text-default-900">Assignment instructions</h3><p className="mt-0.5 text-xs text-default-500">Review the brief and questions before submitting your work.</p></div>
                    </div>
                    <div className="space-y-5 p-5 sm:p-6">
                    {assignment.description?.trim() && (
                      <section className="rounded-xl border border-default-200 bg-white p-4 sm:p-5">
                        <h4 className="mb-3 text-xs font-semibold uppercase tracking-wide text-default-500">Instructions</h4>
                        <div className={richContentClassName} dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(assignment.description) }} />
                      </section>
                    )}
                    {assignment.question?.trim() && (
                      <section className="rounded-xl border border-blue-100 border-l-4 border-l-primary bg-blue-50/40 p-4 sm:p-5">
                        <h4 className="mb-3 text-xs font-semibold uppercase tracking-wide text-primary">Question / Task</h4>
                        <div className={richContentClassName} dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(assignment.question) }} />
                      </section>
                    )}
                    {assignment.attachments.length > 0 && (
                      <section>
                        <h4 className="mb-3 text-xs font-semibold uppercase tracking-wide text-default-500">Course materials</h4>
                        <div className="flex flex-wrap gap-2">
                          {assignment.attachments.map(file => (
                            <button key={file.id} type="button" onClick={() => void downloadFile(assignment.id, file)} className="inline-flex max-w-full items-center gap-2 rounded-xl border border-default-200 bg-white px-3 py-2.5 text-left text-sm font-medium text-primary shadow-sm transition hover:border-primary/40 hover:bg-primary/5">
                              <ArrowDownToLine className="size-4" />{file.file_name}
                            </button>
                          ))}
                        </div>
                      </section>
                    )}
                    </div>
                  </section>

                  <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
                    <section className="card min-w-0 overflow-hidden">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-default-100 bg-default-50/70 px-5 py-4 sm:px-6">
                      <div className="flex items-center gap-2 text-sm font-semibold text-default-900"><FileText className="size-4 text-primary" /> Your submission</div>
                      {(isDraft || isSubmitted) && <span className={`rounded-full px-3 py-1 text-xs font-semibold ${isDraft ? 'bg-purple-50 text-purple-700' : 'bg-emerald-50 text-emerald-700'}`}>{isDraft ? 'Draft saved' : assignment.is_late ? 'Submitted late' : 'Submitted'}</span>}
                    </div>
                    <div className="space-y-5 p-5 sm:p-6">
                    {assignment.submission_id && (
                      <section className="space-y-4 rounded-xl border border-default-200 bg-default-50/70 p-4 sm:p-5">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-default-200 pb-3 text-sm font-semibold text-default-800">
                          {isDraft ? 'Saved draft' : 'Submitted answer'}
                          {assignment.submitted_at && <span className="text-xs font-normal text-default-500">{isDraft ? 'Last saved' : 'Submitted'} {formatDate(assignment.submitted_at)}</span>}
                        </div>
                        {assignment.answer && (
                          <div
                            className={richContentClassName}
                            dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(assignment.answer) }}
                          />
                        )}
                        {assignment.submission_attachments.length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {assignment.submission_attachments.map(file => (
                              <button key={file.id} type="button" onClick={() => void downloadFile(assignment.id, file)} className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3 py-2 text-sm text-default-700 hover:bg-default-50">
                                <ArrowDownToLine className="size-4" />{file.file_name}
                              </button>
                            ))}
                          </div>
                        )}
                      </section>
                    )}

                    {!isGraded && (
                      <form onSubmit={event => void handleSubmit(event, assignment)} className="space-y-3 border-t border-default-100 pt-4">
                        <div>
                          <p className="mb-2 text-sm font-semibold text-default-800">
                          {isSubmitted ? 'Update your answer' : isDraft ? 'Continue your answer' : 'Write your answer'}
                          </p>
                          <RichHtmlEditor
                            value={answers[assignment.id] || ''}
                            onChange={answer => setAnswers(current => ({ ...current, [assignment.id]: answer }))}
                            placeholder="Write and format your response here..."
                            helperText="Use the editor to format your answer with headings, lists, links, and tables."
                            minHeight="180px"
                            templateType="materials"
                            showTemplateButton={false}
                            allowImages={false}
                          />
                        </div>
                        <label className="block text-sm font-semibold text-default-800">
                          Attach files <span className="font-normal text-default-500">· Optional, up to 5 files and 8 MB total</span>
                          <span className="mt-2 block rounded-xl border border-dashed border-default-300 bg-default-50 p-3"><input type="file" multiple accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.jpg,.jpeg,.png,.txt" onChange={event => onFilesChange(assignment.id, event)} className="block w-full text-sm font-normal text-default-600 file:me-3 file:rounded-lg file:border-0 file:bg-white file:px-3 file:py-2 file:text-sm file:font-semibold file:text-primary file:shadow-sm" />
                          {selectedFiles.length > 0 && <span className="mt-1 block text-xs text-default-500">{selectedFiles.map(file => file.name).join(', ')}</span>}
                          </span>
                        </label>
                        <div className="flex justify-end">
                          <div className="flex flex-wrap justify-end gap-2">
                            {!isSubmitted && (
                              <button
                                type="button"
                                disabled={savingDraft === assignment.id || submitting === assignment.id}
                                onClick={() => void handleSaveDraft(assignment)}
                              className="inline-flex items-center gap-2 rounded-lg border border-default-200 bg-white px-4 py-2.5 text-sm font-semibold text-default-700 shadow-sm transition hover:bg-default-50 disabled:opacity-60"
                              >
                                {savingDraft === assignment.id ? <LoaderCircle className="size-4 animate-spin" /> : <Save className="size-4" />}
                                Save draft
                              </button>
                            )}
                            <button
                              disabled={submitting === assignment.id || savingDraft === assignment.id}
                              type="submit"
                              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:brightness-95 disabled:opacity-60"
                            >
                              {submitting === assignment.id ? <LoaderCircle className="size-4 animate-spin" /> : <Send className="size-4" />}
                              {isSubmitted ? 'Update submission' : 'Submit assignment'}
                            </button>
                          </div>
                        </div>
                      </form>
                    )}
                    </div>
                    </section>

                    <aside className="card h-fit overflow-hidden">
                      <div className="flex items-center gap-2 border-b border-default-100 bg-default-50/70 px-5 py-4 text-sm font-semibold text-default-900"><Award className="size-4 text-primary" /> Grade &amp; review</div>
                      <div className="p-5 sm:p-6">
                      {isGraded ? (
                        <div className="mt-4 space-y-4">
                          <div className="rounded-xl border border-blue-100 bg-gradient-to-br from-blue-50 to-indigo-50 p-4">
                            <p className="text-xs font-medium uppercase tracking-wide text-default-500">Score</p>
                            <p className="mt-1 text-3xl font-bold tracking-tight text-primary">
                              {assignment.score} <span className="text-sm font-medium text-default-500">/ {assignment.max_score}</span>
                            </p>
                          </div>
                          <div>
                            <p className="text-xs font-medium uppercase tracking-wide text-default-500">Admin review</p>
                            {assignment.feedback ? (
                              <p className="mt-2 whitespace-pre-wrap rounded-lg bg-white p-3 text-sm leading-6 text-default-700">{assignment.feedback}</p>
                            ) : (
                              <p className="mt-2 rounded-lg bg-white p-3 text-sm text-default-500">No written feedback was provided.</p>
                            )}
                          </div>
                          {assignment.graded_at && (
                            <p className="text-xs text-default-500">Reviewed {formatDate(assignment.graded_at)}</p>
                          )}
                        </div>
                      ) : (
                        <div className="mt-1 rounded-xl border border-amber-100 bg-amber-50/70 p-4 text-sm text-default-700">
                          <div className="mb-2 flex size-9 items-center justify-center rounded-full bg-white text-amber-600"><Clock3 className="size-4" /></div>
                          <p className="font-semibold text-default-900">{isSubmitted ? 'Awaiting review' : 'Review appears here'}</p>
                          <p className="mt-1 leading-5">{isSubmitted
                            ? 'Your assignment has been submitted. Your score and feedback will appear here after review.'
                            : 'Submit your assignment to receive a score and feedback from your instructor.'}</p>
                        </div>
                      )}
                      </div>
                    </aside>
                  </div>
                </div>
              );
            })()
          ) : (
            <div className="space-y-5">
              <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6" aria-label="Assignment statistics">
                {stats.map(({ label, value, icon: Icon, iconClass }) => (
                  <div key={label} className="card flex min-h-20 flex-row items-center gap-4 px-4 py-3">
                    <span className={`flex size-11 shrink-0 items-center justify-center rounded-full ${iconClass}`}>
                      <Icon className="size-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm text-default-500">{label}</p>
                      <p className="mt-0.5 text-lg font-semibold leading-tight text-default-900">{value}</p>
                    </div>
                  </div>
                ))}
              </section>

              <section className="overflow-hidden rounded-xl border border-default-200 bg-white shadow-sm">
                <div className="flex flex-col gap-4 border-b border-default-200 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="font-semibold text-default-900">Assignment list</h2>
                    <p className="text-sm text-default-500">Review assignments, submissions, and grades.</p>
                  </div>
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <label className="relative block">
                      <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-default-400" />
                      <input
                        type="search"
                        value={assignmentSearch}
                        onChange={event => setAssignmentSearch(event.target.value)}
                        placeholder="Search assignments..."
                        aria-label="Search assignments"
                        className="w-full rounded-lg border border-default-200 py-2 ps-9 pe-3 text-sm outline-none focus:border-blue-500 sm:w-64"
                      />
                    </label>
                    <select
                      value={statusFilter}
                      onChange={event => {
                        const value = event.target.value;
                        if (value === 'all' || value === 'not_submitted' || value === 'draft' || value === 'awaiting_review' || value === 'graded') {
                          setStatusFilter(value);
                        }
                      }}
                      aria-label="Filter assignments by status"
                      className="rounded-lg border border-default-200 bg-white px-3 py-2 text-sm text-default-700 outline-none focus:border-blue-500"
                    >
                      <option value="all">All statuses</option>
                      <option value="not_submitted">Not submitted</option>
                      <option value="draft">Draft</option>
                      <option value="awaiting_review">Awaiting review</option>
                      <option value="graded">Graded</option>
                    </select>
                  </div>
                </div>

                {assignments.length === 0 ? (
                  <div className="p-10 text-center">
                    <ClipboardCheck className="mx-auto size-9 text-default-300" />
                    <p className="mt-3 font-medium text-default-800">No assignments available</p>
                    <p className="mt-1 text-sm text-default-500">Active assignments for your enrolled courses will appear here.</p>
                  </div>
                ) : filteredAssignments.length === 0 ? (
                  <div className="p-10 text-center text-sm text-default-500">No assignments match your search or status filter.</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-start text-sm">
                      <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase text-default-600">
                        <tr>
                          <th className="px-4 py-3.5 text-start">Assignment</th>
                          <th className="px-4 py-3.5 text-start">Course &amp; batch</th>
                          <th className="px-4 py-3.5 text-start">Due date</th>
                          <th className="px-4 py-3.5 text-center">Max score</th>
                          <th className="px-4 py-3.5 text-center">Your score</th>
                          <th className="px-4 py-3.5 text-start">Status</th>
                          <th className="px-4 py-3.5 text-end">Details</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-default-100 text-default-700">
                        {filteredAssignments.map(assignment => {
                          const isGraded = Boolean(assignment.graded_at);
                          const isSubmitted = assignment.submission_status === 'submitted';
                          const isDraft = assignment.submission_status === 'draft';
                          const isPastDue = new Date(assignment.due_at) < new Date();
                          return (
                            <tr key={assignment.id} className="transition hover:bg-default-50/60">
                              <td className="px-4 py-3.5">
                                <Link to={`/student/assignments/${assignment.id}`} className="font-semibold text-default-900 hover:text-primary">
                                  {assignment.title}
                                </Link>
                              </td>
                              <td className="px-4 py-3.5">
                                <div className="font-medium text-default-800">{assignment.course_name}</div>
                                <div className="mt-0.5 text-xs text-default-500">{assignment.batch_name || 'All batches'}</div>
                              </td>
                              <td className="whitespace-nowrap px-4 py-3.5 text-xs text-default-600">{formatDate(assignment.due_at)}</td>
                              <td className="px-4 py-3.5 text-center font-medium">{assignment.max_score}</td>
                              <td className="px-4 py-3.5 text-center">
                                {isGraded ? `${assignment.score} / ${assignment.max_score}` : '—'}
                              </td>
                              <td className="px-4 py-3.5">
                                <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${isGraded ? 'border-blue-200 bg-blue-50 text-blue-700' : isDraft ? 'border-purple-200 bg-purple-50 text-purple-700' : isSubmitted ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : isPastDue ? 'border-amber-200 bg-amber-50 text-amber-700' : 'border-default-200 bg-default-100 text-default-700'}`}>
                                  {isGraded ? 'Graded' : isDraft ? 'Draft' : isSubmitted ? (assignment.is_late ? 'Submitted late' : 'Awaiting review') : isPastDue ? 'Past due' : 'Not submitted'}
                                </span>
                              </td>
                              <td className="px-4 py-3.5 text-end">
                                <Link to={`/student/assignments/${assignment.id}`} className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 px-3 py-1.5 text-xs font-medium text-default-700 hover:bg-default-50">
                                  View <ArrowRight className="size-3.5" />
                                </Link>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      )}
    </StudentPortalPage>
  );
};

export default StudentAssignments;
