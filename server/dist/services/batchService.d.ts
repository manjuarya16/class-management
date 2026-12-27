import type { Request, Response } from 'express';
export declare const batchService: {
    list: (req: Request, res: Response) => Promise<void>;
    getById: (req: Request, res: Response) => Promise<void>;
    create: (req: Request, res: Response) => Promise<void>;
    update: (req: Request, res: Response) => Promise<void>;
    updateStatus: (req: Request, res: Response) => Promise<void>;
    delete: (req: Request, res: Response) => Promise<void>;
    listStudents: (req: Request, res: Response) => Promise<void>;
    enrollStudent: (req: Request, res: Response) => Promise<void>;
    transferStudent: (req: Request, res: Response) => Promise<void>;
    getUtilizationReport: (req: Request, res: Response) => Promise<void>;
    listAllStudents: (req: Request, res: Response) => Promise<void>;
    getEligibleStudentsForEnrollment: (req: Request, res: Response) => Promise<void>;
};
export default batchService;
//# sourceMappingURL=batchService.d.ts.map