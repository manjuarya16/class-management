import type { Request, Response } from 'express';
export declare const staffAssignmentWorkloadService: {
    listStaffAssignments: (req: Request, res: Response) => Promise<void>;
    createStaffAssignment: (req: Request, res: Response) => Promise<void>;
    updateStaffAssignment: (req: Request, res: Response) => Promise<void>;
    transferOrReassignStaff: (req: Request, res: Response) => Promise<void>;
    deleteStaffAssignment: (req: Request, res: Response) => Promise<void>;
    listStaffHistory: (req: Request, res: Response) => Promise<void>;
    getWorkloadOverview: (req: Request, res: Response) => Promise<void>;
    updateTeacherWorkloadLimits: (req: Request, res: Response) => Promise<void>;
    listSubstitutions: (req: Request, res: Response) => Promise<void>;
    createSubstitution: (req: Request, res: Response) => Promise<void>;
    updateSubstitutionStatus: (req: Request, res: Response) => Promise<void>;
    deleteSubstitution: (req: Request, res: Response) => Promise<void>;
    getWorkloadReports: (req: Request, res: Response) => Promise<void>;
};
export default staffAssignmentWorkloadService;
//# sourceMappingURL=staffAssignmentWorkloadService.d.ts.map