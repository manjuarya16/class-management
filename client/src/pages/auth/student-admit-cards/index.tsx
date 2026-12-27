import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, Clock3, FileText, Printer } from 'lucide-react';
import StudentPortalPage from '@/pages/auth/student-portal/StudentPortalPage';
import { getStudentAdmitCards } from '@/store/studentStore';
import type { StudentAdmitCard } from '@/interfaces/studentInterface';

const formatDate = (value: string | null) => {
  if (!value) return 'Date not set';
  const date = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' }).format(date);
};

const formatTime = (value: string | null) => value ? value.slice(0, 5) : 'Time not set';

const StudentAdmitCards = () => {
  const [cards, setCards] = useState<StudentAdmitCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    getStudentAdmitCards()
      .then(data => {
        if (active) setCards(data);
      })
      .catch(reason => {
        if (active) setError(reason instanceof Error ? reason.message : 'Unable to load admit cards.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <StudentPortalPage
      title="Admit Cards"
      description="View and print admit cards issued for your examinations."
    >
      {() => (
        <div className="space-y-4">
          {loading ? (
            <div className="card p-5 text-sm text-default-500">Loading admit cards...</div>
          ) : error ? (
            <div className="card p-5 text-sm text-red-600" role="alert">{error}</div>
          ) : cards.length === 0 ? (
            <div className="card p-8 text-center">
              <FileText className="mx-auto size-9 text-default-300" />
              <h2 className="mt-3 font-semibold text-default-900">No admit cards available</h2>
              <p className="mt-1 text-sm text-default-500">
                Admit cards will appear here after your institute issues them.
              </p>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {cards.map(card => (
                <article key={card.exam_id} className="card overflow-hidden border-t-4 border-t-primary">
                  <div className="space-y-4 p-5">
                    <div>
                      <p className="text-xs font-medium uppercase tracking-wide text-default-500">
                        {card.exam_category_name || 'Examination'}
                        {card.academic_year ? ` · ${card.academic_year}` : ''}
                      </p>
                      <h2 className="mt-1 font-semibold text-default-900">{card.title}</h2>
                      <p className="mt-1 text-sm text-default-500">
                        {[card.course_name, card.batch_name].filter(Boolean).join(' · ') || 'Course details'}
                      </p>
                    </div>
                    <div className="space-y-2 text-sm text-default-600">
                      <p className="flex items-center gap-2">
                        <CalendarDays className="size-4 text-primary" />
                        {formatDate(card.exam_date)}
                      </p>
                      <p className="flex items-center gap-2">
                        <Clock3 className="size-4 text-primary" />
                        {formatTime(card.start_time)} – {formatTime(card.end_time)}
                      </p>
                    </div>
                    <Link
                      to={`/exam-admit-card/${encodeURIComponent(card.token)}`}
                      className="btn inline-flex w-full items-center justify-center gap-2 bg-primary text-white"
                    >
                      <Printer className="size-4" />
                      Download / Print Admit Card
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}
    </StudentPortalPage>
  );
};

export default StudentAdmitCards;
