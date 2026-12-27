import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import axios from 'axios';
import { LuCalendarClock, LuCalendarDays, LuPlus, LuX } from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import { SearchableSelect } from '@/components/SearchableSelect';
import { type Batch } from '@/interfaces/batchInterface';
import { useBatchStore } from '@/store';
const getBatches = (filters?: Parameters<ReturnType<typeof useBatchStore.getState>['fetchBatches']>[0]) => useBatchStore.getState().fetchBatches(filters);
import { type Classroom } from '@/interfaces/classroomInterface';
import { useClassroomStore } from '@/store';
const getClassrooms = () => useClassroomStore.getState().fetchClassrooms();
import { type Course, type Subject } from '@/interfaces/courseInterface';
import { useCourseStore } from '@/store';
const getCourses = (params?: { for_admission?: boolean; active_only?: boolean }) => useCourseStore.getState().fetchCourses(params);
const getSubjects = (params?: { active_only?: boolean }) => useCourseStore.getState().fetchSubjects(params);
import { cancelTimetableSlot, createTimetableSlot, extendTimetableSlot, getAvailableSubstituteTeachers, getStaffList, getTimetableOccurrences, getTimetableSlots, assignTimetableSubstitute } from '@/store/staffStore';
import type { AvailableSubstituteTeacher, StaffProfileItem, TimetableOccurrenceItem, TimetableSlotItem } from '@/interfaces/staffInterface';
import { usePermissions } from '@/utils/permissions';
import { showConfirm, showError, showSuccess } from '@/utils/swal';

const DAYS = [
  { value: 1, label: 'Monday' },
  { value: 2, label: 'Tuesday' },
  { value: 3, label: 'Wednesday' },
  { value: 4, label: 'Thursday' },
  { value: 5, label: 'Friday' },
  { value: 6, label: 'Saturday' },
  { value: 7, label: 'Sunday' },
];

const getLocalDateValue = (): string => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

const getNextDateValue = (dateValue: string): string => {
  const date = new Date(`${dateValue.slice(0, 10)}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
};

const addDaysToDateValue = (dateValue: string, days: number): string => {
  const date = new Date(`${dateValue.slice(0, 10)}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

const formatOccurrenceDate = (dateValue: string): string =>
  new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' })
    .format(new Date(`${dateValue.slice(0, 10)}T00:00:00.000Z`));

const getIsoWeekday = (dateValue: string): number => {
  const [year, month, day] = dateValue.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay() || 7;
};

const getTeacherFilterValue = (slot: TimetableSlotItem): string =>
  slot.staff_id || slot.teacher_user_id || slot.teacher_name || '__unassigned__';

const TimetableManagementPage = () => {
  const { canAny } = usePermissions();
  const canSchedule = canAny([
    ['timetable', 'can_add'],
    ['users_roles', 'can_add'],
    ['users_roles', 'can_edit'],
    ['batches', 'can_edit'],
  ]);
  const canEditSchedule = canAny([
    ['timetable', 'can_edit'],
    ['users_roles', 'can_delete'],
    ['users_roles', 'can_edit'],
    ['batches', 'can_edit'],
  ]);

  const [slots, setSlots] = useState<TimetableSlotItem[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [staffList, setStaffList] = useState<StaffProfileItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [slotBatchId, setSlotBatchId] = useState('');
  const [slotSubjectId, setSlotSubjectId] = useState('');
  const [slotStaffId, setSlotStaffId] = useState('');
  const [slotScheduleType, setSlotScheduleType] = useState<'weekly' | 'date_wise'>('weekly');
  const [slotDate, setSlotDate] = useState(getLocalDateValue);
  const [slotFromDate, setSlotFromDate] = useState(getLocalDateValue);
  const [slotToDate, setSlotToDate] = useState('');
  const [slotWeekdays, setSlotWeekdays] = useState<number[]>([]);
  const [slotStart, setSlotStart] = useState('09:00');
  const [slotEnd, setSlotEnd] = useState('10:00');
  const [slotRoom, setSlotRoom] = useState('');
  const [slotClassroomId, setSlotClassroomId] = useState('');
  const [slotType, setSlotType] = useState('lecture');
  const [isSavingSlot, setIsSavingSlot] = useState(false);
  const [filterCourseId, setFilterCourseId] = useState('');
  const [filterBatchId, setFilterBatchId] = useState('');
  const [filterSubjectId, setFilterSubjectId] = useState('');
  const [filterTeacherId, setFilterTeacherId] = useState('');
  const [filterScheduleType, setFilterScheduleType] = useState('');
  const [extendingSlotId, setExtendingSlotId] = useState('');
  const [extensionDate, setExtensionDate] = useState('');
  const [viewingSlot, setViewingSlot] = useState<TimetableSlotItem | null>(null);
  const [occurrences, setOccurrences] = useState<TimetableOccurrenceItem[]>([]);
  const [occurrenceFromDate, setOccurrenceFromDate] = useState(getLocalDateValue);
  const [occurrenceThroughDate, setOccurrenceThroughDate] = useState(
    () => addDaysToDateValue(getLocalDateValue(), 89),
  );
  const [isLoadingOccurrences, setIsLoadingOccurrences] = useState(false);
  const [occurrenceError, setOccurrenceError] = useState('');
  const [occurrenceRefreshKey, setOccurrenceRefreshKey] = useState(0);
  const [substituteOccurrence, setSubstituteOccurrence] = useState<TimetableOccurrenceItem | null>(null);
  const [substituteCandidates, setSubstituteCandidates] = useState<AvailableSubstituteTeacher[]>([]);
  const [selectedSubstituteId, setSelectedSubstituteId] = useState('');
  const [substituteReason, setSubstituteReason] = useState('');
  const [isLoadingSubstituteCandidates, setIsLoadingSubstituteCandidates] = useState(false);
  const [isAssigningSubstitute, setIsAssigningSubstitute] = useState(false);
  const [substituteError, setSubstituteError] = useState('');

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [slotList, batchList, classroomList, courseList, subjectList, teachingStaff] = await Promise.all([
        getTimetableSlots(),
        getBatches(),
        getClassrooms(),
        getCourses({ active_only: true }),
        getSubjects(),
        getStaffList({ staff_type: 'teaching' }),
      ]);
      setSlots(slotList);
      setBatches(batchList);
      setClassrooms(classroomList);
      setCourses(courseList);
      setSubjects(subjectList);
      setStaffList(teachingStaff);
    } catch (error) {
      showError('Load Failed', error instanceof Error ? error.message : 'Unable to load timetable data');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const viewingSlotId = viewingSlot?.id || '';

  useEffect(() => {
    if (!viewingSlotId) return undefined;
    let active = true;
    setIsLoadingOccurrences(true);
    setOccurrenceError('');
    getTimetableOccurrences({
      rule_id: viewingSlotId,
      from_date: occurrenceFromDate,
      through_date: occurrenceThroughDate,
    })
      .then((items) => {
        if (active) setOccurrences(items);
      })
      .catch((error: unknown) => {
        if (!active) return;
        const message = axios.isAxiosError<{ message?: string }>(error)
          ? error.response?.data?.message || error.message
          : error instanceof Error
            ? error.message
            : 'Unable to load timetable dates.';
        setOccurrenceError(message);
      })
      .finally(() => {
        if (active) setIsLoadingOccurrences(false);
      });
    return () => {
      active = false;
    };
  }, [occurrenceFromDate, occurrenceRefreshKey, occurrenceThroughDate, viewingSlotId]);

  const teachingStaff = useMemo(
    () => staffList.filter((staff) => staff.staff_type === 'teaching'),
    [staffList],
  );

  const availableBatches = useMemo(
    () => batches.filter((batch) => !['cancelled', 'completed'].includes(String(batch.status || '').toLowerCase())),
    [batches],
  );

  const availableClassrooms = useMemo(() => {
    const batch = availableBatches.find((item) => item.id === slotBatchId);
    if (!batch) return [];
    return classrooms.filter((classroom) => (
      classroom.is_active && (classroom.branch_id ?? null) === (batch.branch_id ?? null)
    ));
  }, [availableBatches, classrooms, slotBatchId]);

  const availableSubjects = useMemo(() => {
    const batch = availableBatches.find((item) => item.id === slotBatchId);
    if (!batch) return [];

    const course = courses.find((item) => item.id === batch.course_id);
    if (!course) return [];

    const batchSubjectIds = new Set(batch.subject_ids || []);
    const courseSubjectIds = new Set((course.subjects || []).map((subject) => subject.id));
    return subjects.filter((subject) =>
      courseSubjectIds.has(subject.id)
      && (batchSubjectIds.size === 0 || batchSubjectIds.has(subject.id)),
    );
  }, [availableBatches, courses, slotBatchId, subjects]);

  const availableTeachers = useMemo(() => {
    const batch = availableBatches.find((item) => item.id === slotBatchId);
    if (!batch || !slotSubjectId) return [];
    return teachingStaff.filter((teacher) => (
      (teacher.batch_ids.includes(batch.id) || Boolean(teacher.user_id && batch.teacher_id === teacher.user_id))
      && (teacher.course_ids.length === 0 || teacher.course_ids.includes(batch.course_id))
      && (teacher.subject_ids.length === 0 || teacher.subject_ids.includes(slotSubjectId))
    ));
  }, [availableBatches, slotBatchId, slotSubjectId, teachingStaff]);

  const filterCourseOptions = useMemo(() => {
    const options = new Map<string, string>();
    const courseNames = new Map(courses.map((course) => [course.id, course.name]));
    slots.forEach((slot) => {
      const value = slot.course_id || slot.course_name || '';
      if (value) {
        options.set(value, slot.course_name || courseNames.get(slot.course_id || '') || 'Course');
      }
    });
    return Array.from(options, ([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [courses, slots]);

  const filterBatchOptions = useMemo(() => {
    const options = new Map<string, string>();
    slots
      .filter((slot) => !filterCourseId || (slot.course_id || slot.course_name) === filterCourseId)
      .forEach((slot) => {
        const label = `${slot.batch_name || 'Batch'}${slot.batch_code ? ` (${slot.batch_code})` : ''}`;
        options.set(slot.batch_id, label);
      });
    return Array.from(options, ([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [filterCourseId, slots]);

  const filterSubjectOptions = useMemo(() => {
    const options = new Map<string, string>();
    slots
      .filter((slot) =>
        (!filterCourseId || (slot.course_id || slot.course_name) === filterCourseId)
        && (!filterBatchId || slot.batch_id === filterBatchId),
      )
      .forEach((slot) => {
        const value = slot.subject_id || slot.subject_name || '';
        if (value && slot.subject_name) options.set(value, slot.subject_name);
      });
    return Array.from(options, ([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [filterBatchId, filterCourseId, slots]);

  const filterTeacherOptions = useMemo(() => {
    const options = new Map<string, string>();
    slots.forEach((slot) => {
      const value = getTeacherFilterValue(slot);
      options.set(value, slot.teacher_name || 'Unassigned');
    });
    return Array.from(options, ([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [slots]);

  const filteredSlots = useMemo(
    () => slots.filter((slot) => (
      (!filterCourseId || (slot.course_id || slot.course_name) === filterCourseId)
      && (!filterBatchId || slot.batch_id === filterBatchId)
      && (!filterSubjectId || (slot.subject_id || slot.subject_name) === filterSubjectId)
      && (!filterTeacherId || getTeacherFilterValue(slot) === filterTeacherId)
      && (!filterScheduleType || (slot.class_date ? 'date_wise' : 'weekly') === filterScheduleType)
    )),
    [filterBatchId, filterCourseId, filterScheduleType, filterSubjectId, filterTeacherId, slots],
  );

  const clearFilters = () => {
    setFilterCourseId('');
    setFilterBatchId('');
    setFilterSubjectId('');
    setFilterTeacherId('');
    setFilterScheduleType('');
  };

  const handleAddSlot = async (event: FormEvent) => {
    event.preventDefault();
    const batch = availableBatches.find((item) => item.id === slotBatchId);
    if (!batch) {
      showError('Batch Required', 'Select a batch before choosing its subject and teacher.');
      return;
    }
    if (!slotSubjectId || !availableSubjects.some((subject) => subject.id === slotSubjectId)) {
      showError('Subject Required', 'Select a subject assigned to the selected batch.');
      return;
    }
    if (!slotStaffId || !availableTeachers.some((teacher) => teacher.id === slotStaffId)) {
      showError('Teacher Required', 'Select a teacher assigned to the selected batch and subject.');
      return;
    }
    if (!slotStart || !slotEnd || slotEnd <= slotStart) {
      showError('Invalid Class Time', 'End time must be after start time.');
      return;
    }
    if (
      slotScheduleType === 'weekly'
      && (slotWeekdays.length === 0 || !slotFromDate || !slotToDate || slotFromDate > slotToDate)
    ) {
      showError('Schedule Dates Required', 'Select one or more weekdays and a valid from/to date range.');
      return;
    }
    if (slotScheduleType === 'date_wise' && !slotDate) {
      showError('Class Date Required', 'Select the date for this date-wise class.');
      return;
    }
    if (slotRoom.trim().length > 80) {
      showError('Room Name Too Long', 'Room names are limited to 80 characters.');
      return;
    }

    const staffMember = teachingStaff.find((item) => item.id === slotStaffId);
    const weekdayCount = slotScheduleType === 'weekly' ? slotWeekdays.length : 1;
    setIsSavingSlot(true);
    try {
      await createTimetableSlot({
        batch_id: slotBatchId,
        course_id: batch?.course_id || null,
        branch_id: batch?.branch_id || null,
        subject_id: slotSubjectId || null,
        staff_id: slotStaffId || null,
        teacher_user_id: staffMember?.user_id || batch?.teacher_id || null,
        schedule_type: slotScheduleType,
        class_date: slotScheduleType === 'date_wise' ? slotDate : null,
        effective_from: slotScheduleType === 'weekly' ? slotFromDate : null,
        effective_to: slotScheduleType === 'weekly' ? slotToDate : null,
        day_of_weeks: slotScheduleType === 'weekly' ? slotWeekdays : undefined,
        day_of_week: slotScheduleType === 'date_wise' ? getIsoWeekday(slotDate) : undefined,
        start_time: slotStart,
        end_time: slotEnd,
        room_no: slotRoom.trim(),
        slot_type: slotType,
      });
      showSuccess(
        'Timetable Scheduled',
        `${weekdayCount} ${weekdayCount === 1 ? 'weekday entry has' : 'weekday entries have'} been scheduled.`,
      );
      setSlotStaffId('');
      setSlotBatchId('');
      setSlotSubjectId('');
      setSlotScheduleType('weekly');
      const resetDate = getLocalDateValue();
      setSlotDate(resetDate);
      setSlotFromDate(resetDate);
      setSlotToDate('');
      setSlotWeekdays([]);
      setSlotStart('09:00');
      setSlotEnd('10:00');
      setSlotRoom('');
      setSlotClassroomId('');
      setSlotType('lecture');
      await loadData();
    } catch (error) {
      const message = axios.isAxiosError<{ message?: string }>(error)
        ? error.response?.data?.message || error.message
        : error instanceof Error
          ? error.message
          : 'Unable to add slot';
      showError('Could Not Schedule', message);
    } finally {
      setIsSavingSlot(false);
    }
  };

  const handleCancelSlot = async (slotId: string) => {
    try {
      await cancelTimetableSlot(slotId);
      showSuccess('Timetable Cancelled', 'This weekday timetable entry has been cancelled.');
      await loadData();
    } catch (error) {
      showError('Cancellation Failed', error instanceof Error ? error.message : 'Unable to cancel timetable');
    }
  };

  const confirmCancelSlot = async (slot: TimetableSlotItem) => {
    const confirmed = await showConfirm(
      'Cancel this weekday timetable?',
      'This cancels only this weekday entry. Other weekdays in the schedule will remain active.',
      'Yes, cancel it',
    );
    if (confirmed) await handleCancelSlot(slot.id);
  };

  const handleExtendSlot = async (slot: TimetableSlotItem) => {
    if (!extensionDate || !slot.effective_to || extensionDate <= slot.effective_to.slice(0, 10)) {
      showError('Invalid Extension Date', 'Choose an end date later than the current timetable end date.');
      return;
    }
    try {
      await extendTimetableSlot(slot.id, extensionDate);
      showSuccess('Timetable Extended', `This weekday timetable now ends on ${extensionDate}.`);
      setExtendingSlotId('');
      setExtensionDate('');
      await loadData();
    } catch (error) {
      showError('Extension Failed', error instanceof Error ? error.message : 'Unable to extend timetable');
    }
  };

  const openDatesView = (slot: TimetableSlotItem) => {
    setOccurrences([]);
    setOccurrenceFromDate(getLocalDateValue());
    setOccurrenceThroughDate(addDaysToDateValue(getLocalDateValue(), 89));
    setViewingSlot(slot);
  };

  const openSubstituteDialog = async (occurrence: TimetableOccurrenceItem) => {
    setSubstituteOccurrence(occurrence);
    setSubstituteCandidates([]);
    setSelectedSubstituteId('');
    setSubstituteReason('');
    setSubstituteError('');
    setIsLoadingSubstituteCandidates(true);
    try {
      const candidates = await getAvailableSubstituteTeachers(occurrence.id);
      setSubstituteCandidates(candidates);
      const requestedCandidate = candidates.find(
        (candidate) => candidate.teacher_id === occurrence.substitute_teacher_id && candidate.available,
      );
      setSelectedSubstituteId(
        requestedCandidate?.teacher_id || candidates.find((candidate) => candidate.available)?.teacher_id || '',
      );
    } catch (error) {
      const message = axios.isAxiosError<{ message?: string }>(error)
        ? error.response?.data?.message || error.message
        : error instanceof Error
          ? error.message
          : 'Unable to load available teachers.';
      setSubstituteError(message);
    } finally {
      setIsLoadingSubstituteCandidates(false);
    }
  };

  const assignSubstituteTeacher = async () => {
    if (!substituteOccurrence || !selectedSubstituteId || !substituteReason.trim()) return;
    setIsAssigningSubstitute(true);
    setSubstituteError('');
    try {
      await assignTimetableSubstitute(substituteOccurrence.id, {
        substitute_teacher_id: selectedSubstituteId,
        reason: substituteReason.trim(),
      });
      setSubstituteOccurrence(null);
      setOccurrenceRefreshKey((current) => current + 1);
      showSuccess('Substitute Assigned', 'The timetable has been updated.');
    } catch (error) {
      const message = axios.isAxiosError<{ message?: string }>(error)
        ? error.response?.data?.message || error.message
        : error instanceof Error
          ? error.message
          : 'Unable to assign a substitute.';
      setSubstituteError(message);
    } finally {
      setIsAssigningSubstitute(false);
    }
  };

  return (
    <>
      <PageMeta title="Timetable & Class Schedule | Academics" />
      <main className="space-y-6">
        <div className="flex items-start gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-primary">
            <LuCalendarClock className="size-5" />
          </span>
        </div>

        {canSchedule && (
          <form onSubmit={handleAddSlot} className="space-y-4 rounded-xl border border-default-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-bold text-default-900">Schedule Class / Lecture Slot</h2>
            <p className="text-xs text-default-500">
              Weekly schedules repeat on selected weekdays between the chosen dates. Each weekday can be cancelled or extended separately.
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="block text-xs font-semibold text-default-700">Batch *</label>
                <SearchableSelect
                  value={slotBatchId}
                  onChange={(event) => {
                    const nextBatchId = event.target.value;
                    const currentBranchId = availableBatches.find((batch) => batch.id === slotBatchId)?.branch_id ?? null;
                    const nextBranchId = availableBatches.find((batch) => batch.id === nextBatchId)?.branch_id ?? null;
                    if (currentBranchId !== nextBranchId) {
                      setSlotRoom('');
                      setSlotClassroomId('');
                    }
                    setSlotBatchId(nextBatchId);
                    setSlotSubjectId('');
                    setSlotStaffId('');
                  }}
                  aria-label="Batch, required"
                  className="form-input mt-1 w-full"
                >
                  <option value="">Select Batch</option>
                  {availableBatches.map((batch) => (
                    <option key={batch.id} value={batch.id}>
                      {batch.name} ({batch.course_name || 'Course'})
                    </option>
                  ))}
                </SearchableSelect>
              </div>
              <div>
                <label className="block text-xs font-semibold text-default-700">Subject *</label>
                <SearchableSelect
                  value={slotSubjectId}
                  onChange={(event) => {
                    setSlotSubjectId(event.target.value);
                    setSlotStaffId('');
                  }}
                  disabled={!slotBatchId}
                  aria-label="Subject, required"
                  aria-required="true"
                  className="form-input mt-1 w-full"
                >
                  <option value="">
                    {!slotBatchId
                      ? 'Select batch first'
                      : availableSubjects.length > 0
                        ? 'Select Subject'
                        : 'No subjects assigned to this batch'}
                  </option>
                  {availableSubjects.map((subject) => (
                    <option key={subject.id} value={subject.id}>
                      {subject.name} ({subject.code})
                    </option>
                  ))}
                </SearchableSelect>
              </div>
              <div>
                <label className="block text-xs font-semibold text-default-700">Teacher *</label>
                <SearchableSelect
                  value={slotStaffId}
                  onChange={(event) => setSlotStaffId(event.target.value)}
                  disabled={!slotSubjectId}
                  aria-label="Teacher, required"
                  aria-required="true"
                  className="form-input mt-1 w-full"
                >
                  <option value="">
                    {!slotSubjectId
                      ? 'Select batch and subject first'
                      : availableTeachers.length > 0
                        ? 'Assign Teacher'
                        : 'No teacher assigned to this subject'}
                  </option>
                  {availableTeachers.map((teacher) => (
                    <option key={teacher.id} value={teacher.id}>
                      {teacher.full_name} ({teacher.employee_id})
                    </option>
                  ))}
                </SearchableSelect>
              </div>
              <div>
                <label className="block text-xs font-semibold text-default-700">Schedule Type *</label>
                <SearchableSelect
                  value={slotScheduleType}
                  onChange={(event) => setSlotScheduleType(
                    event.target.value === 'weekly' ? 'weekly' : 'date_wise',
                  )}
                  className="form-input mt-1 w-full"
                >
                  <option value="weekly">Weekly</option>
                  <option value="date_wise">Date-wise</option>
                </SearchableSelect>
              </div>
              {slotScheduleType === 'weekly' ? (
                <>
                  <fieldset className="sm:col-span-2">
                    <legend className="text-xs font-semibold text-default-700">Weekdays *</legend>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {DAYS.map((day) => (
                        <button
                          key={day.value}
                          type="button"
                          aria-pressed={slotWeekdays.includes(day.value)}
                          onClick={() => setSlotWeekdays((current) => (
                            current.includes(day.value)
                              ? current.filter((value) => value !== day.value)
                              : [...current, day.value].sort((a, b) => a - b)
                          ))}
                          className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-1 ${
                            slotWeekdays.includes(day.value)
                              ? 'border-primary bg-primary text-white'
                              : 'border-default-300 bg-white text-default-700 hover:border-blue-300 hover:bg-blue-50'
                          }`}
                        >
                          {day.label}
                        </button>
                      ))}
                    </div>
                  </fieldset>
                  <div>
                    <label className="block text-xs font-semibold text-default-700">From Date *</label>
                    <input
                      type="date"
                      value={slotFromDate}
                      onChange={(event) => setSlotFromDate(event.target.value)}
                      required
                      className="form-input mt-1 w-full"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-default-700">To Date *</label>
                    <input
                      type="date"
                      value={slotToDate}
                      min={slotFromDate}
                      onChange={(event) => setSlotToDate(event.target.value)}
                      required
                      className="form-input mt-1 w-full"
                    />
                  </div>
                </>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-default-700">Class Date *</label>
                  <input
                    type="date"
                    value={slotDate}
                    onChange={(event) => setSlotDate(event.target.value)}
                    required
                    className="form-input mt-1 w-full"
                  />
                  <p className="mt-1 text-[11px] text-default-500">
                    {DAYS.find((day) => day.value === getIsoWeekday(slotDate))?.label || ''}
                  </p>
                </div>
              )}
              {substituteOccurrence && (
                <div
                  className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/60 p-3 sm:p-6"
                  role="presentation"
                  onMouseDown={(event) => {
                    if (event.target === event.currentTarget && !isAssigningSubstitute) setSubstituteOccurrence(null);
                  }}
                >
                  <section
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="assign-substitute-title"
                    className="w-full max-w-2xl overflow-hidden rounded-xl border border-default-200 bg-white shadow-2xl"
                  >
                    <header className="border-b border-default-200 px-5 py-4">
                      <h2 id="assign-substitute-title" className="text-base font-bold text-default-900">
                        Assign a substitute teacher
                      </h2>
                      <p className="mt-1 text-xs text-default-500">
                        {formatOccurrenceDate(substituteOccurrence.date)} · {substituteOccurrence.start_time}–{substituteOccurrence.end_time}
                        {' · '}{substituteOccurrence.batch_name} · {substituteOccurrence.subject_name || 'Subject'}
                      </p>
                    </header>
                    <div className="space-y-4 p-5">
                      <p className="rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-800">
                        The selected teacher will be assigned to this lecture immediately.
                      </p>
                      {substituteError && <p role="alert" className="text-sm text-rose-700">{substituteError}</p>}
                      <div>
                        <h3 className="mb-2 text-xs font-semibold text-default-800">Available teachers</h3>
                        {isLoadingSubstituteCandidates ? (
                          <p className="py-6 text-center text-xs text-default-500">Checking leave and timetable conflicts…</p>
                        ) : substituteCandidates.length === 0 ? (
                          <p className="py-6 text-center text-xs text-default-500">No active teachers are available for this lecture.</p>
                        ) : (
                          <div className="max-h-64 space-y-2 overflow-auto">
                            {substituteCandidates.map((candidate) => (
                              <label
                                key={candidate.teacher_id}
                                className={`flex gap-3 rounded-lg border p-3 ${
                                  candidate.available
                                    ? 'cursor-pointer border-default-200 hover:border-blue-300'
                                    : 'cursor-not-allowed border-rose-200 bg-rose-50/40 opacity-75'
                                }`}
                              >
                                <input
                                  type="radio"
                                  name="substitute-teacher"
                                  value={candidate.teacher_id}
                                  checked={selectedSubstituteId === candidate.teacher_id}
                                  disabled={!candidate.available}
                                  onChange={() => setSelectedSubstituteId(candidate.teacher_id)}
                                  className="mt-0.5 size-4"
                                />
                                <span className="min-w-0 flex-1">
                                  <span className="flex flex-wrap items-center gap-2 text-sm font-medium text-default-900">
                                    {candidate.full_name}
                                    {candidate.recommended && (
                                      <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                                        Subject match
                                      </span>
                                    )}
                                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                      candidate.available ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                                    }`}>
                                      {candidate.available ? 'Available' : 'Unavailable'}
                                    </span>
                                  </span>
                                  <span className="mt-0.5 block text-xs text-default-500">{candidate.employee_id}</span>
                                  {candidate.conflict_reasons.map((reason) => (
                                    <span key={reason} className="mt-1 block text-xs text-rose-700">{reason}</span>
                                  ))}
                                  {candidate.warning_reasons.map((reason) => (
                                    <span key={reason} className="mt-1 block text-xs text-amber-700">{reason}</span>
                                  ))}
                                </span>
                              </label>
                            ))}
                          </div>
                        )}
                      </div>
                      <label className="block text-xs font-semibold text-default-700">
                        Reason for substitution *
                        <textarea
                          required
                          maxLength={500}
                          rows={3}
                          value={substituteReason}
                          onChange={(event) => setSubstituteReason(event.target.value)}
                          placeholder="Explain why this lecture needs a substitute"
                          className="form-input mt-1 w-full"
                        />
                      </label>
                    </div>
                    <footer className="flex justify-end gap-2 border-t border-default-200 px-5 py-3">
                      <button
                        type="button"
                        disabled={isAssigningSubstitute}
                        onClick={() => setSubstituteOccurrence(null)}
                        className="rounded-lg border border-default-200 px-3 py-2 text-xs font-semibold text-default-700 hover:bg-default-50 disabled:opacity-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={isLoadingSubstituteCandidates || isAssigningSubstitute || !selectedSubstituteId || !substituteReason.trim()}
                        onClick={() => void assignSubstituteTeacher()}
                        className="rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-white hover:bg-primary/90 disabled:opacity-50"
                      >
                        {isAssigningSubstitute ? 'Assigning…' : 'Assign substitute'}
                      </button>
                    </footer>
                  </section>
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-default-700">Start Time *</label>
                <input
                  type="time"
                  value={slotStart}
                  onChange={(event) => setSlotStart(event.target.value)}
                  required
                  className="form-input mt-1 w-full"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-default-700">End Time *</label>
                <input
                  type="time"
                  value={slotEnd}
                  onChange={(event) => setSlotEnd(event.target.value)}
                  required
                  className="form-input mt-1 w-full"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-default-700">Classroom</label>
                <SearchableSelect
                  value={slotClassroomId}
                  onChange={(event) => {
                    const classroom = availableClassrooms.find((item) => item.id === event.target.value);
                    setSlotClassroomId(classroom?.id || '');
                    setSlotRoom(classroom ? `${classroom.name} - Room ${classroom.room_number}` : '');
                  }}
                  disabled={!slotBatchId}
                  aria-label="Classroom"
                  className="form-input mt-1 w-full"
                >
                  <option value="">
                    {!slotBatchId ? 'Select batch first' : 'Select classroom'}
                  </option>
                  {availableClassrooms.map((classroom) => (
                    <option key={classroom.id} value={classroom.id}>
                      {classroom.name} - Room {classroom.room_number}
                    </option>
                  ))}
                </SearchableSelect>
                {slotBatchId && availableClassrooms.length === 0 && (
                  <p className="mt-1 text-[11px] text-default-500">
                    No active classrooms are assigned to this batch&apos;s branch.
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-default-700">Session Type</label>
                <SearchableSelect
                  value={slotType}
                  onChange={(event) => setSlotType(event.target.value)}
                  className="form-input mt-1 w-full"
                >
                  <option value="lecture">Lecture</option>
                  <option value="lab">Practical / Lab</option>
                  <option value="tutorial">Tutorial</option>
                  <option value="doubt_session">Doubt Session</option>
                  <option value="exam">Test / Assessment</option>
                </SearchableSelect>
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={isSavingSlot}
                className="btn bg-primary text-white hover:bg-primary/90 disabled:opacity-50"
              >
                <LuPlus className="me-1.5 size-4" />
                {isSavingSlot ? 'Scheduling...' : 'Add Timetable Slot'}
              </button>
            </div>
          </form>
        )}

        <section className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-default-900">Filter Timetable</h2>
              <p className="mt-0.5 text-xs text-default-500">
                Showing {filteredSlots.length} of {slots.length} scheduled slots
              </p>
            </div>
            <button
              type="button"
              onClick={clearFilters}
              disabled={!filterCourseId && !filterBatchId && !filterSubjectId && !filterTeacherId && !filterScheduleType}
              className="text-xs font-semibold text-primary hover:text-blue-800 disabled:cursor-not-allowed disabled:text-default-400"
            >
              Clear filters
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <SearchableSelect
              value={filterCourseId}
              onChange={(event) => {
                setFilterCourseId(event.target.value);
                setFilterBatchId('');
                setFilterSubjectId('');
              }}
              aria-label="Filter by course"
              className="form-input w-full"
            >
              <option value="">All courses</option>
              {filterCourseOptions.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </SearchableSelect>
            <SearchableSelect
              value={filterBatchId}
              onChange={(event) => {
                setFilterBatchId(event.target.value);
                setFilterSubjectId('');
              }}
              aria-label="Filter by batch"
              className="form-input w-full"
            >
              <option value="">All batches</option>
              {filterBatchOptions.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </SearchableSelect>
            <SearchableSelect
              value={filterSubjectId}
              onChange={(event) => setFilterSubjectId(event.target.value)}
              aria-label="Filter by subject"
              className="form-input w-full"
            >
              <option value="">All subjects</option>
              {filterSubjectOptions.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </SearchableSelect>
            <SearchableSelect
              value={filterTeacherId}
              onChange={(event) => setFilterTeacherId(event.target.value)}
              aria-label="Filter by teacher"
              className="form-input w-full"
            >
              <option value="">All teachers</option>
              {filterTeacherOptions.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </SearchableSelect>
            <SearchableSelect
              value={filterScheduleType}
              onChange={(event) => setFilterScheduleType(event.target.value)}
              aria-label="Filter by schedule type"
              className="form-input w-full"
            >
              <option value="">All schedule types</option>
              <option value="weekly">Weekly</option>
              <option value="date_wise">Date-wise</option>
            </SearchableSelect>
          </div>
        </section>

        <div className="overflow-hidden rounded-xl border border-default-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-start text-sm">
              <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                <tr>
                  <th className="px-4 py-3">Weekday / Date Range</th>
                  <th className="px-4 py-3">Timing</th>
                  <th className="px-4 py-3">Batch &amp; Course</th>
                  <th className="px-4 py-3">Subject</th>
                  <th className="px-4 py-3">Teacher</th>
                  <th className="px-4 py-3">Room / Type</th>
                  <th className="px-4 py-3 text-end">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-default-100 text-sm text-default-800">
                {isLoading ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-12 text-center text-default-500">
                      Loading timetable...
                    </td>
                  </tr>
                ) : filteredSlots.map((slot) => (
                  <tr key={slot.id} className="hover:bg-default-50/70">
                    <td className="px-4 py-3 font-semibold text-default-800">
                      {slot.class_date
                        ? new Date(`${slot.class_date.slice(0, 10)}T00:00:00`).toLocaleDateString()
                        : `Weekly · ${DAYS.find((day) => day.value === Number(slot.day_of_week))?.label || `Day ${slot.day_of_week}`}`}
                      {slot.is_substitution_assignment && (
                        <div className="mt-1 text-[10px] font-semibold text-default-800">Substitute lecture</div>
                      )}
                      {!slot.class_date && (slot.effective_from || slot.effective_to) && (
                        <div className="mt-1 text-[10px] font-normal text-default-500">
                          {slot.effective_from ? new Date(`${slot.effective_from.slice(0, 10)}T00:00:00`).toLocaleDateString() : 'No start'}
                          {' – '}
                          {slot.effective_to ? new Date(`${slot.effective_to.slice(0, 10)}T00:00:00`).toLocaleDateString() : 'No end'}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 font-medium text-default-800">
                      {slot.start_time} – {slot.end_time}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-default-900">{slot.batch_name || 'Batch'}</div>
                      <div className="text-default-500">{slot.course_name || 'Course'}</div>
                    </td>
                    <td className="px-4 py-3 font-medium text-default-800">{slot.subject_name || '—'}</td>
                    <td className="px-4 py-3">
                      <span className="font-medium text-default-800">{slot.teacher_name || 'Unassigned'}</span>
                      {slot.is_substitution_assignment && (
                        <div className="mt-1 text-[10px] text-default-500">
                          Substitute for {slot.substitution_for_teacher_name || 'teacher'}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className="capitalize">{slot.slot_type.replace('_', ' ')}</span>
                      {slot.room_no ? ` • ${slot.room_no}` : ''}
                    </td>
                    <td className="px-4 py-3 text-end">
                      <div className="flex flex-col items-end gap-2">
                        <button
                          type="button"
                          onClick={() => openDatesView(
                            slot.is_substitution_assignment && slot.rule_id
                              ? { ...slot, id: slot.rule_id }
                              : slot,
                          )}
                          className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:text-blue-800"
                        >
                          <LuCalendarDays className="size-3.5" />
                          View dates
                        </button>
                        {canEditSchedule && !slot.is_substitution_assignment && (
                          <>
                          {!slot.class_date && slot.effective_to && (
                            extendingSlotId === slot.id ? (
                              <div className="flex flex-wrap items-center justify-end gap-1">
                                <input
                                  type="date"
                                  aria-label="New timetable end date"
                                  min={getNextDateValue(slot.effective_to)}
                                  value={extensionDate}
                                  onChange={(event) => setExtensionDate(event.target.value)}
                                  className="form-input w-36 px-2 py-1 text-[11px]"
                                />
                                <button
                                  type="button"
                                  onClick={() => void handleExtendSlot(slot)}
                                  className="rounded bg-primary px-2 py-1 text-[11px] font-semibold text-white hover:bg-primary/90"
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setExtendingSlotId('');
                                    setExtensionDate('');
                                  }}
                                  className="rounded border border-default-200 px-2 py-1 text-[11px] text-default-600 hover:bg-default-50"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setExtendingSlotId(slot.id);
                                  setExtensionDate(getNextDateValue(slot.effective_to || ''));
                                }}
                                className="text-xs font-medium text-primary hover:text-blue-800"
                              >
                                Extend
                              </button>
                            )
                          )}
                          <button
                            type="button"
                            onClick={() => void confirmCancelSlot(slot)}
                            className="text-xs font-medium text-rose-600 hover:text-rose-800"
                            title="Cancel this weekday timetable"
                          >
                            Cancel timetable
                          </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {!isLoading && filteredSlots.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-12 text-center text-default-500">
                      {slots.length === 0
                        ? 'No timetable slots scheduled yet.'
                        : 'No timetable slots match the selected filters.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </main>
      {viewingSlot && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/50 p-3 sm:p-6"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setViewingSlot(null);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="timetable-dates-title"
            className="max-h-[90vh] w-full max-w-5xl overflow-hidden rounded-xl border border-default-200 bg-white shadow-2xl"
          >
            <header className="flex items-start justify-between gap-4 border-b border-default-200 px-5 py-4">
              <div>
                <h2 id="timetable-dates-title" className="text-base font-semibold text-default-900">
                  Scheduled dates
                </h2>
                <p className="mt-1 text-[13px] text-default-500">
                  {viewingSlot.batch_name || 'Batch'} · {viewingSlot.subject_name || 'Subject'} ·{' '}
                  {viewingSlot.teacher_name || 'Unassigned'} · {viewingSlot.start_time}–{viewingSlot.end_time}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close scheduled dates"
                onClick={() => setViewingSlot(null)}
                className="rounded-lg p-2 text-default-500 hover:bg-default-100 hover:text-default-900"
              >
                <LuX className="size-4" />
              </button>
            </header>
            <div className="grid gap-3 border-b border-default-200 bg-default-50 p-4 sm:grid-cols-2">
              <label className="text-xs font-semibold text-default-700">
                From
                <input
                  type="date"
                  value={occurrenceFromDate}
                  onChange={(event) => setOccurrenceFromDate(event.target.value)}
                  className="form-input mt-1 w-full bg-white"
                />
              </label>
              <label className="text-xs font-semibold text-default-700">
                Through
                <input
                  type="date"
                  min={occurrenceFromDate}
                  value={occurrenceThroughDate}
                  onChange={(event) => setOccurrenceThroughDate(event.target.value)}
                  className="form-input mt-1 w-full bg-white"
                />
              </label>
            </div>
            <div className="max-h-[60vh] overflow-auto">
              {occurrenceError ? (
                <div role="alert" className="p-8 text-center text-sm text-rose-700">{occurrenceError}</div>
              ) : isLoadingOccurrences ? (
                <div className="p-10 text-center text-sm text-default-500">Loading scheduled dates…</div>
              ) : occurrences.length === 0 ? (
                <div className="p-10 text-center text-sm text-default-500">
                  No generated dates found for this rule and date range.
                </div>
              ) : (
                <table className={`w-full ${canEditSchedule ? 'min-w-[760px]' : 'min-w-[640px]'} text-left text-xs`}>
                  <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                    <tr>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Timing</th>
                      <th className="px-4 py-3">Batch / Subject</th>
                      <th className="px-4 py-3">Teacher</th>
                      <th className="px-4 py-3">Room</th>
                      {canEditSchedule && <th className="px-4 py-3 text-end">Action</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-default-100 text-sm text-default-800">
                    {occurrences.map((occurrence) => {
                      const substituted = occurrence.actual_teacher_id
                        && occurrence.original_teacher_id
                        && occurrence.actual_teacher_id !== occurrence.original_teacher_id;
                      return (
                        <tr key={occurrence.id} className="hover:bg-default-50/70">
                          <td className="whitespace-nowrap px-4 py-3 font-medium text-default-800">
                            {formatOccurrenceDate(occurrence.date)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-default-800">
                            {occurrence.start_time}–{occurrence.end_time}
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-medium text-default-800">{occurrence.batch_name}</div>
                            <div className="text-default-500">{occurrence.subject_name || '—'}</div>
                          </td>
                          <td className="px-4 py-3 text-default-700">
                            {substituted
                              ? `${occurrence.actual_teacher_name || 'Substitute'} for ${occurrence.original_teacher_name || 'Teacher'}`
                              : occurrence.actual_teacher_name || occurrence.original_teacher_name || 'Unassigned'}
                          </td>
                          <td className="px-4 py-3 text-default-600">{occurrence.room || '—'}</td>
                          {canEditSchedule && (
                            <td className="px-4 py-3 text-end">
                              {['scheduled', 'needs_action', 'substitution_pending'].includes(occurrence.status) && (
                                <button
                                  type="button"
                                  onClick={() => void openSubstituteDialog(occurrence)}
                                  className="whitespace-nowrap rounded-lg border border-blue-200 px-2.5 py-1.5 text-[10px] font-semibold text-default-800 hover:bg-blue-50"
                                >
                                  Assign substitute
                                </button>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
            <footer className="flex items-center justify-between border-t border-default-200 px-5 py-3 text-xs text-default-500">
              <span>{occurrences.length} date{occurrences.length === 1 ? '' : 's'} shown</span>
              <button
                type="button"
                onClick={() => setViewingSlot(null)}
                className="rounded-lg border border-default-200 px-3 py-1.5 font-semibold text-default-700 hover:bg-default-50"
              >
                Close
              </button>
            </footer>
          </section>
        </div>
      )}
    </>
  );
};

export default TimetableManagementPage;
