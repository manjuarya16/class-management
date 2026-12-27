import { Router } from 'express';
import { jwtAuth } from '@src/passport/passport';
import { requireAnyPermission } from '@src/middleware/requireTenantPermission';
import dashboardService from '@src/services/dashboardService';

const dashboardRouter = Router();

dashboardRouter.use(jwtAuth);

dashboardRouter.get(
  '/overview',
  requireAnyPermission([
    ['dashboard', 'can_view'],
    ['reports', 'can_view'],
    ['branches', 'can_view'],
    ['students', 'can_view'],
    ['admissions', 'can_view'],
    ['enquiries', 'can_view'],
    ['fees', 'can_view'],
    ['finance', 'can_view'],
    ['attendance', 'can_view'],
    ['courses', 'can_view'],
    ['batches', 'can_view'],
    ['exams', 'can_view'],
    ['staff', 'can_view'],
  ]),
  dashboardService.getOverview,
);

export default dashboardRouter;
