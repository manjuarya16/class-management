"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getAttendanceAccess = void 0;
const permissionHelper_1 = require("@src/services/permissionHelper");
const getAttendanceAccess = (req) => {
    const user = req.user;
    const roleName = typeof user?.role_name === 'string'
        ? user.role_name.toLowerCase().replace(/[_-]+/g, ' ').trim()
        : '';
    const designation = typeof user?.designation === 'string'
        ? user.designation.toLowerCase().replace(/[_-]+/g, ' ').trim()
        : '';
    const userType = typeof user?.user_type === 'string' ? user.user_type.toLowerCase() : '';
    const isStudent = userType === 'student' || roleName === 'student';
    const isInstitutionAdmin = user?.is_full_admin === true
        || (0, permissionHelper_1.isFullAdminRole)(roleName, user?.id, user?.institute_id);
    const hasLeaveManagementPermission = user?.permissions?.['hr.leave_management']?.can_view === true;
    const hasLeaveApprovalPermission = user?.permissions?.['hr.leave_approval']?.can_view === true;
    const canApproveStaffLeave = isInstitutionAdmin
        || hasLeaveApprovalPermission
        || /\b(principal|headmaster|headmistress|head teacher|hr|human resources|manager)\b/i.test(`${roleName} ${designation}`);
    const isTeacher = !isInstitutionAdmin && ((typeof user?.staff_type === 'string' && user.staff_type.toLowerCase() === 'teaching')
        || /(teacher|faculty|lecturer|instructor|professor|tutor)/i.test(`${roleName} ${designation}`));
    return {
        isStudent,
        isTeacher,
        isInstitutionAdmin,
        hasLeaveManagementPermission,
        hasLeaveApprovalPermission,
        canApproveStaffLeave,
        canManageStudentAttendance: isInstitutionAdmin || isTeacher,
    };
};
exports.getAttendanceAccess = getAttendanceAccess;
//# sourceMappingURL=attendanceAccess.js.map