import type { CreatedInstitution } from './createdInstitution';

export interface CreateInstitutionResponse {
  success: boolean;
  message?: string;
  data?: CreatedInstitution;
  errors?: Record<string, string[]>;
}
