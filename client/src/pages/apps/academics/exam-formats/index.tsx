import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';

import {
  LuAward,
  LuBookOpen,
  LuLayers,
  LuPencil,
  LuPlus,
  LuRefreshCw,
  LuSearch,
  LuTrash2,
  LuWrench,
  LuX,
} from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import Pagination, { DEFAULT_PAGE_SIZE } from '@/components/Pagination';
import {
  createExamFormat,
  deleteExamFormat,
  getExamFormats,
  updateExamFormat,
  type ExamFormat,
  type ExamFormatInput,
  type ExamMarkingScheme,
} from '@/services/examFormatService';
import { showConfirm, showError, showSuccess } from '@/utils/swal';

type ExamFormatForm = {
  name: string;
  marking_scheme: ExamMarkingScheme;
};

const pageSize = DEFAULT_PAGE_SIZE;

const emptyForm: ExamFormatForm = {
  name: '',
  marking_scheme: 'combined',
};

const formatDate = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('en-IN');
};

const ExamFormatsPage = () => {
  const [formats, setFormats] = useState<ExamFormat[]>([]);
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState('');
  const [formError, setFormError] = useState('');
  const [nameError, setNameError] = useState('');
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingFormat, setEditingFormat] = useState<ExamFormat | null>(null);
  const [form, setForm] = useState<ExamFormatForm>(emptyForm);
  const [isSaving, setIsSaving] = useState(false);
  const filteredFormats = useMemo(() => {
    const term = search.trim().toLowerCase();
    return formats.filter(
      format =>
        !term || format.name.toLowerCase().includes(term)
    );
  }, [formats, search]);
  const pageCount = Math.max(1, Math.ceil(filteredFormats.length / pageSize));
  const paginatedFormats = filteredFormats.slice((page - 1) * pageSize, page * pageSize);



  useEffect(() => {
    setPage(current => Math.min(current, pageCount));
  }, [pageCount]);

  const loadFormats = useCallback(async () => {
    setIsLoading(true);
    setLoadError('');
    try {
      setFormats(await getExamFormats());
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Unable to load exam types.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFormats();
  }, [loadFormats]);

  const openCreateForm = () => {
    setEditingFormat(null);
    setForm(emptyForm);
    setFormError('');
    setNameError('');
    setIsFormOpen(true);
  };

  const openEditForm = (format: ExamFormat) => {
    setEditingFormat(format);
    setForm({ name: format.name, marking_scheme: format.marking_scheme });
    setFormError('');
    setNameError('');
    setIsFormOpen(true);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError('');
    setNameError('');
    if (!form.name.trim()) {
      setNameError('Enter an exam type name.');
      return;
    }

    setIsSaving(true);
    try {
      const input: ExamFormatInput = {
        name: form.name.trim(),
        marking_scheme: form.marking_scheme,
      };
      if (editingFormat) {
        const updated = await updateExamFormat(editingFormat.id, input);
        setFormats(current => current.map(item => (item.id === updated.id ? updated : item)));
        void showSuccess('Exam Type Updated', `${updated.name} was updated.`);
      } else {
        const created = await createExamFormat(input);
        setFormats(current => [...current, created].sort((a, b) => a.name.localeCompare(b.name)));
        setPage(1);
        void showSuccess('Exam Type Created', `${created.name} was created.`);
      }
      setIsFormOpen(false);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to save exam type.';
      setFormError(message);
      void showError('Save Failed', message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (format: ExamFormat) => {
    const confirmed = await showConfirm(
      'Delete exam type?',
      'Types used by a saved subject-wise configuration cannot be deleted.',
      'Delete Exam Type'
    );
    if (!confirmed) return;

    try {
      await deleteExamFormat(format.id);
      setFormats(current => current.filter(item => item.id !== format.id));
      void showSuccess('Exam Type Deleted', `${format.name} was deleted.`);
    } catch (error) {
      void showError(
        'Delete Failed',
        error instanceof Error ? error.message : 'Unable to delete exam type.'
      );
    }
  };

  return (
    <>
      <PageMeta title="Exam Types | Academics" />
      <main className="space-y-5">
        {/* Stats Row */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-default-200 bg-card p-4 shadow-xs">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-default-500">Total Exam Types</p>
                <p className="mt-1 text-2xl font-bold text-default-900">{formats.length}</p>
                <p className="mt-1 text-xs text-default-500">Configured formats</p>
              </div>
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <LuAward className="size-5" />
              </span>
            </div>
          </div>
          <div className="rounded-xl border border-default-200 bg-card p-4 shadow-xs">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-default-500">Theory</p>
                <p className="mt-1 text-2xl font-bold text-emerald-600">{formats.filter(x => x.marking_scheme === 'theory').length}</p>
                <p className="mt-1 text-xs text-emerald-600">Written assessments</p>
              </div>
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600">
                <LuBookOpen className="size-5" />
              </span>
            </div>
          </div>
          <div className="rounded-xl border border-default-200 bg-card p-4 shadow-xs">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-default-500">Practical</p>
                <p className="mt-1 text-2xl font-bold text-amber-600">{formats.filter(x => x.marking_scheme === 'practical').length}</p>
                <p className="mt-1 text-xs text-amber-600">Lab &amp; skill exams</p>
              </div>
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-amber-500/10 text-amber-600">
                <LuWrench className="size-5" />
              </span>
            </div>
          </div>
          <div className="rounded-xl border border-default-200 bg-card p-4 shadow-xs">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-default-500">Combined</p>
                <p className="mt-1 text-2xl font-bold text-violet-600">{formats.filter(x => x.marking_scheme === 'combined').length}</p>
                <p className="mt-1 text-xs text-violet-600">Theory + Practical</p>
              </div>
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-violet-500/10 text-violet-600">
                <LuLayers className="size-5" />
              </span>
            </div>
          </div>
        </section>

        {loadError && (
          <p
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {loadError}
          </p>
        )}

        <section className="card overflow-hidden">
          <div className="border-b border-default-200 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <label className="relative w-full sm:w-80 shrink-0">
                <LuSearch className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-default-500" />
                <input
                  type="search"
                  className="form-input form-input-sm w-full ps-9"
                  placeholder="Search exam type..."
                  value={search}
                  onChange={event => {
                    setSearch(event.target.value);
                    setPage(1);
                  }}
                  aria-label="Search exam types"
                />
              </label>

              <div className="ms-auto flex items-center gap-1">
                <div className="flex items-center gap-2">
              <button
                type="button"
                title="Refresh list"
                aria-label="Refresh exam types"
                onClick={() => void loadFormats()}
                disabled={isLoading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3.5 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50 disabled:opacity-50 whitespace-nowrap"
              >
                <LuRefreshCw className={`size-4 ${isLoading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              <button
                type="button"
                onClick={openCreateForm}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-primary/90"
              >
                <LuPlus className="size-4" />
                Add Exam Type
              </button>
            </div>
              </div>
            </div>
          </div>

          {isLoading ? (
            <p className="py-12 text-center text-sm text-default-500">Loading exam types...</p>
          ) : filteredFormats.length === 0 ? (
            <p className="py-12 text-center text-sm text-default-500">
              {formats.length === 0
                ? 'No exam types found. Add an exam type to get started.'
                : 'No exam types match the selected search or filter.'}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-start text-sm">
                <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                  <tr>
                    <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-default-500">
                      Exam Type
                    </th>
                    <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-default-500">
                      Created
                    </th>
                    <th className="px-4 py-3 text-end text-xs font-semibold uppercase tracking-wide text-default-500">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-default-100 text-sm text-default-800">
                  {paginatedFormats.map(format => (
                    <tr key={format.id} className="text-default-700 hover:bg-default-50">
                      <td className="px-4 py-3">
                        <span className="font-semibold text-default-800">{format.name}</span>
                      </td>
                      <td className="px-4 py-3 text-default-600">{formatDate(format.created_at)}</td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            aria-label={`Edit ${format.name}`}
                            onClick={() => openEditForm(format)}
                            className="inline-flex size-8 items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-amber-600 transition hover:bg-amber-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                          >
                                  <LuPencil className="size-4" />
                                </button>
                          <button
                            type="button"
                            aria-label={`Delete ${format.name}`}
                            onClick={() => void handleDelete(format)}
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
          {!isLoading && (
            <Pagination
              currentPage={page}
              pageSize={pageSize}
              totalItems={filteredFormats.length}
              onPageChange={setPage}
              itemLabel="exam types"
            />
          )}
        </section>

        {isFormOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
            role="presentation"
            onMouseDown={event => {
              if (event.target === event.currentTarget && !isSaving) setIsFormOpen(false);
            }}
          >
            <section
              className="w-full max-w-lg overflow-hidden rounded-xl bg-white shadow-xl"
              role="dialog"
              aria-modal="true"
              aria-labelledby="exam-format-form-title"
            >
              <header className="flex items-center justify-between border-b border-default-200 px-5 py-4">
                <h2 id="exam-format-form-title" className="font-semibold text-default-900">
                  {editingFormat ? 'Edit Exam Type' : 'Add Exam Type'}
                </h2>
                <button
                  type="button"
                  aria-label="Close form"
                  disabled={isSaving}
                  onClick={() => setIsFormOpen(false)}
                  className="btn size-8 border border-default-200 bg-white p-0 text-default-600"
                >
                  <LuX className="size-4" />
                </button>
              </header>
              <form onSubmit={event => void handleSubmit(event)} className="space-y-4 p-5">
                {formError && (
                  <p
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
                  >
                    {formError}
                  </p>
                )}
                <label htmlFor="exam-type-name" className="block text-sm font-medium text-default-800">
                  Exam Type Name
                  <input
                    id="exam-type-name"
                    autoFocus
                    maxLength={100}
                    className="form-input mt-1.5 w-full"
                    value={form.name}
                    aria-invalid={Boolean(nameError)}
                    aria-describedby={nameError ? 'exam-type-name-error' : undefined}
                    onChange={event => {
                      const name = event.target.value;
                      setForm(current => ({ ...current, name }));
                      if (name.trim()) setNameError('');
                    }}
                    placeholder="e.g. Theory + Practical"
                  />
                  {nameError && (
                    <span id="exam-type-name-error" role="alert" className="mt-1 block text-sm text-red-600">
                      {nameError}
                    </span>
                  )}
                </label>
                <footer className="flex justify-end gap-2 border-t border-default-100 pt-4">
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => setIsFormOpen(false)}
                    className="btn border border-default-200 bg-white text-default-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="btn bg-primary text-white disabled:opacity-60"
                  >
                    {isSaving ? 'Saving...' : editingFormat ? 'Save Changes' : 'Create Exam Type'}
                  </button>
                </footer>
              </form>
            </section>
          </div>
        )}
      </main>
    </>
  );
};

export default ExamFormatsPage;
