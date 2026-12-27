"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const passport_1 = require("@src/passport/passport");
const requireTenantPermission_1 = require("@src/middleware/requireTenantPermission");
const batchService_1 = __importDefault(require("@src/services/batchService"));
const batchRouter = (0, express_1.Router)();
const batchView = (0, requireTenantPermission_1.requireAnyPermission)([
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
batchRouter.get('/reports/utilization', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['batches', 'can_view'], ['reports', 'can_view'], ['branches', 'can_view']]), batchService_1.default.getUtilizationReport);
// Institute-wide Enrolled Students & Eligible Candidates
batchRouter.get('/students/all', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['batches', 'can_view'], ['students', 'can_view']]), batchService_1.default.listAllStudents);
batchRouter.get('/students/eligible', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['batches', 'can_view'], ['students', 'can_view']]), batchService_1.default.getEligibleStudentsForEnrollment);
// Batches
batchRouter.get('/', passport_1.jwtAuth, batchView, batchService_1.default.list);
batchRouter.get('/:id', passport_1.jwtAuth, batchView, (0, requireTenantPermission_1.requireRecordScope)('batch'), batchService_1.default.getById);
batchRouter.post('/', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('batches', 'can_add'), batchService_1.default.create);
batchRouter.put('/:id', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('batches', 'can_edit'), (0, requireTenantPermission_1.requireRecordScope)('batch'), batchService_1.default.update);
batchRouter.patch('/:id/status', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('batches', 'can_edit'), (0, requireTenantPermission_1.requireRecordScope)('batch'), batchService_1.default.updateStatus);
batchRouter.delete('/:id', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('batches', 'can_delete'), (0, requireTenantPermission_1.requireRecordScope)('batch'), batchService_1.default.delete);
// Students inside Batch & Transfer
batchRouter.get('/:id/students', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['batches', 'can_view'], ['students', 'can_view']]), (0, requireTenantPermission_1.requireRecordScope)('batch'), batchService_1.default.listStudents);
batchRouter.post('/:id/enroll', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('batches', 'can_edit'), (0, requireTenantPermission_1.requireRecordScope)('batch'), batchService_1.default.enrollStudent);
batchRouter.post('/:id/transfer', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('batches', 'can_edit'), (0, requireTenantPermission_1.requireRecordScope)('batch'), batchService_1.default.transferStudent);
exports.default = batchRouter;
//# sourceMappingURL=batchRoute.js.map