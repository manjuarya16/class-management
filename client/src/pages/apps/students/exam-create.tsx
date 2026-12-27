import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { LuBookOpen, LuChevronDown, LuSave, LuSettings } from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import { SearchableSelect } from '@/components/SearchableSelect';
import { type CourseOption } from '@/interfaces/courseInterface';
import { useCourseStore } from '@/store';
const getCourseOptions = () => useCourseStore.getState().fetchCourseOptions();
import { type Branch } from '@/interfaces/branchInterface';
import { useBranchStore } from '@/store';
const getBranches = (params?: { for_dropdown?: boolean; for_transfer?: boolean }) => useBranchStore.getState().fetchBranches(params);
import {
  getExamConfigurations,
  type ExamConfigurationSettings,
} from '@/services/examConfigurationService';
import { getExamFormats, type ExamFormat } from '@/services/examFormatService';
import { getExamTypes, type ExamType } from '@/services/examTypeService';
import { createStudentExamDraft, getStudentExamDraft, getStudentExams, updateStudentExamDetails, updateStudentExamDraft } from '@/store/studentStore';
import type { StudentExamDraftInput } from '@/interfaces/studentInterface';
import { getSystemSettings } from '@/services/systemSettingsService';
import { showError, showSuccess } from '@/utils/swal';

const defaultSettings: ExamConfigurationSettings = {
  calculate_percentage: true,
  enable_student_ranking: true,
  grading_system: 'Standard Grading',
  allow_supplementary_exam: true,
  result_publishing: true,
};

const normalizeAcademicYear = (academicYear: string) => {
  const match = /^(\d{4})\s*[-/]\s*(\d{2,4})$/.exec(academicYear.trim());
  if (!match) return academicYear.trim();
  const endYear = match[2].length === 2 ? `${match[1].slice(0, 2)}${match[2]}` : match[2];
  return `${match[1]} / ${endYear}`;
};

const booleanSettingFields: Array<{
  key: Exclude<keyof ExamConfigurationSettings, 'grading_system'>;
  label: string;
}> = [
  { key: 'calculate_percentage', label: 'Calculate Percentage Automatically' },
  { key: 'enable_student_ranking', label: 'Enable Student Ranking' },
  { key: 'allow_supplementary_exam', label: 'Allow Supplementary Exam' },
  { key: 'result_publishing', label: 'Result Publishing' },
];

const StudentExamCreate = () => {
  const navigate = useNavigate();
  const { draftId, examId } = useParams<{ draftId: string; examId: string }>();
  const isEditing = Boolean(draftId || examId);
  const [courses, setCourses] = useState<CourseOption[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [examTypes, setExamTypes] = useState<ExamType[]>([]);
  const [examFormats, setExamFormats] = useState<ExamFormat[]>([]);
  const [academicYear, setAcademicYear] = useState('');
  const [savedAcademicYear, setSavedAcademicYear] = useState('');
  const [form, setForm] = useState<StudentExamDraftInput>({
    title: '',
    course_id: '',
    branch_ids: [],
    exam_type_id: '',
    exam_format_id: '',
    exam_status: 'inactive',
    settings: defaultSettings,
  });
  const [isLoadingOptions, setIsLoadingOptions] = useState(true);
  const [isLoadingDraft, setIsLoadingDraft] = useState(isEditing);
  const [isSaving, setIsSaving] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [validationError, setValidationError] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([
      getCourseOptions(),
      getBranches({ for_dropdown: true }),
      getExamTypes(),
      getExamFormats(),
      getSystemSettings(),
    ])
      .then(([courseOptions, branchOptions, types, formats, systemSettings]) => {
        if (!active) return;
        const activeAcademicYear = normalizeAcademicYear(
          systemSettings.settings.academic_year.current_year
        );
        if (!activeAcademicYear && !isEditing) {
          throw new Error(
            'Set the active academic year in System Settings before creating an exam.'
          );
        }
        setCourses(courseOptions);
        setBranches(branchOptions);
        setExamTypes(types.filter(type => isEditing || type.status === 'active'));
        setExamFormats(formats);
        setAcademicYear(activeAcademicYear);
      })
      .catch(error => {
        if (!active) return;
        const message =
          error instanceof Error ? error.message : 'Unable to load exam creation options';
        setLoadError(message);
        void showError('Load Failed', message);
      })
      .finally(() => {
        if (active) setIsLoadingOptions(false);
      });
    return () => {
      active = false;
    };
  }, [isEditing]);

  useEffect(() => {
    if (!draftId && !examId) return;
    let active = true;
    setIsLoadingDraft(true);
    const loadExam = draftId
      ? getStudentExamDraft(draftId).then(draft => ({
          title: draft.title,
          course_id: draft.course_id,
          branch_ids: draft.branch_ids || [],
          exam_type_id: draft.exam_type_id,
          exam_format_id: draft.exam_format_id || '',
          exam_status: 'inactive',
          settings: draft.settings,
          academic_year: draft.academic_year,
        }))
      : Promise.all([getStudentExams(), getExamConfigurations(), getExamFormats()]).then(
          ([exams, configurations, formats]) => {
            const exam = exams.find(item => item.id === examId);
            if (!exam || exam.status === 'draft') {
              throw new Error('Scheduled exam not found');
            }
            const matchingConfigurations = configurations.filter(
              configuration =>
                configuration.course_id === exam.course_id &&
                configuration.exam_type_id === exam.exam_type_id &&
                configuration.exam_title === exam.title &&
                (!exam.academic_year || configuration.academic_year === exam.academic_year)
            );
            const configuration =
              matchingConfigurations.find(item => item.batch_id === exam.batch_id) ||
              matchingConfigurations.find(item => item.batch_id === null);
            const configuredFormat = formats.find(
              format => format.name.toLowerCase() === configuration?.exam_format.toLowerCase()
            );
            return {
              title: exam.title,
              course_id: exam.course_id || '',
              branch_ids:
                exam.branch_ids?.length
                  ? exam.branch_ids
                  : exam.branch_id
                    ? [exam.branch_id]
                    : [],
              exam_type_id: exam.exam_type_id || '',
              exam_format_id: exam.exam_format_id || configuredFormat?.id || '',
              exam_status: 'inactive',
              settings: {
                calculate_percentage:
                  exam.calculate_percentage ?? defaultSettings.calculate_percentage,
                enable_student_ranking:
                  exam.enable_student_ranking ?? defaultSettings.enable_student_ranking,
                grading_system:
                  (exam.grading_system as ExamConfigurationSettings['grading_system']) ||
                  defaultSettings.grading_system,
                allow_supplementary_exam:
                  exam.allow_supplementary_exam ??
                  defaultSettings.allow_supplementary_exam,
                result_publishing:
                  exam.result_publishing ?? defaultSettings.result_publishing,
              },
              academic_year: exam.academic_year || '',
            };
          }
        );
    loadExam
      .then(exam => {
        if (!active) return;
        setForm({
          title: exam.title,
          course_id: exam.course_id,
          branch_ids: exam.branch_ids,
          exam_type_id: exam.exam_type_id,
          exam_format_id: exam.exam_format_id,
          exam_status: 'inactive',
          settings: exam.settings,
        });
        setSavedAcademicYear(normalizeAcademicYear(exam.academic_year || ''));
      })
      .catch(error => {
        if (!active) return;
        const message = error instanceof Error ? error.message : 'Unable to load exam';
        setLoadError(message);
        void showError('Load Failed', message);
      })
      .finally(() => {
        if (active) setIsLoadingDraft(false);
      });
    return () => {
      active = false;
    };
  }, [draftId, examId]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setValidationError('');
    if (!form.title.trim() || !form.course_id || !form.exam_type_id || !form.exam_format_id) {
      setValidationError('Enter an exam title, course, examination and exam type.');
      return;
    }

    setIsSaving(true);
    try {
      const payload = {
        ...form,
        title: form.title.trim(),
      };
      if (draftId) {
        await updateStudentExamDraft(draftId, payload);
        void showSuccess('Exam Updated', 'The exam details have been updated.');
      } else if (examId) {
        await updateStudentExamDetails(examId, payload);
        void showSuccess('Exam Updated', 'The exam details have been updated.');
      } else {
        await createStudentExamDraft(payload);
        void showSuccess('Exam Created', 'You can schedule its subjects later from Exam Schedule.');
      }
      navigate('/students/exams');
    } catch (error) {
      void showError(
        isEditing ? 'Update Failed' : 'Create Failed',
        error instanceof Error ? error.message : 'Unable to save exam'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      <PageMeta title={`${isEditing ? 'Edit' : 'Create'} Exam | Academics`} />
      <main className="mx-auto max-w-5xl space-y-5">
        <div className="flex items-start gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <LuBookOpen className="size-6" />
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
          <form noValidate onSubmit={event => void handleSubmit(event)}>
            <section className="overflow-hidden">
              <div className="flex items-center gap-2 border-b border-default-200 bg-default-50 px-4 py-3">
                <LuBookOpen className="size-4 text-primary" />
                <h2 className="text-sm font-semibold text-default-900">Exam details</h2>
              </div>
              <div className="grid gap-4 p-4 sm:grid-cols-3">
                <label className="block text-sm font-medium text-default-800 sm:col-span-2">
                  Exam Title <span className="text-red-600">*</span>
                  <input
                    maxLength={180}
                    required
                    className="form-input mt-1.5 w-full"
                    value={form.title}
                    onChange={event =>
                      setForm(current => ({ ...current, title: event.target.value }))
                    }
                    placeholder="e.g., Semester Final Examination"
                  />
                </label>

                <label className="block text-sm font-medium text-default-800">
                  Academic Year
                  <input
                    type="text"
                    className="form-input mt-1.5 w-full bg-default-50 text-default-600"
                    value={savedAcademicYear || academicYear}
                    readOnly
                    aria-readonly="true"
                    placeholder={isLoadingOptions ? 'Loading academic year...' : ''}
                  />
                </label>

                <label className="block text-sm font-medium text-default-800">
                  Course <span className="text-red-600">*</span>
                  <SearchableSelect
                    required
                    className="form-input mt-1.5 w-full"
                    value={form.course_id}
                    disabled={isLoadingOptions || isLoadingDraft}
                    onChange={event =>
                      setForm(current => ({ ...current, course_id: event.target.value }))
                    }
                  >
                    <option value="">Select a course</option>
                    {courses.map(course => (
                      <option key={course.id} value={course.id}>
                        {course.name}
                      </option>
                    ))}
                  </SearchableSelect>
                </label>

                <div className="block text-sm font-medium text-default-800">
                  Branches
                  <details className="group relative mt-1.5">
                    <summary
                      className="form-input flex cursor-pointer list-none items-center justify-between gap-2"
                      aria-label="Select exam branches"
                    >
                      <span>
                        {form.branch_ids.length === 0
                          ? 'All branches'
                          : `${form.branch_ids.length} branch${form.branch_ids.length === 1 ? '' : 'es'} selected`}
                      </span>
                      <LuChevronDown className="size-4 shrink-0 text-default-500 transition group-open:rotate-180" />
                    </summary>
                    <div className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-lg border border-default-200 bg-white p-2 shadow-lg">
                      <label className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-2 text-sm hover:bg-default-50">
                        <input
                          type="checkbox"
                          checked={
                            form.branch_ids.length === 0 ||
                            branches.every(branch => form.branch_ids.includes(branch.id))
                          }
                          disabled={isLoadingOptions || isLoadingDraft || branches.length === 0}
                          onChange={() => setForm(current => ({ ...current, branch_ids: [] }))}
                        />
                        <span className="font-medium">Select all branches</span>
                      </label>
                      {branches.map(branch => {
                        const checked =
                          form.branch_ids.length === 0 || form.branch_ids.includes(branch.id);
                        return (
                          <label
                            key={branch.id}
                            className="flex cursor-pointer items-center justify-between gap-3 rounded-md px-2 py-2 text-sm hover:bg-default-50"
                          >
                            <span className="flex min-w-0 items-center gap-2">
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={isLoadingOptions || isLoadingDraft}
                                onChange={() =>
                                  setForm(current => {
                                    const selected =
                                      current.branch_ids.length === 0
                                        ? branches.map(item => item.id)
                                        : current.branch_ids;
                                    const isSelected =
                                      current.branch_ids.length === 0 ||
                                      current.branch_ids.includes(branch.id);
                                    const next = isSelected
                                      ? selected.filter(id => id !== branch.id)
                                      : [...selected, branch.id];
                                    if (next.length === 0) return current;
                                    return {
                                      ...current,
                                      branch_ids:
                                        next.length === branches.length ? [] : next,
                                    };
                                  })
                                }
                              />
                              <span className="truncate">{branch.name}</span>
                            </span>
                            {typeof branch.student_count === 'number' && (
                              <span className="shrink-0 text-xs text-default-500">
                                {branch.student_count} students
                              </span>
                            )}
                          </label>
                        );
                      })}
                      {branches.length === 0 && (
                        <p className="px-2 py-2 text-xs text-default-500">
                          No active branches are available. The exam will apply to all branches.
                        </p>
                      )}
                    </div>
                  </details>
                </div>

                <label className="block text-sm font-medium text-default-800">
                  Examination <span className="text-red-600">*</span>
                  <SearchableSelect
                    required
                    className="form-input mt-1.5 w-full"
                    value={form.exam_type_id}
                    disabled={isLoadingOptions || isLoadingDraft}
                    onChange={event =>
                      setForm(current => ({ ...current, exam_type_id: event.target.value }))
                    }
                  >
                    <option value="">Select an examination</option>
                    {examTypes.map(type => (
                      <option key={type.id} value={type.id}>
                        {type.name} · {type.short_code}
                      </option>
                    ))}
                  </SearchableSelect>
                  <span className="mt-1 block text-xs font-normal text-default-500">
                    Max and passing marks are inherited from the selected examination.
                  </span>
                </label>

                <label className="block text-sm font-medium text-default-800">
                  Exam Type <span className="text-red-600">*</span>
                  <SearchableSelect
                    required
                    className="form-input mt-1.5 w-full"
                    value={form.exam_format_id}
                    disabled={isLoadingOptions || isLoadingDraft}
                    onChange={event =>
                      setForm(current => ({ ...current, exam_format_id: event.target.value }))
                    }
                  >
                    <option value="">Select an exam type</option>
                    {examFormats.map(format => (
                      <option key={format.id} value={format.id}>
                        {format.name}
                      </option>
                    ))}
                  </SearchableSelect>
                </label>

                <p className="text-sm text-default-500 sm:col-span-2">
                  The exam will activate automatically after scheduling, admit-card allocation,
                  student enrollment, and result calculation are complete.
                </p>
              </div>
            </section>

            <section className="border-t border-default-200">
              <div className="flex items-center gap-2 border-b border-default-200 bg-default-50 px-4 py-3">
                <LuSettings className="size-4 text-primary" />
                <h2 className="text-sm font-semibold text-default-900">Exam Settings</h2>
              </div>
              <div className="grid gap-x-8 gap-y-4 p-4 sm:grid-cols-2">
                {booleanSettingFields.slice(0, 2).map(({ key, label }) => (
                  <label
                    key={key}
                    className="flex cursor-pointer items-center justify-between gap-3 text-sm text-default-700"
                  >
                    <span>{label}</span>
                    <input
                      type="checkbox"
                      role="switch"
                      checked={form.settings[key]}
                      onChange={event =>
                        setForm(current => ({
                          ...current,
                          settings: { ...current.settings, [key]: event.target.checked },
                        }))
                      }
                      className="form-switch"
                    />
                  </label>
                ))}
                <label className="block text-sm text-default-700">
                  Grading System
                  <SearchableSelect
                    className="form-input mt-1.5 w-full"
                    value={form.settings.grading_system}
                    onChange={event =>
                      setForm(current => ({
                        ...current,
                        settings: {
                          ...current.settings,
                          grading_system: event.target
                            .value as ExamConfigurationSettings['grading_system'],
                        },
                      }))
                    }
                  >
                    <option>Standard Grading</option>
                    <option>Percentage Grading</option>
                    <option>Grade Point System</option>
                  </SearchableSelect>
                </label>
                {booleanSettingFields.slice(2).map(({ key, label }) => (
                  <label
                    key={key}
                    className="flex cursor-pointer items-center justify-between gap-3 text-sm text-default-700"
                  >
                    <span>{label}</span>
                    <input
                      type="checkbox"
                      role="switch"
                      checked={form.settings[key]}
                      onChange={event =>
                        setForm(current => ({
                          ...current,
                          settings: { ...current.settings, [key]: event.target.checked },
                        }))
                      }
                      className="form-switch"
                    />
                  </label>
                ))}
              </div>
            </section>

            {validationError && (
              <p
                role="alert"
                className="mx-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
              >
                {validationError}
              </p>
            )}
            <footer className="flex flex-wrap justify-end gap-3 border-t border-default-200 px-4 py-4">
              <Link
                to="/students/exams"
                className="btn border border-default-200 bg-white text-default-700"
              >
                Cancel
              </Link>
              <button
                type="submit"
                disabled={isSaving || isLoadingOptions || isLoadingDraft || Boolean(loadError)}
                className="btn inline-flex items-center bg-primary text-white disabled:opacity-60"
              >
                <LuSave className="me-1.5 size-4" />
                {isSaving ? 'Saving...' : isEditing ? 'Update Exam' : 'Create Exam'}
              </button>
            </footer>
          </form>
        </section>
      </main>
    </>
  );
};

export default StudentExamCreate;
