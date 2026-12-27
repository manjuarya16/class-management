"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const passport_1 = require("@src/passport/passport");
const requireTenantPermission_1 = require("@src/middleware/requireTenantPermission");
const studentService_1 = __importDefault(require("@src/services/studentService"));
const admitCardAllocationService_1 = __importDefault(require("@src/services/admitCardAllocationService"));
const examResultReportTemplateService_1 = __importDefault(require("@src/services/examResultReportTemplateService"));
const studentRouter = (0, express_1.Router)();
studentRouter.get('/', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([
    ['students', 'can_view'],
    ['fees', 'can_view'],
    ['admissions', 'can_view'],
    ['branches', 'can_view'],
    ['attendance', 'can_view'],
    ['examinations', 'can_view'],
    ['dashboard', 'can_view'],
]), studentService_1.default.listAll);
studentRouter.post('/bulk-import', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('students', 'can_add'), studentService_1.default.bulkImport);
studentRouter.get("/result-report-templates", passport_1.jwtAuth, examResultReportTemplateService_1.default.listTemplates);
studentRouter.post("/result-report-templates", passport_1.jwtAuth, examResultReportTemplateService_1.default.createTemplate);
studentRouter.get("/result-report-templates/:templateId", passport_1.jwtAuth, examResultReportTemplateService_1.default.getTemplate);
studentRouter.put("/result-report-templates/:templateId", passport_1.jwtAuth, examResultReportTemplateService_1.default.updateTemplate);
studentRouter.delete("/result-report-templates/:templateId", passport_1.jwtAuth, examResultReportTemplateService_1.default.deleteTemplate);
studentRouter.get("/exams/:examId/result-report-template", passport_1.jwtAuth, examResultReportTemplateService_1.default.getAllocation);
studentRouter.put("/exams/:examId/result-report-template", passport_1.jwtAuth, examResultReportTemplateService_1.default.saveAllocation);
studentRouter.get("/admit-card-templates", passport_1.jwtAuth, admitCardAllocationService_1.default.listTemplates);
studentRouter.post("/admit-card-templates", passport_1.jwtAuth, admitCardAllocationService_1.default.createTemplate);
studentRouter.get("/admit-card-templates/:templateId", passport_1.jwtAuth, admitCardAllocationService_1.default.getTemplate);
studentRouter.put("/admit-card-templates/:templateId", passport_1.jwtAuth, admitCardAllocationService_1.default.updateTemplate);
studentRouter.delete("/admit-card-templates/:templateId", passport_1.jwtAuth, admitCardAllocationService_1.default.deleteTemplate);
studentRouter.get("/admit-card-template", passport_1.jwtAuth, admitCardAllocationService_1.default.getSettings);
studentRouter.put("/admit-card-template", passport_1.jwtAuth, admitCardAllocationService_1.default.saveSettings);
studentRouter.get("/", passport_1.jwtAuth, studentService_1.default.listAll);
studentRouter.post("/bulk-import", passport_1.jwtAuth, studentService_1.default.bulkImport);
// Student Attendance & Examination collection endpoints (registered before /:id)
studentRouter.get('/attendance', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['attendance', 'can_view'], ['students', 'can_view'], ['reports', 'can_view'], ['dashboard', 'can_view']]), studentService_1.default.listAttendance);
studentRouter.post('/attendance/bulk', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['attendance', 'can_add'], ['attendance', 'can_edit']]), studentService_1.default.markBulkAttendance);
studentRouter.get('/exams', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['examinations', 'can_view'], ['students', 'can_view']]), studentService_1.default.listExams);
studentRouter.post('/exams', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('examinations', 'can_add'), studentService_1.default.createExam);
studentRouter.get('/exams/:examId/results', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['examinations', 'can_view'], ['students', 'can_view']]), (0, requireTenantPermission_1.requireRecordScope)('exam', 'examId'), studentService_1.default.getExamResults);
studentRouter.post('/exams/:examId/results', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['examinations', 'can_add'], ['examinations', 'can_edit']]), (0, requireTenantPermission_1.requireRecordScope)('exam', 'examId'), studentService_1.default.saveExamResults);
studentRouter.get("/attendance", passport_1.jwtAuth, studentService_1.default.listAttendance);
studentRouter.post("/attendance/bulk", passport_1.jwtAuth, studentService_1.default.markBulkAttendance);
studentRouter.post("/exams/drafts", passport_1.jwtAuth, studentService_1.default.createExamDraft);
studentRouter.get("/exams/drafts/:draftId", passport_1.jwtAuth, studentService_1.default.getExamDraft);
studentRouter.put("/exams/drafts/:draftId", passport_1.jwtAuth, studentService_1.default.updateExamDraft);
studentRouter.put("/exams/:examId/details", passport_1.jwtAuth, studentService_1.default.updateExamDetails);
studentRouter.delete("/exams/drafts/:draftId", passport_1.jwtAuth, studentService_1.default.deleteExamDraft);
studentRouter.get("/exams", passport_1.jwtAuth, studentService_1.default.listExams);
studentRouter.post("/exams/bulk", passport_1.jwtAuth, studentService_1.default.createExamSchedules);
studentRouter.patch("/exams/:examId/status", passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('examinations', 'can_edit'), (0, requireTenantPermission_1.requireRecordScope)('exam', 'examId'), studentService_1.default.updateExamStatus);
studentRouter.post("/exams", passport_1.jwtAuth, studentService_1.default.createExam);
studentRouter.get("/exams/:examId/attendance", passport_1.jwtAuth, studentService_1.default.listExamAttendance);
studentRouter.post("/exams/:examId/attendance/scan", passport_1.jwtAuth, studentService_1.default.markExamAttendanceFromQr);
studentRouter.post("/exams/:examId/attendance/:studentId/manual", passport_1.jwtAuth, studentService_1.default.markExamStudentAttendanceManually);
studentRouter.post("/exams/:examId/attendance/:studentId/absent", passport_1.jwtAuth, studentService_1.default.markExamStudentAttendanceManually);
studentRouter.get("/exams/:examId/enrollments", passport_1.jwtAuth, studentService_1.default.listExamEnrollments);
studentRouter.post("/exams/:examId/enrollments", passport_1.jwtAuth, studentService_1.default.enrollStudentsInExam);
studentRouter.patch("/exams/:examId/enrollments/:studentId", passport_1.jwtAuth, studentService_1.default.updateStudentExamEnrollment);
studentRouter.post("/exams/:examId/students/:studentId/admit-card-qr", passport_1.jwtAuth, studentService_1.default.getOrCreateStudentExamAdmitCardQr);
studentRouter.get("/exam-admit-cards/:token", passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['examinations', 'can_view'], ['students', 'can_view']]), studentService_1.default.getExamAdmitCardByQrToken);
studentRouter.get("/exams/:examId/admit-card-allocation", passport_1.jwtAuth, admitCardAllocationService_1.default.get);
studentRouter.put("/exams/:examId/admit-card-allocation", passport_1.jwtAuth, admitCardAllocationService_1.default.save);
studentRouter.get("/exams/:examId/admit-card-availability", passport_1.jwtAuth, admitCardAllocationService_1.default.getAvailability);
studentRouter.put("/exams/:examId/admit-card-availability", passport_1.jwtAuth, admitCardAllocationService_1.default.saveAvailability);
studentRouter.put("/exams/:examId", passport_1.jwtAuth, studentService_1.default.updateExam);
studentRouter.delete("/exams/:examId", passport_1.jwtAuth, studentService_1.default.deleteExam);
studentRouter.get("/exams/:examId/results", passport_1.jwtAuth, studentService_1.default.getExamResults);
studentRouter.post("/exams/:examId/results", passport_1.jwtAuth, studentService_1.default.saveExamResults);
studentRouter.get("/rankings", passport_1.jwtAuth, studentService_1.default.getStudentRankings);
studentRouter.get("/exams/:examId/result-verification", passport_1.jwtAuth, studentService_1.default.getExamResultVerification);
studentRouter.patch("/exams/:examId/result-verification", passport_1.jwtAuth, studentService_1.default.saveExamSubjectVerification);
studentRouter.post("/exams/:examId/calculate-results", passport_1.jwtAuth, studentService_1.default.calculateExamGroupResults);
studentRouter.post("/exams/:examId/generate-ranking", passport_1.jwtAuth, studentService_1.default.generateExamGroupRanking);
studentRouter.post("/exams/:examId/publish-results", passport_1.jwtAuth, studentService_1.default.publishExamGroupResults);
studentRouter.post("/exams/:examId/unpublish-results", passport_1.jwtAuth, studentService_1.default.unpublishExamGroupResults);
// Individual Student Profile & Management
studentRouter.get('/:id/attendance-card-qr', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([
    ['students', 'can_view'],
    ['fees', 'can_view'],
    ['admissions', 'can_view'],
    ['branches', 'can_view'],
    ['attendance', 'can_view'],
    ['examinations', 'can_view'],
    ['dashboard', 'can_view'],
]), (0, requireTenantPermission_1.requireRecordScope)('student'), studentService_1.default.getAttendanceCardQrToken);
studentRouter.get('/:id', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['students', 'can_view'], ['fees', 'can_view']]), (0, requireTenantPermission_1.requireRecordScope)('student'), studentService_1.default.getById);
studentRouter.patch('/:id', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('students', 'can_edit'), (0, requireTenantPermission_1.requireRecordScope)('student'), studentService_1.default.updateProfile);
studentRouter.patch('/:id/status', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('students', 'can_edit'), (0, requireTenantPermission_1.requireRecordScope)('student'), studentService_1.default.updateStatus);
studentRouter.post('/:id/enrollments', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['students', 'can_edit'], ['admissions', 'can_add']]), (0, requireTenantPermission_1.requireRecordScope)('student'), studentService_1.default.addEnrollment);
studentRouter.patch('/:id/enrollments/:enrollmentId', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('students', 'can_edit'), (0, requireTenantPermission_1.requireRecordScope)('student'), studentService_1.default.updateEnrollment);
studentRouter.post('/:id/transfer-batch', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['students', 'can_edit'], ['batches', 'can_edit']]), (0, requireTenantPermission_1.requireRecordScope)('student'), studentService_1.default.transferBatch);
studentRouter.post('/:id/attendance', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['attendance', 'can_add'], ['attendance', 'can_edit'], ['students', 'can_edit']]), (0, requireTenantPermission_1.requireRecordScope)('student'), studentService_1.default.recordStudentAttendance);
studentRouter.post('/:id/exam-results', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['examinations', 'can_add'], ['examinations', 'can_edit'], ['students', 'can_edit']]), (0, requireTenantPermission_1.requireRecordScope)('student'), studentService_1.default.recordStudentExamResult);
studentRouter.get("/:id", passport_1.jwtAuth, studentService_1.default.getById);
studentRouter.patch("/:id", passport_1.jwtAuth, studentService_1.default.updateProfile);
studentRouter.patch("/:id/status", passport_1.jwtAuth, studentService_1.default.updateStatus);
studentRouter.post("/:id/enrollments", passport_1.jwtAuth, studentService_1.default.addEnrollment);
studentRouter.patch("/:id/enrollments/:enrollmentId", passport_1.jwtAuth, studentService_1.default.updateEnrollment);
studentRouter.post("/:id/transfer-batch", passport_1.jwtAuth, studentService_1.default.transferBatch);
studentRouter.post("/:id/attendance", passport_1.jwtAuth, studentService_1.default.recordStudentAttendance);
studentRouter.post("/:id/exam-results", passport_1.jwtAuth, studentService_1.default.recordStudentExamResult);
exports.default = studentRouter;
//# sourceMappingURL=studentRoute.js.map