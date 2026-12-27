import { LuChevronLeft, LuChevronRight } from 'react-icons/lu';

export { DEFAULT_PAGE_SIZE } from './usePagination';

type PaginationControlsProps = {
  currentPage: number;
  pageSize: number;
  totalItems: number;
  onPageChange: (page: number) => void;
  itemLabel?: string;
};

const getPageNumbers = (current: number, total: number): Array<number | 'ellipsis'> => {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages: Array<number | 'ellipsis'> = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);

  if (start > 2) pages.push('ellipsis');
  for (let p = start; p <= end; p++) pages.push(p);
  if (end < total - 1) pages.push('ellipsis');
  pages.push(total);
  return pages;
};

const Pagination = ({
  currentPage,
  pageSize,
  totalItems,
  onPageChange,
  itemLabel,
}: PaginationControlsProps) => {
  if (totalItems <= 0) return null;

  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const page = Math.min(Math.max(currentPage, 1), totalPages);
  const firstItem = (page - 1) * pageSize + 1;
  const lastItem = Math.min(page * pageSize, totalItems);
  const pageNumbers = getPageNumbers(page, totalPages);

  return (
    <nav
      className="flex flex-wrap items-center justify-between gap-3 border-t border-default-200 px-4 py-3.5 text-sm"
      aria-label="Pagination"
    >
      <p className="text-sm text-default-500">
        Showing <span className="font-semibold text-default-700">{firstItem}–{lastItem}</span> of{' '}
        <span className="font-semibold text-default-700">{totalItems}</span>
        {itemLabel ? ` ${itemLabel}` : ''}
      </p>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          className="inline-flex items-center gap-1 rounded-lg border border-default-200 bg-card px-3 py-1.5 text-sm font-medium text-default-700 transition hover:bg-default-50 disabled:cursor-not-allowed disabled:opacity-50"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          <LuChevronLeft className="size-4" />
          Prev
        </button>
        {pageNumbers.map((entry, idx) =>
          entry === 'ellipsis' ? (
            <span key={`ellipsis-${idx}`} className="px-1.5 text-sm text-default-400">
              …
            </span>
          ) : (
            <button
              key={entry}
              type="button"
              onClick={() => onPageChange(entry)}
              aria-current={entry === page ? 'page' : undefined}
              className={`min-w-9 rounded-lg border px-2.5 py-1.5 text-sm font-medium transition ${
                entry === page
                  ? 'border-primary bg-primary text-white shadow-xs'
                  : 'border-default-200 bg-card text-default-700 hover:bg-default-50'
              }`}
            >
              {entry}
            </button>
          ),
        )}
        <button
          type="button"
          className="inline-flex items-center gap-1 rounded-lg border border-default-200 bg-card px-3 py-1.5 text-sm font-medium text-default-700 transition hover:bg-default-50 disabled:cursor-not-allowed disabled:opacity-50"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          Next
          <LuChevronRight className="size-4" />
        </button>
      </div>
    </nav>
  );
};

export default Pagination;
