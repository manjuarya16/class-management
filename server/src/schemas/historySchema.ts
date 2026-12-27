import { z } from 'zod';

export const auditLogsQuerySchema = z.object({
  module: z.preprocess(
    (val) => (typeof val === 'string' && val.trim() ? val.trim().toLowerCase() : 'all'),
    z.string().max(80),
  ),
  action: z.preprocess(
    (val) => (typeof val === 'string' && val.trim() ? val.trim().toLowerCase() : 'all'),
    z.string().max(80),
  ),
  search: z.preprocess(
    (val) => (typeof val === 'string' && val.trim() ? val.trim() : undefined),
    z.string().max(200).optional(),
  ),
  limit: z.preprocess(
    (val) => (val === undefined || val === '' ? 200 : Number(val)),
    z.number().int().min(1).max(500).default(200),
  ),
});

export const deleteAuditLogsSchema = z
  .object({
    ids: z.array(z.string().uuid()).optional().default([]),
    module: z.preprocess(
      (val) => (typeof val === 'string' && val.trim() ? val.trim().toLowerCase() : 'all'),
      z.string().max(80).default('all'),
    ),
    clear_all: z.boolean().optional().default(false),
  })
  .refine((data) => data.ids.length > 0 || data.clear_all === true, {
    message: 'Select at least one record or choose Clear All.',
  });

export const deleteLoginHistorySchema = z
  .object({
    ids: z.array(z.string().uuid()).optional().default([]),
    clear_all: z.boolean().optional().default(false),
  })
  .refine((data) => data.ids.length > 0 || data.clear_all === true, {
    message: 'Select at least one record or choose Clear All.',
  });

export type AuditLogsQueryInput = z.infer<typeof auditLogsQuerySchema>;
export type DeleteAuditLogsInput = z.infer<typeof deleteAuditLogsSchema>;
export type DeleteLoginHistoryInput = z.infer<typeof deleteLoginHistorySchema>;
