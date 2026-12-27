import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  LuArrowLeft,
  LuBookOpen,
  LuBriefcase,
  LuCalendarClock,
  LuCheck,
  LuCreditCard,
  LuExternalLink,
  LuFileText,
  LuGauge,
  LuGraduationCap,
  LuMinus,
  LuPencil,
  LuShield,
  LuUserRound,
} from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import { showError } from '@/utils/swal';
import { usePermissions } from '@/utils/permissions';
import { getFullPhotoUrl } from '@/store/admissionStore';
import { getRoles, getUsers } from '@/store/userRoleStore';
import type { RoleItem, UserItem } from '@/interfaces/userRoleInterface';
import { getStaffById, getStaffByUserId } from '@/store/staffStore';
import type { StaffProfileItem } from '@/interfaces/staffInterface';

type TabKey = 'overview' | 'qualifications' | 'allocations' | 'salary_docs' | 'permissions';

const DAYS = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const formatDate = (val?: string | null): string => {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return val;
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
};

const formatDateTime = (val?: string | null): string => {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return val;
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
};

const formatMoney = (n?: number | null): string =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(Number(n || 0));

const UserRoleViewPage = () => {
  const { userId } = useParams<{ userId: string }>();
  const { can } = usePermissions();
  const canEdit = can('users_roles', 'can_edit');

  const [user, setUser] = useState<UserItem | null>(null);
  const [role, setRole] = useState<RoleItem | null>(null);
  const [staff, setStaff] = useState<StaffProfileItem | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<TabKey>('overview');

  const loadUserDetails = useCallback(async () => {
    if (!userId) return;
    setIsLoading(true);
    try {
      const [usersList, rolesList, linkedStaff] = await Promise.all([
        getUsers(),
        getRoles().catch(() => []),
        getStaffByUserId(userId).catch(() => null),
      ]);
      const matchedUser = usersList.find((u) => u.id === userId) || null;
      setUser(matchedUser);

      if (matchedUser) {
        const matchedRole =
          rolesList.find(
            (r) =>
              (matchedUser.role_id && r.id === matchedUser.role_id) ||
              r.name.toLowerCase() === String(matchedUser.role_name || '').toLowerCase(),
          ) || null;
        setRole(matchedRole);
      } else {
        setRole(null);
      }

      if (linkedStaff?.id) {
        const fullStaff = await getStaffById(linkedStaff.id).catch(() => linkedStaff);
        setStaff(fullStaff);
      } else {
        setStaff(null);
      }
    } catch (err) {
      showError(
        'Load Failed',
        err instanceof Error ? err.message : 'Unable to load user details',
      );
    } finally {
      setIsLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void loadUserDetails();
  }, [loadUserDetails]);

  const rolePermissions = useMemo(() => role?.permissions || [], [role]);

  if (isLoading) {
    return <div className="card p-6 text-sm text-default-500">Loading user profile...</div>;
  }

  if (!user) {
    return (
      <div className="card p-6 space-y-3">
        <p className="text-sm text-rose-600">User not found.</p>
        <Link
          to="/administration/users-roles"
          className="btn border border-default-200 bg-white text-default-700"
        >
          <LuArrowLeft className="me-1.5 size-4" /> Back to Users &amp; Roles
        </Link>
      </div>
    );
  }

  const isActive = user.is_active && String(user.status || '').toLowerCase() === 'active';
  const photoSrc = staff?.photo_url ? getFullPhotoUrl(staff.photo_url) : '';
  const wl = staff?.workload;

  return (
    <>
      <PageMeta title={`${user.name} | User Profile`} />
      <main className="space-y-5">
        {/* Top Profile Card (matching Staff Details UI) */}
        <div className="rounded-xl border border-default-200 bg-white p-5 shadow-sm flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-4">
            {photoSrc ? (
              <img
                src={photoSrc}
                alt={user.name}
                className="size-16 rounded-full object-cover border border-default-200"
              />
            ) : (
              <div className="flex size-16 items-center justify-center rounded-full bg-blue-100 text-lg font-bold text-blue-700">
                {user.name.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold text-default-900">{user.name}</h1>
                {staff?.employee_id && (
                  <span className="rounded-full bg-blue-50 px-2.5 py-0.5 font-mono text-xs font-semibold text-blue-700">
                    {staff.employee_id}
                  </span>
                )}
                <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
                  {user.role_name}
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                    isActive
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-rose-50 text-rose-700'
                  }`}
                >
                  {isActive ? 'active' : user.status || 'inactive'}
                </span>
              </div>
              <p className="mt-1 text-sm text-default-600">
                {user.designation || staff?.designation || 'Institute User'}
                {staff?.department ? ` • ${staff.department}` : ''}
                {user.reporting_to_name ? ` • Reports to ${user.reporting_to_name}` : ''}
              </p>
              <p className="text-xs text-default-500">
                {user.email || 'No email'} {user.phone ? `• ${user.phone}` : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/administration/users-roles"
              className="btn border border-default-200 bg-white text-default-700"
            >
              <LuArrowLeft className="me-1.5 size-4" /> Directory
            </Link>
            {canEdit && (
              <Link
                to={`/administration/users/edit/${user.id}`}
                className="btn bg-primary text-white hover:bg-primary/90"
              >
                <LuPencil className="me-1.5 size-4" /> Edit Profile
              </Link>
            )}
          </div>
        </div>

        {/* Tabs */}
        <div className="border-b border-default-200">
          <nav className="flex flex-wrap gap-5">
            {[
              { id: 'overview', label: 'Personal & Access', icon: LuUserRound },
              { id: 'qualifications', label: 'Qualifications & Experience', icon: LuGraduationCap },
              { id: 'allocations', label: 'Allocations & Workload', icon: LuGauge },
              { id: 'salary_docs', label: 'Salary & Documents', icon: LuCreditCard },
              { id: 'permissions', label: 'Role Permissions', icon: LuShield },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id as TabKey)}
                  className={`inline-flex items-center gap-2 border-b-2 pb-3 text-sm font-semibold transition ${
                    active
                      ? 'border-primary text-primary'
                      : 'border-transparent text-default-500 hover:text-default-800'
                  }`}
                >
                  <Icon className="size-4" /> {tab.label}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Tab 1: Personal & Access */}
        {activeTab === 'overview' && (
          <div className="grid gap-5 md:grid-cols-2">
            <section className="rounded-xl border border-default-200 bg-white p-5 shadow-sm space-y-3">
              <h2 className="text-sm font-bold text-default-900 flex items-center gap-2">
                <LuUserRound className="size-4 text-primary" /> Personal &amp; Contact Information
              </h2>
              <dl className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <dt className="text-default-400">Full Name</dt>
                  <dd className="font-medium text-default-800">{user.name}</dd>
                </div>
                <div>
                  <dt className="text-default-400">Designation</dt>
                  <dd className="font-medium text-default-800">{user.designation || staff?.designation || '—'}</dd>
                </div>
                <div>
                  <dt className="text-default-400">Email</dt>
                  <dd className="font-medium text-default-800 break-all">{user.email || '—'}</dd>
                </div>
                <div>
                  <dt className="text-default-400">Phone</dt>
                  <dd className="font-medium text-default-800">{user.phone || staff?.phone || '—'}</dd>
                </div>
                <div>
                  <dt className="text-default-400">Gender</dt>
                  <dd className="font-medium text-default-800">{staff?.gender || '—'}</dd>
                </div>
                <div>
                  <dt className="text-default-400">Date of Birth</dt>
                  <dd className="font-medium text-default-800">{formatDate(staff?.date_of_birth)}</dd>
                </div>
                <div>
                  <dt className="text-default-400">Blood Group</dt>
                  <dd className="font-medium text-default-800">{staff?.blood_group || '—'}</dd>
                </div>
                <div>
                  <dt className="text-default-400">Alternate Phone</dt>
                  <dd className="font-medium text-default-800">{staff?.alternate_phone || '—'}</dd>
                </div>
                <div>
                  <dt className="text-default-400">Emergency Contact</dt>
                  <dd className="font-medium text-default-800">{staff?.emergency_contact_name || '—'}</dd>
                </div>
                <div>
                  <dt className="text-default-400">Emergency Phone</dt>
                  <dd className="font-medium text-default-800">{staff?.emergency_contact_phone || '—'}</dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-default-400">Current Address</dt>
                  <dd className="font-medium text-default-800">{staff?.current_address || '—'}</dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-default-400">Permanent Address</dt>
                  <dd className="font-medium text-default-800">{staff?.permanent_address || '—'}</dd>
                </div>
              </dl>
            </section>

            <section className="rounded-xl border border-default-200 bg-white p-5 shadow-sm space-y-3">
              <h2 className="text-sm font-bold text-default-900 flex items-center gap-2">
                <LuBriefcase className="size-4 text-primary" /> Employment &amp; Portal Access
              </h2>
              <dl className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <dt className="text-default-400">System Role</dt>
                  <dd className="font-medium text-default-800">{user.role_name || '—'}</dd>
                </div>
                <div>
                  <dt className="text-default-400">Reporting Manager</dt>
                  <dd className="font-medium text-default-800">{user.reporting_to_name || '—'}</dd>
                </div>
                <div>
                  <dt className="text-default-400">Employment Type</dt>
                  <dd className="font-medium text-default-800 capitalize">
                    {staff?.employment_type ? staff.employment_type.replace('_', ' ') : '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-default-400">Joining Date</dt>
                  <dd className="font-medium text-default-800">{formatDate(staff?.joining_date)}</dd>
                </div>
                <div>
                  <dt className="text-default-400">Total Experience</dt>
                  <dd className="font-medium text-default-800">
                    {staff ? `${staff.total_experience_years} years` : '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-default-400">Last Login</dt>
                  <dd className="font-medium text-default-800">
                    {user.last_login_at ? formatDateTime(user.last_login_at) : 'Never'}
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-default-400">Branch Access</dt>
                  <dd className="font-medium text-default-800">
                    {user.branch_access_scope === 'all'
                      ? 'All Branches'
                      : user.assigned_branches?.length
                        ? user.assigned_branches.map((b) => b.name).join(', ')
                        : 'Assigned Branches (None)'}
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-default-400">Course Access</dt>
                  <dd className="font-medium text-default-800">
                    {user.course_access_scope !== 'assigned_courses'
                      ? 'All Courses'
                      : user.assigned_courses?.length
                        ? user.assigned_courses.map((c) => c.name).join(', ')
                        : 'Assigned Courses (None)'}
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-default-400">Batch Access</dt>
                  <dd className="font-medium text-default-800">
                    {user.batch_access_scope === 'all'
                      ? 'All Batches'
                      : user.assigned_batches?.length
                        ? user.assigned_batches.map((b) => b.name).join(', ')
                        : 'Assigned Batches (None)'}
                  </dd>
                </div>
                {staff?.notes && (
                  <div className="col-span-2">
                    <dt className="text-default-400">Notes</dt>
                    <dd className="font-medium text-default-800">{staff.notes}</dd>
                  </div>
                )}
              </dl>
            </section>
          </div>
        )}

        {/* Tab 2: Qualifications & Experience */}
        {activeTab === 'qualifications' && (
          <div className="grid gap-5 md:grid-cols-2">
            <section className="rounded-xl border border-default-200 bg-white p-5 shadow-sm space-y-3">
              <h2 className="text-sm font-bold text-default-900">Educational Qualifications</h2>
              {staff?.qualifications?.length ? (
                <div className="space-y-2.5">
                  {staff.qualifications.map((q, idx) => (
                    <div key={idx} className="rounded-lg border border-default-200 bg-default-50/50 p-3 text-xs">
                      <div className="font-bold text-default-900">
                        {q.degree} {q.specialization ? `• ${q.specialization}` : ''}
                      </div>
                      <div className="text-default-600">{q.institution || '—'}</div>
                      <div className="text-default-500 mt-0.5">
                        {q.passing_year || ''} {q.grade ? `• ${q.grade}` : ''}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-default-500">No educational qualifications recorded.</p>
              )}
            </section>

            <section className="rounded-xl border border-default-200 bg-white p-5 shadow-sm space-y-3">
              <h2 className="text-sm font-bold text-default-900">
                Professional Experience ({staff?.total_experience_years ?? 0} yrs)
              </h2>
              {staff?.experiences?.length ? (
                <div className="space-y-2.5">
                  {staff.experiences.map((ex, idx) => (
                    <div key={idx} className="rounded-lg border border-default-200 bg-default-50/50 p-3 text-xs">
                      <div className="font-bold text-default-900">{ex.organization}</div>
                      <div className="text-default-700">
                        {ex.role_title || 'Faculty / Staff'} • {ex.years || 0} yrs
                      </div>
                      {ex.remarks && <div className="text-default-500 mt-0.5">{ex.remarks}</div>}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-default-500">No prior experience rows recorded.</p>
              )}
            </section>
          </div>
        )}

        {/* Tab 3: Allocations & Workload */}
        {activeTab === 'allocations' && (
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-4">
              <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
                <p className="text-xs text-default-500">Weekly Teaching Load</p>
                <p className="mt-1 text-lg font-bold text-default-900">
                  {wl?.weekly_hours ?? 0} / {wl?.max_weekly_hours ?? staff?.max_weekly_hours ?? 0} hrs
                </p>
              </div>
              <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
                <p className="text-xs text-default-500">Utilization</p>
                <p className="mt-1 text-lg font-bold text-blue-700">{wl?.utilization_pct ?? 0}%</p>
              </div>
              <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
                <p className="text-xs text-default-500">Assigned Courses</p>
                <p className="mt-1 text-lg font-bold text-default-900">
                  {staff?.assigned_courses?.length ?? user.assigned_courses?.length ?? 0}
                </p>
              </div>
              <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
                <p className="text-xs text-default-500">Assigned Batches</p>
                <p className="mt-1 text-lg font-bold text-default-900">
                  {staff?.assigned_batches?.length ?? user.assigned_batches?.length ?? 0}
                </p>
              </div>
            </div>

            <div className="grid gap-5 md:grid-cols-3">
              <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm space-y-2">
                <h3 className="text-xs font-bold uppercase text-default-600 flex items-center gap-1.5">
                  <LuBookOpen className="size-3.5 text-primary" /> Courses
                </h3>
                {(staff?.assigned_courses?.length ? staff.assigned_courses : user.assigned_courses)?.length ? (
                  (staff?.assigned_courses?.length ? staff.assigned_courses : user.assigned_courses || []).map((c) => (
                    <div key={c.id} className="rounded border border-default-150 px-3 py-2 text-xs font-medium">
                      {c.name}
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-default-400">No courses allocated.</p>
                )}
              </div>

              <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm space-y-2">
                <h3 className="text-xs font-bold uppercase text-default-600">Subjects</h3>
                {staff?.assigned_subjects?.length ? (
                  staff.assigned_subjects.map((s) => (
                    <div key={s.id} className="rounded border border-default-150 px-3 py-2 text-xs font-medium">
                      {s.name} ({s.code})
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-default-400">No subjects allocated.</p>
                )}
              </div>

              <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm space-y-2">
                <h3 className="text-xs font-bold uppercase text-default-600">Batches</h3>
                {(staff?.assigned_batches?.length ? staff.assigned_batches : user.assigned_batches)?.length ? (
                  (staff?.assigned_batches?.length ? staff.assigned_batches : user.assigned_batches || []).map((b) => (
                    <div key={b.id} className="rounded border border-default-150 px-3 py-2 text-xs">
                      <div className="font-semibold text-default-900">{b.name}</div>
                      <div className="text-default-500">{b.course_name || 'Course'}</div>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-default-400">No batches assigned.</p>
                )}
              </div>
            </div>

            <section className="rounded-xl border border-default-200 bg-white overflow-hidden shadow-sm">
              <div className="border-b border-default-200 bg-default-50 px-4 py-3 flex items-center gap-2">
                <LuCalendarClock className="size-4 text-primary" />
                <h3 className="text-sm font-bold text-default-900">Timetable Slots</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-start text-sm">
                  <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                    <tr>
                      <th className="px-4 py-2.5">Date</th>
                      <th className="px-4 py-2.5">Timing</th>
                      <th className="px-4 py-2.5">Batch / Course</th>
                      <th className="px-4 py-2.5">Subject</th>
                      <th className="px-4 py-2.5">Room / Type</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-default-100 text-sm text-default-800">
                    {staff?.timetable_slots?.length ? (
                      staff.timetable_slots.map((sl) => (
                        <tr key={sl.id}>
                          <td className="px-4 py-2.5 font-semibold">
                            {sl.class_date
                              ? new Date(`${sl.class_date.slice(0, 10)}T00:00:00`).toLocaleDateString()
                              : `Weekly · ${DAYS[sl.day_of_week] || `Day ${sl.day_of_week}`}`}
                          </td>
                          <td className="px-4 py-2.5 text-default-800">
                            {sl.start_time} – {sl.end_time}
                          </td>
                          <td className="px-4 py-2.5">
                            {sl.batch_name} ({sl.course_name})
                          </td>
                          <td className="px-4 py-2.5">{sl.subject_name || '—'}</td>
                          <td className="px-4 py-2.5 capitalize">
                            {sl.slot_type} {sl.room_no ? `• ${sl.room_no}` : ''}
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={5} className="px-4 py-8 text-center text-default-400">
                          No timetable slots scheduled yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* Tab 4: Salary & Documents */}
        {activeTab === 'salary_docs' && (
          <div className="grid gap-5 md:grid-cols-2">
            <section className="rounded-xl border border-default-200 bg-white p-5 shadow-sm space-y-3">
              <h2 className="text-sm font-semibold text-default-900">Salary &amp; Banking Details</h2>
              {staff ? (
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-default-400 block">Pay Basis</span>
                    <span className="font-semibold">
                      {staff.salary_type === 'contract'
                        ? 'Fixed Contract'
                        : staff.salary_type === 'per_lecture'
                          ? 'Per Lecture'
                          : staff.salary_type === 'per_day'
                            ? 'Per Day'
                            : staff.salary_type === 'hourly'
                              ? 'Per Hour'
                              : 'Monthly Salary'}
                    </span>
                  </div>
                  <div>
                    <span className="text-default-400 block">Net Pay</span>
                    <span className="font-semibold text-emerald-700 text-sm">
                      {staff.salary_type === 'monthly' || staff.salary_type === 'contract'
                        ? formatMoney(staff.net_salary)
                        : 'Calculated from approved attendance'}
                    </span>
                  </div>
                  <div>
                    <span className="text-default-400 block">
                      {staff.salary_type === 'monthly'
                        ? 'Monthly Salary'
                        : staff.salary_type === 'contract'
                          ? 'Monthly Contract Amount'
                          : 'Rate'}
                    </span>
                    <span className="font-medium">{formatMoney(staff.basic_salary)}</span>
                  </div>
                  <div>
                    <span className="text-default-400 block">Allowances</span>
                    <span className="font-medium">{formatMoney(staff.allowances)}</span>
                  </div>
                  <div>
                    <span className="text-default-400 block">Deductions</span>
                    <span className="font-medium">{formatMoney(staff.deductions)}</span>
                  </div>
                  <div>
                    <span className="text-default-400 block">PAN</span>
                    <span className="font-medium">{staff.pan_number || '—'}</span>
                  </div>
                  <div>
                    <span className="text-default-400 block">Bank Name</span>
                    <span className="font-medium">{staff.bank_name || '—'}</span>
                  </div>
                  <div>
                    <span className="text-default-400 block">Account / IFSC</span>
                    <span className="font-medium">
                      {staff.account_number || '—'} {staff.ifsc_code ? `(${staff.ifsc_code})` : ''}
                    </span>
                  </div>
                  <div className="col-span-2">
                    <span className="text-default-400 block">UPI ID</span>
                    <span className="font-medium">{staff.upi_id || '—'}</span>
                  </div>
                </div>
              ) : (
                <p className="text-[13px] text-default-500">No salary or banking profile recorded.</p>
              )}
            </section>

            <section className="rounded-xl border border-default-200 bg-white p-5 shadow-sm space-y-3">
              <h2 className="text-sm font-semibold text-default-900 flex items-center gap-2">
                <LuFileText className="size-4 text-primary" /> Staff Documents
              </h2>
              {staff?.documents?.length ? (
                <div className="space-y-2">
                  {staff.documents.map((doc) => (
                    <div
                      key={doc.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-default-200 bg-default-50/50 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-default-900 truncate">{doc.title}</p>
                        <p className="text-[11px] text-default-500 capitalize">
                          {doc.document_type} • {formatDate(doc.created_at)}
                        </p>
                      </div>
                      <a
                        href={getFullPhotoUrl(doc.file_url) || undefined}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded border border-default-200 bg-white px-2 py-1 text-[11px] font-medium text-primary hover:bg-blue-50 shrink-0"
                      >
                        View <LuExternalLink className="size-3" />
                      </a>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[13px] text-default-500">No documents uploaded.</p>
              )}
            </section>
          </div>
        )}

        {/* Tab 5: Role Permissions */}
        {activeTab === 'permissions' && (
          <section className="rounded-xl border border-default-200 bg-white overflow-hidden shadow-sm">
            <div className="border-b border-default-200 px-5 py-3.5 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-default-900">
                  Permissions for {role?.name || user.role_name}
                </h2>
                {role?.description && (
                  <p className="text-[13px] text-default-500 mt-0.5">{role.description}</p>
                )}
              </div>
              {role && canEdit && role.can_manage !== false && (
                <Link
                  to={`/administration/roles/edit/${role.id}`}
                  className="text-xs font-semibold text-primary hover:underline"
                >
                  Edit Role Permissions →
                </Link>
              )}
            </div>

            {rolePermissions.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-start text-sm">
                  <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                    <tr>
                      <th className="px-5 py-3 font-semibold">Module</th>
                      <th className="px-4 py-3 text-center font-semibold">View</th>
                      <th className="px-4 py-3 text-center font-semibold">Add</th>
                      <th className="px-4 py-3 text-center font-semibold">Edit</th>
                      <th className="px-4 py-3 text-center font-semibold">Delete</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-default-100 text-sm text-default-800">
                    {rolePermissions.map((perm) => (
                      <tr key={perm.module} className="hover:bg-default-50/50">
                        <td className="px-5 py-2.5 font-medium text-default-800 capitalize">
                          {perm.module.replace(/[._]/g, ' ')}
                        </td>
                        {[perm.can_view, perm.can_add, perm.can_edit, perm.can_delete].map(
                          (allowed, idx) => (
                            <td key={idx} className="px-4 py-2.5 text-center">
                              {allowed ? (
                                <LuCheck className="mx-auto size-4 text-emerald-600" />
                              ) : (
                                <LuMinus className="mx-auto size-4 text-default-300" />
                              )}
                            </td>
                          ),
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="p-6 text-center text-[13px] text-default-500">
                No module permissions configured for this role.
              </p>
            )}
          </section>
        )}
      </main>
    </>
  );
};

export default UserRoleViewPage;
