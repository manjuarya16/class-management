"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const passport_1 = require("@src/passport/passport");
const requireTenantPermission_1 = require("@src/middleware/requireTenantPermission");
const systemSettingsService_1 = __importDefault(require("@src/services/systemSettingsService"));
const systemSettingsRouter = (0, express_1.Router)();
systemSettingsRouter.use(passport_1.jwtAuth);
systemSettingsRouter.get('/', (0, requireTenantPermission_1.requirePermission)('settings', 'can_view'), systemSettingsService_1.default.getAll);
systemSettingsRouter.get('/export', (0, requireTenantPermission_1.requirePermission)('settings', 'can_view'), systemSettingsService_1.default.exportData);
systemSettingsRouter.post('/import/holidays', (0, requireTenantPermission_1.requirePermission)('settings', 'can_add'), systemSettingsService_1.default.importHolidays);
systemSettingsRouter.post('/holidays', (0, requireTenantPermission_1.requirePermission)('settings', 'can_add'), systemSettingsService_1.default.createHoliday);
systemSettingsRouter.put('/holidays/:id', (0, requireTenantPermission_1.requirePermission)('settings', 'can_edit'), systemSettingsService_1.default.updateHoliday);
systemSettingsRouter.delete('/holidays/:id', (0, requireTenantPermission_1.requirePermission)('settings', 'can_delete'), systemSettingsService_1.default.deleteHoliday);
systemSettingsRouter.post('/document-requirements', (0, requireTenantPermission_1.requirePermission)('settings', 'can_add'), systemSettingsService_1.default.createDocumentRequirement);
systemSettingsRouter.put('/document-requirements/:id', (0, requireTenantPermission_1.requirePermission)('settings', 'can_edit'), systemSettingsService_1.default.updateDocumentRequirement);
systemSettingsRouter.delete('/document-requirements/:id', (0, requireTenantPermission_1.requirePermission)('settings', 'can_delete'), systemSettingsService_1.default.deleteDocumentRequirement);
systemSettingsRouter.put('/:section', (0, requireTenantPermission_1.requirePermission)('settings', 'can_edit'), systemSettingsService_1.default.updateSection);
exports.default = systemSettingsRouter;
//# sourceMappingURL=systemSettingsRoute.js.map