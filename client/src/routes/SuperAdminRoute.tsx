import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';

const SuperAdminRoute = ({ children }: { children: ReactNode }) => {
  if (!sessionStorage.getItem('super_admin_session')) {
    return <Navigate to="/super-admin-login" replace />;
  }

  return <>{children}</>;
};

export default SuperAdminRoute;
