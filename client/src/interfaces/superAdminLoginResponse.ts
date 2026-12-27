import type { SuperAdminUser } from './superAdminUser';

export interface SuperAdminLoginResponse {
  success: boolean;
  message?: string;
  token?: string;
  user?: SuperAdminUser;
}
