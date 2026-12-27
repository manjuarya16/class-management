export interface TenantLoginResponse {
  success: boolean;
  message?: string;
  token?: string;
  user?: {
    id?: string;
    name?: string;
    email?: string;
    role_id?: number;
    role_name?: string;
    institute_id?: string;
    institute_slug?: string;
    institute_name?: string;
  };
}
