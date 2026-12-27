"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const passport_1 = require("@src/passport/passport");
const requireTenantPermission_1 = require("@src/middleware/requireTenantPermission");
const dashboardService_1 = __importDefault(require("@src/services/dashboardService"));
const dashboardRouter = (0, express_1.Router)();
dashboardRouter.use(passport_1.jwtAuth);
dashboardRouter.get('/overview', (0, requireTenantPermission_1.requireAnyPermission)([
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
]), dashboardService_1.default.getOverview);
exports.default = dashboardRouter;
//# sourceMappingURL=dashboardRoute.js.map