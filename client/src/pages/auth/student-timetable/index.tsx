import { useEffect, useMemo, useState } from 'react';
import { BookOpen, CalendarDays, Clock3, MapPin, UserRound } from 'lucide-react';
import StudentPortalPage from '@/pages/auth/student-portal/StudentPortalPage';
import {
  getStudentPortalTimetable,
  type StudentPortalTimetableSlot,
} from '@/services/attendanceService';

const DAYS = [
  { number: 1, name: 'Monday' },
  { number: 2, name: 'Tuesday' },
  { number: 3, name: 'Wednesday' },
  { number: 4, name: 'Thursday' },
  { number: 5, name: 'Friday' },
  { number: 6, name: 'Saturday' },
  { number: 7, name: 'Sunday' },
];

const formatTime = (time: string): string => time.slice(0, 5);

const StudentTimetable = () => {
  const [slots, setSlots] = useState<StudentPortalTimetableSlot[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    getStudentPortalTimetable()
      .then(data => {
        if (active) setSlots(data);
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : 'Unable to load your lecture schedule.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const slotsByDay = useMemo(() => {
    const ordered = [...slots].sort((a, b) =>
      a.day_of_week - b.day_of_week || a.start_time.localeCompare(b.start_time),
    );
    return DAYS.map(day => ({
      ...day,
      slots: ordered.filter(slot => slot.day_of_week === day.number),
    }));
  }, [slots]);

  return (
    <StudentPortalPage
      title="My Lecture Schedule"
      description="View the scheduled subjects, batches, teachers, and times for your active enrollments."
    >
      {() => (
        <div className="space-y-5">
          {error && <p role="alert" className="rounded-lg bg-danger/10 p-3 text-sm text-danger">{error}</p>}
          {loading ? (
            <div className="card p-5 text-sm text-default-500">Loading your weekly lecture schedule...</div>
          ) : error ? null : slots.length === 0 ? (
            <section className="card p-6 text-center">
              <CalendarDays className="mx-auto size-9 text-default-300" />
              <h2 className="mt-3 font-semibold text-default-900">No lecture schedule available</h2>
              <p className="mt-1 text-sm text-default-500">
                Your active batch and subject lecture times will appear here when the timetable is assigned.
              </p>
            </section>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {slotsByDay.map(day => (
                <section key={day.number} className="card overflow-hidden">
                  <h2 className="flex items-center gap-2 border-b border-default-200 bg-default-50 px-4 py-3 text-sm font-semibold text-default-900">
                    <CalendarDays className="size-4 text-primary" />
                    {day.name}
                  </h2>
                  {day.slots.length ? (
                    <div className="space-y-3 p-4">
                      {day.slots.map(slot => (
                        <article key={slot.id} className="rounded-lg border border-default-200 p-3">
                          {slot.class_date && (
                            <p className="mb-1 text-[11px] font-semibold text-primary">
                              One-time class · {new Date(`${slot.class_date.slice(0, 10)}T00:00:00`).toLocaleDateString()}
                            </p>
                          )}
                          <p className="flex items-center gap-2 text-sm font-semibold text-default-900">
                            <Clock3 className="size-4 shrink-0 text-primary" />
                            {formatTime(slot.start_time)}–{formatTime(slot.end_time)}
                          </p>
                          <p className="mt-2 flex items-center gap-2 text-sm font-medium text-default-800">
                            <BookOpen className="size-4 shrink-0 text-default-400" />
                            {slot.subject_name}{slot.subject_code ? ` (${slot.subject_code})` : ''}
                          </p>
                          <p className="mt-1 text-xs text-default-600">
                            {slot.course_name || 'Course'} · {slot.batch_name}
                          </p>
                          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-default-500">
                            {slot.teacher_name && (
                              <span className="inline-flex items-center gap-1">
                                <UserRound className="size-3.5" />{slot.teacher_name}
                              </span>
                            )}
                            {slot.room_no && (
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="size-3.5" />{slot.room_no}
                              </span>
                            )}
                          </div>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <p className="p-4 text-xs text-default-400">No lectures scheduled.</p>
                  )}
                </section>
              ))}
            </div>
          )}
        </div>
      )}
    </StudentPortalPage>
  );
};

export default StudentTimetable;
