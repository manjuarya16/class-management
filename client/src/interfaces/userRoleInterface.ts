export type AssignedRoleItem = {
  id: string;
  name: string;
  is_system?: boolean;
  is_primary?: boolean;
};

export type UserItem = {
  id: string;
  institute_id: string;
  name: string;
  email: string;
  phone?: string | null;
  designation?: string | null;
  role_name: string;
  role_id?: string | null;
  role_ids?: string[];
  assigned_roles?: AssignedRoleItem[];
  assigned_role_id?: string | null;
  reporting_to_user_id?: string | null;
  reporting_to_name?: string | null;
  role_parent_id?: string | null;
  role_parent_name?: string | null;
  role_hierarchy_level?: number;
  status: 'active' | 'inactive' | 'suspended' | string;
  is_active: boolean;
  branch_ids?: string[];
  branch_access_scope: 'all' | 'assigned_branches' | string;
  batch_ids?: string[];
  batch_access_scope: 'all' | 'assigned_batches' | string;
  course_ids?: string[];
  course_access_scope?: 'all' | 'assigned_courses' | string;
  assigned_courses?: Array<{
    id: string;
    name: string;
    code?: string | null;
  }>;
  assigned_branches?: Array<{
    id: string;
    name: string;
    code?: string;
  }>;
  assigned_batches?: Array<{
    id: string;
    name: string;
    code?: string;
    course_name?: string;
  }>;
  last_login_at?: string | null;
  last_login_ip?: string | null;
  login_count?: number;
  attendance_qr_token?: string | null;
  created_at: string;
  updated_at?: string;
};

export type ModulePermission = {
  role_id?: string;
  module: string;
  can_view: boolean;
  can_add: boolean;
  can_edit: boolean;
  can_delete: boolean;
};

export type RoleItem = {
  id: string;
  name: string;
  code: string;
  description?: string | null;
  parent_role_id?: string | null;
  parent_role_name?: string | null;
  hierarchy_level?: number;
  can_manage?: boolean;
  is_own_role?: boolean;
  is_system: boolean;
  user_count?: number;
  permissions?: ModulePermission[];
  created_at: string;
  updated_at?: string;
};

export type HierarchicalRoleItem = RoleItem & {
  depth: number;
};

export type RoleTreeNode = HierarchicalRoleItem & {
  children: RoleTreeNode[];
};

export type AuditLogItem = {
  id: string;
  user_name: string;
  module: string;
  action: string;
  description: string;
  ip_address?: string;
  created_at: string;
};

export type LoginHistoryItem = {
  id: string;
  user_name: string;
  user_email: string;
  ip_address?: string;
  user_agent?: string;
  status: 'success' | 'failed' | string;
  login_time: string;
  logout_time?: string | null;
};

export interface UserAccessConflicts {
  removed_batches: Array<{ id: string; name: string; code: string | null }>;
  removed_subjects: Array<{ id: string; name: string; code: string | null }>;
  batch_teacher_conflicts: Array<{ id: string; name: string; code: string | null }>;
  timetable_conflicts: Array<{
    id: string;
    day_of_week: number;
    start_time: string;
    end_time: string;
    batch_name: string | null;
    course_name: string | null;
    subject_name: string | null;
  }>;
}

export type UpdateUserPayload = Partial<UserItem> & {
  password?: string;
  batch_ids?: string[];
  subject_ids?: string[];
  max_weekly_hours?: number;
  sync_teacher_allocation?: boolean;
  confirm_removals?: boolean;
};

export interface UserRoleStoreState {
  users: UserItem[];
  roles: RoleItem[];
  loading: boolean;
  saving: boolean;
  error: string | null;
}
