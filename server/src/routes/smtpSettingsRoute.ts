import { Router } from 'express';
import { jwtAuth } from '@src/passport/passport';
import { requirePermission } from '@src/middleware/requireTenantPermission';
import smtpSettingsService from '@src/services/smtpSettingsService';

const smtpSettingsRouter = Router();
smtpSettingsRouter.use(jwtAuth);
smtpSettingsRouter.get('/', requirePermission('settings', 'can_view'), smtpSettingsService.get);
smtpSettingsRouter.put('/', requirePermission('settings', 'can_edit'), smtpSettingsService.save);
smtpSettingsRouter.post('/test', requirePermission('settings', 'can_edit'), smtpSettingsService.test);
smtpSettingsRouter.get('/templates', requirePermission('settings', 'can_view'), smtpSettingsService.getTemplates);
smtpSettingsRouter.put('/templates', requirePermission('settings', 'can_edit'), smtpSettingsService.saveTemplates);
smtpSettingsRouter.delete('/templates/:templateKey', requirePermission('settings', 'can_delete'), smtpSettingsService.deleteTemplate);

export default smtpSettingsRouter;
