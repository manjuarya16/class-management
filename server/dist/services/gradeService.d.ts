import type { PoolClient } from "pg";
import type { Request, Response } from "express";
export type ActiveGradeRule = {
    grade: string;
    marks_from: number;
    marks_upto: number;
};
export declare const getActiveGradeRules: (instituteId: string, dbClient?: PoolClient) => Promise<ActiveGradeRule[]>;
declare const gradeService: {
    list: (req: Request, res: Response) => Promise<void>;
    applyStandardScale: (req: Request, res: Response) => Promise<void>;
    create: (req: Request, res: Response) => Promise<void>;
    update: (req: Request, res: Response) => Promise<void>;
    remove: (req: Request, res: Response) => Promise<void>;
};
export default gradeService;
//# sourceMappingURL=gradeService.d.ts.map