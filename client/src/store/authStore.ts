import { create } from 'zustand';
import { API } from '@/config/axios.config';

interface AssignedRole {
  id: string;
  name: string;
  is_system?: boolean;
  is_primary?: boolean;
}

interface User {
  id?: string | number;
  name?: string;
  email?: string;
  role?: string;
  role_name?: string;
  active_role_id?: string;
  assigned_roles?: AssignedRole[];
  staff_type?: string;
  designation?: string;
  institute_id?: string;
  is_full_admin?: boolean;
  branch_access_scope?: string;
  branch_ids?: string[];
  batch_access_scope?: string;
  batch_ids?: string[];
  permissions?: Record<
    string,
    { can_view: boolean; can_add: boolean; can_edit: boolean; can_delete: boolean }
  >;
  [key: string]: any;
}

const getInitialUser = (): User | null => {
  try {
    const token = localStorage.getItem('token');
    const raw = localStorage.getItem('user');
    if (token && raw) return JSON.parse(raw) as User;
  } catch {
    // ignore invalid JSON
  }
  return null;
};

interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  login: (user: User, token: string) => void;
  updateUser: (partial: Partial<User>) => void;
  refreshMe: () => Promise<void>;
  switchRole: (payload: { role_id?: string; role_name?: string }) => Promise<void>;
  logout: () => void;
  initializeAuth: () => void;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: getInitialUser(),
  token: localStorage.getItem('token') || null,
  isAuthenticated: !!localStorage.getItem('token'),

  login: (user, token) => {
    localStorage.setItem('token', token);
    localStorage.setItem('user', JSON.stringify(user));
    set({ user, token, isAuthenticated: true });
  },

  updateUser: (partial) => {
    const nextUser = { ...(get().user || {}), ...partial };
    localStorage.setItem('user', JSON.stringify(nextUser));
    set({ user: nextUser });
  },

  refreshMe: async () => {
    const token = localStorage.getItem('token');
    if (!token) return;
    try {
      const { data } = await API.get<{ success: boolean; user?: User }>('/auth/me');
      if (data?.success && data.user) {
        const prevUser = get().user || {};
        const merged = { ...prevUser, ...data.user };
        const serializedNext = JSON.stringify(merged);
        if (localStorage.getItem('user') !== serializedNext) {
          localStorage.setItem('user', serializedNext);
          set({ user: merged, token, isAuthenticated: true });
        }
      }
    } catch {
      // Keep cached user details when the API cannot refresh them.
    }
  },

  switchRole: async (payload) => {
    const { data } = await API.post<{
      success: boolean;
      token?: string;
      user?: User;
      message?: string;
    }>('/auth/switch-role', payload);
    if (!data?.success || !data.token || !data.user) {
      throw new Error(data?.message || 'Unable to switch role');
    }
    localStorage.setItem('token', data.token);
    localStorage.setItem('user', JSON.stringify(data.user));
    set({ user: data.user, token: data.token, isAuthenticated: true });
  },

  logout: () => {
    const token = localStorage.getItem('token');
    if (token) {
      const baseUrl = String(API.defaults.baseURL || '/api').replace(/\/$/, '');
      if (typeof fetch === 'function') {
        void fetch(`${baseUrl}/auth/logout`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: '{}',
          keepalive: true,
        }).catch(() => undefined);
      } else {
        void API.post(
          '/auth/logout',
          {},
          { headers: { Authorization: `Bearer ${token}` } },
        ).catch(() => undefined);
      }
    }
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    localStorage.removeItem('teacherPortalMode');
    set({ user: null, token: null, isAuthenticated: false });
  },

  initializeAuth: () => {
    const token = localStorage.getItem('token');
    const userStr = localStorage.getItem('user');
    if (token && userStr) {
      try {
        const user = JSON.parse(userStr) as User;
        set({ user, token, isAuthenticated: true });
      } catch {
        set({ user: null, token: null, isAuthenticated: false });
      }
    }
  },
}));

export default useAuthStore;
