import axios from 'axios';
import superAdminApi from '@/services/superAdminApi';

export interface PlatformPaymentGatewayConfig {
  provider: 'razorpay';
  key_id: string;
  is_active: boolean;
  has_secret: boolean;
  environment: 'test' | 'live';
  source: 'database' | 'environment' | 'unconfigured';
}

export interface SavePlatformPaymentGatewayPayload {
  key_id: string;
  key_secret?: string;
  is_active: boolean;
}

const getErrorMessage = (error: unknown, fallback: string): string => {
  if (axios.isAxiosError<{ message?: string }>(error)) {
    return error.response?.data?.message || error.message || fallback;
  }
  return error instanceof Error ? error.message : fallback;
};

export const getPlatformPaymentGatewayConfig = async (): Promise<PlatformPaymentGatewayConfig> => {
  try {
    const response = await superAdminApi.get<{
      success: boolean;
      data: PlatformPaymentGatewayConfig;
      message?: string;
    }>('/admin/payment-gateway');
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to load payment gateway settings.');
    }
    return response.data.data;
  } catch (error: unknown) {
    throw new Error(getErrorMessage(error, 'Unable to load payment gateway settings.'));
  }
};

export const savePlatformPaymentGatewayConfig = async (
  payload: SavePlatformPaymentGatewayPayload
): Promise<string> => {
  try {
    const response = await superAdminApi.put<{ success: boolean; message?: string }>(
      '/admin/payment-gateway',
      payload
    );
    if (!response.data.success) {
      throw new Error(response.data.message || 'Unable to save payment gateway settings.');
    }
    return response.data.message || 'Platform Razorpay configuration saved successfully.';
  } catch (error: unknown) {
    throw new Error(getErrorMessage(error, 'Unable to save payment gateway settings.'));
  }
};

export const testPlatformPaymentGatewayConnection = async (
  payload: { key_id?: string; key_secret?: string }
): Promise<string> => {
  try {
    const response = await superAdminApi.post<{ success: boolean; message?: string }>(
      '/admin/payment-gateway/test',
      payload
    );
    if (!response.data.success) {
      throw new Error(response.data.message || 'Razorpay connection test failed.');
    }
    return response.data.message || 'Razorpay credentials are valid.';
  } catch (error: unknown) {
    throw new Error(getErrorMessage(error, 'Razorpay connection test failed.'));
  }
};
