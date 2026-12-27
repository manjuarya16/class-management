import type { Request, Response } from "express";
declare const rankingSystemService: {
    list: (req: Request, res: Response) => Promise<void>;
    create: (req: Request, res: Response) => Promise<void>;
    update: (req: Request, res: Response) => Promise<void>;
    remove: (req: Request, res: Response) => Promise<void>;
};
export default rankingSystemService;
//# sourceMappingURL=rankingSystemService.d.ts.map