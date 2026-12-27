"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const branchService_1 = __importDefault(require("@src/services/branchService"));
const passport_1 = require("@src/passport/passport");
const requireTenantPermission_1 = require("@src/middleware/requireTenantPermission");
const branchRouter = (0, express_1.Router)();
// Protect all branch endpoints with authentication
branchRouter.use(passport_1.jwtAuth);
// Branches CRUD (allow dropdown reads for course/batch/student/admission viewers when ?for_dropdown=true)
branchRouter.get('/', (req, res, next) => {
    if (String(req.query.for_dropdown || '').toLowerCase() === 'true') {
        return (0, requireTenantPermission_1.requireAnyPermission)([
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
    return (0, requireTenantPermission_1.requirePermission)('branches', 'can_view')(req, res, next);
}, branchService_1.default.getBranches);
branchRouter.post('/', (0, requireTenantPermission_1.requirePermission)('branches', 'can_add'), branchService_1.default.createBranch);
branchRouter.get('/multi-branch-summary', (0, requireTenantPermission_1.requireAnyPermission)([
    ['branches', 'can_view'],
    ['dashboard', 'can_view'],
    ['reports', 'can_view'],
]), branchService_1.default.getMultiBranchSummary);
branchRouter.get('/operational-reports', (0, requireTenantPermission_1.requireAnyPermission)([
    ['branches', 'can_view'],
    ['dashboard', 'can_view'],
    ['reports', 'can_view'],
]), branchService_1.default.getOperationalReports);
branchRouter.put('/:id', (0, requireTenantPermission_1.requirePermission)('branches', 'can_edit'), branchService_1.default.updateBranch);
branchRouter.delete('/:id', (0, requireTenantPermission_1.requirePermission)('branches', 'can_delete'), branchService_1.default.deleteBranch);
// Inter-branch transfers
branchRouter.get('/transfers/history', (0, requireTenantPermission_1.requireAnyPermission)([
    ['branches', 'can_view'],
    ['students', 'can_view'],
]), branchService_1.default.getBranchTransfers);
branchRouter.post('/transfers', (0, requireTenantPermission_1.requireAnyPermission)([
    ['branches', 'can_edit'],
    ['students', 'can_edit'],
]), branchService_1.default.transferStudent);
// Branch Income & Expenses
branchRouter.get('/finance/transactions', (0, requireTenantPermission_1.requireAnyPermission)([
    ['finance', 'can_view'],
    ['fees', 'can_view'],
    ['reports', 'can_view'],
]), branchService_1.default.listBranchTransactions);
branchRouter.post('/finance/transactions', (0, requireTenantPermission_1.requirePermission)('finance', 'can_add'), branchService_1.default.createBranchTransaction);
branchRouter.put('/finance/transactions/:id', (0, requireTenantPermission_1.requirePermission)('finance', 'can_edit'), branchService_1.default.updateBranchTransaction);
branchRouter.delete('/finance/transactions/:id', (0, requireTenantPermission_1.requirePermission)('finance', 'can_delete'), branchService_1.default.deleteBranchTransaction);
exports.default = branchRouter;
//# sourceMappingURL=branchRoute.js.map