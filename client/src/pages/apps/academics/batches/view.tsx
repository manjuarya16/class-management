import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  LuArrowLeft,
  LuBookOpen,
  LuCalendar,
  LuClock,
  LuMapPin,
  LuPencil,
  LuUsers,
} from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import { type Batch } from '@/interfaces/batchInterface';
import { useBatchStore } from '@/store';
const getBatchById = (id: string) => useBatchStore.getState().fetchBatchById(id);
import { usePermissions } from '@/utils/permissions';

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const statusBadgeClass = (status: string) => {
  switch (status.toLowerCase()) {
    case 'ongoing':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'upcoming':
      return 'bg-blue-50 text-blue-700 border-blue-200';
    case 'completed':
      return 'bg-slate-100 text-slate-700 border-slate-200';
    case 'cancelled':
    case 'suspended':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    default:
      return 'bg-default-100 text-default-700 border-default-200';
  }
};

const BatchView = () => {
  const { batchId } = useParams<{ batchId: string }>();
  const { can } = usePermissions();
  const canEditBatch = can('batches', 'can_edit');

  const [batch, setBatch] = useState<Batch | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!batchId) {
      setError('Invalid batch ID.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    getBatchById(batchId)
      .then((data) => setBatch(data))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load batch details.'))
      .finally(() => setLoading(false));
  }, [batchId]);

  const daysText =
    Array.isArray(batch?.days_of_week) && batch.days_of_week.length > 0
      ? batch.days_of_week.map((d) => DAY_NAMES[Number(d)] ?? String(d)).join(', ')
      : 'Not specified';

  return (
    <main className="p-4 sm:p-6 space-y-6">
      <PageMeta title={batch ? `${batch.name} - Batch Details` : 'Batch Details'} />

      <section className="card p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <Link
            to="/academics/batches"
            className="btn btn-sm border border-default-200 bg-white text-default-700 hover:bg-default-50"
          >
            <LuArrowLeft className="me-1.5 size-4" />
            Back
          </Link>
          {batch && (
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold text-default-900">{batch.name}</h1>
                <span className="rounded bg-default-100 px-2 py-0.5 font-mono text-xs font-semibold text-default-700">
                  {batch.code}
                </span>
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${statusBadgeClass(
                    batch.status,
                  )}`}
                >
                  {batch.status}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-default-500">
                {batch.course_name || 'Course'} {batch.course_code ? `(${batch.course_code})` : ''}
              </p>
            </div>
          )}
        </div>

        {batch && canEditBatch && (
          <Link to={`/academics/batches/edit/${batch.id}`} className="btn btn-sm bg-primary text-white">
            <LuPencil className="me-1.5 size-4" />
            Edit Batch
          </Link>
        )}
      </section>

      {loading ? (
        <div className="card p-8 text-center text-sm text-default-500">Loading batch details...</div>
      ) : error || !batch ? (
        <div className="card p-8 text-center text-sm text-rose-600">{error || 'Batch not found.'}</div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="card p-4">
              <div className="flex items-center gap-2 text-xs text-default-500">
                <LuBookOpen className="size-4 text-primary" />
                Course
              </div>
              <p className="mt-1 font-semibold text-default-900">{batch.course_name || '—'}</p>
              <p className="text-xs text-default-500">{batch.course_code || ''}</p>
            </div>

            <div className="card p-4">
              <div className="flex items-center gap-2 text-xs text-default-500">
                <LuMapPin className="size-4 text-primary" />
                Branch &amp; Classroom
              </div>
              <p className="mt-1 font-semibold text-default-900">{batch.branch_name || 'All / Unassigned'}</p>
              <p className="text-xs text-default-500">Room: {batch.classroom || 'Not assigned'}</p>
            </div>

            <div className="card p-4">
              <div className="flex items-center gap-2 text-xs text-default-500">
                <LuUsers className="size-4 text-primary" />
                Seats &amp; Capacity
              </div>
              <p className="mt-1 font-semibold text-default-900">
                {batch.filled_seats} / {batch.capacity} filled
              </p>
              <p className="text-xs text-default-500">
                {batch.available_seats} available · {batch.admission_open ? 'Admissions Open' : 'Admissions Closed'}
              </p>
            </div>

            <div className="card p-4">
              <div className="flex items-center gap-2 text-xs text-default-500">
                <LuClock className="size-4 text-primary" />
                Schedule &amp; Mentor
              </div>
              <p className="mt-1 font-semibold text-default-900">
                {batch.start_time && batch.end_time ? `${batch.start_time} – ${batch.end_time}` : 'Timings not set'}
              </p>
              <p className="text-xs text-default-500">Mentor: {batch.teacher_name || 'Unassigned'}</p>
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-3">
            <section className="card p-5 space-y-3">
              <h2 className="text-sm font-semibold text-default-900">Batch Schedule &amp; Notes</h2>
              <dl className="space-y-2 text-xs">
                <div className="flex justify-between gap-2">
                  <dt className="text-default-500 flex items-center gap-1">
                    <LuCalendar className="size-3.5" /> Start Date
                  </dt>
                  <dd className="font-medium text-default-800">{batch.start_date?.slice(0, 10) || '—'}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-default-500 flex items-center gap-1">
                    <LuCalendar className="size-3.5" /> End Date
                  </dt>
                  <dd className="font-medium text-default-800">{batch.end_date?.slice(0, 10) || '—'}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-default-500">Days</dt>
                  <dd className="font-medium text-default-800 text-right">{daysText}</dd>
                </div>
                {batch.remarks && (
                  <div className="pt-2 border-t border-default-100">
                    <dt className="text-default-500 mb-1">Remarks</dt>
                    <dd className="text-default-700 whitespace-pre-line">{batch.remarks}</dd>
                  </div>
                )}
              </dl>

              {Array.isArray(batch.subjects) && batch.subjects.length > 0 && (
                <div className="pt-3 border-t border-default-100">
                  <h3 className="text-xs font-semibold text-default-700 mb-2">Assigned Subjects ({batch.subjects.length})</h3>
                  <div className="flex flex-wrap gap-1.5">
                    {batch.subjects.map((sub) => (
                      <span
                        key={sub.id}
                        className="rounded-md border border-default-200 bg-default-50 px-2 py-0.5 text-xs text-default-700"
                      >
                        {sub.code ? `${sub.code} · ` : ''}
                        {sub.name}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </section>

            <section className="card p-5 lg:col-span-2 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-default-900">
                  Enrolled Students ({batch.enrolled_students?.length ?? 0})
                </h2>
              </div>
              {!batch.enrolled_students || batch.enrolled_students.length === 0 ? (
                <p className="py-6 text-center text-xs text-default-500">No students enrolled in this batch yet.</p>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-default-200">
                  <table className="w-full text-start text-sm">
                    <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                      <tr>
                        <th className="px-3 py-2">Student</th>
                        <th className="px-3 py-2">Roll No</th>
                        <th className="px-3 py-2">Contact</th>
                        <th className="px-3 py-2">Enrolled</th>
                        <th className="px-3 py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-default-100 text-sm text-default-800">
                      {batch.enrolled_students.map((st) => (
                        <tr key={st.id}>
                          <td className="px-3 py-2 font-medium text-default-900">
                            {st.profile_student_id ? (
                              <Link to={`/students/${st.profile_student_id}`} className="text-primary hover:underline">
                                {st.student_name}
                              </Link>
                            ) : (
                              st.student_name
                            )}
                            {st.student_id && <span className="block text-[11px] text-default-500">{st.student_id}</span>}
                          </td>
                          <td className="px-3 py-2">{st.roll_number || '—'}</td>
                          <td className="px-3 py-2">
                            <span>{st.student_phone || '—'}</span>
                            {st.student_email && <span className="block text-[11px] text-default-500">{st.student_email}</span>}
                          </td>
                          <td className="px-3 py-2">{st.enrollment_date?.slice(0, 10) || '—'}</td>
                          <td className="px-3 py-2">
                            <span className="rounded-full bg-default-100 px-2 py-0.5 font-medium capitalize text-default-700">
                              {st.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </main>
  );
};

export default BatchView;
