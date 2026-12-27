"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.handlePublicUploadPhoto = exports.checkPublicPhotoRateLimit = void 0;
const express_1 = require("express");
const fs_1 = __importDefault(require("fs"));
const multer_1 = __importDefault(require("multer"));
const publicInstitutionService_1 = __importDefault(require("@src/services/publicInstitutionService"));
const validateZodBody_1 = __importDefault(require("@src/middleware/validateZodBody"));
const portalSchemas_1 = require("@src/schemas/portalSchemas");
const studentAuthService_1 = __importDefault(require("@src/services/studentAuthService"));
const studentService_1 = __importDefault(require("@src/services/studentService"));
const studentLoginSchema_1 = require("@src/schemas/studentLoginSchema");
const publicSignupSchemas_1 = require("@src/schemas/publicSignupSchemas");
const publicSignupService_1 = __importDefault(require("@src/services/publicSignupService"));
const studentProfileSchema_1 = require("@src/schemas/studentProfileSchema");
const superAdminModuleSchemas_1 = require("@src/schemas/superAdminModuleSchemas");
const studentPaymentSchema_1 = require("@src/schemas/studentPaymentSchema");
const passport_1 = require("@src/passport/passport");
const uploadMiddleware_1 = require("@src/middleware/uploadMiddleware");
const platformBillingPaymentService_1 = __importDefault(require("@src/services/platformBillingPaymentService"));
const assignmentSchema_1 = require("@src/schemas/assignmentSchema");
const assignmentService_1 = __importDefault(require("@src/services/assignmentService"));
const announcementService_1 = __importDefault(require("@src/services/announcementService"));
const publicRouter = (0, express_1.Router)();
const uploadPhotoAttempts = new Map();
const UPLOAD_PHOTO_WINDOW_MS = 10 * 60 * 1000;
const UPLOAD_PHOTO_MAX = 15;
const checkPublicPhotoRateLimit = (ip) => {
    const now = Date.now();
    const recent = (uploadPhotoAttempts.get(ip) || []).filter((ts) => now - ts < UPLOAD_PHOTO_WINDOW_MS);
    if (recent.length >= UPLOAD_PHOTO_MAX) {
        uploadPhotoAttempts.set(ip, recent);
        return false;
    }
    recent.push(now);
    uploadPhotoAttempts.set(ip, recent);
    return true;
};
exports.checkPublicPhotoRateLimit = checkPublicPhotoRateLimit;
const isValidImageMagicBytes = (filePath) => {
    try {
        const fd = fs_1.default.openSync(filePath, 'r');
        const buf = Buffer.alloc(12);
        const bytesRead = fs_1.default.readSync(fd, buf, 0, 12, 0);
        fs_1.default.closeSync(fd);
        if (bytesRead < 4)
            return false;
        // JPEG: FF D8 FF
        if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff)
            return true;
        // PNG: 89 50 4E 47 0D 0A 1A 0A
        if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47)
            return true;
        // GIF: GIF87a / GIF89a
        if (buf.subarray(0, 4).toString('ascii') === 'GIF8')
            return true;
        // WEBP: RIFF....WEBP
        if (bytesRead >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP')
            return true;
        return false;
    }
    catch {
        return false;
    }
};
const handlePublicUploadPhoto = (req, res, _next) => {
    const ip = String(req.ip || req.socket?.remoteAddress || 'unknown');
    if (!(0, exports.checkPublicPhotoRateLimit)(ip)) {
        res.status(429).json({ success: false, message: 'Too many photo upload attempts. Please wait a few minutes.' });
        return;
    }
    uploadMiddleware_1.uploadStudentPhoto.single('photo')(req, res, (err) => {
        if (err) {
            if (err instanceof multer_1.default.MulterError && err.code === 'LIMIT_FILE_SIZE') {
                res.status(413).json({ success: false, message: 'Photo file size must not exceed 5 MB.' });
                return;
            }
            res.status(400).json({
                success: false,
                message: err instanceof Error ? err.message : 'Invalid photo upload.',
            });
            return;
        }
        if (!req.file) {
            res.status(400).json({ success: false, message: 'No photo uploaded' });
            return;
        }
        if (req.file.path && !isValidImageMagicBytes(req.file.path)) {
            fs_1.default.unlink(req.file.path, () => undefined);
            res.status(400).json({ success: false, message: 'Uploaded file is not a valid image (JPG, PNG, WEBP, or GIF).' });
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
};
exports.handlePublicUploadPhoto = handlePublicUploadPhoto;
publicRouter.post('/upload-photo', exports.handlePublicUploadPhoto);
publicRouter.get('/trial-tiers', publicSignupService_1.default.listTrialTiers);
publicRouter.get('/pricing-tiers', publicSignupService_1.default.listPublicPricingTiers);
publicRouter.post('/demo-requests', (0, validateZodBody_1.default)(publicSignupSchemas_1.bookDemoSchema), publicSignupService_1.default.bookDemo);
publicRouter.post('/activate-trial', (0, validateZodBody_1.default)(publicSignupSchemas_1.activateTrialSchema), publicSignupService_1.default.activateTrial);
publicRouter.get('/platform-billing/payments/:id', platformBillingPaymentService_1.default.getPaymentLinkDetails);
publicRouter.post('/platform-billing/payments/:id/order', platformBillingPaymentService_1.default.createPublicOrder);
publicRouter.post('/platform-billing/payments/:id/verify', (0, validateZodBody_1.default)(superAdminModuleSchemas_1.razorpayPaymentVerificationSchema), platformBillingPaymentService_1.default.verifyPayment);
publicRouter.post('/student/login', (0, validateZodBody_1.default)(studentLoginSchema_1.studentLoginSchema), studentAuthService_1.default.login);
publicRouter.post('/exam-admit-cards/:token/verify', studentService_1.default.verifyPublicExamAdmitCard);
publicRouter.post('/exam-admit-cards/:token/download', studentService_1.default.recordPublicExamAdmitCardDownload);
publicRouter.get('/student/profile', passport_1.jwtAuth, studentAuthService_1.default.getProfile);
publicRouter.get('/student/examination-schedules', passport_1.jwtAuth, studentService_1.default.studentExaminationSchedules);
publicRouter.get('/student/admit-cards', passport_1.jwtAuth, studentService_1.default.studentAdmitCards);
publicRouter.get('/student/marks-results', passport_1.jwtAuth, studentService_1.default.studentPublishedResults);
publicRouter.get('/student/attendance/qr-token', passport_1.jwtAuth, studentAuthService_1.default.getAttendanceQrToken);
publicRouter.get('/student/attendance', passport_1.jwtAuth, studentAuthService_1.default.getAttendance);
publicRouter.get('/student/timetable', passport_1.jwtAuth, studentAuthService_1.default.getTimetable);
publicRouter.get('/student/calendar', passport_1.jwtAuth, studentAuthService_1.default.getCalendar);
publicRouter.post('/student/leave-requests', passport_1.jwtAuth, studentAuthService_1.default.submitLeaveRequest);
publicRouter.get('/student/announcements', passport_1.jwtAuth, announcementService_1.default.studentList);
publicRouter.get('/student/enrolled-courses', passport_1.jwtAuth, studentAuthService_1.default.getEnrolledCourses);
publicRouter.get('/student/assignments', passport_1.jwtAuth, assignmentService_1.default.studentList);
publicRouter.put('/student/assignments/:id/draft', passport_1.jwtAuth, (0, validateZodBody_1.default)(assignmentSchema_1.studentAssignmentDraftSchema), assignmentService_1.default.studentSaveDraft);
publicRouter.post('/student/assignments/:id/submissions', passport_1.jwtAuth, (0, validateZodBody_1.default)(assignmentSchema_1.studentSubmissionSchema), assignmentService_1.default.studentSubmit);
publicRouter.get('/student/assignments/:id/files/:fileId', passport_1.jwtAuth, assignmentService_1.default.downloadStudentFile);
publicRouter.delete('/student/profile/documents/:documentType', passport_1.jwtAuth, studentAuthService_1.default.removeDocument);
publicRouter.put('/student/profile', passport_1.jwtAuth, (0, validateZodBody_1.default)(studentProfileSchema_1.studentProfileSchema), studentAuthService_1.default.updateProfile);
publicRouter.get('/site-config', publicInstitutionService_1.default.getPublicSiteConfig);
publicRouter.post('/student/payments/offline', passport_1.jwtAuth, (0, validateZodBody_1.default)(studentPaymentSchema_1.studentOfflinePaymentSchema), studentAuthService_1.default.submitOfflinePayment);
publicRouter.post('/student/payments/pay-later', passport_1.jwtAuth, (0, validateZodBody_1.default)(studentPaymentSchema_1.studentPayLaterSchema), studentAuthService_1.default.saveStudentPayLater);
publicRouter.post('/student/payments/create-order', passport_1.jwtAuth, (0, validateZodBody_1.default)(studentPaymentSchema_1.studentPaymentPlanSchema), studentAuthService_1.default.createPaymentOrder);
publicRouter.post('/student/payments/verify', passport_1.jwtAuth, (0, validateZodBody_1.default)(studentPaymentSchema_1.studentPaymentVerificationSchema), studentAuthService_1.default.verifyPayment);
publicRouter.post('/student/payments/cancel', passport_1.jwtAuth, (0, validateZodBody_1.default)(studentPaymentSchema_1.studentPaymentCancelSchema), studentAuthService_1.default.cancelPayment);
publicRouter.post('/student/withdraw', passport_1.jwtAuth, studentAuthService_1.default.requestWithdrawal);
publicRouter.get('/institution/:slug', publicInstitutionService_1.default.getPublicInstitution);
publicRouter.get('/institution/:slug/branding', publicInstitutionService_1.default.getPublicInstitutionBranding);
publicRouter.post('/institution/:slug/enquiry', (0, validateZodBody_1.default)(portalSchemas_1.publicEnquirySchema), publicInstitutionService_1.default.submitEnquiry);
publicRouter.post('/institution/:slug/admission', (0, validateZodBody_1.default)(portalSchemas_1.publicAdmissionSchema), publicInstitutionService_1.default.submitAdmission);
publicRouter.post('/institution/:slug/admission/create-order', publicInstitutionService_1.default.createAdmissionPaymentOrder);
publicRouter.get('/institution/:slug/track/:reference', publicInstitutionService_1.default.trackApplication);
exports.default = publicRouter;
//# sourceMappingURL=publicRoute.js.map