import axios from 'axios';

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api';

export const API = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

const isStudentRequestUrl = (url?: string) =>
  Boolean(url && [
    '/public/student/profile',
    '/public/student/attendance',
    '/public/student/calendar',
    '/public/student/leave-requests',
    '/public/student/announcements',
    '/public/student/payments/',
    '/public/student/withdraw',
    '/public/student/enrolled-courses',
    '/public/student/assignments',
    '/public/student/examination-schedules',
    '/public/student/admit-cards',
    '/public/student/marks-results',
  ].some(prefix => url.startsWith(prefix)));

const isPublicRequestUrl = (url?: string) =>
  Boolean(url?.startsWith('/public/') && !isStudentRequestUrl(url));

const isInstitutionLoginRequestUrl = (url?: string) =>
  Boolean(url && url.split('?')[0] === '/auth/login');

API.interceptors.request.use(
  (config) => {
    const isStudentRequest = isStudentRequestUrl(config.url);
    const token = isStudentRequest
      ? localStorage.getItem('studentToken')
      : isPublicRequestUrl(config.url) || isInstitutionLoginRequestUrl(config.url)
        ? null
        : localStorage.getItem('token');
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

API.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response && error.response.status === 401) {
      const requestUrl = error.config?.url;
      const isStudentRequest = isStudentRequestUrl(requestUrl);
      if (isStudentRequest) {
        localStorage.removeItem('studentToken');
        localStorage.removeItem('studentUser');
        if (window.location.pathname.startsWith('/student/')) {
          window.location.href = '/student/login';
        }
        return Promise.reject(error);
      }

      const isInstitutionRequest =
        !isPublicRequestUrl(requestUrl) && !isInstitutionLoginRequestUrl(requestUrl);
      if (isInstitutionRequest && localStorage.getItem('token')) {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        localStorage.removeItem('teacherPortalMode');
        if (window.location.pathname !== '/auth/login') {
          window.location.href = '/auth/login?expired=true';
        }
      }
    }
    return Promise.reject(error);
  }
);

export default API;
