import { z } from 'zod';
export declare const auditLogsQuerySchema: z.ZodObject<{
    module: z.ZodPreprocess<z.ZodString, unknown>;
    action: z.ZodPreprocess<z.ZodString, unknown>;
    search: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
    limit: z.ZodPreprocess<z.ZodDefault<z.ZodNumber>, unknown>;
}, z.core.$strip>;
export declare const deleteAuditLogsSchema: z.ZodObject<{
    ids: z.ZodDefault<z.ZodOptional<z.ZodArray<z.ZodString>>>;
    module: z.ZodPreprocess<z.ZodDefault<z.ZodString>, unknown>;
    clear_all: z.ZodDefault<z.ZodOptional<z.ZodBoolean>>;
}, z.core.$strip>;
export declare const deleteLoginHistorySchema: z.ZodObject<{
    ids: z.ZodDefault<z.ZodOptional<z.ZodArray<z.ZodString>>>;
    clear_all: z.ZodDefault<z.ZodOptional<z.ZodBoolean>>;
}, z.core.$strip>;
export type AuditLogsQueryInput = z.infer<typeof auditLogsQuerySchema>;
export type DeleteAuditLogsInput = z.infer<typeof deleteAuditLogsSchema>;
export type DeleteLoginHistoryInput = z.infer<typeof deleteLoginHistorySchema>;
//# sourceMappingURL=historySchema.d.ts.map