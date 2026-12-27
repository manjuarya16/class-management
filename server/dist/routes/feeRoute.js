"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const passport_1 = require("@src/passport/passport");
const requireTenantPermission_1 = require("@src/middleware/requireTenantPermission");
const feeManagementService_1 = __importDefault(require("@src/services/feeManagementService"));
const feeRouter = (0, express_1.Router)();
// Discount & Scholarship Schemes
feeRouter.get('/discounts', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['fees', 'can_view'], ['finance', 'can_view']]), feeManagementService_1.default.listDiscounts);
feeRouter.post('/discounts', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('fees', 'can_add'), feeManagementService_1.default.createDiscount);
feeRouter.put('/discounts/:id', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('fees', 'can_edit'), feeManagementService_1.default.updateDiscount);
feeRouter.delete('/discounts/:id', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('fees', 'can_delete'), feeManagementService_1.default.deleteDiscount);
// Student Fee Overview, Configuration & Adjustments
feeRouter.get('/student/:studentId/summary', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['fees', 'can_view'], ['students', 'can_view']]), (0, requireTenantPermission_1.requireRecordScope)('student', 'studentId'), feeManagementService_1.default.getStudentFeeOverview);
feeRouter.post('/student/:studentId/items', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('fees', 'can_edit'), (0, requireTenantPermission_1.requireRecordScope)('student', 'studentId'), feeManagementService_1.default.saveStudentFeeItems);
feeRouter.post('/student/:studentId/plan', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('fees', 'can_edit'), (0, requireTenantPermission_1.requireRecordScope)('student', 'studentId'), feeManagementService_1.default.saveStudentFeePlan);
feeRouter.post('/student/:studentId/adjustments', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('fees', 'can_edit'), (0, requireTenantPermission_1.requireRecordScope)('student', 'studentId'), feeManagementService_1.default.addAdjustment);
feeRouter.delete('/adjustments/:id', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('fees', 'can_delete'), (0, requireTenantPermission_1.requireRecordScope)('adjustment'), feeManagementService_1.default.voidAdjustment);
// Payment Collection, Edit/Correction, Void & Late Fees
feeRouter.post('/collect', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['fees', 'can_add'], ['fees', 'can_edit']]), feeManagementService_1.default.collectPayment);
feeRouter.patch('/payments/:paymentId', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('fees', 'can_edit'), (0, requireTenantPermission_1.requireRecordScope)('payment', 'paymentId'), feeManagementService_1.default.updatePayment);
feeRouter.post('/payments/:paymentId/clearance', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('fees', 'can_edit'), (0, requireTenantPermission_1.requireRecordScope)('payment', 'paymentId'), feeManagementService_1.default.clearOrBouncePayment);
feeRouter.post('/payments/:paymentId/check-status', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('fees', 'can_edit'), (0, requireTenantPermission_1.requireRecordScope)('payment', 'paymentId'), feeManagementService_1.default.checkOnlinePaymentStatus);
feeRouter.post('/payments/:paymentId/cancel', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('fees', 'can_delete'), (0, requireTenantPermission_1.requireRecordScope)('payment', 'paymentId'), feeManagementService_1.default.cancelPayment);
feeRouter.post('/apply-late-fees', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('fees', 'can_edit'), feeManagementService_1.default.applyLateFees);
// Central Ledger, Dues, Reminders & Reports
feeRouter.get('/ledger', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['fees', 'can_view'], ['finance', 'can_view']]), feeManagementService_1.default.listLedger);
feeRouter.get('/dues', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['fees', 'can_view'], ['finance', 'can_view']]), feeManagementService_1.default.listOutstandingDues);
feeRouter.post('/reminders/send', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['fees', 'can_edit'], ['communication', 'can_add']]), feeManagementService_1.default.sendReminders);
feeRouter.get('/reminders/logs', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['fees', 'can_view'], ['communication', 'can_view']]), feeManagementService_1.default.listReminderLogs);
feeRouter.get('/reports/collection', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['fees', 'can_view'], ['finance', 'can_view'], ['reports', 'can_view']]), feeManagementService_1.default.getCollectionReport);
feeRouter.get('/reports/summary', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['fees', 'can_view'], ['finance', 'can_view'], ['reports', 'can_view'], ['dashboard', 'can_view']]), feeManagementService_1.default.getSummaryReport);
exports.default = feeRouter;
//# sourceMappingURL=feeRoute.js.map