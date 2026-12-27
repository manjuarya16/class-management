import { Router, type Request, type Response, type NextFunction } from 'express';
import fs from 'fs';
import multer from 'multer';
import publicInstitutionService from '@src/services/publicInstitutionService';
import validateZodBody from '@src/middleware/validateZodBody';
import { publicEnquirySchema, publicAdmissionSchema } from '@src/schemas/portalSchemas';
import studentAuthService from '@src/services/studentAuthService';
import studentService from '@src/services/studentService';
import { studentLoginSchema } from '@src/schemas/studentLoginSchema';
import { activateTrialSchema, bookDemoSchema } from '@src/schemas/publicSignupSchemas';
import publicSignupService from '@src/services/publicSignupService';
import { studentProfileSchema } from '@src/schemas/studentProfileSchema';
import { razorpayPaymentVerificationSchema } from '@src/schemas/superAdminModuleSchemas';
import {
  studentPaymentCancelSchema,
  studentOfflinePaymentSchema,
  studentPayLaterSchema,
  studentPaymentPlanSchema,
  studentPaymentVerificationSchema,
} from '@src/schemas/studentPaymentSchema';
import { jwtAuth } from '@src/passport/passport';
import { uploadStudentPhoto } from '@src/middleware/uploadMiddleware';
import platformBillingPaymentService from '@src/services/platformBillingPaymentService';
import { studentAssignmentDraftSchema, studentSubmissionSchema } from '@src/schemas/assignmentSchema';
import assignmentService from '@src/services/assignmentService';
import announcementService from '@src/services/announcementService';

const publicRouter = Router();

const uploadPhotoAttempts = new Map<string, number[]>();
const UPLOAD_PHOTO_WINDOW_MS = 10 * 60 * 1000;
const UPLOAD_PHOTO_MAX = 15;

export const checkPublicPhotoRateLimit = (ip: string): boolean => {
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

const isValidImageMagicBytes = (filePath: string): boolean => {
  try {
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(12);
    const bytesRead = fs.readSync(fd, buf, 0, 12, 0);
    fs.closeSync(fd);
    if (bytesRead < 4) return false;
    // JPEG: FF D8 FF
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true;
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return true;
    // GIF: GIF87a / GIF89a
    if (buf.subarray(0, 4).toString('ascii') === 'GIF8') return true;
    // WEBP: RIFF....WEBP
    if (bytesRead >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return true;
    return false;
  } catch {
    return false;
  }
};

export const handlePublicUploadPhoto = (req: Request, res: Response, _next?: NextFunction): void => {
  const ip = String(req.ip || req.socket?.remoteAddress || 'unknown');
  if (!checkPublicPhotoRateLimit(ip)) {
    res.status(429).json({ success: false, message: 'Too many photo upload attempts. Please wait a few minutes.' });
    return;
  }
  uploadStudentPhoto.single('photo')(req, res, (err: unknown) => {
    if (err) {
      if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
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
      fs.unlink(req.file.path, () => undefined);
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

publicRouter.post('/upload-photo', handlePublicUploadPhoto);

publicRouter.get('/trial-tiers', publicSignupService.listTrialTiers);
publicRouter.get('/pricing-tiers', publicSignupService.listPublicPricingTiers);
publicRouter.post('/demo-requests', validateZodBody(bookDemoSchema), publicSignupService.bookDemo);
publicRouter.post('/activate-trial', validateZodBody(activateTrialSchema), publicSignupService.activateTrial);
publicRouter.get('/platform-billing/payments/:id', platformBillingPaymentService.getPaymentLinkDetails);
publicRouter.post('/platform-billing/payments/:id/order', platformBillingPaymentService.createPublicOrder);
publicRouter.post(
  '/platform-billing/payments/:id/verify',
  validateZodBody(razorpayPaymentVerificationSchema),
  platformBillingPaymentService.verifyPayment
);
publicRouter.post('/student/login', validateZodBody(studentLoginSchema), studentAuthService.login);
publicRouter.post(
  '/exam-admit-cards/:token/verify',
  studentService.verifyPublicExamAdmitCard,
);
publicRouter.post(
  '/exam-admit-cards/:token/download',
  studentService.recordPublicExamAdmitCardDownload,
);
publicRouter.get('/student/profile', jwtAuth, studentAuthService.getProfile);
publicRouter.get('/student/examination-schedules', jwtAuth, studentService.studentExaminationSchedules);
publicRouter.get('/student/admit-cards', jwtAuth, studentService.studentAdmitCards);
publicRouter.get('/student/marks-results', jwtAuth, studentService.studentPublishedResults);
publicRouter.get('/student/attendance/qr-token', jwtAuth, studentAuthService.getAttendanceQrToken);
publicRouter.get('/student/attendance', jwtAuth, studentAuthService.getAttendance);
publicRouter.get('/student/timetable', jwtAuth, studentAuthService.getTimetable);
publicRouter.get('/student/calendar', jwtAuth, studentAuthService.getCalendar);
publicRouter.post('/student/leave-requests', jwtAuth, studentAuthService.submitLeaveRequest);
publicRouter.get('/student/announcements', jwtAuth, announcementService.studentList);
publicRouter.get('/student/enrolled-courses', jwtAuth, studentAuthService.getEnrolledCourses);
publicRouter.get('/student/assignments', jwtAuth, assignmentService.studentList);
publicRouter.put(
  '/student/assignments/:id/draft',
  jwtAuth,
  validateZodBody(studentAssignmentDraftSchema),
  assignmentService.studentSaveDraft,
);
publicRouter.post(
  '/student/assignments/:id/submissions',
  jwtAuth,
  validateZodBody(studentSubmissionSchema),
  assignmentService.studentSubmit,
);
publicRouter.get('/student/assignments/:id/files/:fileId', jwtAuth, assignmentService.downloadStudentFile);
publicRouter.delete('/student/profile/documents/:documentType', jwtAuth, studentAuthService.removeDocument);
publicRouter.put('/student/profile', jwtAuth, validateZodBody(studentProfileSchema), studentAuthService.updateProfile);
publicRouter.get('/site-config', publicInstitutionService.getPublicSiteConfig);
publicRouter.post('/student/payments/offline', jwtAuth, validateZodBody(studentOfflinePaymentSchema), studentAuthService.submitOfflinePayment);
publicRouter.post('/student/payments/pay-later', jwtAuth, validateZodBody(studentPayLaterSchema), studentAuthService.saveStudentPayLater);
publicRouter.post('/student/payments/create-order', jwtAuth, validateZodBody(studentPaymentPlanSchema), studentAuthService.createPaymentOrder);
publicRouter.post('/student/payments/verify', jwtAuth, validateZodBody(studentPaymentVerificationSchema), studentAuthService.verifyPayment);
publicRouter.post('/student/payments/cancel', jwtAuth, validateZodBody(studentPaymentCancelSchema), studentAuthService.cancelPayment);
publicRouter.post('/student/withdraw', jwtAuth, studentAuthService.requestWithdrawal);
publicRouter.get('/institution/:slug', publicInstitutionService.getPublicInstitution);
publicRouter.get('/institution/:slug/branding', publicInstitutionService.getPublicInstitutionBranding);
publicRouter.post(
  '/institution/:slug/enquiry',
  validateZodBody(publicEnquirySchema),
  publicInstitutionService.submitEnquiry
);
publicRouter.post(
  '/institution/:slug/admission',
  validateZodBody(publicAdmissionSchema),
  publicInstitutionService.submitAdmission
);
publicRouter.post(
  '/institution/:slug/admission/create-order',
  publicInstitutionService.createAdmissionPaymentOrder
);
publicRouter.get('/institution/:slug/track/:reference', publicInstitutionService.trackApplication);

export default publicRouter;
