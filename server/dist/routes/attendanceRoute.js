"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const passport_1 = require("@src/passport/passport");
const attendanceService_1 = __importDefault(require("@src/services/attendanceService"));
const attendanceRouter = (0, express_1.Router)();
attendanceRouter.use(passport_1.jwtAuth);
attendanceRouter.get('/teacher/batches', attendanceService_1.default.listTeacherBatches);
attendanceRouter.get('/me', attendanceService_1.default.myAttendance);
attendanceRouter.get('/qr-token', attendanceService_1.default.issueEmployeeQrToken);
attendanceRouter.post('/qr-scan', attendanceService_1.default.scanQrToken);
attendanceRouter.get('/calendar', attendanceService_1.default.myLeaveHolidayCalendar);
attendanceRouter.get('/students', attendanceService_1.default.listStudentAttendance);
attendanceRouter.post('/students/bulk', attendanceService_1.default.saveStudentAttendance);
attendanceRouter.get('/lectures', attendanceService_1.default.listLectureAttendance);
attendanceRouter.get('/employees/:category', attendanceService_1.default.listEmployees);
attendanceRouter.post('/employees/bulk', attendanceService_1.default.saveEmployeeAttendance);
attendanceRouter.get('/leaves', attendanceService_1.default.listLeaves);
attendanceRouter.post('/leaves', attendanceService_1.default.createLeave);
attendanceRouter.post('/leaves/:id/review', attendanceService_1.default.reviewLeave);
attendanceRouter.get('/reports/summary', attendanceService_1.default.reportSummary);
exports.default = attendanceRouter;
//# sourceMappingURL=attendanceRoute.js.map