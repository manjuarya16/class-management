import { Fragment, lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { layoutsRoutes, singlePageRoutes } from './Routes';
import VerticalLayout from '@/layouts/Vertical';
import DefaultLayout from '@/layouts/Default';
import SuperAdminDashboard from '@/pages/super-admin';
import SuperAdminInstitutions from '@/pages/super-admin/institutions';
import CreateInstitution, { EditInstitution } from '@/pages/super-admin/institutions/new';
import ViewInstitution from '@/pages/super-admin/institutions/view';
import SuperAdminModule from '@/pages/super-admin/modules';
import SuperAdminProfile from '@/pages/super-admin/profile';
import PlatformPaymentGateway from '@/pages/super-admin/PlatformPaymentGateway';
import DemoTrialPage from '@/pages/public/demo-trial';
import SuperAdminRoute from './SuperAdminRoute';
import PrivateRoute from './PrivateRoute';

const PlatformInvoicePayment = lazy(() => import('@/pages/public/platform-invoice-payment'));

const superAdminModules = [
  'domains',
  'subscriptions',
  'payments',
  'users',
  'roles',
  'access-management',
  'demos',
  'pricing',
  'email-templates',
  'smtp',
  'notifications',
] as const;

const AppRoutes = () => {
  const studentPortalRoutes = singlePageRoutes.filter(route =>
    route.path === '/exam-admit-card/:token' ||
    route.path === '/student/dashboard' ||
    route.path === '/student/attendance' ||
    route.path === '/student/calendar' ||
    route.path === '/student/profile' ||
    route.path === '/student/profile/update' ||
    route.path === '/student/profile/fees' ||
    route.path === '/student/profile/transactions' ||
    route.path === '/student/announcements' ||
    route.path === '/student/announcements/:announcementId' ||
    route.path === '/student/enrolled-courses' ||
    route.path === '/student/study-materials' ||
    route.path === '/student/assignments' ||
    route.path === '/student/assignments/:assignmentId' ||
    route.path === '/student/examination-schedules' ||
    route.path === '/student/examination-schedules/:examId' ||
    route.path === '/student/admit-cards' ||
    route.path === '/student/marks-results' ||
    route.path === '/student/marks-results/:examId'
  );
  const remainingSinglePageRoutes = singlePageRoutes.filter(route =>
    route.path !== '/exam-admit-card/:token' &&
    route.path !== '/student/dashboard' &&
    route.path !== '/student/attendance' &&
    route.path !== '/student/calendar' &&
    route.path !== '/student/profile' &&
    route.path !== '/student/profile/update' &&
    route.path !== '/student/profile/fees' &&
    route.path !== '/student/profile/transactions' &&
    route.path !== '/student/announcements' &&
    route.path !== '/student/announcements/:announcementId' &&
    route.path !== '/student/enrolled-courses' &&
    route.path !== '/student/study-materials' &&
    route.path !== '/student/assignments' &&
    route.path !== '/student/assignments/:assignmentId' &&
    route.path !== '/student/examination-schedules' &&
    route.path !== '/student/examination-schedules/:examId' &&
    route.path !== '/student/admit-cards' &&
    route.path !== '/student/marks-results' &&
    route.path !== '/student/marks-results/:examId'
  );

  return (
    <Routes>
      <Route path="/book-demo" element={<DemoTrialPage />} />
      <Route path="/start-trial" element={<DemoTrialPage key="trial" trialOnly />} />
      <Route path="/platform-payment/:invoiceId" element={<PlatformInvoicePayment />} />
      <Route
        path="/super-admin"
        element={
          <SuperAdminRoute>
            <SuperAdminDashboard />
          </SuperAdminRoute>
        }
      />
      <Route
        path="/super-admin/institutions"
        element={
          <SuperAdminRoute>
            <SuperAdminInstitutions />
          </SuperAdminRoute>
        }
      />
      <Route
        path="/super-admin/institutions/new"
        element={
          <SuperAdminRoute>
            <CreateInstitution />
          </SuperAdminRoute>
        }
      />
      <Route
        path="/super-admin/institutions/:id/edit"
        element={
          <SuperAdminRoute>
            <EditInstitution />
          </SuperAdminRoute>
        }
      />
      <Route
        path="/super-admin/institutions/:id"
        element={
          <SuperAdminRoute>
            <ViewInstitution />
          </SuperAdminRoute>
        }
      />
      <Route
        path="/super-admin/organizations/new"
        element={<Navigate to="/super-admin/institutions/new" replace />}
      />
      <Route
        path="/super-admin/profile"
        element={
          <SuperAdminRoute>
            <SuperAdminProfile />
          </SuperAdminRoute>
        }
      />
      <Route
        path="/super-admin/payment-gateway"
        element={
          <SuperAdminRoute>
            <PlatformPaymentGateway />
          </SuperAdminRoute>
        }
      />
      <Route
        path="/super-admin/pricing/new"
        element={
          <SuperAdminRoute>
            <SuperAdminModule moduleKey="pricing" />
          </SuperAdminRoute>
        }
      />
      <Route
        path="/super-admin/pricing/:id/edit"
        element={
          <SuperAdminRoute>
            <SuperAdminModule moduleKey="pricing" />
          </SuperAdminRoute>
        }
      />
      {superAdminModules.map((moduleKey) => (
        <Fragment key={moduleKey}>
          {moduleKey !== 'pricing' && moduleKey !== 'domains' && moduleKey !== 'access-management' && (
            <Route
              key={`${moduleKey}-new`}
              path={`/super-admin/${moduleKey}/new`}
              element={
                <SuperAdminRoute>
                  <SuperAdminModule moduleKey={moduleKey} />
                </SuperAdminRoute>
              }
            />
          )}
          {moduleKey !== 'pricing' && moduleKey !== 'domains' && moduleKey !== 'access-management' && (
            <Route
              key={`${moduleKey}-edit`}
              path={`/super-admin/${moduleKey}/:id/edit`}
              element={
                <SuperAdminRoute>
                  <SuperAdminModule moduleKey={moduleKey} />
                </SuperAdminRoute>
              }
            />
          )}
          <Route
            key={moduleKey}
            path={`/super-admin/${moduleKey}`}
            element={
              <SuperAdminRoute>
                <SuperAdminModule moduleKey={moduleKey} />
              </SuperAdminRoute>
            }
          />
        </Fragment>
      ))}
      {layoutsRoutes.map((route) => (
        <Route
          key={route.name}
          path={route.path}
          element={
            <PrivateRoute>
              <VerticalLayout>{route.element}</VerticalLayout>
            </PrivateRoute>
          }
        />
      ))}

      {studentPortalRoutes.map(route => (
        <Route
          key={route.name}
          path={route.path}
          element={<VerticalLayout>{route.element}</VerticalLayout>}
        />
      ))}

      {remainingSinglePageRoutes.map((route) => (
        <Route
          key={route.name}
          path={route.path}
          element={<DefaultLayout>{route.element}</DefaultLayout>}
        />
      ))}
      <Route path="*" element={<Navigate to="/404" replace />} />
    </Routes>
  );
};

export default AppRoutes;
