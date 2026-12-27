import { z } from "zod";

export const rankingSystemStatuses = [
  "active",
  "pending",
  "completed",
  "inactive",
  "scheduled",
] as const;

export const rankingSystemInputSchema = z.object({
  name: z.string().trim().min(1, "Ranking system name is required").max(100),
  status: z.enum(rankingSystemStatuses),
  description: z.string().trim().max(2_000).optional().default(""),
});

export type RankingSystemInput = z.infer<typeof rankingSystemInputSchema>;
