import { SearchableSelect } from '@/components/SearchableSelect';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { LuTrash2 } from 'react-icons/lu';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import interactionPlugin from '@fullcalendar/interaction';
import listPlugin from '@fullcalendar/list';
import timeGridPlugin from '@fullcalendar/timegrid';
import { usePermissions } from '@/utils/permissions';
import {
  createHoliday,
  deleteHoliday,
  getSystemSettings,
  type HolidayRecord,
} from '@/services/systemSettingsService';
import { showError, showSuccess } from '@/utils/swal';

const holidayTypes: HolidayRecord['holiday_type'][] = ['public', 'academic', 'festival', 'exam_break', 'other'];

const formatDate = (date: string) =>
  new Date(`${date.slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN');

const getExclusiveEndDate = (date: string) => {
  const [year, month, day] = date.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
};

const HoliyDays = () => {
  const { can, isFullAdmin } = usePermissions();
  const canAddHoliday = isFullAdmin && can('settings', 'can_add');
  const canDeleteHoliday = isFullAdmin && can('settings', 'can_delete');
  const [holidays, setHolidays] = useState<HolidayRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [title, setTitle] = useState('');
  const [holidayDate, setHolidayDate] = useState(new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState('');
  const [holidayType, setHolidayType] = useState<HolidayRecord['holiday_type']>('academic');
  const [appliesTo, setAppliesTo] = useState<HolidayRecord['applies_to']>('all');
  const [description, setDescription] = useState('');

  const loadHolidays = useCallback(async () => {
    setLoading(true);
    try {
      const settings = await getSystemSettings();
      setHolidays(settings.holidays);
    } catch (error) {
      void showError('Load Failed', error instanceof Error ? error.message : 'Unable to load holidays.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHolidays();
  }, [loadHolidays]);

  const handleAddHoliday = async (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim()) {
      void showError('Holiday name required', 'Enter a holiday name before saving.');
      return;
    }
    if (endDate && endDate < holidayDate) {
      void showError('Invalid dates', 'The end date cannot be before the holiday start date.');
      return;
    }
    setIsSaving(true);
    try {
      const created = await createHoliday({
        title: title.trim(),
        holiday_date: holidayDate,
        end_date: endDate || null,
        holiday_type: holidayType,
        applies_to: appliesTo,
        description: description.trim(),
      });
      setHolidays((current) => [...current, created].sort((a, b) => a.holiday_date.localeCompare(b.holiday_date)));
      setTitle('');
      setHolidayDate(new Date().toISOString().slice(0, 10));
      setEndDate('');
      setDescription('');
      void showSuccess('Holiday added', 'The holiday is now visible in applicable leave calendars.');
    } catch (error) {
      void showError('Save Failed', error instanceof Error ? error.message : 'Unable to add holiday.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteHoliday = async (holiday: HolidayRecord) => {
    if (!window.confirm(`Remove "${holiday.title}" from the institute calendar?`)) return;
    try {
      await deleteHoliday(holiday.id);
      setHolidays((current) => current.filter((entry) => entry.id !== holiday.id));
      void showSuccess('Holiday removed', 'The holiday was removed from calendars.');
    } catch (error) {
      void showError('Delete Failed', error instanceof Error ? error.message : 'Unable to remove holiday.');
    }
  };

  const calendarEvents = holidays.map((holiday) => ({
    id: holiday.id,
    title: holiday.title,
    start: holiday.holiday_date.slice(0, 10),
    end: getExclusiveEndDate(holiday.end_date || holiday.holiday_date),
    allDay: true,
    backgroundColor: '#3b82f6',
    borderColor: '#3b82f6',
    extendedProps: {
      description: [holiday.holiday_type.replace(/_/g, ' '), holiday.applies_to, holiday.description]
        .filter(Boolean)
        .join(' · '),
    },
  }));

  return (
    <div className="space-y-5">
      {canAddHoliday && (
        <form onSubmit={(event) => void handleAddHoliday(event)} className="card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-sm text-default-600">
            Holiday name
            <input className="form-input mt-1 w-full" value={title} onChange={(event) => setTitle(event.target.value)} required maxLength={200} />
          </label>
          <label className="text-sm text-default-600">
            Start date
            <input className="form-input mt-1 w-full" type="date" value={holidayDate} onChange={(event) => setHolidayDate(event.target.value)} required />
          </label>
          <label className="text-sm text-default-600">
            End date (optional)
            <input className="form-input mt-1 w-full" type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} min={holidayDate} />
          </label>
          <label className="text-sm text-default-600">
            Type
            <SearchableSelect className="form-input mt-1 w-full" value={holidayType} onChange={(event) => setHolidayType(event.target.value as HolidayRecord['holiday_type'])}>
              {holidayTypes.map((type) => <option key={type} value={type}>{type.replace(/_/g, ' ')}</option>)}
            </SearchableSelect>
          </label>
          <label className="text-sm text-default-600">
            Applies to
            <SearchableSelect className="form-input mt-1 w-full" value={appliesTo} onChange={(event) => setAppliesTo(event.target.value as HolidayRecord['applies_to'])}>
              <option value="all">Everyone</option>
              <option value="students">Students</option>
              <option value="staff">Staff</option>
            </SearchableSelect>
          </label>
          <label className="text-sm text-default-600 sm:col-span-2">
            Description (optional)
            <input className="form-input mt-1 w-full" value={description} onChange={(event) => setDescription(event.target.value)} maxLength={500} />
          </label>
          <div className="flex items-end">
            <button type="submit" className="btn bg-primary text-white" disabled={isSaving}>
              {isSaving ? 'Saving...' : 'Add Holiday'}
            </button>
          </div>
        </form>
      )}

      <section className="card p-4">
        <div className="mb-4">
          <h2 className="font-semibold">Holiday Calendar</h2>
          <p className="text-sm text-default-500">Saved holidays appear on their dates. Use the calendar controls to switch month, week, day, or list view.</p>
        </div>
        <FullCalendar
          plugins={[dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin]}
          initialView="dayGridMonth"
          headerToolbar={{
            left: 'prev,next today',
            center: 'title',
            right: 'dayGridMonth,timeGridWeek,timeGridDay,listMonth',
          }}
          buttonText={{ today: 'Today', month: 'Month', week: 'Week', day: 'Day', list: 'List' }}
          events={calendarEvents}
          height="auto"
          dayMaxEvents
          eventDidMount={(info) => {
            info.el.title = info.event.extendedProps.description || info.event.title;
          }}
        />
        {!loading && holidays.length === 0 && (
          <p className="mt-3 text-center text-sm text-default-500">No holidays are saved for the calendar yet.</p>
        )}
      </section>

      <div className="card overflow-hidden">
        <div className="card-header">
          <h2 className="font-semibold">Institute Holidays</h2>
        </div>
        {loading ? (
          <p className="p-6 text-center text-sm text-default-500">Loading holidays...</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-start text-sm">
              <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                <tr>
                  <th className="px-3.5 py-3 text-start">Day</th>
                  <th className="px-3.5 py-3 text-start">Date</th>
                  <th className="px-3.5 py-3 text-start">Holiday Name</th>
                  <th className="px-3.5 py-3 text-start">Type</th>
                  <th className="px-3.5 py-3 text-start">Applies To</th>
                  {canDeleteHoliday && <th className="px-3.5 py-3 text-end">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-default-100 text-sm text-default-800">
                {holidays.length === 0 ? (
                  <tr>
                    <td colSpan={canDeleteHoliday ? 6 : 5} className="px-3.5 py-8 text-center text-sm text-default-500">
                      No saved holidays yet. Add one above to show it in the calendar.
                    </td>
                  </tr>
                ) : holidays.map((holiday) => (
                  <tr key={holiday.id} className="text-sm text-default-800">
                    <td className="px-3.5 py-3">{new Date(`${holiday.holiday_date.slice(0, 10)}T00:00:00`).toLocaleDateString('en-US', { weekday: 'long' })}</td>
                    <td className="px-3.5 py-3">
                      {formatDate(holiday.holiday_date)}
                      {holiday.end_date && holiday.end_date.slice(0, 10) !== holiday.holiday_date.slice(0, 10)
                        ? ` - ${formatDate(holiday.end_date)}`
                        : ''}
                    </td>
                    <td className="px-3.5 py-3 font-medium">{holiday.title}</td>
                    <td className="px-3.5 py-3 capitalize">{holiday.holiday_type.replace(/_/g, ' ')}</td>
                    <td className="px-3.5 py-3 capitalize">{holiday.applies_to}</td>
                    {canDeleteHoliday && (
                      <td className="px-3.5 py-3 text-end">
                        <button type="button" onClick={() => void handleDeleteHoliday(holiday)} className="inline-flex size-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-40" aria-label={`Delete ${holiday.title}`}>
                                  <LuTrash2 className="size-4" />
                                </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default HoliyDays;
