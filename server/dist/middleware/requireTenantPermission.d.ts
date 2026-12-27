import type { NextFunction, Request, Response } from 'express';
import { type PermissionAction } from '@src/services/permissionHelper';
export type PermissionRule = [string, PermissionAction];
export declare const requireAnyPermission: (rules: PermissionRule[]) => (req: Request, res: Response, next: NextFunction) => void;
export declare const requirePermission: (moduleKey: string | string[], action: PermissionAction) => (req: Request, res: Response, next: NextFunction) => void;
export type ScopedEntityType = 'application' | 'enquiry' | 'student' | 'payment' | 'adjustment' | 'batch' | 'course' | 'subject' | 'exam';
export declare const requireRecordScope: (entity: ScopedEntityType, paramName?: string) => (req: Request, res: Response, next: NextFunction) => Promise<void>;
//# sourceMappingURL=requireTenantPermission.d.ts.map