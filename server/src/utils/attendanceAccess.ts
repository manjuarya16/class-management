import type { Request } from 'express';
import { isFullAdminRole } from '@src/services/permissionHelper';

export const getAttendanceAccess = (req: Request) => {
  const user = req.user as {
    id?: unknown;
    institute_id?: unknown;
    role_name?: unknown;
    designation?: unknown;
    staff_type?: unknown;
    user_type?: unknown;
    is_full_admin?: unknown;
    permissions?: Record<string, {
      can_view?: unknown;
      can_add?: unknown;
      can_edit?: unknown;
    } | undefined>;
  } | undefined;
  const roleName = typeof user?.role_name === 'string'
    ? user.role_name.toLowerCase().replace(/[_-]+/g, ' ').trim()
    : '';
  const designation = typeof user?.designation === 'string'
    ? user.designation.toLowerCase().replace(/[_-]+/g, ' ').trim()
    : '';
  const userType = typeof user?.user_type === 'string' ? user.user_type.toLowerCase() : '';
  const isStudent = userType === 'student' || roleName === 'student';
  const isInstitutionAdmin = user?.is_full_admin === true
    || isFullAdminRole(roleName, user?.id, user?.institute_id);
  const hasLeaveManagementPermission = user?.permissions?.['hr.leave_management']?.can_view === true;
  const hasLeaveApprovalPermission = user?.permissions?.['hr.leave_approval']?.can_view === true;
  const canApproveStaffLeave = isInstitutionAdmin
    || hasLeaveApprovalPermission
    || /\b(principal|headmaster|headmistress|head teacher|hr|human resources|manager)\b/i.test(
      `${roleName} ${designation}`,
    );
  const isTeacher = !isInstitutionAdmin && (
    (typeof user?.staff_type === 'string' && user.staff_type.toLowerCase() === 'teaching')
    || /(teacher|faculty|lecturer|instructor|professor|tutor)/i.test(`${roleName} ${designation}`)
  );
  const canManageEmployeeAttendance = isInstitutionAdmin || (
    !isStudent
    && (
      user?.permissions?.attendance?.can_add === true
      || user?.permissions?.attendance?.can_edit === true
    )
  );

  return {
    isStudent,
    isTeacher,
    isInstitutionAdmin,
    hasLeaveManagementPermission,
    hasLeaveApprovalPermission,
    canApproveStaffLeave,
    canManageStudentAttendance: isInstitutionAdmin || isTeacher,
    canManageEmployeeAttendance,
  };
};
