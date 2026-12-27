import superAdminApi from './superAdminApi';

interface ApiResponse<T> {
  success: boolean;
  message?: string;
  data?: T;
}

export interface PlatformBillingOrder {
  already_paid: boolean;
  key_id?: string;
  order_id?: string;
  amount?: number;
  currency?: string;
  invoice_number?: string;
  institution_name?: string;
  institution_email?: string | null;
}

export interface RazorpayPaymentVerification {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

export interface OfflinePackagePaymentProof {
  invoice_number: string;
  amount: string;
  currency: string;
  installment_number: number;
  installment_count: number;
  package_name: string;
  file_name: string;
  content_type: string;
  status: string;
  review_note: string | null;
  proof_data_url: string;
}

const getApiMessage = (message: string | undefined, fallback: string): string =>
  message?.trim() || fallback;

export const createPlatformBillingOrder = async (
  invoiceId: string
): Promise<PlatformBillingOrder> => {
  const response = await superAdminApi.post<ApiResponse<PlatformBillingOrder>>(
    `/admin/billing/payments/${encodeURIComponent(invoiceId)}/order`
  );
  if (!response.data.success || !response.data.data) {
    throw new Error(getApiMessage(response.data.message, 'Unable to start online payment.'));
  }
  return response.data.data;
};

export const verifyPlatformBillingPayment = async (
  invoiceId: string,
  payment: RazorpayPaymentVerification
): Promise<void> => {
  const response = await superAdminApi.post<ApiResponse<{ status: string }>>(
    `/admin/billing/payments/${encodeURIComponent(invoiceId)}/verify`,
    payment
  );
  if (!response.data.success) {
    throw new Error(getApiMessage(response.data.message, 'Unable to verify online payment.'));
  }
};

export const getOfflinePackagePaymentProof = async (
  paymentId: string
): Promise<OfflinePackagePaymentProof> => {
  const response = await superAdminApi.get<ApiResponse<OfflinePackagePaymentProof>>(
    `/admin/billing/payments/${encodeURIComponent(paymentId)}/offline-proof`
  );
  if (!response.data.success || !response.data.data) {
    throw new Error(getApiMessage(response.data.message, 'Unable to load payment proof.'));
  }
  return response.data.data;
};

export const reviewOfflinePackagePayment = async (
  paymentId: string,
  decision: 'approved' | 'rejected',
  reviewNote?: string
): Promise<void> => {
  const response = await superAdminApi.post<ApiResponse<unknown>>(
    `/admin/billing/payments/${encodeURIComponent(paymentId)}/offline-proof/review`,
    { decision, review_note: reviewNote }
  );
  if (!response.data.success) {
    throw new Error(getApiMessage(response.data.message, 'Unable to review offline payment proof.'));
  }
};
