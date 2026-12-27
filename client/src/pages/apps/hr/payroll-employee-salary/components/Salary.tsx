import { useCallback, useEffect, useState } from 'react';
import { LuCheck, LuCircleAlert, LuRefreshCw, LuX } from 'react-icons/lu';
import { getMonthlyPayroll, getPayrollTeachingSessions, reviewPayrollTeachingSession, savePaidLeaveDays } from '@/store/payrollStore';
import type { MonthlyPayrollEmployee, PayrollTeachingSession } from '@/interfaces/payrollInterface';
import { showError, showSuccess } from '@/utils/swal';

const currentMonth = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
};

const formatMoney = (value: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);

const getMaxPaidLeaveDays = (employee: MonthlyPayrollEmployee, month: string) => {
  const [year, monthNumber] = month.split('-').map(Number);
  const daysInMonth = new Date(year, monthNumber, 0).getDate();
  return Math.max(0, daysInMonth - employee.full_days - employee.half_days * 0.5);
};

const salaryTypeLabel = (salaryType: string) => {
  switch (salaryType) {
    case 'per_lecture': return 'Per Lecture';
    case 'hourly': return 'Per Hour';
    case 'per_day': return 'Per Day';
    case 'contract': return 'Fixed Contract';
    default: return 'Monthly Salary';
  }
};

const recalculatePaidLeave = (employee: MonthlyPayrollEmployee, paidLeaveDays: number) => {
  const eligibleDays = employee.full_days + employee.half_days * 0.5 + paidLeaveDays;
  const units = employee.salary_type === 'per_day' ? eligibleDays : employee.units;
  const basePay = Math.round(employee.rate * units * 100) / 100;
  const grossPay = Math.round((basePay + employee.allowances) * 100) / 100;
  return {
    ...employee,
    paid_leave_days: paidLeaveDays,
    eligible_days: Math.round(eligibleDays * 100) / 100,
    units,
    base_pay: basePay,
    gross_pay: grossPay,
    net_pay: Math.round(Math.max(0, grossPay - employee.deductions) * 100) / 100,
  };
};

const Salary = () => {
  const [month, setMonth] = useState(currentMonth);
  const [employees, setEmployees] = useState<MonthlyPayrollEmployee[]>([]);
  const [leaveDrafts, setLeaveDrafts] = useState<Record<string, string>>({});
  const [savedLeaveDays, setSavedLeaveDays] = useState<Record<string, number>>({});
  const [sessions, setSessions] = useState<PayrollTeachingSession[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [savingLeaveId, setSavingLeaveId] = useState('');
  const [reviewingSessionId, setReviewingSessionId] = useState('');

  const loadPayroll = useCallback(async (showSpinner = true) => {
    if (showSpinner) setIsLoading(true);
    setError('');
    try {
      const [payrollRows, sessionRows] = await Promise.all([
        getMonthlyPayroll(month),
        getPayrollTeachingSessions(month),
      ]);
      setEmployees(payrollRows);
      setLeaveDrafts(Object.fromEntries(payrollRows.map(row => [row.staff_id, String(row.paid_leave_days)])));
      setSavedLeaveDays(Object.fromEntries(payrollRows.map(row => [row.staff_id, row.paid_leave_days])));
      setSessions(sessionRows);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load monthly payroll.');
    } finally {
      if (showSpinner) setIsLoading(false);
    }
  }, [month]);

  useEffect(() => {
    void loadPayroll();
  }, [loadPayroll]);

  const updatePaidLeaveDraft = (staffId: string, value: string) => {
    setLeaveDrafts(current => ({ ...current, [staffId]: value }));
    const paidLeaveDays = Number(value);
    if (!Number.isFinite(paidLeaveDays) || paidLeaveDays < 0 || paidLeaveDays > 31) return;
    setEmployees(current => current.map(employee =>
      employee.staff_id === staffId ? recalculatePaidLeave(employee, paidLeaveDays) : employee,
    ));
  };

  const saveLeaveDays = async (employee: MonthlyPayrollEmployee) => {
    const value = leaveDrafts[employee.staff_id] ?? '';
    const paidLeaveDays = Number(value);
    const maxPaidLeaveDays = getMaxPaidLeaveDays(employee, month);
    if (
      value.trim() === '' ||
      !Number.isFinite(paidLeaveDays) ||
      paidLeaveDays < 0 ||
      paidLeaveDays > maxPaidLeaveDays ||
      !Number.isInteger(paidLeaveDays * 2)
    ) {
      void showError(
        'Invalid paid leave days',
        `Enter a value from 0 to ${maxPaidLeaveDays} in half-day increments, without exceeding the month's eligible days.`,
      );
      setLeaveDrafts(current => ({ ...current, [employee.staff_id]: String(savedLeaveDays[employee.staff_id] ?? 0) }));
      setEmployees(current => current.map(row =>
        row.staff_id === employee.staff_id
          ? recalculatePaidLeave(row, savedLeaveDays[employee.staff_id] ?? 0)
          : row,
      ));
      return;
    }

    setSavingLeaveId(employee.staff_id);
    try {
      await savePaidLeaveDays(employee.staff_id, month, paidLeaveDays);
      setSavedLeaveDays(current => ({ ...current, [employee.staff_id]: paidLeaveDays }));
      await loadPayroll(false);
      void showSuccess('Saved', 'Manual paid leave days have been saved.');
    } catch (reason) {
      void showError('Save failed', reason instanceof Error ? reason.message : 'Unable to save paid leave days.');
      setLeaveDrafts(current => ({ ...current, [employee.staff_id]: String(savedLeaveDays[employee.staff_id] ?? 0) }));
      setEmployees(current => current.map(row =>
        row.staff_id === employee.staff_id
          ? recalculatePaidLeave(row, savedLeaveDays[employee.staff_id] ?? 0)
          : row,
      ));
    } finally {
      setSavingLeaveId('');
    }
  };

  const reviewSession = async (session: PayrollTeachingSession, status: 'approved' | 'rejected') => {
    setReviewingSessionId(session.id);
    try {
      await reviewPayrollTeachingSession(session.id, status);
      await loadPayroll(false);
      void showSuccess(
        status === 'approved' ? 'Session approved' : 'Session rejected',
        status === 'approved'
          ? 'The session now counts toward monthly teaching pay.'
          : 'The rejected session will not count toward monthly teaching pay.',
      );
    } catch (reason) {
      void showError('Review failed', reason instanceof Error ? reason.message : 'Unable to review session.');
    } finally {
      setReviewingSessionId('');
    }
  };

  const totalPayroll = employees.reduce((sum, employee) => sum + employee.net_pay, 0);
  const pendingSessions = sessions.filter(session => session.status === 'pending').length;
  const approvedHours = employees.reduce((sum, employee) => sum + employee.approved_hours, 0);

  return (
    <div className="space-y-5">
      <section className="card p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-default-900">Monthly Attendance-Based Payroll</h2>
            <p className="mt-1 text-sm text-default-500">
              Payroll is calculated from salary type, attendance, approved teaching sessions, and monthly adjustments.
            </p>
          </div>
          <div className="flex items-end gap-2">
            <label className="text-xs font-medium text-default-700">
              Payroll month
              <input
                type="month"
                value={month}
                onChange={event => setMonth(event.target.value)}
                className="mt-1 block rounded-md border border-default-200 px-3 py-2 text-sm"
              />
            </label>
            <button
              type="button"
              onClick={() => void loadPayroll()}
              disabled={isLoading}
              className="btn border border-default-200 bg-white text-default-700 disabled:opacity-50"
              aria-label="Refresh payroll"
            >
              <LuRefreshCw className="size-4" />
            </button>
          </div>
        </div>
      </section>

      {error && <p role="alert" className="rounded-lg bg-danger/10 p-3 text-sm text-danger">{error}</p>}

      <section className="grid gap-3 sm:grid-cols-3">
        <article className="card p-4">
          <p className="text-xs text-default-500">Estimated net payroll</p>
          <p className="mt-1 text-xl font-bold text-default-900">{formatMoney(totalPayroll)}</p>
        </article>
        <article className="card p-4">
          <p className="text-xs text-default-500">Approved teaching hours</p>
          <p className="mt-1 text-xl font-bold text-default-900">{approvedHours.toFixed(2)}</p>
        </article>
        <article className="card p-4">
          <p className="text-xs text-default-500">Sessions awaiting approval</p>
          <p className="mt-1 text-xl font-bold text-amber-700">{pendingSessions}</p>
        </article>
      </section>

      <section className="card overflow-hidden">
        <div className="border-b border-default-200 px-4 py-3">
          <h3 className="font-semibold text-default-900">Payroll calculations</h3>
          <p className="mt-1 text-xs text-default-500">
            Monthly salary and fixed contracts are paid as configured. Variable rates use approved counts; paid leave is entered manually.
          </p>
        </div>
        {isLoading ? (
          <p className="p-8 text-center text-sm text-default-500">Calculating payroll...</p>
        ) : employees.length === 0 ? (
          <p className="p-8 text-center text-sm text-default-500">No staff payroll profiles were found for this month.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-start text-sm">
              <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                <tr>
                  <th className="px-3 py-3">Employee</th>
                  <th className="px-3 py-3">Payment type</th>
                  <th className="px-3 py-3">Eligible days</th>
                  <th className="px-3 py-3">Approved lectures</th>
                  <th className="px-3 py-3">Approved hours</th>
                  <th className="px-3 py-3">Rate</th>
                  <th className="px-3 py-3">Base pay</th>
                  <th className="px-3 py-3">Allowances</th>
                  <th className="px-3 py-3">Deductions</th>
                  <th className="px-3 py-3">Net payable</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-default-100 text-sm text-default-800">
                {employees.map(employee => (
                  <tr key={employee.staff_id}>
                    <td className="px-3 py-3">
                      <p className="font-semibold text-default-900">{employee.full_name}</p>
                      <p className="mt-0.5 text-default-500">{employee.employee_id}{employee.designation ? ` · ${employee.designation}` : ''}</p>
                    </td>
                    <td className="px-3 py-3">
                      <span className="font-medium text-default-800">{salaryTypeLabel(employee.salary_type)}</span>
                      <p className="mt-1 text-default-500">{employee.units.toFixed(2)} {employee.unit_label}{employee.units === 1 ? '' : 's'}</p>
                    </td>
                    <td className="px-3 py-3">
                      <p className="font-semibold">{employee.eligible_days.toFixed(2)}</p>
                      <p className="mt-1 text-default-500">{employee.full_days} full · {employee.half_days} half</p>
                      <label className="mt-2 block text-[10px] text-default-500">
                        Manual paid leave days
                        <input
                          type="number"
                          min="0"
                          max={getMaxPaidLeaveDays(employee, month)}
                          step="0.5"
                          value={leaveDrafts[employee.staff_id] ?? ''}
                          onChange={event => updatePaidLeaveDraft(employee.staff_id, event.target.value)}
                          onBlur={() => void saveLeaveDays(employee)}
                          disabled={savingLeaveId === employee.staff_id}
                          className="mt-1 block w-20 rounded border border-default-200 px-2 py-1 text-xs text-default-800"
                          aria-label={`Manual paid leave days for ${employee.full_name}`}
                        />
                      </label>
                    </td>
                    <td className="px-3 py-3">
                      <p className="font-semibold">{employee.approved_lectures}</p>
                      {employee.pending_sessions > 0 && (
                        <p className="mt-1 text-amber-700">{employee.pending_sessions} pending</p>
                      )}
                    </td>
                    <td className="px-3 py-3">{employee.approved_hours.toFixed(2)} h</td>
                    <td className="px-3 py-3">{formatMoney(employee.rate)} / {employee.unit_label}</td>
                    <td className="px-3 py-3 font-medium">{formatMoney(employee.base_pay)}</td>
                    <td className="px-3 py-3">{formatMoney(employee.allowances)}</td>
                    <td className="px-3 py-3">{formatMoney(employee.deductions)}</td>
                    <td className="px-3 py-3 font-semibold text-emerald-700">{formatMoney(employee.net_pay)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t border-default-200 bg-default-50">
                <tr>
                  <td colSpan={9} className="px-3 py-3 text-right font-semibold text-default-700">Estimated total net payroll</td>
                  <td className="px-3 py-3 font-semibold text-emerald-700">{formatMoney(totalPayroll)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>

      <section className="card overflow-hidden">
        <div className="border-b border-default-200 px-4 py-3">
          <h3 className="font-semibold text-default-900">Teaching session approvals</h3>
          <p className="mt-1 text-[13px] text-default-500">
            Approve completed timetable sessions to include them in per-lecture and per-hour calculations.
          </p>
        </div>
        {sessions.length === 0 ? (
          <p className="p-6 text-center text-sm text-default-500">No teaching sessions submitted for this month.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-start text-sm">
              <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                <tr>
                  <th className="px-3 py-2.5">Date</th>
                  <th className="px-3 py-2.5">Teacher</th>
                  <th className="px-3 py-2.5">Session</th>
                  <th className="px-3 py-2.5">Duration</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Notes</th>
                  <th className="px-3 py-2.5">Review</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-default-100 text-sm text-default-800">
                {sessions.map(session => (
                  <tr key={session.id}>
                    <td className="px-3 py-3">{session.session_date}</td>
                    <td className="px-3 py-3">
                      <p className="font-semibold text-default-800">{session.full_name}</p>
                      <p className="text-default-500">{session.employee_id}</p>
                    </td>
                    <td className="px-3 py-3">
                      <p>{session.start_time}–{session.end_time} · {session.batch_name}</p>
                      <p className="mt-1 text-default-500">{session.subject_name || session.course_name} · {session.slot_type}</p>
                    </td>
                    <td className="px-3 py-3">{(Number(session.duration_minutes) / 60).toFixed(2)} h</td>
                    <td className="px-3 py-3">
                      <span className={`rounded-full px-2 py-1 font-medium ${
                        session.status === 'approved'
                          ? 'bg-emerald-50 text-emerald-700'
                          : session.status === 'rejected'
                            ? 'bg-rose-50 text-rose-700'
                            : 'bg-amber-50 text-amber-700'
                      }`}>
                        {session.status}
                      </span>
                    </td>
                    <td className="px-3 py-3">{session.notes || '—'}</td>
                    <td className="px-3 py-3">
                      {session.status === 'pending' ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void reviewSession(session, 'approved')}
                            disabled={reviewingSessionId === session.id}
                            aria-label={`Approve session by ${session.full_name}`}
                            className="btn size-8 border border-emerald-200 bg-emerald-50 p-0 text-emerald-700 disabled:opacity-50"
                          >
                            <LuCheck className="size-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void reviewSession(session, 'rejected')}
                            disabled={reviewingSessionId === session.id}
                            aria-label={`Reject session by ${session.full_name}`}
                            className="btn size-8 border border-rose-200 bg-rose-50 p-0 text-rose-700 disabled:opacity-50"
                          >
                            <LuX className="size-4" />
                          </button>
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-default-500">
                          {session.status === 'approved' ? <LuCheck className="size-3" /> : <LuCircleAlert className="size-3" />}
                          {session.reviewed_by_name || 'Reviewed'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};

export default Salary;
