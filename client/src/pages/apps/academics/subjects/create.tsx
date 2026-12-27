import { useState, useEffect, type FormEvent } from 'react';
import { FormStepFooter, FormStepSection as FormSection, FormStepTabs } from '@/components/FormStepWizard';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  LuArrowLeft,
  LuLayers,
  LuFileText,
  LuSave,
  LuSparkles,
} from 'react-icons/lu';
import type { IconType } from 'react-icons';
import PageMeta from '@/components/PageMeta';
import { SearchableSelect } from '@/components/SearchableSelect';
import { showSuccess, showError, showWarning } from '@/utils/swal';
import { type Subject } from '@/interfaces/courseInterface';
import { useCourseStore } from '@/store';
const getSubjects = (params?: { active_only?: boolean }) => useCourseStore.getState().fetchSubjects(params);
const createSubject = (data: Parameters<ReturnType<typeof useCourseStore.getState>['createSubject']>[0]) => useCourseStore.getState().createSubject(data);
const updateSubject = (id: string, data: Parameters<ReturnType<typeof useCourseStore.getState>['updateSubject']>[1]) => useCourseStore.getState().updateSubject(id, data);

type FormSectionDefinition = {
  id: string;
  title: string;
  icon: IconType;
};

const formSections: FormSectionDefinition[] = [
  { id: 'subject-identity', title: '1. Subject Identity & Classification', icon: LuLayers },
  { id: 'academic-credits', title: '2. Academic Credits & Operational Details', icon: LuFileText },
];

const inputClass =
  'mt-1 block w-full rounded-md border border-default-200 bg-white px-3 py-2 text-sm text-default-800 shadow-sm outline-none focus:border-primary focus:ring-0';

const SubjectCreate = () => {
  const navigate = useNavigate();
  const { id: subjectId } = useParams<{ id?: string }>();
  const isEditing = Boolean(subjectId);

  const [activeSection, setActiveSection] = useState(formSections[0].id);
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Form Fields
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [type, setType] = useState<'Core' | 'Elective' | 'Practical' | 'Theory'>('Core');
  const [credits, setCredits] = useState<number>(3.0);
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<'Active' | 'Inactive'>('Active');

  useEffect(() => {
    if (!isEditing || !subjectId) return;
    setIsLoading(true);
    getSubjects()
      .then(list => {
        const found = list.find((s: Subject) => s.id === subjectId);
        if (found) {
          setCode(found.code || '');
          setName(found.name || '');
          setType(found.type || 'Core');
          setCredits(Number(found.credits) || 3.0);
          setDescription(found.description || '');
          setStatus(found.status.toLowerCase() === 'active' ? 'Active' : 'Inactive');
        } else {
          showError('Subject Not Found', 'Could not locate the requested subject.');
          navigate('/academics/subjects');
        }
      })
      .catch(err => {
        showError('Failed to load subject', err instanceof Error ? err.message : 'Error fetching subject');
      })
      .finally(() => setIsLoading(false));
  }, [subjectId, isEditing, navigate]);

  const handleGenerateCode = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      showWarning('Name Required', 'Please enter a subject name first to generate a code.');
      return;
    }
    const words = trimmed.split(/\s+/);
    const prefix =
      words.length > 1
        ? words.map(w => (w.charAt(0) || '').toUpperCase()).join('').slice(0, 4)
        : trimmed.slice(0, 4).toUpperCase();
    const rand = Math.floor(100 + Math.random() * 900);
    setCode(`SUB-${prefix || 'GEN'}-${rand}`);
  };

  const goToSection = (section: FormSectionDefinition) => {
    setActiveSection(section.id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    if (!name.trim()) {
      showWarning('Validation Warning', 'Subject name is required.');
      goToSection(formSections[0]);
      return;
    }
    if (!code.trim()) {
      showWarning('Validation Warning', 'Subject code is required.');
      return;
    }
    if (name.trim().length < 2 || name.trim().length > 200) {
      showWarning('Invalid Subject Name', 'Subject name must be between 2 and 200 characters.');
      goToSection(formSections[0]);
      return;
    }
    if (!/^[A-Z0-9._/-]{2,80}$/i.test(code.trim())) {
      showWarning('Invalid Subject Code', 'Use 2–80 letters, numbers, periods, underscores, hyphens, or slashes for the subject code.');
      goToSection(formSections[0]);
      return;
    }
    if (!Number.isFinite(Number(credits)) || Number(credits) < 0.5 || Number(credits) > 12) {
      showWarning('Invalid Credits', 'Credit weightage must be between 0.5 and 12.');
      goToSection(formSections[1]);
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        code: code.trim().toUpperCase(),
        name: name.trim(),
        type,
        credits: Number(credits),
        description: description.trim(),
        status,
      };

      if (isEditing && subjectId) {
        await updateSubject(subjectId, payload);
        await showSuccess('Subject Updated', `Subject "${payload.name}" updated successfully.`);
      } else {
        await createSubject(payload);
        await showSuccess('Subject Created', `Subject "${payload.name}" created successfully.`);
      }

      navigate('/academics/subjects');
    } catch (err: unknown) {
      showError('Error Saving Subject', err instanceof Error ? err.message : 'Failed to save subject.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <PageMeta
        title={isEditing ? 'Edit Subject' : 'Create Subject'}
      />

      <main className="relative min-h-[calc(100vh-4rem)] p-4 sm:p-6 lg:p-8 space-y-6">
        {/* Top Header & Action Bar */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-default-200 pb-4">
          <div className="flex items-center gap-3">
            <Link
              to="/academics/subjects"
              className="flex size-9 items-center justify-center rounded-lg border border-default-200 bg-white text-default-600 hover:bg-default-50 shadow-xs"
            >
              <LuArrowLeft className="size-4" />
            </Link>
          </div>

          <div className="flex items-center gap-2">
            <Link
              to="/academics/subjects"
              className="rounded-lg border border-default-200 bg-white px-4 py-2 text-xs font-medium text-default-700 shadow-xs hover:bg-default-50"
            >
              Cancel
            </Link>
            <button
              type="button"
              onClick={() => handleSubmit()}
              disabled={isSubmitting || isLoading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-primary/90 disabled:opacity-50"
            >
              <LuSave className="size-3.5" />
              {isSubmitting ? 'Saving...' : isEditing ? 'Update Subject' : 'Save Subject'}
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className="py-20 text-center text-sm text-default-500">Loading subject details...</div>
        ) : (
          <div className="space-y-4">
            <FormStepTabs
              sections={formSections}
              activeSection={activeSection}
              onSelect={goToSection}
            />

            {/* Form Content */}
            <form onSubmit={handleSubmit} className="min-w-0">
              {/* SECTION 1: IDENTITY & CLASSIFICATION */}
              {activeSection === formSections[0].id && (
              <FormSection {...formSections[0]}>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-default-700">
                      Subject Name <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={200}
                      value={name}
                      onChange={e => setName(e.target.value)}
                      placeholder="e.g. Advanced Data Structures and Algorithms"
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-semibold text-default-700">
                        Subject Code <span className="text-rose-500">*</span>
                      </label>
                      <button
                        type="button"
                        onClick={handleGenerateCode}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
                      >
                        <LuSparkles className="size-3 text-amber-500" /> Auto-generate
                      </button>
                    </div>
                    <input
                      type="text"
                      required
                      maxLength={80}
                      value={code}
                      onChange={e => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9._/-]/g, ''))}
                      placeholder="e.g. SUB-DSA-101"
                      className={`${inputClass} font-mono`}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-default-700">Subject Type</label>
                    <SearchableSelect
                      value={type}
                      onChange={e => setType(e.target.value as 'Core' | 'Elective' | 'Practical' | 'Theory')}
                      className={inputClass}
                    >
                      <option value="Core">Core Subject</option>
                      <option value="Elective">Elective</option>
                      <option value="Theory">Theory Only</option>
                      <option value="Practical">Laboratory / Practical</option>
                    </SearchableSelect>
                  </div>
                </div>
                <FormStepFooter sections={formSections} stepIndex={0} onSelect={goToSection} />
              </FormSection>
              )}

              {/* SECTION 2: CREDITS & OPERATIONAL DETAILS */}
              {activeSection === formSections[1].id && (
              <FormSection {...formSections[1]}>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-default-700">Credit Weightage (Units)</label>
                    <input
                      type="number"
                      step="0.5"
                      min="0.5"
                      max="12.0"
                      value={credits}
                      onChange={e => setCredits(parseFloat(e.target.value) || 0)}
                      className={inputClass}
                    />
                    <p className="mt-1 text-[11px] text-default-400">Institutional credit point value</p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-default-700">Status</label>
                    <SearchableSelect
                      value={status}
                      onChange={e => setStatus(e.target.value as 'Active' | 'Inactive')}
                      className={inputClass}
                    >
                      <option value="Active">Active (Available for allocation)</option>
                      <option value="Inactive">Inactive (Archived)</option>
                    </SearchableSelect>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-default-700">Description & Syllabus Summary</label>
                    <textarea
                      rows={4}
                      maxLength={500}
                      value={description}
                      onChange={e => setDescription(e.target.value)}
                      placeholder="Brief summary of subject objectives, curriculum scope, and prerequisite topics..."
                      className={inputClass}
                    />
                  </div>
                </div>
                <FormStepFooter
                  sections={formSections}
                  stepIndex={1}
                  onSelect={goToSection}
                  finalActions={
                    <>
                      <Link
                        to="/academics/subjects"
                        className="rounded-lg border border-default-200 bg-white px-5 py-2 text-sm font-medium text-default-700 shadow-xs hover:bg-default-50"
                      >
                        Cancel
                      </Link>
                      <button
                        type="submit"
                        disabled={isSubmitting || isLoading}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-5 py-2 text-sm font-medium text-white shadow-xs hover:bg-primary/90 disabled:opacity-50"
                      >
                        <LuSave className="size-4" />
                        {isSubmitting ? 'Saving...' : isEditing ? 'Update Subject' : 'Save Subject'}
                      </button>
                    </>
                  }
                />
              </FormSection>
              )}
            </form>
          </div>
        )}
      </main>
    </>
  );
};

export default SubjectCreate;
