import type { Request, Response } from 'express';
declare const announcementService: {
    list: (req: Request, res: Response) => Promise<void>;
    create: (req: Request, res: Response) => Promise<void>;
    getById: (req: Request, res: Response) => Promise<void>;
    update: (req: Request, res: Response) => Promise<void>;
    updateStatus: (req: Request, res: Response) => Promise<void>;
    remove: (req: Request, res: Response) => Promise<void>;
    studentList: (req: Request, res: Response) => Promise<void>;
};
export default announcementService;
//# sourceMappingURL=announcementService.d.ts.map