import { Router } from 'express';
import validateZodBody from '@src/middleware/validateZodBody';
import { jwtAuth } from '@src/passport/passport';
import { requirePermission } from '@src/middleware/requireTenantPermission';
import { assignmentGradeSchema, assignmentInputSchema, assignmentStatusSchema } from '@src/schemas/assignmentSchema';
import assignmentService from '@src/services/assignmentService';

const assignmentRouter = Router();

assignmentRouter.get('/options', jwtAuth, requirePermission('learning', 'can_view'), assignmentService.options);
assignmentRouter.get('/', jwtAuth, requirePermission('learning', 'can_view'), assignmentService.list);
assignmentRouter.post('/', jwtAuth, requirePermission('learning', 'can_add'), validateZodBody(assignmentInputSchema), assignmentService.create);
assignmentRouter.put('/:id', jwtAuth, requirePermission('learning', 'can_edit'), validateZodBody(assignmentInputSchema), assignmentService.update);
assignmentRouter.post('/:id/publish', jwtAuth, requirePermission('learning', 'can_edit'), assignmentService.publish);
assignmentRouter.patch('/:id/status', jwtAuth, requirePermission('learning', 'can_edit'), validateZodBody(assignmentStatusSchema), assignmentService.updateStatus);
assignmentRouter.delete('/:id', jwtAuth, requirePermission('learning', 'can_delete'), assignmentService.remove);
assignmentRouter.get('/:id/submissions', jwtAuth, requirePermission('learning', 'can_view'), assignmentService.listSubmissions);
assignmentRouter.put(
  '/:id/submissions/:submissionId/grade',
  jwtAuth,
  requirePermission('learning', 'can_edit'),
  validateZodBody(assignmentGradeSchema),
  assignmentService.gradeSubmission,
);
assignmentRouter.get('/:id/files/:fileId', jwtAuth, requirePermission('learning', 'can_view'), assignmentService.downloadStaffFile);

export default assignmentRouter;
