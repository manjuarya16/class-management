import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { LuShieldAlert } from 'react-icons/lu';
import { isTeacherPortalUser, usePermissions, type PermissionAction } from '@/utils/permissions';

interface PermissionGuardProps {
  moduleKey: string | string[];
  action?: PermissionAction;
  allowTeacherPortal?: boolean;
  children: ReactNode;
}

const PermissionGuard = ({
  moduleKey,
  action = 'can_view',
  allowTeacherPortal = false,
  children,
}: PermissionGuardProps) => {
  const { user, can } = usePermissions();

  if (!user) {
    return <>{children}</>;
  }

  if (allowTeacherPortal && isTeacherPortalUser(user)) {
    return <>{children}</>;
  }

  if (!can(moduleKey, action)) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-6">
        <div className="max-w-md w-full card p-6 text-center space-y-3 border border-danger/20">
          <div className="mx-auto size-12 rounded-full bg-danger/10 text-danger flex items-center justify-center">
            <LuShieldAlert className="size-6" />
          </div>
          <h3 className="text-lg font-semibold text-default-900">Access Restricted</h3>
          <p className="text-sm text-default-500">
            Your assigned role does not grant permission to access this module or action. Contact your institution administrator if you need access.
          </p>
          <div className="pt-2">
            <Link to="/index" className="btn bg-primary text-white text-sm">
              Back to Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
};

export default PermissionGuard;
