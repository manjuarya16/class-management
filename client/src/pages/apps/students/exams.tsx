import { useCallback, useEffect, useMemo, useState } from 'react';
import SearchableSelect from '@/components/SearchableSelect';
import { Link, useNavigate } from 'react-router-dom';
import { createPortal } from 'react-dom';
import {
  LuCalendarDays,
  LuClock3,


  LuCheck,
  LuClipboardCheck,
  LuAward,
  LuEllipsis,
  LuFileText,
  LuFilter,
  LuGlobe,
  LuIdCard,
  LuSearch,
  LuSettings,
  LuUsers,
  LuPencil,
  LuPlus,
  LuTrash2,
  LuRefreshCw,
} from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import Pagination, { DEFAULT_PAGE_SIZE } from '@/components/Pagination';
import { type CourseOption } from '@/interfaces/courseInterface';
import { useCourseStore } from '@/store';
const getCourseById = (id: string) => useCourseStore.getState().fetchCourseById(id);
const getCourseOptions = () => useCourseStore.getState().fetchCourseOptions();
import { getExamTypes, type ExamType } from '@/services/examTypeService';
import { getExamFormats, type ExamFormat } from '@/services/examFormatService';
import {
  getExamConfigurations,
  type ExamConfigurationListItem,
} from '@/services/examConfigurationService';
import { createStudentExamSchedules, deleteStudentExamDraft, deleteStudentExam, getStudentExams, setStudentExamScheduled } from '@/store/studentStore';
import type { StudentExamSchedule } from '@/interfaces/studentInterface';
import { showConfirm, showError, showSuccess } from '@/utils/swal';
import { type Branch } from '@/interfaces/branchInterface';
import { useBranchStore } from '@/store';
const getBranches = (params?: { for_dropdown?: boolean; for_transfer?: boolean }) => useBranchStore.getState().fetchBranches(params);
import { usePermissions } from '@/utils/permissions';

const pageSize = DEFAULT_PAGE_SIZE;

const getExamDisplayStatus = (exam: StudentExamSchedule) => {
  if (exam.status === 'draft') return 'Draft';
  if (exam.status === 'published' || exam.workflow_results_published) return 'Completed';
  if (exam.status === 'scheduled') return 'Scheduled';
  if (exam.exam_status === 'active') return 'Active';
  if (exam.exam_status === 'inactive') return 'Inactive';
  return 'Scheduled';
};

const getLocalDate = (value: string) => {
  const [year, month, day] = value.slice(0, 10).split('-').map(Number);
  return new Date(year, month - 1, day);
};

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

const StudentExamsPage = () => {
  const { can, isBranchRestricted, branchIds } = usePermissions();
  const canAddExam = can('examinations', 'can_add');
  const canEditExams = can('examinations', 'can_edit');

  const navigate = useNavigate();
  const [exams, setExams] = useState<StudentExamSchedule[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchFilter, setBranchFilter] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [preparingExamId, setPreparingExamId] = useState<string | null>(null);
  const [updatingStatusExamId, setUpdatingStatusExamId] = useState<string | null>(null);
  const [courses, setCourses] = useState<CourseOption[]>([]);
  const [courseSubjectCounts, setCourseSubjectCounts] = useState<Record<string, number>>({});
  const [categories, setCategories] = useState<ExamType[]>([]);
  const [examFormats, setExamFormats] = useState<ExamFormat[]>([]);
  const [examConfigurations, setExamConfigurations] = useState<ExamConfigurationListItem[]>([]);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [examTypeFilter, setExamTypeFilter] = useState('all');
  const [academicYearFilter, setAcademicYearFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [courseFilter, setCourseFilter] = useState('all');
  const [batchFilter, setBatchFilter] = useState('all');
  const [formatFilter, setFormatFilter] = useState('all');
  const [showMoreFilters, setShowMoreFilters] = useState(false);
  const [actionMenuExamId, setActionMenuExamId] = useState<string | null>(null);
  const [actionMenuPosition, setActionMenuPosition] = useState({ top: 0, right: 12 });

  const loadExams = useCallback(async () => {
    setIsLoading(true);
    try {
      const list = await getStudentExams(branchFilter ? { branch_id: branchFilter } : undefined);
      setExams(list);
    } catch (err: unknown) {
      void showError('Load Failed', err instanceof Error ? err.message : 'Unable to load exams');
    } finally {
      setIsLoading(false);
    }
  }, [branchFilter]);

  useEffect(() => {
    void loadExams();
  }, [loadExams]);

  useEffect(() => {
    getBranches({ for_dropdown: true })
      .then(setBranches)
      .catch(() => undefined);
  }, [isBranchRestricted, branchIds]);

  useEffect(() => {
    let active = true;
    const reportLoadError = (error: unknown) => {
      if (active) {
        void showError(
          'Load Failed',
          error instanceof Error ? error.message : 'Unable to load exam list details'
        );
      }
    };
    getCourseOptions()
      .then(items => {
        if (active) setCourses(items);
      })
      .catch(reportLoadError);
    getExamTypes()
      .then(items => {
        if (active) setCategories(items.filter(item => item.status === 'active'));
      })
      .catch(reportLoadError);
    getExamFormats()
      .then(items => {
        if (active) setExamFormats(items);
      })
      .catch(reportLoadError);
    getExamConfigurations()
      .then(items => {
        if (active) setExamConfigurations(items);
      })
      .catch(reportLoadError);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const courseIds = [
      ...new Set(exams.map(exam => exam.course_id).filter((id): id is string => Boolean(id))),
    ].filter(id => courseSubjectCounts[id] === undefined);
    if (courseIds.length === 0) return;

    Promise.all(
      courseIds.map(async id => {
        try {
          const course = await getCourseById(id);
          return [id, course.subjects?.length || 0] as const;
        } catch (error: unknown) {
          if (active) {
            void showError(
              'Load Failed',
              error instanceof Error ? error.message : 'Unable to load course subjects'
            );
          }
          return null;
        }
      })
    ).then(results => {
      if (!active) return;
      const counts: Record<string, number> = {};
      results.forEach(result => {
        if (result) counts[result[0]] = result[1];
      });
      setCourseSubjectCounts(current => ({ ...current, ...counts }));
    });

    return () => {
      active = false;
    };
  }, [courseSubjectCounts, exams]);

  const groupedExams = useMemo(() => {
    const groups = new Map<string, StudentExamSchedule>();
    exams.forEach(exam => {
      const key = exam.status === 'draft' ? `draft:${exam.id}` : getExamGroupKey(exam);
      if (!groups.has(key)) groups.set(key, exam);
    });
    return [...groups.values()];
  }, [exams]);
  const filteredExams = useMemo(() => {
    const term = search.trim().toLowerCase();
    return groupedExams.filter(exam => {
      const matchesSearch =
        !term ||
        [
          exam.title,
          exam.exam_category_name,
          exam.course_name,
          exam.batch_name,
          exam.academic_year,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(term);
      const matchesType = examTypeFilter === 'all' || exam.exam_type_id === examTypeFilter;
      const matchesYear =
        academicYearFilter === 'all' || exam.academic_year === academicYearFilter;
      const matchesStatus =
        statusFilter === 'all' || getExamDisplayStatus(exam).toLowerCase() === statusFilter;
      const matchesCourse = courseFilter === 'all' || exam.course_id === courseFilter;
      const matchesBatch = batchFilter === 'all' || exam.batch_id === batchFilter;
      const matchesFormat = formatFilter === 'all' || exam.exam_format_id === formatFilter;
      return (
        matchesSearch &&
        matchesType &&
        matchesYear &&
        matchesStatus &&
        matchesCourse &&
        matchesBatch &&
        matchesFormat
      );
    });
  }, [
    academicYearFilter,
    batchFilter,
    courseFilter,
    examTypeFilter,
    formatFilter,
    groupedExams,
    search,
    statusFilter,
  ]);
  const examTypeOptions = useMemo(() => {
    const options = new Map<string, string>();
    groupedExams.forEach(exam => {
      if (exam.exam_type_id) {
        options.set(
          exam.exam_type_id,
          exam.exam_category_name ||
            categories.find(category => category.id === exam.exam_type_id)?.name ||
            'Examination'
        );
      }
    });
    return [...options.entries()].map(([id, name]) => ({ id, name }));
  }, [categories, groupedExams]);
  const academicYearOptions = useMemo(
    () => [...new Set(groupedExams.map(exam => exam.academic_year).filter((year): year is string => Boolean(year)))].sort(),
    [groupedExams]
  );
  const batchOptions = useMemo(() => {
    const options = new Map<string, string>();
    groupedExams.forEach(exam => {
      if (exam.batch_id) options.set(exam.batch_id, exam.batch_name || 'Batch');
    });
    return [...options.entries()].map(([id, name]) => ({ id, name }));
  }, [groupedExams]);
  const formatOptions = useMemo(() => {
    const options = new Map<string, string>();
    groupedExams.forEach(exam => {
      if (exam.exam_format_id) {
        options.set(
          exam.exam_format_id,
          examFormats.find(format => format.id === exam.exam_format_id)?.name || 'Exam format'
        );
      }
    });
    return [...options.entries()].map(([id, name]) => ({ id, name }));
  }, [examFormats, groupedExams]);
  const statusCounts = useMemo(
    () => ({
      total: groupedExams.length,
      draft: groupedExams.filter(exam => getExamDisplayStatus(exam) === 'Draft').length,
      scheduled: groupedExams.filter(exam => getExamDisplayStatus(exam) === 'Scheduled').length,
      active: groupedExams.filter(exam => getExamDisplayStatus(exam) === 'Active').length,
      completed: groupedExams.filter(exam => getExamDisplayStatus(exam) === 'Completed').length,
    }),
    [groupedExams]
  );
  const schedulesByExam = useMemo(() => {
    const groups = new Map<string, StudentExamSchedule[]>();
    exams
      .filter(exam => exam.status !== 'draft')
      .forEach(exam => {
        const key = getExamGroupKey(exam);
        groups.set(key, [...(groups.get(key) || []), exam]);
      });
    return groups;
  }, [exams]);
  const pageCount = Math.max(1, Math.ceil(filteredExams.length / pageSize));
  const pageExams = filteredExams.slice((page - 1) * pageSize, page * pageSize);

  const getExamDetails = (exam: StudentExamSchedule) => {
    const category = categories.find(item => item.id === exam.exam_type_id);
    const matchingConfigurations = examConfigurations.filter(
      configuration =>
        configuration.course_id === exam.course_id &&
        configuration.exam_type_id === exam.exam_type_id &&
        configuration.exam_title === exam.title &&
        (!exam.academic_year || configuration.academic_year === exam.academic_year)
    );
    const configuration =
      matchingConfigurations.find(item => item.batch_id === exam.batch_id) ||
      matchingConfigurations.find(item => item.batch_id === null);
    const configuredSubjects =
      configuration?.subjects.filter(subject => !subject.is_cancelled) || [];
    const examSchedules = schedulesByExam.get(getExamGroupKey(exam)) || [];
    const configuredDates = configuredSubjects
      .map(subject => subject.exam_date)
      .filter((date): date is string => Boolean(date))
      .map(date => date.slice(0, 10))
      .sort();
    const subjectDates =
      configuredDates.length > 0
        ? configuredDates
        : examSchedules
            .map(schedule => schedule.exam_date)
            .filter((date): date is string => Boolean(date))
            .map(date => date.slice(0, 10))
            .sort();
    const formatName =
      configuration?.exam_format ||
      examFormats.find(format => format.id === exam.exam_format_id)?.name ||
      '—';

    return {
      courseName:
        exam.course_name || courses.find(course => course.id === exam.course_id)?.name || '—',
      subjectCount: configuration
        ? configuredSubjects.length
        : examSchedules.length || courseSubjectCounts[exam.course_id || ''] || 0,
      examinationName: exam.exam_category_name || category?.name || '—',
      formatName,
      configuration,
      configuredSubjects,
      hasCompleteSchedule:
        configuredSubjects.length > 0 &&
        configuredSubjects.every(subject => {
          if (
            !subject.exam_date ||
            !subject.start_time ||
            !subject.end_time ||
            !Number.isInteger(subject.duration_minutes) ||
            !subject.room?.trim() ||
            !subject.invigilator?.trim()
          ) {
            return false;
          }
          const [startHour, startMinute] = subject.start_time.split(':').map(Number);
          const [endHour, endMinute] = subject.end_time.split(':').map(Number);
          return (
            endHour * 60 + endMinute - (startHour * 60 + startMinute) === subject.duration_minutes
          );
        }),
      startDate: subjectDates[0] ? getLocalDate(subjectDates[0]).toLocaleDateString('en-IN') : '—',
      endDate: subjectDates.length
        ? getLocalDate(subjectDates[subjectDates.length - 1]).toLocaleDateString('en-IN')
        : '—',
    };
  };

  useEffect(() => {
    setPage(current => Math.min(current, pageCount));
  }, [pageCount]);

  useEffect(() => {
    setPage(1);
  }, [
    academicYearFilter,
    batchFilter,
    courseFilter,
    examTypeFilter,
    formatFilter,
    search,
    statusFilter,
  ]);

  useEffect(() => {
    if (!actionMenuExamId) return;

    const closeOnOutsideClick = (event: MouseEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('[data-exam-actions]')) {
        setActionMenuExamId(null);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setActionMenuExamId(null);
    };
    const closeOnViewportChange = () => setActionMenuExamId(null);

    document.addEventListener('click', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    window.addEventListener('resize', closeOnViewportChange);
    window.addEventListener('scroll', closeOnViewportChange, true);
    return () => {
      document.removeEventListener('click', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
      window.removeEventListener('resize', closeOnViewportChange);
      window.removeEventListener('scroll', closeOnViewportChange, true);
    };
  }, [actionMenuExamId]);

  const handleExamAction = async (
    exam: StudentExamSchedule,
    details: ReturnType<typeof getExamDetails>,
    action: 'enrollments' | 'verify-results'
  ) => {
    let targetExamId = exam.id;
    if (exam.status === 'draft') {
      if (
        !exam.course_id ||
        !exam.exam_type_id ||
        !details.configuration ||
        !details.hasCompleteSchedule
      ) {
        void showError(
          'Subject Schedule Incomplete',
          'Complete and save every active subject schedule before opening attendance or results.'
        );
        return;
      }

      setPreparingExamId(exam.id);
      try {
        const scheduledExams = await createStudentExamSchedules({
          title: exam.title,
          exam_type_id: exam.exam_type_id,
          course_id: exam.course_id,
          batch_id: exam.batch_id || null,
          draft_id: exam.id,
          max_marks: exam.max_marks,
          passing_marks: exam.passing_marks,
          schedules: details.configuredSubjects.map(subject => ({
            subject_id: subject.subject_id,
            exam_date: subject.exam_date!.slice(0, 10),
            start_time: subject.start_time!.slice(0, 5),
            end_time: subject.end_time!.slice(0, 5),
            duration_minutes: subject.duration_minutes!,
            room: subject.room!.trim(),
            invigilator: subject.invigilator!.trim(),
          })),
        });
        const firstScheduledExam = scheduledExams[0];
        if (!firstScheduledExam) {
          throw new Error('No subject exams were created from the saved schedule.');
        }
        targetExamId = firstScheduledExam.id;
        setExams(current => [...current.filter(item => item.id !== exam.id), ...scheduledExams]);
      } catch (reason) {
        void showError(
          'Unable to Schedule Exam',
          reason instanceof Error ? reason.message : 'Unable to schedule the configured subjects.'
        );
        return;
      } finally {
        setPreparingExamId(null);
      }
    }

    navigate(`/students/exams/${encodeURIComponent(targetExamId)}/${action}`);
  };

  const handleSetExamScheduled = async (exam: StudentExamSchedule) => {
    const confirmed = await showConfirm(
      'Set exam as scheduled?',
      'The scheduled exam and its subject dates will be shown to eligible students.',
      'Set as Scheduled'
    );
    if (!confirmed) return;

    setUpdatingStatusExamId(exam.id);
    try {
      await setStudentExamScheduled(exam.id);
      const groupKey = getExamGroupKey(exam);
      setExams(current =>
        current.map(item =>
          item.status !== 'draft' && getExamGroupKey(item) === groupKey
            ? { ...item, status: 'scheduled' }
            : item
        )
      );
      void showSuccess('Exam Scheduled', 'Eligible students can now see this exam schedule.');
    } catch (error: unknown) {
      void showError(
        'Unable to Schedule Exam',
        error instanceof Error ? error.message : 'Unable to update exam status.'
      );
    } finally {
      setUpdatingStatusExamId(null);
    }
  };

  const handleDeleteExam = async (exam: StudentExamSchedule) => {
    const examsToDelete =
      exam.status === 'draft'
        ? [exam]
        : exams.filter(
            item => item.status !== 'draft' && getExamGroupKey(item) === getExamGroupKey(exam)
          );
    const confirmed = await showConfirm(
      exam.status === 'draft' ? 'Delete exam draft?' : 'Delete exam and all results?',
      exam.status === 'draft'
        ? 'This exam has not been scheduled yet. Delete this draft?'
        : `This permanently deletes the exam, its ${examsToDelete.length} subject schedule${examsToDelete.length === 1 ? '' : 's'}, and all student marks/results recorded for them. This cannot be undone.`,
      exam.status === 'draft' ? 'Delete Draft' : 'Delete Exam & Results'
    );
    if (!confirmed) return;

    try {
      if (exam.status === 'draft') {
        await deleteStudentExamDraft(exam.id);
      } else {
        for (const scheduledExam of examsToDelete) {
          await deleteStudentExam(scheduledExam.id);
        }
      }
      const deletedIds = new Set(examsToDelete.map(item => item.id));
      setExams(current => current.filter(item => !deletedIds.has(item.id)));
      void showSuccess(
        'Exam Deleted',
        exam.status === 'draft'
          ? 'The exam draft was deleted.'
          : 'The exam, subject schedules, and student results were deleted.'
      );
    } catch (error: unknown) {
      if (exam.status !== 'draft') void loadExams();
      void showError(
        'Delete Failed',
        error instanceof Error ? error.message : 'Unable to delete exam'
      );
    }
  };

  const getConfigurationUrl = (exam: StudentExamSchedule) => {
    const params = new URLSearchParams();
    const category = categories.find(item => item.id === exam.exam_type_id);
    if (category) params.set('academicYear', category.academic_year);
    params.set('title', exam.title);
    if (exam.exam_type_id) params.set('examTypeId', exam.exam_type_id);
    if (exam.exam_format_id) params.set('examFormatId', exam.exam_format_id);
    if (exam.course_id) params.set('courseId', exam.course_id);
    if (exam.batch_id) params.set('batchId', exam.batch_id);
    params.set('examId', exam.id);
    params.set('examStatus', exam.status);
    return `/academics/exam-configuration?${params.toString()}`;
  };

  const getAdmitCardAllocationUrl = (exam: StudentExamSchedule) => {
    const params = new URLSearchParams();
    if (exam.batch_id) params.set('batch_id', exam.batch_id);
    const query = params.toString();
    return `/students/exams/${encodeURIComponent(exam.id)}/admit-card-allocation${
      query ? `?${query}` : ''
    }`;
  };

  const getAdmitCardConfigurationUrl = (exam: StudentExamSchedule) => {
    const params = new URLSearchParams({ title: exam.title });
    if (exam.batch_id) params.set('batch_id', exam.batch_id);
    return `/students/exams/${encodeURIComponent(exam.id)}/admit-card-configuration?${params.toString()}`;
  };

  const getResultReportTemplateUrl = (exam: StudentExamSchedule) => {
    const params = new URLSearchParams();
    if (exam.batch_id) params.set('batch_id', exam.batch_id);
    const query = params.toString();
    return `/students/exams/${encodeURIComponent(exam.id)}/result-report-template${
      query ? `?${query}` : ''
    }`;
  };

  const getSubjectActionsUrl = (exam: StudentExamSchedule) =>
    `/students/exams/${encodeURIComponent(exam.id)}/subject-actions`;

  const getRankingGenerationUrl = (exam: StudentExamSchedule) =>
    `/students/exams/${encodeURIComponent(exam.id)}/results-publish`;

  const getPublishResultsUrl = (exam: StudentExamSchedule) =>
    `/students/exams/${encodeURIComponent(exam.id)}/publish-results`;

  return (
    <>
      <PageMeta title="All Exams | Examinations & Results" />
      <main className="space-y-5">
        <section className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            {[
              { label: 'Total Exams', count: statusCounts.total, icon: LuFileText, tone: 'blue' },
              { label: 'Draft', count: statusCounts.draft, icon: LuPencil, tone: 'amber' },
              { label: 'Scheduled', count: statusCounts.scheduled, icon: LuCalendarDays, tone: 'sky' },
              { label: 'Active', count: statusCounts.active, icon: LuCheck, tone: 'emerald' },
              { label: 'Completed', count: statusCounts.completed, icon: LuAward, tone: 'violet' },
            ].map(stat => {
              const Icon = stat.icon;
              const tones: Record<string, string> = {
                blue: 'bg-blue-50 text-primary',
                amber: 'bg-amber-50 text-amber-600',
                sky: 'bg-sky-50 text-sky-600',
                emerald: 'bg-emerald-50 text-emerald-600',
                violet: 'bg-violet-50 text-violet-600',
              };
              return <div key={stat.label} className="relative overflow-hidden rounded-xl border border-default-200 bg-white p-4 shadow-sm"><div className="flex items-center gap-3"><span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${tones[stat.tone]}`}><Icon className="size-5" /></span><div><p className="text-xs font-medium text-default-500">{stat.label}</p><p className="text-xl font-bold text-default-900">{stat.count}</p></div></div><div className="absolute -bottom-5 -right-3 size-20 rounded-full bg-primary/[0.035]" /></div>;
            })}
          </div>

          <div className="card space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <label className="relative w-full sm:w-80 shrink-0"><span className="sr-only">Search exams</span><LuSearch className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-default-400" /><input className="form-input w-full ps-9 text-sm" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search exam, course or batch..." /></label>
                {branches.length > 0 && (
                  <SearchableSelect
                    value={branchFilter}
                    onChange={(e) => setBranchFilter(e.target.value)}
                    className="form-input text-sm"
                  >
                    <option value="">All Branches</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                  </SearchableSelect>
                )}
                <SearchableSelect className="form-input text-sm" aria-label="Filter by exam type" value={examTypeFilter} onChange={event => setExamTypeFilter(event.target.value)}><option value="all">All Exam Types</option>{examTypeOptions.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}</SearchableSelect>
                <SearchableSelect className="form-input text-sm" aria-label="Filter by academic year" value={academicYearFilter} onChange={event => setAcademicYearFilter(event.target.value)}><option value="all">All Academic Years</option>{academicYearOptions.map(year => <option key={year} value={year}>{year}</option>)}</SearchableSelect>
                <SearchableSelect className="form-input text-sm" aria-label="Filter by status" value={statusFilter} onChange={event => setStatusFilter(event.target.value)}><option value="all">All Statuses</option><option value="draft">Draft</option><option value="active">Active</option><option value="completed">Completed</option><option value="inactive">Inactive</option><option value="scheduled">Scheduled</option></SearchableSelect>
                <button type="button" className={`btn border border-default-200 bg-white text-default-700 ${showMoreFilters ? 'border-primary/30 text-primary' : ''}`} onClick={() => setShowMoreFilters(value => !value)}><LuFilter className="me-1.5 size-4" />{showMoreFilters ? 'Less Filters' : 'More Filters'}</button>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void loadExams()}
                  disabled={isLoading}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3.5 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50 disabled:opacity-50 whitespace-nowrap"
                >
                  <LuRefreshCw className={`size-4 ${isLoading ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
                {canAddExam && (
                  <Link
                    to="/students/exams/create"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-primary/90 whitespace-nowrap"
                  >
                    <LuPlus className="size-4" />
                    Create Exam
                  </Link>
                )}
              </div>
            </div>
            {showMoreFilters && (
              <div className="grid gap-2 sm:grid-cols-3">
                <SearchableSelect
                  className="form-input w-full"
                  aria-label="Filter by course"
                  value={courseFilter}
                  onChange={event => setCourseFilter(event.target.value)}
                >
                  <option value="all">All Courses</option>
                  {courses.map(course => (
                    <option key={course.id} value={course.id}>{course.name}</option>
                  ))}
                </SearchableSelect>
                <SearchableSelect
                  className="form-input w-full"
                  aria-label="Filter by batch"
                  value={batchFilter}
                  onChange={event => setBatchFilter(event.target.value)}
                >
                  <option value="all">All Batches</option>
                  {batchOptions.map(({ id, name }) => (
                    <option key={id} value={id}>{name}</option>
                  ))}
                </SearchableSelect>
                <SearchableSelect
                  className="form-input w-full"
                  aria-label="Filter by exam format"
                  value={formatFilter}
                  onChange={event => setFormatFilter(event.target.value)}
                >
                  <option value="all">All Exam Formats</option>
                  {formatOptions.map(({ id, name }) => (
                    <option key={id} value={id}>{name}</option>
                  ))}
                </SearchableSelect>
              </div>
            )}
          </div>
          <div className="overflow-hidden rounded-xl border border-default-200 bg-white shadow-sm">
            <div className="border-b border-default-200 px-4 py-3"><h2 className="font-semibold text-default-900">Examinations</h2><p className="mt-0.5 text-xs text-default-500">Manage exam schedules, progress, and results.</p></div>
            {isLoading ? <p className="py-12 text-center text-sm text-default-500">Loading exams...</p> : (
              <div className="overflow-x-auto">
                <table className="w-full text-start text-sm">
                  <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600"><tr><th className="px-4 py-3">#</th><th className="px-4 py-3">Exam Name</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Academic Year</th><th className="px-4 py-3">Dates &amp; Time</th><th className="px-4 py-3">Progress</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Actions</th></tr></thead>
                  <tbody className="divide-y divide-default-100 text-sm text-default-800">
                    {pageExams.map((exam, index) => {
                      const details = getExamDetails(exam);
                      const schedule = (schedulesByExam.get(getExamGroupKey(exam)) || []).find(item => item.exam_date && item.start_time);
                      const status = getExamDisplayStatus(exam);
                      const statusStyle = status === 'Active' ? 'bg-emerald-50 text-emerald-700' : status === 'Completed' ? 'bg-default-100 text-default-800' : status === 'Draft' ? 'bg-amber-50 text-amber-700' : status === 'Scheduled' ? 'bg-sky-50 text-sky-700' : 'bg-default-100 text-default-600';
                      const steps = [true, details.hasCompleteSchedule, Boolean(exam.workflow_has_admit_card), Boolean(exam.workflow_enrollment_complete), Boolean(exam.workflow_results_calculated)];
                      const completed = steps.filter(Boolean).length;
                      const progress = Math.round((completed / steps.length) * 100);
                      const canOpenExamActions = Boolean(exam.course_id && (exam.status !== 'draft' || details.hasCompleteSchedule));
                      const isPreparing = preparingExamId === exam.id;
                      const canVerifyResults = exam.exam_status === 'active' || (details.hasCompleteSchedule && Boolean(exam.workflow_has_admit_card) && Boolean(exam.workflow_enrollment_complete));
                      return <tr key={exam.id} className="hover:bg-primary/[0.02]">
                        <td className="px-4 py-3 text-default-500">{(page - 1) * pageSize + index + 1}</td>
                        <td className="px-4 py-3"><p className="font-semibold text-default-900">{exam.title}</p><p className="mt-0.5 text-[13px] text-default-500">{exam.exam_category_name || details.examinationName} · {exam.id.slice(0, 8).toUpperCase()}</p></td>
                        <td className="px-4 py-3"><span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">{details.examinationName}</span></td>
                        <td className="whitespace-nowrap px-4 py-3 text-default-600">{exam.academic_year || '—'}</td>
                        <td className="whitespace-nowrap px-4 py-3"><div className="flex items-center gap-1.5 text-[13px] text-default-700"><LuCalendarDays className="size-3.5 text-default-400" />{details.startDate === '—' ? 'Not Scheduled' : `${details.startDate}${details.endDate !== details.startDate ? ` – ${details.endDate}` : ''}`}</div><div className="mt-1 flex items-center gap-1.5 text-xs text-default-500"><LuClock3 className="size-3.5 text-default-400" />{schedule ? `${schedule.start_time?.slice(0, 5) || ''}${schedule.end_time ? ` – ${schedule.end_time.slice(0, 5)}` : ''}` : 'Not Scheduled'}</div></td>
                        <td className="px-4 py-3"><div className="flex items-center gap-2"><div className="h-1.5 w-24 overflow-hidden rounded-full bg-default-200"><div className={`h-full rounded-full ${progress === 100 ? 'bg-emerald-500' : 'bg-primary'}`} style={{ width: `${progress}%` }} /></div><span className="whitespace-nowrap text-xs text-default-500">{completed}/5 · {progress}%</span></div></td>
                        <td className="px-4 py-3"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusStyle}`}>{status}</span></td>
                        <td className="px-4 py-3 text-right"><div data-exam-actions className="inline-block"><button type="button" aria-label={`Actions for ${exam.title}`} aria-expanded={actionMenuExamId === exam.id} title="Exam actions" onClick={event => {
                          const rect = event.currentTarget.getBoundingClientRect();
                          const menuHeight = Math.min(440, window.innerHeight - 24);
                          setActionMenuPosition({
                            top: Math.max(12, Math.min(rect.bottom + 6, window.innerHeight - menuHeight - 12)),
                            right: Math.max(12, window.innerWidth - rect.right),
                          });
                          setActionMenuExamId(current => current === exam.id ? null : exam.id);
                        }} className="btn size-9 border border-default-200 bg-default-50 p-0 text-default-700 hover:bg-default-100"><LuEllipsis className="size-5" /></button></div>{actionMenuExamId === exam.id && createPortal(<div data-exam-actions style={{ position: 'fixed', top: actionMenuPosition.top, right: actionMenuPosition.right }} className="z-[100] max-h-[min(70vh,440px)] w-72 overflow-y-auto rounded-xl border border-default-200 bg-white p-1.5 text-left shadow-2xl">
                          <Link to={exam.status === 'draft' ? `/students/exams/drafts/${encodeURIComponent(exam.id)}/edit` : `/students/exams/${encodeURIComponent(exam.id)}/edit`} className="btn h-9 w-full justify-start gap-2 bg-white px-3 text-xs text-default-700 hover:bg-default-50"><LuPencil className="size-4 text-pink-600" />Edit exam</Link>
                          {exam.course_id && exam.exam_type_id && categories.some(item => item.id === exam.exam_type_id) ? <Link to={getConfigurationUrl(exam)} className="btn h-9 w-full justify-start gap-2 bg-white px-3 text-xs text-default-700 hover:bg-default-50"><LuSettings className="size-4 text-violet-600" />Configure subjects</Link> : <button type="button" disabled className="btn h-9 w-full justify-start gap-2 bg-white px-3 text-xs text-default-400"><LuSettings className="size-4" />Configure subjects</button>}
                          <Link to={getAdmitCardAllocationUrl(exam)} className="btn h-9 w-full justify-start gap-2 bg-white px-3 text-xs text-default-700 hover:bg-default-50"><LuIdCard className="size-4 text-sky-600" />Allocate Admit Card Template</Link>
                          <Link to={getAdmitCardConfigurationUrl(exam)} className="btn h-9 w-full justify-start gap-2 bg-white px-3 text-xs text-default-700 hover:bg-default-50"><LuSettings className="size-4 text-violet-600" />Admit Card Configuration</Link>
                          <Link to={getResultReportTemplateUrl(exam)} className="btn h-9 w-full justify-start gap-2 whitespace-nowrap bg-white px-3 text-xs text-default-700 hover:bg-default-50"><LuFileText className="size-4 text-indigo-600" />Allocate Result Report Template</Link>
                          {canEditExams && exam.status !== 'draft' && !['scheduled', 'published', 'cancelled', 'canceled'].includes(exam.status.toLowerCase()) && <button type="button" disabled={updatingStatusExamId !== null} onClick={() => { setActionMenuExamId(null); void handleSetExamScheduled(exam); }} className="btn h-9 w-full justify-start gap-2 bg-white px-3 text-xs text-default-700 hover:bg-default-50 disabled:opacity-50"><LuCalendarDays className="size-4 text-sky-600" />{updatingStatusExamId === exam.id ? 'Updating status...' : 'Set status to Scheduled'}</button>}
                          {canOpenExamActions ? exam.status === 'draft' ? <button type="button" disabled={preparingExamId !== null} onClick={() => void handleExamAction(exam, details, 'enrollments')} className="btn h-9 w-full justify-start gap-2 bg-white px-3 text-xs text-default-700 hover:bg-default-50 disabled:opacity-50"><LuUsers className="size-4 text-orange-600" />{isPreparing ? 'Scheduling exam...' : 'Eligible students'}</button> : <Link to={`/students/exams/${encodeURIComponent(exam.id)}/enrollments`} className="btn h-9 w-full justify-start gap-2 bg-white px-3 text-xs text-default-700 hover:bg-default-50"><LuUsers className="size-4 text-orange-600" />Eligible students</Link> : <button type="button" disabled className="btn h-9 w-full justify-start gap-2 bg-white px-3 text-xs text-default-400"><LuUsers className="size-4" />Eligible students</button>}
                          {canOpenExamActions && exam.status !== 'draft' ? <Link to={getSubjectActionsUrl(exam)} className="btn h-9 w-full justify-start gap-2 bg-white px-3 text-xs text-default-700 hover:bg-default-50"><LuClipboardCheck className="size-4 text-emerald-600" />Attendance &amp; enter marks</Link> : <button type="button" disabled className="btn h-9 w-full justify-start gap-2 bg-white px-3 text-xs text-default-400"><LuClipboardCheck className="size-4" />Attendance &amp; enter marks</button>}
                          {canOpenExamActions && canVerifyResults ? exam.status === 'draft' ? <button type="button" disabled={preparingExamId !== null} onClick={() => void handleExamAction(exam, details, 'verify-results')} className="btn h-9 w-full justify-start gap-2 bg-white px-3 text-xs text-default-700 hover:bg-default-50 disabled:opacity-50"><LuCheck className="size-4 text-emerald-600" />{isPreparing ? 'Scheduling exam...' : 'Marks review'}</button> : <Link to={`/students/exams/${encodeURIComponent(exam.id)}/verify-results`} className="btn h-9 w-full justify-start gap-2 bg-white px-3 text-xs text-default-700 hover:bg-default-50"><LuCheck className="size-4 text-emerald-600" />Marks review</Link> : <button type="button" disabled className="btn h-9 w-full justify-start gap-2 bg-white px-3 text-xs text-default-400"><LuCheck className="size-4" />Marks review</button>}
                          {exam.workflow_results_calculated ? <Link to={getRankingGenerationUrl(exam)} className="btn h-9 w-full justify-start gap-2 bg-white px-3 text-xs text-default-700 hover:bg-default-50"><LuAward className="size-4 text-primary" />Generate ranking</Link> : <button type="button" disabled className="btn h-9 w-full justify-start gap-2 bg-white px-3 text-xs text-default-400"><LuAward className="size-4" />Generate ranking</button>}
                          {exam.workflow_results_calculated && (!exam.enable_student_ranking || exam.workflow_ranking_generated) ? <Link to={getPublishResultsUrl(exam)} className="btn h-9 w-full justify-start gap-2 bg-white px-3 text-xs text-default-700 hover:bg-default-50"><LuGlobe className="size-4 text-violet-600" />Publish results</Link> : <button type="button" disabled className="btn h-9 w-full justify-start gap-2 bg-white px-3 text-xs text-default-400"><LuGlobe className="size-4" />Publish results</button>}
                          <button type="button" onClick={() => { setActionMenuExamId(null); void handleDeleteExam(exam); }} className="btn h-9 w-full justify-start gap-2 bg-white px-3 text-xs text-red-600 hover:bg-red-50"><LuTrash2 className="size-4" />Delete exam</button>
                        </div>, document.body)}</td>
                      </tr>;
                    })}
                    {pageExams.length === 0 && <tr><td colSpan={8} className="px-4 py-12 text-center text-sm text-default-500">No exams match your search or filters.</td></tr>}
                  </tbody>
                </table>
              </div>
            )}
            {!isLoading && (
              <Pagination
                currentPage={page}
                pageSize={pageSize}
                totalItems={filteredExams.length}
                onPageChange={setPage}
                itemLabel="examinations"
              />
            )}
          </div>
        </section>
      </main>
    </>
  );
};

export default StudentExamsPage;
