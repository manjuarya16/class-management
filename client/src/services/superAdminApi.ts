import axios from 'axios';
import { API_BASE_URL } from '@/config';

const superAdminApi = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

superAdminApi.interceptors.request.use((config) => {
  const token = sessionStorage.getItem('super_admin_session');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

superAdminApi.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    if (
      axios.isAxiosError(error) &&
      error.response?.status === 401 &&
      !error.config?.url?.includes('/admin/login')
    ) {
      sessionStorage.removeItem('super_admin_session');
      sessionStorage.removeItem('super_admin_user');
      if (window.location.pathname !== '/super-admin-login') {
        window.location.assign('/super-admin-login');
      }
    }
    return Promise.reject(error);
  }
);

export default superAdminApi;
