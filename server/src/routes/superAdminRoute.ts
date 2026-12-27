import { Router } from 'express';
import superAdminAuthService from '@src/services/superAdminAuthService';
import adminInstitutionService from '@src/services/adminInstitutionService';
import superAdminModuleService from '@src/services/superAdminModuleService';
import platformBillingPaymentService from '@src/services/platformBillingPaymentService';
import platformPackagePaymentService from '@src/services/platformPackagePaymentService';
import platformPaymentGatewayService from '@src/services/platformPaymentGatewayService';
import checkSuperAdmin from '@src/middleware/checkSuperAdmin';
import requireSuperAdminPermission from '@src/middleware/requireSuperAdminPermission';
import requireSuperAdminModulePermission from '@src/middleware/requireSuperAdminModulePermission';
import validateZodBody from '@src/middleware/validateZodBody';
import { superAdminLoginSchema } from '@src/schemas/authSchemas';
import {
  changePasswordSchema,
  demoFollowUpSchema,
  demoRescheduleSchema,
  profileSchema,
  razorpayPaymentVerificationSchema,
  sendPlatformPaymentLinkSchema,
  updateTrialDaysSchema,
} from '@src/schemas/superAdminModuleSchemas';
import {
  createInstitutionSchema,
  updateInstitutionSchema,
} from '@src/schemas/institutionSchemas';
import { activateDemoRequestSchema } from '@src/schemas/superAdminModuleSchemas';
import { jwtAuth } from '@src/passport/passport';
import { reviewPlatformPackageOfflinePaymentSchema } from '@src/schemas/platformPackagePaymentSchema';

const superAdminRouter = Router();

superAdminRouter.post(
  '/login',
  validateZodBody(superAdminLoginSchema),
  superAdminAuthService.login
);
superAdminRouter.get(
  '/institutions',
  jwtAuth,
  checkSuperAdmin,
  requireSuperAdminPermission('platform.organizations.view'),
  adminInstitutionService.listInstitutions
);
superAdminRouter.post(
  '/institutions',
  jwtAuth,
  checkSuperAdmin,
  requireSuperAdminPermission('platform.organizations.create'),
  validateZodBody(createInstitutionSchema),
  adminInstitutionService.createInstitution
);
superAdminRouter.get(
  '/institutions/:id',
  jwtAuth,
  checkSuperAdmin,
  requireSuperAdminPermission('platform.organizations.view'),
  adminInstitutionService.getInstitution
);
superAdminRouter.post(
  '/institutions/:id/tenant-access',
  jwtAuth,
  checkSuperAdmin,
  requireSuperAdminPermission('platform.organizations.view'),
  adminInstitutionService.createTenantAccess
);
superAdminRouter.put(
  '/institutions/:id',
  jwtAuth,
  checkSuperAdmin,
  requireSuperAdminPermission('platform.organizations.edit'),
  validateZodBody(updateInstitutionSchema),
  adminInstitutionService.updateInstitution
);
superAdminRouter.get(
  '/organizations',
  jwtAuth,
  checkSuperAdmin,
  requireSuperAdminPermission('platform.organizations.view'),
  adminInstitutionService.listInstitutions
);
superAdminRouter.post(
  '/organizations',
  jwtAuth,
  checkSuperAdmin,
  requireSuperAdminPermission('platform.organizations.create'),
  validateZodBody(createInstitutionSchema),
  adminInstitutionService.createInstitution
);
superAdminRouter.get(
  '/organizations/:id',
  jwtAuth,
  checkSuperAdmin,
  requireSuperAdminPermission('platform.organizations.view'),
  adminInstitutionService.getInstitution
);
superAdminRouter.put(
  '/organizations/:id',
  jwtAuth,
  checkSuperAdmin,
  requireSuperAdminPermission('platform.organizations.edit'),
  validateZodBody(updateInstitutionSchema),
  adminInstitutionService.updateInstitution
);

superAdminRouter.get(
  '/payment-gateway',
  jwtAuth,
  checkSuperAdmin,
  requireSuperAdminPermission('platform.payments.view'),
  platformPaymentGatewayService.get
);
superAdminRouter.put(
  '/payment-gateway',
  jwtAuth,
  checkSuperAdmin,
  requireSuperAdminPermission('platform.payments.edit'),
  platformPaymentGatewayService.save
);
superAdminRouter.post(
  '/payment-gateway/test',
  jwtAuth,
  checkSuperAdmin,
  requireSuperAdminPermission('platform.payments.edit'),
  platformPaymentGatewayService.test
);

superAdminRouter.get(
  '/modules/domains/:id/pending-invoices',
  jwtAuth,
  checkSuperAdmin,
  requireSuperAdminPermission('platform.payments.edit'),
  platformBillingPaymentService.listPendingInvoices
);
superAdminRouter.post(
  '/modules/domains/:id/payment-link',
  jwtAuth,
  checkSuperAdmin,
  requireSuperAdminPermission('platform.payments.edit'),
  validateZodBody(sendPlatformPaymentLinkSchema),
  platformBillingPaymentService.sendPaymentLink
);
superAdminRouter.post(
  '/billing/payments/:id/order',
  jwtAuth,
  checkSuperAdmin,
  requireSuperAdminPermission('platform.payments.edit'),
  platformBillingPaymentService.createOrder
);
superAdminRouter.post(
  '/billing/payments/:id/verify',
  jwtAuth,
  checkSuperAdmin,
  requireSuperAdminPermission('platform.payments.edit'),
  validateZodBody(razorpayPaymentVerificationSchema),
  platformBillingPaymentService.verifyPayment
);
superAdminRouter.get(
  '/billing/payments/:id/offline-proof',
  jwtAuth,
  checkSuperAdmin,
  requireSuperAdminPermission('platform.payments.edit'),
  platformPackagePaymentService.getOfflineProof
);
superAdminRouter.post(
  '/billing/payments/:id/offline-proof/review',
  jwtAuth,
  checkSuperAdmin,
  requireSuperAdminPermission('platform.payments.edit'),
  validateZodBody(reviewPlatformPackageOfflinePaymentSchema),
  platformPackagePaymentService.reviewOfflinePayment
);

superAdminRouter.get(
  '/notifications/feed',
  jwtAuth,
  checkSuperAdmin,
  requireSuperAdminPermission('platform.notifications.view'),
  superAdminModuleService.getNotificationFeed
);

superAdminRouter.get(
  '/modules/:moduleKey',
  jwtAuth,
  checkSuperAdmin,
  requireSuperAdminModulePermission('view'),
  superAdminModuleService.list
);
superAdminRouter.get(
  '/modules/:moduleKey/options/:resource',
  jwtAuth,
  checkSuperAdmin,
  requireSuperAdminModulePermission('view'),
  superAdminModuleService.getOptions
);
superAdminRouter.post(
  '/modules/:moduleKey',
  jwtAuth,
  checkSuperAdmin,
  requireSuperAdminModulePermission('create'),
  superAdminModuleService.create
);
superAdminRouter.put(
  '/modules/domains/:id/trial-days',
  jwtAuth,
  checkSuperAdmin,
  requireSuperAdminPermission('platform.subscriptions.edit'),
  validateZodBody(updateTrialDaysSchema),
  superAdminModuleService.updateTrialDays
);
superAdminRouter.put(
  '/modules/:moduleKey/:id',
  jwtAuth,
  checkSuperAdmin,
  requireSuperAdminModulePermission('edit'),
  superAdminModuleService.update
);
superAdminRouter.post(
  '/modules/demos/:id/activate',
  jwtAuth,
  checkSuperAdmin,
  requireSuperAdminPermission('platform.demos.edit'),
  requireSuperAdminPermission('platform.organizations.create'),
  requireSuperAdminPermission('platform.subscriptions.create'),
  validateZodBody(activateDemoRequestSchema),
  superAdminModuleService.activateDemo
);
superAdminRouter.post(
  '/modules/demos/:id/follow-ups',
  jwtAuth,
  checkSuperAdmin,
  requireSuperAdminPermission('platform.demos.edit'),
  validateZodBody(demoFollowUpSchema),
  superAdminModuleService.addDemoFollowUp
);
superAdminRouter.put(
  '/modules/demos/:id/reschedule',
  jwtAuth,
  checkSuperAdmin,
  requireSuperAdminPermission('platform.demos.edit'),
  validateZodBody(demoRescheduleSchema),
  superAdminModuleService.rescheduleDemo
);
superAdminRouter.delete(
  '/modules/:moduleKey/:id',
  jwtAuth,
  checkSuperAdmin,
  requireSuperAdminModulePermission('delete'),
  superAdminModuleService.remove
);
superAdminRouter.get(
  '/profile',
  jwtAuth,
  checkSuperAdmin,
  requireSuperAdminPermission('platform.profile.view'),
  superAdminModuleService.getProfile
);
superAdminRouter.put(
  '/profile',
  jwtAuth,
  checkSuperAdmin,
  requireSuperAdminPermission('platform.profile.edit'),
  validateZodBody(profileSchema),
  superAdminModuleService.updateProfile
);
superAdminRouter.put(
  '/profile/password',
  jwtAuth,
  checkSuperAdmin,
  requireSuperAdminPermission('platform.profile.edit'),
  validateZodBody(changePasswordSchema),
  superAdminModuleService.changePassword
);

export default superAdminRouter;
