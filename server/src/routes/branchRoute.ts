import { Router } from 'express';
import branchService from '@src/services/branchService';
import { jwtAuth } from '@src/passport/passport';
import { requireAnyPermission, requirePermission } from '@src/middleware/requireTenantPermission';

const branchRouter = Router();

// Protect all branch endpoints with authentication
branchRouter.use(jwtAuth);

// Branches CRUD (allow dropdown reads for course/batch/student/admission viewers when ?for_dropdown=true)
branchRouter.get(
  '/',
  (req, res, next) => {
    if (String(req.query.for_dropdown || '').toLowerCase() === 'true') {
      return requireAnyPermission([
        ['branches', 'can_view'],
        ['courses', 'can_view'],
        ['batches', 'can_view'],
        ['students', 'can_view'],
        ['admissions', 'can_view'],
        ['fees', 'can_view'],
        ['finance', 'can_view'],
        ['attendance', 'can_view'],
        ['reports', 'can_view'],
      ])(req, res, next);
    }
    return requirePermission('branches', 'can_view')(req, res, next);
  },
  branchService.getBranches,
);
branchRouter.post('/', requirePermission('branches', 'can_add'), branchService.createBranch);
branchRouter.get(
  '/multi-branch-summary',
  requireAnyPermission([
    ['branches', 'can_view'],
    ['dashboard', 'can_view'],
    ['reports', 'can_view'],
  ]),
  branchService.getMultiBranchSummary,
);
branchRouter.get(
  '/operational-reports',
  requireAnyPermission([
    ['branches', 'can_view'],
    ['dashboard', 'can_view'],
    ['reports', 'can_view'],
  ]),
  branchService.getOperationalReports,
);
branchRouter.put('/:id', requirePermission('branches', 'can_edit'), branchService.updateBranch);
branchRouter.delete('/:id', requirePermission('branches', 'can_delete'), branchService.deleteBranch);

// Inter-branch transfers
branchRouter.get(
  '/transfers/history',
  requireAnyPermission([
    ['branches', 'can_view'],
    ['students', 'can_view'],
  ]),
  branchService.getBranchTransfers,
);
branchRouter.post(
  '/transfers',
  requireAnyPermission([
    ['branches', 'can_edit'],
    ['students', 'can_edit'],
  ]),
  branchService.transferStudent,
);

// Branch Income & Expenses
branchRouter.get(
  '/finance/transactions',
  requireAnyPermission([
    ['finance', 'can_view'],
    ['fees', 'can_view'],
    ['reports', 'can_view'],
  ]),
  branchService.listBranchTransactions,
);
branchRouter.post('/finance/transactions', requirePermission('finance', 'can_add'), branchService.createBranchTransaction);
branchRouter.put('/finance/transactions/:id', requirePermission('finance', 'can_edit'), branchService.updateBranchTransaction);
branchRouter.delete('/finance/transactions/:id', requirePermission('finance', 'can_delete'), branchService.deleteBranchTransaction);

export default branchRouter;
