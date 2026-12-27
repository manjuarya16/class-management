import { useState, useEffect, useMemo, type FormEvent } from 'react';
import SearchableSelect from '@/components/SearchableSelect';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import PageMeta from '@/components/PageMeta';
import Pagination from '@/components/Pagination';
import { usePagination } from '@/components/usePagination';
import DeleteConfirmModal from '@/components/DeleteConfirmModal';
import { usePermissions } from '@/utils/permissions';
import { showSuccess, showError, showWarning } from '@/utils/swal';
import { getUsers, toggleUserStatus, resetUserPassword, deleteUser, getRoles, deleteRole, getAuditLogs, getLoginHistory, buildRoleHierarchy } from '@/store/userRoleStore';
import type { UserItem, RoleItem, RoleTreeNode, AuditLogItem, LoginHistoryItem } from '@/interfaces/userRoleInterface';
import { deleteStaffDepartment, getStaffByUserId, getStaffDepartments } from '@/store/staffStore';
import type { StaffDepartmentItem, StaffProfileItem } from '@/interfaces/staffInterface';
import { getSystemSettings, type InstituteSystemSettingsPayload } from '@/services/systemSettingsService';
import {
  LuUsers,
  LuShieldCheck,
  LuUserCheck,
  LuHistory,
  LuPlus,
  LuSearch,
  LuEye,
  LuPencil,
  LuTrash2,
  LuKeyRound,
  LuBuilding2,
  LuX,
  LuCircleCheck,
  LuCircleX,
  LuFileText,
  LuChevronDown,
  LuChevronRight,
  LuGitBranch,
  LuLayers,
  LuQrCode,
  LuIdCard,
  LuRefreshCw,
  LuAward,
} from 'react-icons/lu';
import { getUserAttendanceCardQrToken } from '@/services/attendanceService';
import StaffUserQrModal from '../staff/components/StaffUserQrModal';
import StaffIdCardModal from '../staff/components/StaffIdCardModal';

type TabType = 'users' | 'roles' | 'permissions' | 'departments' | 'audit' | 'login_history';
const TAB_VALUES: TabType[] = ['users', 'roles', 'permissions', 'departments', 'audit', 'login_history'];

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

const UserRoleManagement = ({ moduleTab }: { moduleTab?: TabType }) => {
  const { can, user } = usePermissions();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = searchParams.get('tab');
  const canForModule = (moduleKey: string, action: 'can_view' | 'can_add' | 'can_edit' | 'can_delete' = 'can_view') => {
    const userPermissions = user?.permissions as Record<string, unknown> | undefined;
    return userPermissions && Object.prototype.hasOwnProperty.call(userPermissions, moduleKey)
      ? can(moduleKey, action)
      : can('users_roles', action);
  };
  const canAddUserOrRole = can('users_roles', 'can_add');
  const canEditUserOrRole = can('users_roles', 'can_edit');
  const canDeleteUserOrRole = can('users_roles', 'can_delete');
  const canViewUsers = canForModule('administration.users');
  const canViewRoles = canForModule('administration.roles');
  const canViewPermissions = canForModule('administration.permissions');
  const canAddUsers = canForModule('administration.users', 'can_add');
  const canEditUsers = canForModule('administration.users', 'can_edit');
  const canDeleteUsers = canForModule('administration.users', 'can_delete');
  const canAddRoles = canForModule('administration.roles', 'can_add');
  const canEditRoles = canForModule('administration.roles', 'can_edit');
  const canDeleteRoles = canForModule('administration.roles', 'can_delete');
  const canEditPermissions = canForModule('administration.permissions', 'can_edit');
  const [activeTab, setActiveTab] = useState<TabType>(
    moduleTab || (
      requestedTab && TAB_VALUES.includes(requestedTab as TabType)
        ? requestedTab as TabType
        : 'users'
    ),
  );
  const [users, setUsers] = useState<UserItem[]>([]);
  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [departments, setDepartments] = useState<StaffDepartmentItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [loginHistory, setLoginHistory] = useState<LoginHistoryItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [roleSearch, setRoleSearch] = useState('');
  const [roleTypeFilter, setRoleTypeFilter] = useState<'all' | 'system' | 'custom'>('all');
  const [auditModuleFilter, setAuditModuleFilter] = useState<string>(
    () => searchParams.get('module')?.trim().toLowerCase() || AUDIT_MODULE_OPTIONS[0].key,
  );
  const [auditActionFilter, setAuditActionFilter] = useState<string>('all');
  const [auditSearch, setAuditSearch] = useState<string>('');
  const [isLoadingAudit, setIsLoadingAudit] = useState(false);

  // Password Reset Modal (Fast inline action)
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [resetTargetUser, setResetTargetUser] = useState<UserItem | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isSubmittingReset, setIsSubmittingReset] = useState(false);

  // Delete State
  const [deleteTargetUser, setDeleteTargetUser] = useState<UserItem | null>(null);
  const [qrTargetUser, setQrTargetUser] = useState<UserItem | null>(null);
  const [idCardTargetStaff, setIdCardTargetStaff] = useState<StaffProfileItem | null>(null);
  const [loadingIdCardUserId, setLoadingIdCardUserId] = useState<string | null>(null);
  const [systemPayload, setSystemPayload] = useState<InstituteSystemSettingsPayload | null>(null);
  const [deleteTargetRole, setDeleteTargetRole] = useState<RoleItem | null>(null);
  const [deleteTargetDept, setDeleteTargetDept] = useState<StaffDepartmentItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [collapsedRoleIds, setCollapsedRoleIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (moduleTab) {
      setActiveTab(moduleTab);
    } else if (requestedTab && TAB_VALUES.includes(requestedTab as TabType)) {
      setActiveTab(requestedTab as TabType);
    }
  }, [moduleTab, requestedTab]);

  const selectTab = (tab: TabType) => {
    setActiveTab(tab);
    if (tab === 'users') {
      navigate('/administration/users-roles');
    } else if (tab === 'login_history') {
      navigate('/administration/users-roles/login-history');
    } else {
      navigate(`/administration/users-roles/${tab}`);
    }
  };
  const hasActiveModuleAccess = activeTab === 'users'
    ? canViewUsers
    : activeTab === 'roles'
      ? canViewRoles
      : activeTab === 'permissions'
        ? canViewPermissions
        : true;

  const loadData = async () => {
    setIsLoading(true);
    try {
      const [userList, roleList, deptList, auditList, loginList, sysRes] = await Promise.all([
        getUsers(),
        getRoles(),
        getStaffDepartments().catch(() => []),
        getAuditLogs({
          module: auditModuleFilter,
          action: auditActionFilter !== 'all' ? auditActionFilter : undefined,
          search: auditSearch.trim() || undefined,
        }).catch(() => []),
        getLoginHistory().catch(() => []),
        getSystemSettings().catch(() => null),
      ]);
      setUsers(userList);
      setRoles(roleList);
      setDepartments(deptList);
      setAuditLogs(auditList);
      setLoginHistory(loginList);
      setSystemPayload(sysRes);
    } catch (err: unknown) {
      showError('Failed to load data', err instanceof Error ? err.message : 'Error fetching administration records');
    } finally {
      setIsLoading(false);
    }
  };

  const fetchFilteredAuditLogs = async (
    nextModule = auditModuleFilter,
    nextAction = auditActionFilter,
    nextSearch = auditSearch,
  ) => {
    setIsLoadingAudit(true);
    try {
      const list = await getAuditLogs({
        module: nextModule,
        action: nextAction !== 'all' ? nextAction : undefined,
        search: nextSearch.trim() || undefined,
      });
      setAuditLogs(list);
    } catch (err: unknown) {
      showError('Failed to load audit logs', err instanceof Error ? err.message : 'Error fetching audit logs');
    } finally {
      setIsLoadingAudit(false);
    }
  };

  const handleAuditModuleChange = (nextModule: string) => {
    setAuditModuleFilter(nextModule);
    const nextSearchParams = new URLSearchParams(searchParams);
    if (nextModule === 'all') {
      nextSearchParams.delete('module');
    } else {
      nextSearchParams.set('module', nextModule);
    }
    setSearchParams(nextSearchParams, { replace: true });
    void fetchFilteredAuditLogs(nextModule, auditActionFilter, auditSearch);
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleOpenUserIdCard = async (user: UserItem) => {
    setLoadingIdCardUserId(user.id);
    try {
      const profile = await getStaffByUserId(user.id).catch(() => null);
      if (profile) {
        setIdCardTargetStaff({
          ...profile,
          attendance_qr_token: profile.attendance_qr_token || user.attendance_qr_token || null,
        });
        return;
      }

      const fallbackStaff: StaffProfileItem = {
        id: user.id,
        institute_id: user.institute_id,
        user_id: user.id,
        attendance_qr_token: user.attendance_qr_token || null,
        employee_id: `USR-${user.id.slice(0, 6).toUpperCase()}`,
        staff_type: user.role_name?.toLowerCase().includes('teacher') ? 'teaching' : 'non_teaching',
        full_name: user.name,
        email: user.email,
        phone: user.phone || null,
        designation: user.designation || user.role_name,
        department: 'Administration',
        employment_type: 'full_time',
        employment_status: user.status === 'active' ? 'active' : 'inactive',
        total_experience_years: 0,
        qualifications: [],
        experiences: [],
        course_ids: [],
        subject_ids: [],
        batch_ids: user.batch_ids || [],
        branch_ids: user.branch_ids || [],
        max_weekly_hours: 24,
        salary_type: 'monthly',
        basic_salary: 0,
        allowances: 0,
        deductions: 0,
        net_salary: 0,
        user_role_name: user.role_name,
        user_account_status: user.status,
        created_at: user.created_at,
      };
      setIdCardTargetStaff(fallbackStaff);
    } finally {
      setLoadingIdCardUserId(null);
    }
  };

  const metrics = useMemo(() => {
    const totalUsers = users.length;
    const activeUsers = users.filter(u => u.status === 'active' || u.is_active).length;
    const totalRoles = roles.length;
    const totalAudit = auditLogs.length;
    return { totalUsers, activeUsers, totalRoles, totalAudit };
  }, [users, roles, auditLogs]);

  const { roleTree, hierarchicalRoles } = useMemo(() => {
    const { tree, flat } = buildRoleHierarchy(roles, { branchesWithChildrenFirst: true });
    return { roleTree: tree, hierarchicalRoles: flat };
  }, [roles]);

  const toggleRoleCollapse = (roleId: string) => {
    setCollapsedRoleIds(prev => ({ ...prev, [roleId]: !prev[roleId] }));
  };

  const visibleRoles = useMemo(() => {
    const query = roleSearch.trim().toLowerCase();
    const allNodes: RoleTreeNode[] = [];
    const walkAll = (nodes: RoleTreeNode[]) => {
      for (const node of nodes) {
        allNodes.push(node);
        if (node.children.length > 0) {
          walkAll(node.children);
        }
      }
    };

    if (query || roleTypeFilter !== 'all') {
      walkAll(roleTree);
      return allNodes.filter(role => {
        const matchesSearch =
          !query ||
          role.name.toLowerCase().includes(query) ||
          role.code?.toLowerCase().includes(query) ||
          role.description?.toLowerCase().includes(query);
        const matchesType =
          roleTypeFilter === 'all' ||
          (roleTypeFilter === 'system' ? Boolean(role.is_system) : !role.is_system);
        return matchesSearch && matchesType;
      });
    }

    const flattened: RoleTreeNode[] = [];
    const walk = (nodes: RoleTreeNode[]) => {
      for (const node of nodes) {
        flattened.push(node);
        if (node.children.length > 0 && !collapsedRoleIds[node.id]) {
          walk(node.children);
        }
      }
    };
    walk(roleTree);
    return flattened;
  }, [roleTree, collapsedRoleIds, roleSearch, roleTypeFilter]);

  const rolesPagination = usePagination(visibleRoles);

  const filteredUsers = useMemo(() => {
    return users.filter(u => {
      const matchSearch =
        search === '' ||
        u.name.toLowerCase().includes(search.toLowerCase()) ||
        u.email.toLowerCase().includes(search.toLowerCase()) ||
        u.phone?.toLowerCase().includes(search.toLowerCase()) ||
        u.role_name?.toLowerCase().includes(search.toLowerCase()) ||
        u.designation?.toLowerCase().includes(search.toLowerCase());

      const matchRole = roleFilter === 'All' || u.role_name === roleFilter;
      const matchStatus = statusFilter === 'All' || u.status === statusFilter;

      return matchSearch && matchRole && matchStatus;
    });
  }, [users, search, roleFilter, statusFilter]);
  const usersPagination = usePagination(filteredUsers);

  const handleToggleStatus = async (u: UserItem) => {
    try {
      const res = await toggleUserStatus(u.id);
      showSuccess(
        'Status Changed',
        `User "${u.name}" is now ${res.status === 'active' ? 'Activated' : 'Deactivated'}.`
      );
      await loadData();
    } catch (err: unknown) {
      showError('Action Failed', err instanceof Error ? err.message : 'Error toggling user status');
    }
  };

  const openResetPasswordModal = (u: UserItem) => {
    setResetTargetUser(u);
    setNewPassword('');
    setConfirmPassword('');
    setIsResetModalOpen(true);
  };

  const handleResetPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!newPassword || newPassword.length < 6 || newPassword.length > 72) {
      showWarning('Invalid Password Length', 'Password must be between 6 and 72 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      showWarning('Password Mismatch', 'New password and confirmation do not match.');
      return;
    }
    if (!resetTargetUser) return;

    setIsSubmittingReset(true);
    try {
      await resetUserPassword(resetTargetUser.id, newPassword);
      showSuccess('Password Reset', `Password updated successfully for ${resetTargetUser.name}.`);
      setIsResetModalOpen(false);
    } catch (err: unknown) {
      showError('Reset Failed', err instanceof Error ? err.message : 'Error resetting password');
    } finally {
      setIsSubmittingReset(false);
    }
  };

  const confirmDeleteUser = async () => {
    if (!deleteTargetUser) return;
    setIsDeleting(true);
    try {
      await deleteUser(deleteTargetUser.id);
      showSuccess('User Removed', `User "${deleteTargetUser.name}" has been deleted.`);
      setDeleteTargetUser(null);
      await loadData();
    } catch (err: unknown) {
      showError('Delete Failed', err instanceof Error ? err.message : 'Error deleting user');
    } finally {
      setIsDeleting(false);
    }
  };

  const confirmDeleteRole = async () => {
    if (!deleteTargetRole) return;
    setIsDeleting(true);
    try {
      await deleteRole(deleteTargetRole.id);
      showSuccess('Role Deleted', `Custom role "${deleteTargetRole.name}" removed.`);
      setDeleteTargetRole(null);
      await loadData();
    } catch (err: unknown) {
      showError('Failed to delete role', err instanceof Error ? err.message : 'Error deleting role');
    } finally {
      setIsDeleting(false);
    }
  };

  const confirmDeleteDept = async () => {
    if (!deleteTargetDept) return;
    setIsDeleting(true);
    try {
      await deleteStaffDepartment(deleteTargetDept.id);
      showSuccess('Department Deleted', `Department "${deleteTargetDept.name}" removed.`);
      setDeleteTargetDept(null);
      await loadData();
    } catch (err: unknown) {
      showError('Failed to delete department', err instanceof Error ? err.message : 'Error deleting department');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <>
      <PageMeta title={`${activeTab === 'users' ? 'Users' : activeTab === 'roles' ? 'Roles' : activeTab === 'permissions' ? 'Permissions' : 'User & Role Management'} | Administration`} />
      <main className="space-y-6">

        {/* Top Metric Overview Cards (Shown First) */}
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="flex size-11 items-center justify-center rounded-lg bg-blue-50 text-primary">
                <LuUsers className="size-6" />
              </div>
              <div>
                <p className="text-xs font-medium text-default-500">Total Users</p>
                <h3 className="text-2xl font-bold text-default-900">{metrics.totalUsers}</h3>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="flex size-11 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                <LuUserCheck className="size-6" />
              </div>
              <div>
                <p className="text-xs font-medium text-default-500">Active Users</p>
                <h3 className="text-2xl font-bold text-emerald-700">{metrics.activeUsers}</h3>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="flex size-11 items-center justify-center rounded-lg bg-purple-50 text-purple-600">
                <LuShieldCheck className="size-6" />
              </div>
              <div>
                <p className="text-xs font-medium text-default-500">Defined Roles</p>
                <h3 className="text-2xl font-bold text-purple-700">{metrics.totalRoles}</h3>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="flex size-11 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                <LuHistory className="size-6" />
              </div>
              <div>
                <p className="text-xs font-medium text-default-500">Audit Logs</p>
                <h3 className="text-2xl font-bold text-amber-700">{metrics.totalAudit}</h3>
              </div>
            </div>
          </div>
        </div>


        <div className="flex flex-wrap items-center justify-end gap-2.5">
          {canAddUserOrRole && (
            <div className="flex flex-wrap items-center gap-2.5">
              {activeTab === 'departments' && (
                <Link
                  to={`/administration/departments/create?redirect=${encodeURIComponent('/administration/users-roles/departments')}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3.5 py-2 text-sm font-medium text-default-700 shadow-sm transition hover:bg-default-50"
                >
                  <LuBuilding2 className="size-4 text-primary" />
                  Add Department
                </Link>
              )}
            </div>
          )}
        </div>

        {/* Navigation Tabs (Shown After Stats) */}
        {!moduleTab && <div className="flex border-b border-default-200">
          {canViewUsers && <button
            type="button"
            onClick={() => selectTab('users')}
            className={`flex items-center gap-2 border-b-2 px-5 py-3 text-sm font-semibold transition ${
              activeTab === 'users'
                ? 'border-primary text-primary'
                : 'border-transparent text-default-500 hover:text-default-700'
            }`}
          >
            <LuUsers className="size-4" />
            Users ({users.length})
          </button>}
          {canViewRoles && <button
            type="button"
            onClick={() => selectTab('roles')}
            className={`flex items-center gap-2 border-b-2 px-5 py-3 text-sm font-semibold transition ${
              activeTab === 'roles'
                ? 'border-primary text-primary'
                : 'border-transparent text-default-500 hover:text-default-700'
            }`}
          >
            <LuShieldCheck className="size-4" />
            Roles ({roles.length})
          </button>}
          {canViewPermissions && <button
            type="button"
            onClick={() => selectTab('permissions')}
            className={`flex items-center gap-2 border-b-2 px-5 py-3 text-sm font-semibold transition ${
              activeTab === 'permissions'
                ? 'border-primary text-primary'
                : 'border-transparent text-default-500 hover:text-default-700'
            }`}
          >
            <LuKeyRound className="size-4" />
            Permissions
          </button>}
          <button
            type="button"
            onClick={() => selectTab('departments')}
            className={`flex items-center gap-2 border-b-2 px-5 py-3 text-sm font-semibold transition ${
              activeTab === 'departments'
                ? 'border-primary text-primary'
                : 'border-transparent text-default-500 hover:text-default-700'
            }`}
          >
            <LuBuilding2 className="size-4" />
            Departments ({departments.length})
          </button>
          <button
            type="button"
            onClick={() => selectTab('audit')}
            className={`flex items-center gap-2 border-b-2 px-5 py-3 text-sm font-semibold transition ${
              activeTab === 'audit'
                ? 'border-primary text-primary'
                : 'border-transparent text-default-500 hover:text-default-700'
            }`}
          >
            <LuFileText className="size-4" />
            Audit Logs
          </button>
          <button
            type="button"
            onClick={() => selectTab('login_history')}
            className={`flex items-center gap-2 border-b-2 px-5 py-3 text-sm font-semibold transition ${
              activeTab === 'login_history'
                ? 'border-primary text-primary'
                : 'border-transparent text-default-500 hover:text-default-700'
            }`}
          >
            <LuHistory className="size-4" />
            Login History
          </button>
        </div>}

        {/* TAB 1: SYSTEM USERS */}
        {!hasActiveModuleAccess && (
          <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
            You do not have permission to view this administration module.
          </div>
        )}

        {activeTab === 'users' && canViewUsers && (
          <div className="space-y-6">
            {/* Filter Bar */}
            <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap xl:flex-nowrap items-center justify-between gap-2">
                <div className="flex flex-wrap lg:flex-nowrap items-center gap-2">
                  <div className="relative w-full sm:w-64 shrink-0">
                    <LuSearch className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-default-400" />
                    <input
                      type="text"
                      value={search}
                      onChange={e => {
                        setSearch(e.target.value);
                        usersPagination.setPage(1);
                      }}
                      placeholder="Search by name, email, phone..."
                      className="w-full rounded-lg border border-default-200 bg-default-50/50 py-2 pe-3 ps-9 text-sm text-default-800 outline-none transition focus:border-primary focus:bg-white"
                    />
                  </div>
                  <SearchableSelect
                    value={roleFilter}
                    onChange={e => {
                      setRoleFilter(e.target.value);
                      usersPagination.setPage(1);
                    }}
                    className="rounded-lg border border-default-200 bg-white px-3 py-2 text-sm text-default-700 outline-none focus:border-primary"
                  >
                    <option value="All">All Roles</option>
                    {hierarchicalRoles.map(r => (
                      <option key={r.id} value={r.name}>
                        {'— '.repeat(r.hierarchy_level ?? r.depth)}
                        {r.name}
                      </option>
                    ))}
                  </SearchableSelect>
                  <SearchableSelect
                    value={statusFilter}
                    onChange={e => {
                      setStatusFilter(e.target.value);
                      usersPagination.setPage(1);
                    }}
                    className="rounded-lg border border-default-200 bg-white ps-3 pe-8 py-2 text-sm text-default-700 outline-none focus:border-primary"
                  >
                    <option value="All">All Statuses</option>
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </SearchableSelect>
                </div>
                <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void loadData()}
                    disabled={isLoading}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50 disabled:opacity-50 whitespace-nowrap"
                  >
                    <LuRefreshCw className={`size-4 ${isLoading ? 'animate-spin' : ''}`} />
                    Refresh
                  </button>
                  {canAddUsers && (
                    <Link
                      to="/administration/users/create"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-primary/90 whitespace-nowrap"
                    >
                      <LuPlus className="size-4" />
                      Add User
                    </Link>
                  )}
                </div>
              </div>
            </div>

            {/* Inline Password Reset Panel (No Popup Modal) */}
            {isResetModalOpen && resetTargetUser && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-5 shadow-sm">
                <div className="flex items-center justify-between mb-3 border-b border-amber-200/80 pb-3">
                  <h3 className="font-semibold text-default-900 flex items-center gap-2 text-sm">
                    <LuKeyRound className="size-4 text-amber-600" />
                    Reset Password for {resetTargetUser.name} ({resetTargetUser.email})
                  </h3>
                  <button
                    type="button"
                    onClick={() => setIsResetModalOpen(false)}
                    className="rounded-lg p-1 text-default-400 hover:bg-default-100 hover:text-default-700"
                  >
                    <LuX className="size-4" />
                  </button>
                </div>
                <form onSubmit={handleResetPassword} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-default-700 mb-1">New Password *</label>
                      <input
                        type="password"
                        minLength={6}
                        maxLength={72}
                        required
                        value={newPassword}
                        onChange={e => setNewPassword(e.target.value)}
                        placeholder="Minimum 6 characters"
                        className="w-full rounded-lg border border-default-200 bg-white px-3 py-2 text-xs text-default-800 outline-none focus:border-primary"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-default-700 mb-1">Confirm Password *</label>
                      <input
                        type="password"
                        minLength={6}
                        maxLength={72}
                        required
                        value={confirmPassword}
                        onChange={e => setConfirmPassword(e.target.value)}
                        placeholder="Repeat new password"
                        className="w-full rounded-lg border border-default-200 bg-white px-3 py-2 text-xs text-default-800 outline-none focus:border-primary"
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2.5">
                    <button
                      type="button"
                      onClick={() => setIsResetModalOpen(false)}
                      className="rounded-lg border border-default-200 bg-white px-4 py-1.5 text-xs font-medium text-default-700 hover:bg-default-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmittingReset}
                      className="rounded-lg bg-primary px-4 py-1.5 text-xs font-medium text-white shadow-sm hover:bg-primary/90 disabled:opacity-50"
                    >
                      {isSubmittingReset ? 'Updating...' : 'Set New Password'}
                    </button>
                  </div>
                </form>
              </div>
            )}

            {/* Users Table */}
            <div className="rounded-xl border border-default-200 bg-white shadow-sm overflow-hidden">
              {isLoading ? (
                <div className="py-16 text-center text-sm text-default-500">Loading system users...</div>
              ) : filteredUsers.length === 0 ? (
                <div className="py-16 text-center">
                  <LuUsers className="mx-auto size-12 text-default-300" />
                  <h3 className="mt-3 text-base font-semibold text-default-800">No users found</h3>
                  <p className="mt-1 text-sm text-default-500">Try adjusting your search filters or add a new user.</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-start text-sm">
                    <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                      <tr>
                        <th className="px-4 py-3.5 text-start">User & Designation</th>
                        <th className="px-4 py-3.5 text-start">Role</th>
                        <th className="px-4 py-3.5 text-start">Branch Scope</th>
                        <th className="px-4 py-3.5 text-center">Status</th>
                        <th className="px-4 py-3.5 text-center">Last Login</th>
                        <th className="px-4 py-3.5 text-end">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-default-100 text-sm text-default-800">
                      {usersPagination.pageItems.map(user => {
                        const isMainSuper =
                          user.role_name?.toLowerCase().includes('super admin') ||
                          user.role_name?.toLowerCase().includes('owner');
                        return (
                          <tr key={user.id} className="hover:bg-default-50/60 transition">
                            <td className="px-4 py-3.5">
                              <div className="flex items-center gap-3">
                                <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-blue-100 text-default-800 font-semibold text-xs">
                                  {user.name.slice(0, 2).toUpperCase()}
                                </div>
                                <div>
                                  <div className="font-semibold text-default-900">{user.name}</div>
                                  <span className="text-[13px] text-default-500">{user.designation || 'Staff Member'}</span>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3.5 text-sm">
                              <span className="inline-flex items-center rounded-full bg-purple-50 px-2.5 py-0.5 font-semibold text-default-700">
                                {user.role_name}
                              </span>
                              {(user.role_parent_name || user.reporting_to_name) && (
                                <div className="mt-1 text-[13px] text-default-500">
                                  {user.reporting_to_name
                                    ? `Reports to: ${user.reporting_to_name}`
                                    : `Under Role: ${user.role_parent_name}`}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3.5 text-sm">
                              {user.branch_access_scope === 'all' ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-default-800 font-medium">
                                  <LuBuilding2 className="size-3" /> All Branches
                                </span>
                              ) : (
                                <div>
                                  <span className="font-medium text-default-800">
                                    {user.assigned_branches && user.assigned_branches.length > 0
                                      ? user.assigned_branches.map(b => b.name).join(', ')
                                      : 'Assigned Centers'}
                                  </span>
                                </div>
                              )}
                              {user.batch_access_scope === 'assigned_batches' && (
                                <div className="mt-1">
                                  {user.assigned_batches && user.assigned_batches.length > 0 ? (
                                    <span
                                      className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-700 font-medium"
                                      title={user.assigned_batches.map(b => `${b.name} (${b.course_name || 'Course'})`).join(', ')}
                                    >
                                      <LuLayers className="size-3" />
                                      {user.assigned_batches.length} {user.assigned_batches.length === 1 ? 'Batch' : 'Batches'}
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 text-xs text-amber-600">
                                      <LuLayers className="size-3" /> No batches assigned
                                    </span>
                                  )}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3.5 text-center">
                              <button
                                type="button"
                                disabled={isMainSuper}
                                onClick={() => handleToggleStatus(user)}
                                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium cursor-pointer transition ${
                                  user.status === 'active' || user.is_active
                                    ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                    : 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                                } ${isMainSuper ? 'cursor-default opacity-80' : ''}`}
                                title={isMainSuper ? 'Super Admin cannot be deactivated' : 'Click to toggle status'}
                              >
                                {user.status === 'active' || user.is_active ? (
                                  <>
                                    <LuCircleCheck className="size-3" /> Active
                                  </>
                                ) : (
                                  <>
                                    <LuCircleX className="size-3" /> Inactive
                                  </>
                                )}
                              </button>
                            </td>
                            <td className="px-4 py-3.5 text-center text-sm text-default-500">
                              {user.last_login_at ? new Date(user.last_login_at).toLocaleString() : 'Never'}
                            </td>
                            <td className="px-4 py-3.5 text-end">
                              <div className="flex items-center justify-end gap-1.5">
                                <Link
                                  to={`/administration/users/view/${user.id}`}
                                  className="inline-flex size-8 items-center justify-center rounded-lg border border-blue-200 bg-blue-50 text-primary transition hover:bg-primary hover:text-white"
                                  title="View User Profile"
                                >
                                  <LuEye className="size-4" />
                                </Link>
                                <button
                                  type="button"
                                  onClick={() => void handleOpenUserIdCard(user)}
                                  disabled={loadingIdCardUserId === user.id}
                                  className="rounded p-1 text-indigo-600 hover:bg-indigo-50 disabled:opacity-50"
                                  title="View Identity Card"
                                >
                                  <LuIdCard className="size-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setQrTargetUser(user)}
                                  className="rounded p-1 text-emerald-600 hover:bg-emerald-50"
                                  title="View Attendance QR Code"
                                >
                                  <LuQrCode className="size-4" />
                                </button>
                                {canEditUsers && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => openResetPasswordModal(user)}
                                      className="rounded p-1 text-default-500 hover:bg-amber-50 hover:text-amber-600"
                                      title="Reset Password"
                                    >
                                      <LuKeyRound className="size-4" />
                                    </button>
                                    <Link
                                      to={`/administration/users/edit/${user.id}`}
                                      className="inline-flex size-8 items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-amber-600 transition hover:bg-amber-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                                      title="Edit User Profile"
                                    >
                                  <LuPencil className="size-4" />
                                </Link>
                                  </>
                                )}
                                {canDeleteUsers && !isMainSuper && (
                                  <button
                                    type="button"
                                    onClick={() => setDeleteTargetUser(user)}
                                    className="inline-flex size-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                                    title="Delete User"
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
              <Pagination
                currentPage={usersPagination.currentPage}
                pageSize={usersPagination.pageSize}
                totalItems={usersPagination.totalItems}
                onPageChange={usersPagination.setPage}
              />
            </div>
          </div>
        )}

        {/* TAB 2: ROLES & PERMISSIONS */}
        {activeTab === 'roles' && canViewRoles && (
          <div className="space-y-5">
            <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative w-full sm:w-80 shrink-0">
                    <LuSearch className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-default-400" />
                    <input
                      type="text"
                      value={roleSearch}
                      onChange={e => {
                        setRoleSearch(e.target.value);
                        rolesPagination.setPage(1);
                      }}
                      placeholder="Search roles by name or description..."
                      className="w-full rounded-lg border border-default-200 py-2 pe-3 ps-9 text-sm text-default-800 placeholder-default-400 outline-none focus:border-primary"
                    />
                  </div>
                  <SearchableSelect
                    value={roleTypeFilter}
                    onChange={e => {
                      setRoleTypeFilter(e.target.value as 'all' | 'system' | 'custom');
                      rolesPagination.setPage(1);
                    }}
                    className="rounded-lg border border-default-200 bg-white px-3 py-2 text-sm text-default-700 outline-none focus:border-primary"
                  >
                    <option value="all">All Role Types</option>
                    <option value="system">Default Roles</option>
                    <option value="custom">Custom Roles</option>
                  </SearchableSelect>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => void loadData()}
                    disabled={isLoading}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3.5 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50 disabled:opacity-50 whitespace-nowrap"
                  >
                    <LuRefreshCw className={`size-4 ${isLoading ? 'animate-spin' : ''}`} />
                    Refresh
                  </button>
                  {canAddRoles && (
                    <Link
                      to="/administration/roles/create"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-primary/90 whitespace-nowrap"
                    >
                      <LuPlus className="size-4" />
                      Create Role
                    </Link>
                  )}
                </div>
              </div>
            </div>

            <div className="overflow-hidden rounded-xl border border-default-200 bg-white shadow-sm">
              {isLoading ? (
                <div className="py-16 text-center text-sm text-default-500">Loading roles...</div>
              ) : visibleRoles.length === 0 ? (
                <div className="py-16 text-center">
                  <LuShieldCheck className="mx-auto size-10 text-default-300" />
                  <h3 className="mt-3 text-base font-semibold text-default-800">No roles found</h3>
                  <p className="mt-1 text-sm text-default-500">Try adjusting your search filters or create a custom role.</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-start text-sm">
                    <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                      <tr>
                        <th className="px-4 py-3.5 text-start">Role &amp; Description</th>
                        <th className="px-4 py-3.5 text-center">Type</th>
                        <th className="px-4 py-3.5 text-start">Hierarchy Level</th>
                        <th className="px-4 py-3.5 text-center">Users</th>
                        <th className="px-4 py-3.5 text-end">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-default-100 text-sm text-default-800">
                      {rolesPagination.pageItems.map((role, idx) => {
                        const hasChildren = role.children.length > 0;
                        const isCollapsed = Boolean(collapsedRoleIds[role.id]);
                        const level = role.hierarchy_level ?? role.depth;
                        const avatarTones = [
                          'bg-primary/15 text-primary',
                          'bg-sky-100 text-sky-700',
                          'bg-emerald-100 text-emerald-700',
                          'bg-purple-100 text-purple-700',
                          'bg-amber-100 text-amber-700',
                          'bg-rose-100 text-rose-700',
                        ];
                        const avatarTone = avatarTones[idx % avatarTones.length];
                        return (
                          <tr key={role.id} className="transition hover:bg-default-50/60">
                            <td className="px-4 py-3.5">
                              <div
                                className="flex items-center gap-3"
                                style={{ paddingLeft: `${level * 24}px` }}
                              >
                                <div className="flex w-6 shrink-0 items-center justify-center">
                                  {hasChildren ? (
                                    <button
                                      type="button"
                                      onClick={() => toggleRoleCollapse(role.id)}
                                      className="inline-flex size-6 items-center justify-center rounded-full border border-default-200 bg-white text-default-600 shadow-2xs transition hover:bg-default-50"
                                      title={isCollapsed ? 'Expand sub-roles' : 'Collapse sub-roles'}
                                    >
                                      {isCollapsed ? <LuChevronRight className="size-3.5" /> : <LuChevronDown className="size-3.5" />}
                                    </button>
                                  ) : level > 0 ? (
                                    <span className="inline-flex size-5 items-center justify-center rounded-bl-md border-b-2 border-l-2 border-default-200 -mt-2" />
                                  ) : null}
                                </div>
                                <span className={`flex size-9 shrink-0 items-center justify-center rounded-full ${avatarTone}`}>
                                  {level === 0 ? <LuShieldCheck className="size-4" /> : <LuUsers className="size-4" />}
                                </span>
                                <div className="min-w-0">
                                  <p className="font-semibold text-default-900">{role.name}</p>
                                  <p className="text-[13px] text-default-500">
                                    {role.description || 'Access permissions across system modules.'}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3.5 text-center">
                              <span
                                className={`inline-flex items-center rounded-full px-3 py-0.5 text-xs font-medium ${
                                  role.is_system ? 'bg-purple-50 text-purple-700' : 'bg-sky-50 text-sky-700'
                                }`}
                              >
                                {role.is_system ? 'Default' : 'Custom'}
                              </span>
                            </td>
                            <td className="px-4 py-3.5">
                              <div className="flex items-center gap-1.5 font-medium text-default-800">
                                {level === 0 ? (
                                  <LuAward className="size-4 text-primary" />
                                ) : (
                                  <LuGitBranch className="size-4 text-sky-600" />
                                )}
                                <span>Level {level}</span>
                              </div>
                              {role.parent_role_name && (
                                <p className="text-[13px] text-default-500">Under: {role.parent_role_name}</p>
                              )}
                            </td>
                            <td className="px-4 py-3.5 text-center">
                              <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
                                <LuUsers className="size-3.5" />
                                {role.user_count || 0}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 text-end">
                              <div className="flex items-center justify-end gap-1.5">
                                {canAddRoles && (
                                  <Link
                                    to={`/administration/roles/create?parent_role_id=${role.id}`}
                                    className="inline-flex size-8 items-center justify-center rounded-lg border border-primary/30 bg-primary/10 text-primary transition hover:bg-primary hover:text-white"
                                    title="Add Sub-Role"
                                  >
                                    <LuPlus className="size-4" />
                                  </Link>
                                )}
                                {canEditRoles && role.can_manage !== false && (
                                  <Link
                                    to={`/administration/roles/edit/${role.id}`}
                                    className="inline-flex size-8 items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-amber-600 transition hover:bg-amber-500 hover:text-white"
                                    title="Edit Role"
                                  >
                                    <LuPencil className="size-4" />
                                  </Link>
                                )}
                                {canDeleteRoles && !role.is_system && (role.user_count || 0) === 0 && role.can_manage !== false && (
                                  <button
                                    type="button"
                                    onClick={() => setDeleteTargetRole(role)}
                                    className="inline-flex size-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-600 hover:text-white"
                                    title="Delete Role"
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
              <Pagination
                currentPage={rolesPagination.currentPage}
                pageSize={rolesPagination.pageSize}
                totalItems={rolesPagination.totalItems}
                onPageChange={rolesPagination.setPage}
              />
            </div>
          </div>
        )}

        {activeTab === 'permissions' && canViewPermissions && (
          <section className="space-y-4">
            <div>
              <h3 className="font-semibold text-default-900 text-sm">Role Permissions</h3>
              <p className="text-[13px] text-default-500">
                Choose a role to configure its module access. Permissions remain assigned to individual roles.
              </p>
            </div>
            <div className="overflow-x-auto rounded-xl border border-default-200 bg-white">
              <table className="w-full text-start text-sm">
                <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                  <tr>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Parent Role</th>
                    <th className="px-4 py-3">Assigned Users</th>
                    <th className="px-4 py-3">Configured Permissions</th>
                    <th className="px-4 py-3">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-default-100 text-sm text-default-800">
                  {hierarchicalRoles.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-10 text-center text-sm text-default-500">
                        No roles are available to configure.
                      </td>
                    </tr>
                  ) : hierarchicalRoles.map(role => (
                    <tr key={role.id}>
                      <td className="px-4 py-3 font-medium text-default-900">
                        {'— '.repeat(role.depth)}{role.name}
                      </td>
                      <td className="px-4 py-3 text-default-600">{role.parent_role_name || 'Top-level role'}</td>
                      <td className="px-4 py-3 text-default-600">{role.user_count || 0}</td>
                      <td className="px-4 py-3 text-default-600">{role.permissions?.length || 0} modules</td>
                      <td className="px-4 py-3">
                        {canEditPermissions && role.can_manage !== false ? (
                          <Link
                            to={`/administration/permissions?roleId=${role.id}`}
                            className="font-medium text-primary hover:text-default-800"
                          >
                            Manage Permissions
                          </Link>
                        ) : (
                          <span className="text-xs text-default-400">Role edit access required</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* TAB 4: AUDIT LOGS */}
        {activeTab === 'audit' && (
          <div className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="font-semibold text-default-900 text-sm">System Audit Trail</h3>
                <p className="text-[13px] text-default-500">
                  Real-time history of admissions, students, payments, roles, courses, subjects, batches, and more.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void fetchFilteredAuditLogs()}
                disabled={isLoadingAudit}
                className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3.5 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50 disabled:opacity-50 whitespace-nowrap"
              >
                {isLoadingAudit ? 'Refreshing...' : 'Refresh Logs'}
              </button>
            </div>

            {/* Module Tabs */}
            <div className="flex flex-wrap gap-1.5 rounded-xl border border-default-200 bg-default-50/70 p-2">
              {AUDIT_MODULE_OPTIONS.map(mod => {
                const isSelected = auditModuleFilter === mod.key;
                return (
                  <button
                    key={mod.key}
                    type="button"
                    onClick={() => handleAuditModuleChange(mod.key)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                      isSelected
                        ? 'bg-primary text-white shadow-sm'
                        : 'bg-white text-default-700 border border-default-200 hover:bg-default-100'
                    }`}
                  >
                    {mod.label}
                  </button>
                );
              })}
            </div>

            {/* Module Dropdown, Action Dropdown & Search */}
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <div className="flex items-center gap-2">
                <label htmlFor="audit-module-select" className="text-xs font-medium text-default-600 shrink-0">
                  Module:
                </label>
                <SearchableSelect
                  id="audit-module-select"
                  value={auditModuleFilter}
                  onChange={e => handleAuditModuleChange(e.target.value)}
                  className="h-9 rounded-lg border border-default-200 bg-white pl-3 pr-8 text-xs font-medium text-default-800 focus:border-primary focus:outline-none"
                >
                  {AUDIT_MODULE_OPTIONS.map(mod => (
                    <option key={mod.key} value={mod.key}>
                      {mod.label}
                    </option>
                  ))}
                </SearchableSelect>
              </div>

              <div className="flex items-center gap-2">
                <label htmlFor="audit-action-select" className="text-xs font-medium text-default-600 shrink-0">
                  Action:
                </label>
                <SearchableSelect
                  id="audit-action-select"
                  value={auditActionFilter}
                  onChange={e => {
                    const nextAction = e.target.value;
                    setAuditActionFilter(nextAction);
                    void fetchFilteredAuditLogs(auditModuleFilter, nextAction, auditSearch);
                  }}
                  className="h-9 rounded-lg border border-default-200 bg-white pl-3 pr-8 text-xs font-medium text-default-800 focus:border-primary focus:outline-none"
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

              <div className="flex flex-1 items-center gap-2">
                <input
                  type="text"
                  value={auditSearch}
                  onChange={e => setAuditSearch(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void fetchFilteredAuditLogs(auditModuleFilter, auditActionFilter, auditSearch);
                    }
                  }}
                  placeholder="Search user, details, or module..."
                  className="h-9 w-full rounded-lg border border-default-200 bg-white px-3 text-xs text-default-800 focus:border-primary focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => void fetchFilteredAuditLogs(auditModuleFilter, auditActionFilter, auditSearch)}
                  className="h-9 shrink-0 rounded-lg bg-default-900 px-3 text-xs font-medium text-white hover:bg-default-800"
                >
                  Search
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-default-200 bg-white shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-start text-sm">
                  <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                    <tr>
                      <th className="px-4 py-3.5 text-start">Timestamp</th>
                      <th className="px-4 py-3.5 text-start">User</th>
                      <th className="px-4 py-3.5 text-start">Module</th>
                      <th className="px-4 py-3.5 text-center">Action</th>
                      <th className="px-4 py-3.5 text-start">Transaction Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-default-100 text-sm text-default-800">
                    {auditLogs.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-10 text-center text-sm text-default-500">
                          {isLoadingAudit
                            ? 'Loading audit history...'
                            : 'No audit history found for the selected module and filters.'}
                        </td>
                      </tr>
                    ) : (
                      auditLogs.map(log => (
                        <tr key={log.id} className="hover:bg-default-50/50">
                          <td className="px-4 py-3 text-sm text-default-500 ">
                            {new Date(log.created_at).toLocaleString()}
                          </td>
                          <td className="px-4 py-3 font-semibold text-default-900 text-sm">{log.user_name || 'System'}</td>
                          <td className="px-4 py-3 text-sm">
                            <span className="rounded bg-default-100 px-2 py-0.5 text-default-700 ">
                              {log.module.replace(/_/g, ' ')}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-center">
                            <span
                              className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold uppercase ${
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
            </div>
          </div>
        )}

        {/* TAB 4: LOGIN HISTORY */}
        {activeTab === 'login_history' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-semibold text-default-900 text-sm">User Authentication & Login History</h3>
                <p className="text-[13px] text-default-500">Security login session records with device and IP tracking.</p>
              </div>
            </div>

            <div className="rounded-xl border border-default-200 bg-white shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-start text-sm">
                  <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                    <tr>
                      <th className="px-4 py-3.5 text-start">Login Time</th>
                      <th className="px-4 py-3.5 text-start">Log Out Time</th>
                      <th className="px-4 py-3.5 text-start">User</th>
                      <th className="px-4 py-3.5 text-start">Email</th>
                      <th className="px-4 py-3.5 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-default-100 text-sm text-default-800">
                    {loginHistory.map(entry => (
                      <tr key={entry.id} className="hover:bg-default-50/50">
                        <td className="px-4 py-3 text-sm text-default-500 whitespace-nowrap">
                          {new Date(entry.login_time).toLocaleString()}
                        </td>
                        <td className="px-4 py-3 text-sm text-default-500 whitespace-nowrap">
                          {entry.logout_time ? new Date(entry.logout_time).toLocaleString() : '—'}
                        </td>
                        <td className="px-4 py-3 font-semibold text-default-900 text-sm">{entry.user_name || 'Staff'}</td>
                        <td className="px-4 py-3 text-sm text-default-700">{entry.user_email}</td>
                        <td className="px-4 py-3 text-center">
                          <span
                            className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium capitalize ${
                              entry.status === 'success'
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-rose-50 text-rose-700'
                            }`}
                          >
                            {entry.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB: DEPARTMENTS */}
        {activeTab === 'departments' && (
          <div className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="font-semibold text-default-900 text-sm">Institute Departments</h3>
                <p className="text-[13px] text-default-500">
                  Manage common departments for your institute (e.g. IT Department, HR Department, Accounts Department).
                </p>
              </div>
              {canAddUserOrRole && (
                <Link
                  to={`/administration/departments/create?redirect=${encodeURIComponent('/administration/users-roles/departments')}`}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-primary/90"
                >
                  <LuPlus className="size-4" />
                  Add Department
                </Link>
              )}
            </div>

            <div className="rounded-xl border border-default-200 bg-white shadow-sm overflow-hidden">
              {departments.length === 0 ? (
                <div className="py-16 text-center">
                  <LuBuilding2 className="mx-auto size-12 text-default-300" />
                  <h3 className="mt-3 text-base font-semibold text-default-800">No departments added yet</h3>
                  <p className="mt-1 text-sm text-default-500">
                    Create institute departments so they appear dynamically in User &amp; Staff forms.
                  </p>
                  {canAddUserOrRole && (
                    <Link
                      to={`/administration/departments/create?redirect=${encodeURIComponent('/administration/users-roles/departments')}`}
                      className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-white hover:bg-primary/90"
                    >
                      <LuPlus className="size-4" />
                      Add First Department
                    </Link>
                  )}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-start text-sm">
                    <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                      <tr>
                        <th className="px-4 py-3.5 text-start">Department Name</th>
                        <th className="px-4 py-3.5 text-start">Description</th>
                        <th className="px-4 py-3.5 text-start">Staff Count</th>
                        <th className="px-4 py-3.5 text-start">Status</th>
                        <th className="px-4 py-3.5 text-end">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-default-100 text-sm text-default-800">
                      {departments.map(dept => (
                        <tr key={dept.id} className="hover:bg-default-50/50">
                          <td className="px-4 py-3.5 font-semibold text-default-900">{dept.name}</td>
                          <td className="px-4 py-3.5 text-default-600 max-w-sm truncate">
                            {dept.description || '—'}
                          </td>
                          <td className="px-4 py-3.5 font-semibold text-default-800">{dept.staff_count ?? 0}</td>
                          <td className="px-4 py-3.5">
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${
                                dept.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-default-100 text-default-600'
                              }`}
                            >
                              {dept.is_active ? 'Active' : 'Inactive'}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 text-end">
                            <div className="inline-flex items-center gap-1.5">
                              {canEditUserOrRole && (
                                <Link
                                  to={`/administration/departments/edit/${dept.id}?redirect=${encodeURIComponent('/administration/users-roles/departments')}`}
                                  className="inline-flex size-8 items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-amber-600 transition hover:bg-amber-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                                  title="Edit Department"
                                >
                                  <LuPencil className="size-4" />
                                </Link>
                              )}
                              {canDeleteUserOrRole && (
                                <button
                                  type="button"
                                  onClick={() => setDeleteTargetDept(dept)}
                                  className="inline-flex size-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                                  title="Delete Department"
                                >
                                  <LuTrash2 className="size-4" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* DELETE CONFIRMATION MODALS */}
        <DeleteConfirmModal
          isOpen={Boolean(deleteTargetUser)}
          onClose={() => setDeleteTargetUser(null)}
          onConfirm={confirmDeleteUser}
          title="Delete User Account?"
          description={
            deleteTargetUser
              ? `Are you certain you want to remove user "${deleteTargetUser.name}" (${deleteTargetUser.email})?`
              : 'Are you certain you want to delete this user?'
          }
          isLoading={isDeleting}
        />

        <DeleteConfirmModal
          isOpen={Boolean(deleteTargetRole)}
          onClose={() => setDeleteTargetRole(null)}
          onConfirm={confirmDeleteRole}
          title="Delete Custom Role?"
          description={
            deleteTargetRole
              ? `Are you certain you want to delete role "${deleteTargetRole.name}"?`
              : 'Are you certain you want to delete this role?'
          }
          isLoading={isDeleting}
        />

        <DeleteConfirmModal
          isOpen={Boolean(deleteTargetDept)}
          onClose={() => setDeleteTargetDept(null)}
          onConfirm={confirmDeleteDept}
          title="Delete Department?"
          description={
            deleteTargetDept
              ? `Are you certain you want to delete department "${deleteTargetDept.name}"?`
              : 'Are you certain you want to delete this department?'
          }
          isLoading={isDeleting}
        />

        {qrTargetUser && (
          <StaffUserQrModal
            title={qrTargetUser.name}
            subtitle={`${qrTargetUser.role_name}${qrTargetUser.designation ? ` · ${qrTargetUser.designation}` : ''}`}
            initialToken={qrTargetUser.attendance_qr_token}
            fetchToken={() => getUserAttendanceCardQrToken(qrTargetUser.id)}
            onClose={() => setQrTargetUser(null)}
          />
        )}

        {idCardTargetStaff && (
          <StaffIdCardModal
            staff={idCardTargetStaff}
            instituteName={systemPayload?.institute_profile?.name}
            instituteAddress={(systemPayload?.institute_profile?.settings?.address as string | undefined) ?? null}
            institutePhone={systemPayload?.institute_profile?.phone}
            systemSettings={systemPayload?.settings}
            onClose={() => setIdCardTargetStaff(null)}
          />
        )}
      </main>
    </>
  );
};

export default UserRoleManagement;
