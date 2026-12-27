import { Router } from 'express';
import { jwtAuth } from '@src/passport/passport';
import { requireAnyPermission, requirePermission, requireRecordScope } from '@src/middleware/requireTenantPermission';
import studentService from '@src/services/studentService';
import admitCardAllocationService from "@src/services/admitCardAllocationService";
import examResultReportTemplateService from "@src/services/examResultReportTemplateService";

const studentRouter = Router();

studentRouter.get(
  '/',
  jwtAuth,
  requireAnyPermission([
    ['students', 'can_view'],
    ['fees', 'can_view'],
    ['admissions', 'can_view'],
    ['branches', 'can_view'],
    ['attendance', 'can_view'],
    ['examinations', 'can_view'],
    ['dashboard', 'can_view'],
  ]),
  studentService.listAll,
);
studentRouter.post('/bulk-import', jwtAuth, requirePermission('students', 'can_add'), studentService.bulkImport);
studentRouter.get(
  "/result-report-templates",
  jwtAuth,
  examResultReportTemplateService.listTemplates,
);
studentRouter.post(
  "/result-report-templates",
  jwtAuth,
  examResultReportTemplateService.createTemplate,
);
studentRouter.get(
  "/result-report-templates/:templateId",
  jwtAuth,
  examResultReportTemplateService.getTemplate,
);
studentRouter.put(
  "/result-report-templates/:templateId",
  jwtAuth,
  examResultReportTemplateService.updateTemplate,
);
studentRouter.delete(
  "/result-report-templates/:templateId",
  jwtAuth,
  examResultReportTemplateService.deleteTemplate,
);
studentRouter.get(
  "/exams/:examId/result-report-template",
  jwtAuth,
  examResultReportTemplateService.getAllocation,
);
studentRouter.put(
  "/exams/:examId/result-report-template",
  jwtAuth,
  examResultReportTemplateService.saveAllocation,
);

studentRouter.get(
  "/admit-card-templates",
  jwtAuth,
  admitCardAllocationService.listTemplates,
);
studentRouter.post(
  "/admit-card-templates",
  jwtAuth,
  admitCardAllocationService.createTemplate,
);
studentRouter.get(
  "/admit-card-templates/:templateId",
  jwtAuth,
  admitCardAllocationService.getTemplate,
);
studentRouter.put(
  "/admit-card-templates/:templateId",
  jwtAuth,
  admitCardAllocationService.updateTemplate,
);
studentRouter.delete(
  "/admit-card-templates/:templateId",
  jwtAuth,
  admitCardAllocationService.deleteTemplate,
);
studentRouter.get(
  "/admit-card-template",
  jwtAuth,
  admitCardAllocationService.getSettings,
);
studentRouter.put(
  "/admit-card-template",
  jwtAuth,
  admitCardAllocationService.saveSettings,
);
studentRouter.get("/", jwtAuth, studentService.listAll);
studentRouter.post("/bulk-import", jwtAuth, studentService.bulkImport);

// Student Attendance & Examination collection endpoints (registered before /:id)
studentRouter.get('/attendance', jwtAuth, requireAnyPermission([['attendance', 'can_view'], ['students', 'can_view'], ['reports', 'can_view'], ['dashboard', 'can_view']]), studentService.listAttendance);
studentRouter.post('/attendance/bulk', jwtAuth, requireAnyPermission([['attendance', 'can_add'], ['attendance', 'can_edit']]), studentService.markBulkAttendance);
studentRouter.get('/exams', jwtAuth, requireAnyPermission([['examinations', 'can_view'], ['students', 'can_view']]), studentService.listExams);
studentRouter.post('/exams', jwtAuth, requirePermission('examinations', 'can_add'), studentService.createExam);
studentRouter.get('/exams/:examId/results', jwtAuth, requireAnyPermission([['examinations', 'can_view'], ['students', 'can_view']]), requireRecordScope('exam', 'examId'), studentService.getExamResults);
studentRouter.post('/exams/:examId/results', jwtAuth, requireAnyPermission([['examinations', 'can_add'], ['examinations', 'can_edit']]), requireRecordScope('exam', 'examId'), studentService.saveExamResults);
studentRouter.get("/attendance", jwtAuth, studentService.listAttendance);
studentRouter.post(
  "/attendance/bulk",
  jwtAuth,
  studentService.markBulkAttendance,
);
studentRouter.post("/exams/drafts", jwtAuth, studentService.createExamDraft);
studentRouter.get(
  "/exams/drafts/:draftId",
  jwtAuth,
  studentService.getExamDraft,
);
studentRouter.put(
  "/exams/drafts/:draftId",
  jwtAuth,
  studentService.updateExamDraft,
);
studentRouter.put(
  "/exams/:examId/details",
  jwtAuth,
  studentService.updateExamDetails,
);
studentRouter.delete(
  "/exams/drafts/:draftId",
  jwtAuth,
  studentService.deleteExamDraft,
);
studentRouter.get("/exams", jwtAuth, studentService.listExams);
studentRouter.post("/exams/bulk", jwtAuth, studentService.createExamSchedules);
studentRouter.patch(
  "/exams/:examId/status",
  jwtAuth,
  requirePermission('examinations', 'can_edit'),
  requireRecordScope('exam', 'examId'),
  studentService.updateExamStatus,
);
studentRouter.post("/exams", jwtAuth, studentService.createExam);
studentRouter.get(
  "/exams/:examId/attendance",
  jwtAuth,
  studentService.listExamAttendance,
);
studentRouter.post(
  "/exams/:examId/attendance/scan",
  jwtAuth,
  studentService.markExamAttendanceFromQr,
);
studentRouter.post(
  "/exams/:examId/attendance/:studentId/manual",
  jwtAuth,
  studentService.markExamStudentAttendanceManually,
);
studentRouter.post(
  "/exams/:examId/attendance/:studentId/absent",
  jwtAuth,
  studentService.markExamStudentAttendanceManually,
);
studentRouter.get(
  "/exams/:examId/enrollments",
  jwtAuth,
  studentService.listExamEnrollments,
);
studentRouter.post(
  "/exams/:examId/enrollments",
  jwtAuth,
  studentService.enrollStudentsInExam,
);
studentRouter.patch(
  "/exams/:examId/enrollments/:studentId",
  jwtAuth,
  studentService.updateStudentExamEnrollment,
);
studentRouter.post(
  "/exams/:examId/students/:studentId/admit-card-qr",
  jwtAuth,
  studentService.getOrCreateStudentExamAdmitCardQr,
);
studentRouter.get(
  "/exam-admit-cards/:token",
  jwtAuth,
  requireAnyPermission([['examinations', 'can_view'], ['students', 'can_view']]),
  studentService.getExamAdmitCardByQrToken,
);
studentRouter.get(
  "/exams/:examId/admit-card-allocation",
  jwtAuth,
  admitCardAllocationService.get,
);
studentRouter.put(
  "/exams/:examId/admit-card-allocation",
  jwtAuth,
  admitCardAllocationService.save,
);
studentRouter.get(
  "/exams/:examId/admit-card-availability",
  jwtAuth,
  admitCardAllocationService.getAvailability,
);
studentRouter.put(
  "/exams/:examId/admit-card-availability",
  jwtAuth,
  admitCardAllocationService.saveAvailability,
);
studentRouter.put("/exams/:examId", jwtAuth, studentService.updateExam);
studentRouter.delete("/exams/:examId", jwtAuth, studentService.deleteExam);
studentRouter.get(
  "/exams/:examId/results",
  jwtAuth,
  studentService.getExamResults,
);
studentRouter.post(
  "/exams/:examId/results",
  jwtAuth,
  studentService.saveExamResults,
);
studentRouter.get("/rankings", jwtAuth, studentService.getStudentRankings);
studentRouter.get(
  "/exams/:examId/result-verification",
  jwtAuth,
  studentService.getExamResultVerification,
);
studentRouter.patch(
  "/exams/:examId/result-verification",
  jwtAuth,
  studentService.saveExamSubjectVerification,
);
studentRouter.post(
  "/exams/:examId/calculate-results",
  jwtAuth,
  studentService.calculateExamGroupResults,
);
studentRouter.post(
  "/exams/:examId/generate-ranking",
  jwtAuth,
  studentService.generateExamGroupRanking,
);
studentRouter.post(
  "/exams/:examId/publish-results",
  jwtAuth,
  studentService.publishExamGroupResults,
);
studentRouter.post(
  "/exams/:examId/unpublish-results",
  jwtAuth,
  studentService.unpublishExamGroupResults,
);

// Individual Student Profile & Management
studentRouter.get(
  '/:id/attendance-card-qr',
  jwtAuth,
  requireAnyPermission([
    ['students', 'can_view'],
    ['fees', 'can_view'],
    ['admissions', 'can_view'],
    ['branches', 'can_view'],
    ['attendance', 'can_view'],
    ['examinations', 'can_view'],
    ['dashboard', 'can_view'],
  ]),
  requireRecordScope('student'),
  studentService.getAttendanceCardQrToken,
);
studentRouter.get('/:id', jwtAuth, requireAnyPermission([['students', 'can_view'], ['fees', 'can_view']]), requireRecordScope('student'), studentService.getById);
studentRouter.patch('/:id', jwtAuth, requirePermission('students', 'can_edit'), requireRecordScope('student'), studentService.updateProfile);
studentRouter.patch('/:id/status', jwtAuth, requirePermission('students', 'can_edit'), requireRecordScope('student'), studentService.updateStatus);
studentRouter.post('/:id/enrollments', jwtAuth, requireAnyPermission([['students', 'can_edit'], ['admissions', 'can_add']]), requireRecordScope('student'), studentService.addEnrollment);
studentRouter.patch('/:id/enrollments/:enrollmentId', jwtAuth, requirePermission('students', 'can_edit'), requireRecordScope('student'), studentService.updateEnrollment);
studentRouter.post('/:id/transfer-batch', jwtAuth, requireAnyPermission([['students', 'can_edit'], ['batches', 'can_edit']]), requireRecordScope('student'), studentService.transferBatch);
studentRouter.post('/:id/attendance', jwtAuth, requireAnyPermission([['attendance', 'can_add'], ['attendance', 'can_edit'], ['students', 'can_edit']]), requireRecordScope('student'), studentService.recordStudentAttendance);
studentRouter.post('/:id/exam-results', jwtAuth, requireAnyPermission([['examinations', 'can_add'], ['examinations', 'can_edit'], ['students', 'can_edit']]), requireRecordScope('student'), studentService.recordStudentExamResult);
studentRouter.get("/:id", jwtAuth, studentService.getById);
studentRouter.patch("/:id", jwtAuth, studentService.updateProfile);
studentRouter.patch("/:id/status", jwtAuth, studentService.updateStatus);
studentRouter.post("/:id/enrollments", jwtAuth, studentService.addEnrollment);
studentRouter.patch(
  "/:id/enrollments/:enrollmentId",
  jwtAuth,
  studentService.updateEnrollment,
);
studentRouter.post(
  "/:id/transfer-batch",
  jwtAuth,
  studentService.transferBatch,
);
studentRouter.post(
  "/:id/attendance",
  jwtAuth,
  studentService.recordStudentAttendance,
);
studentRouter.post(
  "/:id/exam-results",
  jwtAuth,
  studentService.recordStudentExamResult,
);

export default studentRouter;
