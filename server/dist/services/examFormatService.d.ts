import type { Request, Response } from "express";
export declare const ensureExamFormatTable: () => Promise<void>;
export declare const ensureDefaultExamFormats: (instituteId: string) => Promise<void>;
declare const examFormatService: {
    list: (req: Request, res: Response) => Promise<void>;
    create: (req: Request, res: Response) => Promise<void>;
    update: (req: Request, res: Response) => Promise<void>;
    remove: (req: Request, res: Response) => Promise<void>;
};
export default examFormatService;
//# sourceMappingURL=examFormatService.d.ts.map