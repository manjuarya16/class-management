import type { Request, Response } from 'express';
declare const authService: {
    login: (req: Request, res: Response) => Promise<void>;
    me: (req: Request, res: Response) => Promise<void>;
    switchRole: (req: Request, res: Response) => Promise<void>;
    logout: (req: Request, res: Response) => Promise<void>;
};
export default authService;
//# sourceMappingURL=authService.d.ts.map