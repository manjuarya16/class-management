import type { NextFunction, Request, Response } from 'express';
declare const requireSuperAdminPermission: (permission: string) => (req: Request, res: Response, next: NextFunction) => void;
export default requireSuperAdminPermission;
//# sourceMappingURL=requireSuperAdminPermission.d.ts.map