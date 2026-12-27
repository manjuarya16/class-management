import { useEffect, useMemo, useState } from 'react';
import SearchableSelect from '@/components/SearchableSelect';
import { Link } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import {
  LuBookOpen,
  LuChevronDown,


  LuColumns3,
  LuCreditCard,
  LuDownload,
  LuEye,
  LuIdCard,
  LuList,
  LuListFilter,
  LuMail,
  LuPhone,
  LuPlus,
  LuQrCode,
  LuRefreshCw,
  LuSearch,
  LuShieldCheck,
  LuUpload,
  LuUsersRound,
  LuWallet,
} from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import Pagination, { DEFAULT_PAGE_SIZE } from '@/components/Pagination';
import { getFullPhotoUrl } from '@/store/admissionStore';
import { getStudentAttendanceCardQrToken } from '@/services/attendanceService';
import { usePermissions } from '@/utils/permissions';
import { getFeePaidStudents } from '@/store/studentStore';
import type {
  StudentFeePlanFilter as FeePlanFilter,
  StudentFeeRecord,
  StudentListStats,
} from '@/interfaces/studentInterface';
import StudentIdCardModal from './components/StudentIdCardModal';
import BulkStudentImportModal from './components/BulkStudentImportModal';
import {
  getSystemSettings,
  type InstituteSystemSettingsPayload,
} from '@/services/systemSettingsService';

const initials = (name: string): string =>
  name
    .split(' ')
    .map(p => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase() || 'ST';

const getStudentPaidAmount = (student: StudentFeeRecord): number => {
  const hasLedger = Number(student.payments_count || 0) > 0 || Number(student.total_refunded || 0) > 0;
  return hasLedger
    ? Number(student.total_paid_payments || 0)
    : Number(student.total_paid_payments || student.portal_paid_amount || 0);
};

const getAdmissionTimestamp = (student: StudentFeeRecord): number => {
  const admissionTimestamp = student.admission_date ? Date.parse(student.admission_date) : Number.NaN;
  if (Number.isFinite(admissionTimestamp)) return admissionTimestamp;
  const createdTimestamp = Date.parse(student.created_at);
  return Number.isFinite(createdTimestamp) ? createdTimestamp : 0;
};

const StudentCard = ({
  student,
  onOpenIdCard,
}: {
  student: StudentFeeRecord;
  onOpenIdCard: (student: StudentFeeRecord) => void;
}) => {
  const [showAttendanceQr, setShowAttendanceQr] = useState(false);
  const [attendanceQrToken, setAttendanceQrToken] = useState('');
  const [attendanceQrLoading, setAttendanceQrLoading] = useState(false);
  const [attendanceQrError, setAttendanceQrError] = useState('');
  const photo = getFullPhotoUrl(student.photo_url);
  const paidAmount = getStudentPaidAmount(student);
  const totalAmount = Number(student.total_fee_amount || paidAmount);
  const isInstallment = student.fee_plan === 'installment';
  const normalizedStatus = (student.status || 'active').toLowerCase();
  const isActive = normalizedStatus === 'active';
  const statusPillClass =
    normalizedStatus === 'active'
      ? 'bg-emerald-50 text-emerald-700'
      : normalizedStatus === 'completed'
        ? 'bg-blue-50 text-blue-700'
        : normalizedStatus === 'discontinued'
          ? 'bg-rose-50 text-rose-700'
          : 'bg-amber-50 text-amber-700';
  const loadAttendanceQr = async () => {
    setAttendanceQrLoading(true);
    setAttendanceQrError('');
    try {
        const { token } = await getStudentAttendanceCardQrToken(student.id);
        setAttendanceQrToken(token);
    } catch (reason: unknown) {
        setAttendanceQrError(
          reason instanceof Error ? reason.message : 'Unable to load the student attendance QR code.',
        );
    } finally {
        setAttendanceQrLoading(false);
    }
  };
  const toggleAttendanceQr = async () => {
    if (!isActive || attendanceQrLoading) return;
    if (showAttendanceQr) {
      setShowAttendanceQr(false);
      return;
    }

    setShowAttendanceQr(true);
    if (attendanceQrToken) return;

    await loadAttendanceQr();
  };
  const statusDotClass =
    normalizedStatus === 'active'
      ? 'bg-emerald-600'
      : normalizedStatus === 'completed'
        ? 'bg-primary'
        : normalizedStatus === 'discontinued'
          ? 'bg-rose-600'
          : 'bg-amber-600';

  return (
    <article className="card overflow-hidden transition-all hover:shadow-md">
      <div className="flex items-center justify-between border-b border-default-200 px-3 py-2.5">
        <span className="truncate text-xs font-semibold text-default-600">
          {student.student_id || student.admission_no || 'STU'}
        </span>
        <div className="flex items-center gap-1.5">
          <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium capitalize ${statusPillClass}`}>
            <span className={`size-1.5 rounded-full ${statusDotClass}`} />
            {student.status || 'Active'}
          </span>
        </div>
      </div>

      <div className="p-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="relative shrink-0">
            {photo ? (
              <img
                src={photo}
                alt={student.name}
                className="size-12 rounded-full object-cover border border-default-200"
              />
            ) : (
              <div className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-sm font-bold text-primary">
                {initials(student.name)}
              </div>
            )}
            <span className="absolute bottom-0 end-0 size-2.5 rounded-full border-2 border-white bg-green-500" />
          </div>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold text-default-900">{student.name}</h2>
            {student.active_enrollments && student.active_enrollments.length > 0 ? (
              <div className="mt-1 space-y-1">
                {student.active_enrollments.map((enrollment, index) => (
                  <div key={`${enrollment.course_id}-${enrollment.batch_code || index}`} className="min-w-0">
                    <p className="truncate text-xs text-default-600">{enrollment.course_name}</p>
                    {(enrollment.branch_name || enrollment.batch_name) && (
                      <p className="truncate text-xs text-default-400">
                        {[enrollment.branch_name, enrollment.batch_name].filter(Boolean).join(' · ')}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <>
                <p className="truncate text-xs text-default-500">
                  {student.course_name || 'Enrolled Course'}
                </p>
                {(student.branch_name || student.batch_name) && (
                  <p className="truncate text-xs text-default-400">
                    {[student.branch_name, student.batch_name].filter(Boolean).join(' · ')}
                  </p>
                )}
              </>
            )}
          </div>
        </div>

        {/* Academic Meta Numbers */}
        <dl className="mt-3 grid grid-cols-2 divide-x divide-default-200 border-y border-default-200 py-2 text-center text-xs">
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-default-500">
              Admission No
            </dt>
            <dd className="mt-0.5 font-semibold text-default-800">
              {student.admission_no || student.app_no || '-'}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-default-500">
              Roll No
            </dt>
            <dd className="mt-0.5 font-semibold text-default-800">
              {student.roll_number || '-'}
            </dd>
          </div>
        </dl>

        {/* Fee Payment Status Section */}
        <div className="mt-3 rounded-lg border border-default-200 bg-default-50 p-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-xs font-medium text-default-500">Fee Payment</span>
            <span
              className={`rounded px-1.5 py-0.5 text-xs font-bold ${
                paidAmount <= 0
                  ? student.fee_status === 'refunded'
                    ? 'bg-rose-100 text-rose-700'
                    : 'bg-amber-100 text-amber-700'
                  : isInstallment
                    ? 'bg-purple-100 text-purple-700'
                    : 'bg-emerald-100 text-emerald-700'
              }`}
            >
              {paidAmount <= 0
                ? student.fee_status === 'refunded'
                  ? 'Refunded'
                  : 'Fee Pending'
                : isInstallment
                  ? `Installment (${student.installment_count || 3} parts)`
                  : 'Full Payment'}
            </span>
          </div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span className="text-sm font-bold text-emerald-600">
              ₹{paidAmount.toLocaleString('en-IN')} Paid
            </span>
            {totalAmount > paidAmount && (
              <span className="text-xs text-default-400">
                of ₹{totalAmount.toLocaleString('en-IN')}
              </span>
            )}
          </div>
        </div>

        {/* Parent / Contact details */}
        {student.guardian_name && (
          <div className="mt-3 flex items-center justify-between rounded-lg border border-default-200 p-2 text-xs">
            <div className="min-w-0">
              <p className="truncate font-medium text-default-800">{student.guardian_name}</p>
              <p className="truncate text-xs text-default-500">
                Parent · {student.guardian_phone || student.phone || '-'}
              </p>
            </div>
            {student.guardian_phone && (
              <div className="flex gap-1">
                <a
                  href={`tel:${student.guardian_phone}`}
                  aria-label={`Call ${student.guardian_name}`}
                  className="btn size-7 border border-default-200 bg-white p-0 text-default-600 hover:text-primary"
                >
                  <LuPhone className="size-3" />
                </a>
                {student.guardian_email && (
                  <a
                    href={`mailto:${student.guardian_email}`}
                    aria-label={`Email ${student.guardian_name}`}
                    className="btn size-7 border border-default-200 bg-white p-0 text-default-600 hover:text-primary"
                  >
                    <LuMail className="size-3" />
                  </a>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-default-200 bg-default-50 px-3 py-2.5">
        <span className="text-xs text-default-500">
          {student.admission_date ? new Date(student.admission_date).toLocaleDateString('en-GB') : 'Active'}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void toggleAttendanceQr()}
            disabled={!isActive || attendanceQrLoading}
            aria-label={`Show attendance QR for ${student.name}`}
            aria-expanded={showAttendanceQr}
            className="btn btn-sm border border-emerald-200 bg-white text-emerald-700 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-50"
            title={isActive ? 'Show attendance QR' : 'QR codes are available for active students only'}
          >
            <LuQrCode className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onOpenIdCard(student)}
            className="btn btn-sm border border-indigo-200 bg-white text-indigo-700 hover:bg-indigo-50"
            title="Student ID Card"
          >
            <LuIdCard className="size-3.5" />
          </button>
          <Link
            to={`/students/${encodeURIComponent(student.id)}`}
            className="btn btn-sm border border-blue-500 bg-white text-primary hover:bg-blue-50"
          >
            <LuEye className="me-1 size-3.5" />
            Profile
          </Link>
        </div>
      </div>
      {showAttendanceQr && (
        <div className="flex min-h-28 items-center justify-center gap-3 border-t border-default-200 bg-white p-3">
          {attendanceQrLoading ? (
            <p className="text-xs text-default-500">Loading attendance QR...</p>
          ) : attendanceQrError ? (
            <div role="alert" className="flex items-center gap-2 text-xs text-danger">
              <p>{attendanceQrError}</p>
              <button
                type="button"
                onClick={() => void loadAttendanceQr()}
                disabled={attendanceQrLoading}
                className="shrink-0 font-semibold text-primary hover:underline disabled:opacity-60"
              >
                Try again
              </button>
            </div>
          ) : attendanceQrToken ? (
            <>
              <QRCodeSVG
                aria-label={`Attendance QR code for ${student.name}`}
                value={attendanceQrToken}
                size={96}
                level="M"
              />
              <p className="max-w-28 text-xs text-default-600">Scan for attendance</p>
            </>
          ) : (
            <p className="text-xs text-default-500">Attendance QR unavailable.</p>
          )}
        </div>
      )}
    </article>
  );
};

const AllStudents = () => {
  const { can } = usePermissions();
  const canBulkImport = can('students', 'can_add');
  const canAddAdmission = can('students.admission', 'can_add');
  const [students, setStudents] = useState<StudentFeeRecord[]>([]);
  const [stats, setStats] = useState<StudentListStats>({
    total_students: 0,
    full_paid_count: 0,
    installment_count: 0,
    total_collected: 0,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [feePlanFilter, setFeePlanFilter] = useState<FeePlanFilter>('All');
  const [courseFilter, setCourseFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive' | 'completed' | 'discontinued'>('all');
  const [view, setView] = useState<'grid' | 'list'>('list');
  const [page, setPage] = useState(1);
  const pageSize = DEFAULT_PAGE_SIZE;
  const [idCardStudent, setIdCardStudent] = useState<StudentFeeRecord | null>(null);
  const [showImportModal, setShowImportModal] = useState(false);
  const [systemConfig, setSystemConfig] = useState<{
    instituteName?: string;
    institutePhone?: string | null;
    settings?: InstituteSystemSettingsPayload['settings'] | null;
  } | null>(null);

  useEffect(() => {
    getSystemSettings()
      .then((res) => {
        setSystemConfig({
          instituteName: res.institute_profile?.name,
          institutePhone: res.institute_profile?.phone,
          settings: res.settings,
        });
      })
      .catch(() => {
        // Ignore non-critical settings preload failure on student list
      });
  }, []);

  const fetchStudents = async (nextStatus = statusFilter) => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await getFeePaidStudents(nextStatus);
      setStudents(data.students);
      setStats(data.stats);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load students');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void fetchStudents(statusFilter);
  }, [statusFilter]);

  const courseOptions = useMemo(() => {
    const list: string[] = [];
    students.forEach(s => {
      if (s.course_name) list.push(s.course_name);
      (s.active_enrollments || []).forEach(enr => {
        if (enr.course_name) list.push(enr.course_name);
      });
    });
    return Array.from(new Set(list));
  }, [students]);

  const filteredStudents = useMemo(() => {
    const query = search.trim().toLowerCase();
    return students
      .filter(student => {
        const extraCourses = (student.active_enrollments || []).flatMap(enr => [
          enr.course_name,
          enr.course_code,
          enr.batch_name,
        ]);
        const matchesSearch =
          !query ||
          [
            student.name,
            student.student_id,
            student.admission_no,
            student.app_no,
            student.roll_number,
            student.course_name,
            student.batch_name,
            student.guardian_name,
            student.guardian_phone,
            student.phone,
            ...extraCourses,
          ].some(val => val && String(val).toLowerCase().includes(query));

        const isInstallment = student.fee_plan === 'installment';
        const paidAmount = getStudentPaidAmount(student);
        const matchesPlan =
          feePlanFilter === 'All' ||
          (feePlanFilter === 'Full Paid' && paidAmount > 0 && !isInstallment) ||
          (feePlanFilter === 'Installment' && paidAmount > 0 && isInstallment);

        const matchesCourse =
          courseFilter === 'All' ||
          student.course_name === courseFilter ||
          (student.active_enrollments || []).some(enr => enr.course_name === courseFilter);

        return matchesSearch && matchesPlan && matchesCourse;
      })
      .sort((a, b) => getAdmissionTimestamp(b) - getAdmissionTimestamp(a));
  }, [students, search, feePlanFilter, courseFilter]);

  useEffect(() => {
    setPage(1);
  }, [search, feePlanFilter, courseFilter, statusFilter]);

  const pageCount = Math.max(1, Math.ceil(filteredStudents.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const pageStudents = filteredStudents.slice((safePage - 1) * pageSize, safePage * pageSize);

  const resetFilters = () => {
    setSearch('');
    setFeePlanFilter('All');
    setCourseFilter('All');
  };

  const statCards = [
    {
      label: 'Fee-Paid Students',
      value: stats.total_students.toString(),
      detail: 'Fees paid or installment active',
      icon: LuUsersRound,
      color: 'bg-blue-50 text-primary',
    },
    {
      label: 'Full Fees Paid',
      value: stats.full_paid_count.toString(),
      detail: 'One-time payment cleared',
      icon: LuShieldCheck,
      color: 'bg-emerald-50 text-emerald-600',
    },
    {
      label: 'Installment Plans',
      value: stats.installment_count.toString(),
      detail: 'At least 1 installment paid',
      icon: LuCreditCard,
      color: 'bg-purple-50 text-purple-600',
    },
    {
      label: 'Total Fees Collected',
      value: `₹${stats.total_collected.toLocaleString('en-IN')}`,
      detail: 'Verified admission payments',
      icon: LuWallet,
      color: 'bg-amber-50 text-amber-600',
    },
  ];

  return (
    <>
      <PageMeta title="All Students" />
      <main className="space-y-5">
        {/* Aggregate Stat Cards */}
        <section
          className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
          aria-label="Student statistics"
        >
          {statCards.map(({ label, value, icon: Icon, color }) => (
            <article key={label} className="card p-4">
              <div className="flex items-center gap-3">
                <span className={`flex size-11 shrink-0 items-center justify-center rounded-full ${color}`}>
                  <Icon className="size-5" />
                </span>
                <div className="min-w-0">
                  <p className="text-xl font-semibold text-default-900">{value}</p>
                  <p className="truncate text-xs text-default-500">{label}</p>
                </div>
              </div>
            </article>
          ))}
        </section>

        {/* Filter & Action Bar */}
        <section className="rounded-xl border border-default-200 bg-white p-4 shadow-sm space-y-3" aria-label="Student filters">
          <div className="flex flex-wrap xl:flex-nowrap items-center justify-between gap-2">
            <div className="flex flex-wrap lg:flex-nowrap items-center gap-2">
              <label className="relative w-full sm:w-56 xl:w-60 shrink-0">
                <LuSearch className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-default-400" />
                <input
                  value={search}
                  onChange={event => setSearch(event.target.value)}
                  placeholder="Search name, ID, admission, phone..."
                  className="w-full rounded-lg border border-default-200 py-2 pe-3 ps-9 text-sm text-default-800 placeholder-default-400 outline-none focus:border-primary"
                />
              </label>

              <SearchableSelect
                aria-label="Filter by student status"
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value as typeof statusFilter)}
                className="rounded-lg border border-default-200 bg-white ps-3 pe-8 py-2 text-sm text-default-700 outline-none focus:border-primary"
              >
                <option value="all">All Statuses</option>
                <option value="active">Active (Fee-Paid)</option>
                <option value="inactive">Inactive</option>
                <option value="completed">Completed / Alumni</option>
                <option value="discontinued">Discontinued</option>
              </SearchableSelect>

              {courseOptions.length > 0 && (
                <SearchableSelect
                  aria-label="Filter by course"
                  value={courseFilter}
                  onChange={e => setCourseFilter(e.target.value)}
                  className="rounded-lg border border-default-200 bg-white px-3 py-2 text-sm text-default-700 outline-none focus:border-primary"
                >
                  <option value="All">All Courses</option>
                  {courseOptions.map(c => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </SearchableSelect>
              )}

              <div className="inline-flex shrink-0 rounded-lg border border-default-200 bg-default-50 p-0.5">
                <button
                  type="button"
                  onClick={() => setView('grid')}
                  aria-label="Grid view"
                  aria-pressed={view === 'grid'}
                  className={`inline-flex size-8 items-center justify-center rounded-md transition ${
                    view === 'grid' ? 'bg-white text-primary shadow-2xs' : 'text-default-600 hover:text-default-900'
                  }`}
                  title="Grid View"
                >
                  <LuColumns3 className="size-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setView('list')}
                  aria-label="List view"
                  aria-pressed={view === 'list'}
                  className={`inline-flex size-8 items-center justify-center rounded-md transition ${
                    view === 'list' ? 'bg-white text-primary shadow-2xs' : 'text-default-600 hover:text-default-900'
                  }`}
                  title="List View"
                >
                  <LuList className="size-4" />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void fetchStudents(statusFilter)}
                disabled={isLoading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50 disabled:opacity-50 whitespace-nowrap"
              >
                <LuRefreshCw className={`size-4 ${isLoading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              {canBulkImport && (
                <button
                  type="button"
                  onClick={() => setShowImportModal(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50 whitespace-nowrap"
                >
                  <LuUpload className="size-4" />
                  Import
                </button>
              )}
              <details className="hs-dropdown relative">
                <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50 whitespace-nowrap">
                  <LuDownload className="size-4" />
                  Export
                  <LuChevronDown className="size-4" />
                </summary>
                <div className="hs-dropdown-menu absolute end-0 z-20 mt-2 min-w-36 rounded-lg border border-default-200 bg-white p-1 shadow-lg">
                  <button
                    type="button"
                    onClick={() => {
                      const csvContent =
                        'data:text/csv;charset=utf-8,' +
                        ['Name,Student ID,Course,Roll No,Fee Plan,Paid Amount,Parent,Phone']
                          .concat(
                            filteredStudents.map(
                              s =>
                                `"${s.name}","${s.student_id || ''}","${s.course_name || ''}","${s.roll_number || ''}","${s.fee_plan || ''}","${getStudentPaidAmount(s)}","${s.guardian_name || ''}","${s.guardian_phone || ''}"`
                            )
                          )
                          .join('\n');
                      const encodedUri = encodeURI(csvContent);
                      const link = document.createElement('a');
                      link.setAttribute('href', encodedUri);
                      link.setAttribute('download', 'students_fee_paid.csv');
                      document.body.appendChild(link);
                      link.click();
                      document.body.removeChild(link);
                    }}
                    className="w-full rounded px-3 py-2 text-start text-sm text-default-700 hover:bg-default-100"
                  >
                    Export CSV
                  </button>
                </div>
              </details>
              {canAddAdmission && (
                <Link
                  to="/students/admission/create"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-primary/90 whitespace-nowrap"
                >
                  <LuPlus className="size-4" />
                  Add Admission
                </Link>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-default-100">
            {(['All', 'Full Paid', 'Installment'] as FeePlanFilter[]).map(plan => {
              const isActive = feePlanFilter === plan;
              const label = plan === 'All' ? 'All Students' : plan === 'Full Paid' ? 'Full Payment' : 'Installment';
              const count =
                plan === 'All'
                  ? stats.total_students
                  : plan === 'Full Paid'
                    ? stats.full_paid_count
                    : stats.installment_count;
              return (
                <button
                  key={plan}
                  type="button"
                  onClick={() => setFeePlanFilter(plan)}
                  aria-pressed={isActive}
                  className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-sm font-medium transition ${
                    isActive
                      ? 'bg-primary text-white shadow-2xs'
                      : 'text-default-700 hover:bg-default-100'
                  }`}
                >
                  <span>{label}</span>
                  <span
                    className={`inline-flex min-w-6 items-center justify-center rounded-full px-2 py-0.5 text-xs font-semibold ${
                      isActive ? 'bg-white/20 text-white' : 'bg-default-100 text-default-700'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Content Section */}
        {isLoading ? (
          <div className="card p-12 text-center text-sm text-default-500">
            <LuRefreshCw className="mx-auto size-8 animate-spin text-primary" />
            <p className="mt-3 font-medium">Loading fee-paid students roster...</p>
          </div>
        ) : error ? (
          <div className="card p-8 text-center text-sm text-rose-600 border border-rose-200 bg-rose-50">
            <p className="font-semibold">Unable to load students</p>
            <p className="mt-1 text-xs text-default-600">{error}</p>
            <button
              type="button"
              onClick={() => void fetchStudents(statusFilter)}
              className="mt-3 btn btn-sm bg-rose-600 text-white hover:bg-rose-700"
            >
              Try Again
            </button>
          </div>
        ) : filteredStudents.length === 0 ? (
          <div className="card p-12 text-center">
            <LuListFilter className="mx-auto size-10 text-default-400" />
            <h3 className="mt-3 text-base font-semibold text-default-800">
              No students match the current criteria
            </h3>
            <p className="mt-1 text-xs text-default-500">
              Showing students who have paid full fees or at least one installment.
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="mt-4 btn btn-sm border border-default-200 bg-white text-default-700 hover:bg-default-50"
            >
              Clear Filters
            </button>
          </div>
        ) : view === 'grid' ? (
          <section
            className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
            aria-label="Fee-paid students grid"
          >
            {pageStudents.map(student => (
              <StudentCard key={student.id} student={student} onOpenIdCard={setIdCardStudent} />
            ))}
          </section>
        ) : (
          <section className="card overflow-x-auto" aria-label="Fee-paid students list">
            <table className="w-full text-start text-sm">
              <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                <tr>
                  <th className="px-4 py-3 text-start">Student</th>
                  <th className="px-4 py-3 text-start">Course &amp; Batch</th>
                  <th className="px-4 py-3 text-start">Roll No</th>
                  <th className="px-4 py-3 text-start">Fee Plan</th>
                  <th className="px-4 py-3 text-start">Fees Paid</th>
                  <th className="px-4 py-3 text-end">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-default-100 text-sm text-default-800">
                {pageStudents.map(student => {
                  const photo = getFullPhotoUrl(student.photo_url);
                  const isInstallment = student.fee_plan === 'installment';
                  const paid = getStudentPaidAmount(student);
                  const total = Number(student.total_fee_amount || paid);

                  return (
                    <tr key={student.id} className="hover:bg-default-50">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          {photo ? (
                            <img
                              src={photo}
                              alt=""
                              className="size-10 rounded-full object-cover border border-default-200"
                            />
                          ) : (
                            <div className="flex size-10 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                              {initials(student.name)}
                            </div>
                          )}
                          <div>
                            <p className="font-semibold text-default-900">{student.name}</p>
                            <p className="text-[13px] text-default-500">
                              {student.student_id || student.admission_no}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-default-700">
                        {student.active_enrollments && student.active_enrollments.length > 0 ? (
                          <div className="space-y-1">
                            {student.active_enrollments.map((enr, idx) => (
                              <div key={`${enr.course_id}-${idx}`}>
                                <div className="flex items-center gap-1.5 font-medium">
                                  <LuBookOpen className="size-3.5 shrink-0 text-primary" />
                                  <span>{enr.course_name}</span>
                                </div>
                                {(enr.branch_name || enr.batch_name) && (
                                  <p className="ps-5 text-[13px] text-default-500">
                                    {[enr.branch_name, enr.batch_name].filter(Boolean).join(' · ')}
                                  </p>
                                )}
                              </div>
                            ))}
                          </div>
                        ) : (
                          <>
                            <div className="flex items-center gap-1.5 font-medium">
                              <LuBookOpen className="size-3.5 text-primary" />
                              {student.course_name || 'Enrolled Course'}
                            </div>
                            {(student.branch_name || student.batch_name) && (
                              <p className="text-[13px] text-default-500">
                                {[student.branch_name, student.batch_name].filter(Boolean).join(' · ')}
                              </p>
                            )}
                          </>
                        )}
                      </td>
                      <td className="px-4 py-3 text-sm font-medium text-default-800">
                        {student.roll_number || '-'}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-block rounded px-2 py-0.5 text-xs font-semibold ${
                            paid <= 0
                              ? student.fee_status === 'refunded'
                                ? 'bg-rose-100 text-rose-700'
                                : 'bg-amber-100 text-amber-700'
                              : isInstallment
                                ? 'bg-purple-100 text-default-700'
                                : 'bg-emerald-100 text-emerald-700'
                          }`}
                        >
                          {paid <= 0
                            ? student.fee_status === 'refunded'
                              ? 'Refunded'
                              : 'Fee Pending'
                            : isInstallment
                              ? `Installment (${student.installment_count || 3})`
                              : 'Full Payment'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-emerald-600">
                          ₹{paid.toLocaleString('en-IN')}
                        </p>
                        {total > paid && (
                          <p className="text-[13px] text-default-500">
                            Total: ₹{total.toLocaleString('en-IN')}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-end">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setIdCardStudent(student)}
                            className="btn btn-sm border border-indigo-200 text-indigo-700 hover:bg-indigo-50"
                            title="Generate ID Card"
                          >
                            <LuIdCard className="me-1 size-3.5" />ID Card
                          </button>
                          <Link
                            to={`/students/${encodeURIComponent(student.id)}`}
                            className="btn btn-sm border border-blue-500 text-primary hover:bg-blue-50"
                          >
                            <LuEye className="me-1 size-3.5" />
                            Profile
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        )}
        {!isLoading && !error && filteredStudents.length > 0 && (
          <div className="card overflow-hidden">
            <Pagination
              currentPage={safePage}
              pageSize={pageSize}
              totalItems={filteredStudents.length}
              onPageChange={setPage}
              itemLabel="students"
            />
          </div>
        )}
      </main>
      {idCardStudent && (
        <StudentIdCardModal
          student={idCardStudent}
          instituteName={systemConfig?.instituteName}
          institutePhone={systemConfig?.institutePhone}
          systemSettings={systemConfig?.settings}
          onClose={() => setIdCardStudent(null)}
        />
      )}
      {showImportModal && (
        <BulkStudentImportModal
          onClose={() => setShowImportModal(false)}
          onSuccess={() => void fetchStudents(statusFilter)}
        />
      )}
    </>
  );
};

export default AllStudents;
