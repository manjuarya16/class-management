import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { LuAward, LuCircleCheck, LuTrendingUp, LuTriangleAlert } from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import { SearchableSelect } from '@/components/SearchableSelect';
import Pagination from '@/components/Pagination';
import { usePagination } from '@/components/usePagination';
import { showError } from '@/utils/swal';
import { getTeacherCoursesBatches, getTeacherPerformance } from '@/store/teacherPortalStore';
import type { TeacherCoursesBatchesData, TeacherPerformanceRow } from '@/interfaces/teacherPortalInterface';

const bandStyleMap: Record<TeacherPerformanceRow['performance_band'], string> = {
  Excellent: 'bg-emerald-50 text-emerald-700',
  'On Track': 'bg-blue-50 text-blue-700',
  'Needs Attention': 'bg-rose-50 text-rose-700',
  'No Data': 'bg-default-100 text-default-500',
};

const TeacherPerformancePage = () => {
  const [rows, setRows] = useState<TeacherPerformanceRow[]>([]);
  const [meta, setMeta] = useState<TeacherCoursesBatchesData | null>(null);
  const [batchId, setBatchId] = useState('');
  const [bandFilter, setBandFilter] = useState('all');
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    getTeacherCoursesBatches().then(setMeta).catch(() => undefined);
  }, []);

  const loadPerf = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await getTeacherPerformance({ batch_id: batchId || undefined });
      setRows(data);
    } catch (err) {
      showError('Load Failed', err instanceof Error ? err.message : 'Unable to load performance metrics');
    } finally {
      setIsLoading(false);
    }
  }, [batchId]);

  useEffect(() => {
    void loadPerf();
  }, [loadPerf]);

  const filtered = useMemo(
    () => rows.filter(r => bandFilter === 'all' || r.performance_band === bandFilter),
    [rows, bandFilter],
  );
  const {
    currentPage,
    pageItems: pageRows,
    pageSize,
    setPage,
    totalItems,
  } = usePagination(filtered);

  const summary = useMemo(() => {
    const excellent = rows.filter(r => r.performance_band === 'Excellent').length;
    const onTrack = rows.filter(r => r.performance_band === 'On Track').length;
    const attention = rows.filter(r => r.performance_band === 'Needs Attention').length;
    return { excellent, onTrack, attention, total: rows.length };
  }, [rows]);

  return (
    <>
      <PageMeta title="Student Performance Tracking | Teacher Portal" />
      <main className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center justify-end">
          <div className="flex flex-wrap gap-2">
            <SearchableSelect
              value={batchId}
              onChange={e => {
                setBatchId(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-default-200 bg-white px-3 py-2 text-xs font-medium"
            >
              <option value="">All Assigned Batches</option>
              {meta?.batches.map(b => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </SearchableSelect>
            <SearchableSelect
              value={bandFilter}
              onChange={e => {
                setBandFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-default-200 bg-white ps-3 pe-8 py-2 text-xs font-medium"
            >
              <option value="all">All Performance Bands</option>
              <option value="Excellent">Excellent (&ge; 75%)</option>
              <option value="On Track">On Track (50%–74%)</option>
              <option value="Needs Attention">Needs Attention (&lt; 50%)</option>
            </SearchableSelect>
          </div>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
          <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm flex items-center gap-3">
            <LuTrendingUp className="size-8 text-primary" />
            <div><p className="text-xs text-default-500">Tracked Students</p><p className="text-xl font-bold">{summary.total}</p></div>
          </div>
          <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm flex items-center gap-3">
            <LuAward className="size-8 text-emerald-600" />
            <div><p className="text-xs text-default-500">Excellent</p><p className="text-xl font-bold text-emerald-700">{summary.excellent}</p></div>
          </div>
          <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm flex items-center gap-3">
            <LuCircleCheck className="size-8 text-primary" />
            <div><p className="text-xs text-default-500">On Track</p><p className="text-xl font-bold text-blue-700">{summary.onTrack}</p></div>
          </div>
          <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm flex items-center gap-3">
            <LuTriangleAlert className="size-8 text-rose-600" />
            <div><p className="text-xs text-default-500">Needs Attention</p><p className="text-xl font-bold text-rose-700">{summary.attention}</p></div>
          </div>
        </div>

        {/* Table */}
        <div className="rounded-xl border border-default-200 bg-white shadow-sm overflow-hidden">
          {isLoading ? (
            <div className="py-16 text-center text-sm text-default-500">Calculating student performance...</div>
          ) : filtered.length === 0 ? (
            <div className="py-16 text-center text-sm text-default-500">No students match this filter.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-start text-sm">
                <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                  <tr>
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Batch / Course</th>
                    <th className="px-4 py-3 text-center">Attendance %</th>
                    <th className="px-4 py-3 text-center">Exams (Pass / Total)</th>
                    <th className="px-4 py-3 text-center">Exam Avg %</th>
                    <th className="px-4 py-3 text-center">Assignments Avg %</th>
                    <th className="px-4 py-3 text-center">Composite Score</th>
                    <th className="px-4 py-3 text-center">Band</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-default-100 text-sm text-default-800">
                  {pageRows.map(r => (
                    <tr key={r.id} className="hover:bg-default-50/70">
                      <td className="px-4 py-3">
                        <Link to={`/students/${r.id}`} className="font-semibold text-default-900 hover:text-primary text-sm">
                          {r.name}
                        </Link>
                        <div className="text-default-500">{r.student_code}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-default-800">{r.batch_name || '—'}</div>
                        <div className="text-default-500">{r.course_name || ''}</div>
                      </td>
                      <td className="px-4 py-3 text-center font-semibold">
                        {r.attendance_total > 0 ? `${r.attendance_pct}%` : '—'}
                      </td>
                      <td className="px-4 py-3 text-center">
                        {r.exams_attempted > 0 ? `${r.exams_passed} / ${r.exams_attempted}` : '—'}
                      </td>
                      <td className="px-4 py-3 text-center font-semibold">
                        {r.exams_attempted > 0 ? `${r.avg_exam_pct}%` : '—'}
                      </td>
                      <td className="px-4 py-3 text-center font-semibold">
                        {r.assignments_submitted > 0 ? `${r.avg_assignment_pct}% (${r.assignments_submitted})` : '—'}
                      </td>
                      <td className="px-4 py-3 text-center font-semibold text-default-900">
                        {r.composite_score > 0 ? `${r.composite_score}%` : '—'}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className={`inline-flex rounded-full px-2.5 py-0.5 font-semibold ${bandStyleMap[r.performance_band]}`}>
                          {r.performance_band}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {!isLoading && (
            <Pagination
              currentPage={currentPage}
              pageSize={pageSize}
              totalItems={totalItems}
              onPageChange={setPage}
            />
          )}
        </div>
      </main>
    </>
  );
};

export default TeacherPerformancePage;
