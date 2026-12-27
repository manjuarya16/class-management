import { Router } from 'express';
import validateZodBody from '@src/middleware/validateZodBody';
import { jwtAuth } from '@src/passport/passport';
import { requireAnyPermission, requirePermission } from '@src/middleware/requireTenantPermission';
import { examTypeInputSchema } from '@src/schemas/examTypeSchema';
import examTypeService from '@src/services/examTypeService';

const examTypeRouter = Router();
const examView = requireAnyPermission([['examinations', 'can_view'], ['courses', 'can_view'], ['dashboard', 'can_view']]);

examTypeRouter.get('/', jwtAuth, examView, examTypeService.list);
examTypeRouter.post('/', jwtAuth, requirePermission('examinations', 'can_add'), validateZodBody(examTypeInputSchema), examTypeService.create);
examTypeRouter.put('/:id', jwtAuth, requirePermission('examinations', 'can_edit'), validateZodBody(examTypeInputSchema), examTypeService.update);
examTypeRouter.delete('/:id', jwtAuth, requirePermission('examinations', 'can_delete'), examTypeService.remove);

export default examTypeRouter;
