export interface Institution {
  id: number | string;
  name: string;
  email?: string;
  slug?: string;
  institute_type?: string | null;
  plan_name?: string | null;
  plan_code?: string | null;
  computed_status?: string | null;
  subscription_status?: string | null;
  status?: boolean | string | null;
  subscription_expiry_date?: string | null;
  created_at?: string | null;
}
