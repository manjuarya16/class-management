import type { Request, Response } from 'express';
declare const timetableSubstitutionService: {
    listAvailableTeachers: (req: Request, res: Response) => Promise<void>;
    assignSubstitute: (req: Request, res: Response) => Promise<void>;
    listMyAssignmentNotifications: (req: Request, res: Response) => Promise<void>;
    markAssignmentNotificationRead: (req: Request, res: Response) => Promise<void>;
    listMyRequests: (req: Request, res: Response) => Promise<void>;
    respondToRequest: (req: Request, res: Response) => Promise<void>;
};
export default timetableSubstitutionService;
//# sourceMappingURL=timetableSubstitutionService.d.ts.map