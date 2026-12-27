import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import SearchableSelect from '@/components/SearchableSelect';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowDownToLine,
  Check,

  ClipboardCheck,
  ClipboardList,
  Eye,
  EyeOff,
  LoaderCircle,
  Pencil,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import PageMeta from '@/components/PageMeta';
import Pagination from '@/components/Pagination';
import { usePagination } from '@/components/usePagination';
import { usePermissions } from '@/utils/permissions';
import RichHtmlEditor from '@/components/RichHtmlEditor';
import DeleteConfirmModal from '@/components/DeleteConfirmModal';
import { showError, showSuccess } from '@/utils/swal';
import { type Assignment, type AssignmentBatchOption, type AssignmentFile, type AssignmentInput, type AssignmentOption, type AssignmentSubjectOption } from '@/interfaces/assignmentInterface';
import { useAssignmentStore } from '@/store';
const createAssignment = (input: Parameters<ReturnType<typeof useAssignmentStore.getState>['createAssignment']>[0]) => useAssignmentStore.getState().createAssignment(input);
const deleteAssignment = (id: string) => useAssignmentStore.getState().deleteAssignment(id);
const downloadAssignmentFile = (assignmentId: string, file: Parameters<ReturnType<typeof useAssignmentStore.getState>['downloadAssignmentFile']>[1]) => useAssignmentStore.getState().downloadAssignmentFile(assignmentId, file);
const getAssignments = () => useAssignmentStore.getState().fetchAssignments();
const getAssignmentOptions = () => useAssignmentStore.getState().fetchAssignmentOptions();
const updateAssignment = (id: string, input: Parameters<ReturnType<typeof useAssignmentStore.getState>['updateAssignment']>[1]) => useAssignmentStore.getState().updateAssignment(id, input);
const updateAssignmentStatus = (id: string, status: Parameters<ReturnType<typeof useAssignmentStore.getState>['updateAssignmentStatus']>[1]) => useAssignmentStore.getState().updateAssignmentStatus(id, status);

type AssignmentForm = {
  title: string;
  description: string;
  question: string;
  course_id: string;
  subject_id: string;
  branch_id: string;
  batch_id: string;
  due_at: string;
  max_score: string;
  status: 'active' | 'inactive';
  attachments: File[];
};

type AssignmentFieldErrors = {
  title?: string;
  course_id?: string;
  subject_id?: string;
  due_at?: string;
  max_score?: string;
  question?: string;
};

const emptyForm: AssignmentForm = {
  title: '',
  description: '',
  question: '',
  course_id: '',
  subject_id: '',
  branch_id: '',
  batch_id: '',
  due_at: '',
  max_score: '100',
  status: 'active',
  attachments: [],
};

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

const readFile = (file: File): Promise<AssignmentInput['attachments'][number]> =>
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

const formatDate = (value: string) =>
  new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));

const toDateTimeLocal = (value: string) => {
  const date = new Date(value);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
};

const hasRichTextContent = (value: string) =>
  value.replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;/gi, ' ').trim().length > 0;

const AssignmentManagement = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { id: editId } = useParams<{ id: string }>();
  const { can } = usePermissions();
  const canAddAssignment = can('learning', 'can_add');
  const canEditAssignment = can('learning', 'can_edit');
  const canDeleteAssignment = can('learning', 'can_delete');
  const isCreatePage = location.pathname === '/academics/assignments/create';
  const isEditPage = location.pathname.startsWith('/academics/assignments/edit/');
  const isFormPage = isCreatePage || isEditPage;
  const [courses, setCourses] = useState<AssignmentOption[]>([]);
  const [subjects, setSubjects] = useState<AssignmentSubjectOption[]>([]);
  const [branches, setBranches] = useState<AssignmentOption[]>([]);
  const [batches, setBatches] = useState<AssignmentBatchOption[]>([]);
  const [loadingOptions, setLoadingOptions] = useState(true);
  const [loadingAssignments, setLoadingAssignments] = useState(true);
  const [error, setError] = useState('');
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [assignmentSearch, setAssignmentSearch] = useState('');
  const [form, setForm] = useState<AssignmentForm>(emptyForm);
  const [fieldErrors, setFieldErrors] = useState<AssignmentFieldErrors>({});
  const [editingAssignment, setEditingAssignment] = useState<Assignment | null>(null);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Assignment | null>(null);
  const [deleting, setDeleting] = useState(false);

  const availableBatches = useMemo(
    () => batches.filter(batch =>
      (!form.course_id || batch.course_id === form.course_id) &&
      (!form.branch_id || !batch.branch_id || batch.branch_id === form.branch_id),
    ),
    [batches, form.branch_id, form.course_id],
  );
  const availableSubjects = useMemo(
    () => subjects.filter(subject => subject.course_id === form.course_id),
    [form.course_id, subjects],
  );

  const filteredAssignments = useMemo(() => {
    const query = assignmentSearch.trim().toLowerCase();
    if (!query) return assignments;
    return assignments.filter(assignment =>
      [
        assignment.title,
        assignment.course_name,
        assignment.subject_name,
        assignment.branch_name,
        assignment.batch_name,
      ].some(value => value?.toLowerCase().includes(query)),
    );
  }, [assignments, assignmentSearch]);

  const {
    currentPage: assignmentPage,
    pageItems: paginatedAssignments,
    pageSize: assignmentPageSize,
    setPage: setAssignmentPage,
    totalItems: totalAssignmentItems,
  } = usePagination(filteredAssignments);

  useEffect(() => {
    let active = true;
    setError('');
    setFieldErrors({});
    setLoadingOptions(true);
    setLoadingAssignments(true);
    setEditingAssignment(null);
    if (isEditPage) setForm(emptyForm);
    Promise.all([getAssignmentOptions(), getAssignments()])
      .then(([options, assignmentList]) => {
        if (!active) return;
        setCourses(options.courses);
        setSubjects(options.subjects);
        setBranches(options.branches);
        setBatches(options.batches);
        setAssignments(assignmentList);
        if (isEditPage) {
          const target = assignmentList.find(assignment => assignment.id === editId);
          if (!target) {
            setEditingAssignment(null);
            setError('Assignment not found or you do not have access to it.');
          } else {
            setEditingAssignment(target);
            if (target.submission_count > 0) {
              setError('Assignments with student submissions cannot be edited.');
            } else {
              setForm({
                title: target.title,
                description: target.description,
                question: target.question,
                course_id: target.course_id,
                subject_id: target.subject_id || '',
                branch_id: target.branch_id || '',
                batch_id: target.batch_id || '',
                due_at: toDateTimeLocal(target.due_at),
                max_score: String(target.max_score),
                status: target.status,
                attachments: [],
              });
            }
          }
        } else {
          setEditingAssignment(null);
          setForm(emptyForm);
        }
      })
      .catch(reason => {
        if (active) setError(reason instanceof Error ? reason.message : 'Unable to load assignment options.');
      })
      .finally(() => {
        if (active) {
          setLoadingOptions(false);
          setLoadingAssignments(false);
        }
      });
    return () => { active = false; };
  }, [editId, isEditPage]);

  const refreshAssignments = async () => {
    setLoadingAssignments(true);
    try {
      setAssignments(await getAssignments());
      setError('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load assignments.');
    } finally {
      setLoadingAssignments(false);
    }
  };

  const onFilesChange = (event: ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(event.target.files || []);
    const existingAttachments = editingAssignment?.attachments || [];
    if (existingAttachments.length + selected.length > 5) {
      showError('Too many files', `This assignment can have no more than five attachments total. It already has ${existingAttachments.length}.`);
      event.target.value = '';
      return;
    }
    if (selected.some(file => !allowedTypes.has(file.type))) {
      showError('Unsupported file', 'Use PDF, Office documents, JPEG, PNG, or plain text files.');
      event.target.value = '';
      return;
    }
    if (
      selected.some(file => file.size > 5 * 1024 * 1024) ||
      existingAttachments.reduce((total, file) => total + (file.size_bytes || 0), 0) +
        selected.reduce((total, file) => total + file.size, 0) > 8 * 1024 * 1024
    ) {
      showError('File size limit', 'Each file must be 5 MB or less and total attachments must not exceed 8 MB.');
      event.target.value = '';
      return;
    }
    setForm(current => ({ ...current, attachments: selected }));
  };

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    if (isEditPage && (!editingAssignment || editingAssignment.submission_count > 0)) {
      showError('Unable to edit assignment', 'Assignments with student submissions cannot be edited.');
      return;
    }

    const nextFieldErrors: AssignmentFieldErrors = {};
    if (!form.title.trim()) nextFieldErrors.title = 'Assignment title is required.';
    if (!form.course_id) nextFieldErrors.course_id = 'Select a course.';
    if (!form.subject_id) nextFieldErrors.subject_id = 'Select a subject.';
    if (!form.due_at) nextFieldErrors.due_at = 'Due date and time are required.';
    else if (Number.isNaN(new Date(form.due_at).getTime())) nextFieldErrors.due_at = 'Enter a valid due date and time.';
    const maxScore = Number(form.max_score);
    if (
      !form.max_score.trim() ||
      !Number.isFinite(maxScore) ||
      maxScore < 0 ||
      maxScore > 999_999.99
    ) {
      nextFieldErrors.max_score = 'Enter a maximum score from 0 to 999,999.99.';
    }
    if (!hasRichTextContent(form.question)) nextFieldErrors.question = 'Assignment question is required.';
    setFieldErrors(nextFieldErrors);
    if (Object.keys(nextFieldErrors).length > 0) {
      return;
    }
    setSaving(true);
    try {
      const input: AssignmentInput = {
        title: form.title.trim(),
        description: form.description.trim(),
        question: form.question.trim(),
        course_id: form.course_id,
        subject_id: form.subject_id,
        branch_id: form.branch_id || null,
        batch_id: form.batch_id || null,
        due_at: new Date(form.due_at).toISOString(),
        max_score: Number(form.max_score),
        status: form.status,
        attachments: await Promise.all(form.attachments.map(readFile)),
      };
      if (isEditPage && editingAssignment) {
        await updateAssignment(editingAssignment.id, input);
        showSuccess('Assignment updated', 'The assignment details have been saved.');
      } else {
        await createAssignment(input);
        showSuccess(
          form.status === 'active' ? 'Assignment activated' : 'Assignment saved as inactive',
          form.status === 'active'
            ? 'Eligible students can now view and submit this assignment.'
            : 'This assignment will stay hidden from students until activated.',
        );
      }
      setForm(emptyForm);
      setFileInputKey(key => key + 1);
      await refreshAssignments();
      navigate('/academics/assignments');
    } catch (reason) {
      showError(isEditPage ? 'Unable to update assignment' : 'Unable to create assignment', reason instanceof Error ? reason.message : 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const toggleAssignmentStatus = async (assignment: Assignment) => {
    const status = assignment.status === 'active' ? 'inactive' : 'active';
    try {
      await updateAssignmentStatus(assignment.id, status);
      showSuccess(
        status === 'active' ? 'Assignment activated' : 'Assignment deactivated',
        status === 'active' ? 'Students can now access this assignment.' : 'This assignment is now hidden from students.',
      );
      await refreshAssignments();
    } catch (reason) {
      showError('Unable to update assignment status', reason instanceof Error ? reason.message : 'Please try again.');
    }
  };

  const openSubmissions = (assignment: Assignment) =>
    navigate(`/academics/assignments/${assignment.id}/submissions`);

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteAssignment(deleteTarget.id);
      setAssignments(current => current.filter(assignment => assignment.id !== deleteTarget.id));
      showSuccess('Assignment deleted', `"${deleteTarget.title}" and its submissions have been deleted.`);
      setDeleteTarget(null);
    } catch (reason) {
      showError('Unable to delete assignment', reason instanceof Error ? reason.message : 'Please try again.');
    } finally {
      setDeleting(false);
    }
  };

  const downloadFile = async (assignmentId: string, file: AssignmentFile) => {
    try {
      await downloadAssignmentFile(assignmentId, file);
    } catch (reason) {
      showError('Unable to download attachment', reason instanceof Error ? reason.message : 'Please try again.');
    }
  };

  return (
    <>
      <PageMeta title={`${isEditPage ? 'Edit assignment' : isCreatePage ? 'Create assignment' : 'Assignments'} | Academics`} />
      <main className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center justify-end">
          {isFormPage ? (
            <Link to="/academics/assignments" className="inline-flex items-center justify-center gap-2 rounded-lg border border-default-200 px-4 py-2.5 text-sm font-medium text-default-700 hover:bg-default-50">
              <X className="size-4" /> Cancel
            </Link>
          ) : canAddAssignment ? (
            <Link to="/academics/assignments/create" className="inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-primary/90">
              <Check className="size-4" /> Create assignment
            </Link>
          ) : null}
        </div>

        {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}

        {isEditPage && !editingAssignment && loadingOptions && (
          <div className="flex items-center justify-center gap-2 rounded-xl border border-default-200 bg-white p-10 text-sm text-default-500">
            <LoaderCircle className="size-4 animate-spin" /> Loading assignment...
          </div>
        )}

        {isFormPage && (!isEditPage || (editingAssignment !== null && editingAssignment.submission_count === 0)) && (
        <form noValidate onSubmit={handleSave} className="space-y-5 rounded-xl border border-default-200 bg-white p-5 shadow-sm sm:p-6">
          <header className="flex items-center gap-3 border-b border-default-100 pb-4">
            <span className="flex size-10 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
              <ClipboardList className="size-5" />
            </span>
            <div>
              <h2 className="text-lg font-semibold text-default-900">{isEditPage ? 'Edit assignment' : 'Create assignment'}</h2>
              <p className="text-sm text-default-500">Active assignments are available to eligible students. Inactive assignments stay hidden.</p>
            </div>
          </header>

          {loadingOptions ? (
            <p className="text-sm text-default-500">Loading courses and batches...</p>
          ) : (
            <>
              <div className="grid gap-4 md:grid-cols-2">
                <label className="text-sm font-medium text-default-700">
                  Title <span className="text-red-600">*</span>
                  <input
                    maxLength={200}
                    value={form.title}
                    aria-invalid={Boolean(fieldErrors.title)}
                    aria-describedby={fieldErrors.title ? 'assignment-title-error' : undefined}
                    onChange={event => {
                      const title = event.target.value;
                      setForm(current => ({ ...current, title }));
                      if (title.trim()) setFieldErrors(current => ({ ...current, title: undefined }));
                    }}
                    className={`mt-1.5 w-full rounded-lg border px-3 py-2 text-sm ${
                      fieldErrors.title ? 'border-red-500' : 'border-default-200'
                    }`}
                  />
                  {fieldErrors.title && <span id="assignment-title-error" role="alert" className="mt-1 block text-sm font-normal text-red-600">{fieldErrors.title}</span>}
                </label>
                <label className="text-sm font-medium text-default-700">
                  Course
                  <SearchableSelect required value={form.course_id} onChange={event => {
                    const course_id = event.target.value;
                    setForm(current => ({ ...current, course_id, subject_id: '', batch_id: '' }));
                    setFieldErrors(current => ({ ...current, subject_id: undefined }));
                  }} className="mt-1.5 w-full rounded-lg border border-default-200 bg-white px-3 py-2 text-sm">
                    <option value="">Select a course</option>
                    {courses.map(course => <option key={course.id} value={course.id}>{course.name}{course.code ? ` (${course.code})` : ''}</option>)}
                  </SearchableSelect>
                  {fieldErrors.course_id && <span id="assignment-course-error" role="alert" className="mt-1 block text-sm font-normal text-red-600">{fieldErrors.course_id}</span>}
                </label>
                <label className="text-sm font-medium text-default-700">
                  Subject <span className="text-red-600">*</span>
                  <SearchableSelect
                    required
                    value={form.subject_id}
                    disabled={!form.course_id || availableSubjects.length === 0}
                    onChange={event => {
                      const subject_id = event.target.value;
                      setForm(current => ({ ...current, subject_id }));
                      if (subject_id) setFieldErrors(current => ({ ...current, subject_id: undefined }));
                    }}
                    className={`mt-1.5 w-full rounded-lg border bg-white px-3 py-2 text-sm ${fieldErrors.subject_id ? 'border-red-500' : 'border-default-200'}`}
                  >
                    <option value="">
                      {!form.course_id ? 'Select a course first' : availableSubjects.length === 0 ? 'No subjects for this course' : 'Select a subject'}
                    </option>
                    {availableSubjects.map(subject => (
                      <option key={subject.id} value={subject.id}>
                        {subject.name}{subject.code ? ` (${subject.code})` : ''}
                      </option>
                    ))}
                  </SearchableSelect>
                  {fieldErrors.subject_id && <span role="alert" className="mt-1 block text-sm font-normal text-red-600">{fieldErrors.subject_id}</span>}
                </label>
                <label className="text-sm font-medium text-default-700">
                  Branch <span className="font-normal text-default-500">· optional</span>
                  <SearchableSelect value={form.branch_id} onChange={event => setForm({ ...form, branch_id: event.target.value, batch_id: '' })} className="mt-1.5 w-full rounded-lg border border-default-200 bg-white px-3 py-2 text-sm">
                    <option value="">All available branches</option>
                    {branches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
                  </SearchableSelect>
                </label>
                <label className="text-sm font-medium text-default-700">
                  Batch <span className="font-normal text-default-500">· optional</span>
                  <SearchableSelect value={form.batch_id} onChange={event => setForm({ ...form, batch_id: event.target.value })} className="mt-1.5 w-full rounded-lg border border-default-200 bg-white px-3 py-2 text-sm">
                    <option value="">All batches for this course</option>
                    {availableBatches.map(batch => <option key={batch.id} value={batch.id}>{batch.name}{batch.code ? ` (${batch.code})` : ''}</option>)}
                  </SearchableSelect>
                </label>
                <label className="text-sm font-medium text-default-700">
                  Due date and time <span className="text-red-600">*</span>
                  <input
                    type="datetime-local"
                    value={form.due_at}
                    aria-invalid={Boolean(fieldErrors.due_at)}
                    aria-describedby={fieldErrors.due_at ? 'assignment-due-error' : undefined}
                    onChange={event => {
                      const due_at = event.target.value;
                      setForm(current => ({ ...current, due_at }));
                      if (due_at && !Number.isNaN(new Date(due_at).getTime())) {
                        setFieldErrors(current => ({ ...current, due_at: undefined }));
                      }
                    }}
                    className={`mt-1.5 w-full rounded-lg border px-3 py-2 text-sm ${
                      fieldErrors.due_at ? 'border-red-500' : 'border-default-200'
                    }`}
                  />
                  {fieldErrors.due_at && <span id="assignment-due-error" role="alert" className="mt-1 block text-sm font-normal text-red-600">{fieldErrors.due_at}</span>}
                </label>
                <label className="text-sm font-medium text-default-700">
                  Maximum score <span className="text-red-600">*</span>
                  <input
                    type="number"
                    min="0"
                    max="999999.99"
                    step="0.01"
                    value={form.max_score}
                    aria-invalid={Boolean(fieldErrors.max_score)}
                    aria-describedby={fieldErrors.max_score ? 'assignment-score-error' : undefined}
                    onChange={event => {
                      const max_score = event.target.value;
                      setForm(current => ({ ...current, max_score }));
                      const score = Number(max_score);
                      if (max_score.trim() && Number.isFinite(score) && score >= 0 && score <= 999_999.99) {
                        setFieldErrors(current => ({ ...current, max_score: undefined }));
                      }
                    }}
                    className={`mt-1.5 w-full rounded-lg border px-3 py-2 text-sm ${
                      fieldErrors.max_score ? 'border-red-500' : 'border-default-200'
                    }`}
                  />
                  {fieldErrors.max_score && <span id="assignment-score-error" role="alert" className="mt-1 block text-sm font-normal text-red-600">{fieldErrors.max_score}</span>}
                </label>
                <label className="text-sm font-medium text-default-700">
                  Assignment status
                  <SearchableSelect value={form.status} onChange={event => setForm({ ...form, status: event.target.value === 'inactive' ? 'inactive' : 'active' })} className="mt-1.5 w-full rounded-lg border border-default-200 bg-white ps-3 pe-8 py-2 text-sm">
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </SearchableSelect>
                </label>
                <div className="md:col-span-2">
                  <RichHtmlEditor
                    label="Instructions"
                    value={form.description}
                    onChange={description => setForm(current => ({ ...current, description }))}
                    placeholder="Add the assignment instructions, formatting, and requirements..."
                    helperText="Use the HTML editor to format headings, lists, links, and tables."
                    minHeight="180px"
                    templateType="materials"
                    showTemplateButton={false}
                    allowImages={false}
                  />
                </div>
                <div className="md:col-span-2">
                  <RichHtmlEditor
                    label="Question *"
                    value={form.question}
                    invalid={Boolean(fieldErrors.question)}
                    onChange={question => {
                      setForm(current => ({ ...current, question }));
                      if (hasRichTextContent(question)) {
                        setFieldErrors(current => ({ ...current, question: undefined }));
                      }
                    }}
                    placeholder="Write the assignment question here..."
                    helperText="This question appears below the instructions in the student portal."
                    minHeight="180px"
                    templateType="materials"
                    showTemplateButton={false}
                    allowImages={false}
                  />
                  {fieldErrors.question && <p role="alert" className="mt-1 text-sm text-red-600">{fieldErrors.question}</p>}
                </div>
                <label className="text-sm font-medium text-default-700 md:col-span-2">
                  Attachments <span className="font-normal text-default-500">· up to 5 files, 8 MB total</span>
                  {isEditPage && editingAssignment && editingAssignment.attachments.length > 0 && (
                    <span className="mt-1 block text-xs text-default-500">
                      Existing files are retained: {editingAssignment.attachments.map(file => file.file_name).join(', ')}. New files are added to these.
                    </span>
                  )}
                  <input key={fileInputKey} type="file" multiple accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.jpg,.jpeg,.png,.txt" onChange={onFilesChange} className="mt-1.5 block w-full text-sm text-default-600 file:me-3 file:rounded-md file:border-0 file:bg-default-100 file:px-3 file:py-2 file:text-sm file:font-medium" />
                  {form.attachments.length > 0 && <span className="mt-1 block text-xs text-default-500">{form.attachments.map(file => file.name).join(', ')}</span>}
                </label>
              </div>

              <div className="flex justify-end border-t border-default-100 pt-4">
                <button disabled={saving} type="submit" className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-primary/90 disabled:opacity-50 whitespace-nowrap">
                  {saving ? <LoaderCircle className="size-4 animate-spin" /> : <Check className="size-4" />}
                  {isEditPage ? 'Save changes' : form.status === 'active' ? 'Create assignment' : 'Create inactive assignment'}
                </button>
              </div>
            </>
          )}
        </form>
        )}

        {!isFormPage && (
          <section className="overflow-hidden rounded-xl border border-default-200 bg-white shadow-sm">
            <div className="flex flex-col gap-4 border-b border-default-200 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-semibold text-default-900">Assignment list</h2>
                <p className="text-sm text-default-500">Manage assignments and review student submissions.</p>
              </div>
              <div className="flex items-center gap-2">
                <label className="relative w-full sm:w-80 shrink-0">
                  <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-default-400" />
                  <input
                    type="search"
                    value={assignmentSearch}
                    onChange={event => setAssignmentSearch(event.target.value)}
                    placeholder="Search assignments..."
                    aria-label="Search assignments"
                    className="w-full rounded-lg border border-default-200 py-2 ps-9 pe-3 text-sm outline-none focus:border-primary sm:w-64"
                  />
                </label>
                <button type="button" onClick={refreshAssignments} disabled={loadingAssignments} aria-label="Refresh assignments" className="rounded-lg border border-default-200 p-2 text-default-600 hover:bg-default-50 disabled:opacity-50">
                  <LoaderCircle className={`size-4 ${loadingAssignments ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {loadingAssignments ? (
              <div className="flex items-center justify-center gap-2 p-10 text-sm text-default-500">
                <LoaderCircle className="size-4 animate-spin" /> Loading assignments...
              </div>
            ) : assignments.length === 0 ? (
              <div className="p-10 text-center">
                <ClipboardList className="mx-auto size-9 text-default-300" />
                <p className="mt-3 font-medium text-default-800">No assignments yet</p>
                <p className="mt-1 text-sm text-default-500">Create an assignment to get started.</p>
              </div>
            ) : filteredAssignments.length === 0 ? (
              <div className="p-10 text-center text-sm text-default-500">No assignments match "{assignmentSearch}".</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-start text-sm">
                  <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                    <tr>
                      <th className="px-4 py-3.5 text-start">Assignment</th>
                      <th className="px-4 py-3.5 text-start">Course & batch</th>
                      <th className="px-4 py-3.5 text-start">Due date</th>
                      <th className="px-4 py-3.5 text-center">Max score</th>
                      <th className="px-4 py-3.5 text-center">Submissions</th>
                      <th className="px-4 py-3.5 text-start">Status</th>
                      <th className="px-4 py-3.5 text-end">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-default-100 text-sm text-default-800">
                    {paginatedAssignments.map(assignment => (
                      <tr key={assignment.id} className="transition hover:bg-default-50/60">
                        <td className="px-4 py-3.5">
                          <div className="font-semibold text-default-900">{assignment.title}</div>
                          {assignment.attachments.length > 0 && (
                            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
                              {assignment.attachments.map(file => (
                                <button key={file.id} type="button" onClick={() => downloadFile(assignment.id, file)} className="inline-flex items-center gap-1 text-xs text-primary hover:text-blue-800">
                                  <ArrowDownToLine className="size-3.5" /> {file.file_name}
                                </button>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="font-medium text-default-800">{assignment.course_name}</div>
                          <div className="mt-0.5 text-[13px] text-default-500">
                            {[assignment.subject_name, assignment.branch_name, assignment.batch_name].filter(Boolean).join(' · ') || 'All branches and batches'}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-sm text-default-600">{formatDate(assignment.due_at)}</td>
                        <td className="px-4 py-3.5 text-center font-medium">{assignment.max_score}</td>
                        <td className="px-4 py-3.5 text-center">
                          <button
                            type="button"
                            onClick={() => openSubmissions(assignment)}
                            aria-label={`View submission details and tracking for ${assignment.title}`}
                            title="View submission details and tracking"
                            className="inline-flex items-center justify-center rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-default-800 hover:bg-blue-100"
                          >
                            {assignment.submission_count}
                          </button>
                        </td>
                        <td className="px-4 py-3.5">
                          <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${assignment.status === 'active' ? 'border-emerald-200 bg-emerald-100 text-emerald-800' : 'border-default-200 bg-default-100 text-default-700'}`}>
                            {assignment.status === 'active' ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-end">
                          <div className="flex items-center justify-end gap-1.5">
                            {canEditAssignment && (
                              <button type="button" onClick={() => toggleAssignmentStatus(assignment)} className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 px-2.5 py-1.5 text-xs font-medium text-default-700 hover:bg-default-50">
                                {assignment.status === 'active' ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                                {assignment.status === 'active' ? 'Deactivate' : 'Activate'}
                              </button>
                            )}
                            <button type="button" onClick={() => openSubmissions(assignment)} aria-label={`Track student status for ${assignment.title}`} title="Track student status" className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 px-2.5 py-1.5 text-xs font-medium text-default-700 hover:bg-default-50">
                              <ClipboardCheck className="size-3.5" /> Track status
                            </button>
                            {canEditAssignment && (
                              <button
                                type="button"
                                onClick={() => navigate(`/academics/assignments/edit/${assignment.id}`)}
                                disabled={assignment.submission_count > 0}
                                title={assignment.submission_count > 0 ? 'Assignments with student submissions cannot be edited' : 'Edit assignment'}
                                aria-label={`Edit ${assignment.title}`}
                                className="inline-flex size-8 items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-amber-600 transition hover:bg-amber-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                  <Pencil className="size-4" />
                                </button>
                            )}
                            {canDeleteAssignment && (
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(assignment)}
                                aria-label={`Delete ${assignment.title}`}
                                title="Delete assignment"
                                className="inline-flex size-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                  <Trash2 className="size-4" />
                                </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <Pagination
                  currentPage={assignmentPage}
                  pageSize={assignmentPageSize}
                  totalItems={totalAssignmentItems}
                  onPageChange={setAssignmentPage}
                  itemLabel="assignments"
                />
              </div>
            )}
          </section>
        )}

      </main>
      <DeleteConfirmModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDelete()}
        title="Delete assignment?"
        description={deleteTarget ? `Deleting "${deleteTarget.title}" permanently removes the assignment, all student submissions, and attached files.` : undefined}
        confirmText="Delete assignment"
        isLoading={deleting}
      />
    </>
  );
};

export default AssignmentManagement;
