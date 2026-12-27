import { useState, useEffect, type FormEvent } from 'react';
import { FormStepFooter, FormStepSection as FormSection, FormStepTabs } from '@/components/FormStepWizard';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  LuArrowLeft,
  LuFolder,
  LuFileText,
  LuSave,
  LuSparkles,
} from 'react-icons/lu';
import type { IconType } from 'react-icons';
import PageMeta from '@/components/PageMeta';
import { SearchableSelect } from '@/components/SearchableSelect';
import { showSuccess, showError, showWarning } from '@/utils/swal';
import { type CourseCategory } from '@/interfaces/courseInterface';
import { useCourseStore } from '@/store';
const getCourseCategories = () => useCourseStore.getState().fetchCourseCategories();
const createCourseCategory = (data: Parameters<ReturnType<typeof useCourseStore.getState>['createCourseCategory']>[0]) => useCourseStore.getState().createCourseCategory(data);
const updateCourseCategory = (id: string, data: Parameters<ReturnType<typeof useCourseStore.getState>['updateCourseCategory']>[1]) => useCourseStore.getState().updateCourseCategory(id, data);

type FormSectionDefinition = {
  id: string;
  title: string;
  icon: IconType;
};

const formSections: FormSectionDefinition[] = [
  { id: 'category-identity', title: '1. Category Identity & Naming', icon: LuFolder },
  { id: 'category-details', title: '2. Description & Operational Status', icon: LuFileText },
];

const inputClass =
  'mt-1 block w-full rounded-md border border-default-200 bg-white px-3 py-2 text-sm text-default-800 shadow-sm outline-none focus:border-primary focus:ring-0';

const CourseCategoryCreate = () => {
  const navigate = useNavigate();
  const { id: categoryId } = useParams<{ id?: string }>();
  const isEditing = Boolean(categoryId);

  const [activeSection, setActiveSection] = useState(formSections[0].id);
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Form Fields
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<'Active' | 'Inactive'>('Active');

  useEffect(() => {
    if (!isEditing || !categoryId) return;
    setIsLoading(true);
    getCourseCategories()
      .then(categories => {
        const found = categories.find((c: CourseCategory) => c.id === categoryId);
        if (found) {
          setName(found.name || '');
          setCode(found.code || '');
          setDescription(found.description || '');
          setStatus((found.status as 'Active' | 'Inactive') || 'Active');
        } else {
          showError('Category Not Found', 'Could not locate the requested category.');
          navigate('/academics/courses/categories');
        }
      })
      .catch(err => {
        showError('Failed to load category', err instanceof Error ? err.message : 'Error fetching category');
      })
      .finally(() => setIsLoading(false));
  }, [categoryId, isEditing, navigate]);

  const handleGenerateCode = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      showWarning('Name Required', 'Please enter a category name first to auto-generate a code.');
      return;
    }
    const words = trimmed.split(/\s+/);
    const prefix =
      words.length > 1
        ? words.map(w => (w.charAt(0) || '').toUpperCase()).join('').slice(0, 4)
        : trimmed.slice(0, 4).toUpperCase();
    const rand = Math.floor(10 + Math.random() * 90);
    setCode(`CAT-${prefix || 'GEN'}-${rand}`);
  };

  const goToSection = (section: FormSectionDefinition) => {
    setActiveSection(section.id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    if (!name.trim()) {
      showWarning('Validation Warning', 'Category name is required.');
      goToSection(formSections[0]);
      return;
    }
    if (name.trim().length > 200 || description.trim().length > 2000) {
      showWarning('Category Details Too Long', 'The category name can be up to 200 characters and its description up to 2,000 characters.');
      goToSection(formSections[0]);
      return;
    }
    if (code.trim().length > 60 || (code.trim() && !/^[A-Z0-9._/-]+$/i.test(code.trim()))) {
      showWarning('Invalid Category Code', 'Use up to 60 letters, numbers, periods, underscores, hyphens, or slashes for the category code.');
      goToSection(formSections[0]);
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        name: name.trim(),
        code: code.trim() || undefined,
        description: description.trim(),
        status,
      };

      if (isEditing && categoryId) {
        await updateCourseCategory(categoryId, payload);
        await showSuccess('Category Updated', `Category "${payload.name}" updated successfully.`);
      } else {
        await createCourseCategory(payload);
        await showSuccess('Category Created', `Category "${payload.name}" created successfully.`);
      }

      navigate('/academics/courses/categories');
    } catch (err: unknown) {
      showError('Error Saving Category', err instanceof Error ? err.message : 'Failed to save course category.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <PageMeta
        title={isEditing ? 'Edit Course Category' : 'Create Course Category'}
      />

      <main className="relative min-h-[calc(100vh-4rem)] p-4 sm:p-6 lg:p-8 space-y-6">
        {/* Top Header & Action Bar */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-default-200 pb-4">
          <div className="flex items-center gap-3">
            <Link
              to="/academics/courses/categories"
              className="flex size-9 items-center justify-center rounded-lg border border-default-200 bg-white text-default-600 hover:bg-default-50 shadow-xs"
            >
              <LuArrowLeft className="size-4" />
            </Link>
          </div>

          <div className="flex items-center gap-2">
            <Link
              to="/academics/courses/categories"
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
              {isSubmitting ? 'Saving...' : isEditing ? 'Update Category' : 'Save Category'}
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className="py-20 text-center text-sm text-default-500">Loading category information...</div>
        ) : (
          <div className="space-y-4">
            <FormStepTabs
              sections={formSections}
              activeSection={activeSection}
              onSelect={goToSection}
            />

            {/* Form Content */}
            <form onSubmit={handleSubmit} className="min-w-0">
              {/* SECTION 1: IDENTITY & NAMING */}
              {activeSection === formSections[0].id && (
              <FormSection {...formSections[0]}>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-default-700">
                      Category Name <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={200}
                      value={name}
                      onChange={e => setName(e.target.value)}
                      placeholder="e.g. Computer Science & Software Engineering"
                      className={inputClass}
                    />
                    <p className="mt-1 text-[11px] text-default-400">
                      Displayed on student enquiry portals and curriculum catalog menus.
                    </p>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-semibold text-default-700">Category Code</label>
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
                      maxLength={60}
                      value={code}
                      onChange={e => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9._/-]/g, ''))}
                      placeholder="e.g. CAT-CS-01"
                      className={`${inputClass} font-mono`}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-default-700">Operational Status</label>
                    <SearchableSelect
                      value={status}
                      onChange={e => setStatus(e.target.value as 'Active' | 'Inactive')}
                      className={inputClass}
                    >
                      <option value="Active">Active (Courses can be assigned)</option>
                      <option value="Inactive">Inactive (Archived)</option>
                    </SearchableSelect>
                  </div>
                </div>
                <FormStepFooter sections={formSections} stepIndex={0} onSelect={goToSection} />
              </FormSection>
              )}

              {/* SECTION 2: DESCRIPTION & DETAILS */}
              {activeSection === formSections[1].id && (
              <FormSection {...formSections[1]}>
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-default-700">Category Description</label>
                    <textarea
                      rows={4}
                      maxLength={2000}
                      value={description}
                      onChange={e => setDescription(e.target.value)}
                      placeholder="Outline the domain, learning scope, and types of courses governed under this category..."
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
                        to="/academics/courses/categories"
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
                        {isSubmitting ? 'Saving...' : isEditing ? 'Update Category' : 'Save Category'}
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

export default CourseCategoryCreate;
