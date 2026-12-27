import { SearchableSelect } from '@/components/SearchableSelect';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { createLeaveRequest, getLeaveRequests } from '@/services/attendanceService';
import { getStaffList } from '@/store/staffStore';
import type { StaffProfileItem } from '@/interfaces/staffInterface';
import { showError, showSuccess } from '@/utils/swal';
import { usePermissions } from '@/utils/permissions';

const countLeaveDays = (startDate: string, endDate: string) => {
  if (!startDate || !endDate || endDate < startDate) return 0;
  const [startYear, startMonth, startDay] = startDate.split('-').map(Number);
  const [endYear, endMonth, endDay] = endDate.split('-').map(Number);
  const start = Date.UTC(startYear, startMonth - 1, startDay);
  const end = Date.UTC(endYear, endMonth - 1, endDay);
  return Math.floor((end - start) / 86_400_000) + 1;
};

const getLocalDateString = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const CreateLeave = () => {
  const { isFullAdmin } = usePermissions();
  const [staff, setStaff] = useState<StaffProfileItem[]>([]);
  const [types, setTypes] = useState<Array<{ id: string; name: string; code: string }>>([]);
  const [employeeUserId, setEmployeeUserId] = useState('');
  const [leaveTypeId, setLeaveTypeId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [notAuthorized, setNotAuthorized] = useState(false);

  useEffect(() => {
    let active = true;
    if (!isFullAdmin) {
      setNotAuthorized(true);
      setLoading(false);
      return () => { active = false; };
    }

    const loadFormData = async () => {
      setLoading(true);
      setLoadError('');
      try {
        const leaveData = await getLeaveRequests(new Date().getFullYear());
        if (!leaveData.can_create_for_others) {
          if (active) setNotAuthorized(true);
          return;
        }
        const staffList = await getStaffList({ status: 'active' });
        if (!active) return;
        const activeEmployees = staffList.filter((employee) =>
          employee.user_id
          && employee.employment_status === 'active'
          && employee.user_account_status?.toLowerCase() === 'active',
        );
        setStaff(activeEmployees);
        setTypes(leaveData.types);
        setLeaveTypeId(leaveData.types[0]?.id || '');
      } catch (error) {
        if (active) {
          setLoadError(error instanceof Error ? error.message : 'Unable to load employees and leave types.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadFormData();
    return () => { active = false; };
  }, [isFullAdmin]);

  const selectedEmployee = useMemo(
    () => staff.find((employee) => employee.user_id === employeeUserId),
    [employeeUserId, staff],
  );
  const leaveDays = countLeaveDays(startDate, endDate);
  const todayDate = getLocalDateString(new Date());

  if (notAuthorized || !isFullAdmin) {
    return <Navigate to="/attendance/leaves" replace />;
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!employeeUserId || !leaveTypeId || !startDate || !endDate || !reason.trim()) {
      void showError('Complete the form', 'Select an employee and leave type, then provide dates and a reason.');
      return;
    }
    if (endDate < startDate) {
      void showError('Invalid dates', 'The end date cannot be before the start date.');
      return;
    }
    if (startDate < todayDate) {
      void showError('Invalid dates', 'Leave cannot start on a past date.');
      return;
    }

    setIsSubmitting(true);
    try {
      const message = await createLeaveRequest({
        applicant_type: 'staff',
        applicant_id: employeeUserId,
        leave_type_id: leaveTypeId,
        start_date: startDate,
        end_date: endDate,
        reason: reason.trim(),
      });
      void showSuccess('Leave submitted', message);
      setEmployeeUserId('');
      setStartDate('');
      setEndDate('');
      setReason('');
    } catch (error) {
      void showError('Submit Failed', error instanceof Error ? error.message : 'Unable to submit leave.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-4">
      <form onSubmit={(event) => void submit(event)} className="card lg:col-span-3">
        <div className="card-header">
          <h2 className="card-title">Add Leave for Employee</h2>
        </div>
        <div className="card-body space-y-5">
          {loadError && (
            <p role="alert" className="rounded-md bg-danger/10 p-3 text-sm text-danger">{loadError}</p>
          )}
          <div className="grid gap-5 md:grid-cols-2">
            <label className="text-sm text-default-800">
              Employee
              <SearchableSelect
                className="form-input mt-2 w-full"
                value={employeeUserId}
                onChange={(event) => setEmployeeUserId(event.target.value)}
                required
                disabled={loading || staff.length === 0}
              >
                <option value="">
                  {loading ? 'Loading employees...' : staff.length ? 'Select Employee' : 'No active employees available'}
                </option>
                {staff.map((employee) => (
                  <option key={employee.user_id} value={employee.user_id || ''}>
                    {employee.full_name} ({employee.employee_id})
                  </option>
                ))}
              </SearchableSelect>
            </label>
            <label className="text-sm text-default-800">
              Employee ID
              <input
                className="form-input mt-2 w-full"
                value={selectedEmployee?.employee_id || ''}
                placeholder="Select an employee"
                readOnly
              />
            </label>
            <label className="text-sm text-default-800">
              Leave Type
              <SearchableSelect
                className="form-input mt-2 w-full"
                value={leaveTypeId}
                onChange={(event) => setLeaveTypeId(event.target.value)}
                required
                disabled={loading || types.length === 0}
              >
                <option value="">{types.length ? 'Select Leave Type' : 'No active leave types available'}</option>
                {types.map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}
              </SearchableSelect>
            </label>
            <label className="text-sm text-default-800">
              Number of Days
              <input className="form-input mt-2 w-full" value={leaveDays || ''} placeholder="Calculated from dates" readOnly />
            </label>
            <label className="text-sm text-default-800">
              From
              <input
                className="form-input mt-2 w-full"
                type="date"
                value={startDate}
                min={todayDate}
                onChange={(event) => {
                  setStartDate(event.target.value);
                  if (endDate && event.target.value > endDate) setEndDate(event.target.value);
                }}
                required
              />
            </label>
            <label className="text-sm text-default-800">
              To
              <input
                className="form-input mt-2 w-full"
                type="date"
                value={endDate}
                min={startDate || todayDate}
                onChange={(event) => setEndDate(event.target.value)}
                required
              />
            </label>
          </div>
          <label className="block text-sm text-default-800">
            Reason
            <textarea
              className="form-input mt-2 w-full"
              rows={4}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              maxLength={2000}
              required
            />
          </label>
          <div className="flex justify-end">
            <button
              type="submit"
              className="btn bg-primary text-white"
              disabled={loading || isSubmitting || !staff.length || !types.length}
            >
              {isSubmitting ? 'Submitting...' : 'Submit Leave'}
            </button>
          </div>
        </div>
      </form>

      <aside className="card h-fit">
        <div className="card-header">
          <h2 className="card-title">Employee Details</h2>
        </div>
        <div className="card-body space-y-3 text-sm">
          {selectedEmployee ? (
            <>
              <p><span className="text-default-500">Name:</span> {selectedEmployee.full_name}</p>
              <p><span className="text-default-500">Employee ID:</span> {selectedEmployee.employee_id}</p>
              {selectedEmployee.designation && <p><span className="text-default-500">Designation:</span> {selectedEmployee.designation}</p>}
              {selectedEmployee.department && <p><span className="text-default-500">Department:</span> {selectedEmployee.department}</p>}
            </>
          ) : (
            <p className="text-default-500">Select an active employee to see their details.</p>
          )}
          <p className="border-t border-default-200 pt-3 text-default-500">
            This request will be submitted as pending for the normal leave approval process.
          </p>
        </div>
      </aside>
    </div>
  );
};

export default CreateLeave;
