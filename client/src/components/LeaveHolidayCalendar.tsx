import { useEffect, useState } from 'react';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import interactionPlugin from '@fullcalendar/interaction';
import listPlugin from '@fullcalendar/list';
import timeGridPlugin from '@fullcalendar/timegrid';
import type { InstituteHoliday, LeaveTypeOption, PersonalLeaveEntry } from '@/services/attendanceService';

type Props = {
  holidays: InstituteHoliday[];
  leaves: PersonalLeaveEntry[];
  loading: boolean;
  error?: string;
  year: number;
  onYearChange: (year: number) => void;
  leaveTypes?: LeaveTypeOption[];
  onSubmitLeave?: (payload: {
    leave_type_id: string;
    start_date: string;
    end_date: string;
    reason: string;
  }) => Promise<void>;
};

const leaveColors: Record<PersonalLeaveEntry['status'], string> = {
  approved: '#10b981',
  pending: '#f59e0b',
  rejected: '#ef4444',
  cancelled: '#9ca3af',
};

const getExclusiveEndDate = (date: string) => {
  const [year, month, day] = date.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
};

const getLocalDateString = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const LeaveHolidayCalendar = ({
  holidays,
  leaves,
  loading,
  error,
  year,
  onYearChange,
  leaveTypes = [],
  onSubmitLeave,
}: Props) => {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [leaveTypeId, setLeaveTypeId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reason, setReason] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const todayDate = getLocalDateString(new Date());

  useEffect(() => {
    if (!leaveTypeId && leaveTypes.length > 0) setLeaveTypeId(leaveTypes[0].id);
  }, [leaveTypeId, leaveTypes]);

  const openDialog = (date = '') => {
    setStartDate(date);
    setEndDate(date);
    setReason('');
    setFormError(date && date < todayDate ? 'Past dates cannot be requested as leave.' : '');
    setDialogOpen(true);
  };

  const submitLeave = async () => {
    if (!onSubmitLeave) return;
    if (!leaveTypeId || !startDate || !endDate || !reason.trim()) {
      setFormError('Choose a leave type and dates, and provide a reason.');
      return;
    }
    if (endDate < startDate) {
      setFormError('End date cannot be before start date.');
      return;
    }
    if (startDate < todayDate) {
      setFormError('Past dates cannot be requested as leave.');
      return;
    }
    setSubmitting(true);
    setFormError('');
    try {
      await onSubmitLeave({ leave_type_id: leaveTypeId, start_date: startDate, end_date: endDate, reason: reason.trim() });
      setDialogOpen(false);
      setReason('');
    } catch (submitError) {
      setFormError(submitError instanceof Error ? submitError.message : 'Unable to submit your leave request.');
    } finally {
      setSubmitting(false);
    }
  };

  const events = [
    ...holidays.map((holiday) => ({
      id: `holiday-${holiday.id}`,
      title: `Holiday: ${holiday.title}`,
      start: holiday.holiday_date.slice(0, 10),
      end: getExclusiveEndDate(holiday.end_date || holiday.holiday_date),
      allDay: true,
      backgroundColor: '#3b82f6',
      borderColor: '#3b82f6',
      extendedProps: { description: holiday.description || holiday.holiday_type || 'Institute holiday' },
    })),
    ...leaves.map((leave) => ({
      id: `leave-${leave.id}`,
      title: `My Leave: ${leave.leave_type_name} (${leave.status})`,
      start: leave.start_date.slice(0, 10),
      end: getExclusiveEndDate(leave.end_date),
      allDay: true,
      backgroundColor: leaveColors[leave.status],
      borderColor: leaveColors[leave.status],
      extendedProps: { description: leave.review_remarks || leave.reason || `Leave ${leave.status}` },
    })),
  ];

  return (
    <section className="card p-4">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">Leave &amp; Holiday Calendar</h2>
          <p className="text-sm text-default-500">Showing institute holidays and your leave requests for {year}.</p>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs">
            <span className="flex items-center gap-1.5"><i className="size-3 rounded-sm bg-blue-500" />Holiday</span>
            {Object.entries(leaveColors).map(([status, color]) => (
              <span key={status} className="flex items-center gap-1.5">
                <i className="size-3 rounded-sm" style={{ backgroundColor: color }} />
                {status.charAt(0).toUpperCase() + status.slice(1)} leave
              </span>
            ))}
          </div>
          {onSubmitLeave && (
            <button type="button" className="btn btn-sm bg-primary text-white" onClick={() => openDialog()}>
              Apply for Leave
            </button>
          )}
        </div>
      </div>
      {error && <p role="alert" className="mb-3 rounded-lg bg-danger/10 p-3 text-sm text-danger">{error}</p>}
      <FullCalendar
        plugins={[dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin]}
        initialView="dayGridMonth"
        headerToolbar={{
          left: 'prev,next today',
          center: 'title',
          right: 'dayGridMonth,timeGridWeek,timeGridDay,listMonth',
        }}
        buttonText={{ today: 'Today', month: 'Month', week: 'Week', day: 'Day', list: 'List' }}
        events={events}
        height="auto"
        dayMaxEvents
        datesSet={(info) => onYearChange(info.view.currentStart.getFullYear())}
        dateClick={onSubmitLeave ? (info) => openDialog(info.dateStr.slice(0, 10)) : undefined}
        eventDidMount={(info) => {
          info.el.title = info.event.extendedProps.description || info.event.title;
        }}
      />
      {loading && <p className="mt-2 text-center text-xs text-default-500">Loading calendar...</p>}
      {dialogOpen && onSubmitLeave && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="leave-request-dialog-title"
            className="card w-full max-w-lg"
          >
            <header className="border-b border-default-200 p-4">
              <h3 id="leave-request-dialog-title" className="font-semibold">Apply for Leave</h3>
            </header>
            <div className="space-y-3 p-4">
              <label className="block text-sm text-default-600">
                Leave type
                <select
                  className="form-input mt-1 w-full"
                  value={leaveTypeId}
                  onChange={(event) => setLeaveTypeId(event.target.value)}
                  disabled={leaveTypes.length === 0}
                >
                  {leaveTypes.length === 0 ? (
                    <option value="">No leave types configured</option>
                  ) : leaveTypes.map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}
                </select>
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-sm text-default-600">
                  Start date
                  <input className="form-input mt-1 w-full" type="date" value={startDate} min={todayDate} onChange={(event) => setStartDate(event.target.value)} />
                </label>
                <label className="block text-sm text-default-600">
                  End date
                  <input className="form-input mt-1 w-full" type="date" value={endDate} min={startDate || todayDate} onChange={(event) => setEndDate(event.target.value)} />
                </label>
              </div>
              <label className="block text-sm text-default-600">
                Reason
                <textarea className="form-input mt-1 w-full" rows={3} value={reason} onChange={(event) => setReason(event.target.value)} />
              </label>
              {formError && <p role="alert" className="rounded-lg bg-danger/10 p-2 text-sm text-danger">{formError}</p>}
            </div>
            <footer className="flex justify-end gap-2 border-t border-default-200 p-4">
              <button type="button" className="btn border border-default-200" disabled={submitting} onClick={() => setDialogOpen(false)}>
                Cancel
              </button>
              <button type="button" className="btn bg-primary text-white" disabled={submitting || leaveTypes.length === 0} onClick={() => void submitLeave()}>
                {submitting ? 'Submitting...' : 'Submit Request'}
              </button>
            </footer>
          </section>
        </div>
      )}
    </section>
  );
};

export default LeaveHolidayCalendar;
