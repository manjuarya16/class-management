import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { LuArrowLeft, LuCalendarDays } from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import { getStudentExams } from '@/store/studentStore';
import type { StudentExamSchedule } from '@/interfaces/studentInterface';

const getExamGroupKey = (exam: StudentExamSchedule) =>
  JSON.stringify(
    exam.branch_ids?.length
      ? [
          exam.title,
          exam.course_id || '',
          exam.batch_id || '',
          exam.exam_type_id || '',
          exam.academic_year || '',
          [...exam.branch_ids].sort(),
        ]
      : [
    exam.title,
    exam.course_id || '',
    exam.batch_id || '',
    exam.exam_type_id || '',
    exam.academic_year || '',
      ],
  );

const formatExamDate = (value: string | null) => {
  if (!value) return '—';
  const [year, month, day] = value.slice(0, 10).split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('en-IN');
};

const formatTime = (value: string | null | undefined) => value?.slice(0, 5) || '—';

const ExamSubjectActions = () => {
  const { examId } = useParams<{ examId: string }>();
  const [exams, setExams] = useState<StudentExamSchedule[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    getStudentExams()
      .then(items => {
        if (active) setExams(items);
      })
      .catch(reason => {
        if (!active) return;
        setError(
          reason instanceof Error ? reason.message : 'Unable to load subjects for this exam.'
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const selectedExam = useMemo(
    () => exams.find(exam => exam.id === examId) || null,
    [exams, examId]
  );
  const subjectExams = useMemo(() => {
    if (!selectedExam || selectedExam.status === 'draft') return [];
    return exams
      .filter(
        exam =>
          exam.status !== 'draft' &&
          exam.subject_id &&
          getExamGroupKey(exam) === getExamGroupKey(selectedExam)
      )
      .sort((left, right) => {
        const dateOrder = (left.exam_date || '').localeCompare(right.exam_date || '');
        return dateOrder || (left.subject_name || '').localeCompare(right.subject_name || '');
      });
  }, [exams, selectedExam]);

  return (
    <>
      <PageMeta
        title={selectedExam ? `Attendance & Marks | ${selectedExam.title}` : 'Attendance & Marks'}
      />
      <main className="space-y-5">
        <div className="flex flex-col justify-end gap-4 sm:flex-row sm:items-center">
          <Link
            to="/students/exams"
            className="btn shrink-0 border border-default-200 bg-white text-default-700"
          >
            <LuArrowLeft className="mr-2 size-4" />
            Back to Exams
          </Link>
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {error}
          </p>
        )}

        {loading ? (
          <section className="card p-10 text-center text-sm text-default-500">
            Loading exam subjects...
          </section>
        ) : selectedExam && selectedExam.status === 'draft' ? (
          <section className="card p-8 text-center">
            <h2 className="font-semibold text-default-900">Exam subjects are not scheduled yet</h2>
            <p className="mt-1 text-sm text-default-500">
              Complete and save the course-wise subject configuration before taking attendance or
              entering marks.
            </p>
            <Link to="/students/exams" className="btn mt-4 bg-primary text-white">
              Return to Exam List
            </Link>
          </section>
        ) : selectedExam ? (
          <>
            <section className="card flex flex-wrap items-start justify-between gap-4 p-5">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-primary">
                  {selectedExam.exam_category_name || 'Examination'}
                </p>
                <h2 className="mt-1 text-xl font-semibold text-default-900">
                  {selectedExam.title}
                </h2>
                <p className="mt-1 text-sm text-default-500">
                  {selectedExam.course_name || '—'}
                  {selectedExam.batch_name ? ` · ${selectedExam.batch_name}` : ' · All batches'}
                  {selectedExam.academic_year ? ` · ${selectedExam.academic_year}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2 rounded-lg border border-default-200 bg-default-50 px-3 py-2 text-sm text-default-700">
                <LuCalendarDays className="size-4 text-primary" />
                {subjectExams.length} subject{subjectExams.length === 1 ? '' : 's'}
              </div>
            </section>

            <section className="card overflow-hidden">
              <div className="border-b border-default-200 px-5 py-4">
                <h2 className="font-semibold text-default-900">Subjects</h2>
                <p className="mt-1 text-xs text-default-500">
                  Open attendance or marks entry for each scheduled subject.
                </p>
              </div>
              {subjectExams.length === 0 ? (
                <p className="px-5 py-12 text-center text-sm text-default-500">
                  No scheduled subjects were found for this exam.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-start text-sm">
                    <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                      <tr>
                        <th className="px-4 py-3">Subject</th>
                        <th className="px-4 py-3">Exam Date</th>
                        <th className="px-4 py-3">Time</th>
                        <th className="px-4 py-3">Room</th>
                        <th className="px-4 py-3">Invigilator</th>
                        <th className="px-4 py-3">Total / Passing Marks</th>
                        <th className="px-4 py-3">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-default-100 text-sm text-default-800">
                      {subjectExams.map(subjectExam => (
                        <tr key={subjectExam.id}>
                          <td className="px-4 py-3">
                            <p className="font-medium text-default-900">
                              {subjectExam.subject_name || subjectExam.subject_label || 'Subject'}
                            </p>
                            {subjectExam.subject_code && (
                              <p className="mt-0.5 text-[13px] text-default-500">
                                {subjectExam.subject_code}
                              </p>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-default-600">
                            {formatExamDate(subjectExam.exam_date)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-default-600">
                            {formatTime(subjectExam.start_time)}
                            {subjectExam.end_time ? ` – ${formatTime(subjectExam.end_time)}` : ''}
                          </td>
                          <td className="px-4 py-3 text-default-600">{subjectExam.room || '—'}</td>
                          <td className="px-4 py-3 text-default-600">
                            {subjectExam.invigilator || '—'}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-default-700">
                            {subjectExam.max_marks} / {subjectExam.passing_marks}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <Link
                                to={`/students/exams/${encodeURIComponent(subjectExam.id)}/attendance`}
                                className="btn h-8 border border-primary bg-white px-2.5 text-xs text-primary hover:bg-primary/5"
                              >
                                Attendance
                              </Link>
                              <Link
                                to={`/students/exams/${encodeURIComponent(subjectExam.id)}/marks`}
                                className="btn h-8 bg-primary px-2.5 text-xs text-white hover:bg-primary/90"
                              >
                                Enter Marks
                              </Link>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        ) : (
          <section className="card p-8 text-center">
            <h2 className="font-semibold text-default-900">Exam not found</h2>
            <p className="mt-1 text-sm text-default-500">
              Return to the exam list and open attendance and marks from a scheduled exam.
            </p>
          </section>
        )}
      </main>
    </>
  );
};

export default ExamSubjectActions;
