import { create } from 'zustand';
import { API } from '@/config';
import type {
  AvailableSubstituteTeacher,
  StaffAssignmentRecord,
  StaffDepartmentItem,
  StaffDocumentItem,
  StaffHistoryAuditItem,
  StaffInputPayload,
  StaffProfileItem,
  StaffStoreState,
  TeacherSubstitutionItem,
  TimetableOccurrenceItem,
  TimetableSlotItem,
  WorkloadOverviewPayload,
  WorkloadReportsPayload,
} from '@/interfaces/staffInterface';

type ApiResponse<T> = {
  success: boolean;
  data: T;
  message?: string;
};

export const useStaffStore = create<StaffStoreState>(() => ({
  staffList: [],
  departments: [],
  loading: false,
  saving: false,
  error: null,
}));

export const getNextEmployeeId = async (staffType: 'teaching' | 'non_teaching' = 'teaching'): Promise<string> => {
  try {
    const res = await API.get<ApiResponse<{ employee_id: string }>>('/staff/next-employee-id', {
      params: { staff_type: staffType },
    });
    return res.data.data.employee_id;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch next employee ID';
    useStaffStore.setState({ error: message });
    throw err;
  }
};

export const uploadStaffPhotoFile = async (file: File): Promise<{ photo_url: string; file_name: string }> => {
  useStaffStore.setState({ saving: true, error: null });
  try {
    const fd = new FormData();
    fd.append('photo', file);
    const res = await API.post<ApiResponse<{ photo_url: string; file_name: string }>>('/staff/upload-photo', fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data.data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to upload staff photo';
    useStaffStore.setState({ error: message });
    throw err;
  } finally {
    useStaffStore.setState({ saving: false });
  }
};

export const getStaffList = async (params?: {
  staff_type?: string;
  status?: string;
  department?: string;
  branch_id?: string;
}): Promise<StaffProfileItem[]> => {
  useStaffStore.setState({ loading: true, error: null });
  try {
    const res = await API.get<ApiResponse<StaffProfileItem[]>>('/staff', { params });
    useStaffStore.setState({ staffList: res.data.data || [] });
    return res.data.data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch staff list';
    useStaffStore.setState({ error: message });
    throw err;
  } finally {
    useStaffStore.setState({ loading: false });
  }
};

export const getStaffById = async (id: string): Promise<StaffProfileItem> => {
  useStaffStore.setState({ loading: true, error: null });
  try {
    const res = await API.get<ApiResponse<StaffProfileItem>>(`/staff/${encodeURIComponent(id)}`);
    return res.data.data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch staff profile';
    useStaffStore.setState({ error: message });
    throw err;
  } finally {
    useStaffStore.setState({ loading: false });
  }
};

export const getStaffByUserId = async (userId: string): Promise<StaffProfileItem | null> => {
  useStaffStore.setState({ loading: true, error: null });
  try {
    const res = await API.get<ApiResponse<StaffProfileItem | null>>(`/staff/by-user/${encodeURIComponent(userId)}`);
    return res.data.data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch staff by user ID';
    useStaffStore.setState({ error: message });
    throw err;
  } finally {
    useStaffStore.setState({ loading: false });
  }
};

export const upsertStaffByUserId = async (
  userId: string,
  payload: StaffInputPayload,
): Promise<StaffProfileItem> => {
  useStaffStore.setState({ saving: true, error: null });
  try {
    const res = await API.put<ApiResponse<StaffProfileItem>>(`/staff/by-user/${encodeURIComponent(userId)}`, payload);
    return res.data.data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to save staff profile';
    useStaffStore.setState({ error: message });
    throw err;
  } finally {
    useStaffStore.setState({ saving: false });
  }
};

export const createStaff = async (payload: StaffInputPayload): Promise<StaffProfileItem> => {
  useStaffStore.setState({ saving: true, error: null });
  try {
    const res = await API.post<ApiResponse<StaffProfileItem>>('/staff', payload);
    return res.data.data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to create staff';
    useStaffStore.setState({ error: message });
    throw err;
  } finally {
    useStaffStore.setState({ saving: false });
  }
};

export const updateStaff = async (id: string, payload: StaffInputPayload): Promise<StaffProfileItem> => {
  useStaffStore.setState({ saving: true, error: null });
  try {
    const res = await API.put<ApiResponse<StaffProfileItem>>(`/staff/${encodeURIComponent(id)}`, payload);
    return res.data.data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to update staff';
    useStaffStore.setState({ error: message });
    throw err;
  } finally {
    useStaffStore.setState({ saving: false });
  }
};

export const updateStaffStatus = async (
  id: string,
  payload: { employment_status: StaffProfileItem['employment_status']; leaving_date?: string | null; reason?: string },
): Promise<void> => {
  useStaffStore.setState({ saving: true, error: null });
  try {
    await API.patch(`/staff/${encodeURIComponent(id)}/status`, payload);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to update staff status';
    useStaffStore.setState({ error: message });
    throw err;
  } finally {
    useStaffStore.setState({ saving: false });
  }
};

export const deleteStaff = async (id: string): Promise<void> => {
  useStaffStore.setState({ saving: true, error: null });
  try {
    await API.delete(`/staff/${encodeURIComponent(id)}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to delete staff';
    useStaffStore.setState({ error: message });
    throw err;
  } finally {
    useStaffStore.setState({ saving: false });
  }
};

export const uploadStaffDocument = async (
  staffId: string,
  file: File,
  documentType: string,
  title: string,
): Promise<StaffDocumentItem> => {
  useStaffStore.setState({ saving: true, error: null });
  try {
    const fd = new FormData();
    fd.append('document', file);
    fd.append('document_type', documentType);
    fd.append('title', title);
    const res = await API.post<ApiResponse<StaffDocumentItem>>(`/staff/${encodeURIComponent(staffId)}/documents`, fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data.data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to upload document';
    useStaffStore.setState({ error: message });
    throw err;
  } finally {
    useStaffStore.setState({ saving: false });
  }
};

export const deleteStaffDocument = async (staffId: string, docId: string): Promise<void> => {
  useStaffStore.setState({ saving: true, error: null });
  try {
    await API.delete(`/staff/${encodeURIComponent(staffId)}/documents/${encodeURIComponent(docId)}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to delete document';
    useStaffStore.setState({ error: message });
    throw err;
  } finally {
    useStaffStore.setState({ saving: false });
  }
};

export const getTimetableSlots = async (params?: {
  staff_id?: string;
  batch_id?: string;
}): Promise<TimetableSlotItem[]> => {
  useStaffStore.setState({ loading: true, error: null });
  try {
    const res = await API.get<ApiResponse<TimetableSlotItem[]>>('/staff/timetable', { params });
    return res.data.data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch timetable slots';
    useStaffStore.setState({ error: message });
    throw err;
  } finally {
    useStaffStore.setState({ loading: false });
  }
};

export const getTimetableOccurrences = async (params: {
  rule_id: string;
  from_date: string;
  through_date: string;
  status?: TimetableOccurrenceItem['status'] | 'all';
}): Promise<TimetableOccurrenceItem[]> => {
  useStaffStore.setState({ loading: true, error: null });
  try {
    const res = await API.get<ApiResponse<TimetableOccurrenceItem[]>>('/staff/timetable/occurrences', { params });
    return res.data.data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch timetable occurrences';
    useStaffStore.setState({ error: message });
    throw err;
  } finally {
    useStaffStore.setState({ loading: false });
  }
};

export const getAvailableSubstituteTeachers = async (
  occurrenceId: string,
): Promise<AvailableSubstituteTeacher[]> => {
  useStaffStore.setState({ loading: true, error: null });
  try {
    const res = await API.get<ApiResponse<AvailableSubstituteTeacher[]>>(
      `/staff/timetable/occurrences/${encodeURIComponent(occurrenceId)}/available-teachers`,
    );
    return res.data.data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch substitute teachers';
    useStaffStore.setState({ error: message });
    throw err;
  } finally {
    useStaffStore.setState({ loading: false });
  }
};

export const assignTimetableSubstitute = async (
  occurrenceId: string,
  payload: { substitute_teacher_id: string; reason: string },
): Promise<{ id: string; status: 'accepted' }> => {
  useStaffStore.setState({ saving: true, error: null });
  try {
    const res = await API.post<ApiResponse<{ id: string; status: 'accepted' }>>(
      `/staff/timetable/occurrences/${encodeURIComponent(occurrenceId)}/substitution`,
      payload,
    );
    return res.data.data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to assign substitute';
    useStaffStore.setState({ error: message });
    throw err;
  } finally {
    useStaffStore.setState({ saving: false });
  }
};

export const createTimetableSlot = async (payload: {
  branch_id?: string | null;
  course_id?: string | null;
  batch_id: string;
  subject_id?: string | null;
  staff_id?: string | null;
  teacher_user_id?: string | null;
  schedule_type?: 'weekly' | 'date_wise';
  class_date?: string | null;
  effective_from?: string | null;
  effective_to?: string | null;
  day_of_week?: number;
  day_of_weeks?: number[];
  start_time: string;
  end_time: string;
  room_no?: string;
  slot_type?: string;
  notes?: string;
  academic_year?: string | null;
  period_number?: number | null;
  periods_count?: number;
}): Promise<TimetableSlotItem[]> => {
  useStaffStore.setState({ saving: true, error: null });
  try {
    const res = await API.post<ApiResponse<TimetableSlotItem[]>>('/staff/timetable', payload);
    return res.data.data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to create timetable slot';
    useStaffStore.setState({ error: message });
    throw err;
  } finally {
    useStaffStore.setState({ saving: false });
  }
};

export const cancelTimetableSlot = async (slotId: string): Promise<void> => {
  useStaffStore.setState({ saving: true, error: null });
  try {
    await API.patch(`/staff/timetable/${encodeURIComponent(slotId)}`, { action: 'cancel' });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to cancel timetable slot';
    useStaffStore.setState({ error: message });
    throw err;
  } finally {
    useStaffStore.setState({ saving: false });
  }
};

export const extendTimetableSlot = async (slotId: string, effectiveTo: string): Promise<void> => {
  useStaffStore.setState({ saving: true, error: null });
  try {
    await API.patch(`/staff/timetable/${encodeURIComponent(slotId)}`, {
      action: 'extend',
      effective_to: effectiveTo,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to extend timetable slot';
    useStaffStore.setState({ error: message });
    throw err;
  } finally {
    useStaffStore.setState({ saving: false });
  }
};

export const deleteTimetableSlot = async (slotId: string): Promise<void> => {
  useStaffStore.setState({ saving: true, error: null });
  try {
    await API.delete(`/staff/timetable/${encodeURIComponent(slotId)}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to delete timetable slot';
    useStaffStore.setState({ error: message });
    throw err;
  } finally {
    useStaffStore.setState({ saving: false });
  }
};

export const getStaffDepartments = async (params?: {
  department_type?: string;
  active_only?: boolean;
}): Promise<StaffDepartmentItem[]> => {
  useStaffStore.setState({ loading: true, error: null });
  try {
    const res = await API.get<ApiResponse<StaffDepartmentItem[]>>('/staff/departments', { params });
    useStaffStore.setState({ departments: res.data.data || [] });
    return res.data.data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch staff departments';
    useStaffStore.setState({ error: message });
    throw err;
  } finally {
    useStaffStore.setState({ loading: false });
  }
};

export const createStaffDepartment = async (payload: {
  name: string;
  department_type: 'teaching' | 'non_teaching' | 'all';
  description?: string;
  is_active?: boolean;
}): Promise<StaffDepartmentItem> => {
  useStaffStore.setState({ saving: true, error: null });
  try {
    const res = await API.post<ApiResponse<StaffDepartmentItem>>('/staff/departments', payload);
    return res.data.data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to create staff department';
    useStaffStore.setState({ error: message });
    throw err;
  } finally {
    useStaffStore.setState({ saving: false });
  }
};

export const updateStaffDepartment = async (
  deptId: string,
  payload: {
    name: string;
    department_type: 'teaching' | 'non_teaching' | 'all';
    description?: string;
    is_active?: boolean;
  },
): Promise<StaffDepartmentItem> => {
  useStaffStore.setState({ saving: true, error: null });
  try {
    const res = await API.put<ApiResponse<StaffDepartmentItem>>(`/staff/departments/${encodeURIComponent(deptId)}`, payload);
    return res.data.data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to update staff department';
    useStaffStore.setState({ error: message });
    throw err;
  } finally {
    useStaffStore.setState({ saving: false });
  }
};

export const deleteStaffDepartment = async (deptId: string): Promise<void> => {
  useStaffStore.setState({ saving: true, error: null });
  try {
    await API.delete(`/staff/departments/${encodeURIComponent(deptId)}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to delete staff department';
    useStaffStore.setState({ error: message });
    throw err;
  } finally {
    useStaffStore.setState({ saving: false });
  }
};

export const getStaffAssignments = async (params?: {
  staff_id?: string;
  academic_year?: string;
  status?: string;
  branch_id?: string;
  course_id?: string;
  batch_id?: string;
  subject_id?: string;
}): Promise<StaffAssignmentRecord[]> => {
  useStaffStore.setState({ loading: true, error: null });
  try {
    const res = await API.get<ApiResponse<StaffAssignmentRecord[]>>('/staff/assignments', { params });
    return res.data.data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch staff assignments';
    useStaffStore.setState({ error: message });
    throw err;
  } finally {
    useStaffStore.setState({ loading: false });
  }
};

export const createStaffAssignment = async (payload: {
  staff_id: string;
  academic_year: string;
  branch_id?: string | null;
  section_label?: string | null;
  course_id?: string | null;
  batch_id?: string | null;
  subject_id?: string | null;
  role_type?: StaffAssignmentRecord['role_type'];
  periods_per_week?: number;
  start_date?: string | null;
  end_date?: string | null;
  notes?: string | null;
}): Promise<StaffAssignmentRecord> => {
  useStaffStore.setState({ saving: true, error: null });
  try {
    const res = await API.post<ApiResponse<StaffAssignmentRecord>>('/staff/assignments', payload);
    return res.data.data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to create staff assignment';
    useStaffStore.setState({ error: message });
    throw err;
  } finally {
    useStaffStore.setState({ saving: false });
  }
};

export const updateStaffAssignment = async (
  assignmentId: string,
  payload: Partial<{
    academic_year: string;
    branch_id: string | null;
    section_label: string | null;
    course_id: string | null;
    batch_id: string | null;
    subject_id: string | null;
    role_type: StaffAssignmentRecord['role_type'];
    periods_per_week: number;
    start_date: string | null;
    end_date: string | null;
    status: StaffAssignmentRecord['status'];
    notes: string | null;
  }>,
): Promise<StaffAssignmentRecord> => {
  useStaffStore.setState({ saving: true, error: null });
  try {
    const res = await API.put<ApiResponse<StaffAssignmentRecord>>(
      `/staff/assignments/${encodeURIComponent(assignmentId)}`,
      payload,
    );
    return res.data.data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to update staff assignment';
    useStaffStore.setState({ error: message });
    throw err;
  } finally {
    useStaffStore.setState({ saving: false });
  }
};

export const transferOrReassignStaff = async (
  assignmentId: string,
  payload: {
    action_type: 'transfer' | 'reassign';
    effective_date?: string | null;
    reason: string;
    to_staff_id?: string | null;
    new_academic_year?: string | null;
    new_branch_id?: string | null;
    new_section_label?: string | null;
    new_course_id?: string | null;
    new_batch_id?: string | null;
    new_subject_id?: string | null;
    new_role_type?: StaffAssignmentRecord['role_type'];
    new_periods_per_week?: number;
    notes?: string | null;
  },
): Promise<StaffAssignmentRecord> => {
  useStaffStore.setState({ saving: true, error: null });
  try {
    const res = await API.post<ApiResponse<StaffAssignmentRecord>>(
      `/staff/assignments/${encodeURIComponent(assignmentId)}/transfer`,
      payload,
    );
    return res.data.data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to transfer staff assignment';
    useStaffStore.setState({ error: message });
    throw err;
  } finally {
    useStaffStore.setState({ saving: false });
  }
};

export const deleteStaffAssignment = async (assignmentId: string): Promise<void> => {
  useStaffStore.setState({ saving: true, error: null });
  try {
    await API.delete(`/staff/assignments/${encodeURIComponent(assignmentId)}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to delete staff assignment';
    useStaffStore.setState({ error: message });
    throw err;
  } finally {
    useStaffStore.setState({ saving: false });
  }
};

export const getAllStaffHistory = async (params?: {
  staff_id?: string;
  event_type?: string;
  search?: string;
}): Promise<StaffHistoryAuditItem[]> => {
  useStaffStore.setState({ loading: true, error: null });
  try {
    const res = await API.get<ApiResponse<StaffHistoryAuditItem[]>>('/staff/history', { params });
    return res.data.data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch staff history';
    useStaffStore.setState({ error: message });
    throw err;
  } finally {
    useStaffStore.setState({ loading: false });
  }
};

export const getWorkloadOverview = async (params?: {
  academic_year?: string;
  branch_id?: string;
  department?: string;
  status?: string;
}): Promise<WorkloadOverviewPayload> => {
  useStaffStore.setState({ loading: true, error: null });
  try {
    const res = await API.get<ApiResponse<WorkloadOverviewPayload>>('/staff/workload/overview', { params });
    return res.data.data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch workload overview';
    useStaffStore.setState({ error: message });
    throw err;
  } finally {
    useStaffStore.setState({ loading: false });
  }
};

export const updateTeacherWorkloadLimits = async (
  staffId: string,
  payload: { max_weekly_periods: number; min_weekly_periods: number; max_weekly_hours?: number },
): Promise<void> => {
  useStaffStore.setState({ saving: true, error: null });
  try {
    await API.patch(`/staff/workload/${encodeURIComponent(staffId)}/limits`, payload);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to update workload limits';
    useStaffStore.setState({ error: message });
    throw err;
  } finally {
    useStaffStore.setState({ saving: false });
  }
};

export const getSubstitutions = async (params?: {
  date?: string;
  staff_id?: string;
  status?: string;
}): Promise<TeacherSubstitutionItem[]> => {
  useStaffStore.setState({ loading: true, error: null });
  try {
    const res = await API.get<ApiResponse<TeacherSubstitutionItem[]>>('/staff/substitutions', { params });
    return res.data.data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch substitutions';
    useStaffStore.setState({ error: message });
    throw err;
  } finally {
    useStaffStore.setState({ loading: false });
  }
};

export const createSubstitution = async (payload: {
  timetable_slot_id?: string | null;
  original_staff_id: string;
  substitute_staff_id: string;
  substitution_date: string;
  start_time?: string | null;
  end_time?: string | null;
  period_number?: number | null;
  batch_id?: string | null;
  subject_id?: string | null;
  room_no?: string | null;
  reason?: string | null;
}): Promise<TeacherSubstitutionItem> => {
  useStaffStore.setState({ saving: true, error: null });
  try {
    const res = await API.post<ApiResponse<TeacherSubstitutionItem>>('/staff/substitutions', payload);
    return res.data.data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to create substitution';
    useStaffStore.setState({ error: message });
    throw err;
  } finally {
    useStaffStore.setState({ saving: false });
  }
};

export const updateSubstitutionStatus = async (
  subId: string,
  status: 'assigned' | 'completed' | 'cancelled',
): Promise<void> => {
  useStaffStore.setState({ saving: true, error: null });
  try {
    await API.patch(`/staff/substitutions/${encodeURIComponent(subId)}/status`, { status });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to update substitution status';
    useStaffStore.setState({ error: message });
    throw err;
  } finally {
    useStaffStore.setState({ saving: false });
  }
};

export const deleteSubstitution = async (subId: string): Promise<void> => {
  useStaffStore.setState({ saving: true, error: null });
  try {
    await API.delete(`/staff/substitutions/${encodeURIComponent(subId)}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to delete substitution';
    useStaffStore.setState({ error: message });
    throw err;
  } finally {
    useStaffStore.setState({ saving: false });
  }
};

export const getWorkloadReports = async (params?: {
  academic_year?: string;
  branch_id?: string;
  department?: string;
}): Promise<WorkloadReportsPayload> => {
  useStaffStore.setState({ loading: true, error: null });
  try {
    const res = await API.get<ApiResponse<WorkloadReportsPayload>>('/staff/workload/reports', { params });
    return res.data.data;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch workload reports';
    useStaffStore.setState({ error: message });
    throw err;
  } finally {
    useStaffStore.setState({ loading: false });
  }
};
