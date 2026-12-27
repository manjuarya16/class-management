import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { ApexOptions } from 'apexcharts';
import {
  LuBookOpen,
  LuBuilding2,
  LuIndianRupee,
  LuRefreshCw,
  LuUsers,
  LuWallet,
} from 'react-icons/lu';
import ApexChartClient from '@/components/client-wrapper/ApexChartClient';
import AttendanceQrCode from '@/components/AttendanceQrCode';
import PageMeta from '@/components/PageMeta';
import { getEmployeeAttendanceQrToken } from '@/services/attendanceService';
import { useDashboardStore } from '@/store/dashboardStore';

const formatCurrency = (value: number): string =>
  `₹${Number(value || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })}`;

const formatShortDate = (value: string | null | undefined): string => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
  });
};

const getStatusBadgeClass = (status: string): string => {
  const s = String(status || '').toLowerCase();
  if (['admitted', 'approved', 'converted', 'paid', 'active', 'present'].includes(s)) {
    return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300';
  }
  if (['overdue', 'rejected', 'withdrawn', 'lost', 'absent'].includes(s)) {
    return 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300';
  }
  return 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300';
};

const Index = () => {
  const {
    overview,
    selectedBranchId,
    loading,
    error,
    fetchDashboardOverview,
    setSelectedBranchId,
  } = useDashboardStore();

  const [activityTab, setActivityTab] = useState<'enquiries' | 'admissions'>('enquiries');

  const isStaffUser = useMemo(() => {
    try {
      const currentUser = JSON.parse(localStorage.getItem('user') || '{}') as {
        role_name?: unknown;
      };
      return (
        typeof currentUser.role_name === 'string' &&
        currentUser.role_name.toLowerCase().includes('staff') &&
        !currentUser.role_name.toLowerCase().includes('admin')
      );
    } catch {
      return false;
    }
  }, []);

  useEffect(() => {
    if (localStorage.getItem('studentToken')) return;
    void fetchDashboardOverview(selectedBranchId);
  }, [fetchDashboardOverview, selectedBranchId]);

  // 1. Application Status Donut Chart
  const getApplicationStatusOptions = (): ApexOptions => ({
    chart: {
      type: 'donut',
      fontFamily: 'inherit',
    },
    labels: ['Submitted', 'Under review', 'Approved', 'Rejected / Withdrawn'],
    colors: ['#b36b00', '#0b7f86', '#146c47', '#be123c'],
    legend: {
      position: 'right',
      fontSize: '12px',
    },
    dataLabels: { enabled: false },
    plotOptions: {
      pie: {
        donut: {
          size: '66%',
          labels: {
            show: true,
            total: {
              show: true,
              label: 'Total',
              fontSize: '12px',
            },
          },
        },
      },
    },
  });

  const applicationStatusSeries = useMemo(() => {
    const sb = overview?.admissions.status_breakdown;
    if (!sb) return [0, 0, 0, 0];
    return [sb.submitted, sb.under_review, sb.approved + sb.admitted, sb.rejected_withdrawn];
  }, [overview]);

  // 2. Applications by Course Bar Chart
  const courseList = useMemo(() => overview?.course_breakdown ?? [], [overview]);

  const getCourseChartOptions = (): ApexOptions => ({
    chart: {
      type: 'bar',
      toolbar: { show: false },
      fontFamily: 'inherit',
    },
    plotOptions: {
      bar: {
        horizontal: false,
        columnWidth: '52%',
        borderRadius: 4,
        dataLabels: {
          position: 'top',
        },
      },
    },
    dataLabels: {
      enabled: true,
      offsetY: -18,
      formatter: (val: number) => (val > 0 ? String(val) : ''),
      style: {
        fontSize: '11px',
        fontWeight: 600,
        colors: ['#475569'],
      },
    },
    colors: ['#2747c7', '#146c47'],
    xaxis: {
      categories: courseList.map((c) => c.course_name),
      axisBorder: { show: false },
      axisTicks: { show: false },
      labels: {
        rotate: -30,
        rotateAlways: false,
        hideOverlappingLabels: false,
        trim: true,
        maxHeight: 75,
        formatter: (val: string) =>
          typeof val === 'string' && val.length > 16 ? `${val.slice(0, 15)}…` : val,
        style: {
          fontSize: '11px',
        },
      },
    },
    yaxis: {
      forceNiceScale: true,
      decimalsInFloat: 0,
      max: (maxVal: number) => Math.max(5, Math.ceil(maxVal * 1.2)),
    },
    grid: {
      borderColor: 'rgba(148, 163, 184, 0.16)',
      strokeDashArray: 4,
      padding: {
        left: 16,
        right: 10,
        top: 10,
      },
    },
    legend: {
      position: 'top',
      horizontalAlign: 'right',
    },
    tooltip: {
      x: {
        formatter: (_val: number, opts?: { dataPointIndex?: number }) => {
          const idx = opts?.dataPointIndex ?? -1;
          return idx >= 0 && courseList[idx] ? courseList[idx].course_name : '';
        },
      },
    },
  });

  const courseSeries = useMemo(
    () => [
      {
        name: 'Applications',
        data: courseList.map((c) => c.applications_count),
      },
      {
        name: 'Admitted',
        data: courseList.map((c) => c.admitted_count),
      },
    ],
    [courseList],
  );

  return (
    <>
      <PageMeta title="Dashboard" />
      <main className="space-y-5">
        {isStaffUser && (
          <AttendanceQrCode
            title="My employee attendance QR code"
            description="Use this permanent code for daily check-in and check-out. Show it to your institution administrator."
            issueToken={getEmployeeAttendanceQrToken}
            autoRefresh={false}
          />
        )}

        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
            {error}
          </div>
        )}

        {/* Row 1: KPI Stat Cards */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Link
            to="/students/all"
            className="card p-4 border border-default-200 rounded-xl hover:border-primary/40 transition-colors"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-default-500">
                  Total Students
                </p>
                <span className="mt-1 block text-2xl font-bold text-default-900">
                  {overview?.students.total ?? 0}
                </span>
              </div>
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <LuUsers className="size-5" />
              </span>
            </div>
            <p className="mt-2 text-xs font-medium text-emerald-600">
              {overview?.students.active ?? 0} active students
            </p>
          </Link>

          <Link
            to="/academics/courses"
            className="card p-4 border border-default-200 rounded-xl hover:border-primary/40 transition-colors"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-default-500">
                  Courses
                </p>
                <span className="mt-1 block text-2xl font-bold text-default-900">
                  {overview?.academics.total_courses ?? 0}
                </span>
              </div>
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-amber-500/10 text-amber-600">
                <LuBookOpen className="size-5" />
              </span>
            </div>
            <p className="mt-2 text-xs font-medium text-amber-600">
              {overview?.academics.total_subjects ?? 0} subjects
            </p>
          </Link>

          <Link
            to="/fees/reports"
            className="card p-4 border border-default-200 rounded-xl hover:border-primary/40 transition-colors"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-default-500">
                  Fees Collected (Month)
                </p>
                <span className="mt-1 block text-2xl font-bold text-default-900">
                  {formatCurrency(overview?.fee_collection.monthly ?? 0)}
                </span>
              </div>
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600">
                <LuIndianRupee className="size-5" />
              </span>
            </div>
            <p className="mt-2 text-xs font-medium text-emerald-600">
              Today: {formatCurrency(overview?.fee_collection.daily ?? 0)}
            </p>
          </Link>

          <Link
            to="/fees/dues"
            className="card p-4 border border-default-200 rounded-xl hover:border-primary/40 transition-colors"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-default-500">
                  Fees Due
                </p>
                <span className="mt-1 block text-2xl font-bold text-default-900">
                  {formatCurrency(
                    (overview?.fee_collection.total_overdue ?? 0) +
                      (overview?.fee_collection.total_pending ?? 0),
                  )}
                </span>
              </div>
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-rose-500/10 text-rose-600">
                <LuWallet className="size-5" />
              </span>
            </div>
            <p className="mt-2 text-xs font-medium text-rose-600">
              Overdue: {formatCurrency(overview?.fee_collection.total_overdue ?? 0)}
            </p>
          </Link>
        </section>

        {/* Row 2: Filters Bar */}
        <section className="card px-4 py-2.5 border border-default-200 rounded-xl">
          <div className="flex flex-wrap items-center justify-end gap-2.5">
            {overview && overview.branches.length > 0 && (
              <div className="flex items-center gap-1.5">
                <LuBuilding2 className="size-4 text-default-500 shrink-0" />
                <select
                  aria-label="Filter dashboard by branch"
                  value={selectedBranchId}
                  onChange={(e) => setSelectedBranchId(e.target.value)}
                  className="w-auto min-w-[160px] py-1.5 ps-2.5 pe-7 text-xs rounded-lg border border-default-200 bg-card text-default-800 whitespace-nowrap focus:border-primary focus:outline-none"
                >
                  <option value="">All Branches</option>
                  {overview.branches.map((branch) => (
                    <option key={branch.id} value={branch.id}>
                      {branch.name}
                      {branch.is_main ? ' (HQ)' : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <button
              type="button"
              onClick={() => void fetchDashboardOverview(selectedBranchId)}
              disabled={loading}
              className="btn btn-sm bg-primary text-white hover:bg-primary/90 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap disabled:opacity-60"
            >
              <LuRefreshCw className={`size-3.5 shrink-0 ${loading ? 'animate-spin' : ''}`} />
              {loading ? 'Refreshing...' : 'Refresh'}
            </button>
          </div>
        </section>

        {/* Row 2: Reference Charts — Application status & Applications by course */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
          <div className="card p-4 border border-default-200 rounded-xl h-full flex flex-col">
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-sm font-semibold text-default-900">Application status</h2>
              <Link to="/students/admission" className="text-xs text-primary hover:underline">
                Admissions →
              </Link>
            </div>
            <div className="flex-1 flex items-center justify-center">
              <div className="w-full">
                <ApexChartClient
                  key={`app-status-${overview?.generated_at || 'init'}`}
                  type="donut"
                  height={260}
                  getOptions={getApplicationStatusOptions}
                  series={applicationStatusSeries}
                />
              </div>
            </div>
          </div>

          <div className="card p-4 border border-default-200 rounded-xl h-full flex flex-col">
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-sm font-semibold text-default-900">Applications by course</h2>
              <Link to="/academics/courses" className="text-xs text-primary hover:underline">
                Courses →
              </Link>
            </div>
            {courseList.length > 0 ? (
              <div className="flex-1 flex items-center">
                <div className="w-full">
                  <ApexChartClient
                    key={`app-course-${overview?.generated_at || 'init'}`}
                    type="bar"
                    height={260}
                    getOptions={getCourseChartOptions}
                    series={courseSeries}
                  />
                </div>
              </div>
            ) : (
              <p className="text-xs text-default-500 py-14 text-center my-auto">No course data available.</p>
            )}
          </div>
        </section>

        {/* Row 3: Reference Charts — Fees collected vs due & Seats filled by batch */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
          <div className="card p-4 border border-default-200 rounded-xl h-full flex flex-col">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-default-900">Fees collected vs due</h2>
              <Link to="/fees/dues" className="text-xs text-primary hover:underline">
                Fee Dues →
              </Link>
            </div>
            {courseList.length > 0 ? (
              <div className="flex-1 flex flex-col justify-between gap-3">
                <div className="space-y-3">
                  {courseList.slice(0, 6).map((c) => {
                    const total = c.fees_collected + c.fees_due;
                    const pct = total > 0 ? Math.min(100, Math.round((c.fees_collected / total) * 100)) : 0;
                    return (
                      <div key={c.course_id} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-default-800 truncate">{c.course_name}</span>
                          <span className="text-default-500 shrink-0">
                            {formatCurrency(c.fees_due)} due
                          </span>
                        </div>
                        <div className="w-full h-3.5 rounded-full bg-amber-400/80 dark:bg-amber-500/40 overflow-hidden">
                          <div
                            className="h-full bg-emerald-600 rounded-full transition-all"
                            style={{ width: `${pct}%` }}
                            title={`Collected: ${formatCurrency(c.fees_collected)} / Due: ${formatCurrency(c.fees_due)}`}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="flex items-center gap-4 pt-2 text-[11px] text-default-500">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-2.5 rounded-xs bg-emerald-600 inline-block" />
                    Collected
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-2.5 rounded-xs bg-amber-400 inline-block" />
                    Due
                  </span>
                </div>
              </div>
            ) : (
              <p className="text-xs text-default-500 py-10 text-center my-auto">No fee data by course.</p>
            )}
          </div>

          <div className="card p-4 border border-default-200 rounded-xl h-full flex flex-col">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-default-900">Seats filled by batch</h2>
              <Link to="/academics/batches" className="text-xs text-primary hover:underline">
                Batches →
              </Link>
            </div>
            {overview && overview.batch_seats.length > 0 ? (
              <div className="space-y-3 flex-1">
                {overview.batch_seats.slice(0, 6).map((b) => {
                  const pct =
                    b.capacity > 0 ? Math.min(100, Math.round((b.filled_seats / b.capacity) * 100)) : 0;
                  return (
                    <div key={b.id} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-default-800 truncate">
                          {b.batch_name}
                          {b.course_name ? (
                            <span className="text-default-400 font-normal"> · {b.course_name}</span>
                          ) : null}
                        </span>
                        <span className="text-default-600 font-medium shrink-0">
                          {b.filled_seats}/{b.capacity}
                        </span>
                      </div>
                      <div className="w-full h-3.5 rounded-full bg-default-100 overflow-hidden">
                        <div
                          className="h-full bg-primary rounded-full transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-default-500 py-10 text-center my-auto">No batches available.</p>
            )}
          </div>
        </section>

        {/* Row 4: Full-Width Tabbed Enquiries & Admissions */}
        <section>
          <div className="card p-5 border border-default-200 rounded-xl w-full">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <div className="inline-flex rounded-lg bg-default-100 p-1 text-sm">
                <button
                  type="button"
                  onClick={() => setActivityTab('enquiries')}
                  className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
                    activityTab === 'enquiries'
                      ? 'bg-card text-default-900 shadow-xs'
                      : 'text-default-600 hover:text-default-900'
                  }`}
                >
                  Enquiries ({overview?.enquiries.total_new ?? 0})
                </button>
                <button
                  type="button"
                  onClick={() => setActivityTab('admissions')}
                  className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
                    activityTab === 'admissions'
                      ? 'bg-card text-default-900 shadow-xs'
                      : 'text-default-600 hover:text-default-900'
                  }`}
                >
                  Admissions ({overview?.admissions.total_recent_30d ?? 0})
                </button>
              </div>
              <Link
                to={activityTab === 'enquiries' ? '/students/enquiry' : '/students/admission'}
                className="text-sm font-medium text-primary hover:underline"
              >
                View All →
              </Link>
            </div>

            {activityTab === 'enquiries' ? (
              <>
                {overview && overview.enquiries.recent.length > 0 ? (
                  <div className="overflow-x-auto rounded-lg border border-default-200">
                    <table className="w-full text-start text-sm">
                      <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                        <tr>
                          <th className="px-4 py-3 text-start">Student</th>
                          <th className="px-4 py-3 text-start">Course</th>
                          <th className="px-4 py-3 text-start">Contact</th>
                          <th className="px-4 py-3 text-start">Date</th>
                          <th className="px-4 py-3 text-end">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-default-100 text-default-700">
                        {overview.enquiries.recent.slice(0, 5).map((enq) => (
                          <tr key={enq.id} className="transition hover:bg-default-50/60">
                            <td className="px-4 py-3.5 font-semibold text-default-900">
                              {enq.student_name}
                            </td>
                            <td className="px-4 py-3.5 text-default-600">
                              {enq.course_name || 'General'}
                            </td>
                            <td className="px-4 py-3.5 text-default-600 whitespace-nowrap">
                              {enq.phone || enq.email || '—'}
                            </td>
                            <td className="px-4 py-3.5 text-default-600 whitespace-nowrap">
                              {formatShortDate(enq.created_at)}
                            </td>
                            <td className="px-4 py-3.5 text-end whitespace-nowrap">
                              <span
                                className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${getStatusBadgeClass(enq.status)}`}
                              >
                                {enq.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-sm text-default-500 py-6 text-center">No recent enquiries.</p>
                )}
              </>
            ) : (
              <>
                {overview && overview.admissions.recent.length > 0 ? (
                  <div className="overflow-x-auto rounded-lg border border-default-200">
                    <table className="w-full text-start text-sm">
                      <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                        <tr>
                          <th className="px-4 py-3 text-start">Student</th>
                          <th className="px-4 py-3 text-start">Application ID</th>
                          <th className="px-4 py-3 text-start">Course & Batch</th>
                          <th className="px-4 py-3 text-start">Date</th>
                          <th className="px-4 py-3 text-end">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-default-100 text-default-700">
                        {overview.admissions.recent.slice(0, 5).map((adm) => (
                          <tr key={adm.id} className="transition hover:bg-default-50/60">
                            <td className="px-4 py-3.5 font-semibold text-default-900">
                              {adm.student_name}
                            </td>
                            <td className="px-4 py-3.5 text-default-600 whitespace-nowrap">
                              {adm.application_id || '—'}
                            </td>
                            <td className="px-4 py-3.5 text-default-600">
                              <span>{adm.course_name || 'Course'}</span>
                              {adm.batch_name ? (
                                <span className="text-default-400"> · {adm.batch_name}</span>
                              ) : null}
                            </td>
                            <td className="px-4 py-3.5 text-default-600 whitespace-nowrap">
                              {formatShortDate(adm.created_at)}
                            </td>
                            <td className="px-4 py-3.5 text-end whitespace-nowrap">
                              <span
                                className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${getStatusBadgeClass(adm.status)}`}
                              >
                                {adm.status === 'admitted' || adm.status === 'admission_completed'
                                  ? 'Approved'
                                  : adm.status.replace(/_/g, ' ')}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-sm text-default-500 py-6 text-center">No recent admissions.</p>
                )}
              </>
            )}
          </div>
        </section>
      </main>
    </>
  );
};

export default Index;
