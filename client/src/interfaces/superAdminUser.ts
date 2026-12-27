export interface SuperAdminUser {
  id?: number | string;
  name?: string;
  email?: string;
  role_name?: string;
  role_id?: string | number;
  phone?: string | null;
  permissions?: string[];
  is_platform_owner?: boolean;
  is_super_admin?: boolean;
}
