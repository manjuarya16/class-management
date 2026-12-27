import type { Request, Response } from 'express';
declare const enquiryService: {
    convertToAdmission: (req: Request, res: Response) => Promise<void>;
    create: (req: Request, res: Response) => Promise<void>;
    update: (req: Request, res: Response) => Promise<void>;
    markContacted: (req: Request, res: Response) => Promise<void>;
    assign: (req: Request, res: Response) => Promise<void>;
    list: (req: Request, res: Response) => Promise<void>;
    getById: (req: Request, res: Response) => Promise<void>;
    listActivities: (req: Request, res: Response) => Promise<void>;
    listFollowUps: (req: Request, res: Response) => Promise<void>;
    createFollowUp: (req: Request, res: Response) => Promise<void>;
    sendFollowUpReminderEmail: (req: Request, res: Response) => Promise<void>;
    close: (req: Request, res: Response) => Promise<void>;
    reopen: (req: Request, res: Response) => Promise<void>;
    remove: (req: Request, res: Response) => Promise<void>;
    listStaffOptions: (req: Request, res: Response) => Promise<void>;
    assignStaff: (req: Request, res: Response) => Promise<void>;
    getReports: (req: Request, res: Response) => Promise<void>;
};
export default enquiryService;
//# sourceMappingURL=enquiryService.d.ts.map