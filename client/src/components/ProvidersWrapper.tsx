import React, { useEffect } from 'react';

import LayoutProvider from '@/context/useLayoutContext';
import { useLocation } from 'react-router';
import { applyInstitutionBranding } from '@/store/organizationStore';
import { useAuthStore } from '@/store/authStore';

const ProvidersWrapper = ({ children }: { children: React.ReactNode }) => {
  const path = useLocation();
  const token = useAuthStore((s) => s.token);
  const refreshMe = useAuthStore((s) => s.refreshMe);

  useEffect(() => {
    if (localStorage.getItem('studentToken')) return;
    if (path.pathname.startsWith('/student/') || path.pathname.startsWith('/super-admin') || path.pathname.startsWith('/enquiry') || path.pathname.startsWith('/admission')) {
      return;
    }
    if (token) {
      void refreshMe();
    }
  }, [token, path.pathname, refreshMe]);

  useEffect(() => {
    let active = true;
    if (localStorage.getItem('studentToken')) {
      try {
        const student = JSON.parse(localStorage.getItem('studentUser') || 'null');
        if (student) {
          applyInstitutionBranding(student, true);
          if (typeof student.institute_slug === 'string' && student.institute_slug) {
            void import('@/config').then(({ API }) => API.get(`/public/institution/${encodeURIComponent(student.institute_slug)}/branding`))
              .then(({ data }) => {
                if (active && data?.success && data.data) applyInstitutionBranding({ ...student, ...data.data }, true);
              })
              .catch(() => undefined);
          }
        }
      } catch {
        // Ignore an invalid cached student session; the student route handles it.
      }
      return () => { active = false; };
    }
    if (path.pathname.startsWith('/student/login')) {
      return () => { active = false; };
    }
    if (path.pathname.startsWith('/super-admin')) {
      return () => { active = false; };
    }

    const loadBranding = async () => {
      try {
        const { API } = await import('@/config');
        const { data } = await API.get('/organization/profile');
        if (!active || !data?.success || !data.data) return;
        const profile = data.data;
        const settings = profile.settings || {};
        const brandingName =
          typeof settings.branding_name === 'string' && settings.branding_name.trim()
            ? settings.branding_name
            : profile.name;
        const faviconUrl =
          typeof settings.favicon_url === 'string'
            ? settings.favicon_url
            : '';
        applyInstitutionBranding({
          ...profile,
          branding_name: brandingName,
          favicon_url: faviconUrl,
        });
      } catch {
        // Keep the existing application title and favicon when branding is unavailable.
      }
    };
    void loadBranding();
    return () => { active = false; };
  }, [path.pathname]);

  useEffect(() => {
    import('preline/preline').then(() => {
      if (window.HSStaticMethods) {
        window.HSStaticMethods.autoInit();
      }
    });
  }, []);

  useEffect(() => {
    if (window.HSStaticMethods) {
      window.HSStaticMethods.autoInit();
    }
  }, [path]);

  useEffect(() => {
    const observer = new MutationObserver(() => {
      if (window.HSStaticMethods) {
        window.HSStaticMethods.autoInit();
      }
    });

    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  return (
    <>
      <LayoutProvider>{children}</LayoutProvider>
    </>
  );
};

export default ProvidersWrapper;
