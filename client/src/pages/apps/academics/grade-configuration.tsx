import { useEffect, useMemo, useState, type FormEvent } from 'react';

import {
  LuAward,
  LuChevronLeft,
  LuChevronRight,
  LuEye,
  LuPencil,
  LuPrinter,
  LuSearch,
  LuPlus,
  LuRotateCcw,
  LuTrash2,
  LuX,
} from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import { SearchableSelect } from '@/components/SearchableSelect';
import {
  createGrade,
  deleteGrade,
  getGrades,
  applyStandardGradeScale,
  updateGrade,
  type Grade,
  type GradeInput,
} from '@/services/gradeService';
import { showConfirm, showError, showSuccess } from '@/utils/swal';

type GradeFormValues = {
  grade: string;
  marks_from: string;
  marks_upto: string;
  grade_points: string;
  status: Grade['status'];
  description: string;
};

type StatusFilter = 'all' | Grade['status'];
type GradeFieldErrors = Partial<Record<keyof GradeFormValues, string>>;

const pageSize = 10;

const emptyForm: GradeFormValues = {
  grade: '',
  marks_from: '',
  marks_upto: '',
  grade_points: '',
  status: 'active',
  description: '',
};

const gradePointOptions = Array.from({ length: 21 }, (_, index) => (index / 2).toFixed(1));

const displayNumber = (value: number | string) => {
  const parsed = Number(value);
  return Number.isFinite(parsed)
    ? new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(parsed)
    : value;
};

const csvValue = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`;

const GradeConfigurationPage = () => {
  const [grades, setGrades] = useState<Grade[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [editingGrade, setEditingGrade] = useState<Grade | null>(null);
  const [viewingGrade, setViewingGrade] = useState<Grade | null>(null);
  const [form, setForm] = useState<GradeFormValues>(emptyForm);
  const [fieldErrors, setFieldErrors] = useState<GradeFieldErrors>({});
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [applyingStandard, setApplyingStandard] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError('');
    getGrades()
      .then(items => {
        if (active) setGrades(items);
      })
      .catch(error => {
        if (active) {
          setLoadError(error instanceof Error ? error.message : 'Unable to load grades.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredGrades = useMemo(() => {
    const query = search.trim().toLowerCase();
    return grades
      .filter(grade => statusFilter === 'all' || grade.status === statusFilter)
      .filter(
        grade =>
          !query ||
          [
            grade.grade,
            grade.description,
            grade.marks_from,
            grade.marks_upto,
            grade.grade_points,
          ].some(value => String(value).toLowerCase().includes(query))
      )
      .sort((left, right) => Number(right.marks_from) - Number(left.marks_from));
  }, [grades, search, statusFilter]);

  const pageCount = Math.max(1, Math.ceil(filteredGrades.length / pageSize));
  const visibleGrades = filteredGrades.slice((page - 1) * pageSize, page * pageSize);
  const activeCount = grades.filter(grade => grade.status === 'active').length;
  const inactiveCount = grades.length - activeCount;

  useEffect(() => {
    setPage(current => Math.min(current, pageCount));
  }, [pageCount]);

  const openCreateForm = () => {
    setEditingGrade(null);
    setForm(emptyForm);
    setFieldErrors({});
    setFormError('');
    setFormOpen(true);
  };

  const handleApplyStandardScale = async () => {
    const confirmed = await showConfirm(
      'Apply standard grade scale?',
      'This replaces all current grade configurations with A+ to F percentage ranges and grade points.',
      'Apply Standard Scale'
    );
    if (!confirmed) return;

    setApplyingStandard(true);
    try {
      const standardGrades = await applyStandardGradeScale();
      setGrades(standardGrades);
      setSearch('');
      setStatusFilter('all');
      setPage(1);
      void showSuccess('Standard Grades Applied', 'The complete A+ to F grade scale is ready.');
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unable to apply the standard grade scale.';
      setLoadError(message);
      void showError('Grade Scale Failed', message);
    } finally {
      setApplyingStandard(false);
    }
  };

  const openEditForm = (grade: Grade) => {
    setEditingGrade(grade);
    setForm({
      grade: grade.grade,
      marks_from: String(grade.marks_from),
      marks_upto: String(grade.marks_upto),
      grade_points: String(grade.grade_points),
      status: grade.status,
      description: grade.description || '',
    });
    setFieldErrors({});
    setFormError('');
    setFormOpen(true);
  };

  const closeForm = () => {
    if (isSaving) return;
    setFormOpen(false);
    setEditingGrade(null);
    setFieldErrors({});
    setFormError('');
  };

  const updateFormField = <K extends keyof GradeFormValues>(
    field: K,
    value: GradeFormValues[K]
  ) => {
    setForm(current => ({ ...current, [field]: value }));
    setFieldErrors(current => {
      const next = { ...current, [field]: undefined };
      if (field === 'marks_from' || field === 'marks_upto') {
        next.marks_from = undefined;
        next.marks_upto = undefined;
      }
      return next;
    });
    setFormError('');
  };

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError('');
    const errors: GradeFieldErrors = {};
    if (!form.grade.trim()) errors.grade = 'Grade is required.';
    if (!form.marks_from) errors.marks_from = 'Select the starting mark percentage.';
    if (!form.marks_upto) errors.marks_upto = 'Select the ending mark percentage.';
    if (!form.grade_points) errors.grade_points = 'Select the grade points.';
    if (form.description.length > 2000) {
      errors.description = 'Description must be 2000 characters or fewer.';
    }

    const marksFrom = Number(form.marks_from);
    const marksUpto = Number(form.marks_upto);
    if (form.marks_from && form.marks_upto && marksFrom > marksUpto) {
      errors.marks_upto = 'Marks upto must be greater than or equal to marks from.';
    }
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }
    setFieldErrors({});

    const input: GradeInput = {
      grade: form.grade.trim(),
      marks_from: marksFrom,
      marks_upto: marksUpto,
      grade_points: Number(form.grade_points),
      status: form.status,
      description: form.description.trim(),
    };

    setIsSaving(true);
    try {
      if (editingGrade) {
        const updated = await updateGrade(editingGrade.id, input);
        setGrades(current => current.map(item => (item.id === updated.id ? updated : item)));
        void showSuccess('Grade Updated', `${updated.grade} has been updated.`);
      } else {
        const created = await createGrade(input);
        setGrades(current => [...current, created]);
        void showSuccess('Grade Added', `${created.grade} has been added.`);
      }
      setFormOpen(false);
      setEditingGrade(null);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to save grade.';
      if (message.toLowerCase().includes('overlaps')) {
        setFieldErrors({
          marks_from: 'This mark range overlaps another grade.',
          marks_upto: 'Choose a range that does not overlap another grade.',
        });
      } else if (message.toLowerCase().includes('grade with this name')) {
        setFieldErrors({ grade: 'A grade with this name already exists.' });
      } else {
        setFormError(message);
        void showError('Save Failed', message);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (grade: Grade) => {
    const confirmed = await showConfirm(
      'Delete grade?',
      'This grade configuration will be permanently deleted.',
      'Delete Grade'
    );
    if (!confirmed) return;

    try {
      await deleteGrade(grade.id);
      setGrades(current => current.filter(item => item.id !== grade.id));
      if (viewingGrade?.id === grade.id) setViewingGrade(null);
      void showSuccess('Grade Deleted', `${grade.grade} has been deleted.`);
    } catch (error) {
      void showError(
        'Delete Failed',
        error instanceof Error ? error.message : 'Unable to delete grade.'
      );
    }
  };

  const handleExport = () => {
    const header = [
      'Grade',
      'Marks From (%)',
      'Marks Upto (%)',
      'Grade Points',
      'Status',
      'Description',
    ];
    const rows = grades.map(grade => [
      grade.grade,
      grade.marks_from,
      grade.marks_upto,
      grade.grade_points,
      grade.status,
      grade.description,
    ]);
    const csv = [header, ...rows].map(row => row.map(csvValue).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const downloadLink = document.createElement('a');
    downloadLink.href = url;
    downloadLink.download = 'grades.csv';
    downloadLink.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <PageMeta
        title={`${formOpen ? (editingGrade ? 'Edit Grade' : 'Add Grade') : 'Grade Configuration'} | Academics`}
      />
      <main className="space-y-5">
        {!formOpen && (
          <>
            <div className="flex flex-col justify-end gap-4 sm:flex-row sm:items-center">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleApplyStandardScale()}
                  disabled={applyingStandard}
                  className="btn border border-default-200 bg-white text-default-700 disabled:opacity-50"
                >
                  <LuRotateCcw className="me-1.5 size-4" />
                  {applyingStandard ? 'Applying...' : 'Apply Standard Grades'}
                </button>
                <button
                  type="button"
                  onClick={handleExport}
                  disabled={grades.length === 0}
                  className="btn border border-default-200 bg-white text-default-700 disabled:opacity-50"
                >
                  Export
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="btn border border-default-200 bg-white text-default-700"
                >
                  <LuPrinter className="me-1.5 size-4" />
                  Print
                </button>
                <button
                  type="button"
                  onClick={openCreateForm}
                  className="btn inline-flex items-center bg-primary text-white"
                >
                  <LuPlus className="me-1.5 size-4" />
                  Add Grade
                </button>
              </div>
            </div>

            {loadError && (
              <p
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
              >
                {loadError}
              </p>
            )}

            <section className="card overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-default-200 px-4 py-3">
                <label className="relative block w-full max-w-sm">
                  <LuSearch className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-default-400" />
                  <input
                    type="search"
                    value={search}
                    onChange={event => {
                      setSearch(event.target.value);
                      setPage(1);
                    }}
                    placeholder="Search grades, marks, description..."
                    className="form-input w-full ps-9"
                    aria-label="Search grades"
                  />
                </label>
                <div className="flex flex-wrap gap-2" aria-label="Filter grades by status">
                  {(
                    [
                      ['all', 'All', grades.length],
                      ['active', 'Active', activeCount],
                      ['inactive', 'Inactive', inactiveCount],
                    ] as const
                  ).map(([value, label, count]) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={statusFilter === value}
                      onClick={() => {
                        setStatusFilter(value);
                        setPage(1);
                      }}
                      className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                        statusFilter === value
                          ? 'border-primary/20 bg-primary/10 text-primary'
                          : 'border-default-200 bg-white text-default-600 hover:bg-default-50'
                      }`}
                    >
                      {label} <span className="ms-1">{count}</span>
                    </button>
                  ))}
                </div>
              </div>

              {loading ? (
                <p className="py-12 text-center text-sm text-default-500">Loading grades...</p>
              ) : visibleGrades.length === 0 ? (
                <div className="py-14 text-center">
                  <LuAward className="mx-auto size-10 text-default-300" />
                  <h2 className="mt-3 text-base font-semibold text-default-800">
                    {grades.length === 0 ? 'No grades configured' : 'No grades match your filters'}
                  </h2>
                  <p className="mt-1 text-sm text-default-500">
                    {grades.length === 0
                      ? 'Create a grade to define percentage ranges and grade points.'
                      : 'Try a different search or status filter.'}
                  </p>
                  {grades.length === 0 && (
                    <button
                      type="button"
                      onClick={openCreateForm}
                      className="btn mt-4 bg-primary text-white"
                    >
                      <LuPlus className="me-1.5 size-4" />
                      Add Grade
                    </button>
                  )}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-start text-sm">
                    <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                      <tr>
                        <th className="px-4 py-3">Grade</th>
                        <th className="px-4 py-3">Mark Range</th>
                        <th className="px-4 py-3">Academic Details</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-default-100 text-sm text-default-800">
                      {visibleGrades.map(grade => (
                        <tr key={grade.id} className="hover:bg-default-50/70">
                          <td className="px-4 py-4">
                            <div className="flex items-center gap-3">
                              <span className="flex size-10 items-center justify-center rounded-lg bg-primary/10 font-semibold text-primary">
                                {grade.grade}
                              </span>
                              <span className="font-semibold text-default-900">{grade.grade}</span>
                            </div>
                          </td>
                          <td className="px-4 py-4">
                            <p className="font-medium text-default-800">
                              {displayNumber(grade.marks_from)}–{displayNumber(grade.marks_upto)}%
                            </p>
                            <div className="mt-2 h-1.5 w-36 overflow-hidden rounded-full bg-default-100">
                              <div
                                className="h-full rounded-full bg-primary"
                                style={{
                                  width: `${Math.min(
                                    100,
                                    Math.max(0, Number(grade.marks_upto) - Number(grade.marks_from))
                                  )}%`,
                                }}
                              />
                            </div>
                          </td>
                          <td className="max-w-sm px-4 py-4">
                            <span className="inline-flex rounded bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700">
                              Grade Point {displayNumber(grade.grade_points)}
                            </span>
                            <p
                              className="mt-1.5 truncate text-xs text-default-500"
                              title={grade.description}
                            >
                              {grade.description || 'No description'}
                            </p>
                          </td>
                          <td className="px-4 py-4">
                            <span
                              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
                                grade.status === 'active'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-default-100 text-default-600'
                              }`}
                            >
                              <span
                                className={`size-1.5 rounded-full ${
                                  grade.status === 'active' ? 'bg-emerald-500' : 'bg-default-400'
                                }`}
                              />
                              {grade.status === 'active' ? 'Active' : 'Inactive'}
                            </span>
                          </td>
                          <td className="px-4 py-4">
                            <div className="flex justify-end gap-1.5">
                              <button
                                type="button"
                                aria-label={`Display ${grade.grade}`}
                                title="Display"
                                onClick={() => setViewingGrade(grade)}
                                className="inline-flex size-8 items-center justify-center rounded-lg border border-blue-200 bg-blue-50 text-primary transition hover:bg-primary hover:text-white"
                              >
                                  <LuEye className="size-4" />
                                </button>
                              <button
                                type="button"
                                aria-label={`Edit ${grade.grade}`}
                                title="Edit"
                                onClick={() => openEditForm(grade)}
                                className="inline-flex size-8 items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-amber-600 transition hover:bg-amber-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                  <LuPencil className="size-4" />
                                </button>
                              <button
                                type="button"
                                aria-label={`Delete ${grade.grade}`}
                                title="Delete"
                                onClick={() => void handleDelete(grade)}
                                className="inline-flex size-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                  <LuTrash2 className="size-4" />
                                </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {!loading && filteredGrades.length > 0 && (
                <footer className="flex flex-col gap-3 border-t border-default-100 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-[13px] text-default-500">
                    Showing {(page - 1) * pageSize + 1}–
                    {Math.min(page * pageSize, filteredGrades.length)} of {filteredGrades.length}{' '}
                    grades
                  </p>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      aria-label="Previous page"
                      disabled={page <= 1}
                      onClick={() => setPage(current => Math.max(1, current - 1))}
                      className="btn size-8 border border-default-200 bg-white p-0 text-default-600 disabled:opacity-40"
                    >
                      <LuChevronLeft className="size-4" />
                    </button>
                    <span className="text-xs text-default-600">
                      Page {page} of {pageCount}
                    </span>
                    <button
                      type="button"
                      aria-label="Next page"
                      disabled={page >= pageCount}
                      onClick={() => setPage(current => Math.min(pageCount, current + 1))}
                      className="btn size-8 border border-default-200 bg-white p-0 text-default-600 disabled:opacity-40"
                    >
                      <LuChevronRight className="size-4" />
                    </button>
                  </div>
                </footer>
              )}
            </section>
          </>
        )}

        {formOpen && (
          <section className="mx-auto w-full max-w-3xl space-y-5">
            <header className="flex flex-wrap items-start justify-between gap-3">
              <button
                type="button"
                onClick={closeForm}
                disabled={isSaving}
                className="btn border border-default-200 bg-white text-default-700 disabled:opacity-50"
              >
                Back to Grade List
              </button>
            </header>
            <section className="card overflow-hidden">
              <header className="border-b border-default-200 px-5 py-4">
                <h2 id="grade-form-title" className="text-lg font-semibold text-default-900">
                  {editingGrade ? 'Edit Grade' : 'Add Grade'}
                </h2>
              </header>
              <form onSubmit={event => void handleSave(event)} className="space-y-5 p-5">
                {formError && (
                  <p
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700"
                  >
                    {formError}
                  </p>
                )}
                <label className="block text-sm font-medium text-default-700">
                  Grade
                  <input
                    maxLength={50}
                    value={form.grade}
                    onChange={event => updateFormField('grade', event.target.value)}
                    aria-invalid={Boolean(fieldErrors.grade)}
                    aria-describedby={fieldErrors.grade ? 'grade-field-error' : undefined}
                    className={`form-input mt-1.5 w-full ${fieldErrors.grade ? 'border-red-500' : ''}`}
                    placeholder="e.g. A+"
                  />
                  {fieldErrors.grade && (
                    <span
                      id="grade-field-error"
                      role="alert"
                      className="mt-1 block text-xs text-red-600"
                    >
                      {fieldErrors.grade}
                    </span>
                  )}
                </label>
                <label className="block text-sm font-medium text-default-700">
                  Marks From (%)
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={form.marks_from}
                    onChange={event => updateFormField('marks_from', event.target.value)}
                    aria-invalid={Boolean(fieldErrors.marks_from)}
                    aria-describedby={fieldErrors.marks_from ? 'marks-from-error' : undefined}
                    className={`form-input mt-1.5 w-full ${fieldErrors.marks_from ? 'border-red-500' : ''}`}
                    placeholder="e.g. 90"
                  />
                  {fieldErrors.marks_from && (
                    <span
                      id="marks-from-error"
                      role="alert"
                      className="mt-1 block text-xs text-red-600"
                    >
                      {fieldErrors.marks_from}
                    </span>
                  )}
                </label>
                <label className="block text-sm font-medium text-default-700">
                  Marks Upto (%)
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={form.marks_upto}
                    onChange={event => updateFormField('marks_upto', event.target.value)}
                    aria-invalid={Boolean(fieldErrors.marks_upto)}
                    aria-describedby={fieldErrors.marks_upto ? 'marks-upto-error' : undefined}
                    className={`form-input mt-1.5 w-full ${fieldErrors.marks_upto ? 'border-red-500' : ''}`}
                    placeholder="e.g. 100"
                  />
                  {fieldErrors.marks_upto && (
                    <span
                      id="marks-upto-error"
                      role="alert"
                      className="mt-1 block text-xs text-red-600"
                    >
                      {fieldErrors.marks_upto}
                    </span>
                  )}
                </label>
                <label className="block text-sm font-medium text-default-700">
                  Grade Points
                  <SearchableSelect
                    value={form.grade_points}
                    onChange={event => updateFormField('grade_points', event.target.value)}
                    aria-invalid={Boolean(fieldErrors.grade_points)}
                    aria-describedby={fieldErrors.grade_points ? 'grade-points-error' : undefined}
                    className={`form-input mt-1.5 w-full ${fieldErrors.grade_points ? 'border-red-500' : ''}`}
                  >
                    <option value="">Select</option>
                    {gradePointOptions.map(points => (
                      <option key={points} value={points}>
                        {points}
                      </option>
                    ))}
                  </SearchableSelect>
                  {fieldErrors.grade_points && (
                    <span
                      id="grade-points-error"
                      role="alert"
                      className="mt-1 block text-xs text-red-600"
                    >
                      {fieldErrors.grade_points}
                    </span>
                  )}
                </label>
                <label className="block text-sm font-medium text-default-700">
                  Status
                  <SearchableSelect
                    value={form.status}
                    onChange={event =>
                      setForm(current => ({
                        ...current,
                        status: event.target.value as Grade['status'],
                      }))
                    }
                    className="form-input mt-1.5 w-full"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </SearchableSelect>
                </label>
                <label className="block text-sm font-medium text-default-700">
                  Description
                  <textarea
                    rows={4}
                    maxLength={2000}
                    value={form.description}
                    onChange={event => updateFormField('description', event.target.value)}
                    aria-invalid={Boolean(fieldErrors.description)}
                    aria-describedby={
                      fieldErrors.description ? 'grade-description-error' : undefined
                    }
                    className={`form-input mt-1.5 w-full resize-y ${fieldErrors.description ? 'border-red-500' : ''}`}
                    placeholder="Add a description for this grade"
                  />
                  {fieldErrors.description && (
                    <span
                      id="grade-description-error"
                      role="alert"
                      className="mt-1 block text-xs text-red-600"
                    >
                      {fieldErrors.description}
                    </span>
                  )}
                </label>
                <footer className="flex justify-end gap-2 border-t border-default-100 pt-4">
                  <button
                    type="button"
                    onClick={closeForm}
                    disabled={isSaving}
                    className="btn border border-default-200 bg-white text-default-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="btn bg-primary text-white disabled:opacity-60"
                  >
                    {isSaving ? 'Saving...' : editingGrade ? 'Update Grade' : 'Add Grade'}
                  </button>
                </footer>
              </form>
            </section>
          </section>
        )}
      </main>

      {viewingGrade && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
          role="presentation"
          onMouseDown={event => {
            if (event.target === event.currentTarget) setViewingGrade(null);
          }}
        >
          <section
            className="w-full max-w-lg rounded-xl border border-default-200 bg-white shadow-xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="grade-details-title"
          >
            <header className="flex items-center justify-between border-b border-default-200 px-5 py-4">
              <h2 id="grade-details-title" className="text-lg font-semibold text-default-900">
                Grade Details
              </h2>
              <button
                type="button"
                aria-label="Close grade details"
                onClick={() => setViewingGrade(null)}
                className="btn size-8 border-0 bg-transparent p-0 text-default-500 hover:bg-default-100"
              >
                <LuX className="size-5" />
              </button>
            </header>
            <div className="space-y-4 p-5">
              <div className="flex items-center gap-3">
                <span className="flex size-12 items-center justify-center rounded-lg bg-primary/10 text-lg font-semibold text-primary">
                  {viewingGrade.grade}
                </span>
                <div>
                  <p className="font-semibold text-default-900">{viewingGrade.grade}</p>
                  <p className="text-sm text-default-500">
                    Grade Point {displayNumber(viewingGrade.grade_points)}
                  </p>
                </div>
              </div>
              <dl className="grid gap-3 rounded-lg bg-default-50 p-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-default-500">Marks From</dt>
                  <dd className="mt-1 font-medium text-default-900">
                    {displayNumber(viewingGrade.marks_from)}%
                  </dd>
                </div>
                <div>
                  <dt className="text-default-500">Marks Upto</dt>
                  <dd className="mt-1 font-medium text-default-900">
                    {displayNumber(viewingGrade.marks_upto)}%
                  </dd>
                </div>
                <div>
                  <dt className="text-default-500">Status</dt>
                  <dd className="mt-1 font-medium capitalize text-default-900">
                    {viewingGrade.status}
                  </dd>
                </div>
              </dl>
              <div>
                <h3 className="text-sm font-medium text-default-700">Description</h3>
                <p className="mt-1 whitespace-pre-wrap text-sm text-default-500">
                  {viewingGrade.description || 'No description provided.'}
                </p>
              </div>
              <footer className="flex justify-end gap-2 border-t border-default-100 pt-4">
                <button
                  type="button"
                  onClick={() => setViewingGrade(null)}
                  className="btn border border-default-200 bg-white text-default-700"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setViewingGrade(null);
                    openEditForm(viewingGrade);
                  }}
                  className="btn bg-primary text-white"
                >
                  <LuPencil className="me-1.5 size-4" />
                  Edit Grade
                </button>
              </footer>
            </div>
          </section>
        </div>
      )}
    </>
  );
};

export default GradeConfigurationPage;
