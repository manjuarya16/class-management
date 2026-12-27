import type { Request, Response } from "express";
import type { PoolClient } from "pg";
export declare const ensureExamConfigurationTable: () => Promise<void>;
export declare const deleteExamConfigurationsForExam: (client: PoolClient, identity: {
    institute_id: string;
    exam_title: string;
    academic_year: string;
    course_id: string;
    exam_type_id: string;
    batch_id?: string | null;
}) => Promise<void>;
declare const examConfigurationService: {
    list: (req: Request, res: Response) => Promise<void>;
    get: (req: Request, res: Response) => Promise<void>;
    save: (req: Request, res: Response) => Promise<void>;
    delete: (req: Request, res: Response) => Promise<void>;
};
export default examConfigurationService;
//# sourceMappingURL=examConfigurationService.d.ts.map