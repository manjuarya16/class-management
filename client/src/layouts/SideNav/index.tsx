import { Link, useLocation } from 'react-router';
import SimplebarClient from '@/components/client-wrapper/SimplebarClient';
import AppMenu from './AppMenu';
import HoverToggle from './HoverToggle';
import { useEffect, useState } from 'react';
import { useAuthStore, useOrganizationStore } from '@/store';
import { API } from '@/config';
import { applyInstitutionBranding } from '@/store/organizationStore';
import morseLogo from '@/assets/images/morse-logo.png';

const Sidebar = () => {
  const { pathname } = useLocation();
  const hasStudentSession = Boolean(localStorage.getItem('studentToken'));
  const isPublicAdmitCardPage = pathname.startsWith('/exam-admit-card/');
  const homePath = hasStudentSession
    ? '/student/dashboard'
    : isPublicAdmitCardPage
      ? '/student/login'
      : '/index';
  const user = useAuthStore((state) => state.user);
  const organization = useOrganizationStore((state) => state.organization);
  const getInstitutionProfile = useOrganizationStore((state) => state.getInstitutionProfile);
  const [logoLoadFailed, setLogoLoadFailed] = useState(false);
  const [faviconLoadFailed, setFaviconLoadFailed] = useState(false);

  useEffect(() => {
    if (localStorage.getItem('studentToken')) {
      try {
        const student = JSON.parse(localStorage.getItem('studentUser') || 'null');
        if (typeof student?.institute_slug === 'string' && student.institute_slug) {
          void API.get(`/public/institution/${encodeURIComponent(student.institute_slug)}/branding`)
            .then(({ data }) => {
              if (data?.success && data.data) applyInstitutionBranding({ ...student, ...data.data }, true);
            })
            .catch(() => undefined);
        }
      } catch {
        // The student route redirects if the cached session cannot be read.
      }
    } else {
      void getInstitutionProfile();
    }
  }, [getInstitutionProfile]);

  let student: { institute_name?: string; institute_slug?: string; branding_name?: string } = {};
  try {
    student = JSON.parse(localStorage.getItem('studentUser') || '{}') || {};
  } catch {
    // Use the institute store values when there is no readable student session.
  }

  const organizationMatchesStudent = !hasStudentSession ||
    organization?.institute_slug === student.institute_slug || organization?.slug === student.institute_slug;
  const brandingName = hasStudentSession
    ? (organizationMatchesStudent && organization?.branding_name?.trim()) ||
      student.branding_name?.trim() ||
      student.institute_name?.trim() ||
      'Institute'
    : organization?.branding_name?.trim() || user?.institute_name?.trim() || user?.institute_slug?.trim() || 'Institute';
  const instituteLogo = organizationMatchesStudent && typeof organization?.logo_url === 'string'
    ? organization.logo_url
    : '';
  const instituteFavicon = organizationMatchesStudent && typeof organization?.favicon_url === 'string'
    ? organization.favicon_url
    : '';
  useEffect(() => {
    setLogoLoadFailed(false);
    setFaviconLoadFailed(false);
  }, [instituteLogo, instituteFavicon]);
  const brandFallback = brandingName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part: string) => part[0])
    .join('')
    .toUpperCase();

  const renderBrandMark = (compact = false) => {
    const imageUrl = compact ? instituteFavicon : instituteLogo;
    const imageLoadFailed = compact ? faviconLoadFailed : logoLoadFailed;

    if (imageUrl && !imageLoadFailed) {
      return (
        <img
          src={imageUrl}
          className={compact ? 'logo-sm size-9 shrink-0 rounded-md object-contain' : 'logo-lg h-17 w-auto max-w-full object-contain object-left'}
          alt={compact ? '' : brandingName}
          onError={() => {
            if (compact) setFaviconLoadFailed(true);
            else setLogoLoadFailed(true);
          }}
        />
      );
    }

    if (!compact) {
      return (
        <img
          src={morseLogo}
          className="logo-lg h-17 w-auto max-w-full object-contain object-left"
          alt={brandingName}
        />
      );
    }

    return (
      <span
        aria-hidden="true"
        className="logo-sm size-9 text-xs inline-flex shrink-0 items-center justify-center rounded-md bg-primary/10 font-bold text-primary"
      >
        {brandFallback || 'M'}
      </span>
    );
  };

  return (
    <aside id="app-menu" className="app-menu">
      <Link
        to={homePath}
        aria-label={brandingName}
        className="logo-box sticky top-0 flex min-h-topbar-height items-center justify-start px-8 py-3 backdrop-blur-xs"
      >
        <div className="logo-light w-full">
          <div className="flex w-full items-center justify-start">{renderBrandMark()}{renderBrandMark(true)}</div>
        </div>

        <div className="logo-dark w-full">
          <div className="flex w-full items-center justify-start">{renderBrandMark()}{renderBrandMark(true)}</div>
        </div>
      </Link>

      <HoverToggle />

      <div className="relative min-h-0 flex-grow">
        <SimplebarClient className="size-full">
          <AppMenu />
        </SimplebarClient>
      </div>
    </aside>
  );
};

export default Sidebar;
