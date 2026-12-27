import { z } from "zod";
export declare const rankingSystemStatuses: readonly ["active", "pending", "completed", "inactive", "scheduled"];
export declare const rankingSystemInputSchema: z.ZodObject<{
    name: z.ZodString;
    status: z.ZodEnum<{
        active: "active";
        pending: "pending";
        scheduled: "scheduled";
        completed: "completed";
        inactive: "inactive";
    }>;
    description: z.ZodDefault<z.ZodOptional<z.ZodString>>;
}, z.core.$strip>;
export type RankingSystemInput = z.infer<typeof rankingSystemInputSchema>;
//# sourceMappingURL=rankingSystemSchema.d.ts.map