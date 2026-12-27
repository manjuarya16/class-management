import type { Request, Response } from 'express';
declare const studentAuthService: {
    login: (req: Request, res: Response) => Promise<void>;
    getProfile: (req: Request, res: Response) => Promise<void>;
    getAttendanceQrToken: (req: Request, res: Response) => Promise<void>;
    getAttendance: (req: Request, res: Response) => Promise<void>;
    getTimetable: (req: Request, res: Response) => Promise<void>;
    getCalendar: (req: Request, res: Response) => Promise<void>;
    submitLeaveRequest: (req: Request, res: Response) => Promise<void>;
    getEnrolledCourses: (req: Request, res: Response) => Promise<void>;
    removeDocument: (req: Request, res: Response) => Promise<void>;
    updateProfile: (req: Request, res: Response) => Promise<void>;
    createPaymentOrder: (req: Request, res: Response) => Promise<void>;
    saveStudentPayLater: (req: Request, res: Response) => Promise<void>;
    submitOfflinePayment: (req: Request, res: Response) => Promise<void>;
    verifyPayment: (req: Request, res: Response) => Promise<void>;
    cancelPayment: (req: Request, res: Response) => Promise<void>;
    requestWithdrawal: (req: Request, res: Response) => Promise<void>;
};
export default studentAuthService;
//# sourceMappingURL=studentAuthService.d.ts.map