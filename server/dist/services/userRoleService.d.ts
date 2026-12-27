import type { Request, Response } from 'express';
export declare const UUID_REGEX: RegExp;
declare const userRoleService: {
    getUsers: (req: Request, res: Response) => Promise<void>;
    createUser: (req: Request, res: Response) => Promise<void>;
    updateUser: (req: Request, res: Response) => Promise<void>;
    toggleUserStatus: (req: Request, res: Response) => Promise<void>;
    resetPassword: (req: Request, res: Response) => Promise<void>;
    deleteUser: (req: Request, res: Response) => Promise<void>;
    getRoles: (req: Request, res: Response) => Promise<void>;
    createRole: (req: Request, res: Response) => Promise<void>;
    updateRole: (req: Request, res: Response) => Promise<void>;
    deleteRole: (req: Request, res: Response) => Promise<void>;
    getAuditLogs: (req: Request, res: Response) => Promise<void>;
    getLoginHistory: (req: Request, res: Response) => Promise<void>;
    deleteAuditLogs: (req: Request, res: Response) => Promise<void>;
    deleteLoginHistory: (req: Request, res: Response) => Promise<void>;
    getUserAttendanceCardQrToken: (req: Request, res: Response) => Promise<void>;
};
export default userRoleService;
//# sourceMappingURL=userRoleService.d.ts.map