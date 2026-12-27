import { Router } from 'express';
import { jwtAuth } from '@src/passport/passport';
import { requireAnyPermission, requirePermission } from '@src/middleware/requireTenantPermission';
import { uploadStaffDocument, uploadStaffPhoto } from '@src/middleware/uploadMiddleware';
import staffService from '@src/services/staffService';
import payrollService from '@src/services/payrollService';
import staffAssignmentWorkloadService from '@src/services/staffAssignmentWorkloadService';
import timetableOccurrenceApiService from '@src/services/timetableOccurrenceApiService';
import timetableSubstitutionService from '@src/services/timetableSubstitutionService';

const staffRouter = Router();
staffRouter.use(jwtAuth);

staffRouter.get(
  '/next-employee-id',
  requireAnyPermission([['users_roles', 'can_add'], ['users_roles', 'can_view']]),
  staffService.getNextEmployeeId,
);

staffRouter.post(
  '/upload-photo',
  requireAnyPermission([['users_roles', 'can_add'], ['users_roles', 'can_edit']]),
  uploadStaffPhoto.single('photo'),
  staffService.uploadPhoto,
);

staffRouter.get(
  '/timetable',
  requireAnyPermission([['timetable', 'can_view'], ['menu.timetable_management', 'can_view'], ['users_roles', 'can_view'], ['batches', 'can_view'], ['courses', 'can_view'], ['dashboard', 'can_view']]),
  staffService.listTimetableSlots,
);
staffRouter.get(
  '/timetable/occurrences',
  requireAnyPermission([['timetable', 'can_view'], ['menu.timetable_management', 'can_view'], ['users_roles', 'can_view'], ['batches', 'can_view'], ['courses', 'can_view'], ['dashboard', 'can_view']]),
  timetableOccurrenceApiService.listOccurrences,
);
staffRouter.get(
  '/timetable/occurrences/:occurrenceId/available-teachers',
  requireAnyPermission([['timetable', 'can_view'], ['menu.timetable_management', 'can_view'], ['users_roles', 'can_view'], ['batches', 'can_view'], ['courses', 'can_view'], ['dashboard', 'can_view']]),
  timetableSubstitutionService.listAvailableTeachers,
);
staffRouter.post(
  '/timetable/occurrences/:occurrenceId/substitution',
  requireAnyPermission([['timetable', 'can_edit'], ['menu.timetable_management', 'can_edit'], ['users_roles', 'can_edit'], ['batches', 'can_edit']]),
  timetableSubstitutionService.assignSubstitute,
);
staffRouter.get(
  '/notifications/timetable-substitutions',
  timetableSubstitutionService.listMyAssignmentNotifications,
);
staffRouter.patch(
  '/notifications/timetable-substitutions/:notificationId/read',
  timetableSubstitutionService.markAssignmentNotificationRead,
);
staffRouter.post(
  '/timetable',
  requireAnyPermission([['timetable', 'can_add'], ['users_roles', 'can_add'], ['users_roles', 'can_edit'], ['batches', 'can_edit']]),
  staffService.createTimetableSlot,
);
staffRouter.patch(
  '/timetable/:slotId',
  requireAnyPermission([['timetable', 'can_edit'], ['users_roles', 'can_delete'], ['users_roles', 'can_edit'], ['batches', 'can_edit']]),
  staffService.updateTimetableSlot,
);
staffRouter.delete(
  '/timetable/:slotId',
  requireAnyPermission([['timetable', 'can_delete'], ['users_roles', 'can_delete'], ['users_roles', 'can_edit'], ['batches', 'can_edit']]),
  staffService.deleteTimetableSlot,
);

staffRouter.get(
  '/departments',
  requireAnyPermission([['users_roles', 'can_view'], ['batches', 'can_view'], ['courses', 'can_view']]),
  staffService.listDepartments,
);
staffRouter.post(
  '/departments',
  requireAnyPermission([['users_roles', 'can_add'], ['users_roles', 'can_edit']]),
  staffService.createDepartment,
);
staffRouter.put(
  '/departments/:deptId',
  requireAnyPermission([['users_roles', 'can_edit']]),
  staffService.updateDepartment,
);
staffRouter.delete(
  '/departments/:deptId',
  requireAnyPermission([['users_roles', 'can_delete'], ['users_roles', 'can_edit']]),
  staffService.deleteDepartment,
);

staffRouter.get(
  '/by-user/:userId',
  staffService.getStaffByUserId,
);
staffRouter.put(
  '/by-user/:userId',
  requireAnyPermission([['users_roles', 'can_add'], ['users_roles', 'can_edit']]),
  staffService.upsertStaffByUserId,
);

staffRouter.get('/payroll', requirePermission('users_roles', 'can_view'), payrollService.getMonthlyPayroll);
staffRouter.put(
  '/payroll/:staffId/paid-leave',
  requirePermission('users_roles', 'can_edit'),
  payrollService.updatePaidLeaveDays,
);
staffRouter.get(
  '/payroll/sessions',
  requirePermission('users_roles', 'can_view'),
  payrollService.listPayrollTeachingSessions,
);
staffRouter.patch(
  '/payroll/sessions/:sessionId/review',
  requirePermission('users_roles', 'can_edit'),
  payrollService.reviewTeachingSession,
);

// Staff History & Assignment Records
staffRouter.get(
  '/assignments',
  requireAnyPermission([['users_roles', 'can_view'], ['batches', 'can_view'], ['courses', 'can_view']]),
  staffAssignmentWorkloadService.listStaffAssignments,
);
staffRouter.post(
  '/assignments',
  requireAnyPermission([['users_roles', 'can_add'], ['users_roles', 'can_edit'], ['batches', 'can_edit']]),
  staffAssignmentWorkloadService.createStaffAssignment,
);
staffRouter.put(
  '/assignments/:assignmentId',
  requireAnyPermission([['users_roles', 'can_edit'], ['batches', 'can_edit']]),
  staffAssignmentWorkloadService.updateStaffAssignment,
);
staffRouter.post(
  '/assignments/:assignmentId/transfer',
  requireAnyPermission([['users_roles', 'can_edit'], ['batches', 'can_edit']]),
  staffAssignmentWorkloadService.transferOrReassignStaff,
);
staffRouter.delete(
  '/assignments/:assignmentId',
  requireAnyPermission([['users_roles', 'can_delete'], ['users_roles', 'can_edit']]),
  staffAssignmentWorkloadService.deleteStaffAssignment,
);
staffRouter.get(
  '/history',
  requireAnyPermission([['users_roles', 'can_view'], ['batches', 'can_view']]),
  staffAssignmentWorkloadService.listStaffHistory,
);

// Teacher Workload Management & Substitutions
staffRouter.get(
  '/workload/overview',
  requireAnyPermission([['users_roles', 'can_view'], ['batches', 'can_view'], ['courses', 'can_view']]),
  staffAssignmentWorkloadService.getWorkloadOverview,
);
staffRouter.get(
  '/workload/reports',
  requireAnyPermission([['users_roles', 'can_view'], ['batches', 'can_view'], ['courses', 'can_view'], ['reports', 'can_view']]),
  staffAssignmentWorkloadService.getWorkloadReports,
);
staffRouter.patch(
  '/workload/:staffId/limits',
  requireAnyPermission([['users_roles', 'can_edit'], ['batches', 'can_edit']]),
  staffAssignmentWorkloadService.updateTeacherWorkloadLimits,
);
staffRouter.get(
  '/substitutions',
  requireAnyPermission([['users_roles', 'can_view'], ['batches', 'can_view'], ['courses', 'can_view']]),
  staffAssignmentWorkloadService.listSubstitutions,
);
staffRouter.post(
  '/substitutions',
  requireAnyPermission([['users_roles', 'can_add'], ['users_roles', 'can_edit'], ['batches', 'can_edit']]),
  staffAssignmentWorkloadService.createSubstitution,
);
staffRouter.patch(
  '/substitutions/:subId/status',
  requireAnyPermission([['users_roles', 'can_edit'], ['batches', 'can_edit']]),
  staffAssignmentWorkloadService.updateSubstitutionStatus,
);
staffRouter.delete(
  '/substitutions/:subId',
  requireAnyPermission([['users_roles', 'can_delete'], ['users_roles', 'can_edit']]),
  staffAssignmentWorkloadService.deleteSubstitution,
);

staffRouter.get(
  '/',
  requireAnyPermission([['users_roles', 'can_view'], ['batches', 'can_view'], ['courses', 'can_view']]),
  staffService.listStaff,
);
staffRouter.get(
  '/:id/attendance-card-qr',
  requireAnyPermission([['users_roles', 'can_view'], ['batches', 'can_view'], ['attendance', 'can_view']]),
  staffService.getAttendanceCardQrToken,
);
staffRouter.get(
  '/:id',
  staffService.getStaffById,
);
staffRouter.post('/', requirePermission('users_roles', 'can_add'), staffService.createStaff);
staffRouter.put('/:id', requirePermission('users_roles', 'can_edit'), staffService.updateStaff);
staffRouter.patch('/:id/status', requirePermission('users_roles', 'can_edit'), staffService.updateStaffStatus);
staffRouter.delete('/:id', requirePermission('users_roles', 'can_delete'), staffService.deleteStaff);

staffRouter.post(
  '/:id/documents',
  requireAnyPermission([['users_roles', 'can_add'], ['users_roles', 'can_edit']]),
  uploadStaffDocument.single('document'),
  staffService.uploadDocument,
);
staffRouter.delete(
  '/:id/documents/:docId',
  requireAnyPermission([['users_roles', 'can_edit'], ['users_roles', 'can_delete']]),
  staffService.deleteDocument,
);

export default staffRouter;
