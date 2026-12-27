import type { Request } from 'express';
export declare const getAttendanceAccess: (req: Request) => {
    isStudent: boolean;
    isTeacher: boolean;
    isInstitutionAdmin: boolean;
    hasLeaveManagementPermission: boolean;
    hasLeaveApprovalPermission: boolean;
    canApproveStaffLeave: boolean;
    canManageStudentAttendance: boolean;
};
//# sourceMappingURL=attendanceAccess.d.ts.map