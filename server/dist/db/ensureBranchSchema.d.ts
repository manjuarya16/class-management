import type { Pool, PoolClient } from 'pg';
export declare const ensureBranchSchema: () => Promise<void>;
export declare const doesScopeIncludeMainBranch: (dbClient: Pool | PoolClient, instituteId: string, branchIds: string[]) => Promise<boolean>;
//# sourceMappingURL=ensureBranchSchema.d.ts.map