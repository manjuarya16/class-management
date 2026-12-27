import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import PageMeta from '@/components/PageMeta';
import { SearchableSelect } from '@/components/SearchableSelect';

import Pagination from '@/components/Pagination';
import { usePagination } from '@/components/usePagination';
import {
  getLeaveRequests,
  reviewLeaveRequest,
  type LeaveRequest,
} from '@/services/attendanceService';
import { showError, showSuccess } from '@/utils/swal';
import { isTeacherPortalUser, usePermissions } from '@/utils/permissions';

type ApplicantRole = 'student' | 'teacher' | 'staff';
type ApplicantFilter = 'all' | ApplicantRole;

const getApplicantRole = (leave: LeaveRequest): ApplicantRole =>
  leave.applicant_role || (leave.applicant_type === 'student' ? 'student' : 'staff');

const statusClassName: Record<LeaveRequest['status'], string> = {
  pending: 'bg-amber-50 text-amber-700',
  approved: 'bg-emerald-50 text-emerald-700',
  rejected: 'bg-rose-50 text-rose-700',
  cancelled: 'bg-default-100 text-default-600',
};

const LeavePage = () => {
  const { can, isFullAdmin, user } = usePermissions();
  const isTeacherUser = !isFullAdmin && isTeacherPortalUser(user);
  const [searchParams] = useSearchParams();
  const queryApplicant = searchParams.get('applicant');
  const routeApplicantFilter: ApplicantFilter = isTeacherUser && queryApplicant === 'staff'
    ? 'all'
    : queryApplicant === 'staff' || queryApplicant === 'teacher' || queryApplicant === 'student'
      ? queryApplicant
      : 'all';
  const canAddLeave = isFullAdmin && can('hr.leave_management', 'can_add');
  const [applicantFilter, setApplicantFilter] = useState<ApplicantFilter>(routeApplicantFilter);
  const [canReviewStudent, setCanReviewStudent] = useState(false);
  const [canReviewStaff, setCanReviewStaff] = useState(false);
  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const leaveData = await getLeaveRequests();
      setLeaves(leaveData.leaves);
      setCanReviewStudent(leaveData.can_review_student);
      setCanReviewStaff(leaveData.can_review_staff);
    } catch (error) {
      void showError('Load Failed', error instanceof Error ? error.message : 'Unable to load leave data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const review = async (id: string, status: 'approved' | 'rejected') => {
    try {
      const message = await reviewLeaveRequest(id, { status });
      void showSuccess('Updated', message);
      await load();
    } catch (error) {
      void showError('Review Failed', error instanceof Error ? error.message : 'Unable to review leave');
    }
  };

  const activeApplicantFilter = isTeacherUser && applicantFilter === 'staff' ? 'all' : applicantFilter;
  const filteredLeaves = leaves.filter(
    (leave) => activeApplicantFilter === 'all' || getApplicantRole(leave) === activeApplicantFilter,
  );
  const {
    currentPage,
    pageItems: pageLeaves,
    pageSize,
    setPage,
    totalItems,
  } = usePagination(filteredLeaves);
  useEffect(() => {
    setApplicantFilter(routeApplicantFilter);
    setPage(1);
  }, [routeApplicantFilter, setPage]);

  const emptyListLabel = activeApplicantFilter === 'all'
    ? 'No leave requests found.'
    : `No ${activeApplicantFilter} leave requests found.`;
  const applicantTabs: Array<{ value: ApplicantFilter; label: string }> = [
    { value: 'all', label: 'All' },
    { value: 'student', label: 'Students' },
    { value: 'teacher', label: 'Teachers' },
    ...(!isTeacherUser ? [{ value: 'staff' as const, label: 'Staff' }] : []),
  ];
  const leavePageTitle: Record<ApplicantFilter, string> = {
    all: 'Leave Requests',
    student: 'Student Leave Requests',
    teacher: 'Teacher Leave Requests',
    staff: 'Staff Leave Requests',
  };
  const selectedTabId = `leave-tab-${activeApplicantFilter}`;
  const canReviewRequest = (leave: LeaveRequest) => {
    if (leave.applicant_type === 'staff' && leave.employee_id === user?.id) return false;
    return leave.applicant_type === 'student' ? canReviewStudent : canReviewStaff;
  };

  return (
    <>
      <PageMeta title="Leave Management" />
      <main className="space-y-5">
        {canAddLeave && (
          <div className="flex justify-end">
            <Link to="/create-leave" className="btn bg-primary text-white">
              Add Leave
            </Link>
          </div>
        )}

        <section className="card p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-semibold">{leavePageTitle[activeApplicantFilter]}</h2>
          </div>
          <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Leave request categories">
            {applicantTabs.map((tab) => {
              const count = tab.value === 'all'
                ? leaves.length
                : leaves.filter((leave) => getApplicantRole(leave) === tab.value).length;
              const isSelected = activeApplicantFilter === tab.value;
              return (
                <button
                  key={tab.value}
                  type="button"
                  id={`leave-tab-${tab.value}`}
                  role="tab"
                  aria-selected={isSelected}
                  aria-controls="leave-requests-panel"
                  onClick={() => {
                    setApplicantFilter(tab.value);
                    setPage(1);
                  }}
                  className={`rounded-lg border px-3 py-2 text-sm font-medium transition ${
                    isSelected
                      ? 'border-primary bg-primary text-white'
                      : 'border-default-200 bg-white text-default-600 hover:bg-default-50'
                  }`}
                >
                  {tab.label}
                  <span className={`ms-2 rounded-full px-1.5 py-0.5 text-xs ${
                    isSelected ? 'bg-white/20 text-white' : 'bg-default-100 text-default-600'
                  }`}>
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
          {loading ? (
            <p className="py-8 text-center text-sm text-default-500">Loading leave requests...</p>
          ) : (
            <div className="overflow-x-auto">
              <table
                id="leave-requests-panel"
                aria-labelledby={selectedTabId}
                className="w-full text-left text-sm"
                role="tabpanel"
              >
                <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                  <tr>
                    <th className="px-3 py-2.5">
                      {activeApplicantFilter === 'all'
                        ? (isTeacherUser ? 'Student / Teacher' : 'Student / Teacher / Staff')
                        : activeApplicantFilter.charAt(0).toUpperCase() + activeApplicantFilter.slice(1)}
                    </th>
                    <th className="px-3 py-2.5">Type</th>
                    <th className="px-3 py-2.5">Dates</th>
                    <th className="px-3 py-2.5">Reason</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5">Update Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-default-100 text-sm text-default-800">
                  {filteredLeaves.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-3 py-8 text-center text-sm text-default-500">
                        {emptyListLabel}
                      </td>
                    </tr>
                  ) : pageLeaves.map((leave) => (
                    <tr key={leave.id}>
                      <td className="px-3 py-2.5 font-medium">
                        <span className="capitalize">{getApplicantRole(leave)}</span>: {leave.applicant_name}
                        {leave.applicant_identifier ? ` (${leave.applicant_identifier})` : ''}
                      </td>
                      <td className="px-3 py-2.5">{leave.leave_type_name}</td>
                      <td className="px-3 py-2.5">{leave.start_date} — {leave.end_date}</td>
                      <td className="max-w-xs px-3 py-2.5">{leave.reason}</td>
                      <td className="px-3 py-2.5">
                        <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${statusClassName[leave.status]}`}>
                          {leave.status.charAt(0).toUpperCase() + leave.status.slice(1)}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        {leave.status === 'pending' && canReviewRequest(leave) && (
                          <SearchableSelect
                            aria-label={`Update status for ${leave.applicant_name}`}
                            className="form-input form-input-sm min-w-32"
                            value=""
                            onChange={(event) => {
                              const status = event.currentTarget.value;
                              if (status === 'approved' || status === 'rejected') {
                                void review(leave.id, status);
                              }
                            }}
                          >
                            <option value="" disabled>Update status</option>
                            <option value="approved">Approved</option>
                            <option value="rejected">Rejected</option>
                          </SearchableSelect>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {!loading && (
            <Pagination
              currentPage={currentPage}
              pageSize={pageSize}
              totalItems={totalItems}
              onPageChange={setPage}
            />
          )}
        </section>
      </main>
    </>
  );
};

export default LeavePage;
