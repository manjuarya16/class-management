import type { Request, Response } from 'express';
declare const attendanceService: {
    issueEmployeeQrToken: (req: Request, res: Response) => Promise<Response<any, Record<string, any>>>;
    scanQrToken: (req: Request, res: Response) => Promise<Response<any, Record<string, any>>>;
    listStudentAttendance: (req: Request, res: Response) => Promise<Response<any, Record<string, any>>>;
    saveStudentAttendance: (req: Request, res: Response) => Promise<Response<any, Record<string, any>>>;
    myAttendance: (req: Request, res: Response) => Promise<Response<any, Record<string, any>>>;
    myLeaveHolidayCalendar: (req: Request, res: Response) => Promise<Response<any, Record<string, any>>>;
    listTeacherBatches: (req: Request, res: Response) => Promise<Response<any, Record<string, any>>>;
    listEmployees: (req: Request, res: Response) => Promise<Response<any, Record<string, any>>>;
    listLectureAttendance: (req: Request, res: Response) => Promise<Response<any, Record<string, any>>>;
    saveEmployeeAttendance: (req: Request, res: Response) => Promise<Response<any, Record<string, any>>>;
    listLeaves: (req: Request, res: Response) => Promise<Response<any, Record<string, any>>>;
    createLeave: (req: Request, res: Response) => Promise<Response<any, Record<string, any>>>;
    reviewLeave: (req: Request, res: Response) => Promise<Response<any, Record<string, any>>>;
    reportSummary: (req: Request, res: Response) => Promise<Response<any, Record<string, any>>>;
};
export default attendanceService;
//# sourceMappingURL=attendanceService.d.ts.map