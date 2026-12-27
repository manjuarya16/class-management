import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  LuChevronLeft,
  LuChevronRight,
  LuPlus,
  LuSave,

  LuTrash2,
} from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import { SearchableSelect } from '@/components/SearchableSelect';
import { type BatchOption, type Course, type CourseOption } from '@/interfaces/courseInterface';
import { useCourseStore } from '@/store';
const getCourseBatches = (courseId: string, branchId?: string) => useCourseStore.getState().fetchCourseBatches(courseId, branchId);
const getCourseById = (id: string) => useCourseStore.getState().fetchCourseById(id);
const getCourseOptions = () => useCourseStore.getState().fetchCourseOptions();
import { getExamTypes, type ExamType } from '@/services/examTypeService';
import { getExamFormats, type ExamFormat } from '@/services/examFormatService';
import {
  getExamConfiguration,
  saveExamConfiguration,
  type ExamConfigurationSettings,
  type ExamConfigurationSubject,
} from '@/services/examConfigurationService';
import { type Classroom } from '@/interfaces/classroomInterface';
import { useClassroomStore } from '@/store';
const getClassrooms = () => useClassroomStore.getState().fetchClassrooms();
import { getEnquiryStaffOptions } from '@/store/enquiryStore';
import type { EnquiryStaffOption } from '@/interfaces/enquiryInterface';
import { showConfirm, showError, showSuccess } from '@/utils/swal';

type ConfiguredSubject = ExamConfigurationSubject & {
  name: string;
};

const getCurrentAcademicYear = () => {
  const date = new Date();
  const startYear = date.getFullYear() - (date.getMonth() < 3 ? 1 : 0);
  return `${startYear} / ${startYear + 1}`;
};

const getDateKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`;

const getDateFromKey = (key: string) => {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day);
};

const defaultSettings: ExamConfigurationSettings = {
  calculate_percentage: true,
  enable_student_ranking: true,
  grading_system: 'Standard Grading',
  allow_supplementary_exam: true,
  result_publishing: true,
};

const getCategoryWeightage = (category: ExamType | undefined) => {
  const weightage = Number(category?.weightage);
  return Number.isFinite(weightage) && weightage >= 0 ? weightage : 100;
};

const distributeWeightage = (count: number, totalWeightage = 100) => {
  if (!count) return [];
  const roundedShare = Math.floor((totalWeightage / count) * 100) / 100;
  return Array.from({ length: count }, (_, index) =>
    index === count - 1
      ? Number((totalWeightage - roundedShare * (count - 1)).toFixed(2))
      : roundedShare
  );
};

const rebalanceSubjectWeightage = (
  subjects: ConfiguredSubject[],
  totalWeightage: number,
  newlyActiveSubjectId?: string
) => {
  const activeSubjects = subjects.filter(subject => !subject.is_cancelled);
  const restoredShare = newlyActiveSubjectId
    ? Number((totalWeightage / activeSubjects.length).toFixed(2))
    : 0;
  const weightableSubjects = activeSubjects.filter(
    subject => subject.subject_id !== newlyActiveSubjectId
  );
  const remainingWeightage = totalWeightage - restoredShare;
  const currentWeightage = weightableSubjects.reduce(
    (total, subject) => total + subject.weightage,
    0
  );
  let assignedWeightage = 0;
  const weights = new Map<string, number>();

  if (newlyActiveSubjectId) {
    weights.set(newlyActiveSubjectId, restoredShare);
  }
  weightableSubjects.forEach((subject, index) => {
    const weightage =
      index === weightableSubjects.length - 1
        ? Number((remainingWeightage - assignedWeightage).toFixed(2))
        : currentWeightage > 0
          ? Number(((subject.weightage / currentWeightage) * remainingWeightage).toFixed(2))
          : Number((remainingWeightage / weightableSubjects.length).toFixed(2));
    assignedWeightage += weightage;
    weights.set(subject.subject_id, weightage);
  });

  return subjects.map(subject => ({
    ...subject,
    weightage: subject.is_cancelled ? 0 : (weights.get(subject.subject_id) ?? 0),
  }));
};

const durationToMinutes = (duration: string | undefined) => {
  if (!duration?.trim()) return null;
  const normalizedDuration = duration.trim().toLowerCase();
  const clockDuration = normalizedDuration.match(/^(\d{1,2}):(\d{2})$/);
  if (clockDuration) {
    return Number(clockDuration[1]) * 60 + Number(clockDuration[2]);
  }

  const hours = normalizedDuration.match(/(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h)\b/);
  const minutes = normalizedDuration.match(/(\d+(?:\.\d+)?)\s*(?:minutes?|mins?|m)\b/);
  if (hours || minutes) {
    return Math.round(Number(hours?.[1] || 0) * 60 + Number(minutes?.[1] || 0));
  }

  const numericHours = Number(normalizedDuration);
  return Number.isFinite(numericHours) ? Math.round(numericHours * 60) : null;
};

const getTimeInMinutes = (time: string) => {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
};

const getDefaultExamFormat = (formats: ExamFormat[], preferredFormatId?: string) =>
  formats.find(format => format.id === preferredFormatId)?.name ||
  formats.find(format => format.marking_scheme === 'combined')?.name ||
  formats[0]?.name ||
  '';

const getRoomOptionLabel = (classroom: Classroom) =>
  `${classroom.name} (${classroom.code}) - Room ${classroom.room_number}${
    classroom.building_block ? `, ${classroom.building_block}` : ''
  }`;

const getStaffOptionLabel = (staff: EnquiryStaffOption) =>
  `${staff.name}${staff.designation || staff.role_name ? ` (${staff.designation || staff.role_name})` : ''}`;

type AutocompleteOption = {
  id: string;
  value: string;
  label: string;
};

const AutocompleteTextField = ({
  id,
  value,
  options,
  isLoading,
  placeholder,
  emptyText,
  noResultsText,
  className,
  onChange,
}: {
  id: string;
  value: string;
  options: AutocompleteOption[];
  isLoading: boolean;
  placeholder: string;
  emptyText: string;
  noResultsText: string;
  className: string;
  onChange: (value: string | null) => void;
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [hasTyped, setHasTyped] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [popupPosition, setPopupPosition] = useState<{
    left: number;
    top: number;
    width: number;
    maxHeight: number;
  } | null>(null);
  const selectedOption = options.find(option => option.value === value);
  const inputValue =
    isOpen && hasTyped ? searchTerm : selectedOption ? selectedOption.label : value;
  const normalizedSearch = (hasTyped ? searchTerm : '').trim().toLowerCase();
  const filteredOptions = options.filter(option =>
    option.label.toLowerCase().includes(normalizedSearch)
  );
  const listboxId = `${id}-options`;

  useEffect(() => {
    if (!isOpen) return;
    const updatePosition = () => {
      const bounds = inputRef.current?.getBoundingClientRect();
      if (!bounds) return;
      const below = window.innerHeight - bounds.bottom - 8;
      const above = bounds.top - 8;
      const opensAbove = below < 180 && above > below;
      const maxHeight = Math.max(100, Math.min(240, opensAbove ? above : below));
      setPopupPosition({
        left: bounds.left,
        top: opensAbove ? bounds.top - maxHeight : bounds.bottom,
        width: bounds.width,
        maxHeight,
      });
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      const target = event.target;
      if (
        target instanceof Node &&
        (inputRef.current?.contains(target) || popupRef.current?.contains(target))
      ) {
        return;
      }
      setIsOpen(false);
      setHasTyped(false);
    };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    return () => document.removeEventListener('pointerdown', closeOnOutsideClick);
  }, [isOpen]);

  const selectOption = (option: AutocompleteOption) => {
    onChange(option.value);
    setIsOpen(false);
    setHasTyped(false);
    setSearchTerm('');
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      setIsOpen(false);
      setHasTyped(false);
      return;
    }
    if (!isOpen) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex(index => Math.min(index + 1, filteredOptions.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex(index => Math.max(index - 1, 0));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (filteredOptions[activeIndex]) selectOption(filteredOptions[activeIndex]);
    }
  };

  return (
    <>
      <input
        ref={inputRef}
        id={id}
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={isOpen}
        aria-controls={listboxId}
        aria-activedescendant={
          isOpen && filteredOptions[activeIndex] ? `${id}-option-${activeIndex}` : undefined
        }
        autoComplete="off"
        className={className}
        placeholder={isLoading ? 'Loading...' : placeholder}
        value={inputValue}
        disabled={isLoading}
        onFocus={event => {
          setIsOpen(true);
          setHasTyped(false);
          setActiveIndex(Math.max(options.findIndex(option => option.value === value), 0));
          if (value) event.currentTarget.select();
        }}
        onChange={event => {
          setSearchTerm(event.target.value);
          setHasTyped(true);
          setActiveIndex(0);
          onChange(null);
        }}
        onKeyDown={handleKeyDown}
      />
      {isOpen &&
        popupPosition &&
        createPortal(
          <div
            ref={popupRef}
            id={listboxId}
            role="listbox"
            className="overflow-y-auto rounded-md border border-default-200 bg-white py-1 shadow-lg"
            style={{
              position: 'fixed',
              zIndex: 10000,
              left: popupPosition.left,
              top: popupPosition.top,
              width: popupPosition.width,
              maxHeight: popupPosition.maxHeight,
            }}
          >
            {isLoading ? (
              <p className="px-3 py-2 text-sm text-default-500">Loading...</p>
            ) : filteredOptions.length ? (
              filteredOptions.map((option, index) => (
                <button
                  key={option.id}
                  id={`${id}-option-${index}`}
                  type="button"
                  role="option"
                  aria-selected={value === option.value}
                  className={`block w-full px-3 py-2 text-left text-sm ${
                    index === activeIndex
                      ? 'bg-primary text-white'
                      : 'text-default-800 hover:bg-default-50'
                  }`}
                  onMouseDown={event => event.preventDefault()}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => selectOption(option)}
                >
                  {option.label}
                </button>
              ))
            ) : (
              <p className="px-3 py-2 text-sm text-default-500">
                {options.length ? noResultsText : emptyText}
              </p>
            )}
          </div>,
          document.body
        )}
    </>
  );
};

const createSubjectRows = (
  availableSubjects: NonNullable<Course['subjects']>,
  category: ExamType | undefined
): ConfiguredSubject[] => {
  const weights = distributeWeightage(availableSubjects.length, getCategoryWeightage(category));
  const maxMarks = Number(category?.total_marks) || 100;
  const passingMarks = Number(category?.pass_marks) || 0;
  const durationMinutes = durationToMinutes(category?.duration);
  return availableSubjects.map((subject, index) => {
    const isPractical = subject.type.toLowerCase() === 'practical';
    const theoryMarks = isPractical
      ? 0
      : subject.type.toLowerCase() === 'theory'
        ? maxMarks
        : Math.round(maxMarks * 0.7);
    const practicalMarks = isPractical
      ? maxMarks
      : subject.type.toLowerCase() === 'theory'
        ? 0
        : maxMarks - theoryMarks;
    return {
      subject_id: subject.id,
      is_cancelled: false,
      name: subject.name,
      exam_date: null,
      start_time: null,
      end_time: null,
      duration_minutes: durationMinutes,
      room: null,
      invigilator: null,
      max_marks: maxMarks,
      passing_marks: passingMarks,
      theory_marks: theoryMarks,
      practical_marks: practicalMarks,
      weightage: weights[index],
    };
  });
};

const mergeCourseSubjectRows = (
  courseSubjects: NonNullable<Course['subjects']>,
  category: ExamType | undefined,
  configuredSubjects: ExamConfigurationSubject[]
): ConfiguredSubject[] => {
  const configuredById = new Map(configuredSubjects.map(subject => [subject.subject_id, subject]));
  const rows = createSubjectRows(courseSubjects, category).map(subject => {
    const configuredSubject = configuredById.get(subject.subject_id);
    return {
      ...subject,
      ...configuredSubject,
      is_cancelled: configuredSubject?.is_cancelled ?? false,
      duration_minutes: configuredSubject?.duration_minutes ?? subject.duration_minutes,
      name: subject.name,
    };
  });
  if (rows.some(subject => !configuredById.has(subject.subject_id)) && rows.length > 0) {
    const totalWeightage = rows.reduce((total, subject) => total + subject.weightage, 0);
    const targetWeightage = getCategoryWeightage(category);
    let assignedWeightage = 0;
    return rows.map((subject, index) => {
      const weightage =
        index === rows.length - 1
          ? Number((targetWeightage - assignedWeightage).toFixed(2))
          : totalWeightage > 0
            ? Number(((subject.weightage / totalWeightage) * targetWeightage).toFixed(2))
            : Number((targetWeightage / rows.length).toFixed(2));
      assignedWeightage += weightage;
      return { ...subject, weightage };
    });
  }
  return rows;
};

const ExamConfigurationPage = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialCourseId = searchParams.get('courseId') || '';
  const initialBatchId = searchParams.get('batchId') || '';
  const initialExamTypeId = searchParams.get('examTypeId') || '';
  const initialExamFormatId = searchParams.get('examFormatId') || '';
  const initialExamName = searchParams.get('title') || '';
  const initialAcademicYear = searchParams.get('academicYear') || getCurrentAcademicYear();
  const hasExamListContext = Boolean(initialExamTypeId);
  const [courses, setCourses] = useState<CourseOption[]>([]);
  const [batches, setBatches] = useState<BatchOption[]>([]);
  const [examTypes, setExamTypes] = useState<ExamType[]>([]);
  const [examFormats, setExamFormats] = useState<ExamFormat[]>([]);
  const [courseSubjects, setCourseSubjects] = useState<NonNullable<Course['subjects']>>([]);
  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [staffOptions, setStaffOptions] = useState<EnquiryStaffOption[]>([]);
  const [academicYear, setAcademicYear] = useState(initialAcademicYear);
  const examTitle = initialExamName;
  const [courseId, setCourseId] = useState(initialCourseId);
  const [batchId, setBatchId] = useState('');
  const [examTypeId, setExamTypeId] = useState('');
  const [examFormat, setExamFormat] = useState('');
  const [settings, setSettings] = useState<ExamConfigurationSettings>(defaultSettings);
  const [subjects, setSubjects] = useState<ConfiguredSubject[]>([]);
  const [calendarMonth, setCalendarMonth] = useState(
    () => new Date(new Date().getFullYear(), new Date().getMonth(), 1)
  );
  const [selectedCalendarDate, setSelectedCalendarDate] = useState('');
  const [pendingEditSelection, setPendingEditSelection] = useState<{
    course_id: string;
    batch_id: string | null;
    exam_type_id: string;
  } | null>(
    initialCourseId && initialBatchId && initialExamTypeId
      ? {
          course_id: initialCourseId,
          batch_id: initialBatchId,
          exam_type_id: initialExamTypeId,
        }
      : null
  );
  const [isLoadingOptions, setIsLoadingOptions] = useState(true);
  const [isLoadingClassrooms, setIsLoadingClassrooms] = useState(true);
  const [isLoadingStaffOptions, setIsLoadingStaffOptions] = useState(true);
  const [isLoadingCourseDetails, setIsLoadingCourseDetails] = useState(Boolean(initialCourseId));
  const [isLoadingConfiguration, setIsLoadingConfiguration] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [classroomOptionsError, setClassroomOptionsError] = useState('');
  const [staffOptionsError, setStaffOptionsError] = useState('');
  const [validationError, setValidationError] = useState('');

  const academicYears = useMemo(() => {
    return [
      ...new Set([getCurrentAcademicYear(), ...examTypes.map(item => item.academic_year)]),
    ].sort((left, right) => Number(right.slice(0, 4)) - Number(left.slice(0, 4)));
  }, [examTypes]);
  const availableExamTypes = useMemo(
    () => examTypes.filter(item => item.academic_year === academicYear && item.status === 'active'),
    [examTypes, academicYear]
  );
  const selectedCourse = courses.find(course => course.id === courseId);
  const selectedBatch = batches.find(batch => batch.id === batchId);
  const selectedExamType = availableExamTypes.find(item => item.id === examTypeId);
  const selectedExamFormat = examFormats.find(format => format.name === examFormat);
  const activeSubjects = subjects.filter(subject => !subject.is_cancelled);
  const cancelledSubjects = subjects.filter(subject => subject.is_cancelled);
  const subjectDateCounts = useMemo(() => {
    return subjects.reduce<Record<string, number>>((counts, subject) => {
      if (subject.is_cancelled) return counts;
      if (subject.exam_date) {
        counts[subject.exam_date] = (counts[subject.exam_date] || 0) + 1;
      }
      return counts;
    }, {});
  }, [subjects]);
  const calendarDays = useMemo(() => {
    const firstOfMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), 1);
    const firstDay = new Date(firstOfMonth);
    firstDay.setDate(firstOfMonth.getDate() - firstOfMonth.getDay());
    return Array.from({ length: 42 }, (_, index) => {
      const date = new Date(firstDay);
      date.setDate(firstDay.getDate() + index);
      return {
        date,
        key: getDateKey(date),
        inCurrentMonth: date.getMonth() === calendarMonth.getMonth(),
      };
    });
  }, [calendarMonth]);
  const selectedDateSubjects = activeSubjects.filter(
    subject => subject.exam_date === selectedCalendarDate
  );
  const categoryWeightage = getCategoryWeightage(selectedExamType);
  const selectedMarkingScheme = selectedExamFormat?.marking_scheme || 'combined';
  const showPracticalMarks =
    selectedMarkingScheme === 'practical' || selectedMarkingScheme === 'combined';
  const roomAutocompleteOptions = useMemo(
    () =>
      classrooms.map(classroom => {
        const label = getRoomOptionLabel(classroom);
        return { id: classroom.id, value: label, label };
      }),
    [classrooms]
  );
  const instructorAutocompleteOptions = useMemo(
    () =>
      staffOptions.map(staff => ({
        id: staff.id,
        value: staff.name,
        label: getStaffOptionLabel(staff),
      })),
    [staffOptions]
  );
  const markFields = [
    ['max_marks', 'Total marks'],
    ['passing_marks', 'Passing marks'],
    ...(showPracticalMarks ? [['practical_marks', 'Practical marks'] as const] : []),
    ['weightage', 'Weightage percentage'],
  ] as const;

  useEffect(() => {
    let active = true;
    setIsLoadingOptions(true);
    Promise.all([getCourseOptions(), getExamTypes(), getExamFormats()])
      .then(([courseOptions, types, formats]) => {
        if (!active) return;
        setCourses(courseOptions);
        setExamTypes(types);
        setExamFormats(formats);
      })
      .catch(error => {
        if (!active) return;
        const message =
          error instanceof Error ? error.message : 'Unable to load exam configuration options';
        setLoadError(message);
        void showError('Load Failed', message);
      })
      .finally(() => {
        if (active) setIsLoadingOptions(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    getClassrooms()
      .then(items => {
        if (active) setClassrooms(items.filter(classroom => classroom.is_active));
      })
      .catch(error => {
        if (active) {
          setClassroomOptionsError(
            error instanceof Error ? error.message : 'Unable to load classroom options'
          );
        }
      })
      .finally(() => {
        if (active) setIsLoadingClassrooms(false);
      });
    getEnquiryStaffOptions()
      .then(options => {
        if (active) setStaffOptions(options);
      })
      .catch(error => {
        if (active) {
          setStaffOptionsError(
            error instanceof Error ? error.message : 'Unable to load staff options'
          );
        }
      })
      .finally(() => {
        if (active) setIsLoadingStaffOptions(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!examFormats.length || examFormats.some(format => format.name === examFormat)) return;
    setExamFormat(getDefaultExamFormat(examFormats, initialExamFormatId));
  }, [examFormats, examFormat, initialExamFormatId]);

  useEffect(() => {
    let active = true;
    setLoadError('');
    setCourseSubjects([]);
    setBatches([]);
    setBatchId('');
    setSubjects([]);
    setExamTypeId('');
    setValidationError('');
    if (!courseId) {
      setIsLoadingCourseDetails(false);
      return () => {
        active = false;
      };
    }

    setIsLoadingCourseDetails(true);
    Promise.all([getCourseById(courseId), getCourseBatches(courseId)])
      .then(([course, courseBatches]) => {
        if (!active) return;
        setCourseSubjects(course.subjects || []);
        setBatches(courseBatches);
      })
      .catch(error => {
        if (!active) return;
        const message =
          error instanceof Error ? error.message : 'Unable to load course subjects and batches';
        setLoadError(message);
        void showError('Load Failed', message);
      })
      .finally(() => {
        if (active) setIsLoadingCourseDetails(false);
      });
    return () => {
      active = false;
    };
  }, [courseId]);

  useEffect(() => {
    if (
      isLoadingOptions ||
      !initialExamTypeId ||
      initialBatchId ||
      courseId !== initialCourseId ||
      !availableExamTypes.some(type => type.id === initialExamTypeId)
    ) {
      return;
    }
    setExamTypeId(initialExamTypeId);
  }, [
    availableExamTypes,
    courseId,
    initialBatchId,
    initialCourseId,
    initialExamTypeId,
    isLoadingOptions,
  ]);

  useEffect(() => {
    if (
      !pendingEditSelection ||
      isLoadingCourseDetails ||
      pendingEditSelection.course_id !== courseId
    ) {
      return;
    }
    if (
      pendingEditSelection.batch_id &&
      !batches.some(batch => batch.id === pendingEditSelection.batch_id)
    ) {
      setLoadError('The saved configuration batch is no longer available for this course.');
      setPendingEditSelection(null);
      return;
    }
    setBatchId(pendingEditSelection.batch_id || '');
    setExamTypeId(pendingEditSelection.exam_type_id);
    setPendingEditSelection(null);
  }, [batches, courseId, isLoadingCourseDetails, pendingEditSelection]);

  useEffect(() => {
    if (
      !isLoadingOptions &&
      examTypeId &&
      !availableExamTypes.some(item => item.id === examTypeId)
    ) {
      setExamTypeId('');
      setSubjects([]);
    }
  }, [academicYear, availableExamTypes, examTypeId, isLoadingOptions]);

  useEffect(() => {
    if (!courseId || !courseSubjects.length) {
      setIsLoadingConfiguration(false);
      setSubjects([]);
      setSettings(defaultSettings);
      return;
    }
    if (!examTypeId) {
      setIsLoadingConfiguration(false);
      setExamFormat(getDefaultExamFormat(examFormats, initialExamFormatId));
      setSettings(defaultSettings);
      setSubjects(
        createSubjectRows(
          courseSubjects,
          availableExamTypes.find(item => item.id === examTypeId)
        )
      );
      return;
    }

    let active = true;
    setIsLoadingConfiguration(true);
    setLoadError('');
    getExamConfiguration({
      exam_title: examTitle.trim() || null,
      academic_year: academicYear,
      course_id: courseId,
      batch_id: batchId || null,
      exam_type_id: examTypeId,
    })
      .then(configuration => {
        if (!active) return;
        if (!configuration) {
          setExamFormat(getDefaultExamFormat(examFormats, initialExamFormatId));
          setSettings(defaultSettings);
          setSubjects(
            createSubjectRows(
              courseSubjects,
              availableExamTypes.find(item => item.id === examTypeId)
            )
          );
          return;
        }

        setExamFormat(configuration.exam_format);
        setSettings({
          calculate_percentage: configuration.calculate_percentage,
          enable_student_ranking: configuration.enable_student_ranking,
          grading_system: configuration.grading_system,
          allow_supplementary_exam: configuration.allow_supplementary_exam,
          result_publishing: configuration.result_publishing,
        });
        const subjectNames = new Map(courseSubjects.map(subject => [subject.id, subject.name]));
        setSubjects(
          mergeCourseSubjectRows(
            courseSubjects,
            availableExamTypes.find(item => item.id === examTypeId),
            configuration.subjects
          ).map(subject => ({
            ...subject,
            name: subjectNames.get(subject.subject_id) || subject.name,
          }))
        );
      })
      .catch(error => {
        if (!active) return;
        const message =
          error instanceof Error ? error.message : 'Unable to load saved configuration';
        setLoadError(message);
        void showError('Load Failed', message);
      })
      .finally(() => {
        if (active) setIsLoadingConfiguration(false);
      });
    return () => {
      active = false;
    };
  }, [
    academicYear,
    batchId,
    courseId,
    courseSubjects,
    examTitle,
    examTypeId,
    availableExamTypes,
    examFormats,
    initialExamFormatId,
  ]);

  const updateSubject = <K extends keyof ExamConfigurationSubject>(
    subjectId: string,
    field: K,
    value: ExamConfigurationSubject[K]
  ) => {
    setSubjects(current =>
      current.map(subject => {
        if (subject.subject_id !== subjectId) return subject;
        if (field === 'max_marks') {
          const maxMarks = Number(value);
          if (selectedMarkingScheme === 'theory') {
            return { ...subject, max_marks: maxMarks, theory_marks: maxMarks, practical_marks: 0 };
          }
          if (selectedMarkingScheme === 'practical') {
            return { ...subject, max_marks: maxMarks, theory_marks: 0, practical_marks: maxMarks };
          }
          const practicalMarks = Math.min(subject.practical_marks, maxMarks);
          return {
            ...subject,
            max_marks: maxMarks,
            theory_marks: maxMarks - practicalMarks,
            practical_marks: practicalMarks,
          };
        }
        if (field === 'practical_marks') {
          const practicalMarks = Number(value);
          return {
            ...subject,
            practical_marks: practicalMarks,
            theory_marks:
              selectedMarkingScheme === 'combined' ? subject.max_marks - practicalMarks : 0,
          };
        }
        return { ...subject, [field]: value };
      })
    );
    setValidationError('');
  };

  const handleCancelSubject = async (subjectId: string) => {
    const subject = subjects.find(item => item.subject_id === subjectId);
    if (!subject || subject.is_cancelled) return;
    if (activeSubjects.length <= 1) {
      setValidationError('At least one subject exam must remain active.');
      return;
    }

    const confirmed = await showConfirm(
      'Cancel this subject exam?',
      `${subject.name} will be removed from this exam configuration.`,
      'Cancel Subject Exam'
    );
    if (!confirmed) return;

    setSubjects(current =>
      rebalanceSubjectWeightage(
        current.map(item =>
          item.subject_id === subjectId ? { ...item, is_cancelled: true, weightage: 0 } : item
        ),
        categoryWeightage
      )
    );
    setValidationError('');
  };

  const handleRestoreSubject = (subjectId: string) => {
    setSubjects(current =>
      rebalanceSubjectWeightage(
        current.map(item =>
          item.subject_id === subjectId ? { ...item, is_cancelled: false } : item
        ),
        categoryWeightage,
        subjectId
      )
    );
    setValidationError('');
  };

  const handleExamFormatChange = (formatName: string) => {
    const format = examFormats.find(item => item.name === formatName);
    if (!format) return;
    setExamFormat(formatName);
    setSubjects(current =>
      current.map(subject => {
        if (format.marking_scheme === 'theory') {
          return { ...subject, theory_marks: subject.max_marks, practical_marks: 0 };
        }
        if (format.marking_scheme === 'practical') {
          return { ...subject, theory_marks: 0, practical_marks: subject.max_marks };
        }
        const theoryMarks = Math.round(subject.max_marks * 0.7);
        return {
          ...subject,
          theory_marks: theoryMarks,
          practical_marks: subject.max_marks - theoryMarks,
        };
      })
    );
    setValidationError('');
  };

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setValidationError('');
    if (!courseId || !examTypeId) {
      setValidationError('A course and examination are required before saving.');
      return;
    }
    if (!examFormats.some(format => format.name === examFormat)) {
      setValidationError('Select an available exam type before saving.');
      return;
    }
    if (activeSubjects.length === 0) {
      setValidationError('Add at least one subject to the configuration.');
      return;
    }
    const examDates = activeSubjects
      .map(subject => subject.exam_date)
      .filter((date): date is string => Boolean(date));
    if (new Set(examDates).size !== examDates.length) {
      setValidationError('Each subject must have a different exam date.');
      return;
    }
    const hasIncompleteSchedule = activeSubjects.some(subject => {
      const hasAnyTime = Boolean(subject.start_time) || Boolean(subject.end_time);
      return (
        hasAnyTime && (!subject.start_time || !subject.end_time || subject.duration_minutes == null)
      );
    });
    if (hasIncompleteSchedule) {
      setValidationError('Enter start time, end time and hours together for each subject.');
      return;
    }
    const hasInvalidSchedule = activeSubjects.some(subject => {
      if (
        subject.duration_minutes != null &&
        (subject.duration_minutes < 15 || subject.duration_minutes > 720)
      ) {
        return true;
      }
      if (!subject.start_time || !subject.end_time || subject.duration_minutes == null)
        return false;
      const duration = getTimeInMinutes(subject.end_time) - getTimeInMinutes(subject.start_time);
      return duration <= 0 || duration !== subject.duration_minutes;
    });
    if (hasInvalidSchedule) {
      setValidationError('Each subject’s hours must match its start and end times.');
      return;
    }
    if (
      activeSubjects.some(
        subject =>
          subject.max_marks <= 0 ||
          subject.passing_marks < 0 ||
          subject.passing_marks > subject.max_marks ||
          subject.theory_marks < 0 ||
          subject.practical_marks < 0 ||
          Math.abs(subject.theory_marks + subject.practical_marks - subject.max_marks) > 0.01
      )
    ) {
      setValidationError(
        'Each subject needs valid marks, and theory plus practical marks must equal max marks.'
      );
      return;
    }
    const totalWeightage = activeSubjects.reduce((total, subject) => total + subject.weightage, 0);
    if (
      Math.abs(totalWeightage - categoryWeightage) > 0.01 &&
      Math.abs(totalWeightage - 100) > 0.01
    ) {
      setValidationError(
        `Subject weightages must total ${categoryWeightage}% (the selected category weightage). Current total: ${totalWeightage.toFixed(2)}%.`
      );
      return;
    }

    setIsSaving(true);
    try {
      await saveExamConfiguration({
        exam_title: examTitle.trim() || null,
        academic_year: academicYear,
        course_id: courseId,
        batch_id: batchId || null,
        exam_type_id: examTypeId,
        exam_format: examFormat,
        settings,
        subjects: subjects.map(
          ({
            subject_id,
            is_cancelled,
            exam_date,
            start_time,
            end_time,
            duration_minutes,
            room,
            invigilator,
            max_marks,
            passing_marks,
            theory_marks,
            practical_marks,
            weightage,
          }) => ({
            subject_id,
            is_cancelled: Boolean(is_cancelled),
            exam_date: exam_date || null,
            start_time: start_time || null,
            end_time: end_time || null,
            duration_minutes: duration_minutes ?? null,
            room: room?.trim() || null,
            invigilator: invigilator?.trim() || null,
            max_marks,
            passing_marks,
            theory_marks,
            practical_marks,
            weightage,
          })
        ),
      });
      setPendingEditSelection(null);
      void showSuccess('Configuration Saved', 'Subject-wise examination settings have been saved.');
    } catch (error) {
      void showError(
        'Save Failed',
        error instanceof Error ? error.message : 'Unable to save exam configuration'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      <PageMeta title="Subject-wise Examination Configuration" />
      <main className="space-y-5">
        <div className="flex flex-wrap items-start justify-end gap-3">
          {!hasExamListContext && (
            <label className="block text-xs font-medium text-default-600">
              Academic Year
              <SearchableSelect
                className="form-input mt-1 w-full sm:w-48"
                value={academicYear}
                onChange={event => {
                  setAcademicYear(event.target.value);
                  setExamTypeId('');
                  setSubjects([]);
                }}
              >
                {academicYears.map(year => (
                  <option key={year} value={year}>
                    {year}
                  </option>
                ))}
              </SearchableSelect>
            </label>
          )}
        </div>

        {loadError && (
          <p
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {loadError}
          </p>
        )}

        {!hasExamListContext && (
          <section className="card grid gap-4 p-4 sm:grid-cols-2 xl:grid-cols-4">
            <label className="block text-sm font-medium text-default-800">
              Course
              <SearchableSelect
                className="form-input mt-1.5 w-full"
                value={courseId}
                disabled={isLoadingOptions}
                onChange={event => setCourseId(event.target.value)}
              >
                <option value="">Select a course</option>
                {courses.map(course => (
                  <option key={course.id} value={course.id}>
                    {course.name}
                  </option>
                ))}
              </SearchableSelect>
            </label>
            <label className="block text-sm font-medium text-default-800">
              Batch (optional)
              <SearchableSelect
                className="form-input mt-1.5 w-full"
                value={batchId}
                disabled={
                  !courseId ||
                  isLoadingCourseDetails ||
                  batches.length === 0
                }
                onChange={event => setBatchId(event.target.value)}
              >
                <option value="">All batches (course-wide)</option>
                {batches.map(batch => (
                  <option key={batch.id} value={batch.id}>
                    {batch.name}
                  </option>
                ))}
              </SearchableSelect>
            </label>
            <label className="block text-sm font-medium text-default-800">
              Examination
              <SearchableSelect
                className="form-input mt-1.5 w-full"
                value={examTypeId}
                disabled={!academicYear || availableExamTypes.length === 0}
                onChange={event => setExamTypeId(event.target.value)}
              >
                <option value="">Select an examination</option>
                {availableExamTypes.map(type => (
                  <option key={type.id} value={type.id}>
                    {type.name}
                  </option>
                ))}
              </SearchableSelect>
            </label>
            <label className="block text-sm font-medium text-default-800">
              Exam Type
              <SearchableSelect
                className="form-input mt-1.5 w-full"
                value={examFormat}
                onChange={event => handleExamFormatChange(event.target.value)}
              >
                <option value="">Select an exam type</option>
                {examFormats.map(format => (
                  <option key={format.id} value={format.name}>
                    {format.name}
                  </option>
                ))}
              </SearchableSelect>
            </label>
          </section>
        )}

        {!hasExamListContext && (
          <section className="grid gap-3 rounded-xl border border-primary/10 bg-primary/5 p-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              ['Course', selectedCourse?.name],
              ['Batch', selectedBatch?.name],
              ['Examination', selectedExamType?.name],
              ['Exam Type', examFormat],
            ].map(([label, value]) => (
              <div key={label}>
                <p className="text-xs font-medium text-default-500">{label}</p>
                <p className="mt-1 text-sm font-semibold text-default-900">
                  {value || 'Select above'}
                </p>
              </div>
            ))}
          </section>
        )}

        <form onSubmit={event => void handleSave(event)}>
            <section className="card mb-4 grid gap-4 p-4 sm:grid-cols-2 xl:grid-cols-4">
              <div>
                <p className="text-xs font-medium text-default-500">Exam Name</p>
                <p className="mt-1 font-semibold text-default-900">
                  {examTitle || '—'}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-default-500">Course</p>
                <p className="mt-1 font-semibold text-default-900">{selectedCourse?.name || '—'}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-default-500">Examination</p>
                <p className="mt-1 font-semibold text-default-900">
                  {selectedExamType?.name || '—'}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-default-500">Exam Type</p>
                <p className="mt-1 font-semibold text-default-900">
                  {selectedExamFormat?.name || examFormat || '—'}
                </p>
              </div>
            </section>
            <div className="w-full min-w-0">
              <div className="grid items-start gap-4 xl:grid-cols-[280px_minmax(0,1fr)]">
                <section className="card p-4" aria-label="Subject exam calendar">
                  <div className="mb-3 flex items-center justify-between">
                    <button
                      type="button"
                      aria-label="Previous month"
                      onClick={() =>
                        setCalendarMonth(
                          current => new Date(current.getFullYear(), current.getMonth() - 1, 1)
                        )
                      }
                      className="btn size-8 bg-white text-default-600"
                    >
                      <LuChevronLeft className="size-4" />
                    </button>
                    <h2 className="font-semibold text-default-900">
                      {new Intl.DateTimeFormat(undefined, {
                        month: 'long',
                        year: 'numeric',
                      }).format(calendarMonth)}
                    </h2>
                    <button
                      type="button"
                      aria-label="Next month"
                      onClick={() =>
                        setCalendarMonth(
                          current => new Date(current.getFullYear(), current.getMonth() + 1, 1)
                        )
                      }
                      className="btn size-8 bg-white text-default-600"
                    >
                      <LuChevronRight className="size-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-7 text-center text-xs text-default-500">
                    {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
                      <span key={day} className="py-2">
                        {day}
                      </span>
                    ))}
                    {calendarDays.map(({ date, key, inCurrentMonth }) => {
                      const count = subjectDateCounts[key] || 0;
                      const selected = selectedCalendarDate === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          aria-label={`${date.toLocaleDateString()}${
                            count ? `, ${count} subject exams` : ''
                          }`}
                          aria-pressed={selected}
                          onClick={() =>
                            setSelectedCalendarDate(current => (current === key ? '' : key))
                          }
                          className={`relative mx-auto flex size-8 items-center justify-center rounded-full text-xs transition ${
                            selected
                              ? 'bg-primary text-white'
                              : inCurrentMonth
                                ? 'text-default-800 hover:bg-primary/10'
                                : 'text-default-300 hover:bg-default-50'
                          }`}
                        >
                          {date.getDate()}
                          {count > 0 && (
                            <span
                              className={`absolute -right-0.5 -top-0.5 size-2 rounded-full ${
                                selected ? 'bg-white' : 'bg-primary'
                              }`}
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                  {selectedCalendarDate && (
                    <div className="mt-3 border-t border-default-100 pt-3">
                      <p className="text-xs font-medium text-default-700">
                        {getDateFromKey(selectedCalendarDate).toLocaleDateString()}
                      </p>
                      {selectedDateSubjects.length > 0 ? (
                        <ul className="mt-1 space-y-1 text-xs text-default-600">
                          {selectedDateSubjects.map(subject => (
                            <li key={subject.subject_id}>{subject.name}</li>
                          ))}
                        </ul>
                      ) : (
                        <p className="mt-1 text-xs text-default-500">No subject exams scheduled.</p>
                      )}
                    </div>
                  )}
                  <p className="mt-3 text-xs text-default-500">
                    Days with a dot have scheduled subject exams.
                  </p>
                </section>

                <section className="card min-w-0 overflow-hidden">
                  <div className="border-b border-default-200 px-4 py-3">
                    <div>
                      <h2 className="font-semibold text-default-900">Subjects Configuration</h2>
                      <p className="mt-0.5 text-xs text-default-500">
                        Course subjects are preloaded. Set each subject’s schedule, venue,
                        invigilator, marks and weightage, or cancel it for this exam.
                      </p>
                    </div>
                  </div>

                  {(classroomOptionsError || staffOptionsError) && (
                    <p
                      role="alert"
                      className="border-b border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700"
                    >
                      {[classroomOptionsError, staffOptionsError].filter(Boolean).join('. ')}
                    </p>
                  )}

                  {isLoadingConfiguration ? (
                    <p className="py-10 text-center text-sm text-default-500">
                      Loading configuration...
                    </p>
                  ) : !courseId ? (
                    <p className="px-4 py-10 text-center text-sm text-default-500">
                      Select a course to load its subjects.
                    </p>
                  ) : isLoadingCourseDetails ? (
                    <p className="px-4 py-10 text-center text-sm text-default-500">
                      Loading course subjects...
                    </p>
                  ) : subjects.length === 0 ? (
                    <p className="px-4 py-10 text-center text-sm text-default-500">
                      No subjects are assigned to this course. Assign subjects to the course first.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-start text-sm">
                        <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                          <tr>
                            <th className="px-3 py-2.5">#</th>
                            <th className="px-3 py-2.5">Subject</th>
                            <th className="px-3 py-2.5">Exam Date</th>
                            <th className="px-3 py-2.5">Start Time</th>
                            <th className="px-3 py-2.5">End Time</th>
                            <th className="px-3 py-2.5">Hours</th>
                            <th className="px-3 py-2.5">Room / Venue</th>
                            <th className="px-3 py-2.5">Instructor</th>
                            <th className="px-3 py-2.5">Total Marks</th>
                            <th className="px-3 py-2.5">Passing Marks</th>
                            {showPracticalMarks && <th className="px-3 py-2.5">Practical Marks</th>}
                            <th className="px-3 py-2.5">Weightage (%)</th>
                            <th className="min-w-[190px] px-3 py-2.5">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-default-100 text-sm text-default-800">
                          {activeSubjects.length === 0 && (
                            <tr>
                              <td
                                colSpan={12 + (showPracticalMarks ? 1 : 0)}
                                className="px-4 py-8 text-center text-sm text-default-500"
                              >
                                All subject exams are cancelled. Restore a subject to continue.
                              </td>
                            </tr>
                          )}
                          {activeSubjects.map((subject, index) => (
                            <tr key={subject.subject_id}>
                              <td className="px-3 py-2.5 text-default-500">{index + 1}</td>
                              <td className="px-3 py-2.5 font-medium text-default-900">
                                {subject.name}
                              </td>
                              <td className="px-2 py-2">
                                <label
                                  className="sr-only"
                                  htmlFor={`${subject.subject_id}-exam-date`}
                                >
                                  {subject.name} exam date
                                </label>
                                <input
                                  id={`${subject.subject_id}-exam-date`}
                                  type="date"
                                  className="form-input w-36 px-2 py-1.5 text-sm"
                                  value={subject.exam_date || ''}
                                  onChange={event =>
                                    updateSubject(
                                      subject.subject_id,
                                      'exam_date',
                                      event.target.value || null
                                    )
                                  }
                                />
                              </td>
                              {(
                                [
                                  ['start_time', 'Start time'],
                                  ['end_time', 'End time'],
                                ] as const
                              ).map(([field, label]) => (
                                <td key={field} className="px-2 py-2">
                                  <label
                                    className="sr-only"
                                    htmlFor={`${subject.subject_id}-${field}`}
                                  >
                                    {subject.name} {label}
                                  </label>
                                  <input
                                    id={`${subject.subject_id}-${field}`}
                                    type="time"
                                    className="form-input w-32 px-2 py-1.5 text-sm"
                                    value={subject[field] || ''}
                                    onChange={event =>
                                      updateSubject(
                                        subject.subject_id,
                                        field,
                                        event.target.value || null
                                      )
                                    }
                                  />
                                </td>
                              ))}
                              <td className="px-2 py-2">
                                <label
                                  className="sr-only"
                                  htmlFor={`${subject.subject_id}-duration`}
                                >
                                  {subject.name} duration in hours
                                </label>
                                <input
                                  id={`${subject.subject_id}-duration`}
                                  type="number"
                                  min="0.25"
                                  max="12"
                                  step="0.25"
                                  className="form-input w-24 px-2 py-1.5 text-sm"
                                  value={
                                    subject.duration_minutes == null
                                      ? ''
                                      : subject.duration_minutes / 60
                                  }
                                  onChange={event =>
                                    updateSubject(
                                      subject.subject_id,
                                      'duration_minutes',
                                      event.target.value
                                        ? Math.round(Number(event.target.value) * 60)
                                        : null
                                    )
                                  }
                                />
                              </td>
                              <td className="px-2 py-2">
                                <label className="sr-only" htmlFor={`${subject.subject_id}-room`}>
                                  {subject.name} room or venue
                                </label>
                                <AutocompleteTextField
                                  id={`${subject.subject_id}-room`}
                                  value={subject.room || ''}
                                  options={roomAutocompleteOptions}
                                  isLoading={isLoadingClassrooms}
                                  placeholder="Search rooms"
                                  emptyText="No active rooms available"
                                  noResultsText="No matching room found"
                                  className="form-input w-48 px-2 py-1.5 text-sm"
                                  onChange={value =>
                                    updateSubject(
                                      subject.subject_id,
                                      'room',
                                      value
                                    )
                                  }
                                />
                              </td>
                              <td className="px-2 py-2">
                                <label
                                  className="sr-only"
                                  htmlFor={`${subject.subject_id}-invigilator`}
                                >
                                  {subject.name} instructor or invigilator
                                </label>
                                <AutocompleteTextField
                                  id={`${subject.subject_id}-invigilator`}
                                  value={subject.invigilator || ''}
                                  options={instructorAutocompleteOptions}
                                  isLoading={isLoadingStaffOptions}
                                  placeholder="Search instructors"
                                  emptyText="No active staff available"
                                  noResultsText="No matching instructor found"
                                  className="form-input w-64 px-2 py-1.5 text-sm"
                                  onChange={value =>
                                    updateSubject(
                                      subject.subject_id,
                                      'invigilator',
                                      value
                                    )
                                  }
                                />
                              </td>
                              {markFields.map(([field, label]) => (
                                <td key={field} className="px-2 py-2">
                                  <label
                                    className="sr-only"
                                    htmlFor={`${subject.subject_id}-${field}`}
                                  >
                                    {subject.name} {label}
                                  </label>
                                  <input
                                    id={`${subject.subject_id}-${field}`}
                                    type="number"
                                    min="0"
                                    max={
                                      field === 'weightage'
                                        ? 100
                                        : field === 'practical_marks'
                                          ? subject.max_marks
                                          : 100000
                                    }
                                    step="0.01"
                                    className="form-input w-24 px-2 py-1.5 text-sm"
                                    value={subject[field]}
                                    onChange={event =>
                                      updateSubject(
                                        subject.subject_id,
                                        field,
                                        Number(event.target.value)
                                      )
                                    }
                                  />
                                </td>
                              ))}
                              <td className="px-2 py-2">
                                <div className="flex items-center gap-1.5 whitespace-nowrap">
                                  <button
                                    type="button"
                                    aria-label={`Cancel ${subject.name} exam`}
                                    title="Cancel subject exam"
                                    disabled={activeSubjects.length <= 1}
                                    onClick={() => void handleCancelSubject(subject.subject_id)}
                                    className="btn h-8 gap-1 whitespace-nowrap border border-red-200 bg-white px-2 text-xs text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
                                  >
                                    <LuTrash2 className="size-3.5" />
                                    Cancel
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  {cancelledSubjects.length > 0 && (
                    <div className="border-t border-default-100 px-4 py-3">
                      <p className="mb-2 text-xs font-medium text-default-600">
                        Cancelled subject exams
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {cancelledSubjects.map(subject => (
                          <button
                            key={subject.subject_id}
                            type="button"
                            onClick={() => handleRestoreSubject(subject.subject_id)}
                            className="btn h-8 gap-1 border border-default-200 bg-white px-2 text-xs text-default-700"
                          >
                            <LuPlus className="size-3.5" />
                            Restore {subject.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {subjects.length > 0 && (
                    <p className="border-t border-default-100 px-4 py-2.5 text-xs text-default-500">
                      Total subject weightage:{' '}
                      {activeSubjects
                        .reduce((total, subject) => total + subject.weightage, 0)
                        .toFixed(2)}
                      %
                    </p>
                  )}
                </section>
              </div>
            </div>

            {validationError && (
              <p
                role="alert"
                className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
              >
                {validationError}
              </p>
            )}
            <footer className="mt-4 flex flex-wrap justify-end gap-3">
              <button
                type="button"
                onClick={() => navigate('/students/exams')}
                className="btn border border-default-200 bg-white text-default-700"
              >
                <LuChevronLeft className="me-1.5 size-4" />
                Back
              </button>
              <button
                type="submit"
                disabled={
                  isSaving ||
                  isLoadingConfiguration ||
                  isLoadingOptions
                }
                className="btn inline-flex items-center bg-primary text-white disabled:opacity-60"
              >
                <LuSave className="me-1.5 size-4" />
                {isSaving ? 'Saving...' : 'Save Configuration'}
              </button>
            </footer>
          </form>

      </main>
    </>
  );
};

export default ExamConfigurationPage;
