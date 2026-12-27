import { useCallback, useEffect, useState, type FormEvent } from 'react';
import SearchableSelect from '@/components/SearchableSelect';
import { Link } from 'react-router-dom';
import {
  LuArrowDownRight,
  LuArrowUpRight,
  LuBuilding2,

  LuExternalLink,
  LuGraduationCap,
  LuPencil,
  LuPlus,
  LuRefreshCw,
  LuSearch,
  LuTrash2,
  LuWallet,
  LuX,
} from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import Pagination, { DEFAULT_PAGE_SIZE } from '@/components/Pagination';
import { usePagination } from '@/components/usePagination';
import DeleteConfirmModal from '@/components/DeleteConfirmModal';
import type {
  Branch,
  BranchFinanceBreakdown,
  BranchTransaction,
  BranchTransactionPayload,
  BranchTransactionSummary,
} from '@/interfaces/branchInterface';
import { useBranchStore } from '@/store';

const getBranches = (params?: { for_dropdown?: boolean; for_transfer?: boolean }) =>
  useBranchStore.getState().fetchBranches(params);
const listBranchTransactions = (params?: {
  branch_id?: string;
  type?: 'income' | 'expense' | '';
  from_date?: string;
  to_date?: string;
  search?: string;
}) => useBranchStore.getState().fetchBranchTransactions(params);
const createBranchTransaction = (data: BranchTransactionPayload) =>
  useBranchStore.getState().createBranchTransaction(data);
const updateBranchTransaction = (id: string, data: BranchTransactionPayload) =>
  useBranchStore.getState().updateBranchTransaction(id, data);
const deleteBranchTransaction = (id: string) =>
  useBranchStore.getState().deleteBranchTransaction(id);
import { usePermissions } from '@/utils/permissions';
import { showError, showSuccess } from '@/utils/swal';

const moneyLabel = (val: number | string | null | undefined) =>
  `₹${Number(val || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const INCOME_CATEGORIES = ['Misc Income', 'Book / Material Sales', 'Hostel / Transport', 'Event / Workshop', 'Grant / Sponsorship', 'Other Income'];
const EXPENSE_CATEGORIES = ['Rent & Utilities', 'Staff Salaries', 'Marketing & Ads', 'Equipment & Maintenance', 'Stationery & Supplies', 'Travel & Logistics', 'Other Expense'];

const BranchFinancePage = () => {
  const { can, isBranchRestricted, branchIds } = usePermissions();
  const canAdd = can('finance', 'can_add');
  const canEdit = can('finance', 'can_edit');
  const canDelete = can('finance', 'can_delete');

  const [branches, setBranches] = useState<Branch[]>([]);
  const [rows, setRows] = useState<BranchTransaction[]>([]);
  const [byBranch, setByBranch] = useState<BranchFinanceBreakdown[]>([]);
  const [summary, setSummary] = useState<BranchTransactionSummary>({
    fee_collected: 0,
    other_income: 0,
    total_income: 0,
    total_expense: 0,
    net_balance: 0,
  });
  const [loading, setLoading] = useState(true);

  const [branchFilter, setBranchFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState<'' | 'income' | 'expense'>('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [search, setSearch] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<BranchTransaction | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const [form, setForm] = useState({
    branch_id: '',
    type: 'expense' as 'income' | 'expense',
    category: 'Rent & Utilities',
    title: '',
    amount: '',
    payment_method: 'cash',
    reference_no: '',
    transaction_date: new Date().toISOString().slice(0, 10),
    notes: '',
  });

  const loadTransactions = useCallback(async () => {
    setLoading(true);
    try {
      const txData = await listBranchTransactions({
        branch_id: branchFilter || undefined,
        type: typeFilter,
        from_date: fromDate || undefined,
        to_date: toDate || undefined,
        search: search.trim() || undefined,
      });
      setRows(txData.rows || []);
      setByBranch(txData.by_branch || []);
      setSummary(
        txData.summary || {
          fee_collected: 0,
          other_income: 0,
          total_income: 0,
          total_expense: 0,
          net_balance: 0,
        }
      );
    } catch (err) {
      void showError('Load Failed', err instanceof Error ? err.message : 'Unable to load branch transactions');
    } finally {
      setLoading(false);
    }
  }, [branchFilter, typeFilter, fromDate, toDate, search]);

  useEffect(() => {
    getBranches({ for_dropdown: true })
      .then((bList) => {
        setBranches(bList);
        if (bList.length > 0) {
          const pref = isBranchRestricted && branchIds[0] ? branchIds[0] : bList[0].id;
          setForm((prev) => (prev.branch_id ? prev : { ...prev, branch_id: pref }));
        }
      })
      .catch(() => undefined);
  }, [isBranchRestricted, branchIds]);

  useEffect(() => {
    void loadTransactions();
  }, [loadTransactions]);

  const openCreateModal = (txType: 'income' | 'expense') => {
    const defaultBranch = branchFilter || (isBranchRestricted && branchIds[0]) || branches[0]?.id || '';
    setEditingId(null);
    setForm({
      branch_id: defaultBranch,
      type: txType,
      category: txType === 'income' ? INCOME_CATEGORIES[0]! : EXPENSE_CATEGORIES[0]!,
      title: '',
      amount: '',
      payment_method: 'cash',
      reference_no: '',
      transaction_date: new Date().toISOString().slice(0, 10),
      notes: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (row: BranchTransaction) => {
    setEditingId(row.id);
    setForm({
      branch_id: row.branch_id || branches[0]?.id || '',
      type: row.type,
      category: row.category,
      title: row.title,
      amount: String(row.amount),
      payment_method: row.payment_method || 'cash',
      reference_no: row.reference_no || '',
      transaction_date: String(row.transaction_date).slice(0, 10),
      notes: row.notes || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.branch_id || !form.title.trim() || !(Number(form.amount) > 0)) {
      void showError('Validation Error', 'Branch, title, and a positive amount are required.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        branch_id: form.branch_id,
        type: form.type,
        category: form.category,
        title: form.title.trim(),
        amount: Number(form.amount),
        payment_method: form.payment_method,
        reference_no: form.reference_no.trim() || null,
        transaction_date: form.transaction_date,
        notes: form.notes.trim() || null,
      };
      if (editingId) {
        await updateBranchTransaction(editingId, payload);
        void showSuccess('Updated', 'Transaction updated successfully.');
      } else {
        await createBranchTransaction(payload);
        void showSuccess('Recorded', `${form.type === 'income' ? 'Income' : 'Expense'} entry saved.`);
      }
      setModalOpen(false);
      await loadTransactions();
    } catch (err) {
      void showError('Save Failed', err instanceof Error ? err.message : 'Unable to save transaction');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await deleteBranchTransaction(deleteTarget.id);
      void showSuccess('Deleted', 'Transaction removed.');
      setDeleteTarget(null);
      await loadTransactions();
    } catch (err) {
      void showError('Delete Failed', err instanceof Error ? err.message : 'Unable to delete transaction');
    } finally {
      setIsDeleting(false);
    }
  };

  const pagination = usePagination(rows, DEFAULT_PAGE_SIZE);

  useEffect(() => {
    pagination.setPage(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branchFilter, typeFilter, fromDate, toDate, search]);

  return (
    <>
      <PageMeta title="Branch Income & Expenses | Administration" />
      <main className="space-y-5">
        {/* KPI Cards First */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm flex items-center gap-3">
            <div className="flex size-11 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
              <LuGraduationCap className="size-6" />
            </div>
            <div>
              <p className="text-xs font-medium text-default-500">Student Fee Collections</p>
              <h3 className="text-2xl font-bold text-emerald-700">{moneyLabel(summary.fee_collected || 0)}</h3>
              <p className="text-xs text-default-400">Net verified student fees</p>
            </div>
          </div>
          <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm flex items-center gap-3">
            <div className="flex size-11 items-center justify-center rounded-lg bg-teal-50 text-teal-600">
              <LuArrowDownRight className="size-6" />
            </div>
            <div>
              <p className="text-xs font-medium text-default-500">Other Branch Income</p>
              <h3 className="text-2xl font-bold text-teal-700">
                {moneyLabel(
                  summary.other_income ?? Math.max(0, Number(summary.total_income || 0) - Number(summary.fee_collected || 0))
                )}
              </h3>
              <p className="text-xs text-default-400">Manual branch entries</p>
            </div>
          </div>
          <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm flex items-center gap-3">
            <div className="flex size-11 items-center justify-center rounded-lg bg-rose-50 text-rose-600">
              <LuArrowUpRight className="size-6" />
            </div>
            <div>
              <p className="text-xs font-medium text-default-500">Branch Expenses</p>
              <h3 className="text-2xl font-bold text-rose-700">{moneyLabel(summary.total_expense)}</h3>
              <p className="text-xs text-default-400">Operating &amp; staff costs</p>
            </div>
          </div>
          <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm flex items-center gap-3">
            <div className="flex size-11 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <LuWallet className="size-6" />
            </div>
            <div>
              <p className="text-xs font-medium text-default-500">Net Branch Cashflow</p>
              <h3 className={`text-2xl font-bold ${summary.net_balance >= 0 ? 'text-default-900' : 'text-rose-700'}`}>
                {moneyLabel(summary.net_balance)}
              </h3>
              <p className="text-xs text-default-400">Fees + other income − expenses</p>
            </div>
          </div>
        </div>

        {/* Unified Toolbar: Search, Filters & Actions */}
        <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-52 xl:w-56 shrink-0">
                <LuSearch className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-default-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search title, category, ref..."
                  className="w-full rounded-lg border border-default-200 bg-default-50/50 py-2 pe-3 ps-9 text-sm text-default-800 outline-none transition focus:border-primary focus:bg-white"
                />
              </div>
              <SearchableSelect
                className="rounded-lg border border-default-200 bg-white ps-3 pe-8 py-2 text-sm text-default-700 outline-none focus:border-primary"
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
              >
                <option value="">All Branches</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </SearchableSelect>
              <SearchableSelect
                className="rounded-lg border border-default-200 bg-white ps-3 pe-8 py-2 text-sm text-default-700 outline-none focus:border-primary"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as '' | 'income' | 'expense')}
              >
                <option value="">All Types</option>
                <option value="income">Income Only</option>
                <option value="expense">Expense Only</option>
              </SearchableSelect>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void loadTransactions()}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50 disabled:opacity-50 whitespace-nowrap"
              >
                <LuRefreshCw className={`size-4 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              {canAdd && (
                <>
                  <button
                    type="button"
                    onClick={() => openCreateModal('income')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-700 shadow-xs transition hover:bg-emerald-100 whitespace-nowrap"
                  >
                    <LuPlus className="size-4" /> Record Income
                  </button>
                  <button
                    type="button"
                    onClick={() => openCreateModal('expense')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-primary/90 whitespace-nowrap"
                  >
                    <LuPlus className="size-4" /> Record Expense
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-default-100 pt-3">
            <div className="flex items-center gap-1.5">
              <span className="text-sm text-default-500">From:</span>
              <input
                type="date"
                className="rounded-lg border border-default-200 bg-white px-2.5 py-1.5 text-sm text-default-700 outline-none focus:border-primary"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                title="From Date"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-sm text-default-500">To:</span>
              <input
                type="date"
                className="rounded-lg border border-default-200 bg-white px-2.5 py-1.5 text-sm text-default-700 outline-none focus:border-primary"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                title="To Date"
              />
            </div>
          </div>
        </div>

        {/* Ledger Table */}
        <div className="overflow-hidden rounded-xl border border-default-200 bg-white shadow-sm">
          {loading ? (
            <div className="py-16 text-center text-sm text-default-500">Loading branch ledger...</div>
          ) : rows.length === 0 ? (
            <div className="py-16 text-center text-sm text-default-500">No income or expense entries recorded yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-start text-sm">
                <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                  <tr>
                    <th className="px-4 py-3.5 text-start">Date</th>
                    <th className="px-4 py-3.5 text-start">Branch</th>
                    <th className="px-4 py-3.5 text-start">Type &amp; Category</th>
                    <th className="px-4 py-3.5 text-start">Title / Reference</th>
                    <th className="px-4 py-3.5 text-start">Mode</th>
                    <th className="px-4 py-3.5 text-end">Amount</th>
                    <th className="px-4 py-3.5 text-end">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-default-100 text-sm text-default-800">
                  {pagination.pageItems.map((r) => (
                    <tr key={r.id} className="hover:bg-default-50/50">
                      <td className="px-4 py-3 text-sm text-default-500 whitespace-nowrap">{String(r.transaction_date).slice(0, 10)}</td>
                      <td className="px-4 py-3 text-sm font-medium text-default-900 whitespace-nowrap">{r.branch_name || 'Main Campus'}</td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                            r.type === 'income' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          {r.type}
                        </span>
                        {r.source === 'fee_payment' && (
                          <span className="ms-1.5 inline-flex rounded-full bg-default-100 px-2.5 py-0.5 text-xs font-medium text-default-700">
                            Fee Receipt
                          </span>
                        )}
                        <span className="ms-2 text-sm text-default-700">{r.category}</span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-sm font-medium text-default-900">{r.title}</div>
                        {r.reference_no && <div className="text-xs text-default-500">Ref: {r.reference_no}</div>}
                      </td>
                      <td className="px-4 py-3 text-sm capitalize text-default-700 whitespace-nowrap">{r.payment_method}</td>
                      <td className={`px-4 py-3 text-end text-sm font-semibold whitespace-nowrap ${r.type === 'income' ? 'text-emerald-700' : 'text-rose-700'}`}>
                        {r.type === 'income' ? '+' : '-'}{moneyLabel(r.amount)}
                      </td>
                      <td className="px-4 py-3 text-end">
                        {r.source === 'fee_payment' ? (
                          <Link
                            to={r.student_id ? `/students/${r.student_id}` : '/students/all'}
                            className="inline-flex items-center gap-1 rounded-lg border border-default-200 bg-white px-2.5 py-1 text-xs font-medium text-primary hover:bg-primary/5"
                            title="View Student Fee Record"
                          >
                            Student <LuExternalLink className="size-3.5" />
                          </Link>
                        ) : (
                          <div className="flex justify-end gap-1.5">
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => openEditModal(r)}
                                className="inline-flex size-8 items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-amber-600 transition hover:bg-amber-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                                title="Edit"
                              >
                                <LuPencil className="size-4" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(r)}
                                className="inline-flex size-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                                title="Delete"
                              >
                                <LuTrash2 className="size-4" />
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pagination
            currentPage={pagination.currentPage}
            pageSize={pagination.pageSize}
            totalItems={pagination.totalItems}
            onPageChange={pagination.setPage}
            itemLabel="entries"
          />
        </div>

        {/* Branch-Wise Breakdown */}
        {byBranch.length > 0 && (
          <div className="overflow-hidden rounded-xl border border-default-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-default-200 px-4 py-3.5">
              <div className="flex items-center gap-2">
                <LuBuilding2 className="size-4 text-primary" />
                <h2 className="text-sm font-semibold text-default-900">Branch-Wise Financial Summary</h2>
              </div>
              <span className="text-xs text-default-500">Includes student fee collections &amp; manual ledger entries</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-start text-sm">
                <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                  <tr>
                    <th className="px-4 py-3.5 text-start">Branch</th>
                    <th className="px-4 py-3.5 text-end">Fee Collections</th>
                    <th className="px-4 py-3.5 text-end">Other Income</th>
                    <th className="px-4 py-3.5 text-end">Total Income</th>
                    <th className="px-4 py-3.5 text-end">Expenses</th>
                    <th className="px-4 py-3.5 text-end">Net Cashflow</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-default-100 text-sm text-default-800">
                  {byBranch.map((b) => {
                    const rowTotalIncome = Number(b.fee_collected || 0) + Number(b.other_income || 0);
                    return (
                      <tr key={b.branch_id || b.branch_name} className="hover:bg-default-50/50">
                        <td className="px-4 py-3 text-sm font-medium text-default-900">{b.branch_name}</td>
                        <td className="px-4 py-3 text-end text-sm font-semibold text-emerald-700">{moneyLabel(b.fee_collected)}</td>
                        <td className="px-4 py-3 text-end text-sm text-teal-700">{moneyLabel(b.other_income)}</td>
                        <td className="px-4 py-3 text-end text-sm font-semibold text-default-800">{moneyLabel(rowTotalIncome)}</td>
                        <td className="px-4 py-3 text-end text-sm font-semibold text-rose-700">{moneyLabel(b.total_expense)}</td>
                        <td
                          className={`px-4 py-3 text-end text-sm font-semibold ${
                            b.net_balance >= 0 ? 'text-default-900' : 'text-rose-700'
                          }`}
                        >
                          {moneyLabel(b.net_balance)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <form onSubmit={(e) => void handleSave(e)} className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl space-y-3">
            <div className="flex items-center justify-between border-b border-default-200 pb-2">
              <h2 className="text-lg font-semibold">{editingId ? 'Edit Transaction' : `Record Branch ${form.type === 'income' ? 'Income' : 'Expense'}`}</h2>
              <button type="button" onClick={() => setModalOpen(false)}><LuX className="size-4" /></button>
            </div>
            <label className="block text-xs font-semibold text-default-700">Branch *
              <SearchableSelect
                required
                disabled={isBranchRestricted && branchIds.length <= 1}
                className="form-input mt-1 w-full"
                value={form.branch_id}
                onChange={(e) => setForm({ ...form, branch_id: e.target.value })}
              >
                {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </SearchableSelect>
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-xs font-semibold text-default-700">Type *
                <SearchableSelect
                  className="form-input mt-1 w-full"
                  value={form.type}
                  onChange={(e) => {
                    const nextType = e.target.value as 'income' | 'expense';
                    setForm({
                      ...form,
                      type: nextType,
                      category: nextType === 'income' ? INCOME_CATEGORIES[0]! : EXPENSE_CATEGORIES[0]!,
                    });
                  }}
                >
                  <option value="income">Income</option>
                  <option value="expense">Expense</option>
                </SearchableSelect>
              </label>
              <label className="block text-xs font-semibold text-default-700">Category *
                <SearchableSelect className="form-input mt-1 w-full" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                  {(form.type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </SearchableSelect>
              </label>
            </div>
            <label className="block text-xs font-semibold text-default-700">Title *
              <input required className="form-input mt-1 w-full" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Monthly Campus Electricity Bill" />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-xs font-semibold text-default-700">Amount (₹) *
                <input type="number" min="1" step="0.01" required className="form-input mt-1 w-full" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
              </label>
              <label className="block text-xs font-semibold text-default-700">Date *
                <input type="date" required className="form-input mt-1 w-full" value={form.transaction_date} onChange={(e) => setForm({ ...form, transaction_date: e.target.value })} />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-xs font-semibold text-default-700">Payment Mode
                <SearchableSelect className="form-input mt-1 w-full" value={form.payment_method} onChange={(e) => setForm({ ...form, payment_method: e.target.value })}>
                  <option value="cash">Cash</option>
                  <option value="upi">UPI</option>
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="card">Card</option>
                  <option value="cheque">Cheque</option>
                </SearchableSelect>
              </label>
              <label className="block text-xs font-semibold text-default-700">Reference / Bill No
                <input className="form-input mt-1 w-full" value={form.reference_no} onChange={(e) => setForm({ ...form, reference_no: e.target.value })} placeholder="Optional" />
              </label>
            </div>
            <label className="block text-xs font-semibold text-default-700">Notes
              <textarea rows={2} className="form-input mt-1 w-full" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModalOpen(false)} className="btn border border-default-200">Cancel</button>
              <button type="submit" disabled={saving} className="btn bg-primary text-white">{saving ? 'Saving...' : 'Save Entry'}</button>
            </div>
          </form>
        </div>
      )}

      <DeleteConfirmModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        title="Delete Transaction?"
        description={deleteTarget ? `Permanently delete "${deleteTarget.title}"?` : 'Delete this entry?'}
        isLoading={isDeleting}
      />
    </>
  );
};

export default BranchFinancePage;
