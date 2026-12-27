"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const passport_1 = require("@src/passport/passport");
const requireTenantPermission_1 = require("@src/middleware/requireTenantPermission");
const admissionService_1 = __importDefault(require("@src/services/admissionService"));
const validateZodBody_1 = __importDefault(require("@src/middleware/validateZodBody"));
const admissionUpdateSchema_1 = require("@src/schemas/admissionUpdateSchema");
const admissionDocumentVerificationSchema_1 = require("@src/schemas/admissionDocumentVerificationSchema");
const admissionStatusSchema_1 = require("@src/schemas/admissionStatusSchema");
const admissionEligibilitySchema_1 = require("@src/schemas/admissionEligibilitySchema");
const admissionAllocationSchema_1 = require("@src/schemas/admissionAllocationSchema");
const admissionPaymentSchema_1 = require("@src/schemas/admissionPaymentSchema");
const admissionCancelSchema_1 = require("@src/schemas/admissionCancelSchema");
const admissionRefundSchema_1 = require("@src/schemas/admissionRefundSchema");
const portalSchemas_1 = require("@src/schemas/portalSchemas");
const uploadMiddleware_1 = require("@src/middleware/uploadMiddleware");
const admissionRouter = (0, express_1.Router)();
admissionRouter.post('/webhook/razorpay', admissionService_1.default.razorpayWebhook);
admissionRouter.post('/create-order', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['admissions', 'can_add'], ['admissions', 'can_edit'], ['fees', 'can_add']]), admissionService_1.default.createPaymentOrder);
admissionRouter.get('/', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['admissions', 'can_view'], ['students', 'can_view'], ['fees', 'can_view'], ['dashboard', 'can_view']]), admissionService_1.default.list);
admissionRouter.post('/', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('admissions', 'can_add'), (0, validateZodBody_1.default)(portalSchemas_1.publicAdmissionSchema), admissionService_1.default.createFromAdmin);
admissionRouter.get('/next-roll-number', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['admissions', 'can_add'], ['admissions', 'can_edit'], ['admissions', 'can_view']]), admissionService_1.default.getNextRollNumber);
admissionRouter.post('/upload-photo', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['admissions', 'can_add'], ['admissions', 'can_edit'], ['students', 'can_edit']]), uploadMiddleware_1.uploadStudentPhoto.single('photo'), (req, res) => {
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
admissionRouter.get('/:id/documents', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('admissions', 'can_view'), (0, requireTenantPermission_1.requireRecordScope)('application'), admissionService_1.default.listDocuments);
admissionRouter.post('/:id/documents', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('admissions', 'can_edit'), (0, requireTenantPermission_1.requireRecordScope)('application'), uploadMiddleware_1.uploadAdmissionDocument.single('document'), admissionService_1.default.uploadDocument);
admissionRouter.get('/:id/documents/:docId/download', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('admissions', 'can_view'), (0, requireTenantPermission_1.requireRecordScope)('application'), admissionService_1.default.downloadDocument);
admissionRouter.get('/:id/fees', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['admissions', 'can_view'], ['fees', 'can_view']]), (0, requireTenantPermission_1.requireRecordScope)('application'), admissionService_1.default.listFees);
admissionRouter.get('/:id/workflow', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('admissions', 'can_view'), (0, requireTenantPermission_1.requireRecordScope)('application'), admissionService_1.default.getWorkflowSummary);
admissionRouter.get('/:id/payments', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['admissions', 'can_view'], ['fees', 'can_view']]), (0, requireTenantPermission_1.requireRecordScope)('application'), admissionService_1.default.listPayments);
admissionRouter.get("/:id/payments/:paymentId/proof", passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['admissions', 'can_view'], ['fees', 'can_view']]), (0, requireTenantPermission_1.requireRecordScope)('application'), admissionService_1.default.getPaymentProof);
admissionRouter.post("/:id/payments/:paymentId/proof/review", passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['admissions', 'can_edit'], ['fees', 'can_edit']]), (0, requireTenantPermission_1.requireRecordScope)('application'), (0, validateZodBody_1.default)(admissionPaymentSchema_1.admissionPaymentProofReviewSchema), admissionService_1.default.reviewPaymentProof);
admissionRouter.post('/:id/payments', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['admissions', 'can_edit'], ['fees', 'can_add'], ['fees', 'can_edit']]), (0, requireTenantPermission_1.requireRecordScope)('application'), (0, validateZodBody_1.default)(admissionPaymentSchema_1.admissionPaymentSchema), admissionService_1.default.recordPayment);
admissionRouter.get('/:id/refunds', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['admissions', 'can_view'], ['fees', 'can_view']]), (0, requireTenantPermission_1.requireRecordScope)('application'), admissionService_1.default.listRefunds);
admissionRouter.post('/:id/refunds', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['admissions', 'can_edit'], ['fees', 'can_edit']]), (0, requireTenantPermission_1.requireRecordScope)('application'), (0, validateZodBody_1.default)(admissionRefundSchema_1.admissionRefundSchema), admissionService_1.default.createRefund);
admissionRouter.post('/:id/cancel', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('admissions', 'can_edit'), (0, requireTenantPermission_1.requireRecordScope)('application'), (0, validateZodBody_1.default)(admissionCancelSchema_1.admissionCancelSchema), admissionService_1.default.cancel);
admissionRouter.patch('/:id/eligibility', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('admissions', 'can_edit'), (0, requireTenantPermission_1.requireRecordScope)('application'), (0, validateZodBody_1.default)(admissionEligibilitySchema_1.admissionEligibilitySchema), admissionService_1.default.updateEligibility);
admissionRouter.patch('/:id/allocation', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('admissions', 'can_edit'), (0, requireTenantPermission_1.requireRecordScope)('application'), (0, validateZodBody_1.default)(admissionAllocationSchema_1.admissionAllocationSchema), admissionService_1.default.updateAllocation);
admissionRouter.post('/:id/resend-email', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('admissions', 'can_edit'), (0, requireTenantPermission_1.requireRecordScope)('application'), admissionService_1.default.resendAllocationEmail);
admissionRouter.patch('/:id/documents/verification', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('admissions', 'can_edit'), (0, requireTenantPermission_1.requireRecordScope)('application'), (0, validateZodBody_1.default)(admissionDocumentVerificationSchema_1.admissionDocumentVerificationSchema), admissionService_1.default.verifyDocuments);
admissionRouter.get('/:id', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['admissions', 'can_view'], ['fees', 'can_view']]), (0, requireTenantPermission_1.requireRecordScope)('application'), admissionService_1.default.getById);
admissionRouter.patch('/:id/status', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('admissions', 'can_edit'), (0, requireTenantPermission_1.requireRecordScope)('application'), (0, validateZodBody_1.default)(admissionStatusSchema_1.admissionStatusSchema), admissionService_1.default.updateStatus);
admissionRouter.patch('/:id', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('admissions', 'can_edit'), (0, requireTenantPermission_1.requireRecordScope)('application'), (0, validateZodBody_1.default)(admissionUpdateSchema_1.admissionUpdateSchema), admissionService_1.default.update);
admissionRouter.delete('/:id', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('admissions', 'can_delete'), (0, requireTenantPermission_1.requireRecordScope)('application'), admissionService_1.default.delete);
exports.default = admissionRouter;
//# sourceMappingURL=admissionRoute.js.map