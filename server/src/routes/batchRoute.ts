import { Router } from 'express';
import { jwtAuth } from '@src/passport/passport';
import { requireAnyPermission, requirePermission, requireRecordScope } from '@src/middleware/requireTenantPermission';
import batchService from '@src/services/batchService';

const batchRouter = Router();

const batchView = requireAnyPermission([
  ['batches', 'can_view'],
  ['courses', 'can_view'],
  ['admissions', 'can_view'],
  ['students', 'can_view'],
  ['attendance', 'can_view'],
  ['examinations', 'can_view'],
  ['learning', 'can_view'],
  ['branches', 'can_view'],
  ['reports', 'can_view'],
  ['dashboard', 'can_view'],
]);

// Capacity & Utilization Analytics
batchRouter.get('/reports/utilization', jwtAuth, requireAnyPermission([['batches', 'can_view'], ['reports', 'can_view'], ['branches', 'can_view']]), batchService.getUtilizationReport);

// Institute-wide Enrolled Students & Eligible Candidates
batchRouter.get('/students/all', jwtAuth, requireAnyPermission([['batches', 'can_view'], ['students', 'can_view']]), batchService.listAllStudents);
batchRouter.get('/students/eligible', jwtAuth, requireAnyPermission([['batches', 'can_view'], ['students', 'can_view']]), batchService.getEligibleStudentsForEnrollment);

// Batches
batchRouter.get('/', jwtAuth, batchView, batchService.list);
batchRouter.get('/:id', jwtAuth, batchView, requireRecordScope('batch'), batchService.getById);
batchRouter.post('/', jwtAuth, requirePermission('batches', 'can_add'), batchService.create);
batchRouter.put('/:id', jwtAuth, requirePermission('batches', 'can_edit'), requireRecordScope('batch'), batchService.update);
batchRouter.patch('/:id/status', jwtAuth, requirePermission('batches', 'can_edit'), requireRecordScope('batch'), batchService.updateStatus);
batchRouter.delete('/:id', jwtAuth, requirePermission('batches', 'can_delete'), requireRecordScope('batch'), batchService.delete);

// Students inside Batch & Transfer
batchRouter.get('/:id/students', jwtAuth, requireAnyPermission([['batches', 'can_view'], ['students', 'can_view']]), requireRecordScope('batch'), batchService.listStudents);
batchRouter.post('/:id/enroll', jwtAuth, requirePermission('batches', 'can_edit'), requireRecordScope('batch'), batchService.enrollStudent);
batchRouter.post('/:id/transfer', jwtAuth, requirePermission('batches', 'can_edit'), requireRecordScope('batch'), batchService.transferStudent);

export default batchRouter;
