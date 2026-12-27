import { Router } from 'express';
import { jwtAuth } from '@src/passport/passport';
import { requireAnyPermission, requirePermission, requireRecordScope } from '@src/middleware/requireTenantPermission';
import admissionService from '@src/services/admissionService';
import validateZodBody from '@src/middleware/validateZodBody';
import { admissionUpdateSchema } from '@src/schemas/admissionUpdateSchema';
import { admissionDocumentVerificationSchema } from '@src/schemas/admissionDocumentVerificationSchema';
import { admissionStatusSchema } from '@src/schemas/admissionStatusSchema';
import { admissionEligibilitySchema } from '@src/schemas/admissionEligibilitySchema';
import { admissionAllocationSchema } from '@src/schemas/admissionAllocationSchema';
import { admissionPaymentProofReviewSchema, admissionPaymentSchema } from '@src/schemas/admissionPaymentSchema';
import { admissionCancelSchema } from '@src/schemas/admissionCancelSchema';
import { admissionRefundSchema } from '@src/schemas/admissionRefundSchema';
import { publicAdmissionSchema } from '@src/schemas/portalSchemas';
import { uploadAdmissionDocument, uploadStudentPhoto } from '@src/middleware/uploadMiddleware';

const admissionRouter = Router();

admissionRouter.post('/webhook/razorpay', admissionService.razorpayWebhook);
admissionRouter.post('/create-order', jwtAuth, requireAnyPermission([['admissions', 'can_add'], ['admissions', 'can_edit'], ['fees', 'can_add']]), admissionService.createPaymentOrder);
admissionRouter.get('/', jwtAuth, requireAnyPermission([['admissions', 'can_view'], ['students', 'can_view'], ['fees', 'can_view'], ['dashboard', 'can_view']]), admissionService.list);
admissionRouter.post('/', jwtAuth, requirePermission('admissions', 'can_add'), validateZodBody(publicAdmissionSchema), admissionService.createFromAdmin);
admissionRouter.get('/next-roll-number', jwtAuth, requireAnyPermission([['admissions', 'can_add'], ['admissions', 'can_edit'], ['admissions', 'can_view']]), admissionService.getNextRollNumber);
admissionRouter.post('/upload-photo', jwtAuth, requireAnyPermission([['admissions', 'can_add'], ['admissions', 'can_edit'], ['students', 'can_edit']]), uploadStudentPhoto.single('photo'), (req, res) => {
  if (!req.file) {
    res.status(400).json({ success: false, message: 'No photo uploaded' });
    return;
  }
  const photoUrl = `/uploads/student_photos/${req.file.filename}`;
  res.status(200).json({
    success: true,
    message: 'Photo uploaded successfully',
    data: {
      file_name: req.file.filename,
      original_name: req.file.originalname,
      mime_type: req.file.mimetype,
      size: req.file.size,
      photo_url: photoUrl,
    },
  });
});
admissionRouter.get('/:id/documents', jwtAuth, requirePermission('admissions', 'can_view'), requireRecordScope('application'), admissionService.listDocuments);
admissionRouter.post('/:id/documents', jwtAuth, requirePermission('admissions', 'can_edit'), requireRecordScope('application'), uploadAdmissionDocument.single('document'), admissionService.uploadDocument);
admissionRouter.get('/:id/documents/:docId/download', jwtAuth, requirePermission('admissions', 'can_view'), requireRecordScope('application'), admissionService.downloadDocument);
admissionRouter.get('/:id/fees', jwtAuth, requireAnyPermission([['admissions', 'can_view'], ['fees', 'can_view']]), requireRecordScope('application'), admissionService.listFees);
admissionRouter.get('/:id/workflow', jwtAuth, requirePermission('admissions', 'can_view'), requireRecordScope('application'), admissionService.getWorkflowSummary);
admissionRouter.get('/:id/payments', jwtAuth, requireAnyPermission([['admissions', 'can_view'], ['fees', 'can_view']]), requireRecordScope('application'), admissionService.listPayments);
admissionRouter.get(
  "/:id/payments/:paymentId/proof",
  jwtAuth,
  requireAnyPermission([['admissions', 'can_view'], ['fees', 'can_view']]),
  requireRecordScope('application'),
  admissionService.getPaymentProof,
);
admissionRouter.post(
  "/:id/payments/:paymentId/proof/review",
  jwtAuth,
  requireAnyPermission([['admissions', 'can_edit'], ['fees', 'can_edit']]),
  requireRecordScope('application'),
  validateZodBody(admissionPaymentProofReviewSchema),
  admissionService.reviewPaymentProof,
);
admissionRouter.post('/:id/payments', jwtAuth, requireAnyPermission([['admissions', 'can_edit'], ['fees', 'can_add'], ['fees', 'can_edit']]), requireRecordScope('application'), validateZodBody(admissionPaymentSchema), admissionService.recordPayment);
admissionRouter.get('/:id/refunds', jwtAuth, requireAnyPermission([['admissions', 'can_view'], ['fees', 'can_view']]), requireRecordScope('application'), admissionService.listRefunds);
admissionRouter.post('/:id/refunds', jwtAuth, requireAnyPermission([['admissions', 'can_edit'], ['fees', 'can_edit']]), requireRecordScope('application'), validateZodBody(admissionRefundSchema), admissionService.createRefund);
admissionRouter.post('/:id/cancel', jwtAuth, requirePermission('admissions', 'can_edit'), requireRecordScope('application'), validateZodBody(admissionCancelSchema), admissionService.cancel);
admissionRouter.patch('/:id/eligibility', jwtAuth, requirePermission('admissions', 'can_edit'), requireRecordScope('application'), validateZodBody(admissionEligibilitySchema), admissionService.updateEligibility);
admissionRouter.patch('/:id/allocation', jwtAuth, requirePermission('admissions', 'can_edit'), requireRecordScope('application'), validateZodBody(admissionAllocationSchema), admissionService.updateAllocation);
admissionRouter.post('/:id/resend-email', jwtAuth, requirePermission('admissions', 'can_edit'), requireRecordScope('application'), admissionService.resendAllocationEmail);
admissionRouter.patch(
  '/:id/documents/verification',
  jwtAuth,
  requirePermission('admissions', 'can_edit'),
  requireRecordScope('application'),
  validateZodBody(admissionDocumentVerificationSchema),
  admissionService.verifyDocuments,
);
admissionRouter.get('/:id', jwtAuth, requireAnyPermission([['admissions', 'can_view'], ['fees', 'can_view']]), requireRecordScope('application'), admissionService.getById);
admissionRouter.patch(
  '/:id/status',
  jwtAuth,
  requirePermission('admissions', 'can_edit'),
  requireRecordScope('application'),
  validateZodBody(admissionStatusSchema),
  admissionService.updateStatus,
);
admissionRouter.patch(
  '/:id',
  jwtAuth,
  requirePermission('admissions', 'can_edit'),
  requireRecordScope('application'),
  validateZodBody(admissionUpdateSchema),
  admissionService.update,
);
admissionRouter.delete('/:id', jwtAuth, requirePermission('admissions', 'can_delete'), requireRecordScope('application'), admissionService.delete);

export default admissionRouter;
