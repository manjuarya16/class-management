import type { Request, Response } from 'express';
declare const historyService: {
    getAuditLogs: (req: Request, res: Response) => Promise<void>;
    deleteAuditLogs: (req: Request, res: Response) => Promise<void>;
    getLoginHistory: (req: Request, res: Response) => Promise<void>;
    deleteLoginHistory: (req: Request, res: Response) => Promise<void>;
};
export default historyService;
//# sourceMappingURL=historyService.d.ts.map