import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { LuArrowLeft, LuAward, LuSave } from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import { SearchableSelect } from '@/components/SearchableSelect';
import {
  createExamType,
  getExamTypes,
  updateExamType,
  type ExamTypeInput,
} from '@/services/examTypeService';
import { getSystemSettings } from '@/services/systemSettingsService';
import { showError, showSuccess } from '@/utils/swal';

type ExamTypeForm = {
  name: string;
  short_code: string;
  assessment_category: ExamTypeInput['assessment_category'] | '';
  academic_year: string;
  total_marks: string;
  pass_marks: string;
  duration: string;
  weightage: string;
  status: ExamTypeInput['status'] | '';
  description: string;
};

type ExamTypeFieldErrors = Partial<Record<keyof ExamTypeForm, string>>;

const normalizeAcademicYear = (academicYear: string) => {
  const match = /^(\d{4})\s*[-/]\s*(\d{2,4})$/.exec(academicYear.trim());
  if (!match) return academicYear.trim();
  const endYear =
    match[2].length === 2 ? `${match[1].slice(0, 2)}${match[2]}` : match[2];
  return `${match[1]} / ${endYear}`;
};

const inputClass = (invalid: boolean) =>
  `form-input w-full rounded-lg px-3 py-2.5 text-sm focus:ring-primary/20 ${
    invalid ? 'border-red-500 focus:border-red-500' : 'border-default-200 focus:border-primary'
  }`;
const labelClass = 'mb-1.5 block text-sm font-medium text-default-800';

const validateExamTypeForm = (form: ExamTypeForm): ExamTypeFieldErrors => {
  const errors: ExamTypeFieldErrors = {};
  const totalMarks = Number(form.total_marks);
  const passMarks = Number(form.pass_marks);
  const weightage = Number(form.weightage);

  if (!form.name.trim()) errors.name = 'Exam category name is required.';
  if (!form.short_code.trim()) errors.short_code = 'Short code is required.';
  if (!form.assessment_category) errors.assessment_category = 'Select an assessment category.';
  if (!form.academic_year.trim()) errors.academic_year = 'Active academic year is required.';
  if (!form.total_marks.trim() || !Number.isFinite(totalMarks) || totalMarks <= 0 || totalMarks > 100_000) {
    errors.total_marks = 'Enter total marks greater than 0 and no more than 100,000.';
  }
  if (!form.pass_marks.trim() || !Number.isFinite(passMarks) || passMarks < 0 || passMarks > 100_000) {
    errors.pass_marks = 'Enter pass marks from 0 to 100,000.';
  } else if (Number.isFinite(totalMarks) && totalMarks > 0 && passMarks > totalMarks) {
    errors.pass_marks = 'Pass marks cannot exceed total marks.';
  }
  if (!form.duration.trim()) errors.duration = 'Duration is required.';
  if (!form.weightage.trim() || !Number.isFinite(weightage) || weightage < 0 || weightage > 100) {
    errors.weightage = 'Enter a weightage from 0 to 100%.';
  }
  if (!form.status) errors.status = 'Select a status.';
  return errors;
};

const ExamTypeCreate = () => {
  const navigate = useNavigate();
  const { examCategoryId } = useParams<{ examCategoryId: string }>();
  const isEditing = Boolean(examCategoryId);
  const [form, setForm] = useState<ExamTypeForm>({
    name: '',
    short_code: '',
    assessment_category: 'Formative',
    academic_year: '',
    total_marks: '100',
    pass_marks: '35',
    duration: '3 Hours',
    weightage: '15',
    status: 'active',
    description: '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [loadingCategory, setLoadingCategory] = useState(isEditing);
  const [loadingAcademicYear, setLoadingAcademicYear] = useState(!isEditing);
  const [fieldErrors, setFieldErrors] = useState<ExamTypeFieldErrors>({});
  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState(false);

  useEffect(() => {
    if (isEditing) return;
    let active = true;
    getSystemSettings()
      .then(payload => {
        const academicYear = normalizeAcademicYear(
          payload.settings.academic_year.current_year
        );
        if (!academicYear) {
          throw new Error('Set the active academic year in System Settings before creating an exam category.');
        }
        if (active) {
          setForm(current => ({ ...current, academic_year: academicYear }));
        }
      })
      .catch(reason => {
        if (!active) return;
        const message =
          reason instanceof Error ? reason.message : 'Unable to load the active academic year.';
        setError(message);
        showError('Unable to load academic year', message);
      })
      .finally(() => {
        if (active) setLoadingAcademicYear(false);
      });
    return () => {
      active = false;
    };
  }, [isEditing]);

  useEffect(() => {
    if (!examCategoryId) return;
    let active = true;
    setLoadingCategory(true);
    getExamTypes()
      .then(items => {
        const category = items.find(item => item.id === examCategoryId);
        if (!category) throw new Error('Exam category not found.');
        if (!active) return;
        setForm({
          name: category.name,
          short_code: category.short_code,
          assessment_category: category.assessment_category,
          academic_year: category.academic_year,
          total_marks: String(category.total_marks),
          pass_marks: String(category.pass_marks),
          duration: category.duration,
          weightage: String(category.weightage),
          status: category.status,
          description: category.description || '',
        });
      })
      .catch(reason => {
        if (active) setError(reason instanceof Error ? reason.message : 'Unable to load exam category.');
      })
      .finally(() => {
        if (active) setLoadingCategory(false);
      });
    return () => { active = false; };
  }, [examCategoryId]);

  function updateFormField<K extends keyof ExamTypeForm>(field: K, value: ExamTypeForm[K]) {
    const updatedForm = { ...form, [field]: value };
    setForm(updatedForm);
    if (hasAttemptedSubmit) setFieldErrors(validateExamTypeForm(updatedForm));
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setHasAttemptedSubmit(true);
    const validationErrors = validateExamTypeForm(form);
    setFieldErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) return;

    setSaving(true);
    try {
      if (!form.assessment_category || !form.status) return;
      const input: ExamTypeInput = {
        name: form.name.trim(),
        short_code: form.short_code.trim().toUpperCase(),
        assessment_category: form.assessment_category,
        academic_year: form.academic_year.trim(),
        total_marks: Number(form.total_marks),
        pass_marks: Number(form.pass_marks),
        duration: form.duration.trim(),
        description: form.description.trim(),
        weightage: Number(form.weightage),
        status: form.status,
      };
      if (isEditing && examCategoryId) {
        await updateExamType(examCategoryId, input);
        await showSuccess('Exam Category Updated', `Exam category "${form.name.trim()}" has been updated.`);
      } else {
        await createExamType(input);
        await showSuccess('Exam Category Created', `Exam category "${form.name.trim()}" has been created.`);
      }
      navigate('/academics/exam-types');
    } catch (reason) {
      const message = reason instanceof Error
        ? reason.message
        : `Unable to ${isEditing ? 'update' : 'create'} exam category.`;
      setError(message);
      showError(`Unable to ${isEditing ? 'update' : 'create'} exam category`, message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageMeta title={`${isEditing ? 'Edit' : 'Create'} Exam Category | Academics`} />
      <main className="mx-auto max-w-5xl space-y-5">
        <Link
          to="/academics/exam-types"
          className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline"
        >
          <LuArrowLeft className="size-4" />Back to exam categories
        </Link>

        <section className="card overflow-hidden rounded-xl border border-default-200 shadow-sm">
          <header className="flex items-center gap-3 border-b border-default-200 bg-default-50 px-5 py-4 sm:px-7">
            <span className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <LuAward className="size-5" />
            </span>
          </header>

          {error && <p role="alert" className="border-b border-red-200 bg-red-50 px-5 py-3 text-sm text-red-700">{error}</p>}

          <form noValidate onSubmit={event => void handleSubmit(event)}>
            <div className="grid gap-x-5 gap-y-4 p-5 sm:grid-cols-2 sm:p-7">
              <div>
                <label htmlFor="exam-type-name" className={labelClass}>Exam Category <span className="text-red-600">*</span></label>
                <input
                  id="exam-type-name"
                  maxLength={150}
                  value={form.name}
                  aria-invalid={Boolean(fieldErrors.name)}
                  aria-describedby={fieldErrors.name ? 'exam-type-name-error' : undefined}
                  onChange={event => updateFormField('name', event.target.value)}
                  className={inputClass(Boolean(fieldErrors.name))}
                  placeholder="Enter exam category"
                />
                {fieldErrors.name && <p id="exam-type-name-error" role="alert" className="mt-1 text-sm text-red-600">{fieldErrors.name}</p>}
              </div>
              <div>
                <label htmlFor="exam-type-code" className={labelClass}>Short Code <span className="text-red-600">*</span></label>
                <input
                  id="exam-type-code"
                  maxLength={30}
                  value={form.short_code}
                  aria-invalid={Boolean(fieldErrors.short_code)}
                  aria-describedby={fieldErrors.short_code ? 'exam-type-code-error' : undefined}
                  onChange={event => updateFormField('short_code', event.target.value.toUpperCase())}
                  className={inputClass(Boolean(fieldErrors.short_code))}
                  placeholder="e.g. QE-04"
                />
                {fieldErrors.short_code && <p id="exam-type-code-error" role="alert" className="mt-1 text-sm text-red-600">{fieldErrors.short_code}</p>}
              </div>
              <div>
                <label htmlFor="assessment-category" className={labelClass}>Assessment Category <span className="text-red-600">*</span></label>
                <SearchableSelect
                  id="assessment-category"
                  value={form.assessment_category}
                  aria-invalid={Boolean(fieldErrors.assessment_category)}
                  aria-describedby={[
                    form.assessment_category ? 'assessment-category-help' : '',
                    fieldErrors.assessment_category ? 'assessment-category-error' : '',
                  ].filter(Boolean).join(' ')}
                  onChange={event => updateFormField('assessment_category', event.target.value as ExamTypeForm['assessment_category'])}
                  className={inputClass(Boolean(fieldErrors.assessment_category))}
                >
                  <option value="">Select category</option>
                  <option value="Formative">Formative</option>
                  <option value="Summative">Summative</option>
                </SearchableSelect>
                {form.assessment_category && (
                  <p id="assessment-category-help" className="mt-1 text-xs text-default-500" aria-live="polite">
                    {form.assessment_category === 'Formative'
                      ? 'Ongoing assessment to monitor learning progress, identify gaps, and guide instruction.'
                      : 'End-of-unit or term assessment to evaluate overall learning outcomes.'}
                  </p>
                )}
                {fieldErrors.assessment_category && <p id="assessment-category-error" role="alert" className="mt-1 text-sm text-red-600">{fieldErrors.assessment_category}</p>}
              </div>
              <div>
                <label htmlFor="academic-year" className={labelClass}>Academic Year <span className="text-red-600">*</span></label>
                <input
                  id="academic-year"
                  type="text"
                  required
                  readOnly
                  value={form.academic_year}
                  aria-invalid={Boolean(fieldErrors.academic_year)}
                  aria-describedby={fieldErrors.academic_year ? 'academic-year-error' : 'academic-year-source'}
                  className={inputClass(Boolean(fieldErrors.academic_year))}
                  placeholder={loadingAcademicYear ? 'Loading active academic year...' : ''}
                />
                <p id="academic-year-source" className="mt-1 text-xs text-default-500">
                  {isEditing ? 'Academic year assigned to this category.' : 'From System Settings.'}
                </p>
                {fieldErrors.academic_year && <p id="academic-year-error" role="alert" className="mt-1 text-sm text-red-600">{fieldErrors.academic_year}</p>}
              </div>
              <div className="grid gap-4 sm:col-span-2 sm:grid-cols-3">
                <div>
                  <label htmlFor="total-marks" className={labelClass}>Total Marks <span className="text-red-600">*</span></label>
                  <input
                    id="total-marks"
                    type="number"
                    min="0"
                    max="100000"
                    step="0.01"
                    value={form.total_marks}
                    aria-invalid={Boolean(fieldErrors.total_marks)}
                    aria-describedby={fieldErrors.total_marks ? 'total-marks-error' : undefined}
                    onChange={event => updateFormField('total_marks', event.target.value)}
                    className={inputClass(Boolean(fieldErrors.total_marks))}
                  />
                  {fieldErrors.total_marks && <p id="total-marks-error" role="alert" className="mt-1 text-sm text-red-600">{fieldErrors.total_marks}</p>}
                </div>
                <div>
                  <label htmlFor="pass-marks" className={labelClass}>Pass Marks <span className="text-red-600">*</span></label>
                  <input
                    id="pass-marks"
                    type="number"
                    min="0"
                    max={form.total_marks || undefined}
                    step="0.01"
                    value={form.pass_marks}
                    aria-invalid={Boolean(fieldErrors.pass_marks)}
                    aria-describedby={fieldErrors.pass_marks ? 'pass-marks-error' : undefined}
                    onChange={event => updateFormField('pass_marks', event.target.value)}
                    className={inputClass(Boolean(fieldErrors.pass_marks))}
                  />
                  {fieldErrors.pass_marks && <p id="pass-marks-error" role="alert" className="mt-1 text-sm text-red-600">{fieldErrors.pass_marks}</p>}
                </div>
                <div>
                  <label htmlFor="exam-duration" className={labelClass}>Duration <span className="text-red-600">*</span></label>
                  <input
                    id="exam-duration"
                    maxLength={50}
                    value={form.duration}
                    aria-invalid={Boolean(fieldErrors.duration)}
                    aria-describedby={fieldErrors.duration ? 'exam-duration-error' : undefined}
                    onChange={event => updateFormField('duration', event.target.value)}
                    className={inputClass(Boolean(fieldErrors.duration))}
                    placeholder="e.g. 3 Hours"
                  />
                  {fieldErrors.duration && <p id="exam-duration-error" role="alert" className="mt-1 text-sm text-red-600">{fieldErrors.duration}</p>}
                </div>
              </div>
              <div>
                <label htmlFor="exam-weightage" className={labelClass}>Weightage (%) <span className="text-red-600">*</span></label>
                <input
                  id="exam-weightage"
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  value={form.weightage}
                  aria-invalid={Boolean(fieldErrors.weightage)}
                  aria-describedby={fieldErrors.weightage ? 'exam-weightage-error' : undefined}
                  onChange={event => updateFormField('weightage', event.target.value)}
                  className={inputClass(Boolean(fieldErrors.weightage))}
                />
                {fieldErrors.weightage && <p id="exam-weightage-error" role="alert" className="mt-1 text-sm text-red-600">{fieldErrors.weightage}</p>}
              </div>
              <div>
                <label htmlFor="exam-type-status" className={labelClass}>Status <span className="text-red-600">*</span></label>
                <SearchableSelect
                  id="exam-type-status"
                  value={form.status}
                  aria-invalid={Boolean(fieldErrors.status)}
                  aria-describedby={fieldErrors.status ? 'exam-type-status-error' : undefined}
                  onChange={event => updateFormField('status', event.target.value as ExamTypeForm['status'])}
                  className={inputClass(Boolean(fieldErrors.status))}
                >
                  <option value="">Select status</option>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </SearchableSelect>
                {fieldErrors.status && <p id="exam-type-status-error" role="alert" className="mt-1 text-sm text-red-600">{fieldErrors.status}</p>}
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="exam-description" className={labelClass}>
                  Description <span className="font-normal text-default-500">(optional)</span>
                </label>
                <textarea
                  id="exam-description"
                  maxLength={2000}
                  rows={4}
                  value={form.description}
                  onChange={event => updateFormField('description', event.target.value)}
                  className={`${inputClass(false)} resize-y`}
                  placeholder="Brief description of this exam category"
                />
              </div>
            </div>
            <footer className="flex flex-wrap justify-end gap-3 border-t border-default-200 px-5 py-4 sm:px-7">
              <Link to="/academics/exam-types" className="btn border border-default-200 bg-white text-default-700">
                Cancel
              </Link>
              <button
                type="submit"
                disabled={saving || loadingCategory || loadingAcademicYear || Boolean(error)}
                className="btn inline-flex items-center bg-primary text-white disabled:opacity-60"
              >
                <LuSave className="mr-2 size-4" />{loadingCategory || loadingAcademicYear ? 'Loading...' : saving ? 'Saving...' : isEditing ? 'Save Changes' : 'Add Exam Category'}
              </button>
            </footer>
          </form>
        </section>
      </main>
    </>
  );
};

export default ExamTypeCreate;
