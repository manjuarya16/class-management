import { Router } from 'express';
import validateZodBody from '@src/middleware/validateZodBody';
import { jwtAuth } from '@src/passport/passport';
import { requireAnyPermission, requirePermission } from '@src/middleware/requireTenantPermission';
import {
  announcementInputSchema,
  announcementStatusSchema,
  announcementUpdateSchema,
} from '@src/schemas/announcementSchema';
import announcementService from '@src/services/announcementService';

const announcementRouter = Router();

const viewAnnouncement = requireAnyPermission([['communication', 'can_view'], ['dashboard', 'can_view']]);

announcementRouter.get('/', jwtAuth, viewAnnouncement, announcementService.list);
announcementRouter.post('/', jwtAuth, requirePermission('communication', 'can_add'), validateZodBody(announcementInputSchema), announcementService.create);
announcementRouter.get('/:id', jwtAuth, viewAnnouncement, announcementService.getById);
announcementRouter.put('/:id', jwtAuth, requirePermission('communication', 'can_edit'), validateZodBody(announcementUpdateSchema), announcementService.update);
announcementRouter.patch('/:id/status', jwtAuth, requirePermission('communication', 'can_edit'), validateZodBody(announcementStatusSchema), announcementService.updateStatus);
announcementRouter.delete('/:id', jwtAuth, requirePermission('communication', 'can_delete'), announcementService.remove);

export default announcementRouter;
