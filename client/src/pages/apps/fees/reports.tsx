import { useCallback, useEffect, useState } from 'react';
import SearchableSelect from '@/components/SearchableSelect';
import { Link } from 'react-router-dom';
import { LuDownload, LuRefreshCw } from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import Pagination from '@/components/Pagination';
import { usePagination } from '@/components/usePagination';
import { getFeeCollectionReport, getFeeSummaryReport } from '@/store/feeStore';
import type { Branch } from '@/interfaces/branchInterface';
import { useBranchStore } from '@/store';
const getBranches = (params?: { for_dropdown?: boolean; for_transfer?: boolean }) => useBranchStore.getState().fetchBranches(params);
import { showError } from '@/utils/swal';

const moneyLabel = (val: number | string | null | undefined) =>
  `₹${Number(val || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const downloadCsv = (filename: string, headers: string[], rows: Array<Array<string | number>>) => {
  const esc = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
};

const FeeReportsPage = () => {
  const [activeTab, setActiveTab] = useState<'collection' | 'student' | 'batch' | 'branch'>('collection');
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchId, setBranchId] = useState('');
  const [dateFrom, setDateFrom] = useState(() => new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10));
  const [dateTo, setDateTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [collectionData, setCollectionData] = useState<Awaited<ReturnType<typeof getFeeCollectionReport>> | null>(null);
  const [summaryData, setSummaryData] = useState<Awaited<ReturnType<typeof getFeeSummaryReport>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [collectionView, setCollectionView] = useState<'daily' | 'monthly'>('daily');
  const dailyPagination = usePagination(collectionData?.daily ?? []);
  const monthlyPagination = usePagination(collectionData?.monthly ?? []);
  const totalTxns = (collectionData?.daily ?? []).reduce((sum, d) => sum + Number(d.transactions || 0), 0);

  useEffect(() => {
    getBranches({ for_dropdown: true }).then(setBranches).catch(() => undefined);
  }, []);

  const loadReports = useCallback(async () => {
    setLoading(true);
    try {
      const [col, sum] = await Promise.all([
        getFeeCollectionReport({ date_from: dateFrom, date_to: dateTo, branch_id: branchId || undefined }),
        getFeeSummaryReport({ branch_id: branchId || undefined }),
      ]);
      setCollectionData(col);
      setSummaryData(sum);
    } catch (err) {
      void showError('Report Error', err instanceof Error ? err.message : 'Unable to generate fee reports');
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo, branchId]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  return (
    <>
      <PageMeta title="Fee Reports & Analytics | Fees" />
      <main className="space-y-5">
        {!loading && activeTab === 'collection' && collectionData && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="card p-4"><p className="text-xs text-default-500">Gross Collected</p><p className="mt-1 text-2xl font-bold text-emerald-700">{moneyLabel(collectionData.range.gross_collected)}</p></div>
            <div className="card p-4"><p className="text-xs text-default-500">Refunds</p><p className="mt-1 text-2xl font-bold text-rose-700">{moneyLabel(collectionData.range.refunded)}</p></div>
            <div className="card p-4"><p className="text-xs text-default-500">Net Collection</p><p className="mt-1 text-2xl font-bold text-default-900">{moneyLabel(collectionData.range.net_collected)}</p></div>
            <div className="card p-4"><p className="text-xs text-default-500">Transactions</p><p className="mt-1 text-2xl font-bold text-default-900">{totalTxns}</p></div>
          </div>
        )}

        <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap xl:flex-nowrap items-center justify-between gap-2">
            <div className="flex flex-wrap lg:flex-nowrap items-center gap-2.5 text-sm text-default-700">
              {branches.length > 0 && (
                <SearchableSelect
                  value={branchId}
                  onChange={(e) => setBranchId(e.target.value)}
                  className="form-input text-sm"
                >
                  <option value="">All Branches</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </SearchableSelect>
              )}
              {activeTab === 'collection' && (
                <>
                  <label className="flex items-center gap-1.5">
                    From:
                    <input type="date" className="form-input text-sm" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
                  </label>
                  <label className="flex items-center gap-1.5">
                    To:
                    <input type="date" className="form-input text-sm" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
                  </label>
                </>
              )}
            </div>
            <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void loadReports()}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50 disabled:opacity-50 whitespace-nowrap"
              >
                <LuRefreshCw className={`size-4 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              {activeTab === 'collection' && collectionData && (
                <button
                  type="button"
                  onClick={() =>
                    downloadCsv(
                      `daily_fee_collection_${dateFrom}_to_${dateTo}.csv`,
                      ['Date', 'Transactions', 'Total Collected', 'Cash', 'UPI', 'Online/Card', 'Bank/Cheque'],
                      collectionData.daily.map((d) => [d.day, d.transactions, d.total_collected, d.cash_amount, d.upi_amount, d.online_amount, d.bank_cheque_amount]),
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-primary/90 whitespace-nowrap"
                >
                  <LuDownload className="size-4" />Export CSV
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-5 border-b border-default-200">
          {([
            ['collection', 'Daily & Monthly Collection'],
            ['branch', 'Branch-Wise Fee Report'],
            ['student', 'Student-Wise Fee Report'],
            ['batch', 'Batch-Wise Fee Report'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              className={`border-b-2 pb-2.5 text-sm font-semibold transition ${
                activeTab === key ? 'border-primary text-primary' : 'border-transparent text-default-500 hover:text-default-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {loading && <div className="card p-8 text-center text-sm text-default-500">Generating fee reports...</div>}

        {!loading && activeTab === 'collection' && collectionData && (
          <div className="space-y-5">
            <div className="overflow-hidden rounded-xl border border-default-200 bg-white shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-default-200 px-5 py-3.5">
                <h2 className="text-sm font-semibold text-default-900">
                  {collectionView === 'daily' ? 'Daily Collection Report' : 'Monthly Collection Report (Last 12 Months)'}
                </h2>
                <div className="inline-flex rounded-lg border border-default-200 bg-default-50 p-0.5">
                  <button
                    type="button"
                    onClick={() => setCollectionView('daily')}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                      collectionView === 'daily' ? 'bg-white text-primary shadow-2xs' : 'text-default-600 hover:text-default-900'
                    }`}
                  >
                    Daily
                  </button>
                  <button
                    type="button"
                    onClick={() => setCollectionView('monthly')}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                      collectionView === 'monthly' ? 'bg-white text-primary shadow-2xs' : 'text-default-600 hover:text-default-900'
                    }`}
                  >
                    Monthly
                  </button>
                </div>
              </div>

              {collectionView === 'daily' ? (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full text-start text-sm">
                      <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                        <tr>
                          <th className="px-4 py-3">Date</th>
                          <th className="px-4 py-3">Transactions</th>
                          <th className="px-4 py-3 text-right">Cash</th>
                          <th className="px-4 py-3 text-right">UPI</th>
                          <th className="px-4 py-3 text-right">Online</th>
                          <th className="px-4 py-3 text-right">Total Collected</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-default-100 text-sm text-default-800">
                        {dailyPagination.pageItems.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="px-4 py-10 text-center text-sm text-default-500">
                              No daily collection records for this range.
                            </td>
                          </tr>
                        ) : (
                          dailyPagination.pageItems.map((d) => (
                            <tr key={d.day} className="hover:bg-default-50/60">
                              <td className="px-4 py-3 font-semibold text-default-900">{d.day}</td>
                              <td className="px-4 py-3 font-medium text-default-800">{d.transactions}</td>
                              <td className="px-4 py-3 text-right font-medium text-default-800">{moneyLabel(d.cash_amount)}</td>
                              <td className="px-4 py-3 text-right font-medium text-default-800">{moneyLabel(d.upi_amount)}</td>
                              <td className="px-4 py-3 text-right font-medium text-default-800">{moneyLabel(d.online_amount)}</td>
                              <td className="px-4 py-3 text-right font-semibold text-default-900">{moneyLabel(d.total_collected)}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                  <Pagination
                    currentPage={dailyPagination.currentPage}
                    pageSize={dailyPagination.pageSize}
                    totalItems={dailyPagination.totalItems}
                    onPageChange={dailyPagination.setPage}
                  />
                </>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full text-start text-sm">
                      <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                        <tr>
                          <th className="px-4 py-3">Month</th>
                          <th className="px-4 py-3">Transactions</th>
                          <th className="px-4 py-3 text-right">Advance Fees</th>
                          <th className="px-4 py-3 text-right">Total Collected</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-default-100 text-sm text-default-800">
                        {monthlyPagination.pageItems.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="px-4 py-10 text-center text-sm text-default-500">
                              No monthly collection records available.
                            </td>
                          </tr>
                        ) : (
                          monthlyPagination.pageItems.map((m) => (
                            <tr key={m.month_key} className="hover:bg-default-50/60">
                              <td className="px-4 py-3 font-semibold text-default-900">{m.month_label}</td>
                              <td className="px-4 py-3 font-medium text-default-800">{m.transactions}</td>
                              <td className="px-4 py-3 text-right font-medium text-default-800">{moneyLabel(m.advance_collected)}</td>
                              <td className="px-4 py-3 text-right font-semibold text-default-900">{moneyLabel(m.gross_collected)}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                  <Pagination
                    currentPage={monthlyPagination.currentPage}
                    pageSize={monthlyPagination.pageSize}
                    totalItems={monthlyPagination.totalItems}
                    onPageChange={monthlyPagination.setPage}
                  />
                </>
              )}
            </div>
          </div>
        )}

        {!loading && activeTab === 'branch' && summaryData && (
          <section className="card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">
                Branch-Wise Fee Configuration &amp; Collection ({(summaryData.branch_wise || []).length})
              </h2>
              <button
                type="button"
                onClick={() =>
                  downloadCsv(
                    'branch_wise_fee_report.csv',
                    ['Branch', 'Students', 'Expected Fees', 'Discounts', 'Late Fees', 'Collected', 'Outstanding', 'Collection %'],
                    (summaryData.branch_wise || []).map((b) => [
                      b.branch_name,
                      b.student_count,
                      b.total_expected,
                      b.total_discounts,
                      b.total_late_fees,
                      b.total_collected,
                      b.total_outstanding,
                      `${b.collection_rate}%`,
                    ]),
                  )
                }
                className="btn btn-sm border border-default-200 bg-white"
              >
                <LuDownload className="me-1.5 size-3.5" />Export CSV
              </button>
            </div>
            <div className="overflow-x-auto rounded-lg border border-default-200">
              <table className="w-full text-start text-sm">
                <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                  <tr>
                    <th className="px-3 py-2">Branch / Campus</th>
                    <th className="px-3 py-2 text-right">Students</th>
                    <th className="px-3 py-2 text-right">Expected Fees</th>
                    <th className="px-3 py-2 text-right">Discounts</th>
                    <th className="px-3 py-2 text-right">Collected</th>
                    <th className="px-3 py-2 text-right">Outstanding</th>
                    <th className="px-3 py-2 text-right">Collection %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-default-100 text-sm text-default-800">
                  {(summaryData.branch_wise || []).map((b, i) => (
                    <tr key={`${b.branch_id || 'main'}-${i}`}>
                      <td className="px-3 py-2 font-medium">{b.branch_name}{b.branch_code ? ` (${b.branch_code})` : ''}</td>
                      <td className="px-3 py-2 text-right">{b.student_count}</td>
                      <td className="px-3 py-2 text-right">{moneyLabel(b.total_expected)}</td>
                      <td className="px-3 py-2 text-right text-emerald-700">{moneyLabel(b.total_discounts)}</td>
                      <td className="px-3 py-2 text-right text-emerald-700 font-semibold">{moneyLabel(b.total_collected)}</td>
                      <td className="px-3 py-2 text-right text-amber-800 font-semibold">{moneyLabel(b.total_outstanding)}</td>
                      <td className="px-3 py-2 text-right font-semibold">{b.collection_rate}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {!loading && activeTab === 'student' && summaryData && (
          <section className="card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Student-Wise Fee Report ({summaryData.student_wise.length})</h2>
              <button
                type="button"
                onClick={() =>
                  downloadCsv(
                    'student_wise_fee_report.csv',
                    ['Student Code', 'Student Name', 'Course', 'Batch', 'Base Fee', 'Discounts', 'Waivers', 'Late Fees', 'Net Payable', 'Net Paid', 'Balance Due', 'Status'],
                    summaryData.student_wise.map((s) => [
                      s.student_code || '',
                      s.student_name,
                      s.course_name,
                      s.batch_name,
                      s.base_fee,
                      s.discount_total,
                      s.waiver_total,
                      s.late_fee_total,
                      s.net_payable,
                      s.net_paid,
                      s.balance_due,
                      s.status,
                    ]),
                  )
                }
                className="btn btn-sm border border-default-200 bg-white"
              >
                <LuDownload className="me-1.5 size-3.5" />Export CSV
              </button>
            </div>
            <div className="overflow-x-auto rounded-lg border border-default-200">
              <table className="w-full text-start text-sm">
                <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                  <tr>
                    <th className="px-3 py-2">Student</th>
                    <th className="px-3 py-2">Course &amp; Batch</th>
                    <th className="px-3 py-2 text-right">Base Fee</th>
                    <th className="px-3 py-2 text-right">Disc/Waiver</th>
                    <th className="px-3 py-2 text-right">Late Fee</th>
                    <th className="px-3 py-2 text-right">Net Payable</th>
                    <th className="px-3 py-2 text-right">Paid</th>
                    <th className="px-3 py-2 text-right">Balance Due</th>
                    <th className="px-3 py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-default-100 text-sm text-default-800">
                  {summaryData.student_wise.map((s) => (
                    <tr key={s.application_id}>
                      <td className="px-3 py-2 font-medium">
                        {s.student_id ? (
                          <Link to={`/students/${s.student_id}`} className="text-primary hover:underline">{s.student_name}</Link>
                        ) : s.student_name}
                        <span className="block text-xs text-default-400">{s.student_code}</span>
                      </td>
                      <td className="px-3 py-2">{s.course_name}<span className="block text-xs text-default-400">{s.batch_name}</span></td>
                      <td className="px-3 py-2 text-right">{moneyLabel(s.base_fee)}</td>
                      <td className="px-3 py-2 text-right text-emerald-700">-{moneyLabel(s.discount_total + s.waiver_total)}</td>
                      <td className="px-3 py-2 text-right text-rose-700">{s.late_fee_total > 0 ? `+${moneyLabel(s.late_fee_total)}` : '—'}</td>
                      <td className="px-3 py-2 text-right font-semibold">{moneyLabel(s.net_payable)}</td>
                      <td className="px-3 py-2 text-right text-emerald-700 font-semibold">{moneyLabel(s.net_paid)}</td>
                      <td className="px-3 py-2 text-right text-amber-800 font-semibold">{moneyLabel(s.balance_due)}</td>
                      <td className="px-3 py-2 capitalize">{s.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {!loading && activeTab === 'batch' && summaryData && (
          <section className="card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Batch-Wise Fee Report ({summaryData.batch_wise.length})</h2>
              <button
                type="button"
                onClick={() =>
                  downloadCsv(
                    'batch_wise_fee_report.csv',
                    ['Batch', 'Course', 'Students', 'Expected Fees', 'Discounts', 'Late Fees', 'Collected', 'Outstanding', 'Collection %'],
                    summaryData.batch_wise.map((b) => [
                      b.batch_name,
                      b.course_name,
                      b.student_count,
                      b.total_expected,
                      b.total_discounts,
                      b.total_late_fees,
                      b.total_collected,
                      b.total_outstanding,
                      `${b.collection_rate}%`,
                    ]),
                  )
                }
                className="btn btn-sm border border-default-200 bg-white"
              >
                <LuDownload className="me-1.5 size-3.5" />Export CSV
              </button>
            </div>
            <div className="overflow-x-auto rounded-lg border border-default-200">
              <table className="w-full text-start text-sm">
                <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                  <tr>
                    <th className="px-3 py-2">Batch</th>
                    <th className="px-3 py-2">Course</th>
                    <th className="px-3 py-2 text-right">Students</th>
                    <th className="px-3 py-2 text-right">Expected Fees</th>
                    <th className="px-3 py-2 text-right">Collected</th>
                    <th className="px-3 py-2 text-right">Outstanding</th>
                    <th className="px-3 py-2 text-right">Collection %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-default-100 text-sm text-default-800">
                  {summaryData.batch_wise.map((b, i) => (
                    <tr key={`${b.batch_id || 'none'}-${i}`}>
                      <td className="px-3 py-2 font-medium">{b.batch_name}{b.batch_code ? ` (${b.batch_code})` : ''}</td>
                      <td className="px-3 py-2">{b.course_name}</td>
                      <td className="px-3 py-2 text-right">{b.student_count}</td>
                      <td className="px-3 py-2 text-right">{moneyLabel(b.total_expected)}</td>
                      <td className="px-3 py-2 text-right font-semibold text-emerald-700">{moneyLabel(b.total_collected)}</td>
                      <td className="px-3 py-2 text-right font-semibold text-amber-800">{moneyLabel(b.total_outstanding)}</td>
                      <td className="px-3 py-2 text-right font-semibold">{b.collection_rate}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>
    </>
  );
};

export default FeeReportsPage;
