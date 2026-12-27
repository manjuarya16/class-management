import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { LuEye, LuSearch, LuUsers, LuRefreshCw } from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import Pagination from '@/components/Pagination';
import { usePagination } from '@/components/usePagination';
import SearchableSelect from '@/components/SearchableSelect';
import { showError } from '@/utils/swal';
import { useBatchStore } from '@/store';
const getBatchStudents = (batchId: string) => useBatchStore.getState().fetchBatchStudents(batchId);
import { getTeacherCoursesBatches, getTeacherStudents } from '@/store/teacherPortalStore';
import type { TeacherCoursesBatchesData, TeacherStudentRow } from '@/interfaces/teacherPortalInterface';

const TeacherStudentsPage = () => {
  const [searchParams] = useSearchParams();
  const initialBatchId = searchParams.get('batch_id') || '';

  const [students, setStudents] = useState<TeacherStudentRow[]>([]);
  const [meta, setMeta] = useState<TeacherCoursesBatchesData | null>(null);
  const [batchId, setBatchId] = useState(initialBatchId);
  const [courseId, setCourseId] = useState('');
  const [search, setSearch] = useState('');
  const [rosterNotice, setRosterNotice] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const {
    currentPage,
    pageItems: pageStudents,
    pageSize,
    setPage,
    totalItems,
  } = usePagination(students);

  useEffect(() => {
    getTeacherCoursesBatches().then(setMeta).catch(() => undefined);
  }, []);

  const loadStudents = useCallback(async () => {
    setIsLoading(true);
    setRosterNotice('');
    try {
      const list = await getTeacherStudents({
        batch_id: batchId || undefined,
        course_id: courseId || undefined,
        search: search.trim() || undefined,
      });
      setStudents(list);
    } catch (rosterError) {
      if (!batchId) {
        setStudents([]);
        showError('Load Failed', rosterError instanceof Error ? rosterError.message : 'Unable to fetch student list');
        return;
      }

      try {
        const batch = meta?.batches.find(item => item.id === batchId);
        const batchStudents = await getBatchStudents(batchId);
        const normalizedSearch = search.trim().toLowerCase();
        const list: TeacherStudentRow[] =
          courseId && batch?.course_id !== courseId
            ? []
            : batchStudents
                .filter(student =>
                  !normalizedSearch ||
                  [student.student_name, student.student_id, student.admission_no, student.roll_number, student.student_phone]
                    .some(value => value?.toLowerCase().includes(normalizedSearch)),
                )
                .map(student => ({
                  id: student.id,
                  profile_student_id: student.profile_student_id || null,
                  student_code: student.student_id || student.admission_no || student.roll_number || '',
                  name: student.student_name,
                  email: student.student_email,
                  phone: student.student_phone,
                  roll_number: student.roll_number,
                  status: student.status,
                  batch_id: batchId,
                  batch_name: batch?.name || '',
                  course_id: batch?.course_id || null,
                  course_name: batch?.course_name || '',
                  attendance_total: 0,
                  attendance_present: 0,
                  attendance_pct: 0,
                  avg_exam_pct: 0,
                }));
        setStudents(list);
        setRosterNotice('Showing active batch enrollment records; attendance and exam statistics are unavailable in this fallback view.');
      } catch (fallbackError) {
        setStudents([]);
        const message = fallbackError instanceof Error ? fallbackError.message : 'Unable to fetch batch enrollments';
        showError('Load Failed', `Teacher roster failed and batch fallback could not load: ${message}`);
      }
    } finally {
      setIsLoading(false);
    }
  }, [batchId, courseId, meta, search]);

  useEffect(() => {
    void loadStudents();
  }, [loadStudents]);

  return (
    <>
      <PageMeta title="Student Lists | Teacher Portal" />
      <main className="space-y-5">

        <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="relative w-full sm:w-80 shrink-0">
            <LuSearch className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-default-400" />
            <input
              type="text"
              value={search}
              onChange={e => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search student name, roll number, ID, or phone..."
              className="w-full rounded-lg border border-default-200 bg-default-50/50 pl-9 pr-3 py-2 text-xs outline-none focus:border-primary"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
                type="button"
                onClick={() => void loadStudents()}
                disabled={isLoading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3.5 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50 disabled:opacity-50"
              >
                <LuRefreshCw className={`size-4 ${isLoading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            <SearchableSelect
              value={courseId}
              onChange={e => {
                setCourseId(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-default-200 bg-white px-3 py-2 text-xs font-medium"
            >
              <option value="">All Assigned Courses</option>
              {meta?.courses.map(c => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </SearchableSelect>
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
          </div>
        </div>

        <div className="rounded-xl border border-default-200 bg-white shadow-sm overflow-hidden">
          {rosterNotice && (
            <p className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-800">{rosterNotice}</p>
          )}
          {isLoading ? (
            <div className="py-16 text-center text-sm text-default-500">Loading students...</div>
          ) : students.length === 0 ? (
            <div className="py-16 text-center">
              <LuUsers className="mx-auto size-12 text-default-300" />
              <h3 className="mt-3 text-base font-semibold text-default-800">No students found</h3>
              <p className="mt-1 text-sm text-default-500">No active students match the selected batch or search filter.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-start text-sm">
                <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                  <tr>
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Course / Batch</th>
                    <th className="px-4 py-3">Contact</th>
                    <th className="px-4 py-3 text-center">Attendance</th>
                    <th className="px-4 py-3 text-center">Avg Exam Score</th>
                    <th className="px-4 py-3 text-end">Profile</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-default-100 text-sm text-default-800">
                  {pageStudents.map(st => (
                    <tr key={st.id} className="hover:bg-default-50/70">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-default-900 text-sm">{st.name}</div>
                        <div className="text-default-500 ">
                          {st.student_code} {st.roll_number ? `• Roll: ${st.roll_number}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-default-800">{st.course_name || '—'}</div>
                        <div className="text-default-500">{st.batch_name || '—'}</div>
                      </td>
                      <td className="px-4 py-3 text-default-600">
                        <div>{st.phone || '—'}</div>
                        <div className="text-[11px] text-default-400">{st.email || ''}</div>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className={`inline-flex rounded-full px-2.5 py-0.5 font-semibold ${
                          st.attendance_pct >= 75 ? 'bg-emerald-50 text-emerald-700' : st.attendance_total > 0 ? 'bg-amber-50 text-amber-700' : 'bg-default-100 text-default-500'
                        }`}>
                          {st.attendance_total > 0 ? `${st.attendance_pct}% (${st.attendance_present}/${st.attendance_total})` : 'Not marked'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center font-semibold text-default-800">
                        {st.avg_exam_pct > 0 ? `${st.avg_exam_pct}%` : '—'}
                      </td>
                      <td className="px-4 py-3 text-end">
                        {st.profile_student_id ? (
                          <Link
                            to={`/students/${st.profile_student_id}`}
                            className="inline-flex items-center gap-1 rounded border border-default-200 px-2.5 py-1 font-semibold text-default-700 hover:bg-default-100"
                          >
                            <LuEye className="size-3.5" /> View
                          </Link>
                        ) : (
                          <span className="text-default-400">No profile</span>
                        )}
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

export default TeacherStudentsPage;
