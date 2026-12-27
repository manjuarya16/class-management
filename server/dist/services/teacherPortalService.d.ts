import type { Request, Response } from 'express';
export declare const teacherPortalService: {
    getDashboard: (req: Request, res: Response) => Promise<void>;
    getCoursesAndBatches: (req: Request, res: Response) => Promise<void>;
    getTimetable: (req: Request, res: Response) => Promise<void>;
    getMyStudents: (req: Request, res: Response) => Promise<void>;
    getPerformanceTracking: (req: Request, res: Response) => Promise<void>;
    listStudyMaterials: (req: Request, res: Response) => Promise<void>;
    createStudyMaterial: (req: Request, res: Response) => Promise<void>;
    deleteStudyMaterial: (req: Request, res: Response) => Promise<void>;
};
export default teacherPortalService;
//# sourceMappingURL=teacherPortalService.d.ts.map