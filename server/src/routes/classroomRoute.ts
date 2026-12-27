import { Router } from 'express';
import validateZodBody from '@src/middleware/validateZodBody';
import { jwtAuth } from '@src/passport/passport';
import { requireAnyPermission } from '@src/middleware/requireTenantPermission';
import { classroomInputSchema } from '@src/schemas/classroomSchema';
import classroomService from '@src/services/classroomService';

const classroomRouter = Router();

const classroomView = requireAnyPermission([['courses', 'can_view'], ['batches', 'can_view'], ['dashboard', 'can_view']]);
const classroomAdd = requireAnyPermission([['courses', 'can_add'], ['batches', 'can_add']]);
const classroomEdit = requireAnyPermission([['courses', 'can_edit'], ['batches', 'can_edit']]);
const classroomDelete = requireAnyPermission([['courses', 'can_delete'], ['batches', 'can_delete']]);

classroomRouter.get('/', jwtAuth, classroomView, classroomService.list);
classroomRouter.get('/:id', jwtAuth, classroomView, classroomService.get);
classroomRouter.post('/', jwtAuth, classroomAdd, validateZodBody(classroomInputSchema), classroomService.create);
classroomRouter.put('/:id', jwtAuth, classroomEdit, validateZodBody(classroomInputSchema), classroomService.update);
classroomRouter.delete('/:id', jwtAuth, classroomDelete, classroomService.remove);

export default classroomRouter;
