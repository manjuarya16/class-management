import type { Request, Response } from 'express';
export declare const ensureExamTypeTable: () => Promise<void>;
declare const examTypeService: {
    list: (req: Request, res: Response) => Promise<void>;
    create: (req: Request, res: Response) => Promise<void>;
    update: (req: Request, res: Response) => Promise<void>;
    remove: (req: Request, res: Response) => Promise<void>;
};
export default examTypeService;
//# sourceMappingURL=examTypeService.d.ts.map