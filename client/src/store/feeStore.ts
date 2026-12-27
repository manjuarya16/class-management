import { create } from 'zustand';
import axios from 'axios';
import { API } from '@/config';
import type {
  FeeAdjustmentPayload,
  FeeClearancePayload,
  FeeCollectionReportData,
  FeeCollectPayload,
  FeeLedgerResponse,
  FeeReminderLog,
  FeeSendRemindersPayload,
  FeeStoreState,
  FeeSummaryReportData,
  FeeUpdatePaymentPayload,
  OutstandingDuesResponse,
  StudentFeeOverrideItemInput,
  StudentFeePlanPayload,
} from '@/interfaces/feeInterface';

const extractApiError = (error: unknown, fallback: string): Error => {
  if (axios.isAxiosError<{ message?: string }>(error)) {
    return new Error(error.response?.data?.message || error.message || fallback);
  }
  return error instanceof Error ? error : new Error(fallback);
};

export const useFeeStore = create<FeeStoreState>(() => ({
  ledger: [],
  dues: [],
  reminderLogs: [],
  loading: false,
  saving: false,
  error: null,
}));

export const getStudentFeeOverview = async (studentId: string) => {
  useFeeStore.setState({ loading: true, error: null });
  try {
    const res = await API.get(`/fees/student/${encodeURIComponent(studentId)}/summary`);
    return res.data.data;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to load student fee summary');
    useFeeStore.setState({ error: err.message });
    throw err;
  } finally {
    useFeeStore.setState({ loading: false });
  }
};

export const saveStudentFeeItems = async (
  studentId: string,
  applicationId: string,
  items: StudentFeeOverrideItemInput[],
) => {
  useFeeStore.setState({ saving: true, error: null });
  try {
    const res = await API.post(`/fees/student/${encodeURIComponent(studentId)}/items`, {
      application_id: applicationId,
      items,
    });
    return res.data;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to save student fee items');
    useFeeStore.setState({ error: err.message });
    throw err;
  } finally {
    useFeeStore.setState({ saving: false });
  }
};

export const saveStudentFeePlan = async (studentId: string, payload: StudentFeePlanPayload) => {
  useFeeStore.setState({ saving: true, error: null });
  try {
    const res = await API.post(`/fees/student/${encodeURIComponent(studentId)}/plan`, payload);
    return res.data;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to save student fee plan');
    useFeeStore.setState({ error: err.message });
    throw err;
  } finally {
    useFeeStore.setState({ saving: false });
  }
};

export const addStudentFeeAdjustment = async (studentId: string, payload: FeeAdjustmentPayload) => {
  useFeeStore.setState({ saving: true, error: null });
  try {
    const res = await API.post(`/fees/student/${encodeURIComponent(studentId)}/adjustments`, payload);
    return res.data;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to save fee adjustment');
    useFeeStore.setState({ error: err.message });
    throw err;
  } finally {
    useFeeStore.setState({ saving: false });
  }
};

export const voidFeeAdjustment = async (adjustmentId: string) => {
  useFeeStore.setState({ saving: true, error: null });
  try {
    const res = await API.delete(`/fees/adjustments/${encodeURIComponent(adjustmentId)}`);
    return res.data;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to void fee adjustment');
    useFeeStore.setState({ error: err.message });
    throw err;
  } finally {
    useFeeStore.setState({ saving: false });
  }
};

export const collectFeePayment = async (payload: FeeCollectPayload) => {
  useFeeStore.setState({ saving: true, error: null });
  try {
    const res = await API.post('/fees/collect', payload);
    return res.data;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to record fee payment');
    useFeeStore.setState({ error: err.message });
    throw err;
  } finally {
    useFeeStore.setState({ saving: false });
  }
};

export const updateFeePayment = async (paymentId: string, payload: FeeUpdatePaymentPayload) => {
  useFeeStore.setState({ saving: true, error: null });
  try {
    const res = await API.patch(`/fees/payments/${encodeURIComponent(paymentId)}`, payload);
    return res.data;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to update fee payment');
    useFeeStore.setState({ error: err.message });
    throw err;
  } finally {
    useFeeStore.setState({ saving: false });
  }
};

export const cancelFeePayment = async (paymentId: string, reason: string) => {
  useFeeStore.setState({ saving: true, error: null });
  try {
    const res = await API.post(`/fees/payments/${encodeURIComponent(paymentId)}/cancel`, { reason });
    return res.data;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to cancel payment');
    useFeeStore.setState({ error: err.message });
    throw err;
  } finally {
    useFeeStore.setState({ saving: false });
  }
};

export const applyOverdueLateFees = async () => {
  useFeeStore.setState({ saving: true, error: null });
  try {
    const res = await API.post<{
      success: boolean;
      applied_count: number;
      amount_per_installment: number;
      message: string;
    }>('/fees/apply-late-fees');
    return res.data;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to apply late fees');
    useFeeStore.setState({ error: err.message });
    throw err;
  } finally {
    useFeeStore.setState({ saving: false });
  }
};

export const listFeeLedger = async (params?: Record<string, string>): Promise<FeeLedgerResponse> => {
  useFeeStore.setState({ loading: true, error: null });
  try {
    const res = await API.get<FeeLedgerResponse>('/fees/ledger', { params });
    useFeeStore.setState({ ledger: res.data.data || [] });
    return res.data;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to retrieve fee ledger');
    useFeeStore.setState({ error: err.message });
    throw err;
  } finally {
    useFeeStore.setState({ loading: false });
  }
};

export const clearOrBouncePayment = async (paymentId: string, payload: FeeClearancePayload) => {
  useFeeStore.setState({ saving: true, error: null });
  try {
    const res = await API.post<{ success: boolean; message: string; data?: Record<string, unknown> }>(
      `/fees/payments/${encodeURIComponent(paymentId)}/clearance`,
      payload,
    );
    return res.data;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to update payment clearance status');
    useFeeStore.setState({ error: err.message });
    throw err;
  } finally {
    useFeeStore.setState({ saving: false });
  }
};

export const checkOnlinePaymentStatus = async (paymentId: string) => {
  useFeeStore.setState({ loading: true, error: null });
  try {
    const res = await API.post<{
      success: boolean;
      status: 'paid' | 'failed' | 'pending';
      message: string;
    }>(`/fees/payments/${encodeURIComponent(paymentId)}/check-status`);
    return res.data;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to verify online payment status');
    useFeeStore.setState({ error: err.message });
    throw err;
  } finally {
    useFeeStore.setState({ loading: false });
  }
};

export const listOutstandingDues = async (
  params?: Record<string, string>,
): Promise<OutstandingDuesResponse> => {
  useFeeStore.setState({ loading: true, error: null });
  try {
    const res = await API.get<OutstandingDuesResponse>('/fees/dues', { params });
    useFeeStore.setState({ dues: res.data.data || [] });
    return res.data;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to load outstanding dues');
    useFeeStore.setState({ error: err.message });
    throw err;
  } finally {
    useFeeStore.setState({ loading: false });
  }
};

export const sendFeeReminders = async (payload: FeeSendRemindersPayload) => {
  useFeeStore.setState({ saving: true, error: null });
  try {
    const res = await API.post<{ success: boolean; sent: number; failed: number; message: string }>(
      '/fees/reminders/send',
      payload,
    );
    return res.data;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to send fee reminders');
    useFeeStore.setState({ error: err.message });
    throw err;
  } finally {
    useFeeStore.setState({ saving: false });
  }
};

export const listFeeReminderLogs = async (): Promise<FeeReminderLog[]> => {
  useFeeStore.setState({ loading: true, error: null });
  try {
    const res = await API.get<{ success: boolean; data: FeeReminderLog[] }>('/fees/reminders/logs');
    const rows = res.data.data || [];
    useFeeStore.setState({ reminderLogs: rows });
    return rows;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to load fee reminder logs');
    useFeeStore.setState({ error: err.message });
    throw err;
  } finally {
    useFeeStore.setState({ loading: false });
  }
};

export const getFeeCollectionReport = async (params?: {
  date_from?: string;
  date_to?: string;
  branch_id?: string;
}): Promise<FeeCollectionReportData> => {
  useFeeStore.setState({ loading: true, error: null });
  try {
    const res = await API.get<{ success: boolean; data: FeeCollectionReportData }>(
      '/fees/reports/collection',
      { params },
    );
    return res.data.data;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to generate collection report');
    useFeeStore.setState({ error: err.message });
    throw err;
  } finally {
    useFeeStore.setState({ loading: false });
  }
};

export const getFeeSummaryReport = async (params?: {
  branch_id?: string;
}): Promise<FeeSummaryReportData> => {
  useFeeStore.setState({ loading: true, error: null });
  try {
    const res = await API.get<{ success: boolean; data: FeeSummaryReportData }>(
      '/fees/reports/summary',
      { params },
    );
    return res.data.data;
  } catch (error: unknown) {
    const err = extractApiError(error, 'Unable to generate fee summary report');
    useFeeStore.setState({ error: err.message });
    throw err;
  } finally {
    useFeeStore.setState({ loading: false });
  }
};
