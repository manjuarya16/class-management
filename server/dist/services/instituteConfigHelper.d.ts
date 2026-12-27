import type { Pool, PoolClient } from 'pg';
import type { InstituteConfig } from '@src/interfaces/instituteConfigInterface';
export type { InstituteConfig };
export declare const defaultInstituteConfig: InstituteConfig;
export declare const getInstituteConfig: (dbClient: Pool | PoolClient, instituteId: string) => Promise<InstituteConfig>;
export declare const normalizeCodePrefix: (prefix: string | undefined | null, fallback: string) => string;
export declare const generateNextRollNumber: (dbClient: Pool | PoolClient, instituteId: string, prefix?: string, courseId?: string | null) => Promise<string>;
export declare const generateNextAdmissionNumber: (dbClient: Pool | PoolClient, instituteId: string, prefix?: string) => Promise<string>;
/** Returns active batch subject_ids when present, otherwise all active course_subjects IDs for the course. */
export declare const getDefaultEnrollmentSubjectIds: (dbClient: Pool | PoolClient, instituteId: string, courseId: string, batchId?: string | null) => Promise<string[]>;
//# sourceMappingURL=instituteConfigHelper.d.ts.map