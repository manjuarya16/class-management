import { Router } from 'express';
import { jwtAuth } from '@src/passport/passport';
import { requireAnyPermission, requirePermission, requireRecordScope } from '@src/middleware/requireTenantPermission';
import feeManagementService from '@src/services/feeManagementService';

const feeRouter = Router();

// Student Fee Overview, Configuration & Adjustments
feeRouter.get('/student/:studentId/summary', jwtAuth, requireAnyPermission([['fees', 'can_view'], ['students', 'can_view']]), requireRecordScope('student', 'studentId'), feeManagementService.getStudentFeeOverview);
feeRouter.post('/student/:studentId/items', jwtAuth, requirePermission('fees', 'can_edit'), requireRecordScope('student', 'studentId'), feeManagementService.saveStudentFeeItems);
feeRouter.post('/student/:studentId/plan', jwtAuth, requirePermission('fees', 'can_edit'), requireRecordScope('student', 'studentId'), feeManagementService.saveStudentFeePlan);
feeRouter.post('/student/:studentId/adjustments', jwtAuth, requirePermission('fees', 'can_edit'), requireRecordScope('student', 'studentId'), feeManagementService.addAdjustment);
feeRouter.delete('/adjustments/:id', jwtAuth, requirePermission('fees', 'can_delete'), requireRecordScope('adjustment'), feeManagementService.voidAdjustment);

// Payment Collection, Edit/Correction, Void & Late Fees
feeRouter.post('/collect', jwtAuth, requireAnyPermission([['fees', 'can_add'], ['fees', 'can_edit']]), feeManagementService.collectPayment);
feeRouter.patch('/payments/:paymentId', jwtAuth, requirePermission('fees', 'can_edit'), requireRecordScope('payment', 'paymentId'), feeManagementService.updatePayment);
feeRouter.post('/payments/:paymentId/clearance', jwtAuth, requirePermission('fees', 'can_edit'), requireRecordScope('payment', 'paymentId'), feeManagementService.clearOrBouncePayment);
feeRouter.post('/payments/:paymentId/check-status', jwtAuth, requirePermission('fees', 'can_edit'), requireRecordScope('payment', 'paymentId'), feeManagementService.checkOnlinePaymentStatus);
feeRouter.post('/payments/:paymentId/cancel', jwtAuth, requirePermission('fees', 'can_delete'), requireRecordScope('payment', 'paymentId'), feeManagementService.cancelPayment);
feeRouter.post('/apply-late-fees', jwtAuth, requirePermission('fees', 'can_edit'), feeManagementService.applyLateFees);

// Central Ledger, Dues, Reminders & Reports
feeRouter.get('/ledger', jwtAuth, requireAnyPermission([['fees', 'can_view'], ['finance', 'can_view']]), feeManagementService.listLedger);
feeRouter.get('/dues', jwtAuth, requireAnyPermission([['fees', 'can_view'], ['finance', 'can_view']]), feeManagementService.listOutstandingDues);
feeRouter.post('/reminders/send', jwtAuth, requireAnyPermission([['fees', 'can_edit'], ['communication', 'can_add']]), feeManagementService.sendReminders);
feeRouter.get('/reminders/logs', jwtAuth, requireAnyPermission([['fees', 'can_view'], ['communication', 'can_view']]), feeManagementService.listReminderLogs);
feeRouter.get('/reports/collection', jwtAuth, requireAnyPermission([['fees', 'can_view'], ['finance', 'can_view'], ['reports', 'can_view']]), feeManagementService.getCollectionReport);
feeRouter.get('/reports/summary', jwtAuth, requireAnyPermission([['fees', 'can_view'], ['finance', 'can_view'], ['reports', 'can_view'], ['dashboard', 'can_view']]), feeManagementService.getSummaryReport);

export default feeRouter;
