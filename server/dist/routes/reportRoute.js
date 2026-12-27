"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const passport_1 = require("@src/passport/passport");
const requireTenantPermission_1 = require("@src/middleware/requireTenantPermission");
const reportsService_1 = __importDefault(require("@src/services/reportsService"));
const reportRouter = (0, express_1.Router)();
reportRouter.use(passport_1.jwtAuth);
reportRouter.get('/filters', (0, requireTenantPermission_1.requirePermission)('reports', 'can_view'), reportsService_1.default.getFilterOptions);
reportRouter.get('/run', (0, requireTenantPermission_1.requirePermission)('reports', 'can_view'), reportsService_1.default.runReport);
exports.default = reportRouter;
//# sourceMappingURL=reportRoute.js.map