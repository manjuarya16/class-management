import { create } from 'zustand';
import { API } from '@/config';
import type {
  MonthlyPayrollEmployee,
  PayrollStoreState,
  PayrollTeachingSession,
  TeacherTeachingSession,
} from '@/interfaces/payrollInterface';

type ApiResponse<T> = {
  success: boolean;
  data: T;
  message?: string;
};

export const usePayrollStore = create<PayrollStoreState>(() => ({
  employees: [],
  sessions: [],
  mySessions: [],
  loading: false,
  saving: false,
  error: null,
}));

export const getMonthlyPayroll = async (month: string): Promise<MonthlyPayrollEmployee[]> => {
  usePayrollStore.setState({ loading: true, error: null });
  try {
    const response = await API.get<ApiResponse<{ employees: MonthlyPayrollEmployee[] }>>(
      '/staff/payroll',
      { params: { month } },
    );
    usePayrollStore.setState({ employees: response.data.data.employees || [] });
    return response.data.data.employees;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch monthly payroll';
    usePayrollStore.setState({ error: message });
    throw err;
  } finally {
    usePayrollStore.setState({ loading: false });
  }
};

export const savePaidLeaveDays = async (
  staffId: string,
  month: string,
  paidLeaveDays: number,
): Promise<void> => {
  usePayrollStore.setState({ saving: true, error: null });
  try {
    await API.put(
      `/staff/payroll/${encodeURIComponent(staffId)}/paid-leave`,
      { paid_leave_days: paidLeaveDays },
      { params: { month } },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to save paid leave days';
    usePayrollStore.setState({ error: message });
    throw err;
  } finally {
    usePayrollStore.setState({ saving: false });
  }
};

export const getPayrollTeachingSessions = async (month: string): Promise<PayrollTeachingSession[]> => {
  usePayrollStore.setState({ loading: true, error: null });
  try {
    const response = await API.get<ApiResponse<PayrollTeachingSession[]>>(
      '/staff/payroll/sessions',
      { params: { month } },
    );
    usePayrollStore.setState({ sessions: response.data.data || [] });
    return response.data.data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch payroll teaching sessions';
    usePayrollStore.setState({ error: message });
    throw err;
  } finally {
    usePayrollStore.setState({ loading: false });
  }
};

export const reviewPayrollTeachingSession = async (
  sessionId: string,
  status: 'approved' | 'rejected',
  reviewRemarks = '',
): Promise<void> => {
  usePayrollStore.setState({ saving: true, error: null });
  try {
    await API.patch(`/staff/payroll/sessions/${encodeURIComponent(sessionId)}/review`, {
      status,
      review_remarks: reviewRemarks,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to review teaching session';
    usePayrollStore.setState({ error: message });
    throw err;
  } finally {
    usePayrollStore.setState({ saving: false });
  }
};

export const getMyTeachingSessions = async (month: string): Promise<TeacherTeachingSession[]> => {
  usePayrollStore.setState({ loading: true, error: null });
  try {
    const response = await API.get<ApiResponse<TeacherTeachingSession[]>>(
      '/teacher-portal/teaching-sessions',
      { params: { month } },
    );
    usePayrollStore.setState({ mySessions: response.data.data || [] });
    return response.data.data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch my teaching sessions';
    usePayrollStore.setState({ error: message });
    throw err;
  } finally {
    usePayrollStore.setState({ loading: false });
  }
};

export const submitTeachingSession = async (payload: {
  timetable_slot_id: string;
  session_date: string;
  notes?: string;
}): Promise<void> => {
  usePayrollStore.setState({ saving: true, error: null });
  try {
    await API.post('/teacher-portal/teaching-sessions', payload);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to submit teaching session';
    usePayrollStore.setState({ error: message });
    throw err;
  } finally {
    usePayrollStore.setState({ saving: false });
  }
};
