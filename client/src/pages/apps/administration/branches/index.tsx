import { useState, useEffect, useMemo } from 'react';
import SearchableSelect from '@/components/SearchableSelect';
import Pagination from '@/components/Pagination';
import { usePagination } from '@/components/usePagination';
import { Link } from 'react-router';
import PageMeta from '@/components/PageMeta';
import DeleteConfirmModal from '@/components/DeleteConfirmModal';
import { showSuccess, showError, showWarning } from '@/utils/swal';
import { usePermissions } from '@/utils/permissions';
import type {
  Branch,
  BranchTransfer,
  MultiBranchSummary,
  OperationalBranchReport,
} from '@/interfaces/branchInterface';
import { useBranchStore } from '@/store';

const getBranches = (params?: { for_dropdown?: boolean; for_transfer?: boolean }) =>
  useBranchStore.getState().fetchBranches(params);
const deleteBranch = (id: string) => useBranchStore.getState().deleteBranch(id);
const getMultiBranchSummary = () => useBranchStore.getState().fetchMultiBranchSummary();
const getOperationalReports = (params?: { branch_id?: string; from_date?: string; to_date?: string }) =>
  useBranchStore.getState().fetchOperationalReports(params);
const getBranchTransfers = (params?: { branch_id?: string }) =>
  useBranchStore.getState().fetchBranchTransfers(params);
import {
  LuBuilding2,
  LuPlus,
  LuSearch,
  LuPhone,
  LuMail,
  LuMapPin,
  LuUsers,
  LuLayers,
  LuPencil,
  LuTrash2,
  LuCircleCheck,
  LuArrowRightLeft,

  LuShieldCheck,
  LuTrendingUp,
  LuRefreshCw,
} from 'react-icons/lu';

type TabType = 'branches' | 'analytics' | 'transfers';

const BranchManagement = () => {
  const { can, isBranchRestricted } = usePermissions();
  const canAddBranch = can('branches', 'can_add') && !isBranchRestricted;
  const canEditBranch = can('branches', 'can_edit');
  const canDeleteBranch = can('branches', 'can_delete') && !isBranchRestricted;
  const canTransferStudent = can('branches', 'can_edit') || can('students', 'can_edit');
  const canViewFinance = can('finance', 'can_view') || can('fees', 'can_view');

  const [activeTab, setActiveTab] = useState<TabType>('branches');
  const [branches, setBranches] = useState<Branch[]>([]);
  const [summary, setSummary] = useState<MultiBranchSummary | null>(null);
  const [operationalRows, setOperationalRows] = useState<OperationalBranchReport[]>([]);
  const [transfers, setTransfers] = useState<BranchTransfer[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [cityFilter, setCityFilter] = useState('All');

  // Delete State
  const [deleteTargetBranch, setDeleteTargetBranch] = useState<Branch | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadAllData = async () => {
    setIsLoading(true);
    try {
      const [branchList, summaryData, transferList, opsData] = await Promise.all([
        getBranches(),
        getMultiBranchSummary(),
        getBranchTransfers(),
        getOperationalReports().catch(() => ({ branches: [] as OperationalBranchReport[], totals: {} })),
      ]);
      setBranches(branchList);
      setSummary(summaryData);
      setTransfers(transferList);
      setOperationalRows(opsData.branches || []);
    } catch (err: unknown) {
      showError('Failed to load branch data', err instanceof Error ? err.message : 'Error fetching branches');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadAllData();
  }, []);

  const cities = useMemo(() => {
    const list = new Set<string>();
    branches.forEach(b => {
      if (b.city) list.add(b.city);
    });
    return Array.from(list);
  }, [branches]);

  const filteredBranches = useMemo(() => {
    return branches.filter(b => {
      const matchSearch =
        search === '' ||
        b.name.toLowerCase().includes(search.toLowerCase()) ||
        b.code?.toLowerCase().includes(search.toLowerCase()) ||
        b.contact_person?.toLowerCase().includes(search.toLowerCase()) ||
        b.city?.toLowerCase().includes(search.toLowerCase());

      const matchStatus = statusFilter === 'All' || b.status === statusFilter;
      const matchCity = cityFilter === 'All' || b.city === cityFilter;

      return matchSearch && matchStatus && matchCity;
    });
  }, [branches, search, statusFilter, cityFilter]);
  const branchPagination = usePagination(filteredBranches);
  const transferPagination = usePagination(transfers);

  const metrics = useMemo(() => {
    const total = branches.length;
    const active = branches.filter(b => b.status === 'active').length;
    const totalStudents = branches.reduce((acc, b) => acc + (b.student_count || 0), 0);
    const totalCapacity = branches.reduce((acc, b) => acc + (b.capacity || 0), 0);
    const totalBatches = branches.reduce((acc, b) => acc + (b.batch_count || 0), 0);
    const occupancyRate = totalCapacity > 0 ? Math.round((totalStudents / totalCapacity) * 100 * 10) / 10 : 0;
    return { total, active, totalStudents, totalCapacity, totalBatches, occupancyRate };
  }, [branches]);

  const handleDeleteBranch = (b: Branch) => {
    if ((b.student_count || 0) > 0) {
      showWarning(
        'Branch Has Enrolled Students',
        `Branch "${b.name}" has ${b.student_count} enrolled students. Please transfer the students before deleting.`
      );
      return;
    }
    setDeleteTargetBranch(b);
  };

  const confirmDeleteBranch = async () => {
    if (!deleteTargetBranch) return;
    setIsDeleting(true);
    try {
      await deleteBranch(deleteTargetBranch.id);
      showSuccess('Branch Removed', `Branch "${deleteTargetBranch.name}" has been deleted.`);
      setDeleteTargetBranch(null);
      await loadAllData();
    } catch (err: unknown) {
      const msg = (err as any)?.response?.data?.message || (err instanceof Error ? err.message : 'Error removing branch');
      setDeleteTargetBranch(null);
      showError('Cannot Delete Branch', msg);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <>
      <PageMeta title="Branch Management | Administration" />
      <main className="space-y-6">

        {/* Top Metric Cards (Shown First) */}
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="flex size-11 items-center justify-center rounded-lg bg-blue-50 text-primary">
                <LuBuilding2 className="size-6" />
              </div>
              <div>
                <p className="text-xs font-medium text-default-500">Total Branches</p>
                <h3 className="text-2xl font-bold text-default-900">{metrics.total}</h3>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="flex size-11 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                <LuCircleCheck className="size-6" />
              </div>
              <div>
                <p className="text-xs font-medium text-default-500">Active Locations</p>
                <h3 className="text-2xl font-bold text-emerald-700">{metrics.active}</h3>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="flex size-11 items-center justify-center rounded-lg bg-purple-50 text-purple-600">
                <LuLayers className="size-6" />
              </div>
              <div>
                <p className="text-xs font-medium text-default-500">Running Batches</p>
                <h3 className="text-2xl font-bold text-purple-700">{metrics.totalBatches}</h3>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="flex size-11 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                <LuUsers className="size-6" />
              </div>
              <div>
                <p className="text-xs font-medium text-default-500">Total Students</p>
                <h3 className="text-2xl font-bold text-amber-700">{metrics.totalStudents}</h3>
              </div>
            </div>
          </div>
        </div>




        {/* Unified Toolbar: Search, Filters & Actions */}
        <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap xl:flex-nowrap items-center justify-between gap-2">
            <div className="flex flex-wrap lg:flex-nowrap items-center gap-2">
              <div className="relative w-full sm:w-52 xl:w-56 shrink-0">
                  <LuSearch className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-default-400" />
                  <input
                    type="text"
                    value={search}
                    onChange={e => {
                      setSearch(e.target.value);
                      branchPagination.setPage(1);
                    }}
                    placeholder="Search branches by name, code, city..."
                    className="w-full rounded-lg border border-default-200 bg-default-50/50 py-2 pe-3 ps-9 text-sm text-default-800 outline-none transition focus:border-primary focus:bg-white"
                  />
                </div>
              <SearchableSelect
                    value={cityFilter}
                    onChange={e => {
                      setCityFilter(e.target.value);
                      branchPagination.setPage(1);
                    }}
                    className="rounded-lg border border-default-200 bg-white px-3 py-2 text-sm text-default-700 outline-none focus:border-primary"
                  >
                    <option value="All">All Cities</option>
                    {cities.map(c => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </SearchableSelect>
                  <SearchableSelect
                    value={statusFilter}
                    onChange={e => {
                      setStatusFilter(e.target.value);
                      branchPagination.setPage(1);
                    }}
                    className="rounded-lg border border-default-200 bg-white ps-3 pe-8 py-2 text-sm text-default-700 outline-none focus:border-primary"
                  >
                    <option value="All">All Statuses</option>
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                    <option value="under_renovation">Under Renovation</option>
                  </SearchableSelect>
            </div>
            <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void loadAllData()}
                disabled={isLoading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50 disabled:opacity-50 whitespace-nowrap"
              >
                <LuRefreshCw className={`size-4 ${isLoading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              {canViewFinance && (
              <Link
                to="/administration/branches/finance"
                className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50 disabled:opacity-50 whitespace-nowrap"
              >
                <LuTrendingUp className="size-4" />
                Income &amp; Expenses
              </Link>
            )}
            {canTransferStudent && (
              <Link
                to="/administration/branches/transfer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50 whitespace-nowrap"
              >
                <LuArrowRightLeft className="size-4 text-amber-600" />
                Transfer Student
              </Link>
            )}
            {canAddBranch && (
              <Link
                to="/administration/branches/create"
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-primary/90 whitespace-nowrap"
              >
                <LuPlus className="size-4" />
                Add New Branch
              </Link>
            )}
            </div>
          </div>
        </div>

        {/* Navigation Tabs (Shown After Stats) */}
        <div className="flex border-b border-default-200">
          <button
            type="button"
            onClick={() => setActiveTab('branches')}
            className={`flex items-center gap-2 border-b-2 px-5 py-3 text-sm font-semibold transition ${
              activeTab === 'branches'
                ? 'border-primary text-primary'
                : 'border-transparent text-default-500 hover:text-default-700'
            }`}
          >
            <LuBuilding2 className="size-4" />
            Branches Directory ({branches.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('analytics')}
            className={`flex items-center gap-2 border-b-2 px-5 py-3 text-sm font-semibold transition ${
              activeTab === 'analytics'
                ? 'border-primary text-primary'
                : 'border-transparent text-default-500 hover:text-default-700'
            }`}
          >
            <LuTrendingUp className="size-4" />
            Organisation Dashboard
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('transfers')}
            className={`flex items-center gap-2 border-b-2 px-5 py-3 text-sm font-semibold transition ${
              activeTab === 'transfers'
                ? 'border-primary text-primary'
                : 'border-transparent text-default-500 hover:text-default-700'
            }`}
          >
            <LuArrowRightLeft className="size-4" />
            Inter-Branch Transfers ({transfers.length})
          </button>
        </div>

        {/* TAB 1: BRANCHES DIRECTORY */}
        {activeTab === 'branches' && (
          <div className="space-y-6">
            {/* Branches Table */}
            <div className="rounded-xl border border-default-200 bg-white shadow-sm overflow-hidden">
              {isLoading ? (
                <div className="py-16 text-center text-sm text-default-500">Loading branch network...</div>
              ) : filteredBranches.length === 0 ? (
                <div className="py-16 text-center">
                  <LuBuilding2 className="mx-auto size-12 text-default-300" />
                  <h3 className="mt-3 text-base font-semibold text-default-800">No branches found</h3>
                  <p className="mt-1 text-sm text-default-500">Try adjusting your search or filters.</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-start text-sm">
                    <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                      <tr>
                        <th className="px-4 py-3.5 text-start">Branch Details</th>
                        <th className="px-4 py-3.5 text-start">Location & Address</th>
                        <th className="px-4 py-3.5 text-start">Contact & Manager</th>
                        <th className="px-4 py-3.5 text-center">Batches</th>
                        <th className="px-4 py-3.5 text-center">Students / Capacity</th>
                        <th className="px-4 py-3.5 text-center">Occupancy</th>
                        <th className="px-4 py-3.5 text-center">Status</th>
                        <th className="px-4 py-3.5 text-end">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-default-100 text-sm text-default-800">
                      {branchPagination.pageItems.map(branch => {
                        const occupancy = branch.occupancy_rate || 0;
                        return (
                          <tr key={branch.id} className="hover:bg-default-50/60 transition">
                            <td className="px-4 py-3.5">
                              <div className="flex items-center gap-2.5">
                                <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-primary font-semibold">
                                  <LuBuilding2 className="size-4" />
                                </div>
                                <div>
                                  <div className="flex items-center gap-2">
                                    <span className="font-semibold text-default-900">{branch.name}</span>
                                  </div>
                                  <span className="text-xs text-default-600">{branch.code || '—'}</span>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3.5 text-sm">
                              <div className="flex items-start gap-1.5 text-default-700">
                                <LuMapPin className="size-3.5 shrink-0 text-default-400 mt-0.5" />
                                <div>
                                  <p className="font-medium text-default-800">{branch.city || '—'}, {branch.state || ''}</p>
                                  <p className="text-default-500 line-clamp-1">{branch.address_line || ''}</p>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3.5 text-sm">
                              <p className="font-semibold text-default-800">{branch.contact_person || 'Not Assigned'}</p>
                              {branch.phone && (
                                <p className="text-default-500 flex items-center gap-1 mt-0.5">
                                  <LuPhone className="size-3" /> {branch.phone}
                                </p>
                              )}
                              {branch.email && (
                                <p className="text-default-500 flex items-center gap-1">
                                  <LuMail className="size-3" /> {branch.email}
                                </p>
                              )}
                            </td>
                            <td className="px-4 py-3.5 text-center font-semibold text-default-700">
                              <span className="inline-flex items-center rounded-full bg-purple-50 px-2.5 py-0.5 text-xs">
                                {branch.batch_count || 0} Batches
                              </span>
                            </td>
                            <td className="px-4 py-3.5 text-center text-sm">
                              <span className="font-semibold text-default-900">{branch.student_count || 0}</span>
                              <span className="text-default-400"> / {branch.capacity || 200}</span>
                            </td>
                            <td className="px-4 py-3.5 text-center">
                              <div className="w-24 mx-auto">
                                <div className="flex justify-between text-xs font-medium text-default-600 mb-1">
                                  <span>{occupancy}%</span>
                                </div>
                                <div className="h-1.5 w-full rounded-full bg-default-100 overflow-hidden">
                                  <div
                                    className={`h-full rounded-full ${
                                      occupancy > 80
                                        ? 'bg-rose-500'
                                        : occupancy > 50
                                        ? 'bg-amber-500'
                                        : 'bg-emerald-500'
                                    }`}
                                    style={{ width: `${Math.min(100, occupancy)}%` }}
                                  />
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3.5 text-center">
                              <span
                                className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium capitalize ${
                                  branch.status === 'active'
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : branch.status === 'under_renovation'
                                    ? 'bg-amber-50 text-amber-700'
                                    : 'bg-rose-50 text-rose-700'
                                }`}
                              >
                                {branch.status.replace('_', ' ')}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 text-end">
                              <div className="flex items-center justify-end gap-1.5">
                                {canEditBranch && (
                                  <Link
                                    to={`/administration/branches/edit/${branch.id}`}
                                    className="inline-flex size-8 items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-amber-600 transition hover:bg-amber-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                                    title="Edit Branch Profile"
                                  >
                                  <LuPencil className="size-4" />
                                </Link>
                                )}
                                {canDeleteBranch && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteBranch(branch)}
                                    className="inline-flex size-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                                    title="Delete Branch"
                                  >
                                  <LuTrash2 className="size-4" />
                                </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              {!isLoading && (
                <Pagination
                  currentPage={branchPagination.currentPage}
                  pageSize={branchPagination.pageSize}
                  totalItems={branchPagination.totalItems}
                  onPageChange={branchPagination.setPage}
                />
              )}
            </div>
          </div>
        )}

        {/* TAB 2: ORG DASHBOARD / COMPARATIVE ANALYTICS */}
        {activeTab === 'analytics' && summary && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <div className="rounded-xl border border-default-200 bg-white p-5 shadow-sm">
                <p className="text-[13px] font-medium text-default-500 uppercase tracking-wider">Multi-Location Capacity</p>
                <h3 className="text-3xl font-semibold text-default-900 mt-2">{summary.total_capacity}</h3>
                <p className="text-[13px] text-default-500 mt-1">Total seats configured across {summary.total_branches} locations</p>
                <div className="mt-4 flex items-center justify-between text-xs font-semibold text-default-700">
                  <span>Occupancy: {summary.overall_occupancy}%</span>
                  <span>{summary.total_students} Enrolled</span>
                </div>
                <div className="h-2 w-full rounded-full bg-default-100 overflow-hidden mt-1.5">
                  <div
                    className="h-full bg-primary rounded-full"
                    style={{ width: `${Math.min(100, summary.overall_occupancy)}%` }}
                  />
                </div>
              </div>

              <div className="rounded-xl border border-default-200 bg-white p-5 shadow-sm">
                <p className="text-[13px] font-medium text-default-500 uppercase tracking-wider">Central Headquarters</p>
                <h3 className="text-xl font-semibold text-default-800 mt-2">{summary.main_branch?.name || 'Main Campus'}</h3>
                <p className="text-[13px] text-default-500 mt-1">Operating out of {summary.main_branch?.city || 'Pune'}</p>
                <div className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800">
                  <LuShieldCheck className="size-4" /> Designated Master Institute Hub
                </div>
              </div>

              <div className="rounded-xl border border-default-200 bg-white p-5 shadow-sm">
                <p className="text-[13px] font-medium text-default-500 uppercase tracking-wider">Active Regional Centers</p>
                <h3 className="text-3xl font-semibold text-emerald-700 mt-2">
                  {summary.active_locations} <span className="text-sm font-normal text-default-500">/ {summary.total_branches}</span>
                </h3>
                <p className="text-[13px] text-default-500 mt-1">Fully operational with running classes & student admissions</p>
                <div className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800">
                  <LuCircleCheck className="size-4" /> 100% Multi-Branch Sync Enabled
                </div>
              </div>
            </div>

            {/* Cross-Branch Operational & Financial Matrix */}
            <div className="rounded-xl border border-default-200 bg-white shadow-sm overflow-hidden">
              <div className="p-4 border-b border-default-200 bg-default-50/50 flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold text-default-900 text-sm">
                  Branch-Wise Operational, Attendance &amp; Financial Reports
                </h3>
                <span className="text-[13px] text-default-500">
                  Total Fee Revenue: ₹{Number(summary.total_fee_collected || 0).toLocaleString('en-IN')} · Expenses: ₹{Number(summary.total_expense || 0).toLocaleString('en-IN')}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-start text-sm">
                  <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                    <tr>
                      <th className="px-4 py-3 text-start">Branch</th>
                      <th className="px-4 py-3 text-center">Active Students</th>
                      <th className="px-4 py-3 text-center">Admissions / Enq</th>
                      <th className="px-4 py-3 text-center">Batches / Staff</th>
                      <th className="px-4 py-3 text-center">Attendance %</th>
                      <th className="px-4 py-3 text-end">Fee Collected</th>
                      <th className="px-4 py-3 text-end">Expenses</th>
                      <th className="px-4 py-3 text-end">Net Cashflow</th>
                      <th className="px-4 py-3 text-center">Occupancy</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-default-100 text-sm text-default-800">
                    {(operationalRows.length > 0
                      ? operationalRows
                      : summary.branches_comparison.map((b) => ({
                          branch_id: b.id,
                          branch_name: b.name,
                          branch_code: b.code,
                          city: b.city,
                          is_main: b.is_main,
                          status: b.status,
                          capacity: b.capacity,
                          students_total: b.student_count,
                          active_students: b.student_count,
                          admissions_count: 0,
                          enquiries_count: 0,
                          batches_count: b.batch_count,
                          staff_count: 0,
                          fee_collected: b.fee_collected || 0,
                          other_income: b.other_income || 0,
                          total_expense: b.total_expense || 0,
                          net_cashflow: b.net_cashflow || 0,
                          attendance_present: 0,
                          attendance_total: 0,
                          attendance_rate: 0,
                          occupancy_rate: b.occupancy_rate,
                        }))
                    ).map((item) => (
                      <tr key={item.branch_id} className="hover:bg-default-50/50">
                        <td className="px-4 py-3 font-semibold text-default-900">
                          <div className="flex items-center gap-2">
                            {item.branch_name}
                            {item.is_main && (
                              <span className="rounded bg-blue-100 px-1.5 py-0.5 text-xs text-default-800 font-semibold">HQ</span>
                            )}
                          </div>
                          {item.city && <div className="text-[13px] font-normal text-default-500">{item.city}</div>}
                        </td>
                        <td className="px-4 py-3 text-center text-sm font-semibold text-default-900">
                          {item.active_students} / {item.capacity}
                        </td>
                        <td className="px-4 py-3 text-center text-sm text-default-700">
                          {item.admissions_count} / {item.enquiries_count}
                        </td>
                        <td className="px-4 py-3 text-center text-sm text-default-700">
                          {item.batches_count} / {item.staff_count}
                        </td>
                        <td className="px-4 py-3 text-center text-sm font-semibold text-emerald-700">
                          {item.attendance_total > 0 ? `${item.attendance_rate}%` : '—'}
                        </td>
                        <td className="px-4 py-3 text-end text-sm font-semibold text-emerald-700">
                          ₹{Number(item.fee_collected || 0).toLocaleString('en-IN')}
                        </td>
                        <td className="px-4 py-3 text-end text-sm font-semibold text-rose-700">
                          ₹{Number(item.total_expense || 0).toLocaleString('en-IN')}
                        </td>
                        <td className={`px-4 py-3 text-end text-sm font-semibold ${item.net_cashflow >= 0 ? 'text-default-800' : 'text-rose-700'}`}>
                          ₹{Number(item.net_cashflow || 0).toLocaleString('en-IN')}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className="font-semibold text-xs text-default-800">{item.occupancy_rate}%</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: STUDENT TRANSFERS */}
        {activeTab === 'transfers' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-semibold text-default-900 text-sm">Inter-Branch Student Transfer History</h3>
                <p className="text-[13px] text-default-500">Track and manage student movements across campus locations</p>
              </div>
              <Link
                to="/administration/branches/transfer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-medium text-white shadow-sm hover:bg-primary/90"
              >
                <LuArrowRightLeft className="size-4" /> Transfer Student
              </Link>
            </div>

            <div className="rounded-xl border border-default-200 bg-white shadow-sm overflow-hidden">
              {transfers.length === 0 ? (
                <div className="py-16 text-center">
                  <LuArrowRightLeft className="mx-auto size-10 text-default-300" />
                  <h4 className="mt-2 text-sm font-semibold text-default-800">No transfer records found</h4>
                  <p className="text-[13px] text-default-500 mt-1">Inter-branch student transfer logs will appear here.</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-start text-sm">
                    <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                      <tr>
                        <th className="px-4 py-3.5 text-start">Student Details</th>
                        <th className="px-4 py-3.5 text-start">Origin Branch & Batch</th>
                        <th className="px-4 py-3.5 text-center">Transfer Direction</th>
                        <th className="px-4 py-3.5 text-start">Destination Branch & Batch</th>
                        <th className="px-4 py-3.5 text-start">Reason</th>
                        <th className="px-4 py-3.5 text-center">Date & Processed By</th>
                        <th className="px-4 py-3.5 text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-default-100 text-sm text-default-800">
                      {transferPagination.pageItems.map(tr => (
                        <tr key={tr.id} className="hover:bg-default-50/50">
                          <td className="px-4 py-3 font-semibold text-default-900">
                            <div>{tr.student_name}</div>
                            <span className="text-[13px] text-default-500">{tr.roll_number || '—'}</span>
                          </td>
                          <td className="px-4 py-3 text-sm">
                            <span className="font-medium text-default-800">{tr.from_branch_name || 'Main Campus'}</span>
                            <span className="block text-default-500">{tr.from_batch_name || 'Batch'}</span>
                          </td>
                          <td className="px-4 py-3 text-center">
                            <LuArrowRightLeft className="size-4 mx-auto text-primary" />
                          </td>
                          <td className="px-4 py-3 text-sm">
                            <span className="font-semibold text-default-800">{tr.to_branch_name || 'Target Branch'}</span>
                            <span className="block text-default-500">{tr.to_batch_name || 'Batch'}</span>
                          </td>
                          <td className="px-4 py-3 text-sm text-default-600 max-w-xs">{tr.transfer_reason}</td>
                          <td className="px-4 py-3 text-center text-sm">
                            <p className="font-medium text-default-800">
                              {tr.transfer_date ? new Date(tr.transfer_date).toLocaleDateString() : '—'}
                            </p>
                            <span className="text-[13px] text-default-500">By {tr.transferred_by}</span>
                          </td>
                          <td className="px-4 py-3 text-center">
                            <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 capitalize">
                              {tr.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <Pagination
                currentPage={transferPagination.currentPage}
                pageSize={transferPagination.pageSize}
                totalItems={transferPagination.totalItems}
                onPageChange={transferPagination.setPage}
              />
            </div>
          </div>
        )}

        {/* DELETE CONFIRMATION MODAL */}
        <DeleteConfirmModal
          isOpen={Boolean(deleteTargetBranch)}
          onClose={() => setDeleteTargetBranch(null)}
          onConfirm={confirmDeleteBranch}
          title="Delete Branch?"
          description={
            deleteTargetBranch
              ? `Are you certain you want to remove "${deleteTargetBranch.name}"? This action cannot be undone.`
              : 'Are you certain you want to delete this branch?'
          }
          isLoading={isDeleting}
        />
      </main>
    </>
  );
};

export default BranchManagement;
