import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { LuArrowLeft, LuBookOpen, LuCalendarDays, LuSave } from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import { SearchableSelect } from '@/components/SearchableSelect';
import { type BatchOption, type Course, type CourseOption } from '@/interfaces/courseInterface';
import { useCourseStore } from '@/store';
const getCourseBatches = (courseId: string, branchId?: string) => useCourseStore.getState().fetchCourseBatches(courseId, branchId);
const getCourseById = (id: string) => useCourseStore.getState().fetchCourseById(id);
const getCourseOptions = () => useCourseStore.getState().fetchCourseOptions();
import { getExamTypes, type ExamType } from '@/services/examTypeService';
import { getExamConfiguration } from '@/services/examConfigurationService';
import { createStudentExamSchedules, getStudentExams, updateStudentExam } from '@/store/studentStore';
import { showError, showSuccess } from '@/utils/swal';

type ExamForm = {
  title: string;
  exam_type_id: string;
  course_id: string;
  batch_id: string;
  subject_id: string;
  subject_name: string;
  exam_date: string;
  start_time: string;
  end_time: string;
  duration_minutes: string;
  room: string;
  invigilator: string;
  max_marks: string;
  passing_marks: string;
};

type SubjectSchedule = {
  exam_date: string;
  start_time: string;
  end_time: string;
  hours: string;
  room: string;
  invigilator: string;
};

type SubjectScheduleErrors = Record<
  string,
  Partial<Record<keyof SubjectSchedule, string>>
>;

type ExamFieldErrors = Partial<
  Record<
    | 'title'
    | 'course_id'
    | 'batch_id'
    | 'exam_type_id'
    | 'exam_date'
    | 'start_time'
    | 'end_time'
    | 'duration_minutes'
    | 'room'
    | 'invigilator',
    string
  >
>;

const validateExamForm = (form: ExamForm, isEditing: boolean): ExamFieldErrors => {
  const errors: ExamFieldErrors = {};
  const maxMarks = Number(form.max_marks);
  const passingMarks = Number(form.passing_marks);

  if (!form.title.trim()) errors.title = 'Exam title is required.';
  if (!isEditing && !form.course_id) errors.course_id = 'Select a course to schedule its subjects.';
  if (!isEditing && !form.batch_id) errors.batch_id = 'Select the batch with its subject configuration.';
  if (!form.exam_type_id) errors.exam_type_id = 'Select an exam category.';
  else if (
    !form.max_marks.trim() ||
    !Number.isFinite(maxMarks) ||
    maxMarks <= 0 ||
    maxMarks > 10_000
  ) {
    errors.exam_type_id = 'The selected category must have max marks from 1 to 10,000.';
  } else if (
    !form.passing_marks.trim() ||
    !Number.isFinite(passingMarks) ||
    passingMarks < 0 ||
    passingMarks > maxMarks
  ) {
    errors.exam_type_id = 'The selected category has invalid passing marks.';
  }
  if (isEditing) {
    if (!form.exam_date || !/^\d{4}-\d{2}-\d{2}$/.test(form.exam_date)) {
      errors.exam_date = 'A valid exam date is required.';
    }
    if (!/^\d{2}:\d{2}$/.test(form.start_time)) {
      errors.start_time = 'Exam start time is required.';
    }
    if (!/^\d{2}:\d{2}$/.test(form.end_time)) {
      errors.end_time = 'Exam end time is required.';
    }
    const durationMinutes = Number(form.duration_minutes);
    if (!Number.isInteger(durationMinutes) || durationMinutes < 15 || durationMinutes > 720) {
      errors.duration_minutes = 'Select a duration between 15 minutes and 12 hours.';
    }
    if (
      /^\d{2}:\d{2}$/.test(form.start_time) &&
      /^\d{2}:\d{2}$/.test(form.end_time) &&
      Number.isInteger(durationMinutes) &&
      durationMinutes >= 15 &&
      durationMinutes <= 720
    ) {
      const endOffset = getTimeInMinutes(form.end_time) - getTimeInMinutes(form.start_time);
      if (endOffset <= 0 || endOffset !== durationMinutes) {
        errors.end_time = 'End time must match the selected duration.';
      }
    }
    if (!form.room.trim()) errors.room = 'Room or venue is required.';
    if (!form.invigilator.trim()) errors.invigilator = 'Invigilator is required.';
  }
  return errors;
};

const createDefaultSubjectSchedule = (): SubjectSchedule => ({
  exam_date: '',
  start_time: '',
  end_time: '',
  hours: '',
  room: '',
  invigilator: '',
});

const getTimeInMinutes = (time: string) => {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
};

const getEndTimeFromDuration = (startTime: string, durationMinutes: number) => {
  const endMinutes = (getTimeInMinutes(startTime) + durationMinutes) % (24 * 60);
  return `${String(Math.floor(endMinutes / 60)).padStart(2, '0')}:${String(endMinutes % 60).padStart(2, '0')}`;
};

const validateSubjectSchedules = (
  subjects: NonNullable<Course['subjects']>,
  schedules: Record<string, SubjectSchedule>
): SubjectScheduleErrors => {
  const errors: SubjectScheduleErrors = {};
  const subjectIdsByDate = new Map<string, string[]>();
  for (const subject of subjects) {
    const schedule = schedules[subject.id] || createDefaultSubjectSchedule();
    const subjectErrors: SubjectScheduleErrors[string] = {};
    const date = schedule.exam_date;
    if (!date) {
      subjectErrors.exam_date = 'Select an exam date for this subject.';
    } else if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      subjectErrors.exam_date = 'Select a valid exam date.';
    } else {
      subjectIdsByDate.set(date, [...(subjectIdsByDate.get(date) || []), subject.id]);
    }

    const validStartTime = /^\d{2}:\d{2}$/.test(schedule.start_time);
    const validEndTime = /^\d{2}:\d{2}$/.test(schedule.end_time);
    if (!validStartTime) subjectErrors.start_time = 'Enter a valid start time.';
    if (!validEndTime) subjectErrors.end_time = 'Enter a valid end time.';

    const hours = Number(schedule.hours);
    if (!schedule.hours.trim() || !Number.isFinite(hours) || hours < 0.25 || hours > 12) {
      subjectErrors.hours = 'Enter a duration between 0.25 and 12 hours.';
    } else if (validStartTime && validEndTime) {
      const durationMinutes = getTimeInMinutes(schedule.end_time) - getTimeInMinutes(schedule.start_time);
      if (durationMinutes <= 0) {
        subjectErrors.end_time = 'End time must be after start time.';
      } else if (Math.abs(durationMinutes - hours * 60) > 0.01) {
        subjectErrors.hours = 'Hours must match the start and end times.';
      }
    }

    if (!schedule.room.trim()) subjectErrors.room = 'Enter a room or venue.';
    if (!schedule.invigilator.trim()) subjectErrors.invigilator = 'Enter an invigilator.';
    if (Object.keys(subjectErrors).length > 0) errors[subject.id] = subjectErrors;
  }
  subjectIdsByDate.forEach(subjectIds => {
    if (subjectIds.length > 1) {
      subjectIds.forEach(subjectId => {
        errors[subjectId] = {
          ...errors[subjectId],
          exam_date: 'Each subject must be scheduled on a different day.',
        };
      });
    }
  });
  return errors;
};

const StudentExamScheduleCreate = () => {
  const navigate = useNavigate();
  const { examId } = useParams<{ examId: string }>();
  const [searchParams] = useSearchParams();
  const draftId = searchParams.get('draftId');
  const isEditing = Boolean(examId);
  const [courses, setCourses] = useState<CourseOption[]>([]);
  const [batches, setBatches] = useState<BatchOption[]>([]);
  const [courseSubjects, setCourseSubjects] = useState<NonNullable<Course['subjects']>>([]);
  const [subjectSchedules, setSubjectSchedules] = useState<Record<string, SubjectSchedule>>({});
  const [examCategories, setExamCategories] = useState<ExamType[]>([]);
  const [isCreating, setIsCreating] = useState(false);
  const [isLoadingExam, setIsLoadingExam] = useState(isEditing);
  const [isLoadingCourseDetails, setIsLoadingCourseDetails] = useState(false);
  const [isLoadingSubjectConfiguration, setIsLoadingSubjectConfiguration] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [scheduleConfigurationError, setScheduleConfigurationError] = useState('');
  const [hasRecordedMarks, setHasRecordedMarks] = useState(false);
  const [form, setForm] = useState<ExamForm>({
    title: searchParams.get('title') || '',
    exam_type_id: searchParams.get('examTypeId') || '',
    course_id: searchParams.get('courseId') || '',
    batch_id: searchParams.get('batchId') || '',
    subject_id: '',
    subject_name: '',
    exam_date: new Date().toISOString().slice(0, 10),
    start_time: '09:00',
    end_time: '11:00',
    duration_minutes: '120',
    room: '',
    invigilator: '',
    max_marks: '100',
    passing_marks: '35',
  });
  const [fieldErrors, setFieldErrors] = useState<ExamFieldErrors>({});
  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState(false);

  useEffect(() => {
    if (isEditing) return;
    const examTypeId = searchParams.get('examTypeId');
    const category = examCategories.find(item => item.id === examTypeId);
    if (!category) return;
    setForm(current =>
      current.exam_type_id === category.id
        ? {
            ...current,
            max_marks: String(category.total_marks),
            passing_marks: String(category.pass_marks),
          }
        : current
    );
  }, [examCategories, isEditing, searchParams]);

  const updateFormField = <K extends keyof ExamForm>(field: K, value: ExamForm[K]) => {
    const updatedForm = { ...form, [field]: value };
    setForm(updatedForm);
    setScheduleConfigurationError('');
    if (hasAttemptedSubmit) setFieldErrors(validateExamForm(updatedForm, isEditing));
  };

  const handleCourseChange = (courseId: string) => {
    const updatedForm = {
      ...form,
      course_id: courseId,
      batch_id: '',
      subject_id: '',
      subject_name: '',
    };
    setForm(updatedForm);
    setSubjectSchedules({});
    setScheduleConfigurationError('');
    if (hasAttemptedSubmit) setFieldErrors(validateExamForm(updatedForm, isEditing));
  };

  useEffect(() => {
    let active = true;
    getCourseOptions()
      .then(items => {
        if (active) setCourses(items);
      })
      .catch(error => {
        if (active)
          void showError(
            'Load Failed',
            error instanceof Error ? error.message : 'Unable to load courses'
          );
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!examId) return;
    let active = true;
    setIsLoadingExam(true);
    setLoadError('');
    getStudentExams()
      .then(items => {
        const exam = items.find(item => item.id === examId);
        if (!exam || !exam.exam_date || !exam.start_time || !exam.duration_minutes) {
          throw new Error('Scheduled exam not found.');
        }
        if (!active) return;
        setHasRecordedMarks(exam.graded_count > 0);
        setForm({
          title: exam.title,
          exam_type_id: exam.exam_type_id || '',
          course_id: exam.course_id || '',
          batch_id: exam.batch_id || '',
          subject_id: exam.subject_id || '',
          subject_name: exam.subject_name || exam.subject_label || '',
          exam_date: exam.exam_date.slice(0, 10),
          start_time: exam.start_time.slice(0, 5),
          end_time:
            exam.end_time?.slice(0, 5) ||
            getEndTimeFromDuration(exam.start_time, exam.duration_minutes),
          duration_minutes: String(exam.duration_minutes),
          room: exam.room || '',
          invigilator: exam.invigilator || '',
          max_marks: String(exam.max_marks),
          passing_marks: String(exam.passing_marks),
        });
      })
      .catch(error => {
        if (!active) return;
        const message = error instanceof Error ? error.message : 'Unable to load exam.';
        setLoadError(message);
        void showError('Load Failed', message);
      })
      .finally(() => {
        if (active) setIsLoadingExam(false);
      });
    return () => {
      active = false;
    };
  }, [examId]);

  useEffect(() => {
    let active = true;
    getExamTypes()
      .then(items => {
        if (active) setExamCategories(items.filter(item => isEditing || item.status === 'active'));
      })
      .catch(error => {
        if (active)
          void showError(
            'Load Failed',
            error instanceof Error ? error.message : 'Unable to load exam categories'
          );
      });
    return () => {
      active = false;
    };
  }, [isEditing]);

  useEffect(() => {
    let active = true;
    setBatches([]);
    setCourseSubjects([]);
    setSubjectSchedules({});
    if (!form.course_id) {
      setIsLoadingCourseDetails(false);
      return () => {
        active = false;
      };
    }

    setIsLoadingCourseDetails(true);
    Promise.all([getCourseBatches(form.course_id), getCourseById(form.course_id)])
      .then(([batchItems, course]) => {
        if (!active) return;
        const subjects = course.subjects || [];
        setBatches(batchItems);
        setCourseSubjects(subjects);
        if (!isEditing) {
          setSubjectSchedules(current => ({
            ...Object.fromEntries(
              subjects.map(subject => [
                subject.id,
                { ...createDefaultSubjectSchedule(), ...(current[subject.id] || {}) },
              ])
            ),
            ...current,
          }));
        }
      })
      .catch(error => {
        if (active)
          void showError(
            'Load Failed',
            error instanceof Error ? error.message : 'Unable to load batches'
          );
      })
      .finally(() => {
        if (active) setIsLoadingCourseDetails(false);
      });
    return () => {
      active = false;
    };
  }, [form.course_id, isEditing]);

  useEffect(() => {
    if (isEditing || !form.course_id || !form.batch_id || !form.exam_type_id) {
      setIsLoadingSubjectConfiguration(false);
      return;
    }
    const category = examCategories.find(item => item.id === form.exam_type_id);
    if (!category) {
      setIsLoadingSubjectConfiguration(false);
      return;
    }

    let active = true;
    setIsLoadingSubjectConfiguration(true);
    getExamConfiguration({
      academic_year: category.academic_year,
      course_id: form.course_id,
      batch_id: form.batch_id,
      exam_type_id: form.exam_type_id,
    })
      .then(configuration => {
        if (!active || !configuration) return;
      setScheduleConfigurationError('');
        setSubjectSchedules(current => {
          const next = { ...current };
          const defaults = createDefaultSubjectSchedule();
          configuration.subjects.forEach(subject => {
            const existing = {
              ...defaults,
              ...next[subject.subject_id],
            };
            next[subject.subject_id] = {
              ...existing,
              exam_date: existing.exam_date || subject.exam_date || '',
              start_time:
                subject.start_time &&
                (!existing.start_time || existing.start_time === defaults.start_time)
                  ? subject.start_time
                  : existing.start_time,
              end_time:
                subject.end_time &&
                (!existing.end_time || existing.end_time === defaults.end_time)
                  ? subject.end_time
                  : existing.end_time,
              hours:
                subject.duration_minutes != null &&
                (!existing.hours || existing.hours === defaults.hours)
                  ? String(subject.duration_minutes / 60)
                  : existing.hours,
              room: existing.room || subject.room || '',
              invigilator: existing.invigilator || subject.invigilator || '',
            };
          });
          return next;
        });
      })
      .catch(error => {
        if (active) {
          void showError(
            'Load Failed',
            error instanceof Error ? error.message : 'Unable to load configured subject dates'
          );
        }
      })
      .finally(() => {
        if (active) setIsLoadingSubjectConfiguration(false);
      });

    return () => {
      active = false;
    };
  }, [examCategories, form.batch_id, form.course_id, form.exam_type_id, isEditing]);

  const getSubjectConfigurationUrl = () => {
    const category = examCategories.find(item => item.id === form.exam_type_id);
    const params = new URLSearchParams();
    if (form.title) params.set('title', form.title);
    if (category) params.set('academicYear', category.academic_year);
    if (form.course_id) params.set('courseId', form.course_id);
    if (form.batch_id) params.set('batchId', form.batch_id);
    if (form.exam_type_id) params.set('examTypeId', form.exam_type_id);
    return `/academics/exam-configuration?${params.toString()}`;
  };

  const handleCreateExam = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setHasAttemptedSubmit(true);
    const validationErrors = validateExamForm(form, isEditing);
    if (!isEditing && form.course_id && courseSubjects.length === 0) {
      validationErrors.course_id = 'This course has no subjects assigned.';
    }
    const scheduleErrors = isEditing
      ? {}
      : validateSubjectSchedules(courseSubjects, subjectSchedules);
    setFieldErrors(validationErrors);
    setScheduleConfigurationError(
      Object.keys(scheduleErrors).length > 0
        ? 'Complete each subject’s date, times, hours, room and invigilator in its saved configuration.'
        : ''
    );
    if (Object.keys(validationErrors).length > 0 || Object.keys(scheduleErrors).length > 0) return;

    setIsCreating(true);
    try {
      const examDetails = {
        title: form.title.trim(),
        exam_type_id: form.exam_type_id,
        max_marks: Number(form.max_marks),
        passing_marks: Number(form.passing_marks),
      };
      if (isEditing && examId) {
        await updateStudentExam(examId, {
          ...examDetails,
          course_id: form.course_id || null,
          batch_id: form.batch_id || null,
          subject_id: form.subject_id || null,
          subject_name: form.subject_name.trim() || null,
          exam_date: form.exam_date,
          start_time: form.start_time,
          end_time: form.end_time,
          duration_minutes: Number(form.duration_minutes),
          room: form.room.trim(),
          invigilator: form.invigilator.trim(),
        });
        void showSuccess('Exam Updated', 'Exam details have been updated.');
      } else {
        await createStudentExamSchedules({
          ...examDetails,
          course_id: form.course_id,
          batch_id: form.batch_id || null,
          draft_id: draftId || undefined,
          schedules: courseSubjects.map(subject => {
            const schedule = subjectSchedules[subject.id] || createDefaultSubjectSchedule();
            return {
              subject_id: subject.id,
              exam_date: schedule.exam_date,
              start_time: schedule.start_time,
              end_time: schedule.end_time,
              duration_minutes: Math.round(Number(schedule.hours) * 60),
              room: schedule.room.trim(),
              invigilator: schedule.invigilator.trim(),
            };
          }),
        });
        void showSuccess(
          'Exams Scheduled',
          `Exams for ${courseSubjects.length} subjects have been scheduled.`
        );
      }
      navigate('/students/exams');
    } catch (error: unknown) {
      void showError(
        isEditing ? 'Update Failed' : 'Create Failed',
        error instanceof Error ? error.message : `Unable to ${isEditing ? 'update' : 'create'} exam`
      );
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <>
      <PageMeta title={`${isEditing ? 'Edit' : 'Schedule'} Exam | Academics`} />
      <main className="mx-auto max-w-5xl space-y-5">
        <div className="flex items-start gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <LuCalendarDays className="size-6" />
          </span>
        </div>

        <section className="card overflow-hidden rounded-xl border border-default-200 shadow-sm">
          {loadError && (
            <p
              role="alert"
              className="border-b border-red-200 bg-red-50 px-5 py-3 text-sm text-red-700"
            >
              {loadError}
            </p>
          )}
          {isEditing && hasRecordedMarks && (
            <p className="border-b border-amber-200 bg-amber-50 px-5 py-3 text-sm text-amber-800">
              Marks are already recorded. You can update the exam title and date; category, course,
              and marks settings are locked.
            </p>
          )}
          <form noValidate onSubmit={event => void handleCreateExam(event)}>
            <div className="space-y-5 p-5 sm:p-7">
              <section className="overflow-hidden rounded-xl border border-default-200">
                <div className="flex items-center gap-2 border-b border-default-200 bg-default-50 px-4 py-3">
                  <LuBookOpen className="size-4 text-primary" />
                  <h2 className="text-sm font-semibold text-default-900">Exam details</h2>
                </div>
                <div className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3">
                  <label className="block text-sm font-medium text-default-800 sm:col-span-2 lg:col-span-3">
                    Exam Title <span className="text-red-600">*</span>
                    <input
                      maxLength={180}
                      aria-invalid={Boolean(fieldErrors.title)}
                      aria-describedby={fieldErrors.title ? 'exam-title-error' : undefined}
                      className={`form-input mt-1.5 w-full ${fieldErrors.title ? 'border-red-500 focus:border-red-500' : ''}`}
                      value={form.title}
                      onChange={event => updateFormField('title', event.target.value)}
                      placeholder="e.g., Semester Final Examination"
                    />
                    {fieldErrors.title && (
                      <span
                        id="exam-title-error"
                        role="alert"
                        className="mt-1 block text-sm text-red-600"
                      >
                        {fieldErrors.title}
                      </span>
                    )}
                  </label>

                  <label className="block text-sm font-medium text-default-800">
                    Course {!isEditing && <span className="text-red-600">*</span>}
                    <SearchableSelect
                      className={`form-input mt-1.5 w-full ${fieldErrors.course_id ? 'border-red-500 focus:border-red-500' : ''}`}
                      value={form.course_id}
                      disabled={hasRecordedMarks || Boolean(draftId)}
                      aria-invalid={Boolean(fieldErrors.course_id)}
                      aria-describedby={fieldErrors.course_id ? 'exam-course-error' : undefined}
                      onChange={event => handleCourseChange(event.target.value)}
                    >
                      <option value="">{isEditing ? 'All Courses' : 'Select a course'}</option>
                      {courses.map(course => (
                        <option key={course.id} value={course.id}>
                          {course.name}
                        </option>
                      ))}
                    </SearchableSelect>
                    {fieldErrors.course_id && (
                      <span
                        id="exam-course-error"
                        role="alert"
                        className="mt-1 block text-sm text-red-600"
                      >
                        {fieldErrors.course_id}
                      </span>
                    )}
                  </label>

                  <label className="block text-sm font-medium text-default-800">
                    Batch {!isEditing && <span className="text-red-600">*</span>}
                    <SearchableSelect
                      className={`form-input mt-1.5 w-full ${fieldErrors.batch_id ? 'border-red-500 focus:border-red-500' : ''}`}
                      disabled={!form.course_id || hasRecordedMarks}
                      value={form.batch_id}
                      aria-invalid={Boolean(fieldErrors.batch_id)}
                      aria-describedby={fieldErrors.batch_id ? 'exam-batch-error' : undefined}
                      onChange={event => {
                        const updatedForm = { ...form, batch_id: event.target.value };
                        setForm(updatedForm);
                        setSubjectSchedules({});
                        setScheduleConfigurationError('');
                        if (hasAttemptedSubmit)
                          setFieldErrors(validateExamForm(updatedForm, isEditing));
                      }}
                    >
                      <option value="">Select a batch</option>
                      {batches.map(batch => (
                        <option key={batch.id} value={batch.id}>
                          {batch.name}
                        </option>
                      ))}
                    </SearchableSelect>
                    {fieldErrors.batch_id && (
                      <span
                        id="exam-batch-error"
                        role="alert"
                        className="mt-1 block text-sm text-red-600"
                      >
                        {fieldErrors.batch_id}
                      </span>
                    )}
                  </label>

                  <label className="block text-sm font-medium text-default-800">
                    Examination <span className="text-red-600">*</span>
                    <SearchableSelect
                      className={`form-input mt-1.5 w-full ${fieldErrors.exam_type_id ? 'border-red-500 focus:border-red-500' : ''}`}
                      value={form.exam_type_id}
                      disabled={hasRecordedMarks || Boolean(draftId)}
                      aria-invalid={Boolean(fieldErrors.exam_type_id)}
                      aria-describedby={
                        fieldErrors.exam_type_id ? 'exam-category-error' : undefined
                      }
                      onChange={event => {
                        const category = examCategories.find(
                          item => item.id === event.target.value
                        );
                        const updatedForm = {
                          ...form,
                          exam_type_id: event.target.value,
                          max_marks: category ? String(category.total_marks) : form.max_marks,
                          passing_marks: category
                            ? String(category.pass_marks)
                            : form.passing_marks,
                        };
                        setForm(updatedForm);
                        setSubjectSchedules({});
                        setScheduleConfigurationError('');
                        if (hasAttemptedSubmit)
                          setFieldErrors(validateExamForm(updatedForm, isEditing));
                      }}
                    >
                      <option value="">Select an examination</option>
                      {examCategories.map(category => (
                        <option
                          key={category.id}
                          value={category.id}
                          disabled={
                            category.status !== 'active' && category.id !== form.exam_type_id
                          }
                        >
                          {category.name} · {category.short_code}
                          {category.status === 'inactive' ? ' (Inactive)' : ''}
                        </option>
                      ))}
                    </SearchableSelect>
                    {examCategories.length === 0 && (
                      <span className="mt-1 block text-xs font-normal text-default-500">
                        No active exam categories.{' '}
                        <Link
                          className="text-primary hover:underline"
                          to="/academics/exam-types/create"
                        >
                          Create a category
                        </Link>{' '}
                        first.
                      </span>
                    )}
                    <span className="mt-1 block text-xs font-normal text-default-500">
                      Maximum and passing marks are inherited from the selected examination.
                    </span>
                    {fieldErrors.exam_type_id && (
                      <span
                        id="exam-category-error"
                        role="alert"
                        className="mt-1 block text-sm text-red-600"
                      >
                        {fieldErrors.exam_type_id}
                      </span>
                    )}
                  </label>

                </div>
              </section>

              {scheduleConfigurationError && !isEditing && (
                <p
                  role="alert"
                  className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
                >
                  {scheduleConfigurationError}{' '}
                  <Link
                    to={getSubjectConfigurationUrl()}
                    className="font-semibold underline underline-offset-2"
                  >
                    Open Subject-wise Configuration
                  </Link>
                  .
                </p>
              )}

              {isEditing && (
              <section className="overflow-hidden rounded-xl border border-default-200">
                <div className="flex items-center gap-2 border-b border-default-200 bg-default-50 px-4 py-3">
                  <LuCalendarDays className="size-4 text-primary" />
                  <h2 className="text-sm font-semibold text-default-900">
                    {isEditing ? 'Date, time & venue' : 'Time & venue'}
                  </h2>
                </div>
                <div className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3">
                  {isEditing && (
                    <label className="block text-sm font-medium text-default-800">
                      Exam Date <span className="text-red-600">*</span>
                      <input
                        type="date"
                        aria-invalid={Boolean(fieldErrors.exam_date)}
                        aria-describedby={fieldErrors.exam_date ? 'exam-date-error' : undefined}
                        className={`form-input mt-1.5 w-full ${fieldErrors.exam_date ? 'border-red-500 focus:border-red-500' : ''}`}
                        value={form.exam_date}
                        onChange={event => updateFormField('exam_date', event.target.value)}
                      />
                      {fieldErrors.exam_date && (
                        <span
                          id="exam-date-error"
                          role="alert"
                          className="mt-1 block text-sm text-red-600"
                        >
                          {fieldErrors.exam_date}
                        </span>
                      )}
                    </label>
                  )}

                  <label className="block text-sm font-medium text-default-800">
                    Start Time <span className="text-red-600">*</span>
                    <input
                      type="time"
                      aria-invalid={Boolean(fieldErrors.start_time)}
                      aria-describedby={
                        fieldErrors.start_time ? 'exam-start-time-error' : undefined
                      }
                      className={`form-input mt-1.5 w-full ${fieldErrors.start_time ? 'border-red-500 focus:border-red-500' : ''}`}
                      value={form.start_time}
                      onChange={event => updateFormField('start_time', event.target.value)}
                    />
                    {fieldErrors.start_time && (
                      <span
                        id="exam-start-time-error"
                        role="alert"
                        className="mt-1 block text-sm text-red-600"
                      >
                        {fieldErrors.start_time}
                      </span>
                    )}
                  </label>

                  <label className="block text-sm font-medium text-default-800">
                    End Time <span className="text-red-600">*</span>
                    <input
                      type="time"
                      aria-invalid={Boolean(fieldErrors.end_time)}
                      aria-describedby={fieldErrors.end_time ? 'exam-end-time-error' : undefined}
                      className={`form-input mt-1.5 w-full ${fieldErrors.end_time ? 'border-red-500 focus:border-red-500' : ''}`}
                      value={form.end_time}
                      onChange={event => updateFormField('end_time', event.target.value)}
                    />
                    {fieldErrors.end_time && (
                      <span
                        id="exam-end-time-error"
                        role="alert"
                        className="mt-1 block text-sm text-red-600"
                      >
                        {fieldErrors.end_time}
                      </span>
                    )}
                  </label>

                  <label className="block text-sm font-medium text-default-800">
                    Duration <span className="text-red-600">*</span>
                    <SearchableSelect
                      aria-invalid={Boolean(fieldErrors.duration_minutes)}
                      aria-describedby={
                        fieldErrors.duration_minutes ? 'exam-duration-error' : undefined
                      }
                      className={`form-input mt-1.5 w-full ${fieldErrors.duration_minutes ? 'border-red-500 focus:border-red-500' : ''}`}
                      value={form.duration_minutes}
                      onChange={event => updateFormField('duration_minutes', event.target.value)}
                    >
                      <option value="30">30 Minutes</option>
                      <option value="60">1 Hour</option>
                      <option value="90">1 Hour 30 Minutes</option>
                      <option value="120">2 Hours</option>
                      <option value="150">2 Hours 30 Minutes</option>
                      <option value="180">3 Hours</option>
                      <option value="240">4 Hours</option>
                    </SearchableSelect>
                    {fieldErrors.duration_minutes && (
                      <span
                        id="exam-duration-error"
                        role="alert"
                        className="mt-1 block text-sm text-red-600"
                      >
                        {fieldErrors.duration_minutes}
                      </span>
                    )}
                  </label>

                  <label className="block text-sm font-medium text-default-800">
                    Room / Venue <span className="text-red-600">*</span>
                    <input
                      maxLength={100}
                      aria-invalid={Boolean(fieldErrors.room)}
                      aria-describedby={fieldErrors.room ? 'exam-room-error' : undefined}
                      className={`form-input mt-1.5 w-full ${fieldErrors.room ? 'border-red-500 focus:border-red-500' : ''}`}
                      value={form.room}
                      onChange={event => updateFormField('room', event.target.value)}
                      placeholder="e.g., Room 101"
                    />
                    {fieldErrors.room && (
                      <span
                        id="exam-room-error"
                        role="alert"
                        className="mt-1 block text-sm text-red-600"
                      >
                        {fieldErrors.room}
                      </span>
                    )}
                  </label>

                  <label className="block text-sm font-medium text-default-800">
                    Invigilator <span className="text-red-600">*</span>
                    <input
                      maxLength={150}
                      aria-invalid={Boolean(fieldErrors.invigilator)}
                      aria-describedby={
                        fieldErrors.invigilator ? 'exam-invigilator-error' : undefined
                      }
                      className={`form-input mt-1.5 w-full ${fieldErrors.invigilator ? 'border-red-500 focus:border-red-500' : ''}`}
                      value={form.invigilator}
                      onChange={event => updateFormField('invigilator', event.target.value)}
                      placeholder="Enter invigilator name"
                    />
                    {fieldErrors.invigilator && (
                      <span
                        id="exam-invigilator-error"
                        role="alert"
                        className="mt-1 block text-sm text-red-600"
                      >
                        {fieldErrors.invigilator}
                      </span>
                    )}
                  </label>
                </div>
              </section>
              )}
            </div>
            <footer className="flex flex-wrap justify-between gap-3 border-t border-default-200 px-5 py-4 sm:px-7">
              <Link
                to="/students/exams"
                className="btn inline-flex items-center gap-2 border border-default-200 bg-white text-default-700"
              >
                <LuArrowLeft className="size-4" />
                Back to Exams
              </Link>
              <button
                type="submit"
                disabled={
                  isCreating ||
                  isLoadingExam ||
                  (!isEditing && (isLoadingCourseDetails || isLoadingSubjectConfiguration)) ||
                  (isEditing && Boolean(loadError))
                }
                className="btn inline-flex items-center bg-primary text-white disabled:opacity-60"
              >
                <LuSave className="me-1.5 size-4" />
                {isLoadingExam ||
                (!isEditing && (isLoadingCourseDetails || isLoadingSubjectConfiguration))
                  ? 'Loading...'
                  : isCreating
                    ? 'Saving...'
                    : isEditing
                      ? 'Save Changes'
                      : 'Schedule Exam'}
              </button>
            </footer>
          </form>
        </section>
      </main>
    </>
  );
};

export default StudentExamScheduleCreate;
