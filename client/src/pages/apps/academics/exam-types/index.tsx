import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  LuArrowDownUp,
  LuAward,
  LuClipboardList,
  LuPencil,
  LuPlus,
  LuTrash2,
  LuRefreshCw,
} from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import Pagination, { DEFAULT_PAGE_SIZE } from '@/components/Pagination';
import { deleteExamType, getExamTypes, type ExamType } from '@/services/examTypeService';
import { showConfirm, showError, showSuccess } from '@/utils/swal';
import { usePermissions } from '@/utils/permissions';

const pageSize = DEFAULT_PAGE_SIZE;

const categoryStyles = {
  Formative: {
    icon: LuPencil,
    iconClass: 'bg-pink-50 text-pink-600',
    progressClass: 'bg-pink-500',
    label: 'Formative Assessment',
  },
  Summative: {
    icon: LuClipboardList,
    iconClass: 'bg-violet-50 text-violet-700',
    progressClass: 'bg-violet-600',
    label: 'Summative Assessment',
  },
} as const;

const formatMark = (value: number | string) => {
  const numericValue = Number(value);
  return Number.isFinite(numericValue)
    ? new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(numericValue)
    : value;
};

const ExamTypes = () => {
  const { can } = usePermissions();
  const canAddCategory = can('examinations.exam_categories', 'can_add');
  const canEditCategory = can('examinations.exam_categories', 'can_edit');
  const canDeleteCategory = can('examinations.exam_categories', 'can_delete');
  const [examTypes, setExamTypes] = useState<ExamType[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [newestFirst, setNewestFirst] = useState(true);

  const loadExamTypes = async () => {
    setLoading(true);
    setError('');
    try {
      const items = await getExamTypes();
      setExamTypes(items);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load exam categories.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadExamTypes();
  }, []);

  const sortedExamTypes = useMemo(() => {
    return [...examTypes].sort((left, right) => newestFirst
      ? right.created_at.localeCompare(left.created_at)
      : left.created_at.localeCompare(right.created_at));
  }, [examTypes, newestFirst]);

  const pageCount = Math.max(1, Math.ceil(sortedExamTypes.length / pageSize));
  const paginatedExamTypes = sortedExamTypes.slice((page - 1) * pageSize, page * pageSize);

  useEffect(() => {
    setPage(current => Math.min(current, pageCount));
  }, [pageCount]);

  const handleDeleteCategory = async (category: ExamType) => {
    const confirmed = await showConfirm(
      'Delete exam category?',
      'Categories used by a scheduled exam cannot be deleted.',
      'Delete Category',
    );
    if (!confirmed) return;

    try {
      await deleteExamType(category.id);
      setExamTypes(current => current.filter(item => item.id !== category.id));
      void showSuccess('Exam Category Deleted', 'The exam category was deleted.');
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Unable to delete exam category.';
      setError(message);
      void showError('Delete Failed', message);
    }
  };

  return (
    <>
      <PageMeta title="Exam Categories | Academics" />
      <main className="space-y-5">
        {/* Stats Row */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-default-200 bg-card p-4 shadow-xs">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-default-500">Total Categories</p>
                <p className="mt-1 text-2xl font-bold text-default-900">{examTypes.length}</p>
                <p className="mt-1 text-xs text-default-500">Assessment categories</p>
              </div>
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <LuAward className="size-5" />
              </span>
            </div>
          </div>
          <div className="rounded-xl border border-default-200 bg-card p-4 shadow-xs">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-default-500">Formative</p>
                <p className="mt-1 text-2xl font-bold text-emerald-600">{examTypes.filter(x => x.assessment_category === 'Formative').length}</p>
                <p className="mt-1 text-xs text-emerald-600">Ongoing evaluations</p>
              </div>
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600">
                <LuAward className="size-5" />
              </span>
            </div>
          </div>
          <div className="rounded-xl border border-default-200 bg-card p-4 shadow-xs">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-default-500">Summative</p>
                <p className="mt-1 text-2xl font-bold text-amber-600">{examTypes.filter(x => x.assessment_category === 'Summative').length}</p>
                <p className="mt-1 text-xs text-amber-600">Term-end assessments</p>
              </div>
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-amber-500/10 text-amber-600">
                <LuAward className="size-5" />
              </span>
            </div>
          </div>
          <div className="rounded-xl border border-default-200 bg-card p-4 shadow-xs">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-default-500">Weighted</p>
                <p className="mt-1 text-2xl font-bold text-violet-600">{examTypes.filter(x => Number(x.weightage) > 0).length}</p>
                <p className="mt-1 text-xs text-violet-600">With weightage %</p>
              </div>
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-violet-500/10 text-violet-600">
                <LuAward className="size-5" />
              </span>
            </div>
          </div>
        </section>

        {/* Toolbar */}
        <div className="rounded-xl border border-default-200 bg-card p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setNewestFirst(current => !current)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3.5 py-2 text-sm font-medium text-default-700 shadow-xs hover:bg-default-50"
          >
            <LuArrowDownUp className="size-4" />{newestFirst ? 'Newest First' : 'Oldest First'}
          </button>
          <div className="flex flex-wrap items-center gap-2">
            <button
                type="button"
                onClick={() => void loadExamTypes()}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3.5 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50 disabled:opacity-50"
              >
                <LuRefreshCw className={`size-4 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            {canAddCategory && (
            <Link to="/academics/exam-types/create" className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white shadow-xs hover:bg-primary/90">
              <LuPlus className="size-4" />Create Exam Category
            </Link>
            )}
          </div>
        </div>

        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">{error}</p>}

        {loading ? (
          <p className="py-12 text-center text-sm text-default-500">Loading exam categories...</p>
        ) : paginatedExamTypes.length === 0 ? (
          <div className="py-14 text-center">
            <LuAward className="mx-auto size-10 text-default-300" />
            <h2 className="mt-3 text-base font-semibold text-default-800">No exam categories found</h2>
            <p className="mt-1 text-sm text-default-500">
              {error ? 'Unable to load exam categories.' : 'Create an exam category to get started.'}
            </p>
            {canAddCategory && examTypes.length === 0 && !error && (
              <Link to="/academics/exam-types/create" className="btn mt-4 bg-primary text-white">
                <LuPlus className="mr-2 size-4" />Create Exam Category
              </Link>
            )}
          </div>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
            {paginatedExamTypes.map(examType => {
              const category = categoryStyles[examType.assessment_category];
              const CategoryIcon = category.icon;
              const weightage = Math.min(100, Math.max(0, Number(examType.weightage) || 0));
              return (
                <article
                  key={examType.id}
                  className="flex h-full flex-col rounded-xl border border-default-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
                >
                  <div className="flex items-start gap-2.5">
                    <span className={`flex size-11 shrink-0 items-center justify-center rounded-lg ${category.iconClass}`}>
                      <CategoryIcon className="size-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h2 className="truncate text-sm font-semibold text-default-900" title={examType.name}>{examType.name}</h2>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                          {examType.short_code}
                        </span>
                        <span className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-semibold ${
                          examType.status === 'active' ? 'bg-emerald-50 text-emerald-700' : 'bg-default-100 text-default-600'
                        }`}>
                          <span className={`size-1.5 rounded-full ${examType.status === 'active' ? 'bg-emerald-500' : 'bg-default-400'}`} />
                          {examType.status === 'active' ? 'Active' : 'Inactive'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <p className="mt-4 flex items-center gap-1.5 text-xs text-default-500">
                    <LuAward className="size-3.5" />{category.label}
                  </p>
                  <p className="mt-1 text-xs text-default-400">Academic year: {examType.academic_year}</p>

                  <div className="mt-4 grid grid-cols-3 divide-x divide-default-200 rounded-md border border-default-200 py-2.5 text-center">
                    <div className="px-1">
                      <p className="text-[10px] text-default-500">Total</p>
                      <p className="mt-0.5 text-sm font-semibold text-default-900">{formatMark(examType.total_marks)}</p>
                    </div>
                    <div className="px-1">
                      <p className="text-[10px] text-default-500">Pass</p>
                      <p className="mt-0.5 text-sm font-semibold text-default-900">{formatMark(examType.pass_marks)}</p>
                    </div>
                    <div className="px-1">
                      <p className="text-[10px] text-default-500">Duration</p>
                      <p className="mt-0.5 truncate text-sm font-semibold text-default-900" title={examType.duration}>{examType.duration}</p>
                    </div>
                  </div>

                  {examType.description && (
                    <p className="mt-3 line-clamp-1 text-xs text-default-500" title={examType.description}>{examType.description}</p>
                  )}
                  <div className="mt-auto pt-4">
                    {(canEditCategory || canDeleteCategory) && (
                      <div className="mb-4 flex items-center justify-between gap-2">
                        {canEditCategory ? (
                          <Link
                            to={`/academics/exam-types/${encodeURIComponent(examType.id)}/edit`}
                            className="btn h-8 gap-1.5 border border-default-200 bg-white px-2.5 text-xs text-default-700"
                          >
                            <LuPencil className="size-3.5" />Edit
                          </Link>
                        ) : <span />}
                        {canDeleteCategory && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteCategory(examType)}
                            className="btn h-8 gap-1.5 border border-red-200 bg-white px-2.5 text-xs text-red-600 hover:bg-red-50"
                          >
                            <LuTrash2 className="size-3.5" />Delete
                          </button>
                        )}
                      </div>
                    )}
                    <div className="flex items-center justify-between text-xs text-default-500">
                      <span>Weightage</span>
                      <span>{formatMark(examType.weightage)}%</span>
                    </div>
                    <div
                      className="mt-2 h-2 overflow-hidden rounded-full bg-default-100"
                      role="progressbar"
                      aria-label={`${examType.name} weightage`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={weightage}
                    >
                      <div className={`h-full rounded-full ${category.progressClass}`} style={{ width: `${weightage}%` }} />
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        <div className="rounded-xl border border-default-200 bg-card overflow-hidden">
          <Pagination
            currentPage={page}
            pageSize={pageSize}
            totalItems={sortedExamTypes.length}
            onPageChange={setPage}
            itemLabel="exam categories"
          />
        </div>
      </main>
    </>
  );
};

export default ExamTypes;
