import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import PageBreadcrumb from '@/components/PageBreadcrumb';
import PageMeta from '@/components/PageMeta';
import type { StudentLoginResult, StudentPortalPageProps } from '@/interfaces/studentInterface';
import { applyInstitutionBranding } from '@/store/organizationStore';
import { getStudentSiteConfig } from '@/store/studentStore';

// Student pages render inside the institute VerticalLayout; this wrapper only
// loads the student session and provides the page heading.
const StudentPortalPage = ({ title, description, children }: StudentPortalPageProps) => {
  const navigate = useNavigate();
  const [student, setStudent] = useState<StudentLoginResult | null>(null);

  useEffect(() => {
    let active = true;
    const token = localStorage.getItem('studentToken');
    const savedStudent = localStorage.getItem('studentUser');
    if (!token || !savedStudent) {
      navigate('/student/login', { replace: true });
      return;
    }
    try {
      const currentStudent = JSON.parse(savedStudent) as StudentLoginResult;
      if (active) setStudent(currentStudent);
      if (currentStudent.institute_slug) {
        void getStudentSiteConfig(window.location.hostname)
          .then((siteData) => {
            if (
              active &&
              siteData &&
              siteData.slug.toLowerCase() === currentStudent.institute_slug.toLowerCase()
            ) {
              applyInstitutionBranding({
                ...siteData,
                institute_name: siteData.name,
                institute_slug: siteData.slug,
              }, true);
            }
          })
          .catch(() => {
            // Branding is optional; the student portal remains usable if unavailable.
          });
      }
    } catch {
      localStorage.removeItem('studentToken');
      localStorage.removeItem('studentUser');
      navigate('/student/login', { replace: true });
    }
    return () => { active = false; };
  }, [navigate]);

  if (!student) return null;

  return (
    <>
      <PageMeta title={`${title} | Student Portal`} />
      <main>
        <PageBreadcrumb title={title} subtitle="Student Portal" />
        {description && <p className="-mt-2 mb-4 text-sm text-default-500">{description}</p>}
        {children(student)}
      </main>
    </>
  );
};

export default StudentPortalPage;
