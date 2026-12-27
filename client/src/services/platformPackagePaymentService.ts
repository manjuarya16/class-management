import { API } from '@/config';

interface ApiResponse<T> {
  success: boolean;
  message?: string;
  data?: T;
}

export interface PackageInstallment {
  id: string;
  plan_id: string;
  invoice_number: string;
  amount: string;
  currency: string;
  status: string;
  payment_method: string | null;
  due_date: string | null;
  installment_number: number;
  installment_count: number;
  proof_status: string | null;
  review_note: string | null;
  package_name: string;
}

export interface PackageOfflinePaymentProof {
  file_name: string;
  content_type: string;
  status: string;
  review_note: string | null;
  proof_data_url: string;
}

const getMessage = (message: string | undefined, fallback: string): string =>
  message?.trim() || fallback;

export const getPackageInstallments = async (): Promise<PackageInstallment[]> => {
  const response = await API.get<ApiResponse<PackageInstallment[]>>('/payment-gateway/package/installments');
  if (!response.data.success || !Array.isArray(response.data.data)) {
    throw new Error(getMessage(response.data.message, 'Unable to load package payment history.'));
  }
  return response.data.data;
};

export const getPackageOfflinePaymentProof = async (
  paymentId: string
): Promise<PackageOfflinePaymentProof> => {
  const response = await API.get<ApiResponse<PackageOfflinePaymentProof>>(
    `/payment-gateway/package/${encodeURIComponent(paymentId)}/offline-proof`
  );
  if (!response.data.success || !response.data.data) {
    throw new Error(getMessage(response.data.message, 'Unable to load payment proof.'));
  }
  return response.data.data;
};

export const submitPackageOfflinePayment = async (input: {
  pricing_tier_id?: string;
  payment_id?: string;
  installment_count?: number;
  file_name: string;
  proof_data_url: string;
}): Promise<string> => {
  const response = await API.post<ApiResponse<unknown>>('/payment-gateway/package/offline-payment', input);
  if (!response.data.success) {
    throw new Error(getMessage(response.data.message, 'Unable to submit offline payment proof.'));
  }
  return getMessage(response.data.message, 'Payment proof submitted for verification.');
};
