import type { Institution } from './institution';

export interface InstitutionsResponse {
  success: boolean;
  message?: string;
  data: Institution[];
}
