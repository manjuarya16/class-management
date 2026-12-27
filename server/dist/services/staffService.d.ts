import type { Request, Response } from 'express';
export declare const staffService: {
    getNextEmployeeId: (req: Request, res: Response) => Promise<void>;
    uploadPhoto: (req: Request, res: Response) => Promise<void>;
    listStaff: (req: Request, res: Response) => Promise<void>;
    getStaffById: (req: Request, res: Response) => Promise<void>;
    createStaff: (req: Request, res: Response) => Promise<void>;
    updateStaff: (req: Request, res: Response) => Promise<void>;
    updateStaffStatus: (req: Request, res: Response) => Promise<void>;
    deleteStaff: (req: Request, res: Response) => Promise<void>;
    getStaffByUserId: (req: Request, res: Response) => Promise<void>;
    upsertStaffByUserId: (req: Request, res: Response) => Promise<void>;
    uploadDocument: (req: Request, res: Response) => Promise<void>;
    deleteDocument: (req: Request, res: Response) => Promise<void>;
    listTimetableSlots: (req: Request, res: Response) => Promise<void>;
    createTimetableSlot: (req: Request, res: Response) => Promise<void>;
    updateTimetableSlot: (req: Request, res: Response) => Promise<void>;
    deleteTimetableSlot: (req: Request, res: Response) => Promise<void>;
    listDepartments: (req: Request, res: Response) => Promise<void>;
    createDepartment: (req: Request, res: Response) => Promise<void>;
    updateDepartment: (req: Request, res: Response) => Promise<void>;
    deleteDepartment: (req: Request, res: Response) => Promise<void>;
    getAttendanceCardQrToken: (req: Request, res: Response) => Promise<void>;
};
export default staffService;
//# sourceMappingURL=staffService.d.ts.map