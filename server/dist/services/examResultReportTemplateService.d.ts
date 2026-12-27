import type { Request, Response } from "express";
declare const examResultReportTemplateService: {
    listTemplates: (req: Request, res: Response) => Promise<void>;
    getTemplate: (req: Request, res: Response) => Promise<void>;
    createTemplate: (req: Request, res: Response) => Promise<void>;
    updateTemplate: (req: Request, res: Response) => Promise<void>;
    deleteTemplate: (req: Request, res: Response) => Promise<void>;
    getAllocation: (req: Request, res: Response) => Promise<void>;
    saveAllocation: (req: Request, res: Response) => Promise<void>;
};
export default examResultReportTemplateService;
//# sourceMappingURL=examResultReportTemplateService.d.ts.map