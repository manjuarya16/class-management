import { Router } from 'express';
import { jwtAuth } from '@src/passport/passport';
import attendanceService from '@src/services/attendanceService';

const attendanceRouter = Router();

attendanceRouter.use(jwtAuth);

attendanceRouter.get('/teacher/batches', attendanceService.listTeacherBatches);
attendanceRouter.get('/me', attendanceService.myAttendance);
attendanceRouter.get('/qr-token', attendanceService.issueEmployeeQrToken);
attendanceRouter.post('/qr-scan', attendanceService.scanQrToken);
attendanceRouter.post('/teacher/subject-qr-scan', attendanceService.scanTeacherSubjectAttendanceQr);
attendanceRouter.get('/teacher/subject-history', attendanceService.listMyTeacherSubjectAttendance);
attendanceRouter.get('/calendar', attendanceService.myLeaveHolidayCalendar);
attendanceRouter.get('/students', attendanceService.listStudentAttendance);
attendanceRouter.post('/students/bulk', attendanceService.saveStudentAttendance);
attendanceRouter.post('/students/daily-punches/manual', attendanceService.manualStudentDailyPunch);
attendanceRouter.get('/lectures', attendanceService.listLectureAttendance);

attendanceRouter.get('/employees/:category', attendanceService.listEmployees);
attendanceRouter.post('/employees/bulk', attendanceService.saveEmployeeAttendance);

attendanceRouter.get('/leaves', attendanceService.listLeaves);
attendanceRouter.post('/leaves', attendanceService.createLeave);
attendanceRouter.post('/leaves/:id/review', attendanceService.reviewLeave);

attendanceRouter.get('/reports/summary', attendanceService.reportSummary);

export default attendanceRouter;
