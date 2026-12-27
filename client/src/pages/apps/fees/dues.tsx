import { useCallback, useEffect, useState } from 'react';
import SearchableSelect from '@/components/SearchableSelect';
import { Link } from 'react-router-dom';
import { LuBell, LuMail, LuSearch, LuRefreshCw } from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import Pagination from '@/components/Pagination';
import { usePagination } from '@/components/usePagination';
import { type Course } from '@/interfaces/courseInterface';
import { useCourseStore } from '@/store';
const getCourses = (params?: { for_admission?: boolean; active_only?: boolean }) => useCourseStore.getState().fetchCourses(params);
import {
  listFeeReminderLogs,
  listOutstandingDues,
  sendFeeReminders,
} from '@/store/feeStore';
import type { FeeReminderLog, OutstandingDueRow } from '@/interfaces/feeInterface';
import { showError, showSuccess } from '@/utils/swal';
import { usePermissions } from '@/utils/permissions';

const moneyLabel = (val: number | string | null | undefined) =>
  `₹${Number(val || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const FeeDuesAndRemindersPage = () => {
  const { can } = usePermissions();
  const canSendFeeReminders = can('fees.dues', 'can_edit') || can('communication', 'can_add');
  const [dues, setDues] = useState<OutstandingDueRow[]>([]);
  const [summary, setSummary] = useState({
    total_due_students: 0,
    total_outstanding: 0,
    total_overdue: 0,
    overdue_students_count: 0,
  });
  const [logs, setLogs] = useState<FeeReminderLog[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [courseId, setCourseId] = useState('');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [selectedApps, setSelectedApps] = useState<string[]>([]);
  const [customMsg, setCustomMsg] = useState('');
  const [isSending, setIsSending] = useState(false);
  const duesPagination = usePagination(dues);
  const recentLogsPagination = usePagination(logs.slice(0, 25));

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [duesRes, logsRes] = await Promise.all([
        listOutstandingDues({ search, course_id: courseId, overdue_only: String(overdueOnly) }),
        listFeeReminderLogs(),
      ]);
      setDues(duesRes.data || []);
      if (duesRes.summary) setSummary(duesRes.summary);
      setLogs(logsRes);
    } catch (err) {
      void showError('Load Failed', err instanceof Error ? err.message : 'Unable to fetch dues');
    } finally {
      setLoading(false);
    }
  }, [search, courseId, overdueOnly]);

  useEffect(() => {
    getCourses().then(setCourses).catch(() => []);
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSendBulk = async (allOverdue: boolean) => {
    setIsSending(true);
    try {
      const res = await sendFeeReminders({
        application_ids: allOverdue ? [] : selectedApps,
        send_to_all_overdue: allOverdue,
        custom_message: customMsg.trim(),
      });
      void showSuccess('Reminders Triggered', res.message);
      setSelectedApps([]);
      setCustomMsg('');
      await loadData();
    } catch (err) {
      void showError('Reminder Failed', err instanceof Error ? err.message : 'Unable to send reminders');
    } finally {
      setIsSending(false);
    }
  };

  return (
    <>
      <PageMeta title="Outstanding Dues & Reminders | Fees" />
      <main className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="card p-4"><p className="text-xs text-default-500">Students with Balance Due</p><p className="mt-1 text-2xl font-bold">{summary.total_due_students}</p></div>
          <div className="card p-4"><p className="text-xs text-default-500">Total Outstanding Fees</p><p className="mt-1 text-2xl font-bold text-amber-700">{moneyLabel(summary.total_outstanding)}</p></div>
          <div className="card p-4"><p className="text-xs text-default-500">Overdue Amount</p><p className="mt-1 text-2xl font-bold text-rose-700">{moneyLabel(summary.total_overdue)}</p></div>
          <div className="card p-4"><p className="text-xs text-default-500">Overdue Students</p><p className="mt-1 text-2xl font-bold text-rose-700">{summary.overdue_students_count}</p></div>
        </div>

        <section className="card p-5 space-y-4">
          <div className="flex flex-wrap xl:flex-nowrap items-center justify-between gap-2">
            <div className="flex flex-wrap lg:flex-nowrap items-center gap-2.5">
              <div className="relative w-full sm:w-56 xl:w-60 shrink-0">
                <LuSearch className="pointer-events-none absolute left-3 top-2.5 size-4 text-default-400" />
                <input className="form-input w-full pl-9 text-sm" placeholder="Search student, ID or course..." value={search} onChange={(e) => {
                  setSearch(e.target.value);
                  duesPagination.setPage(1);
                }} />
              </div>
              <SearchableSelect className="form-input text-sm w-44" value={courseId} onChange={(e) => {
                setCourseId(e.target.value);
                duesPagination.setPage(1);
              }}>
                <option value="">All Courses</option>
                {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </SearchableSelect>
              <label className="inline-flex items-center gap-1.5 text-sm font-medium text-default-700 cursor-pointer whitespace-nowrap">
                <input type="checkbox" checked={overdueOnly} onChange={(e) => {
                  setOverdueOnly(e.target.checked);
                  duesPagination.setPage(1);
                }} />
                Overdue Only
              </label>
            </div>
            <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void loadData()}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50 disabled:opacity-50 whitespace-nowrap"
              >
                <LuRefreshCw className={`size-4 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              {canSendFeeReminders && (
                <button type="button" disabled={isSending} onClick={() => void handleSendBulk(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-primary/90 whitespace-nowrap">
                  <LuBell className="size-4" />{isSending ? 'Sending...' : 'Remind Overdue'}
                </button>
              )}
            </div>
          </div>

          {selectedApps.length > 0 && (
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs">
              <span className="font-semibold text-blue-900">{selectedApps.length} student(s) selected</span>
              <input
                className="form-input flex-1 min-w-60 bg-white text-sm"
                placeholder="Optional custom reminder message..."
                value={customMsg}
                onChange={(e) => setCustomMsg(e.target.value)}
              />
              <button type="button" disabled={isSending} onClick={() => void handleSendBulk(false)} className="btn btn-sm bg-primary text-white">
                <LuMail className="me-1 size-3.5" />Send Selected Reminders
              </button>
            </div>
          )}

          {loading ? (
            <p className="py-8 text-center text-sm text-default-500">Loading outstanding dues...</p>
          ) : dues.length === 0 ? (
            <p className="py-8 text-center text-sm text-default-500">No pending or overdue fees matched your filters.</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-default-200">
              <table className="w-full text-start text-sm">
                <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                  <tr>
                    <th className="px-3 py-2.5 w-8">
                      <input
                        type="checkbox"
                        checked={dues.length > 0 && selectedApps.length === dues.length}
                        onChange={(e) => setSelectedApps(e.target.checked ? dues.map((d) => d.application_id) : [])}
                      />
                    </th>
                    <th className="px-3 py-2.5">Student</th>
                    <th className="px-3 py-2.5">Course &amp; Batch</th>
                    <th className="px-3 py-2.5 text-right">Net Payable</th>
                    <th className="px-3 py-2.5 text-right">Paid</th>
                    <th className="px-3 py-2.5 text-right">Balance Due</th>
                    <th className="px-3 py-2.5">Due Status</th>
                    <th className="px-3 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-default-100 text-sm text-default-800">
                  {duesPagination.pageItems.map((d) => (
                    <tr key={d.application_id}>
                      <td className="px-3 py-2.5">
                        <input
                          type="checkbox"
                          checked={selectedApps.includes(d.application_id)}
                          onChange={(e) =>
                            setSelectedApps((prev) =>
                              e.target.checked ? [...prev, d.application_id] : prev.filter((id) => id !== d.application_id),
                            )
                          }
                        />
                      </td>
                      <td className="px-3 py-2.5">
                        <p className="font-semibold text-default-900">
                          {d.student_id ? (
                            <Link to={`/students/${d.student_id}`} className="text-default-900 hover:text-primary">{d.student_name}</Link>
                          ) : d.student_name}
                        </p>
                        <p className="text-[13px] text-default-500">{d.email || d.phone || d.application_no}</p>
                      </td>
                      <td className="px-3 py-2.5 text-sm">
                        <p className="font-medium text-default-800">{d.course_name || '—'}</p>
                        <p className="text-[13px] text-default-500">{d.batch_name || 'Unallocated'} · {d.cadence.replace(/_/g, ' ')}</p>
                      </td>
                      <td className="px-3 py-2.5 text-right text-sm font-medium text-default-800">{moneyLabel(d.net_payable)}</td>
                      <td className="px-3 py-2.5 text-right text-sm font-medium text-emerald-700">{moneyLabel(d.net_paid)}</td>
                      <td className="px-3 py-2.5 text-right text-sm font-semibold text-amber-800">{moneyLabel(d.balance_due)}</td>
                      <td className="px-3 py-2.5 text-sm">
                        {d.days_overdue > 0 || d.overdue_amount > 0 ? (
                          <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-medium text-rose-700">
                            Overdue {d.days_overdue > 0 ? `(${d.days_overdue}d)` : ''} · {moneyLabel(d.overdue_amount || d.balance_due)}
                          </span>
                        ) : (
                          <span className="text-default-600">{d.next_due_date ? `Due ${d.next_due_date}` : 'Pending'}</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={async () => {
                            await sendFeeReminders({ application_ids: [d.application_id] });
                            void showSuccess('Sent', `Reminder dispatched for ${d.student_name}`);
                            await loadData();
                          }}
                          className="btn btn-sm border border-default-200 bg-white text-default-700 hover:bg-default-50"
                        >
                          <LuMail className="me-1 size-3.5" />Remind
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <Pagination
                currentPage={duesPagination.currentPage}
                pageSize={duesPagination.pageSize}
                totalItems={duesPagination.totalItems}
                onPageChange={duesPagination.setPage}
              />
            </div>
          )}
        </section>

        {/* Automated / Manual Reminder Logs */}
        <section className="card p-5 space-y-3">
          <h2 className="text-sm font-semibold text-default-900">Recent Payment Reminder History</h2>
          {logs.length === 0 ? (
            <p className="text-[13px] text-default-500">No reminders logged yet.</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-default-200">
              <table className="w-full text-start text-sm">
                <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                  <tr>
                    <th className="px-3 py-2">Date</th>
                    <th className="px-3 py-2">Student</th>
                    <th className="px-3 py-2">Recipient</th>
                    <th className="px-3 py-2">Subject</th>
                    <th className="px-3 py-2">Trigger</th>
                    <th className="px-3 py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-default-100 text-sm text-default-800">
                  {recentLogsPagination.pageItems.map((l) => (
                    <tr key={l.id}>
                      <td className="px-3 py-2 whitespace-nowrap">{new Date(l.sent_at).toLocaleString()}</td>
                      <td className="px-3 py-2 font-medium">{l.student_name || '—'}</td>
                      <td className="px-3 py-2">{l.recipient}</td>
                      <td className="px-3 py-2">{l.subject}</td>
                      <td className="px-3 py-2 capitalize">{l.triggered_by}</td>
                      <td className="px-3 py-2">
                        <span className={`rounded-full px-2 py-0.5 capitalize ${l.status === 'sent' ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
                          {l.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <Pagination
                currentPage={recentLogsPagination.currentPage}
                pageSize={recentLogsPagination.pageSize}
                totalItems={recentLogsPagination.totalItems}
                onPageChange={recentLogsPagination.setPage}
              />
            </div>
          )}
        </section>
      </main>
    </>
  );
};

export default FeeDuesAndRemindersPage;
