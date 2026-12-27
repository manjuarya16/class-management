import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import {
  LuArrowDownUp,
  LuBookOpen,
  LuCalendarCheck,

  LuClipboardCheck,
  LuFileSpreadsheet,
  LuFileText,
  LuGraduationCap,
  LuPrinter,
  LuRefreshCw,
  LuSearch,
  LuTrendingUp,
  LuUsers,
  LuWallet,
} from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import Pagination, { DEFAULT_PAGE_SIZE } from '@/components/Pagination';
import { SearchableSelect } from '@/components/SearchableSelect';
import { usePagination } from '@/components/usePagination';
import type {
  ReportCategoryDefinition,
  ReportCategoryKey,
  ReportColumn,
} from '@/interfaces/reportInterface';
import { useReportStore } from '@/store/reportStore';
import { showError } from '@/utils/swal';

const REPORT_CATEGORIES: ReportCategoryDefinition[] = [
  {
    key: 'students',
    label: 'Student Reports',
    icon: LuUsers,
    reports: [
      { key: 'complete_list', label: 'Complete Student List' },
      { key: 'active_inactive', label: 'Active & Inactive Students' },
      { key: 'course_wise', label: 'Course-Wise Records' },
      { key: 'batch_wise', label: 'Batch-Wise Records' },
      { key: 'admission_withdrawal', label: 'Admission & Withdrawal' },
    ],
  },
  {
    key: 'admissions',
    label: 'Admission Reports',
    icon: LuGraduationCap,
    reports: [
      { key: 'new_enquiries', label: 'New Enquiries' },
      { key: 'conversion', label: 'Admission Conversion' },
      { key: 'enquiry_source', label: 'Enquiry Sources' },
      { key: 'follow_up', label: 'Follow-Up Reports' },
    ],
  },
  {
    key: 'academics',
    label: 'Academic Reports',
    icon: LuBookOpen,
    reports: [
      { key: 'course_student_count', label: 'Course-Wise Student Count' },
      { key: 'batch_utilization', label: 'Batch Capacity & Utilisation' },
      { key: 'teacher_allocation', label: 'Teacher Allocation' },
      { key: 'timetable', label: 'Timetable Reports' },
    ],
  },
  {
    key: 'attendance',
    label: 'Attendance Reports',
    icon: LuCalendarCheck,
    reports: [
      { key: 'daily', label: 'Daily Attendance' },
      { key: 'monthly', label: 'Monthly Attendance' },
      { key: 'student_wise', label: 'Student-Wise Attendance' },
      { key: 'batch_wise', label: 'Batch-Wise Attendance' },
      { key: 'staff', label: 'Staff Attendance' },
    ],
  },
  {
    key: 'fees',
    label: 'Fee Reports',
    icon: LuWallet,
    reports: [
      { key: 'total_collection', label: 'Total Fee Collection' },
      { key: 'pending_overdue', label: 'Pending & Overdue Fees' },
      { key: 'student_statement', label: 'Student-Wise Fee Statements' },
      { key: 'installment_wise', label: 'Installment-Wise Collection' },
      { key: 'payment_mode', label: 'Payment Mode-Wise' },
    ],
  },
  {
    key: 'financial',
    label: 'Financial Reports',
    icon: LuTrendingUp,
    reports: [
      { key: 'income', label: 'Income Reports' },
      { key: 'expense', label: 'Expense Reports' },
      { key: 'daily_collection', label: 'Daily Collection' },
      { key: 'monthly_summary', label: 'Monthly Financial Summary' },
      { key: 'profit_loss', label: 'Profit & Loss Summary' },
    ],
  },
  {
    key: 'examinations',
    label: 'Examination Reports',
    icon: LuClipboardCheck,
    reports: [
      { key: 'student_marks', label: 'Student Marks' },
      { key: 'subject_results', label: 'Subject-Wise Results' },
      { key: 'batch_results', label: 'Batch-Wise Results' },
      { key: 'student_performance', label: 'Student Performance' },
    ],
  },
];

const formatCellValue = (val: unknown, col: ReportColumn): string => {
  if (val === null || val === undefined || val === '') return '—';
  if (col.format === 'currency') {
    const n = Number(val);
    return Number.isFinite(n) ? `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : String(val);
  }
  if (col.format === 'percent') {
    const n = Number(val);
    return Number.isFinite(n) ? `${n}%` : String(val);
  }
  if (col.format === 'number') {
    const n = Number(val);
    return Number.isFinite(n) ? n.toLocaleString('en-IN') : String(val);
  }
  if (col.format === 'date') {
    const s = String(val);
    const parsed = new Date(s);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    }
    return s;
  }
  return String(val);
};

const formatSummaryValue = (val: string | number): string => {
  if (typeof val === 'number' && !Number.isInteger(val)) {
    return `₹${val.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  if (typeof val === 'number') return val.toLocaleString('en-IN');
  return String(val);
};

const ReportsAnalyticsPage = () => {
  const { category: paramCategory, reportType: paramReportType } = useParams<{
    category?: string;
    reportType?: string;
  }>();
  const navigate = useNavigate();

  const normalizedCategory = paramCategory?.trim().toLowerCase() as ReportCategoryKey | undefined;
  const validCategory =
    normalizedCategory && REPORT_CATEGORIES.some(c => c.key === normalizedCategory)
      ? normalizedCategory
      : 'students';
  const [activeCategory, setActiveCategory] = useState<ReportCategoryKey>(validCategory);
  const currentCategoryDef = useMemo(
    () => REPORT_CATEGORIES.find(c => c.key === activeCategory) || REPORT_CATEGORIES[0],
    [activeCategory],
  );
  const normalizedParamType = paramReportType?.trim().toLowerCase().replace(/-/g, '_');
  const [activeReportType, setActiveReportType] = useState<string>(
    () =>
      (normalizedParamType && currentCategoryDef.reports.some(r => r.key === normalizedParamType)
        ? normalizedParamType
        : currentCategoryDef.reports[0].key),
  );

  useEffect(() => {
    const nextCat =
      normalizedCategory && REPORT_CATEGORIES.some(c => c.key === normalizedCategory)
        ? normalizedCategory
        : 'students';
    const catDef = REPORT_CATEGORIES.find(c => c.key === nextCat) || REPORT_CATEGORIES[0];
    const nextType =
      normalizedParamType && catDef.reports.some(r => r.key === normalizedParamType)
        ? normalizedParamType
        : catDef.reports[0].key;
    setActiveCategory(nextCat);
    setActiveReportType(nextType);
    setSortKey('');
  }, [normalizedCategory, normalizedParamType]);

  const {
    filterOptions,
    report,
    loading: isLoading,
    error: reportError,
    fetchFilterOptions,
    fetchReport: fetchReportFromStore,
  } = useReportStore();
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [branchId, setBranchId] = useState<string>('');
  const [courseId, setCourseId] = useState<string>('');
  const [batchId, setBatchId] = useState<string>('');
  const [search, setSearch] = useState<string>('');
  const [sortKey, setSortKey] = useState<string>('');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  useEffect(() => {
    void fetchFilterOptions();
  }, [fetchFilterOptions]);

  const fetchReport = async (
    cat = activeCategory,
    type = activeReportType,
    overrides?: { from?: string; to?: string; branch?: string; course?: string; batch?: string },
  ) => {
    try {
      await fetchReportFromStore({
        category: cat,
        report_type: type,
        from_date: (overrides?.from ?? fromDate) || undefined,
        to_date: (overrides?.to ?? toDate) || undefined,
        branch_id: (overrides?.branch ?? branchId) || undefined,
        course_id: (overrides?.course ?? courseId) || undefined,
        batch_id: (overrides?.batch ?? batchId) || undefined,
      });
    } catch (err: unknown) {
      showError('Report Error', err instanceof Error ? err.message : 'Failed to load report');
    }
  };

  useEffect(() => {
    if (reportError) {
      showError('Report Error', reportError);
    }
  }, [reportError]);

  useEffect(() => {
    void fetchReport(activeCategory, activeReportType);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCategory, activeReportType, fromDate, toDate, branchId, courseId, batchId]);

  const handleReportTypeChange = (typeKey: string) => {
    setActiveReportType(typeKey);
    setSortKey('');
    const slug = typeKey.replace(/_/g, '-');
    navigate(`/reports/${activeCategory}/${slug}`, { replace: true });
  };

  const handleResetFilters = () => {
    setFromDate('');
    setToDate('');
    setBranchId('');
    setCourseId('');
    setBatchId('');
    setSearch('');
    setSortKey('');
  };

  const filteredBatches = useMemo(() => {
    if (!courseId) return filterOptions.batches;
    return filterOptions.batches.filter(b => b.course_id === courseId);
  }, [filterOptions.batches, courseId]);

  const displayedRows = useMemo(() => {
    if (!report) return [];
    let rows = report.rows;
    const q = search.trim().toLowerCase();
    if (q) {
      rows = rows.filter(row =>
        report.columns.some(col => {
          const val = row[col.key];
          return val !== null && val !== undefined && String(val).toLowerCase().includes(q);
        }),
      );
    }
    if (sortKey) {
      rows = [...rows].sort((a, b) => {
        const av = a[sortKey];
        const bv = b[sortKey];
        const an = Number(av);
        const bn = Number(bv);
        let cmp = 0;
        if (av !== '' && bv !== '' && av !== null && bv !== null && Number.isFinite(an) && Number.isFinite(bn)) {
          cmp = an - bn;
        } else {
          cmp = String(av ?? '').localeCompare(String(bv ?? ''), undefined, { sensitivity: 'base' });
        }
        return sortDir === 'asc' ? cmp : -cmp;
      });
    }
    return rows;
  }, [report, search, sortKey, sortDir]);

  const handleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const pagination = usePagination(displayedRows, DEFAULT_PAGE_SIZE);

  useEffect(() => {
    pagination.setPage(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCategory, activeReportType, search, fromDate, toDate, branchId, courseId, batchId]);

  const handleExportExcel = () => {
    if (!report || displayedRows.length === 0) return;
    const exportRows = displayedRows.map(row => {
      const obj: Record<string, string | number> = {};
      for (const col of report.columns) {
        obj[col.label] = formatCellValue(row[col.key], col);
      }
      return obj;
    });
    const worksheet = XLSX.utils.json_to_sheet(exportRows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Report');
    const fileName = `${activeCategory}_${activeReportType}_${new Date().toISOString().slice(0, 10)}.xlsx`;
    XLSX.writeFile(workbook, fileName);
  };

  const handleExportPdf = () => {
    if (!report || displayedRows.length === 0) return;
    const doc = new jsPDF({ orientation: report.columns.length > 6 ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 32;
    let y = 36;

    doc.setFontSize(14);
    doc.setFont('helvetica', 'bold');
    doc.text(report.title, margin, y);
    y += 16;

    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100);
    doc.text(`${report.subtitle}  |  Generated: ${new Date().toLocaleString()}`, margin, y);
    y += 18;

    const colCount = report.columns.length;
    const usableWidth = pageWidth - margin * 2;
    const colWidth = usableWidth / Math.max(colCount, 1);

    const drawHeader = () => {
      doc.setFillColor(241, 245, 249);
      doc.rect(margin, y, usableWidth, 20, 'F');
      doc.setFontSize(8);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(30, 41, 59);
      report.columns.forEach((col, idx) => {
        doc.text(col.label.slice(0, 18), margin + idx * colWidth + 4, y + 13);
      });
      y += 22;
    };

    drawHeader();
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(51, 65, 85);

    for (const row of displayedRows) {
      if (y > pageHeight - 36) {
        doc.addPage();
        y = 32;
        drawHeader();
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(51, 65, 85);
      }
      report.columns.forEach((col, idx) => {
        const text = formatCellValue(row[col.key], col).slice(0, 22);
        doc.text(text, margin + idx * colWidth + 4, y + 11);
      });
      doc.setDrawColor(226, 232, 240);
      doc.line(margin, y + 16, margin + usableWidth, y + 16);
      y += 18;
    }

    const fileName = `${activeCategory}_${activeReportType}_${new Date().toISOString().slice(0, 10)}.pdf`;
    doc.save(fileName);
  };

  const showDateFilter = useMemo(() => {
    if (activeCategory === 'academics') return false;
    if (activeCategory === 'students' && activeReportType === 'batch_wise') return false;
    if (activeCategory === 'fees' && ['pending_overdue', 'student_statement'].includes(activeReportType)) return false;
    return true;
  }, [activeCategory, activeReportType]);

  const showCourseBatchFilter = useMemo(() => {
    if (activeCategory === 'financial') return false;
    if (activeCategory === 'academics' && activeReportType === 'teacher_allocation') return false;
    if (activeCategory === 'attendance' && activeReportType === 'staff') return false;
    return true;
  }, [activeCategory, activeReportType]);

  const showBranchFilter = useMemo(() => {
    if (filterOptions.branches.length <= 1) return false;
    if (activeCategory === 'academics' && activeReportType === 'teacher_allocation') return false;
    if (activeCategory === 'financial' && !['income', 'expense'].includes(activeReportType)) return false;
    return true;
  }, [filterOptions.branches.length, activeCategory, activeReportType]);

  const handlePrint = () => {
    if (!report || displayedRows.length === 0) return;

    const escapeHtml = (str: string) =>
      str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    const summaryHtml = report.summary.length
      ? `<div class="summary-grid">${report.summary
          .map(
            card =>
              `<div class="summary-card"><div class="summary-label">${escapeHtml(
                card.label,
              )}</div><div class="summary-value">${escapeHtml(
                formatSummaryValue(card.value),
              )}</div></div>`,
          )
          .join('')}</div>`
      : '';

    const theadHtml = `<tr>${report.columns
      .map(
        col =>
          `<th style="text-align:${col.align === 'right' ? 'right' : col.align === 'center' ? 'center' : 'left'}">${escapeHtml(
            col.label,
          )}</th>`,
      )
      .join('')}</tr>`;

    const tbodyHtml = displayedRows
      .map(
        row =>
          `<tr>${report.columns
            .map(col => {
              const raw = formatCellValue(row[col.key], col);
              const val = col.format === 'badge' ? raw.replace(/_/g, ' ') : raw;
              return `<td style="text-align:${
                col.align === 'right' ? 'right' : col.align === 'center' ? 'center' : 'left'
              }">${escapeHtml(val)}</td>`;
            })
            .join('')}</tr>`,
      )
      .join('');

    const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(report.title)}</title>
  <style>
    @page { size: A4 landscape; margin: 12mm; }
    * { box-sizing: border-box; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; padding: 0; }
    .header { display: flex; justify-content: space-between; align-items: flex-end; margin-bottom: 12px; border-bottom: 1px solid #cbd5e1; padding-bottom: 8px; }
    .title { font-size: 18px; font-weight: 700; margin: 0; }
    .subtitle { font-size: 11px; color: #475569; margin: 3px 0 0; }
    .meta { font-size: 10px; color: #64748b; text-align: right; }
    .summary-grid { display: flex; gap: 10px; margin-bottom: 12px; flex-wrap: wrap; }
    .summary-card { flex: 1; min-width: 120px; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 10px; background: #f8fafc; }
    .summary-label { font-size: 9px; font-weight: 700; text-transform: uppercase; color: #64748b; }
    .summary-value { font-size: 15px; font-weight: 700; margin-top: 2px; color: #0f172a; }
    table { width: 100%; border-collapse: collapse; font-size: 10.5px; }
    thead { display: table-header-group; }
    tr { page-break-inside: avoid; }
    th { background: #f1f5f9; color: #334155; font-size: 9.5px; font-weight: 700; text-transform: uppercase; padding: 7px 6px; border: 1px solid #cbd5e1; }
    td { padding: 6px; border: 1px solid #e2e8f0; color: #1e293b; vertical-align: top; }
    tbody tr:nth-child(even) { background: #f8fafc; }
  </style>
</head>
<body>
  <div class="header">
    <div class="meta">
      <div>Records: ${displayedRows.length}</div>
      <div>Generated: ${escapeHtml(new Date().toLocaleString())}</div>
    </div>
  </div>
  ${summaryHtml}
  <table>
    <thead>${theadHtml}</thead>
    <tbody>${tbodyHtml}</tbody>
  </table>
</body>
</html>`;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc) {
      document.body.removeChild(iframe);
      return;
    }
    doc.open();
    doc.write(html);
    doc.close();

    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => {
        if (document.body.contains(iframe)) {
          document.body.removeChild(iframe);
        }
      }, 1000);
    }, 150);
  };

  const hasActiveFilters = Boolean(fromDate || toDate || branchId || courseId || batchId || search);

  return (
    <>
      <PageMeta title={`${currentCategoryDef.label} | Reports & Analytics`} />
      <main className="space-y-5">
        {/* Summary Stats First */}
        {report && report.summary.length > 0 && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 print:grid-cols-4 print:gap-2">
            {report.summary.map((card, idx) => {
              const valueToneClass =
                card.tone === 'emerald'
                  ? 'text-emerald-600'
                  : card.tone === 'amber'
                  ? 'text-amber-600'
                  : card.tone === 'rose'
                  ? 'text-rose-600'
                  : 'text-default-900';
              return (
                <div
                  key={idx}
                  className="rounded-xl border border-default-200 bg-white p-4 shadow-sm print:p-2.5 print:shadow-none"
                >
                  <p className="text-xs font-semibold uppercase tracking-wide text-default-500">
                    {card.label}
                  </p>
                  <p className={`mt-1 text-xl font-bold print:text-base ${valueToneClass}`}>
                    {formatSummaryValue(card.value)}
                  </p>
                </div>
              );
            })}
          </div>
        )}

        {/* Unified Toolbar: Report Selector, Search, Context Filters & Export Actions */}
        <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm space-y-3 print:hidden">
          <div className="flex flex-wrap xl:flex-nowrap items-center justify-between gap-2">
            <div className="flex flex-wrap lg:flex-nowrap items-center gap-2">
              <SearchableSelect
                id="report-type-select"
                aria-label={`Select ${currentCategoryDef.label.replace(/ Reports$/i, '')} Report`}
                value={activeReportType}
                onChange={e => handleReportTypeChange(e.target.value)}
                className="w-full sm:w-60 shrink-0 rounded-lg border border-default-200 bg-white ps-3 pe-8 py-2 text-sm font-medium text-default-800 outline-none focus:border-primary"
              >
                {currentCategoryDef.reports.map(sub => (
                  <option key={sub.key} value={sub.key}>
                    {sub.label}
                  </option>
                ))}
              </SearchableSelect>

              <div className="relative w-full sm:w-52 xl:w-56 shrink-0">
                <LuSearch className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-default-400" />
                <input
                  type="text"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Search report rows..."
                  className="w-full rounded-lg border border-default-200 bg-default-50/50 py-2 pe-3 ps-9 text-sm text-default-800 outline-none transition focus:border-primary focus:bg-white"
                />
              </div>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="rounded-lg border border-default-200 bg-white px-3 py-2 text-sm font-medium text-default-600 transition hover:bg-default-50 whitespace-nowrap"
                >
                  Reset
                </button>
              )}
            </div>

            <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void fetchReport()}
                disabled={isLoading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50 disabled:opacity-50 whitespace-nowrap"
              >
                <LuRefreshCw className={`size-4 ${isLoading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              <button
                type="button"
                onClick={handleExportExcel}
                disabled={!report || displayedRows.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50 disabled:opacity-50 whitespace-nowrap"
              >
                <LuFileSpreadsheet className="size-4 text-emerald-600" />
                Excel
              </button>
              <button
                type="button"
                onClick={handleExportPdf}
                disabled={!report || displayedRows.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50 disabled:opacity-50 whitespace-nowrap"
              >
                <LuFileText className="size-4 text-rose-600" />
                PDF
              </button>
              <button
                type="button"
                onClick={handlePrint}
                disabled={!report || displayedRows.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-primary/90 disabled:opacity-50 whitespace-nowrap"
              >
                <LuPrinter className="size-4" />
                Print
              </button>
            </div>
          </div>

          {(showDateFilter || showBranchFilter || showCourseBatchFilter) && (
            <div className="flex flex-wrap items-center gap-2 border-t border-default-100 pt-3">
              {showDateFilter && (
                <>
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm text-default-500">From:</span>
                    <input
                      type="date"
                      value={fromDate}
                      onChange={e => setFromDate(e.target.value)}
                      className="rounded-lg border border-default-200 bg-white px-3 py-1.5 text-sm text-default-700 outline-none focus:border-primary"
                    />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm text-default-500">To:</span>
                    <input
                      type="date"
                      value={toDate}
                      onChange={e => setToDate(e.target.value)}
                      className="rounded-lg border border-default-200 bg-white px-3 py-1.5 text-sm text-default-700 outline-none focus:border-primary"
                    />
                  </div>
                </>
              )}
              {showBranchFilter && (
                <SearchableSelect
                  value={branchId}
                  onChange={e => setBranchId(e.target.value)}
                  className="rounded-lg border border-default-200 bg-white ps-3 pe-8 py-2 text-sm text-default-700 outline-none focus:border-primary"
                >
                  <option value="">All Branches</option>
                  {filterOptions.branches.map(b => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </SearchableSelect>
              )}
              {showCourseBatchFilter && (
                <>
                  <SearchableSelect
                    value={courseId}
                    onChange={e => {
                      setCourseId(e.target.value);
                      setBatchId('');
                    }}
                    className="rounded-lg border border-default-200 bg-white ps-3 pe-8 py-2 text-sm text-default-700 outline-none focus:border-primary"
                  >
                    <option value="">All Courses</option>
                    {filterOptions.courses.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </SearchableSelect>
                  <SearchableSelect
                    value={batchId}
                    onChange={e => setBatchId(e.target.value)}
                    className="rounded-lg border border-default-200 bg-white ps-3 pe-8 py-2 text-sm text-default-700 outline-none focus:border-primary"
                  >
                    <option value="">All Batches</option>
                    {filteredBatches.map(b => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </SearchableSelect>
                </>
              )}
            </div>
          )}
        </div>

        {/* Data Table */}
        {report && (
          <div className="rounded-xl border border-default-200 bg-white shadow-sm overflow-hidden print:overflow-visible print:shadow-none">
            <div className="overflow-x-auto print:overflow-visible">
              <table className="w-full text-start text-sm">
                <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                  <tr>
                    {report.columns.map(col => (
                      <th
                        key={col.key}
                        onClick={() => handleSort(col.key)}
                        className={`cursor-pointer select-none px-4 py-3.5 hover:text-default-900 print:px-2 print:py-2 ${
                          col.align === 'right'
                            ? 'text-end'
                            : col.align === 'center'
                            ? 'text-center'
                            : 'text-start'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1">
                          {col.label}
                          <LuArrowDownUp
                            className={`size-3 print:hidden ${sortKey === col.key ? 'text-primary' : 'text-default-400'}`}
                          />
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-default-100 text-sm text-default-800">
                  {isLoading ? (
                    <tr>
                      <td colSpan={report.columns.length} className="px-4 py-12 text-center text-sm text-default-500">
                        Generating report...
                      </td>
                    </tr>
                  ) : displayedRows.length === 0 ? (
                    <tr>
                      <td colSpan={report.columns.length} className="px-4 py-12 text-center text-sm text-default-500">
                        No records match the selected filters.
                      </td>
                    </tr>
                  ) : (
                    pagination.pageItems.map((row, idx) => (
                      <tr key={idx} className="hover:bg-default-50/50">
                        {report.columns.map(col => {
                          const formatted = formatCellValue(row[col.key], col);
                          return (
                            <td
                              key={col.key}
                              className={`px-4 py-3 text-sm text-default-700 print:px-2 print:py-1.5 print:text-sm ${
                                col.align === 'right'
                                  ? 'text-end font-medium text-default-900'
                                  : col.align === 'center'
                                  ? 'text-center'
                                  : 'text-start'
                              }`}
                            >
                              {col.format === 'badge' ? (
                                <span className="inline-flex items-center rounded-full bg-default-100 px-2.5 py-0.5 text-xs font-semibold capitalize text-default-700">
                                  {formatted.replace(/_/g, ' ')}
                                </span>
                              ) : (
                                formatted
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="print:hidden">
              <Pagination
                currentPage={pagination.currentPage}
                pageSize={pagination.pageSize}
                totalItems={pagination.totalItems}
                onPageChange={pagination.setPage}
                itemLabel="records"
              />
            </div>
          </div>
        )}
      </main>
    </>
  );
};

export default ReportsAnalyticsPage;
