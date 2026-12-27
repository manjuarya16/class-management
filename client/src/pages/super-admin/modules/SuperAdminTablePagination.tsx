import { ChevronLeft, ChevronRight } from 'lucide-react';

interface SuperAdminTablePaginationProps {
  page: number;
  totalPages: number;
  firstItem: number;
  lastItem: number;
  totalItems: number;
  onPageChange: (page: number) => void;
}

const SuperAdminTablePagination = ({
  page,
  totalPages,
  firstItem,
  lastItem,
  totalItems,
  onPageChange,
}: SuperAdminTablePaginationProps) => {
  const startPage = Math.max(1, Math.min(page - 2, totalPages - 4));
  const endPage = Math.min(totalPages, startPage + 4);
  const pages = Array.from({ length: endPage - startPage + 1 }, (_, index) => startPage + index);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-default-200 px-5 py-3.5 text-sm text-default-500">
      <p>
        Showing <span className="font-semibold text-default-700">{String(firstItem).padStart(2, '0')}–{String(lastItem).padStart(2, '0')}</span>
        {' '}of <span className="font-semibold text-default-700">{totalItems}</span> Results
      </p>
      <nav aria-label="Table pagination" className="flex items-center gap-1">
        <button
          aria-label="Previous page"
          className="inline-flex items-center gap-1 rounded-md border border-default-200 px-3 py-2 text-sm text-default-600 transition hover:bg-default-50 disabled:cursor-not-allowed disabled:opacity-40"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          type="button"
        >
          <ChevronLeft aria-hidden="true" className="size-4" />
          <span className="hidden sm:inline">Prev</span>
        </button>
        {pages.map((pageNumber) => (
          <button
            aria-current={pageNumber === page ? 'page' : undefined}
            className={`min-w-9 rounded-md border px-3 py-2 text-sm transition ${
              pageNumber === page
                ? 'border-primary bg-primary font-semibold text-white'
                : 'border-default-200 text-default-600 hover:bg-default-50'
            }`}
            key={pageNumber}
            onClick={() => onPageChange(pageNumber)}
            type="button"
          >
            {pageNumber}
          </button>
        ))}
        <button
          aria-label="Next page"
          className="inline-flex items-center gap-1 rounded-md border border-default-200 px-3 py-2 text-sm text-default-600 transition hover:bg-default-50 disabled:cursor-not-allowed disabled:opacity-40"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          type="button"
        >
          <span className="hidden sm:inline">Next</span>
          <ChevronRight aria-hidden="true" className="size-4" />
        </button>
      </nav>
    </div>
  );
};

export default SuperAdminTablePagination;
