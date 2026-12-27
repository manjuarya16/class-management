import type { NextFunction, Request, Response } from 'express';
type ModuleAction = 'view' | 'create' | 'edit' | 'delete';
declare const requireSuperAdminModulePermission: (action: ModuleAction) => (req: Request, res: Response, next: NextFunction) => void;
export default requireSuperAdminModulePermission;
//# sourceMappingURL=requireSuperAdminModulePermission.d.ts.map