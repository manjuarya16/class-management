import type { InstitutionDetail } from './institutionDetail';

export interface InstitutionDetailResponse {
  success: boolean;
  message?: string;
  data?: InstitutionDetail;
  errors?: Record<string, string[]>;
}
