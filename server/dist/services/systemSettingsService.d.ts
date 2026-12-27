import type { Request, Response } from 'express';
declare const systemSettingsService: {
    getAll: (req: Request, res: Response) => Promise<void>;
    updateSection: (req: Request, res: Response) => Promise<void>;
    createHoliday: (req: Request, res: Response) => Promise<void>;
    updateHoliday: (req: Request, res: Response) => Promise<void>;
    deleteHoliday: (req: Request, res: Response) => Promise<void>;
    createDocumentRequirement: (req: Request, res: Response) => Promise<void>;
    updateDocumentRequirement: (req: Request, res: Response) => Promise<void>;
    deleteDocumentRequirement: (req: Request, res: Response) => Promise<void>;
    exportData: (req: Request, res: Response) => Promise<void>;
    importHolidays: (req: Request, res: Response) => Promise<void>;
};
export default systemSettingsService;
//# sourceMappingURL=systemSettingsService.d.ts.map