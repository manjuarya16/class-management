import type { NextFunction, Request, Response } from 'express';
import type { AuditLogInput } from '@src/interfaces/auditLogInterface';
export type { AuditLogInput };
export declare const getAuditActorName: (req?: Request) => string;
export declare const getAuditClientIp: (req?: Request) => string | null;
export declare const recordAuditLog: ({ instituteId, req, userName, ipAddress, module, action, description, dbClient, }: AuditLogInput) => Promise<void>;
export declare const auditTrailMiddleware: (req: Request, res: Response, next: NextFunction) => void;
//# sourceMappingURL=auditLogHelper.d.ts.map