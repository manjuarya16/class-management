"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const passport_1 = require("@src/passport/passport");
const requireTenantPermission_1 = require("@src/middleware/requireTenantPermission");
const paymentGatewayService_1 = __importDefault(require("@src/services/paymentGatewayService"));
const platformPackagePaymentService_1 = __importDefault(require("@src/services/platformPackagePaymentService"));
const validateZodBody_1 = __importDefault(require("@src/middleware/validateZodBody"));
const platformPackagePaymentSchema_1 = require("@src/schemas/platformPackagePaymentSchema");
const paymentGatewayRouter = (0, express_1.Router)();
paymentGatewayRouter.use(passport_1.jwtAuth);
paymentGatewayRouter.get('/', (0, requireTenantPermission_1.requirePermission)('settings', 'can_view'), paymentGatewayService_1.default.get);
paymentGatewayRouter.put('/', (0, requireTenantPermission_1.requirePermission)('settings', 'can_edit'), paymentGatewayService_1.default.save);
paymentGatewayRouter.post('/test', (0, requireTenantPermission_1.requirePermission)('settings', 'can_edit'), paymentGatewayService_1.default.test);
paymentGatewayRouter.get('/package/current', (0, requireTenantPermission_1.requirePermission)('settings', 'can_view'), platformPackagePaymentService_1.default.getCurrent);
paymentGatewayRouter.get('/package/installments', (0, requireTenantPermission_1.requirePermission)('settings', 'can_view'), platformPackagePaymentService_1.default.getInstallments);
paymentGatewayRouter.get('/package/:id/offline-proof', (0, requireTenantPermission_1.requirePermission)('settings', 'can_view'), platformPackagePaymentService_1.default.getInstituteOfflineProof);
paymentGatewayRouter.post('/package/create-order', (0, requireTenantPermission_1.requirePermission)('settings', 'can_edit'), (0, validateZodBody_1.default)(platformPackagePaymentSchema_1.createPlatformPackageOrderSchema), platformPackagePaymentService_1.default.createOrder);
paymentGatewayRouter.post('/package/offline-payment', (0, requireTenantPermission_1.requirePermission)('settings', 'can_edit'), (0, validateZodBody_1.default)(platformPackagePaymentSchema_1.submitPlatformPackageOfflinePaymentSchema), platformPackagePaymentService_1.default.submitOfflinePayment);
paymentGatewayRouter.post('/package/verify', (0, requireTenantPermission_1.requirePermission)('settings', 'can_edit'), (0, validateZodBody_1.default)(platformPackagePaymentSchema_1.verifyPlatformPackagePaymentSchema), platformPackagePaymentService_1.default.verifyPayment);
exports.default = paymentGatewayRouter;
//# sourceMappingURL=paymentGatewayRoute.js.map