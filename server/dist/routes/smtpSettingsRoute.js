"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const passport_1 = require("@src/passport/passport");
const requireTenantPermission_1 = require("@src/middleware/requireTenantPermission");
const smtpSettingsService_1 = __importDefault(require("@src/services/smtpSettingsService"));
const smtpSettingsRouter = (0, express_1.Router)();
smtpSettingsRouter.use(passport_1.jwtAuth);
smtpSettingsRouter.get('/', (0, requireTenantPermission_1.requirePermission)('settings', 'can_view'), smtpSettingsService_1.default.get);
smtpSettingsRouter.put('/', (0, requireTenantPermission_1.requirePermission)('settings', 'can_edit'), smtpSettingsService_1.default.save);
smtpSettingsRouter.post('/test', (0, requireTenantPermission_1.requirePermission)('settings', 'can_edit'), smtpSettingsService_1.default.test);
smtpSettingsRouter.get('/templates', (0, requireTenantPermission_1.requirePermission)('settings', 'can_view'), smtpSettingsService_1.default.getTemplates);
smtpSettingsRouter.put('/templates', (0, requireTenantPermission_1.requirePermission)('settings', 'can_edit'), smtpSettingsService_1.default.saveTemplates);
smtpSettingsRouter.delete('/templates/:templateKey', (0, requireTenantPermission_1.requirePermission)('settings', 'can_delete'), smtpSettingsService_1.default.deleteTemplate);
exports.default = smtpSettingsRouter;
//# sourceMappingURL=smtpSettingsRoute.js.map