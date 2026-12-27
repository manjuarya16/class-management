import { Router } from 'express';
import { jwtAuth } from '@src/passport/passport';
import { requireAnyPermission, requirePermission } from '@src/middleware/requireTenantPermission';
import { uploadStudyMaterial } from '@src/middleware/uploadMiddleware';
import teacherPortalService from '@src/services/teacherPortalService';
import payrollService from '@src/services/payrollService';
import timetableSubstitutionService from '@src/services/timetableSubstitutionService';

const teacherPortalRouter = Router();
teacherPortalRouter.use(jwtAuth);

teacherPortalRouter.get(
  '/dashboard',
  requirePermission('teacher_portal', 'can_view'),
  teacherPortalService.getDashboard,
);
teacherPortalRouter.get(
  '/courses-batches',
  requirePermission(['courses', 'batches', 'teacher_portal'], 'can_view'),
  teacherPortalService.getCoursesAndBatches,
);
teacherPortalRouter.get(
  '/timetable',
  requireAnyPermission([['teacher_portal', 'can_view'], ['timetable', 'can_view'], ['menu.timetable_management', 'can_view']]),
  teacherPortalService.getTimetable,
);
teacherPortalRouter.get(
  '/substitution-requests',
  requirePermission('teacher_portal', 'can_view'),
  timetableSubstitutionService.listMyRequests,
);
teacherPortalRouter.patch(
  '/substitution-requests/:substitutionId',
  requirePermission('teacher_portal', 'can_edit'),
  timetableSubstitutionService.respondToRequest,
);
teacherPortalRouter.get(
  '/teaching-sessions',
  requireAnyPermission([['teacher_portal', 'can_view'], ['timetable', 'can_view'], ['menu.timetable_management', 'can_view']]),
  payrollService.listMyTeachingSessions,
);
teacherPortalRouter.post(
  '/teaching-sessions',
  requirePermission('teacher_portal', 'can_add'),
  payrollService.submitTeachingSession,
);
teacherPortalRouter.get(
  '/students',
  requirePermission('teacher_portal', 'can_view'),
  requirePermission('students', 'can_view'),
  teacherPortalService.getMyStudents,
);
teacherPortalRouter.get(
  '/performance',
  requirePermission('teacher_portal', 'can_view'),
  requirePermission('examinations', 'can_view'),
  teacherPortalService.getPerformanceTracking,
);

teacherPortalRouter.get(
  '/study-materials',
  requirePermission('teacher_portal', 'can_view'),
  teacherPortalService.listStudyMaterials,
);
teacherPortalRouter.post(
  '/study-materials',
  requirePermission('teacher_portal', 'can_add'),
  uploadStudyMaterial.single('file'),
  teacherPortalService.createStudyMaterial,
);
teacherPortalRouter.delete(
  '/study-materials/:id',
  requirePermission('teacher_portal', 'can_delete'),
  teacherPortalService.deleteStudyMaterial,
);

export default teacherPortalRouter;
