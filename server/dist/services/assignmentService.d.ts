import type { Request, Response } from 'express';
declare const assignmentService: {
    options: (req: Request, res: Response) => Promise<void>;
    list: (req: Request, res: Response) => Promise<void>;
    create: (req: Request, res: Response) => Promise<void>;
    update: (req: Request, res: Response) => Promise<void>;
    publish: (req: Request, res: Response) => Promise<void>;
    updateStatus: (req: Request, res: Response) => Promise<void>;
    remove: (req: Request, res: Response) => Promise<void>;
    listSubmissions: (req: Request, res: Response) => Promise<void>;
    gradeSubmission: (req: Request, res: Response) => Promise<void>;
    downloadStaffFile: (req: Request, res: Response) => Promise<void>;
    studentList: (req: Request, res: Response) => Promise<void>;
    studentSaveDraft: (req: Request, res: Response) => Promise<void>;
    studentSubmit: (req: Request, res: Response) => Promise<void>;
    downloadStudentFile: (req: Request, res: Response) => Promise<void>;
};
export default assignmentService;
//# sourceMappingURL=assignmentService.d.ts.map