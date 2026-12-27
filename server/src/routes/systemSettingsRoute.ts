import { Router } from 'express';
import { jwtAuth } from '@src/passport/passport';
import { requirePermission } from '@src/middleware/requireTenantPermission';
import systemSettingsService from '@src/services/systemSettingsService';

const systemSettingsRouter = Router();

systemSettingsRouter.use(jwtAuth);

systemSettingsRouter.get('/', requirePermission('settings', 'can_view'), systemSettingsService.getAll);
systemSettingsRouter.get('/export', requirePermission('settings', 'can_view'), systemSettingsService.exportData);
systemSettingsRouter.post('/import/holidays', requirePermission('settings', 'can_add'), systemSettingsService.importHolidays);

systemSettingsRouter.post('/holidays', requirePermission('settings', 'can_add'), systemSettingsService.createHoliday);
systemSettingsRouter.put('/holidays/:id', requirePermission('settings', 'can_edit'), systemSettingsService.updateHoliday);
systemSettingsRouter.delete('/holidays/:id', requirePermission('settings', 'can_delete'), systemSettingsService.deleteHoliday);

systemSettingsRouter.post('/document-requirements', requirePermission('settings', 'can_add'), systemSettingsService.createDocumentRequirement);
systemSettingsRouter.put('/document-requirements/:id', requirePermission('settings', 'can_edit'), systemSettingsService.updateDocumentRequirement);
systemSettingsRouter.delete('/document-requirements/:id', requirePermission('settings', 'can_delete'), systemSettingsService.deleteDocumentRequirement);

systemSettingsRouter.put('/:section', requirePermission('settings', 'can_edit'), systemSettingsService.updateSection);

export default systemSettingsRouter;
