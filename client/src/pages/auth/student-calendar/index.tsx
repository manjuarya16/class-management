import { useEffect, useState } from 'react';
import LeaveHolidayCalendar from '@/components/LeaveHolidayCalendar';
import StudentPortalPage from '@/pages/auth/student-portal/StudentPortalPage';
import {
  createStudentLeaveRequest,
  getStudentLeaveHolidayCalendar,
  type LeaveHolidayCalendarData,
} from '@/services/attendanceService';
import { showSuccess } from '@/utils/swal';

const StudentLeaveHolidayCalendar = () => {
  const [year, setYear] = useState(new Date().getFullYear());
  const [calendar, setCalendar] = useState<LeaveHolidayCalendarData>({ year, holidays: [], leaves: [], leave_types: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    getStudentLeaveHolidayCalendar(year)
      .then((data) => {
        if (active) setCalendar(data);
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : 'Unable to load your calendar.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [year]);

  const submitLeave = async (payload: {
    leave_type_id: string;
    start_date: string;
    end_date: string;
    reason: string;
  }) => {
    const message = await createStudentLeaveRequest(payload);
    void showSuccess('Submitted', message);
    try {
      setCalendar(await getStudentLeaveHolidayCalendar(year));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Your request was submitted, but the calendar could not be refreshed.');
    }
  };

  return (
    <StudentPortalPage title="Leave & Holiday Calendar" description="Apply for leave and view holidays and your request status. Your assigned teacher reviews student leave.">
      {() => (
        <LeaveHolidayCalendar
          holidays={calendar.holidays}
          leaves={calendar.leaves}
          leaveTypes={calendar.leave_types}
          onSubmitLeave={submitLeave}
          loading={loading}
          error={error}
          year={year}
          onYearChange={setYear}
        />
      )}
    </StudentPortalPage>
  );
};

export default StudentLeaveHolidayCalendar;
