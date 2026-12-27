import { create } from 'zustand';
import { API } from '@/config';
import type {
  AuditLogItem,
  HierarchicalRoleItem,
  LoginHistoryItem,
  RoleItem,
  RoleTreeNode,
  UpdateUserPayload,
  UserItem,
  UserRoleStoreState,
} from '@/interfaces/userRoleInterface';

type ApiResponse<T> = {
  success: boolean;
  data: T;
  message?: string;
};

/**
 * Builds a parent-to-child role tree and depth-first flattened list so dropdowns
 * display child roles immediately underneath their parent role.
 */
export const buildRoleHierarchy = (
  roles: RoleItem[],
  options?: { branchesWithChildrenFirst?: boolean },
): { tree: RoleTreeNode[]; flat: HierarchicalRoleItem[] } => {
  const roleIds = new Set(roles.map((r) => r.id));
  const byParent = new Map<string, RoleItem[]>();

  const compareSiblings = (a: RoleItem, b: RoleItem) => {
    if (Boolean(a.is_system) !== Boolean(b.is_system)) {
      return a.is_system ? -1 : 1;
    }
    return (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' });
  };

  for (const r of roles) {
    const parentKey = r.parent_role_id && roleIds.has(r.parent_role_id) ? r.parent_role_id : '__root__';
    const list = byParent.get(parentKey) || [];
    list.push(r);
    byParent.set(parentKey, list);
  }

  for (const list of byParent.values()) {
    list.sort(compareSiblings);
  }

  const buildNodes = (parentKey: string, depth: number, visited: Set<string>): RoleTreeNode[] => {
    const children = byParent.get(parentKey) || [];
    const nodes: RoleTreeNode[] = [];
    for (const child of children) {
      if (visited.has(child.id)) continue;
      visited.add(child.id);
      nodes.push({
        ...child,
        depth,
        children: buildNodes(child.id, depth + 1, visited),
      });
    }
    return nodes;
  };

  const visited = new Set<string>();
  const tree = buildNodes('__root__', 0, visited);

  for (const r of roles) {
    if (!visited.has(r.id)) {
      visited.add(r.id);
      tree.push({
        ...r,
        depth: 0,
        children: buildNodes(r.id, 1, visited),
      });
    }
  }

  if (options?.branchesWithChildrenFirst) {
    tree.sort((a, b) => {
      if (a.children.length > 0 && b.children.length === 0) return -1;
      if (a.children.length === 0 && b.children.length > 0) return 1;
      return compareSiblings(a, b);
    });
  }

  const flat: HierarchicalRoleItem[] = [];
  const flatten = (nodes: RoleTreeNode[]) => {
    for (const node of nodes) {
      flat.push(node);
      flatten(node.children);
    }
  };
  flatten(tree);

  return { tree, flat };
};

export const useUserRoleStore = create<UserRoleStoreState>(() => ({
  users: [],
  roles: [],
  loading: false,
  saving: false,
  error: null,
}));

export const getUsers = async (params?: { branch_id?: string; for_dropdown?: boolean }): Promise<UserItem[]> => {
  useUserRoleStore.setState({ loading: true, error: null });
  try {
    const res = await API.get<ApiResponse<UserItem[]>>('/users-roles/users', { params });
    useUserRoleStore.setState({ users: res.data.data || [] });
    return res.data.data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch users';
    useUserRoleStore.setState({ error: message });
    throw err;
  } finally {
    useUserRoleStore.setState({ loading: false });
  }
};

export const createUser = async (data: Partial<UserItem> & { password?: string }): Promise<UserItem> => {
  useUserRoleStore.setState({ saving: true, error: null });
  try {
    const res = await API.post<ApiResponse<UserItem>>('/users-roles/users', data);
    return res.data.data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to create user';
    useUserRoleStore.setState({ error: message });
    throw err;
  } finally {
    useUserRoleStore.setState({ saving: false });
  }
};

export const updateUser = async (id: string, data: UpdateUserPayload): Promise<UserItem> => {
  useUserRoleStore.setState({ saving: true, error: null });
  try {
    const res = await API.put<ApiResponse<UserItem>>(`/users-roles/users/${id}`, data);
    return res.data.data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to update user';
    useUserRoleStore.setState({ error: message });
    throw err;
  } finally {
    useUserRoleStore.setState({ saving: false });
  }
};

export const toggleUserStatus = async (id: string): Promise<{ status: string; is_active: boolean }> => {
  useUserRoleStore.setState({ saving: true, error: null });
  try {
    const res = await API.patch<ApiResponse<{ status: string; is_active: boolean }>>(`/users-roles/users/${id}/status`);
    return res.data.data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to toggle user status';
    useUserRoleStore.setState({ error: message });
    throw err;
  } finally {
    useUserRoleStore.setState({ saving: false });
  }
};

export const resetUserPassword = async (
  id: string,
  new_password: string,
): Promise<{ success: boolean; message: string }> => {
  useUserRoleStore.setState({ saving: true, error: null });
  try {
    const res = await API.post<ApiResponse<null>>(`/users-roles/users/${id}/reset-password`, { new_password });
    return { success: res.data.success, message: res.data.message || '' };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to reset password';
    useUserRoleStore.setState({ error: message });
    throw err;
  } finally {
    useUserRoleStore.setState({ saving: false });
  }
};

export const deleteUser = async (id: string): Promise<{ success: boolean; message: string }> => {
  useUserRoleStore.setState({ saving: true, error: null });
  try {
    const res = await API.delete<ApiResponse<null>>(`/users-roles/users/${id}`);
    return { success: res.data.success, message: res.data.message || '' };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to delete user';
    useUserRoleStore.setState({ error: message });
    throw err;
  } finally {
    useUserRoleStore.setState({ saving: false });
  }
};

export const getRoles = async (): Promise<RoleItem[]> => {
  useUserRoleStore.setState({ loading: true, error: null });
  try {
    const res = await API.get<ApiResponse<RoleItem[]>>('/users-roles/roles');
    useUserRoleStore.setState({ roles: res.data.data || [] });
    return res.data.data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch roles';
    useUserRoleStore.setState({ error: message });
    throw err;
  } finally {
    useUserRoleStore.setState({ loading: false });
  }
};

export const createRole = async (data: {
  name: string;
  description?: string;
  parent_role_id?: string | null;
  permissions: Record<string, { can_view: boolean; can_add: boolean; can_edit: boolean; can_delete: boolean }>;
}): Promise<RoleItem> => {
  useUserRoleStore.setState({ saving: true, error: null });
  try {
    const res = await API.post<ApiResponse<RoleItem>>('/users-roles/roles', data);
    return res.data.data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to create role';
    useUserRoleStore.setState({ error: message });
    throw err;
  } finally {
    useUserRoleStore.setState({ saving: false });
  }
};

export const updateRole = async (
  id: string,
  data: {
    name: string;
    description?: string;
    parent_role_id?: string | null;
    permissions: Record<string, { can_view: boolean; can_add: boolean; can_edit: boolean; can_delete: boolean }>;
  },
): Promise<{ success: boolean; message: string }> => {
  useUserRoleStore.setState({ saving: true, error: null });
  try {
    const res = await API.put<ApiResponse<null>>(`/users-roles/roles/${id}`, data);
    return { success: res.data.success, message: res.data.message || '' };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to update role';
    useUserRoleStore.setState({ error: message });
    throw err;
  } finally {
    useUserRoleStore.setState({ saving: false });
  }
};

export const deleteRole = async (id: string): Promise<{ success: boolean; message: string }> => {
  useUserRoleStore.setState({ saving: true, error: null });
  try {
    const res = await API.delete<ApiResponse<null>>(`/users-roles/roles/${id}`);
    return { success: res.data.success, message: res.data.message || '' };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to delete role';
    useUserRoleStore.setState({ error: message });
    throw err;
  } finally {
    useUserRoleStore.setState({ saving: false });
  }
};

export const getAuditLogs = async (params?: {
  module?: string;
  action?: string;
  search?: string;
  limit?: number;
}): Promise<AuditLogItem[]> => {
  useUserRoleStore.setState({ loading: true, error: null });
  try {
    const res = await API.get<ApiResponse<AuditLogItem[]>>('/users-roles/audit-logs', { params });
    return res.data.data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch audit logs';
    useUserRoleStore.setState({ error: message });
    throw err;
  } finally {
    useUserRoleStore.setState({ loading: false });
  }
};

export const getLoginHistory = async (): Promise<LoginHistoryItem[]> => {
  useUserRoleStore.setState({ loading: true, error: null });
  try {
    const res = await API.get<ApiResponse<LoginHistoryItem[]>>('/users-roles/login-history');
    return res.data.data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch login history';
    useUserRoleStore.setState({ error: message });
    throw err;
  } finally {
    useUserRoleStore.setState({ loading: false });
  }
};

export const deleteAuditLogs = async (payload: {
  ids?: string[];
  module?: string;
  clear_all?: boolean;
}): Promise<{ success: boolean; deleted_count?: number; message?: string }> => {
  useUserRoleStore.setState({ saving: true, error: null });
  try {
    const res = await API.delete<{ success: boolean; deleted_count?: number; message?: string }>(
      '/users-roles/audit-logs',
      { data: payload },
    );
    return res.data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to delete audit logs';
    useUserRoleStore.setState({ error: message });
    throw err;
  } finally {
    useUserRoleStore.setState({ saving: false });
  }
};

export const deleteLoginHistory = async (payload: {
  ids?: string[];
  clear_all?: boolean;
}): Promise<{ success: boolean; deleted_count?: number; message?: string }> => {
  useUserRoleStore.setState({ saving: true, error: null });
  try {
    const res = await API.delete<{ success: boolean; deleted_count?: number; message?: string }>(
      '/users-roles/login-history',
      { data: payload },
    );
    return res.data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to delete login history';
    useUserRoleStore.setState({ error: message });
    throw err;
  } finally {
    useUserRoleStore.setState({ saving: false });
  }
};
