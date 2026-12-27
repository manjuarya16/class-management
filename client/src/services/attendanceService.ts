import axios from 'axios';
import { API } from '@/config';

export type StudentAttendanceRow = {
  id: string;
  student_id: string;
  name: string;
  roll_number?: string | null;
  course_id?: string | null;
  batch_id?: string | null;
  branch_id?: string | null;
  course_name?: string | null;
  batch_name?: string | null;
  attendance_status?: 'present' | 'absent' | 'late' | 'leave' | 'excused' | null;
  attendance_remarks?: string | null;
  attendance_marked_at?: string | null;
  attendance_marked_by_name?: string | null;
  check_in_time?: string | null;
  check_out_time?: string | null;
};

export type EmployeeAttendanceRow = {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  role_name?: string | null;
  designation?: string | null;
  branch_ids?: string[] | null;
  attendance_status?: 'present' | 'absent' | 'late' | 'leave' | 'half_day' | null;
  check_in_time?: string | null;
  check_out_time?: string | null;
  break_minutes?: number;
  working_minutes?: number;
  overtime_minutes?: number;
  remarks?: string | null;
};

export type EmployeeAttendanceRangeRow = EmployeeAttendanceRow & {
  attendance_date: string;
};

export type LectureAttendanceHistoryRow = {
  attendance_date: string;
  teacher_id: string;
  teacher_name: string;
  course_id: string | null;
  course_name?: string | null;
  batch_id: string;
  batch_name: string;
  subject_id: string;
  subject_name: string;
  attendance_status: 'present';
  marked_at: string;
  marked_by_name: string | null;
};

export type LectureAttendanceScheduleOption = {
  timetable_slot_id: string | null;
  teacher_id?: string | null;
  teacher_name?: string | null;
  course_id?: string | null;
  course_name?: string | null;
  batch_id: string;
  batch_name: string;
  subject_id?: string | null;
  subject_name?: string | null;
  lecture_start_time: string | null;
  lecture_end_time: string | null;
};

export type LeaveRequest = {
  id: string;
  applicant_type: 'student' | 'staff';
  applicant_role?: 'student' | 'teacher' | 'staff';
  employee_id?: string | null;
  applicant_name: string;
  applicant_identifier?: string | null;
  leave_type_name: string;
  start_date: string;
  end_date: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  review_remarks?: string | null;
};

export type StudentPortalAttendanceEntry = {
  attendance_date: string;
  status: 'present' | 'absent' | 'late' | 'leave' | 'excused';
  remarks?: string | null;
  course_name?: string | null;
  batch_name?: string | null;
  subject_name?: string | null;
  lecture_start_time?: string | null;
  lecture_end_time?: string | null;
  teacher_name?: string | null;
};

export type StudentPortalTimetableSlot = {
  id: string;
  class_date?: string | null;
  day_of_week: number;
  start_time: string;
  end_time: string;
  room_no?: string | null;
  slot_type: string;
  batch_id: string;
  batch_name: string;
  batch_code?: string | null;
  course_id?: string | null;
  course_name?: string | null;
  subject_id: string;
  subject_name: string;
  subject_code?: string | null;
  teacher_name?: string | null;
};

export type StudentDailyAttendance = {
  attendance_date: string;
  status: 'present' | 'late';
  check_in_time: string;
  check_out_time?: string | null;
};

export type EmployeeAttendanceHistoryEntry = {
  attendance_date: string;
  status: 'present' | 'absent' | 'late' | 'leave' | 'half_day';
  check_in_time?: string | null;
  check_out_time?: string | null;
  break_minutes: number;
  late_minutes: number;
  early_departure_minutes: number;
  working_minutes: number;
  overtime_minutes: number;
  remarks?: string | null;
};

export type TeacherAssignedBatch = {
  id: string;
  name: string;
  code?: string | null;
  course_id: string | null;
  branch_id: string | null;
  course_name: string | null;
  subject_ids?: string[];
};

export type TeacherSubjectAttendanceHistoryRow = {
  id: string;
  attendance_date: string;
  status: 'present';
  check_in_time: string;
  course_name: string | null;
  batch_name: string;
  subject_name: string;
};

export type InstituteHoliday = {
  id: string;
  title: string;
  holiday_date: string;
  end_date?: string | null;
  holiday_type?: string | null;
  applies_to?: string | null;
  description?: string | null;
};

export type PersonalLeaveEntry = {
  id: string;
  start_date: string;
  end_date: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  leave_type_name: string;
  reason?: string | null;
  review_remarks?: string | null;
};

export type LeaveTypeOption = {
  id: string;
  name: string;
  code: string;
};

export type LeaveHolidayCalendarData = {
  year: number;
  holidays: InstituteHoliday[];
  leaves: PersonalLeaveEntry[];
  leave_types: LeaveTypeOption[];
};

export type AttendanceQrToken = {
  token: string;
  expires_at?: string;
};

export type AttendanceQrScanResult = {
  outcome: string;
  member_type?: 'student' | 'teacher' | 'staff';
  student_id?: string;
  name?: string;
  status?: string;
  action?: 'check_in' | 'check_out';
  attendance_date?: string;
};

type ApiResponse<T> = {
  success: boolean;
  data: T;
  message?: string;
};

const withTransientRetry = async <T>(request: () => Promise<T>): Promise<T> => {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await request();
    } catch (error: unknown) {
      if (!axios.isAxiosError(error) || axios.isCancel(error)) throw error;

      const status = error.response?.status;
      const isTransient = status === undefined || status === 429 || status >= 500;
      if (!isTransient || attempt >= 2) throw error;

      await new Promise((resolve) => window.setTimeout(resolve, 300 * (attempt + 1)));
    }
  }
};

export const getStudentAttendanceQrToken = async () => {
  return withTransientRetry(async () => {
    const response = await API.get<ApiResponse<AttendanceQrToken>>('/public/student/attendance/qr-token');
    return response.data.data;
  });
};

export const getStudentAttendanceCardQrToken = async (studentId: string) => {
  return withTransientRetry(async () => {
    const response = await API.get<ApiResponse<AttendanceQrToken>>(
      `/students/${encodeURIComponent(studentId)}/attendance-card-qr`,
    );
    return response.data.data;
  });
};

export const getStaffAttendanceCardQrToken = async (staffId: string) => {
  const response = await API.get<ApiResponse<AttendanceQrToken>>(
    `/staff/${encodeURIComponent(staffId)}/attendance-card-qr`,
  );
  return response.data.data;
};

export const getUserAttendanceCardQrToken = async (userId: string) => {
  const response = await API.get<ApiResponse<AttendanceQrToken>>(
    `/user-roles/users/${encodeURIComponent(userId)}/attendance-card-qr`,
  );
  return response.data.data;
};

export const getEmployeeAttendanceQrToken = async () => {
  const response = await API.get<ApiResponse<AttendanceQrToken>>('/attendance/qr-token');
  return response.data.data;
};

export const scanAttendanceQrToken = async (
  token: string,
  scanTarget: 'employee' | 'student' | 'any',
) => {
  try {
    const response = await API.post<ApiResponse<AttendanceQrScanResult>>('/attendance/qr-scan', {
      token,
      scan_target: scanTarget,
    });
    return {
      result: response.data.data,
      message: response.data.message || 'Attendance recorded.',
    };
  } catch (error: unknown) {
    if (axios.isAxiosError<ApiResponse<AttendanceQrScanResult>>(error)) {
      throw new Error(error.response?.data?.message || 'Unable to record attendance from this QR code.');
    }
    throw error;
  }
};

export const scanTeacherSubjectAttendanceQr = async (attendance: {
  token: string;
  attendance_date: string;
  course_id: string | null;
  batch_id: string;
  subject_id: string;
}) => {
  try {
    const response = await API.post<ApiResponse<{ id: string }>>(
      '/attendance/teacher/subject-qr-scan',
      attendance,
    );
    return response.data.message || 'Teacher subject attendance marked present.';
  } catch (error: unknown) {
    if (axios.isAxiosError<ApiResponse<{ id: string }>>(error)) {
      throw new Error(error.response?.data?.message || 'Unable to record your subject attendance.');
    }
    throw error;
  }
};

export const getMyTeacherSubjectAttendanceHistory = async () => {
  const response = await API.get<ApiResponse<{
    history: TeacherSubjectAttendanceHistoryRow[];
  }>>('/attendance/teacher/subject-history');
  return response.data.data.history;
};

export const getStudentPortalAttendance = async () => {
  const response = await API.get<ApiResponse<{
    attendance: StudentPortalAttendanceEntry[];
    daily_attendance: StudentDailyAttendance | null;
    summary: {
      total: number;
      present: number;
      absent: number;
      late: number;
      leave: number;
      excused: number;
      attendance_percentage: number;
    };
  }>>('/public/student/attendance');
  return response.data.data;
};

export const getStudentPortalTimetable = async (): Promise<StudentPortalTimetableSlot[]> => {
  const response = await API.get<ApiResponse<StudentPortalTimetableSlot[]>>('/public/student/timetable');
  return response.data.data;
};

export const getMyEmployeeAttendance = async (year: number) => {
  const response = await API.get<ApiResponse<{
    year: number;
    category: 'teacher' | 'staff';
    attendance: EmployeeAttendanceHistoryEntry[];
    summary: {
      total: number;
      present: number;
      absent: number;
      late: number;
      leave: number;
      half_day: number;
    };
  }>>('/attendance/me', { params: { year } });
  return response.data.data;
};

export const getTeacherAssignedBatches = async () => {
  const response = await API.get<ApiResponse<TeacherAssignedBatch[]>>('/attendance/teacher/batches');
  return response.data.data;
};

export const getMyLeaveHolidayCalendar = async (year: number) => {
  const response = await API.get<ApiResponse<LeaveHolidayCalendarData>>('/attendance/calendar', {
    params: { year },
  });
  return response.data.data;
};

export const getStudentLeaveHolidayCalendar = async (year: number) => {
  const response = await API.get<ApiResponse<LeaveHolidayCalendarData>>('/public/student/calendar', {
    params: { year },
  });
  return response.data.data;
};

export const getStudentAttendance = async (params: {
  attendance_date: string;
  branch_id?: string;
  course_id?: string;
  batch_id?: string;
  subject_id?: string;
  timetable_slot_id?: string;
}) => {
  const response = await API.get<ApiResponse<{
    date: string;
    current_date: string;
    holiday: boolean;
    roster: StudentAttendanceRow[];
  }>>(
    '/attendance/students',
    { params },
  );
  return response.data.data;
};

export const saveStudentAttendance = async (payload: {
  attendance_date: string;
  branch_id?: string | null;
  course_id?: string | null;
  batch_id?: string | null;
  subject_id?: string | null;
  timetable_slot_id?: string | null;
  entries: Array<{
    student_id: string;
    status: 'present' | 'absent' | 'late' | 'leave' | 'excused';
    remarks?: string;
    marked_at?: string;
  }>;
}) => {
  const response = await API.post<ApiResponse<null>>('/attendance/students/bulk', payload);
  return response.data.message || 'Attendance saved';
};

export const manualStudentDailyPunch = async (payload: {
  student_id: string;
  action: 'check_in' | 'check_out';
  attendance_date: string;
  branch_id?: string | null;
  course_id?: string | null;
  batch_id?: string | null;
  subject_id?: string | null;
}) => {
  try {
    const response = await API.post<ApiResponse<null>>('/attendance/students/daily-punches/manual', payload);
    return response.data.message || 'Campus attendance updated.';
  } catch (error: unknown) {
    if (axios.isAxiosError<ApiResponse<null>>(error)) {
      throw new Error(error.response?.data?.message || 'Unable to record the manual campus punch.');
    }
    throw error;
  }
};

export const getEmployeeAttendance = async (category: 'teacher' | 'staff', attendanceDate: string) => {
  const response = await API.get<ApiResponse<{ date: string; holiday: boolean; employees: EmployeeAttendanceRow[] }>>(
    `/attendance/employees/${category}`,
    { params: { attendance_date: attendanceDate } },
  );
  return response.data.data;
};

export const getEmployeeAttendanceRange = async (
  category: 'teacher' | 'staff',
  fromDate: string,
  toDate: string,
) => {
  const response = await API.get<ApiResponse<{
    from_date: string;
    to_date: string;
    entries: EmployeeAttendanceRangeRow[];
  }>>(`/attendance/employees/${category}`, {
    params: { from_date: fromDate, to_date: toDate },
  });
  return response.data.data;
};

export const getLectureAttendanceHistory = async (
  fromDate: string,
  toDate: string,
  filters: {
    teacher_id?: string;
    course_id?: string;
    batch_id?: string;
    subject_id?: string;
  } = {},
) => {
  const response = await API.get<ApiResponse<{
    entries: LectureAttendanceHistoryRow[];
    slots: LectureAttendanceScheduleOption[];
  }>>(
    '/attendance/lectures',
    {
      params: {
        from_date: fromDate,
        to_date: toDate,
        ...filters,
      },
    },
  );
  return response.data.data;
};

export const saveEmployeeAttendance = async (payload: {
  category: 'teacher' | 'staff';
  attendance_date: string;
  branch_id?: string | null;
  entries: Array<{
    employee_id: string;
    status: 'present' | 'absent' | 'late' | 'leave' | 'half_day';
    check_in_time?: string | null;
    check_out_time?: string | null;
    break_minutes?: number;
    remarks?: string;
  }>;
}) => {
  try {
    const response = await API.post<ApiResponse<null>>('/attendance/employees/bulk', payload);
    return response.data.message || 'Attendance saved';
  } catch (error: unknown) {
    if (axios.isAxiosError<ApiResponse<null>>(error)) {
      throw new Error(error.response?.data?.message || error.message || 'Unable to save attendance');
    }
    throw error;
  }
};

export const getLeaveRequests = async (year?: number) => {
  const response = await API.get<ApiResponse<{
    types: Array<{ id: string; name: string; code: string }>;
    leaves: LeaveRequest[];
    staff: Array<{ id: string; name: string; role_name?: string | null; designation?: string | null }>;
    students: Array<{ id: string; name: string; identifier: string; roll_number?: string | null }>;
    can_review_student: boolean;
    can_review_staff: boolean;
    can_create_for_others: boolean;
  }>>(
    '/attendance/leaves',
    { params: year === undefined ? undefined : { year } },
  );
  return response.data.data;
};

export const createLeaveRequest = async (payload: {
  applicant_type: 'student' | 'staff';
  applicant_id?: string;
  employee_id?: string;
  leave_type_id: string;
  branch_id?: string | null;
  start_date: string;
  end_date: string;
  reason: string;
  supporting_document_url?: string | null;
}) => {
  const response = await API.post<ApiResponse<LeaveRequest>>('/attendance/leaves', payload);
  return response.data.message || 'Leave request submitted';
};

export const createStudentLeaveRequest = async (payload: {
  leave_type_id: string;
  start_date: string;
  end_date: string;
  reason: string;
}) => {
  const response = await API.post<ApiResponse<LeaveRequest>>('/public/student/leave-requests', payload);
  return response.data.message || 'Leave request submitted';
};

export const reviewLeaveRequest = async (id: string, payload: { status: 'approved' | 'rejected'; review_remarks?: string }) => {
  const response = await API.post<ApiResponse<LeaveRequest>>(`/attendance/leaves/${id}/review`, payload);
  return response.data.message || 'Leave request reviewed';
};

export const getAttendanceReportSummary = async (attendanceDate: string) => {
  const response = await API.get<ApiResponse<{
    date: string;
    students: Record<string, string>;
    teachers: Record<string, string>;
    staff: Record<string, string>;
  }>>('/attendance/reports/summary', { params: { attendance_date: attendanceDate } });
  return response.data.data;
};
