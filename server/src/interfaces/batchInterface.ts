export interface BatchMutationResult {
  ok: boolean;
  status: number;
  message?: string;
  data?: Record<string, unknown> | null;
}
