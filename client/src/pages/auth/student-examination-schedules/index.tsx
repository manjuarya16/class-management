import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CalendarDays,
  ChevronRight,
  Clock3,
  FileText,
  GraduationCap,
  LayoutGrid,
  List,
  MapPin,
  Printer,
  RefreshCw,
  Search,
  Users,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import StudentPortalPage from '@/pages/auth/student-portal/StudentPortalPage';
import { getStudentAdmitCards, getStudentExamSchedules } from '@/store/studentStore';
import type {
  StudentAdmitCard,
  StudentExaminationGroup as ExaminationGroup,
  StudentExaminationStatus as ExaminationStatus,
  StudentExaminationStatusFilter as StatusFilter,
  StudentExaminationViewMode as ViewMode,
  StudentPortalExamSchedule as StudentExamSchedule,
} from '@/interfaces/studentInterface';

const dateKey = (date: Date) => [
  date.getFullYear(),
  String(date.getMonth() + 1).padStart(2, '0'),
  String(date.getDate()).padStart(2, '0'),
].join('-');

const formatDate = (value: string | null) => {
  if (!value) return 'Date not set';
  const date = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' }).format(date);
};

const formatDateRange = (dates: string[]) => {
  if (dates.length === 0) return 'Dates to be announced';
  const first = formatDate(dates[0]!);
  const last = formatDate(dates[dates.length - 1]!);
  return first === last ? first : `${first} – ${last}`;
};

const formatTime = (value: string | null) => value ? value.slice(0, 5) : 'Time not set';

const getStatusLabel = (status: ExaminationStatus) => ({
  upcoming: 'Upcoming',
  completed: 'Completed',
  cancelled: 'Cancelled',
}[status]);

const getStatusClasses = (status: ExaminationStatus) => ({
  upcoming: 'border-t-blue-500 bg-blue-50 text-blue-700',
  completed: 'border-t-emerald-500 bg-emerald-50 text-emerald-700',
  cancelled: 'border-t-slate-500 bg-slate-100 text-slate-700',
}[status]);

const StudentExaminationSchedules = () => {
  const [schedules, setSchedules] = useState<StudentExamSchedule[]>([]);
  const [admitCards, setAdmitCards] = useState<StudentAdmitCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [admitCardsError, setAdmitCardsError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const { examId } = useParams<{ examId: string }>();

  const loadExaminationData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    const [scheduleResult, admitCardResult] = await Promise.allSettled([
      getStudentExamSchedules(),
      getStudentAdmitCards(),
    ]);

    if (scheduleResult.status === 'fulfilled') {
      setSchedules(scheduleResult.value);
      setError('');
    } else {
      setError(
        scheduleResult.reason instanceof Error
          ? scheduleResult.reason.message
          : 'Unable to load examination schedules.'
      );
    }

    if (admitCardResult.status === 'fulfilled') {
      setAdmitCards(admitCardResult.value);
      setAdmitCardsError('');
    } else {
      setAdmitCardsError(
        admitCardResult.reason instanceof Error
          ? admitCardResult.reason.message
          : 'Unable to check admit card availability.'
      );
    }

    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') {
        void loadExaminationData(true);
      }
    };

    void loadExaminationData();
    window.addEventListener('focus', refreshWhenVisible);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      window.removeEventListener('focus', refreshWhenVisible);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [loadExaminationData]);

  const examinations = useMemo(() => {
    const groups = new Map<string, Omit<ExaminationGroup, 'status' | 'dates'>>();
    for (const schedule of schedules) {
      const groupIdentity = [
        schedule.title,
        schedule.course_id,
        schedule.batch_id || '',
        schedule.exam_type_id,
        schedule.academic_year || '',
      ];
      const key = JSON.stringify(
        schedule.branch_ids?.length
          ? [...groupIdentity, [...schedule.branch_ids].sort()]
          : groupIdentity,
      );
      const group = groups.get(key) || {
        key,
        title: schedule.title,
        course_name: schedule.course_name,
        batch_name: schedule.batch_name,
        exam_category_name: schedule.exam_category_name,
        academic_year: schedule.academic_year,
        schedules: [],
      };
      group.schedules.push(schedule);
      groups.set(key, group);
    }

    const today = dateKey(new Date());
    return Array.from(groups.values()).map(group => {
      const dates = group.schedules
        .map(schedule => schedule.exam_date?.slice(0, 10) || '')
        .filter(Boolean)
        .sort();
      const isCancelled = group.schedules.some(schedule =>
        ['cancelled', 'canceled'].includes(schedule.status.trim().toLowerCase()),
      );
      const isPast = dates.length > 0 && dates.every(date => date < today);
      const isCompleted = group.schedules.every(schedule =>
        schedule.status.trim().toLowerCase() === 'completed',
      );
      const status: ExaminationStatus = isCancelled
        ? 'cancelled'
        : isCompleted || isPast
          ? 'completed'
          : 'upcoming';
      return { ...group, dates, status };
    }).sort((a, b) => (a.dates[0] || '9999-12-31').localeCompare(b.dates[0] || '9999-12-31'));
  }, [schedules]);

  const counts = useMemo(() => ({
    all: examinations.length,
    upcoming: examinations.filter(exam => exam.status === 'upcoming').length,
    completed: examinations.filter(exam => exam.status === 'completed').length,
    cancelled: examinations.filter(exam => exam.status === 'cancelled').length,
  }), [examinations]);

  const visibleExaminations = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();
    return examinations.filter(exam => {
      const matchesStatus = statusFilter === 'all' || exam.status === statusFilter;
      const matchesSearch = !normalizedSearch || [
        exam.title,
        exam.course_name,
        exam.batch_name,
        exam.exam_category_name,
        exam.academic_year,
        ...exam.schedules.map(schedule => schedule.subject_name),
      ].some(value => value?.toLowerCase().includes(normalizedSearch));
      return matchesStatus && matchesSearch;
    });
  }, [examinations, search, statusFilter]);
  const selectedExam = examId
    ? examinations.find(exam => exam.schedules.some(schedule => schedule.id === examId)) || null
    : null;
  const selectedAdmitCard = selectedExam
    ? admitCards.find(card => card.exam_group_key === selectedExam.key) || null
    : null;

  return (
    <StudentPortalPage
      title={examId ? selectedExam?.title || 'Examination details' : 'Examinations'}
      description={examId ? 'View the complete subject timetable and admit card information.' : 'Browse your examination schedule and subject details.'}
    >
      {() => examId ? (
        <div className="space-y-5">
          <Link to="/student/examination-schedules" className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline"><ArrowLeft className="size-4" />Back to examinations</Link>
          {loading ? (
            <div className="card p-5 text-sm text-default-500">Loading examination details...</div>
          ) : error ? (
            <div className="card p-5 text-sm text-red-600" role="alert">{error}</div>
          ) : !selectedExam ? (
            <div className="card p-8 text-center"><CalendarDays className="mx-auto size-9 text-default-300" /><h2 className="mt-3 font-semibold text-default-900">Examination not found</h2><p className="mt-1 text-sm text-default-500">This examination may no longer be available in your student portal.</p></div>
          ) : (
            <>
              <section className={`overflow-hidden rounded-2xl border border-default-200 border-t-4 bg-white shadow-sm ${getStatusClasses(selectedExam.status).split(' ')[0]}`}>
                <div className="bg-gradient-to-br from-blue-50 via-white to-indigo-50/70 p-5 sm:p-7">
                  <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex items-start gap-4"><span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><CalendarDays className="size-6" /></span><div><p className="text-xs font-semibold uppercase tracking-wider text-primary">{selectedExam.exam_category_name || 'Examination'}{selectedExam.academic_year ? ` · ${selectedExam.academic_year}` : ''}</p><h2 className="mt-2 text-2xl font-bold tracking-tight text-default-900">{selectedExam.title}</h2><p className="mt-1 text-sm text-default-600">{[selectedExam.course_name, selectedExam.batch_name].filter(Boolean).join(' · ') || 'Course details'}</p></div></div>
                    <span className={`inline-flex w-fit rounded-full px-3 py-1.5 text-xs font-semibold ${getStatusClasses(selectedExam.status).split(' ').slice(1).join(' ')}`}>{getStatusLabel(selectedExam.status)}</span>
                  </div>
                  <div className="mt-6 flex flex-wrap gap-3 border-t border-default-200/80 pt-4 text-sm">
                    <span className="inline-flex items-center gap-2 rounded-lg bg-white px-3 py-2 text-default-700 shadow-sm"><CalendarDays className="size-4 text-primary" /><span><span className="mr-1 text-xs text-default-500">Exam dates</span>{formatDateRange(selectedExam.dates)}</span></span>
                    <span className="inline-flex items-center gap-2 rounded-lg bg-white px-3 py-2 text-default-700 shadow-sm"><GraduationCap className="size-4 text-primary" />{selectedExam.schedules.length} {selectedExam.schedules.length === 1 ? 'subject' : 'subjects'}</span>
                  </div>
                </div>
              </section>
              <section className="space-y-4">
                <div><h2 className="text-lg font-semibold text-default-900">Subject timetable</h2><p className="mt-1 text-sm text-default-500">Review the date, reporting time, venue, and marks for each subject.</p></div>
                {selectedExam.schedules.map(schedule => (
                  <article key={schedule.id} className="overflow-hidden rounded-2xl border border-default-200 bg-white shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-default-100 bg-gradient-to-r from-white to-blue-50/50 px-4 py-4 sm:px-5">
                      <div className="flex items-center gap-3"><span className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary"><GraduationCap className="size-5" /></span><div><h3 className="font-semibold text-default-900">{schedule.subject_name}</h3>{schedule.subject_code && <p className="mt-0.5 text-xs text-default-500">Subject code: {schedule.subject_code}</p>}</div></div>
                      <div className="flex flex-wrap items-center gap-2"><span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700"><CalendarDays className="size-3.5" />{formatDate(schedule.exam_date)}</span><span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${['cancelled', 'canceled'].includes(schedule.status.toLowerCase()) ? 'bg-rose-50 text-rose-700' : 'bg-slate-100 text-slate-600'}`}>{['cancelled', 'canceled'].includes(schedule.status.toLowerCase()) ? 'Cancelled' : 'Scheduled'}</span></div>
                    </div>
                    <div className="grid gap-px bg-default-100 sm:grid-cols-2">
                      <p className="flex items-start gap-3 bg-white p-4 text-sm"><Clock3 className="mt-0.5 size-4 shrink-0 text-primary" /><span><span className="block text-[11px] font-medium uppercase tracking-wide text-default-500">Exam time</span><span className="mt-1 block font-medium text-default-800">{formatTime(schedule.start_time)} – {formatTime(schedule.end_time)}</span>{schedule.duration_minutes ? <span className="mt-0.5 block text-xs text-default-500">Duration: {schedule.duration_minutes} minutes</span> : null}</span></p>
                      <p className="flex items-start gap-3 bg-white p-4 text-sm"><MapPin className="mt-0.5 size-4 shrink-0 text-primary" /><span><span className="block text-[11px] font-medium uppercase tracking-wide text-default-500">Venue</span><span className="mt-1 block font-medium text-default-800">{schedule.room || 'Room not assigned'}</span></span></p>
                      <p className="flex items-start gap-3 bg-white p-4 text-sm"><Users className="mt-0.5 size-4 shrink-0 text-primary" /><span><span className="block text-[11px] font-medium uppercase tracking-wide text-default-500">Invigilator</span><span className="mt-1 block font-medium text-default-800">{schedule.invigilator || 'Not assigned'}</span></span></p>
                      <p className="flex items-start gap-3 bg-white p-4 text-sm"><GraduationCap className="mt-0.5 size-4 shrink-0 text-primary" /><span><span className="block text-[11px] font-medium uppercase tracking-wide text-default-500">Marks</span><span className="mt-1 block font-medium text-default-800">{schedule.max_marks} maximum <span className="font-normal text-default-500">· {schedule.passing_marks} to pass</span></span></span></p>
                    </div>
                  </article>
                ))}
              </section>
              <section className={`flex flex-col gap-4 rounded-2xl border p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between ${selectedAdmitCard ? 'border-emerald-200 bg-emerald-50/70' : 'border-default-200 bg-white'}`}>
                <div className="flex items-start gap-3"><span className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${selectedAdmitCard ? 'bg-white text-emerald-700' : 'bg-default-100 text-default-500'}`}><FileText className="size-5" /></span><div><h2 className="font-semibold text-default-900">Admit card</h2>{selectedAdmitCard ? <><p className="mt-1 text-sm text-emerald-800">Your admit card is available. Select Download / print and verify your admission number to open it.</p><p className="mt-1 text-xs text-default-600">{formatDate(selectedAdmitCard.exam_date)} <span className="mx-1">·</span> {formatTime(selectedAdmitCard.start_time)} – {formatTime(selectedAdmitCard.end_time)}</p></> : admitCardsError ? <p className="mt-1 text-sm text-default-600">Availability could not be checked. Please try again later.</p> : <p className="mt-1 text-sm text-default-600">Not available yet. It will appear here when issued by your institute.</p>}</div></div>
                {selectedAdmitCard && <Link to={`/exam-admit-card/${encodeURIComponent(selectedAdmitCard.token)}`} className="btn inline-flex w-full items-center justify-center gap-2 bg-primary text-white sm:w-auto"><Printer className="size-4" />Download / print admit card</Link>}
              </section>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          <section className="card space-y-4 p-4 sm:p-5" aria-label="Examination filters">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <label className="relative block w-full lg:max-w-sm">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-default-400" />
                <input
                  type="search"
                  value={search}
                  onChange={event => setSearch(event.target.value)}
                  placeholder="Search examinations..."
                  aria-label="Search examinations"
                  className="form-input w-full pl-9"
                />
              </label>
              <div className="flex items-center justify-between gap-3">
                <div className="flex gap-1 rounded-lg border border-default-200 p-1" role="tablist" aria-label="Filter examinations by status">
                  {([
                    ['all', 'All'],
                    ['upcoming', 'Upcoming'],
                    ['completed', 'Completed'],
                    ['cancelled', 'Cancelled'],
                  ] as const).map(([status, label]) => (
                    <button
                      key={status}
                      type="button"
                      role="tab"
                      aria-selected={statusFilter === status}
                      onClick={() => setStatusFilter(status)}
                      className={`rounded-md px-3 py-2 text-xs font-medium transition ${
                        statusFilter === status ? 'bg-primary text-white' : 'text-default-600 hover:bg-default-100'
                      }`}
                    >
                      {label} <span className="ml-1 opacity-75">{counts[status]}</span>
                    </button>
                  ))}
                </div>
                <div className="hidden gap-1 sm:flex">
                  <button
                    type="button"
                    aria-label="Grid view"
                    aria-pressed={viewMode === 'grid'}
                    onClick={() => setViewMode('grid')}
                    className={`rounded-md border p-2 ${viewMode === 'grid' ? 'border-primary text-primary' : 'border-default-200 text-default-500'}`}
                  >
                    <LayoutGrid className="size-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="List view"
                    aria-pressed={viewMode === 'list'}
                    onClick={() => setViewMode('list')}
                    className={`rounded-md border p-2 ${viewMode === 'list' ? 'border-primary text-primary' : 'border-default-200 text-default-500'}`}
                  >
                    <List className="size-4" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => void loadExaminationData(true)}
                  disabled={refreshing}
                  className="btn h-9 gap-2 border border-default-200 bg-white px-3 text-xs text-default-700 disabled:opacity-50"
                  aria-label="Refresh examinations"
                >
                  <RefreshCw className={`size-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
              </div>
            </div>
          </section>

          {loading ? (
            <div className="card p-5 text-sm text-default-500">Loading examinations...</div>
          ) : error ? (
            <div className="card p-5 text-sm text-red-600" role="alert">{error}</div>
          ) : visibleExaminations.length === 0 ? (
            <div className="card p-8 text-center">
              <CalendarDays className="mx-auto size-9 text-default-300" />
              <h2 className="mt-3 font-semibold text-default-900">
                {search || statusFilter !== 'all' ? 'No matching examinations' : 'No examinations scheduled'}
              </h2>
              <p className="mt-1 text-sm text-default-500">
                {search || statusFilter !== 'all'
                  ? 'Try another search or status filter.'
                  : 'Examinations for your enrolled course and batch will appear here.'}
              </p>
            </div>
          ) : (
            <div className={viewMode === 'grid' ? 'grid gap-4 md:grid-cols-2 xl:grid-cols-3' : 'grid gap-3'}>
              {visibleExaminations.map(exam => {
                return (
                  <Link
                    key={exam.key}
                    to={`/student/examination-schedules/${encodeURIComponent(exam.schedules[0]!.id)}`}
                    className={`card group overflow-hidden border-t-4 transition hover:-translate-y-0.5 hover:shadow-md ${getStatusClasses(exam.status).split(' ')[0]}`}
                  >
                    <div className="flex items-start justify-between gap-3 p-4 text-left transition-colors hover:bg-default-50 sm:p-5">
                      <div className="min-w-0">
                        <p className="text-xs font-medium uppercase tracking-wide text-default-500">
                          {exam.exam_category_name || 'Examination'}
                          {exam.academic_year ? ` · ${exam.academic_year}` : ''}
                        </p>
                        <h2 className="mt-1 truncate font-semibold text-default-900">{exam.title}</h2>
                        <p className="mt-1 text-xs text-default-500">
                          {[exam.course_name, exam.batch_name].filter(Boolean).join(' · ') || 'Course details'}
                        </p>
                      </div>
                      <ChevronRight className="mt-1 size-4 shrink-0 text-primary transition-transform group-hover:translate-x-0.5" />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-default-100 px-4 py-3 sm:px-5">
                      <div className="text-sm">
                        <p className="text-xs text-default-500">Exam dates</p>
                        <p className="mt-1 font-medium text-default-800">{formatDateRange(exam.dates)}</p>
                      </div>
                      <span className={`rounded-full px-3 py-1 text-xs font-semibold ${getStatusClasses(exam.status).split(' ').slice(1).join(' ')}`}>
                        {getStatusLabel(exam.status)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-3 border-t border-default-100 px-4 py-3 text-xs text-primary sm:px-5"><span>{exam.schedules.length} {exam.schedules.length === 1 ? 'subject' : 'subjects'} · View full timetable and admit card</span><ChevronRight className="size-4 shrink-0" /></div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      )}
    </StudentPortalPage>
  );
};

export default StudentExaminationSchedules;
