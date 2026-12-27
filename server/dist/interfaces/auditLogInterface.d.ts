import type { Request } from 'express';
import type { Pool, PoolClient } from 'pg';
export interface AuditLogInput {
    instituteId: string;
    req?: Request;
    userName?: string;
    ipAddress?: string | null;
    module: string;
    action: string;
    description: string;
    dbClient?: Pool | PoolClient;
}
//# sourceMappingURL=auditLogInterface.d.ts.map