import { Router } from 'express';
import { jwtAuth } from '@src/passport/passport';
import { requirePermission } from '@src/middleware/requireTenantPermission';
import reportsService from '@src/services/reportsService';

const reportRouter = Router();

reportRouter.use(jwtAuth);
reportRouter.get('/filters', requirePermission('reports', 'can_view'), reportsService.getFilterOptions);
reportRouter.get('/run', requirePermission('reports', 'can_view'), reportsService.runReport);

export default reportRouter;
