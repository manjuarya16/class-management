import { Router } from 'express';
import { jwtAuth } from '@src/passport/passport';
import { requirePermission } from '@src/middleware/requireTenantPermission';
import paymentGatewayService from '@src/services/paymentGatewayService';
import platformPackagePaymentService from '@src/services/platformPackagePaymentService';
import validateZodBody from '@src/middleware/validateZodBody';
import {
  createPlatformPackageOrderSchema,
  submitPlatformPackageOfflinePaymentSchema,
  verifyPlatformPackagePaymentSchema,
} from '@src/schemas/platformPackagePaymentSchema';

const paymentGatewayRouter = Router();

paymentGatewayRouter.use(jwtAuth);

paymentGatewayRouter.get('/', requirePermission('settings', 'can_view'), paymentGatewayService.get);
paymentGatewayRouter.put('/', requirePermission('settings', 'can_edit'), paymentGatewayService.save);
paymentGatewayRouter.post('/test', requirePermission('settings', 'can_edit'), paymentGatewayService.test);
paymentGatewayRouter.get('/package/current', requirePermission('settings', 'can_view'), platformPackagePaymentService.getCurrent);
paymentGatewayRouter.get('/package/installments', requirePermission('settings', 'can_view'), platformPackagePaymentService.getInstallments);
paymentGatewayRouter.get('/package/:id/offline-proof', requirePermission('settings', 'can_view'), platformPackagePaymentService.getInstituteOfflineProof);
paymentGatewayRouter.post(
  '/package/create-order',
  requirePermission('settings', 'can_edit'),
  validateZodBody(createPlatformPackageOrderSchema),
  platformPackagePaymentService.createOrder
);
paymentGatewayRouter.post(
  '/package/offline-payment',
  requirePermission('settings', 'can_edit'),
  validateZodBody(submitPlatformPackageOfflinePaymentSchema),
  platformPackagePaymentService.submitOfflinePayment
);
paymentGatewayRouter.post(
  '/package/verify',
  requirePermission('settings', 'can_edit'),
  validateZodBody(verifyPlatformPackagePaymentSchema),
  platformPackagePaymentService.verifyPayment
);

export default paymentGatewayRouter;
