import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { LuActivity, LuHistory, LuRefreshCw, LuSearch, LuTrash2 } from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import Pagination, { DEFAULT_PAGE_SIZE } from '@/components/Pagination';
import { SearchableSelect } from '@/components/SearchableSelect';
import { usePagination } from '@/components/usePagination';
import type { HistorySection } from '@/interfaces/historyInterface';
import { useHistoryStore } from '@/store/historyStore';
import { showConfirm, showError, showSuccess } from '@/utils/swal';
import { usePermissions } from '@/utils/permissions';

const AUDIT_MODULE_OPTIONS = [
  { key: 'admissions', label: 'Admissions' },
  { key: 'enquiries', label: 'Enquiries' },
  { key: 'students', label: 'Students' },
  { key: 'fees', label: 'Payments & Fees' },
  { key: 'users_roles', label: 'Users & Roles' },
  { key: 'courses', label: 'Courses' },
  { key: 'subjects', label: 'Subjects' },
  { key: 'batches', label: 'Batches' },
  { key: 'branches', label: 'Branches' },
  { key: 'staff', label: 'Staff' },
  { key: 'attendance', label: 'Attendance' },
] as const;

const HistoryPage = () => {
  const { can } = usePermissions();
  const canDeleteHistory = can('history', 'can_delete');
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeSection, setActiveSection] = useState<HistorySection>(() =>
    searchParams.get('section') === 'login_history' ? 'login_history' : 'audit',
  );
  const [moduleFilter, setModuleFilter] = useState<string>(
    () => searchParams.get('module')?.trim().toLowerCase() || AUDIT_MODULE_OPTIONS[0].key,
  );
  const [actionFilter, setActionFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [loginStatusFilter, setLoginStatusFilter] = useState<string>('all');
  const [loginSearchQuery, setLoginSearchQuery] = useState<string>('');
  const {
    auditLogs,
    loginHistory,
    loadingAudit: isLoadingAudit,
    loadingLogin: isLoadingLogin,
    deleting: isDeleting,
    fetchAuditLogs: fetchAuditLogsStore,
    fetchLoginHistory: fetchLoginHistoryStore,
    deleteAuditLogs,
    deleteLoginHistory,
  } = useHistoryStore();
  const [selectedAuditIds, setSelectedAuditIds] = useState<string[]>([]);
  const [selectedLoginIds, setSelectedLoginIds] = useState<string[]>([]);

  const fetchAuditLogs = async (
    nextModule = moduleFilter,
    nextAction = actionFilter,
    nextSearch = searchQuery,
  ) => {
    try {
      await fetchAuditLogsStore({
        module: nextModule,
        action: nextAction !== 'all' ? nextAction : undefined,
        search: nextSearch.trim() || undefined,
      });
      setSelectedAuditIds([]);
    } catch (err: unknown) {
      showError('Failed to load audit history', err instanceof Error ? err.message : 'Unable to fetch audit logs');
    }
  };

  const fetchLoginHistory = async () => {
    try {
      await fetchLoginHistoryStore();
      setSelectedLoginIds([]);
    } catch (err: unknown) {
      showError('Failed to load login history', err instanceof Error ? err.message : 'Unable to fetch login history');
    }
  };

  const toggleAuditSelection = (id: string) => {
    setSelectedAuditIds(prev => (prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]));
  };

  const toggleAllAudit = () => {
    if (auditLogs.length > 0 && selectedAuditIds.length === auditLogs.length) {
      setSelectedAuditIds([]);
    } else {
      setSelectedAuditIds(auditLogs.map(log => log.id));
    }
  };

  const toggleLoginSelection = (id: string) => {
    setSelectedLoginIds(prev => (prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]));
  };

  const toggleAllLogin = () => {
    if (loginHistory.length > 0 && selectedLoginIds.length === loginHistory.length) {
      setSelectedLoginIds([]);
    } else {
      setSelectedLoginIds(loginHistory.map(entry => entry.id));
    }
  };

  const handleDeleteSelected = async () => {
    if (activeSection === 'audit') {
      if (selectedAuditIds.length === 0) return;
      const confirmed = await showConfirm(
        'Delete Selected History',
        `Are you sure you want to delete ${selectedAuditIds.length} selected audit record(s)?`,
        'Delete Selected',
      );
      if (!confirmed) return;
      try {
        await deleteAuditLogs({ ids: selectedAuditIds });
        showSuccess('Deleted', `Removed ${selectedAuditIds.length} audit record(s).`);
        await fetchAuditLogs(moduleFilter, actionFilter, searchQuery);
      } catch (err: unknown) {
        showError('Delete Failed', err instanceof Error ? err.message : 'Unable to delete selected records');
      }
    } else {
      if (selectedLoginIds.length === 0) return;
      const confirmed = await showConfirm(
        'Delete Selected Login History',
        `Are you sure you want to delete ${selectedLoginIds.length} selected login record(s)?`,
        'Delete Selected',
      );
      if (!confirmed) return;
      try {
        await deleteLoginHistory({ ids: selectedLoginIds });
        showSuccess('Deleted', `Removed ${selectedLoginIds.length} login record(s).`);
        await fetchLoginHistory();
      } catch (err: unknown) {
        showError('Delete Failed', err instanceof Error ? err.message : 'Unable to delete selected records');
      }
    }
  };

  const handleClearAll = async () => {
    if (activeSection === 'audit') {
      const moduleLabel = AUDIT_MODULE_OPTIONS.find(m => m.key === moduleFilter)?.label || moduleFilter;
      const confirmed = await showConfirm(
        'Clear Module History',
        `Are you sure you want to clear all audit history for "${moduleLabel}"?`,
        'Clear All',
      );
      if (!confirmed) return;
      try {
        await deleteAuditLogs({ module: moduleFilter, clear_all: true });
        showSuccess('Cleared', `Cleared audit history for ${moduleLabel}.`);
        await fetchAuditLogs(moduleFilter, actionFilter, searchQuery);
      } catch (err: unknown) {
        showError('Clear Failed', err instanceof Error ? err.message : 'Unable to clear audit history');
      }
    } else {
      const confirmed = await showConfirm(
        'Clear Login History',
        'Are you sure you want to clear all login history records?',
        'Clear All',
      );
      if (!confirmed) return;
      try {
        await deleteLoginHistory({ clear_all: true });
        showSuccess('Cleared', 'Cleared all login history records.');
        await fetchLoginHistory();
      } catch (err: unknown) {
        showError('Clear Failed', err instanceof Error ? err.message : 'Unable to clear login history');
      }
    }
  };

  useEffect(() => {
    void fetchAuditLogs(moduleFilter, actionFilter, searchQuery);
    void fetchLoginHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSectionChange = (section: HistorySection) => {
    setActiveSection(section);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('section', section);
    setSearchParams(nextParams, { replace: true });
  };

  const handleModuleChange = (nextModule: string) => {
    setModuleFilter(nextModule);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('module', nextModule);
    setSearchParams(nextParams, { replace: true });
    void fetchAuditLogs(nextModule, actionFilter, searchQuery);
  };

  const displayedAuditLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter(
      log =>
        (log.user_name || '').toLowerCase().includes(q) ||
        log.module.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q) ||
        (log.description || '').toLowerCase().includes(q),
    );
  }, [auditLogs, searchQuery]);

  const displayedLoginHistory = useMemo(() => {
    const q = loginSearchQuery.trim().toLowerCase();
    return loginHistory.filter(entry => {
      if (loginStatusFilter !== 'all') {
        const isSuccess = entry.status === 'success';
        if (loginStatusFilter === 'success' && !isSuccess) return false;
        if (loginStatusFilter === 'failed' && isSuccess) return false;
      }
      if (!q) return true;
      return (
        (entry.user_name || '').toLowerCase().includes(q) ||
        (entry.user_email || '').toLowerCase().includes(q) ||
        (entry.status || '').toLowerCase().includes(q)
      );
    });
  }, [loginHistory, loginSearchQuery, loginStatusFilter]);

  const auditPagination = usePagination(displayedAuditLogs, DEFAULT_PAGE_SIZE);
  const loginPagination = usePagination(displayedLoginHistory, DEFAULT_PAGE_SIZE);

  useEffect(() => {
    auditPagination.setPage(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moduleFilter, actionFilter, searchQuery]);

  useEffect(() => {
    loginPagination.setPage(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loginStatusFilter, loginSearchQuery]);

  const auditStats = useMemo(() => {
    const creates = auditLogs.filter(
      l => l.action.startsWith('create') || l.action.startsWith('add'),
    ).length;
    const updates = auditLogs.filter(
      l => l.action.startsWith('update') || l.action.includes('status') || l.action.includes('approve'),
    ).length;
    const deletes = auditLogs.filter(
      l => l.action.startsWith('delete') || l.action.includes('cancel') || l.action.includes('void'),
    ).length;
    return { total: auditLogs.length, creates, updates, deletes };
  }, [auditLogs]);

  const loginStats = useMemo(() => {
    const success = loginHistory.filter(e => e.status === 'success').length;
    const failed = loginHistory.filter(e => e.status !== 'success').length;
    const active = loginHistory.filter(e => e.status === 'success' && !e.logout_time).length;
    return { total: loginHistory.length, success, failed, active };
  }, [loginHistory]);

  return (
    <>
      <PageMeta title="History & Audit Trail" />
      <main className="space-y-5">
        {/* Stats First */}
        {activeSection === 'audit' ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-default-500">Audit Records</p>
              <p className="mt-1 text-xl font-bold text-default-900">{auditStats.total}</p>
            </div>
            <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-default-500">Creates / Adds</p>
              <p className="mt-1 text-xl font-bold text-emerald-600">{auditStats.creates}</p>
            </div>
            <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-default-500">Updates / Changes</p>
              <p className="mt-1 text-xl font-bold text-amber-600">{auditStats.updates}</p>
            </div>
            <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-default-500">Deletes / Voids</p>
              <p className="mt-1 text-xl font-bold text-rose-600">{auditStats.deletes}</p>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-default-500">Login Records</p>
              <p className="mt-1 text-xl font-bold text-default-900">{loginStats.total}</p>
            </div>
            <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-default-500">Successful Logins</p>
              <p className="mt-1 text-xl font-bold text-emerald-600">{loginStats.success}</p>
            </div>
            <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-default-500">Active Sessions</p>
              <p className="mt-1 text-xl font-bold text-primary">{loginStats.active}</p>
            </div>
            <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-default-500">Failed / Blocked</p>
              <p className="mt-1 text-xl font-bold text-rose-600">{loginStats.failed}</p>
            </div>
          </div>
        )}

        {/* Unified Toolbar: Search, Filters & Actions */}
        <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap xl:flex-nowrap items-center justify-between gap-2">
            {activeSection === 'audit' ? (
              <div className="flex flex-wrap lg:flex-nowrap items-center gap-2">
                <div className="relative w-full sm:w-52 xl:w-56 shrink-0">
                  <LuSearch className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-default-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void fetchAuditLogs(moduleFilter, actionFilter, searchQuery);
                      }
                    }}
                    placeholder="Search user, details..."
                    className="w-full rounded-lg border border-default-200 bg-default-50/50 py-2 pe-3 ps-9 text-sm text-default-800 outline-none transition focus:border-primary focus:bg-white"
                  />
                </div>
                <SearchableSelect
                  id="history-module-select"
                  aria-label="Filter by Module"
                  value={moduleFilter}
                  onChange={e => handleModuleChange(e.target.value)}
                  className="rounded-lg border border-default-200 bg-white ps-3 pe-8 py-2 text-sm text-default-700 outline-none focus:border-primary"
                >
                  {AUDIT_MODULE_OPTIONS.map(mod => (
                    <option key={mod.key} value={mod.key}>
                      {mod.label}
                    </option>
                  ))}
                </SearchableSelect>
                <SearchableSelect
                  id="history-action-select"
                  aria-label="Filter by Action"
                  value={actionFilter}
                  onChange={e => {
                    const nextAction = e.target.value;
                    setActionFilter(nextAction);
                    void fetchAuditLogs(moduleFilter, nextAction, searchQuery);
                  }}
                  className="rounded-lg border border-default-200 bg-white ps-3 pe-8 py-2 text-sm text-default-700 outline-none focus:border-primary"
                >
                  <option value="all">All Actions</option>
                  <option value="create">Create</option>
                  <option value="update">Update</option>
                  <option value="delete">Delete</option>
                  <option value="status_change">Status Change</option>
                  <option value="payment">Payment</option>
                  <option value="refund">Refund</option>
                  <option value="cancel">Cancel</option>
                  <option value="convert">Convert</option>
                </SearchableSelect>
              </div>
            ) : (
              <div className="flex flex-wrap lg:flex-nowrap items-center gap-2">
                <div className="relative w-full sm:w-52 xl:w-56 shrink-0">
                  <LuSearch className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-default-400" />
                  <input
                    type="text"
                    value={loginSearchQuery}
                    onChange={e => setLoginSearchQuery(e.target.value)}
                    placeholder="Search user or email..."
                    className="w-full rounded-lg border border-default-200 bg-default-50/50 py-2 pe-3 ps-9 text-sm text-default-800 outline-none transition focus:border-primary focus:bg-white"
                  />
                </div>
                <SearchableSelect
                  aria-label="Filter by Login Status"
                  value={loginStatusFilter}
                  onChange={e => setLoginStatusFilter(e.target.value)}
                  className="rounded-lg border border-default-200 bg-white ps-3 pe-8 py-2 text-sm text-default-700 outline-none focus:border-primary"
                >
                  <option value="all">All Statuses</option>
                  <option value="success">Success</option>
                  <option value="failed">Failed</option>
                </SearchableSelect>
              </div>
            )}

            <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() =>
                  activeSection === 'audit'
                    ? void fetchAuditLogs(moduleFilter, actionFilter, searchQuery)
                    : void fetchLoginHistory()
                }
                disabled={activeSection === 'audit' ? isLoadingAudit : isLoadingLogin}
                className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50 disabled:opacity-50 whitespace-nowrap"
              >
                <LuRefreshCw className={`size-4 ${(isLoadingAudit || isLoadingLogin) ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              {canDeleteHistory &&
                (activeSection === 'audit' ? selectedAuditIds.length > 0 : selectedLoginIds.length > 0) && (
                  <button
                    type="button"
                    onClick={() => void handleDeleteSelected()}
                    disabled={isDeleting}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-rose-700 disabled:opacity-50 whitespace-nowrap"
                  >
                    <LuTrash2 className="size-4" />
                    Delete Selected ({activeSection === 'audit' ? selectedAuditIds.length : selectedLoginIds.length})
                  </button>
                )}
              {canDeleteHistory && (
                <button
                  type="button"
                  onClick={() => void handleClearAll()}
                  disabled={
                    isDeleting ||
                    (activeSection === 'audit' ? auditLogs.length === 0 : loginHistory.length === 0)
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700 shadow-xs transition hover:bg-rose-100 disabled:opacity-50 whitespace-nowrap"
                >
                  <LuTrash2 className="size-4" />
                  Clear All
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Underline Tabs */}
        <div className="flex border-b border-default-200">
          <button
            type="button"
            onClick={() => handleSectionChange('audit')}
            className={`flex items-center gap-2 border-b-2 px-5 py-3 text-sm font-semibold transition ${
              activeSection === 'audit'
                ? 'border-primary text-primary'
                : 'border-transparent text-default-500 hover:text-default-800'
            }`}
          >
            <LuActivity className="size-4" />
            Module Audit History
          </button>
          <button
            type="button"
            onClick={() => handleSectionChange('login_history')}
            className={`flex items-center gap-2 border-b-2 px-5 py-3 text-sm font-semibold transition ${
              activeSection === 'login_history'
                ? 'border-primary text-primary'
                : 'border-transparent text-default-500 hover:text-default-800'
            }`}
          >
            <LuHistory className="size-4" />
            Login History
          </button>
        </div>

        {activeSection === 'audit' && (
          <div className="rounded-xl border border-default-200 bg-white shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-start text-sm">
                <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                  <tr>
                    {canDeleteHistory && (
                      <th className="w-10 px-4 py-3.5 text-center">
                        <input
                          type="checkbox"
                          aria-label="Select all audit logs"
                          checked={auditLogs.length > 0 && selectedAuditIds.length === auditLogs.length}
                          onChange={toggleAllAudit}
                          disabled={auditLogs.length === 0}
                          className="form-checkbox rounded border-default-300 text-primary focus:ring-primary/20"
                        />
                      </th>
                    )}
                    <th className="px-4 py-3.5 text-start">Timestamp</th>
                    <th className="px-4 py-3.5 text-start">User</th>
                    <th className="px-4 py-3.5 text-start">Module</th>
                    <th className="px-4 py-3.5 text-center">Action</th>
                    <th className="px-4 py-3.5 text-start">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-default-100 text-sm text-default-800">
                  {displayedAuditLogs.length === 0 ? (
                    <tr>
                      <td colSpan={canDeleteHistory ? 6 : 5} className="px-4 py-12 text-center text-sm text-default-500">
                        {isLoadingAudit
                          ? 'Loading module history...'
                          : 'No audit history found for the selected module and filters.'}
                      </td>
                    </tr>
                  ) : (
                    auditPagination.pageItems.map(log => (
                      <tr key={log.id} className="hover:bg-default-50/50">
                        {canDeleteHistory && (
                          <td className="px-4 py-3 text-center">
                            <input
                              type="checkbox"
                              aria-label={`Select audit log ${log.id}`}
                              checked={selectedAuditIds.includes(log.id)}
                              onChange={() => toggleAuditSelection(log.id)}
                              className="form-checkbox rounded border-default-300 text-primary focus:ring-primary/20"
                            />
                          </td>
                        )}
                        <td className="px-4 py-3 text-sm text-default-500 whitespace-nowrap">
                          {new Date(log.created_at).toLocaleString()}
                        </td>
                        <td className="px-4 py-3 text-sm font-medium text-default-900 whitespace-nowrap">
                          {log.user_name || 'System'}
                        </td>
                        <td className="px-4 py-3 text-sm whitespace-nowrap">
                          <span className="inline-flex items-center rounded-md bg-default-100 px-2.5 py-0.5 text-xs font-medium capitalize text-default-700">
                            {log.module.replace(/_/g, ' ')}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-center whitespace-nowrap">
                          <span
                            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase ${
                              log.action.startsWith('create') || log.action.startsWith('add')
                                ? 'bg-emerald-50 text-emerald-700'
                                : log.action.startsWith('update') || log.action.includes('clear') || log.action.includes('approve')
                                ? 'bg-default-100 text-default-800'
                                : log.action.startsWith('delete') || log.action.includes('cancel') || log.action.includes('void') || log.action.includes('bounce')
                                ? 'bg-rose-50 text-rose-700'
                                : 'bg-amber-50 text-amber-700'
                            }`}
                          >
                            {log.action.replace(/_/g, ' ')}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-sm text-default-700 break-words">{log.description}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <Pagination
              currentPage={auditPagination.currentPage}
              pageSize={auditPagination.pageSize}
              totalItems={auditPagination.totalItems}
              onPageChange={auditPagination.setPage}
              itemLabel="records"
            />
          </div>
        )}

        {activeSection === 'login_history' && (
          <div className="rounded-xl border border-default-200 bg-white shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-start text-sm">
                <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                  <tr>
                    {canDeleteHistory && (
                      <th className="w-10 px-4 py-3.5 text-center">
                        <input
                          type="checkbox"
                          aria-label="Select all login history"
                          checked={loginHistory.length > 0 && selectedLoginIds.length === loginHistory.length}
                          onChange={toggleAllLogin}
                          disabled={loginHistory.length === 0}
                          className="form-checkbox rounded border-default-300 text-primary focus:ring-primary/20"
                        />
                      </th>
                    )}
                    <th className="px-4 py-3.5 text-start">Login Time</th>
                    <th className="px-4 py-3.5 text-start">Log Out Time</th>
                    <th className="px-4 py-3.5 text-start">User</th>
                    <th className="px-4 py-3.5 text-start">Email</th>
                    <th className="px-4 py-3.5 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-default-100 text-sm text-default-800">
                  {displayedLoginHistory.length === 0 ? (
                    <tr>
                      <td colSpan={canDeleteHistory ? 6 : 5} className="px-4 py-12 text-center text-sm text-default-500">
                        {isLoadingLogin ? 'Loading login history...' : 'No login history recorded yet.'}
                      </td>
                    </tr>
                  ) : (
                    loginPagination.pageItems.map(entry => (
                      <tr key={entry.id} className="hover:bg-default-50/50">
                        {canDeleteHistory && (
                          <td className="px-4 py-3 text-center">
                            <input
                              type="checkbox"
                              aria-label={`Select login history ${entry.id}`}
                              checked={selectedLoginIds.includes(entry.id)}
                              onChange={() => toggleLoginSelection(entry.id)}
                              className="form-checkbox rounded border-default-300 text-primary focus:ring-primary/20"
                            />
                          </td>
                        )}
                        <td className="px-4 py-3 text-sm text-default-500 whitespace-nowrap">
                          {new Date(entry.login_time).toLocaleString()}
                        </td>
                        <td className="px-4 py-3 text-sm text-default-500 whitespace-nowrap">
                          {entry.logout_time ? new Date(entry.logout_time).toLocaleString() : '—'}
                        </td>
                        <td className="px-4 py-3 text-sm font-medium text-default-900 whitespace-nowrap">
                          {entry.user_name}
                        </td>
                        <td className="px-4 py-3 text-sm text-default-700">{entry.user_email}</td>
                        <td className="px-4 py-3 text-center whitespace-nowrap">
                          <span
                            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase ${
                              entry.status === 'success'
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-rose-50 text-rose-700'
                            }`}
                          >
                            {entry.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <Pagination
              currentPage={loginPagination.currentPage}
              pageSize={loginPagination.pageSize}
              totalItems={loginPagination.totalItems}
              onPageChange={loginPagination.setPage}
              itemLabel="records"
            />
          </div>
        )}
      </main>
    </>
  );
};

export default HistoryPage;
