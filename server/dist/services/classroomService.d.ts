import type { Request, Response } from 'express';
declare const classroomService: {
    list: (req: Request, res: Response) => Promise<void>;
    get: (req: Request, res: Response) => Promise<void>;
    create: (req: Request, res: Response) => Promise<void>;
    update: (req: Request, res: Response) => Promise<void>;
    remove: (req: Request, res: Response) => Promise<void>;
};
export default classroomService;
//# sourceMappingURL=classroomService.d.ts.map