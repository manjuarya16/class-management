import type { Request, Response } from 'express';
declare const payrollService: {
    getMonthlyPayroll: (req: Request, res: Response) => Promise<void>;
    updatePaidLeaveDays: (req: Request, res: Response) => Promise<void>;
    listPayrollTeachingSessions: (req: Request, res: Response) => Promise<void>;
    reviewTeachingSession: (req: Request, res: Response) => Promise<void>;
    listMyTeachingSessions: (req: Request, res: Response) => Promise<void>;
    submitTeachingSession: (req: Request, res: Response) => Promise<void>;
};
export default payrollService;
//# sourceMappingURL=payrollService.d.ts.map