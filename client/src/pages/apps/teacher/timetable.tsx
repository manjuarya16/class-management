import { useCallback, useEffect, useMemo, useState } from 'react';
import { LuCalendarClock, LuCheck, LuClock, LuSend } from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import { SearchableSelect } from '@/components/SearchableSelect';
import { showError, showSuccess } from '@/utils/swal';
import { getMySubstitutionRequests, getTeacherTimetable, respondToSubstitutionRequest } from '@/store/teacherPortalStore';
import type { TeacherSubstitutionRequest } from '@/interfaces/teacherPortalInterface';
import { usePermissions } from '@/utils/permissions';
import type { TimetableSlotItem } from '@/interfaces/staffInterface';
import { getMyTeachingSessions, submitTeachingSession } from '@/store/payrollStore';
import type { TeacherTeachingSession } from '@/interfaces/payrollInterface';

const DAYS = [
  { num: 1, name: 'Monday' },
  { num: 2, name: 'Tuesday' },
  { num: 3, name: 'Wednesday' },
  { num: 4, name: 'Thursday' },
  { num: 5, name: 'Friday' },
  { num: 6, name: 'Saturday' },
  { num: 7, name: 'Sunday' },
];

const now = new Date();
const todayDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
const currentMonth = todayDate.slice(0, 7);

const getIsoWeekday = (date: string): number => {
  const [year, month, day] = date.split('-').map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return weekday === 0 ? 7 : weekday;
};

const TeacherTimetablePage = () => {
  const { can } = usePermissions();
  const canSubmitSession = can('teacher_portal', 'can_add');
  const [viewMode, setViewMode] = useState<'weekly' | 'daily'>('weekly');
  const [todayWeekday, setTodayWeekday] = useState<number>(1);
  const [selectedDay, setSelectedDay] = useState<number>(1);
  const [slots, setSlots] = useState<TimetableSlotItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [sessionMonth, setSessionMonth] = useState(currentMonth);
  const [sessionDate, setSessionDate] = useState(todayDate);
  const [sessionSlotId, setSessionSlotId] = useState('');
  const [sessionNotes, setSessionNotes] = useState('');
  const [mySessions, setMySessions] = useState<TeacherTeachingSession[]>([]);
  const [isLoadingSessions, setIsLoadingSessions] = useState(true);
  const [isSubmittingSession, setIsSubmittingSession] = useState(false);
  const [sessionError, setSessionError] = useState('');
  const [substitutionRequests, setSubstitutionRequests] = useState<TeacherSubstitutionRequest[]>([]);
  const [isLoadingSubstitutionRequests, setIsLoadingSubstitutionRequests] = useState(true);
  const [respondingToRequestId, setRespondingToRequestId] = useState('');
  const [substitutionRequestError, setSubstitutionRequestError] = useState('');

  const availableSlots = useMemo(
    () => slots.filter(slot => {
      if (slot.is_substitution_assignment) return false;
      const withinRange = (!slot.effective_from || sessionDate >= slot.effective_from.slice(0, 10))
        && (!slot.effective_to || sessionDate <= slot.effective_to.slice(0, 10));
      return withinRange && (slot.class_date
        ? slot.class_date.slice(0, 10) === sessionDate
        : Number(slot.day_of_week) === getIsoWeekday(sessionDate));
    }),
    [slots, sessionDate],
  );

  useEffect(() => {
    let active = true;
    getTeacherTimetable()
      .then(res => {
        if (!active) return;
        setTodayWeekday(res.today_weekday);
        setSelectedDay(res.today_weekday);
        setSlots(res.slots);
      })
      .catch(err => {
        if (active) showError('Load Failed', err instanceof Error ? err.message : 'Unable to load timetable');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const loadSubstitutionRequests = useCallback(async () => {
    setSubstitutionRequestError('');
    try {
      setSubstitutionRequests(await getMySubstitutionRequests());
    } catch (error) {
      setSubstitutionRequestError(error instanceof Error ? error.message : 'Unable to load substitution requests.');
    } finally {
      setIsLoadingSubstitutionRequests(false);
    }
  }, []);

  useEffect(() => {
    void loadSubstitutionRequests();
  }, [loadSubstitutionRequests]);

  useEffect(() => {
    let active = true;
    setIsLoadingSessions(true);
    setSessionError('');
    getMyTeachingSessions(sessionMonth)
      .then(sessions => {
        if (active) setMySessions(sessions);
      })
      .catch(error => {
        if (active) {
          setSessionError(error instanceof Error ? error.message : 'Unable to load submitted sessions.');
        }
      })
      .finally(() => {
        if (active) setIsLoadingSessions(false);
      });
    return () => {
      active = false;
    };
  }, [sessionMonth]);

  useEffect(() => {
    if (!availableSlots.some(slot => slot.id === sessionSlotId)) {
      setSessionSlotId(availableSlots[0]?.id || '');
    }
  }, [availableSlots, sessionSlotId]);

  const submitCompletedSession = async () => {
    if (!sessionSlotId || !sessionDate) {
      void showError('Select a timetable session', 'Choose the date and scheduled session you completed.');
      return;
    }
    setIsSubmittingSession(true);
    try {
      await submitTeachingSession({
        timetable_slot_id: sessionSlotId,
        session_date: sessionDate,
        notes: sessionNotes,
      });
      setSessionMonth(sessionDate.slice(0, 7));
      setSessionNotes('');
      setSessionError('');
      setMySessions(await getMyTeachingSessions(sessionDate.slice(0, 7)));
      void showSuccess('Session submitted', 'The completed session is waiting for admin approval.');
    } catch (error) {
      void showError('Could not submit session', error instanceof Error ? error.message : 'Unable to submit session.');
    } finally {
      setIsSubmittingSession(false);
    }
  };

  const respondToRequest = async (requestId: string, response: 'accept' | 'decline') => {
    setRespondingToRequestId(requestId);
    setSubstitutionRequestError('');
    try {
      await respondToSubstitutionRequest(requestId, response);
      await loadSubstitutionRequests();
      void showSuccess(
        response === 'accept' ? 'Substitution accepted' : 'Substitution declined',
        response === 'accept'
          ? 'The lecture has been added to your substitute duties.'
          : 'The administrator needs to arrange another option.',
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to respond to substitution request.';
      setSubstitutionRequestError(message);
      void showError('Could not update request', message);
    } finally {
      setRespondingToRequestId('');
    }
  };

  return (
    <>
      <PageMeta title="My Timetable | Teacher Portal" />
      <main className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center justify-end">
          <div className="inline-flex rounded-lg border border-default-200 bg-white p-1">
            <button
              type="button"
              onClick={() => setViewMode('weekly')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                viewMode === 'weekly' ? 'bg-primary text-white' : 'text-default-600 hover:bg-default-50'
              }`}
            >
              Weekly View
            </button>
            <button
              type="button"
              onClick={() => setViewMode('daily')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                viewMode === 'daily' ? 'bg-primary text-white' : 'text-default-600 hover:bg-default-50'
              }`}
            >
              Daily View
            </button>
          </div>
        </div>

        <section className="card space-y-4 p-4">
          <div>
            <h2 className="font-semibold text-default-900">Completed Teaching Sessions</h2>
            <p className="mt-1 text-xs text-default-500">
              Submit a completed timetable session. Approved sessions are used for monthly per-lecture pay and scheduled hours for per-hour pay.
            </p>
          </div>
          {canSubmitSession && (
          <div className="grid gap-3 md:grid-cols-[180px_minmax(220px,1fr)_minmax(220px,1fr)_auto] md:items-end">
            <label className="text-xs font-medium text-default-700">
              Session date
              <input
                type="date"
                max={todayDate}
                value={sessionDate}
                onChange={event => {
                  setSessionDate(event.target.value);
                  setSessionMonth(event.target.value.slice(0, 7));
                }}
                className="mt-1 block w-full rounded-md border border-default-200 px-3 py-2 text-sm"
              />
            </label>
            <label className="text-xs font-medium text-default-700">
              Timetable session
              <SearchableSelect
                value={sessionSlotId}
                onChange={event => setSessionSlotId(event.target.value)}
                disabled={availableSlots.length === 0}
                className="mt-1 block w-full rounded-md border border-default-200 bg-white ps-3 pe-8 py-2 text-sm disabled:bg-default-50"
              >
                {availableSlots.length === 0 ? (
                  <option value="">No timetable session on this day</option>
                ) : (
                  availableSlots.map(slot => (
                    <option key={slot.id} value={slot.id}>
                      {slot.start_time}–{slot.end_time} · {slot.batch_name} · {slot.subject_name || slot.course_name}
                    </option>
                  ))
                )}
              </SearchableSelect>
            </label>
            <label className="text-xs font-medium text-default-700">
              Notes (optional)
              <input
                type="text"
                maxLength={500}
                value={sessionNotes}
                onChange={event => setSessionNotes(event.target.value)}
                className="mt-1 block w-full rounded-md border border-default-200 px-3 py-2 text-sm"
                placeholder="Session details"
              />
            </label>
            <button
              type="button"
              disabled={isSubmittingSession || availableSlots.length === 0}
              onClick={() => void submitCompletedSession()}
              className="btn bg-primary text-white hover:bg-primary/90 disabled:opacity-50"
            >
              <LuSend className="me-1.5 size-4" />
              {isSubmittingSession ? 'Submitting...' : 'Submit for approval'}
            </button>
          </div>
          )}
          <div className="border-t border-default-200 pt-3">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-default-800">My submitted sessions</h3>
              <label className="text-xs text-default-600">
                Month
                <input
                  type="month"
                  value={sessionMonth}
                  onChange={event => setSessionMonth(event.target.value)}
                  className="ms-2 rounded-md border border-default-200 px-2 py-1 text-xs"
                />
              </label>
            </div>
            {sessionError && <p role="alert" className="mb-3 text-xs text-danger">{sessionError}</p>}
            {isLoadingSessions ? (
              <p className="text-xs text-default-500">Loading submitted sessions...</p>
            ) : mySessions.length === 0 ? (
              <p className="text-xs text-default-500">No completed sessions submitted for this month.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-start text-sm">
                  <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                    <tr>
                      <th className="px-3 py-2">Date</th>
                      <th className="px-3 py-2">Session</th>
                      <th className="px-3 py-2">Duration</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-default-100 text-sm text-default-800">
                    {mySessions.map(session => (
                      <tr key={session.id}>
                        <td className="px-3 py-2">{session.session_date}</td>
                        <td className="px-3 py-2">
                          {session.start_time}–{session.end_time} · {session.batch_name} · {session.subject_name || session.course_name}
                        </td>
                        <td className="px-3 py-2">{(Number(session.duration_minutes) / 60).toFixed(2)} h</td>
                        <td className="px-3 py-2">
                          <span className={`inline-flex items-center gap-1 rounded-full px-2 py-1 font-medium ${
                            session.status === 'approved'
                              ? 'bg-emerald-50 text-emerald-700'
                              : session.status === 'rejected'
                                ? 'bg-rose-50 text-rose-700'
                                : 'bg-amber-50 text-amber-700'
                          }`}>
                            {session.status === 'approved' && <LuCheck className="size-3" />}
                            {session.status}
                          </span>
                        </td>
                        <td className="px-3 py-2">{session.notes || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>

        <section className="card space-y-3 p-4">
          <div>
            <h2 className="font-semibold text-default-900">Substitution requests</h2>
            <p className="mt-1 text-[13px] text-default-500">
              Accepting a request adds that single lecture to your substitute duties.
            </p>
          </div>
          {substitutionRequestError && (
            <p role="alert" className="text-sm text-rose-700">{substitutionRequestError}</p>
          )}
          {isLoadingSubstitutionRequests ? (
            <p className="py-4 text-center text-[13px] text-default-500">Loading substitution requests…</p>
          ) : substitutionRequests.length === 0 ? (
            <p className="py-4 text-center text-[13px] text-default-500">No substitution requests.</p>
          ) : (
            <div className="space-y-2">
              {substitutionRequests.map((request) => (
                <article key={request.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-default-200 p-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-default-900">
                      {request.date} · {request.start_time}–{request.end_time}
                    </p>
                    <p className="text-xs text-default-600">
                      {request.batch_name} · {request.subject_name || 'Lecture'} · substituting for {request.original_teacher_name || 'teacher'}
                    </p>
                    <p className="mt-1 text-[13px] text-default-500">Reason: {request.reason}</p>
                  </div>
                  {request.status === 'requested' ? (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={respondingToRequestId === request.id}
                        onClick={() => void respondToRequest(request.id, 'accept')}
                        className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        disabled={respondingToRequestId === request.id}
                        onClick={() => void respondToRequest(request.id, 'decline')}
                        className="rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                      >
                        Decline
                      </button>
                    </div>
                  ) : (
                    <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                      Accepted · substitute duty
                    </span>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>

        {isLoading ? (
          <div className="card p-6 text-sm text-default-500">Loading timetable...</div>
        ) : viewMode === 'daily' ? (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {DAYS.map(d => (
                <button
                  key={d.num}
                  type="button"
                  onClick={() => setSelectedDay(d.num)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                    selectedDay === d.num
                      ? 'border-primary bg-primary text-white'
                      : 'border-default-200 bg-white text-default-700 hover:bg-default-50'
                  }`}
                >
                  {d.name} {d.num === todayWeekday ? '(Today)' : ''}
                </button>
              ))}
            </div>

            <div className="rounded-xl border border-default-200 bg-white p-5 shadow-sm space-y-3">
              <h2 className="text-sm font-semibold text-default-900 flex items-center gap-2">
                <LuClock className="size-4 text-primary" />
                {DAYS.find(d => d.num === selectedDay)?.name} Schedule
              </h2>
              {slots.filter(s => Number(s.day_of_week) === selectedDay).length > 0 ? (
                <div className="space-y-2.5">
                  {slots
                    .filter(s => Number(s.day_of_week) === selectedDay)
                    .map(sl => (
                      <div key={sl.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-default-200 bg-default-50/50 p-3.5 text-xs">
                        <div>
                          <p className="text-sm font-semibold text-default-900">{sl.batch_name} {sl.subject_name ? `— ${sl.subject_name}` : ''}</p>
                          <p className="text-default-600">{sl.course_name || 'Course'} {sl.room_no ? `• Room: ${sl.room_no}` : ''}</p>
                          {sl.class_date && (
                            <p className="text-[11px] font-semibold text-primary">
                              {sl.is_substitution_assignment ? 'Substitute lecture' : 'One-time class'}
                              {' · '}{new Date(`${sl.class_date.slice(0, 10)}T00:00:00`).toLocaleDateString()}
                            </p>
                          )}
                          {!sl.class_date && (sl.effective_from || sl.effective_to) && (
                            <p className="text-[11px] text-default-500">
                              Active: {sl.effective_from ? new Date(`${sl.effective_from.slice(0, 10)}T00:00:00`).toLocaleDateString() : 'No start'}
                              {' – '}
                              {sl.effective_to ? new Date(`${sl.effective_to.slice(0, 10)}T00:00:00`).toLocaleDateString() : 'No end'}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="rounded bg-default-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-default-700">
                            {String(sl.slot_type || 'lecture').replace('_', ' ')}
                          </span>
                          <span className="rounded-md bg-blue-50 px-2.5 py-1 font-semibold text-default-800">
                            {sl.start_time} – {sl.end_time}
                          </span>
                        </div>
                      </div>
                    ))}
                </div>
              ) : (
                <p className="py-10 text-center text-[13px] text-default-500">No classes scheduled on this day.</p>
              )}
            </div>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {DAYS.map(day => {
              const daySlots = slots.filter(s => Number(s.day_of_week) === day.num);
              const isToday = day.num === todayWeekday;
              return (
                <section
                  key={day.num}
                  className={`rounded-xl border bg-white shadow-sm overflow-hidden ${
                    isToday ? 'border-blue-400 ring-1 ring-blue-200' : 'border-default-200'
                  }`}
                >
                  <div className={`px-4 py-2.5 border-b flex items-center justify-between ${isToday ? 'bg-blue-50 border-blue-200' : 'bg-default-50 border-default-200'}`}>
                    <span className="text-xs font-semibold text-default-900 flex items-center gap-1.5">
                      <LuCalendarClock className="size-3.5 text-primary" />
                      {day.name}
                    </span>
                    {isToday && (
                      <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-semibold text-white">Today</span>
                    )}
                  </div>
                  <div className="p-3 space-y-2">
                    {daySlots.length > 0 ? (
                      daySlots.map(sl => (
                        <div key={sl.id} className="rounded-lg border border-default-150 bg-default-50/40 p-2.5 text-xs space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-default-800">{sl.start_time} – {sl.end_time}</span>
                            <span className="rounded bg-default-100 px-1.5 py-0.5 text-[10px] uppercase text-default-600">
                              {String(sl.slot_type || 'lecture').replace('_', ' ')}
                            </span>
                          </div>
                          <p className="font-semibold text-default-900">{sl.batch_name}</p>
                          <p className="text-default-600">{sl.subject_name || sl.course_name}</p>
                          {sl.class_date && (
                            <p className="text-[11px] font-semibold text-primary">
                              {sl.is_substitution_assignment ? 'Substitute lecture' : 'One-time'}
                              {' · '}{new Date(`${sl.class_date.slice(0, 10)}T00:00:00`).toLocaleDateString()}
                            </p>
                          )}
                          {!sl.class_date && (sl.effective_from || sl.effective_to) && (
                            <p className="text-[11px] text-default-500">
                              Active: {sl.effective_from ? new Date(`${sl.effective_from.slice(0, 10)}T00:00:00`).toLocaleDateString() : 'No start'}
                              {' – '}
                              {sl.effective_to ? new Date(`${sl.effective_to.slice(0, 10)}T00:00:00`).toLocaleDateString() : 'No end'}
                            </p>
                          )}
                          {sl.room_no && <p className="text-[11px] text-default-500">Room: {sl.room_no}</p>}
                        </div>
                      ))
                    ) : (
                      <p className="py-6 text-center text-[11px] text-default-400">No classes</p>
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </main>
    </>
  );
};

export default TeacherTimetablePage;
