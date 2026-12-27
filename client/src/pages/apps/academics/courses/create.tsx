import { useState, useEffect, type FormEvent } from 'react';
import SearchableSelect from '@/components/SearchableSelect';
import { FormStepFooter, FormStepSection as FormSection, FormStepTabs } from '@/components/FormStepWizard';
import { MultiSelectAutocomplete, type MultiSelectOption } from '@/components/MultiSelectAutocomplete';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  LuArrowLeft,
  LuBookOpen,

  LuClock,
  LuCreditCard,
  LuExternalLink,
  LuFileText,
  LuLayers,
  LuPlus,
  LuSave,
  LuSparkles,
  LuTrash2,
  LuUpload,
  LuX,
} from 'react-icons/lu';
import type { IconType } from 'react-icons';
import PageMeta from '@/components/PageMeta';
import { showSuccess, showError, showWarning } from '@/utils/swal';
import {
  DEFAULT_INSTALLMENT_FREQUENCIES,
  computeAutoInstallmentAmounts,
  getCourseDurationMonths,
  getDefaultCountsForFrequency,
  getMaxInstallmentsForFrequency,
  resolveInstitutionFrequencies,
  type InstallmentFrequencyConfig,
} from '@/utils/admissionFeePlans';
import { getSystemSettings } from '@/services/systemSettingsService';
import { type Branch } from '@/interfaces/branchInterface';
import { useBranchStore } from '@/store';
const getBranches = (params?: { for_dropdown?: boolean; for_transfer?: boolean }) => useBranchStore.getState().fetchBranches(params);
import { usePermissions } from '@/utils/permissions';
import RichHtmlEditor from '@/components/RichHtmlEditor';
import { getFullPhotoUrl } from '@/store/admissionStore';
import { type CourseCategory, type AcademicLevel, type FeeType, type Subject } from '@/interfaces/courseInterface';
import { useCourseStore } from '@/store';
import { generateDefaultCourseCode } from '@/store/courseStore';
const getCourseById = (id: string) => useCourseStore.getState().fetchCourseById(id);
const createCourse = (data: Parameters<ReturnType<typeof useCourseStore.getState>['createCourse']>[0]) => useCourseStore.getState().createCourse(data);
const updateCourse = (id: string, data: Parameters<ReturnType<typeof useCourseStore.getState>['updateCourse']>[1]) => useCourseStore.getState().updateCourse(id, data);
const uploadCourseBrochure = (file: File) => useCourseStore.getState().uploadCourseBrochure(file);
const getCourseCategories = () => useCourseStore.getState().fetchCourseCategories();
const getSubjects = (params?: { active_only?: boolean }) => useCourseStore.getState().fetchSubjects(params);
const createCourseCategory = (data: Parameters<ReturnType<typeof useCourseStore.getState>['createCourseCategory']>[0]) => useCourseStore.getState().createCourseCategory(data);
const getAcademicLevels = () => useCourseStore.getState().fetchAcademicLevels();
const createAcademicLevel = (data: Parameters<ReturnType<typeof useCourseStore.getState>['createAcademicLevel']>[0]) => useCourseStore.getState().createAcademicLevel(data);
const getFeeTypes = () => useCourseStore.getState().fetchFeeTypes();
const createFeeType = (data: Parameters<ReturnType<typeof useCourseStore.getState>['createFeeType']>[0]) => useCourseStore.getState().createFeeType(data);

type FormSectionDefinition = {
  id: string;
  title: string;
  icon: IconType;
};

const formSections: FormSectionDefinition[] = [
  { id: 'basic-information', title: 'Basic Info', icon: LuBookOpen },
  { id: 'duration-mode', title: 'Duration & Delivery', icon: LuClock },
  { id: 'description-syllabus', title: 'Syllabus & Eligibility', icon: LuFileText },
  { id: 'associated-subjects', title: 'Subjects', icon: LuLayers },
  { id: 'fee-configuration', title: 'Fee Structure', icon: LuCreditCard },
];

const inputClass =
  'mt-1 block w-full rounded-md border border-default-200 bg-white px-3 py-2 text-sm text-default-800 shadow-sm outline-none focus:border-primary focus:ring-0';

const normalizeClientMode = (m?: string): 'Classroom' | 'Online' | 'Hybrid' => {
  if (!m) return 'Classroom';
  const lower = m.toLowerCase();
  if (lower.includes('online')) return 'Online';
  if (lower.includes('hybrid')) return 'Hybrid';
  return 'Classroom';
};

const normalizeClientDurationUnit = (u?: string): 'Days' | 'Weeks' | 'Months' | 'Years' => {
  if (!u) return 'Months';
  const lower = u.toLowerCase();
  if (lower.startsWith('day')) return 'Days';
  if (lower.startsWith('week')) return 'Weeks';
  if (lower.startsWith('year')) return 'Years';
  return 'Months';
};

const CourseCreate = () => {
  const navigate = useNavigate();
  const { courseId } = useParams<{ courseId?: string }>();
  const isEditing = Boolean(courseId);

  const [activeSection, setActiveSection] = useState(formSections[0].id);
  const { isBranchRestricted, branchIds } = usePermissions();
  const [branches, setBranches] = useState<Branch[]>([]);
  const [categories, setCategories] = useState<CourseCategory[]>([]);
  const [academicLevels, setAcademicLevels] = useState<AcademicLevel[]>([]);
  const [feeTypes, setFeeTypes] = useState<FeeType[]>([]);
  const [allSubjects, setAllSubjects] = useState<Subject[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Quick inline panels (No modal)
  const [showQuickAddCat, setShowQuickAddCat] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');

  const [showQuickAddLevel, setShowQuickAddLevel] = useState(false);
  const [newLevelName, setNewLevelName] = useState('');
  const [newLevelDesc, setNewLevelDesc] = useState('');

  const [showQuickAddFeeType, setShowQuickAddFeeType] = useState(false);
  const [newFeeTypeName, setNewFeeTypeName] = useState('');
  const [newFeeTypeDesc, setNewFeeTypeDesc] = useState('');

  // Form Fields
  const [name, setName] = useState('');
  const [code, setCode] = useState(() => (courseId ? '' : generateDefaultCourseCode()));
  const [rollNumberPrefix, setRollNumberPrefix] = useState('');
  const [rollNumberStart, setRollNumberStart] = useState(1);
  const [selectedBranchIds, setSelectedBranchIds] = useState<string[]>([]);
  const [category, setCategory] = useState('');
  const [level, setLevel] = useState('Undergraduate');
  const [durationValue, setDurationValue] = useState<number | ''>(6);
  const [durationUnit, setDurationUnit] = useState<'Days' | 'Weeks' | 'Months' | 'Years'>('Months');
  const [mode, setMode] = useState<'Classroom' | 'Online' | 'Hybrid'>('Classroom');
  const [description, setDescription] = useState('');
  const [syllabus, setSyllabus] = useState('');
  const [eligibility, setEligibility] = useState('');
  const [prerequisites, setPrerequisites] = useState('');
  const [materialsResources, setMaterialsResources] = useState('');
  const [brochureUrl, setBrochureUrl] = useState('');
  const [brochureFileName, setBrochureFileName] = useState('');
  const [uploadingBrochure, setUploadingBrochure] = useState(false);
  const [isPublic, setIsPublic] = useState(true);
  const [status, setStatus] = useState<'Active' | 'Inactive' | 'Discontinued'>('Active');
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>([]);
  const [feeComponents, setFeeComponents] = useState<
    Array<{ id?: string; branch_id?: string | null; name: string; component_type: string; amount: number; due_date?: string; is_payable_on_apply: boolean }>
  >([
    { name: 'Tuition Fee', component_type: 'tuition', amount: 25000, due_date: '', is_payable_on_apply: false },
    { name: 'Admission & Registration Fee', component_type: 'registration', amount: 2500, due_date: '', is_payable_on_apply: true },
  ]);
  const [institutionFrequencies, setInstitutionFrequencies] = useState<InstallmentFrequencyConfig[]>(
    DEFAULT_INSTALLMENT_FREQUENCIES,
  );
  const [allowCourseInstallments, setAllowCourseInstallments] = useState(true);
  const [allowedCadences, setAllowedCadences] = useState<string[]>(['monthly']);
  const [countsByCadence, setCountsByCadence] = useState<Record<string, number[]>>({
    monthly: [2, 3, 6],
    quarterly: [2, 4],
    half_yearly: [2],
    custom: [2, 3, 4],
  });
  const [downPaymentAmount, setDownPaymentAmount] = useState<string>('');
  const [customAmountsByPlan, setCustomAmountsByPlan] = useState<Record<string, string[]>>({});
  const [customCountInput, setCustomCountInput] = useState<Record<string, string>>({});
  const [countErrorByCadence, setCountErrorByCadence] = useState<Record<string, string>>({});

  useEffect(() => {
    setIsLoading(true);
    Promise.all([
      getBranches({ for_dropdown: true }).catch(() => []),
      getCourseCategories(),
      getSubjects({ active_only: true }).then((list) =>
        list.filter((s) => String(s.status || 'active').trim().toLowerCase() === 'active'),
      ),
      getAcademicLevels().catch(() => []),
      getFeeTypes().catch(() => []),
      getSystemSettings().catch(() => null),
    ])
      .then(([bList, cats, subs, lvls, fTypes, sysPayload]) => {
        setBranches(bList);
        if (!courseId && bList.length > 0 && isBranchRestricted && branchIds[0]) {
          setSelectedBranchIds([branchIds[0]]);
        }
        setCategories(cats);
        setAllSubjects(subs);
        setAcademicLevels(lvls);
        setFeeTypes(fTypes);
        const freqs = resolveInstitutionFrequencies(sysPayload?.settings?.fee_settings?.installment_frequencies);
        setInstitutionFrequencies(freqs);
        if (!courseId) {
          const enabledFreqs = freqs.filter(f => f.enabled !== false);
          if (enabledFreqs.length > 0 && !enabledFreqs.some(f => allowedCadences.includes(f.code))) {
            setAllowedCadences([enabledFreqs[0]!.code]);
          }
        }
        if (cats.length > 0 && !category) {
          setCategory(cats[0].name);
        }
        const activeLevels = lvls.filter((l) => l.status.toLowerCase() === 'active');
        if (!courseId && activeLevels.length > 0 && !activeLevels.some((l) => l.name === level)) {
          setLevel(activeLevels[0]!.name);
        }

        if (courseId) {
          return getCourseById(courseId).then(course => {
            if (course) {
              setName(course.name || '');
              setCode(course.code || '');
              setSelectedBranchIds(
                Array.isArray(course.branch_ids) && course.branch_ids.length > 0
                  ? course.branch_ids
                  : course.branch_id
                    ? [course.branch_id]
                    : [],
              );
              setCategory(course.category || cats[0]?.name || 'General');
              setLevel(course.level || 'Undergraduate');
              setDurationValue(course.duration_value || 6);
              setDurationUnit(normalizeClientDurationUnit(course.duration_unit));
              setMode(normalizeClientMode(course.mode));
              setDescription(course.description || '');
              setSyllabus(course.syllabus || '');
              setEligibility(course.eligibility || '');
              setPrerequisites(course.prerequisites || '');
              setMaterialsResources(course.extra?.materials_resources || '');
              const rollCfg = (course.extra as { roll_number_config?: { prefix?: string; start_number?: number } } | undefined)?.roll_number_config;
              if (rollCfg) {
                setRollNumberPrefix(rollCfg.prefix || '');
                setRollNumberStart(Math.max(1, Number(rollCfg.start_number) || 1));
              }
              setBrochureUrl(course.brochure_url || '');
              setBrochureFileName(
                course.brochure_url ? course.brochure_url.split('/').pop() || 'course-brochure.pdf' : '',
              );
              setIsPublic(course.is_public ?? true);
              setStatus(
                course.status.toLowerCase() === 'active'
                  ? 'Active'
                  : course.status.toLowerCase() === 'inactive'
                  ? 'Inactive'
                  : 'Discontinued'
              );
              setSelectedSubjects(course.subjects ? course.subjects.map(s => s.id) : []);
              if (course.fee_components && course.fee_components.length > 0) {
                setFeeComponents(
                  course.fee_components.map(f => ({
                    id: f.id,
                    branch_id: f.branch_id || null,
                    name: f.name || 'Course Fee',
                    component_type: (f.component_type || 'tuition').toLowerCase(),
                    amount: Math.max(0, Number(f.amount) || 0),
                    due_date: f.due_date ? String(f.due_date).slice(0, 10) : '',
                    is_payable_on_apply: Boolean(f.is_payable_on_apply),
                  }))
                );
              }
              const instCfg = course.extra?.installment_config;
              if (instCfg && typeof instCfg === 'object') {
                setAllowCourseInstallments(instCfg.allow_installments !== false);
                if (Array.isArray(instCfg.allowed_cadences)) {
                  setAllowedCadences(instCfg.allowed_cadences);
                }
                if (instCfg.installment_counts_by_cadence) {
                  setCountsByCadence(prev => ({
                    ...prev,
                    ...instCfg.installment_counts_by_cadence,
                  }));
                }
                if (instCfg.down_payment_amount !== undefined && instCfg.down_payment_amount !== null) {
                  setDownPaymentAmount(String(instCfg.down_payment_amount));
                }
                if (instCfg.custom_amounts_by_plan && typeof instCfg.custom_amounts_by_plan === 'object') {
                  const mapped: Record<string, string[]> = {};
                  for (const [pk, vals] of Object.entries(instCfg.custom_amounts_by_plan)) {
                    if (Array.isArray(vals)) {
                      mapped[pk] = vals.map((v) => String(v));
                    }
                  }
                  setCustomAmountsByPlan(mapped);
                }
              }
            }
          });
        }
      })
      .catch(console.error)
      .finally(() => setIsLoading(false));
  }, [courseId]);

  const handleGenerateCode = () => {
    setCode(generateDefaultCourseCode(name));
  };

  const goToSection = (section: FormSectionDefinition) => {
    setActiveSection(section.id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSaveLevel = async () => {
    const levelName = newLevelName.trim();
    if (!levelName) return;
    if (levelName.length < 2 || levelName.length > 200 || newLevelDesc.trim().length > 2000) {
      showWarning('Invalid Academic Level', 'Academic level name must be between 2 and 200 characters.');
      return;
    }
    try {
      const created = await createAcademicLevel({
        name: levelName,
        description: newLevelDesc.trim(),
      });
      setAcademicLevels(prev => [...prev, created]);
      setLevel(created.name);
      setNewLevelName('');
      setNewLevelDesc('');
      setShowQuickAddLevel(false);
      showSuccess('Academic Level Added', `Academic level "${created.name}" added successfully.`);
    } catch (err: unknown) {
      showError('Failed to add academic level', err instanceof Error ? err.message : 'Error creating academic level');
    }
  };

  const handleSaveFeeType = async () => {
    const feeTypeName = newFeeTypeName.trim();
    if (!feeTypeName) return;
    if (feeTypeName.length < 2 || feeTypeName.length > 200 || newFeeTypeDesc.trim().length > 2000) {
      showWarning('Invalid Fee Type', 'Fee type name must be between 2 and 200 characters.');
      return;
    }
    try {
      const created = await createFeeType({
        name: feeTypeName,
        description: newFeeTypeDesc.trim(),
      });
      setFeeTypes(prev => [...prev, created]);
      setNewFeeTypeName('');
      setNewFeeTypeDesc('');
      setShowQuickAddFeeType(false);
      showSuccess('Fee Type Added', `Fee type "${created.name}" is now ready to select.`);
    } catch (err: unknown) {
      showError('Failed to add fee type', err instanceof Error ? err.message : 'Error creating fee type');
    }
  };

  const handleSaveCategory = async (e: FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    if (newCatName.trim().length < 2 || newCatName.trim().length > 200 || newCatDesc.trim().length > 2000) {
      showWarning('Invalid Category Details', 'Category names must be 2–200 characters and descriptions no more than 2,000 characters.');
      return;
    }
    try {
      const cat = await createCourseCategory({
        name: newCatName.trim(),
        description: newCatDesc.trim(),
      });
      setCategories(prev => [...prev, cat]);
      setCategory(cat.name);
      setNewCatName('');
      setNewCatDesc('');
      setShowQuickAddCat(false);
      showSuccess('Category Created', `Category "${cat.name}" added successfully.`);
    } catch (err: unknown) {
      showError('Failed to add category', err instanceof Error ? err.message : 'Error creating category');
    }
  };

  const handleSubmit = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    if (!name.trim()) {
      showWarning('Required Field', 'Course name is required.');
      return;
    }
    if (name.trim().length < 2 || name.trim().length > 200) {
      showWarning('Invalid Course Name', 'Course name must be between 2 and 200 characters.');
      return;
    }
    if (description.length > 5000 || syllabus.length > 20000 || eligibility.length > 2000
      || prerequisites.length > 2000 || materialsResources.length > 20000) {
      showWarning('Course Details Too Long', 'Descriptions and learning resources exceed the supported content length.');
      return;
    }
    if (Number(durationValue) > 1000) {
      showWarning('Invalid Course Duration', 'Course duration cannot exceed 1,000 units.');
      return;
    }
    if (code.trim().length > 80 || (code.trim() && !/^[A-Z0-9._/-]+$/i.test(code.trim()))) {
      showWarning('Invalid Course Code', 'Use up to 80 letters, numbers, periods, underscores, hyphens, or slashes for the course code.');
      return;
    }
    if (rollNumberPrefix.trim().length > 60 || (rollNumberPrefix.trim() && !/^[A-Z0-9._/-]+$/i.test(rollNumberPrefix.trim()))) {
      showWarning('Invalid Roll Number Prefix', 'Use up to 60 letters, numbers, periods, underscores, hyphens, or slashes for the roll number prefix.');
      return;
    }
    if (!Number.isInteger(rollNumberStart) || rollNumberStart < 1 || rollNumberStart > 1_000_000_000) {
      showWarning('Invalid Starting Roll Number', 'Starting roll number must be a whole number between 1 and 1,000,000,000.');
      return;
    }
    const parsedDuration = Number(durationValue);
    if (!durationValue || !Number.isFinite(parsedDuration) || parsedDuration < 1 || !durationUnit) {
      showWarning('Required Field', 'Course duration is required and must be at least 1.');
      return;
    }

    const activeTotalFee = feeComponents
      .filter((f) => f.name && f.name.trim().length > 0)
      .reduce((acc, f) => acc + Math.max(0, Number(f.amount) || 0), 0);

    const sanitizedCustomAmounts: Record<string, number[]> = {};
    if (allowCourseInstallments) {
      for (const freqCode of allowedCadences) {
        const counts = countsByCadence[freqCode] || [];
        for (const cnt of counts) {
          const pk = `${freqCode}::${cnt}`;
          const rawArr = customAmountsByPlan[pk];
          if (Array.isArray(rawArr) && rawArr.length === cnt && rawArr.some((v) => String(v).trim() !== '')) {
            const parsed = rawArr.map((v) => Math.max(0, Number(v) || 0));
            const sum = Math.round(parsed.reduce((a, b) => a + b, 0) * 100) / 100;
            if (activeTotalFee > 0 && Math.abs(sum - activeTotalFee) > 1) {
              showWarning(
                'Installment Amount Mismatch',
                `Custom amounts for ${freqCode.replace(/_/g, ' ')} (${cnt} installments) total ₹${sum.toLocaleString('en-IN')}, which does not match Total Course Fee ₹${activeTotalFee.toLocaleString('en-IN')}. Click "Auto Calculate" or adjust amounts.`,
              );
              return;
            }
            sanitizedCustomAmounts[pk] = parsed;
          }
        }
      }
    }

    setIsSubmitting(true);
    try {
      // Clean and sanitize fee components
      const cleanFeeComponents = feeComponents
        .filter(f => f.name && f.name.trim().length > 0)
        .map(f => ({
          id: f.id,
          branch_id: f.branch_id || null,
          name: f.name.trim(),
          component_type: (f.component_type || 'tuition').toLowerCase(),
          amount: Math.max(0, Number(f.amount) || 0),
          due_date: f.due_date?.trim() ? f.due_date.trim() : null,
          is_payable_on_apply: Boolean(f.is_payable_on_apply),
        }));

      const payload = {
        name: name.trim(),
        code: code.trim() || undefined,
        branch_id: selectedBranchIds.length === 1 ? selectedBranchIds[0] : null,
        branch_ids: selectedBranchIds,
        category,
        level,
        duration_value: Number(durationValue) || 1,
        duration_unit: durationUnit,
        mode,
        description: description.trim(),
        syllabus: syllabus.trim(),
        eligibility: eligibility.trim(),
        prerequisites: prerequisites.trim(),
        brochure_url: brochureUrl.trim() || null,
        is_public: isPublic,
        status,
        subject_ids: selectedSubjects,
        extra: {
          materials_resources: materialsResources.trim(),
          roll_number_config: {
            prefix: rollNumberPrefix.trim(),
            start_number: Math.max(1, Number(rollNumberStart) || 1),
          },
          installment_config: {
            allow_installments: allowCourseInstallments,
            allowed_cadences: allowedCadences,
            installment_counts_by_cadence: countsByCadence,
            custom_amounts_by_plan: sanitizedCustomAmounts,
            down_payment_amount: downPaymentAmount.trim() ? Number(downPaymentAmount) : null,
          },
        },
        fee_components: cleanFeeComponents,
      };

      if (isEditing && courseId) {
        await updateCourse(courseId, payload);
        await showSuccess('Course Updated', 'Course updated successfully!');
      } else {
        await createCourse(payload);
        await showSuccess('Course Created', 'Course created successfully!');
      }
      navigate('/academics/courses');
    } catch (err: any) {
      const backendMsg = err?.response?.data?.message;
      const issues = err?.response?.data?.errors;
      let formattedErr = backendMsg || (err instanceof Error ? err.message : 'Failed to save course');
      if (Array.isArray(issues) && issues.length > 0) {
        formattedErr += ': ' + issues.map((iss: any) => `${iss.path?.join('.') || 'field'}: ${iss.message}`).join(', ');
      }
      showError('Error saving course', formattedErr);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <PageMeta title={`${isEditing ? 'Edit Course' : 'Create Course'} | Academics`} />
      <main className="space-y-6">
        {/* Top Header & Breadcrumb */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center justify-end">
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              to="/academics/courses"
              className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3.5 py-2 text-sm font-medium text-default-700 shadow-sm transition hover:bg-default-50"
            >
              <LuArrowLeft className="size-4" />
              Back to List
            </Link>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => handleSubmit()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-primary/90 disabled:opacity-50"
            >
              <LuSave className="size-4" />
              {isSubmitting ? 'Saving...' : isEditing ? 'Update Course' : 'Save Course'}
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className="card p-12 text-center text-sm text-default-500">Loading course details...</div>
        ) : (
          <div className="space-y-4">
            <FormStepTabs
              sections={formSections}
              activeSection={activeSection}
              onSelect={goToSection}
            />

            {/* Main Form (Active Step Only) */}
            <form onSubmit={handleSubmit} className="min-w-0">
              {/* SECTION 1: BASIC INFORMATION */}
              {activeSection === formSections[0].id && (
              <FormSection {...formSections[0]}>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-default-700">
                      Course Name <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={200}
                      value={name}
                      onChange={e => setName(e.target.value)}
                      placeholder="e.g. Bachelor of Science in Computer Science"
                      className={inputClass}
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-default-700 mb-1.5">
                      Branch / Campus Scope
                    </label>
                    <MultiSelectAutocomplete
                      options={branches.map(
                        (br): MultiSelectOption => ({
                          value: br.id,
                          label: br.name,
                          badge: br.code,
                        }),
                      )}
                      value={selectedBranchIds}
                      onChange={setSelectedBranchIds}
                      placeholder={
                        isBranchRestricted
                          ? 'Select branch(es)...'
                          : 'All Branches (Shared Course Catalog)'
                      }
                      searchPlaceholder="Search branches by name or code..."
                      emptyText="No branches found"
                      helperText={
                        selectedBranchIds.length === 0
                          ? 'Leave empty to assign this course to all branches (shared catalog).'
                          : `${selectedBranchIds.length} branch${selectedBranchIds.length === 1 ? '' : 'es'} selected.`
                      }
                      disabled={isBranchRestricted && branchIds.length <= 1}
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-semibold text-default-700">
                        Course Code <span className="text-rose-500">*</span>
                      </label>
                      <button
                        type="button"
                        onClick={handleGenerateCode}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
                      >
                        <LuSparkles className="size-3" /> Auto-Generate
                      </button>
                    </div>
                    <input
                      type="text"
                      maxLength={80}
                      value={code}
                      onChange={e => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9._/-]/g, ''))}
                      placeholder="e.g. BSC-123"
                      className={`${inputClass} font-mono`}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-default-700">
                      Course Roll Number Prefix
                    </label>
                    <input
                      type="text"
                      maxLength={60}
                      value={rollNumberPrefix}
                      onChange={e => setRollNumberPrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9._/-]/g, ''))}
                      placeholder={`e.g. ${code ? `${code}-` : 'BSC-'}`}
                      className={`${inputClass} font-mono`}
                    />
                    <p className="mt-1 text-[11px] text-default-500">
                      Used to auto-generate roll numbers for admissions in this course.
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-default-700">
                      Starting Roll Number
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={1000000000}
                      value={rollNumberStart}
                      onChange={e => setRollNumberStart(Math.max(1, parseInt(e.target.value, 10) || 1))}
                      className={`${inputClass} [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none`}
                    />
                    <p className="mt-1 text-[11px] text-default-500">
                      Preview: {(rollNumberPrefix ? (rollNumberPrefix.endsWith('-') ? rollNumberPrefix : `${rollNumberPrefix}-`) : (code ? `${code}-` : 'ROLL-'))}{String(rollNumberStart).padStart(2, '0')}
                    </p>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-semibold text-default-700">Course Category</label>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setShowQuickAddCat(prev => !prev)}
                          className="text-[11px] font-semibold text-primary hover:underline"
                        >
                          {showQuickAddCat ? '✕ Cancel' : '+ Quick Add'}
                        </button>
                        <span className="text-default-300">|</span>
                        <Link
                          to="/academics/courses/categories/create"
                          target="_blank"
                          className="text-[11px] font-semibold text-purple-600 hover:underline"
                        >
                          New Category Form ↗
                        </Link>
                      </div>
                    </div>
                    <SearchableSelect
                      value={category}
                      onChange={e => setCategory(e.target.value)}
                      className={inputClass}
                    >
                      {categories.map(cat => (
                        <option key={cat.id} value={cat.name}>{cat.name}</option>
                      ))}
                    </SearchableSelect>

                    {/* Inline Quick Add Category (No popup modal) */}
                    {showQuickAddCat && (
                      <div className="mt-2.5 rounded-lg border border-blue-200 bg-blue-50/50 p-3 text-xs space-y-2">
                        <p className="font-semibold text-blue-900">Add New Category Inline</p>
                        <div>
                          <label className="block text-[11px] font-medium text-default-700 mb-0.5">Category Name *</label>
                          <input
                            type="text"
                            maxLength={200}
                            value={newCatName}
                            onChange={e => setNewCatName(e.target.value)}
                            placeholder="e.g. Health & Life Sciences"
                            className="w-full rounded border border-blue-300 bg-white px-2.5 py-1 text-xs outline-none focus:border-primary"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-default-700 mb-0.5">Description (optional)</label>
                          <input
                            type="text"
                            maxLength={2000}
                            value={newCatDesc}
                            onChange={e => setNewCatDesc(e.target.value)}
                            placeholder="Short summary of courses in this category"
                            className="w-full rounded border border-blue-300 bg-white px-2.5 py-1 text-xs outline-none focus:border-primary"
                          />
                        </div>
                        <div className="flex items-center justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setShowQuickAddCat(false)}
                            className="rounded border border-default-200 bg-white px-2.5 py-1 text-xs font-medium text-default-600 hover:bg-default-100"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={handleSaveCategory}
                            className="rounded bg-primary px-3 py-1 text-xs font-semibold text-white hover:bg-primary/90"
                          >
                            Add Category
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-semibold text-default-700">Academic Level</label>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setShowQuickAddLevel(prev => !prev)}
                          className="text-[11px] font-semibold text-primary hover:underline"
                        >
                          {showQuickAddLevel ? '✕ Cancel' : '+ Quick Add'}
                        </button>
                        <span className="text-default-300">|</span>
                        <Link
                          to="/academics/courses/levels"
                          target="_blank"
                          className="text-[11px] font-semibold text-purple-600 hover:underline"
                        >
                          Manage Levels ↗
                        </Link>
                      </div>
                    </div>
                    <SearchableSelect
                      value={level}
                      onChange={e => setLevel(e.target.value)}
                      className={inputClass}
                    >
                      {academicLevels
                        .filter(l => l.status.toLowerCase() === 'active' || l.name === level)
                        .map(lvl => (
                          <option key={lvl.id} value={lvl.name}>{lvl.name}</option>
                        ))}
                      {level && !academicLevels.some(l => l.name === level) && (
                        <option value={level}>{level}</option>
                      )}
                    </SearchableSelect>

                    {showQuickAddLevel && (
                      <div className="mt-2.5 rounded-lg border border-blue-200 bg-blue-50/50 p-3 text-xs space-y-2">
                        <p className="font-semibold text-blue-900">Add New Academic Level Inline</p>
                        <div>
                          <label className="block text-[11px] font-medium text-default-700 mb-0.5">Level Name *</label>
                          <input
                            type="text"
                            maxLength={200}
                            value={newLevelName}
                            onChange={e => setNewLevelName(e.target.value)}
                            placeholder="e.g. Executive / Doctorate / 10th Standard"
                            className="w-full rounded border border-blue-300 bg-white px-2.5 py-1 text-xs outline-none focus:border-primary"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-default-700 mb-0.5">Description (optional)</label>
                          <input
                            type="text"
                            maxLength={2000}
                            value={newLevelDesc}
                            onChange={e => setNewLevelDesc(e.target.value)}
                            placeholder="Short description of this academic level"
                            className="w-full rounded border border-blue-300 bg-white px-2.5 py-1 text-xs outline-none focus:border-primary"
                          />
                        </div>
                        <div className="flex items-center justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setShowQuickAddLevel(false)}
                            className="rounded border border-default-200 bg-white px-2.5 py-1 text-xs font-medium text-default-600 hover:bg-default-100"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleSaveLevel()}
                            className="rounded bg-primary px-3 py-1 text-xs font-semibold text-white hover:bg-primary/90"
                          >
                            Add Level
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-default-700">Status</label>
                    <SearchableSelect
                      value={status}
                      onChange={e => setStatus(e.target.value as any)}
                      className={inputClass}
                    >
                      <option value="Active">Active</option>
                      <option value="Inactive">Inactive</option>
                      <option value="Discontinued">Discontinued</option>
                    </SearchableSelect>
                  </div>
                </div>

                <div className="pt-2">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-default-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isPublic}
                      onChange={e => setIsPublic(e.target.checked)}
                      className="rounded border-default-300 text-primary focus:ring-primary"
                    />
                    Display course in Public Online Admission & Enquiry Portal
                  </label>
                </div>
                <FormStepFooter sections={formSections} stepIndex={0} onSelect={goToSection} />
              </FormSection>
              )}

              {/* SECTION 2: DURATION & DELIVERY */}
              {activeSection === formSections[1].id && (
              <FormSection {...formSections[1]}>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-default-700">
                      Course Duration <span className="text-rose-500">*</span>
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="number"
                        min={1}
                        required
                        value={durationValue}
                        onChange={e => {
                          const raw = e.target.value;
                          if (raw === '') {
                            setDurationValue('');
                            return;
                          }
                          const parsed = parseInt(raw, 10);
                          setDurationValue(Number.isNaN(parsed) ? '' : parsed);
                        }}
                        className="w-28 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none rounded-md border border-default-200 bg-white px-3 py-2 text-sm text-default-800 outline-none focus:border-primary"
                      />
                      <SearchableSelect
                        required
                        value={durationUnit}
                        onChange={e => setDurationUnit(e.target.value as any)}
                        className="flex-1 rounded-md border border-default-200 bg-white ps-3 pe-8 py-2 text-sm text-default-800 outline-none focus:border-primary"
                      >
                        <option value="Days">Days</option>
                        <option value="Weeks">Weeks</option>
                        <option value="Months">Months</option>
                        <option value="Years">Years</option>
                      </SearchableSelect>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-default-700">Delivery Mode</label>
                    <SearchableSelect
                      value={mode}
                      onChange={e => setMode(e.target.value as any)}
                      className={inputClass}
                    >
                      <option value="Classroom">Classroom (In-Person)</option>
                      <option value="Online">Online Interactive</option>
                      <option value="Hybrid">Hybrid (Blended Learning)</option>
                    </SearchableSelect>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-default-700">
                      Course Brochure (PDF)
                    </label>
                    <p className="mt-0.5 text-[11px] text-default-500">
                      Upload a course brochure or syllabus PDF directly (Max 15 MB).
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-3 rounded-lg border border-dashed border-default-300 bg-default-50 px-4 py-3">
                      <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100">
                        <LuUpload className="size-3.5" />
                        <span>
                          {uploadingBrochure
                            ? 'Uploading PDF...'
                            : brochureUrl
                              ? 'Replace Brochure PDF'
                              : 'Upload Brochure PDF'}
                        </span>
                        <input
                          type="file"
                          accept="application/pdf,.pdf"
                          disabled={uploadingBrochure}
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            if (!file) return;
                            const isPdf =
                              file.type === 'application/pdf' ||
                              file.name.toLowerCase().endsWith('.pdf');
                            if (!isPdf) {
                              showWarning('Invalid File', 'Please select a valid PDF file (.pdf).');
                              return;
                            }
                            if (file.size > 15 * 1024 * 1024) {
                              showWarning('File Too Large', 'Course brochure PDF must be 15 MB or smaller.');
                              return;
                            }
                            setUploadingBrochure(true);
                            try {
                              const uploaded = await uploadCourseBrochure(file);
                              setBrochureUrl(uploaded.brochure_url);
                              setBrochureFileName(uploaded.file_name || file.name);
                              showSuccess('Brochure Uploaded', `${file.name} uploaded successfully.`);
                            } catch (err: any) {
                              showError(
                                'Upload Failed',
                                err?.response?.data?.message || err?.message || 'Unable to upload brochure PDF.',
                              );
                            } finally {
                              setUploadingBrochure(false);
                            }
                          }}
                          className="hidden"
                        />
                      </label>

                      {brochureUrl ? (
                        <div className="flex flex-1 flex-wrap items-center justify-between gap-2 rounded-md border border-default-200 bg-white px-3 py-1.5">
                          <div className="flex min-w-0 items-center gap-2">
                            <LuFileText className="size-4 shrink-0 text-red-600" />
                            <span className="truncate text-xs font-medium text-default-800">
                              {brochureFileName || brochureUrl.split('/').pop() || 'course-brochure.pdf'}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <a
                              href={getFullPhotoUrl(brochureUrl) || undefined}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-primary hover:bg-blue-50"
                            >
                              <LuExternalLink className="size-3.5" />
                              View PDF
                            </a>
                            <button
                              type="button"
                              onClick={() => {
                                setBrochureUrl('');
                                setBrochureFileName('');
                              }}
                              className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
                            >
                              <LuTrash2 className="size-3.5" />
                              Remove
                            </button>
                          </div>
                        </div>
                      ) : (
                        <span className="text-xs text-default-500">No brochure PDF uploaded yet.</span>
                      )}
                    </div>
                  </div>
                </div>
                <FormStepFooter sections={formSections} stepIndex={1} onSelect={goToSection} />
              </FormSection>
              )}

              {/* SECTION 3: DESCRIPTION & SYLLABUS */}
              {activeSection === formSections[2].id && (
              <FormSection {...formSections[2]}>
                <div className="space-y-4">
                  <div>
                    <RichHtmlEditor
                      label="Course Description & Details"
                      value={description}
                      onChange={setDescription}
                      placeholder="Write comprehensive course description, objectives, bullet curriculum highlights, and upload images for prospective students..."
                      helperText="Supports rich bullet lists, headings, tables, hyperlinks, and image uploads. Content will be displayed in full on the public admission portal."
                      minHeight="260px"
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold text-default-700">Eligibility Criteria</label>
                      <input
                        type="text"
                        maxLength={2000}
                        value={eligibility}
                        onChange={e => setEligibility(e.target.value)}
                        placeholder="e.g. Minimum 50% in Grade 12 or equivalent"
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-default-700">Prerequisites</label>
                      <input
                        type="text"
                        maxLength={2000}
                        value={prerequisites}
                        onChange={e => setPrerequisites(e.target.value)}
                        placeholder="e.g. Basic Mathematics / Science foundation"
                        className={inputClass}
                      />
                    </div>
                  </div>

                  <div>
                    <RichHtmlEditor
                      label="Syllabus Overview & Module Outlines"
                      value={syllabus}
                      onChange={setSyllabus}
                      placeholder="Outline modules, weeks, units, and learning milestones with bullet points or tables..."
                      helperText="Supports weekly/unit breakdowns, topic bullet points, tables, and learning outcomes."
                      minHeight="220px"
                      templateType="syllabus"
                    />
                  </div>

                  <div>
                    <RichHtmlEditor
                      label="Course Materials & Learning Resources"
                      value={materialsResources}
                      onChange={setMaterialsResources}
                      placeholder="Prescribed textbooks, digital PDF drive links, lecture notes repositories, or video materials..."
                      helperText="Supports clickable PDF / Drive hyperlinks, textbook bibliographies, and software requirements."
                      minHeight="200px"
                      templateType="materials"
                    />
                  </div>
                </div>
                <FormStepFooter sections={formSections} stepIndex={2} onSelect={goToSection} />
              </FormSection>
              )}

              {/* SECTION 4: ASSOCIATED SUBJECTS */}
              {activeSection === formSections[3].id && (
              <FormSection {...formSections[3]}>
                <div className="flex items-center justify-between">
                  <p className="text-xs text-default-500">
                    Assign subjects taught in this course. Selected subjects will automatically be available for batch schedules.
                  </p>
                  <Link to="/academics/subjects" target="_blank" className="text-xs font-medium text-primary hover:underline">
                    + Manage Master Subjects
                  </Link>
                </div>
                <MultiSelectAutocomplete
                  id="course-associated-subjects"
                  label="Select Subjects"
                  columns={2}
                  options={allSubjects.map(
                    (sub): MultiSelectOption => ({
                      value: sub.id,
                      label: sub.name,
                      badge: `${sub.type} • ${sub.credits} cr`,
                      subtitle: sub.code,
                    }),
                  )}
                  value={selectedSubjects}
                  onChange={setSelectedSubjects}
                  placeholder="Search & select subjects for this course..."
                  searchPlaceholder="Search subjects by name, code, or type..."
                  emptyText="No active subjects found"
                  helperText={`${selectedSubjects.length} subject${selectedSubjects.length === 1 ? '' : 's'} selected.`}
                />
                <FormStepFooter sections={formSections} stepIndex={3} onSelect={goToSection} />
              </FormSection>
              )}

              {/* SECTION 5: FEE STRUCTURE */}
              {activeSection === formSections[4].id && (
              <FormSection {...formSections[4]}>
                {(() => {
                  const approxMonths = getCourseDurationMonths(Number(durationValue) || 1, durationUnit);
                  const enabledInstitutionFreqs = institutionFrequencies.filter(f => f.enabled !== false);
                  const visibleFreqs = enabledInstitutionFreqs.length > 0 ? enabledInstitutionFreqs : DEFAULT_INSTALLMENT_FREQUENCIES;
                  const courseTotalFee = feeComponents
                    .filter(f => f.name && f.name.trim().length > 0)
                    .reduce((acc, f) => acc + Math.max(0, Number(f.amount) || 0), 0);
                  const coursePayableOnApply = feeComponents
                    .filter(f => f.name && f.name.trim().length > 0 && f.is_payable_on_apply)
                    .reduce((acc, f) => acc + Math.max(0, Number(f.amount) || 0), 0);
                  const fixedBookingAmt = downPaymentAmount.trim() ? Number(downPaymentAmount) : null;

                  return (
                    <>
                      {/* Fee Summary & Action Header */}
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-default-200 bg-default-50/70 px-4 py-3">
                        <div className="flex flex-wrap items-center gap-4 text-xs">
                          <div>
                            <span className="text-default-500">Total Course Fee</span>
                            <p className="text-base font-bold text-default-900">
                              ₹{courseTotalFee.toLocaleString('en-IN')}
                            </p>
                          </div>
                          <div className="h-7 w-px bg-default-200 hidden sm:block" />
                          <div>
                            <span className="text-default-500">Payable on Apply</span>
                            <p className="text-base font-bold text-blue-700">
                              ₹{coursePayableOnApply.toLocaleString('en-IN')}
                            </p>
                          </div>
                          <div className="h-7 w-px bg-default-200 hidden sm:block" />
                          <div>
                            <span className="text-default-500">Components</span>
                            <p className="text-base font-semibold text-default-800">
                              {feeComponents.length}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setShowQuickAddFeeType(prev => !prev)}
                            className="rounded-lg border border-purple-200 bg-purple-50 px-3 py-1.5 text-xs font-semibold text-purple-700 hover:bg-purple-100"
                          >
                            {showQuickAddFeeType ? '✕ Cancel Fee Type' : '+ Quick Add Fee Type'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const fallbackType = feeTypes[0]?.code || 'exam';
                              const fallbackName = feeTypes[0]?.name || 'Examination Fee';
                              setFeeComponents(prev => [
                                ...prev,
                                { name: fallbackName, component_type: fallbackType, amount: 1500, due_date: '', is_payable_on_apply: false },
                              ]);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-white hover:bg-primary/90"
                          >
                            <LuPlus className="size-3.5" /> Add Component
                          </button>
                        </div>
                      </div>

                      {showQuickAddFeeType && (
                        <div className="rounded-xl border border-purple-200 bg-purple-50/50 p-3.5 text-xs space-y-2.5">
                          <div className="flex items-center justify-between">
                            <p className="font-semibold text-purple-900">Add New Fee Type Inline</p>
                            <Link
                              to="/academics/courses/fee-types"
                              target="_blank"
                              className="text-[11px] font-semibold text-purple-700 hover:underline"
                            >
                              Manage Fee Types ↗
                            </Link>
                          </div>
                          <div className="grid gap-2.5 sm:grid-cols-2">
                            <div>
                              <label className="block text-[11px] font-medium text-default-700 mb-0.5">Fee Type Name *</label>
                              <input
                                type="text"
                                maxLength={200}
                                value={newFeeTypeName}
                                onChange={e => setNewFeeTypeName(e.target.value)}
                                placeholder="e.g. Sports Fee / Caution Deposit"
                                className="w-full rounded-md border border-purple-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-purple-500"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-medium text-default-700 mb-0.5">Description (optional)</label>
                              <input
                                type="text"
                                maxLength={2000}
                                value={newFeeTypeDesc}
                                onChange={e => setNewFeeTypeDesc(e.target.value)}
                                placeholder="Short summary of this fee type"
                                className="w-full rounded-md border border-purple-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-purple-500"
                              />
                            </div>
                          </div>
                          <div className="flex items-center justify-end gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => setShowQuickAddFeeType(false)}
                              className="rounded-md border border-default-200 bg-white px-3 py-1 text-xs font-medium text-default-600 hover:bg-default-100"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleSaveFeeType()}
                              className="rounded-md bg-purple-600 px-3 py-1 text-xs font-semibold text-white hover:bg-purple-700"
                            >
                              Add Fee Type
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Clean Fee Components Table */}
                      <div className="overflow-hidden rounded-xl border border-default-200 bg-white">
                        <div className="hidden md:grid md:grid-cols-[minmax(180px,1.5fr)_140px_160px_140px_44px] items-center gap-3 border-b border-default-200 bg-default-50 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-default-500">
                          <span>Fee Type</span>
                          <span>Amount (₹)</span>
                          <span>Due Date</span>
                          <span>Payable on Apply</span>
                          <span className="text-right">Action</span>
                        </div>
                        <div className="divide-y divide-default-200/80">
                          {feeComponents.map((fee, idx) => {
                            const currentType = (fee.component_type || 'tuition').toLowerCase();
                            const visibleFeeTypes = feeTypes.filter(
                              ft => ft.status.toLowerCase() === 'active' || ft.code.toLowerCase() === currentType,
                            );
                            const hasCurrentInList = visibleFeeTypes.some(ft => ft.code.toLowerCase() === currentType);
                            return (
                              <div
                                key={idx}
                                className="grid grid-cols-1 md:grid-cols-[minmax(180px,1.5fr)_140px_160px_140px_44px] items-center gap-3 px-4 py-3 text-xs hover:bg-default-50/40"
                              >
                                <div>
                                  <label className="md:hidden block text-[11px] font-medium text-default-500 mb-1">Fee Type</label>
                                  <SearchableSelect
                                    value={currentType}
                                    onChange={e => {
                                      const val = e.target.value;
                                      const matchedType = visibleFeeTypes.find(
                                        ft => ft.code.toLowerCase() === val.toLowerCase(),
                                      );
                                      setFeeComponents(prev =>
                                        prev.map((f, i) =>
                                          i === idx
                                            ? { ...f, component_type: val, name: matchedType?.name || val }
                                            : f,
                                        ),
                                      );
                                    }}
                                    className="w-full rounded-md border border-default-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-primary"
                                  >
                                    {visibleFeeTypes.map(ft => (
                                      <option key={ft.id} value={ft.code.toLowerCase()}>
                                        {ft.name}
                                      </option>
                                    ))}
                                    {currentType && !hasCurrentInList && (
                                      <option value={currentType}>{currentType}</option>
                                    )}
                                  </SearchableSelect>
                                </div>

                                <div>
                                  <label className="md:hidden block text-[11px] font-medium text-default-500 mb-1">Amount (₹)</label>
                                  <input
                                    type="number"
                                    min={0}
                                    value={fee.amount}
                                    onChange={e => {
                                      const val = parseFloat(e.target.value) || 0;
                                      setFeeComponents(prev => prev.map((f, i) => (i === idx ? { ...f, amount: val } : f)));
                                    }}
                                    className="w-full [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none rounded-md border border-default-200 bg-white px-2.5 py-1.5 text-xs font-medium outline-none focus:border-primary"
                                  />
                                </div>

                                <div>
                                  <label className="md:hidden block text-[11px] font-medium text-default-500 mb-1">Due Date (optional)</label>
                                  <input
                                    type="date"
                                    value={fee.due_date || ''}
                                    onChange={e => {
                                      const val = e.target.value;
                                      setFeeComponents(prev => prev.map((f, i) => (i === idx ? { ...f, due_date: val } : f)));
                                    }}
                                    className="w-full rounded-md border border-default-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-primary"
                                  />
                                </div>

                                <div>
                                  <label className="inline-flex items-center gap-2 text-xs text-default-700 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={fee.is_payable_on_apply}
                                      onChange={e => {
                                        const checked = e.target.checked;
                                        setFeeComponents(prev =>
                                          prev.map((f, i) => (i === idx ? { ...f, is_payable_on_apply: checked } : f))
                                        );
                                      }}
                                      className="rounded border-default-300 text-primary focus:ring-primary"
                                    />
                                    <span className="md:hidden">Payable on Apply</span>
                                    <span className="hidden md:inline text-[11px] font-medium">
                                      {fee.is_payable_on_apply ? 'Yes' : 'No'}
                                    </span>
                                  </label>
                                </div>

                                <div className="flex md:justify-end">
                                  {feeComponents.length > 1 ? (
                                    <button
                                      type="button"
                                      onClick={() => setFeeComponents(prev => prev.filter((_, i) => i !== idx))}
                                      className="inline-flex size-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                                      title="Remove component"
                                    >
                                  <LuTrash2 className="size-4" />
                                </button>
                                  ) : (
                                    <span className="text-[11px] text-default-300">—</span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {/* Course Installment Plans */}
                      <div className="rounded-xl border border-default-200 bg-default-50/50 p-4 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-default-200 pb-3">
                          <div>
                            <h3 className="text-sm font-semibold text-default-900">
                              Course Installment Plans
                            </h3>
                            <p className="text-xs text-default-500">
                              Configured for {durationValue || 1} {durationUnit}. Selected plans appear on the admission form.
                            </p>
                          </div>
                          <label className="inline-flex items-center gap-2 rounded-lg border border-default-200 bg-white px-3 py-1.5 text-xs font-semibold text-default-800 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={allowCourseInstallments}
                              onChange={e => setAllowCourseInstallments(e.target.checked)}
                              className="rounded border-default-300 text-primary focus:ring-primary"
                            />
                            Allow Installments
                          </label>
                        </div>

                        {allowCourseInstallments && (
                          <>
                            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-default-200 bg-white px-3.5 py-2.5 text-xs">
                              <div>
                                <p className="font-semibold text-default-800">
                                  Fixed 1st Installment / Booking Amount (Optional)
                                </p>
                                <p className="text-[11px] text-default-500">
                                  Leave empty to split total fee equally across installments.
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <span className="text-default-500 font-medium">₹</span>
                                <input
                                  type="number"
                                  min={0}
                                  placeholder="Auto equal split"
                                  value={downPaymentAmount}
                                  onChange={e => setDownPaymentAmount(e.target.value)}
                                  className="w-44 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none rounded-md border border-default-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-primary"
                                />
                              </div>
                            </div>

                            <div className="space-y-3">
                              {visibleFreqs.map((freq) => {
                                const key = freq.code;
                                const label = freq.label;
                                const intervalMonths = Number(freq.interval_months) || 0;
                                const minMonths = intervalMonths > 0 ? intervalMonths * 2 : 0;
                                const isEligible = intervalMonths <= 0 || approxMonths >= minMonths;
                                const isEnabled = isEligible && allowedCadences.includes(key);
                                const maxAllowed = intervalMonths <= 0 ? 24 : getMaxInstallmentsForFrequency(approxMonths, intervalMonths);
                                const activeCounts = Array.from(new Set(countsByCadence[key] || []))
                                  .filter(n => n >= 2 && n <= maxAllowed)
                                  .sort((a, b) => a - b);
                                const cadenceErr = countErrorByCadence[key] || '';
                                const ruleHint = intervalMonths > 0 ? `Requires ${minMonths}+ months` : 'Always available';

                                return (
                                  <div
                                    key={key}
                                    className={`rounded-xl border p-4 text-xs transition ${
                                      !isEligible
                                        ? 'border-default-200 bg-default-100/60 opacity-60'
                                        : isEnabled
                                          ? 'border-blue-300 bg-white'
                                          : 'border-default-200 bg-white/80'
                                    }`}
                                  >
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <label className="inline-flex items-center gap-2.5 text-sm font-semibold text-default-900 cursor-pointer">
                                        <input
                                          type="checkbox"
                                          disabled={!isEligible}
                                          checked={isEnabled}
                                          onChange={e => {
                                            if (e.target.checked) {
                                              setAllowedCadences(prev => Array.from(new Set([...prev, key])));
                                              if ((countsByCadence[key] || []).length === 0) {
                                                setCountsByCadence(prev => ({
                                                  ...prev,
                                                  [key]: getDefaultCountsForFrequency(approxMonths, intervalMonths),
                                                }));
                                              }
                                            } else {
                                              setAllowedCadences(prev => prev.filter(c => c !== key));
                                            }
                                          }}
                                          className="rounded border-default-300 text-primary focus:ring-primary"
                                        />
                                        {label}
                                      </label>
                                      <span
                                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                                          isEligible
                                            ? 'bg-default-100 text-default-600'
                                            : 'bg-amber-50 text-amber-700'
                                        }`}
                                      >
                                        {isEligible ? `Up to ${maxAllowed} installments` : ruleHint}
                                      </span>
                                    </div>

                                    {isEnabled && (
                                      <div className="mt-3 space-y-3 border-t border-default-100 pt-3">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                          <div className="flex flex-wrap items-center gap-1.5">
                                            {activeCounts.length === 0 ? (
                                              <span className="text-xs text-default-400">
                                                No plans added yet. Add an installment count →
                                              </span>
                                            ) : (
                                              activeCounts.map(num => (
                                                <span
                                                  key={num}
                                                  className="inline-flex items-center gap-1 rounded-md bg-blue-50 border border-blue-200 pl-2.5 pr-1 py-1 text-xs font-semibold text-blue-700"
                                                >
                                                  <span>{num} Installments</span>
                                                  <button
                                                    type="button"
                                                    title={`Remove ${num} installments`}
                                                    aria-label={`Remove ${num} installments`}
                                                    onClick={() => {
                                                      setCountsByCadence(prev => ({
                                                        ...prev,
                                                        [key]: (prev[key] || []).filter(n => n !== num),
                                                      }));
                                                    }}
                                                    className="rounded p-0.5 text-blue-500 hover:bg-blue-100 hover:text-blue-800"
                                                  >
                                                    <LuX className="size-3.5" />
                                                  </button>
                                                </span>
                                              ))
                                            )}
                                          </div>

                                          <div className="flex items-center gap-1.5">
                                            <input
                                              type="number"
                                              min={2}
                                              max={maxAllowed}
                                              placeholder={`2 - ${maxAllowed}`}
                                              value={customCountInput[key] || ''}
                                              onChange={e => {
                                                const raw = e.target.value;
                                                setCustomCountInput(prev => ({ ...prev, [key]: raw }));
                                                if (!raw.trim()) {
                                                  setCountErrorByCadence(prev => ({ ...prev, [key]: '' }));
                                                  return;
                                                }
                                                const parsed = Number(raw);
                                                if (!Number.isInteger(parsed) || parsed < 2) {
                                                  setCountErrorByCadence(prev => ({
                                                    ...prev,
                                                    [key]: 'Minimum 2 installments required.',
                                                  }));
                                                } else if (parsed > maxAllowed) {
                                                  setCountErrorByCadence(prev => ({
                                                    ...prev,
                                                    [key]: `Cannot exceed ${maxAllowed} ${label.split(' ')[0]} installments for a ${durationValue} ${durationUnit} course.`,
                                                  }));
                                                } else {
                                                  setCountErrorByCadence(prev => ({ ...prev, [key]: '' }));
                                                }
                                              }}
                                              className={`w-24 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none rounded-md border px-2.5 py-1 text-xs outline-none ${
                                                cadenceErr ? 'border-rose-400 bg-rose-50/40' : 'border-default-200'
                                              }`}
                                            />
                                            <button
                                              type="button"
                                              onClick={() => {
                                                const raw = (customCountInput[key] || '').trim();
                                                if (!raw) {
                                                  setCountErrorByCadence(prev => ({
                                                    ...prev,
                                                    [key]: `Enter a number between 2 and ${maxAllowed}.`,
                                                  }));
                                                  return;
                                                }
                                                const n = Number(raw);
                                                if (!Number.isInteger(n) || n < 2) {
                                                  setCountErrorByCadence(prev => ({
                                                    ...prev,
                                                    [key]: 'Minimum 2 installments required.',
                                                  }));
                                                  return;
                                                }
                                                if (n > maxAllowed) {
                                                  setCountErrorByCadence(prev => ({
                                                    ...prev,
                                                    [key]: `Cannot exceed ${maxAllowed} ${label.split(' ')[0]} installments for a ${durationValue} ${durationUnit} course.`,
                                                  }));
                                                  return;
                                                }
                                                if (activeCounts.includes(n)) {
                                                  setCountErrorByCadence(prev => ({
                                                    ...prev,
                                                    [key]: `${n} installments already added.`,
                                                  }));
                                                  return;
                                                }
                                                setCountsByCadence(prev => ({
                                                  ...prev,
                                                  [key]: Array.from(new Set([...(prev[key] || []), n])).sort((a, b) => a - b),
                                                }));
                                                setCustomCountInput(prev => ({ ...prev, [key]: '' }));
                                                setCountErrorByCadence(prev => ({ ...prev, [key]: '' }));
                                              }}
                                              className="rounded-md border border-default-200 bg-default-50 px-3 py-1 text-xs font-semibold text-default-700 hover:bg-default-100"
                                            >
                                              + Add Plan
                                            </button>
                                          </div>
                                        </div>

                                        {cadenceErr && (
                                          <p role="alert" className="text-[11px] font-medium text-rose-600">
                                            {cadenceErr}
                                          </p>
                                        )}

                                        {activeCounts.length > 0 && courseTotalFee > 0 && (
                                          <div className="space-y-2.5">
                                            {activeCounts.map(cnt => {
                                              const planKey = `${key}::${cnt}`;
                                              const autoAmounts = computeAutoInstallmentAmounts(
                                                courseTotalFee,
                                                cnt,
                                                coursePayableOnApply,
                                                fixedBookingAmt,
                                              );
                                              const customArr = customAmountsByPlan[planKey];
                                              const isCustomMode = Array.isArray(customArr) && customArr.length === cnt;
                                              const displayValues = isCustomMode
                                                ? customArr
                                                : autoAmounts.map(v => String(v));
                                              const currentSum = Math.round(
                                                displayValues.reduce((acc, v) => acc + Math.max(0, Number(v) || 0), 0) * 100,
                                              ) / 100;
                                              const diff = Math.round((courseTotalFee - currentSum) * 100) / 100;

                                              return (
                                                <div key={planKey} className="rounded-lg bg-default-50 px-3 py-2.5 space-y-2">
                                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                                    <span className="text-xs font-semibold text-default-800">
                                                      {cnt} Installments Split
                                                    </span>
                                                    <div className="flex items-center gap-2">
                                                      <span
                                                        className={`text-[11px] font-semibold ${
                                                          Math.abs(diff) <= 1 ? 'text-emerald-700' : 'text-rose-600'
                                                        }`}
                                                      >
                                                        Total: ₹{currentSum.toLocaleString('en-IN')} / ₹{courseTotalFee.toLocaleString('en-IN')}
                                                        {Math.abs(diff) > 1 ? ` (Diff ₹${diff})` : ' ✓'}
                                                      </span>
                                                      {isCustomMode && (
                                                        <button
                                                          type="button"
                                                          onClick={() => {
                                                            setCustomAmountsByPlan(prev => {
                                                              const copy = { ...prev };
                                                              delete copy[planKey];
                                                              return copy;
                                                            });
                                                          }}
                                                          className="text-[11px] font-semibold text-primary hover:underline"
                                                        >
                                                          Reset Auto
                                                        </button>
                                                      )}
                                                    </div>
                                                  </div>
                                                  <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2">
                                                    {displayValues.map((val, idx) => (
                                                      <label key={idx} className="block text-[11px] text-default-500">
                                                        #{idx + 1} (₹)
                                                        <input
                                                          type="number"
                                                          min={0}
                                                          step="0.01"
                                                          value={val}
                                                          onChange={e => {
                                                            const nextVal = e.target.value;
                                                            setCustomAmountsByPlan(prev => {
                                                              const base =
                                                                Array.isArray(prev[planKey]) && prev[planKey]!.length === cnt
                                                                  ? [...prev[planKey]!]
                                                                  : autoAmounts.map(v => String(v));
                                                              base[idx] = nextVal;
                                                              return { ...prev, [planKey]: base };
                                                            });
                                                          }}
                                                          className="mt-0.5 w-full [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none rounded-md border border-default-200 bg-white px-2 py-1 text-xs font-medium text-default-900 outline-none focus:border-primary"
                                                        />
                                                      </label>
                                                    ))}
                                                  </div>
                                                </div>
                                              );
                                            })}
                                          </div>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </>
                        )}
                      </div>
                    </>
                  );
                })()}
                <FormStepFooter
                  sections={formSections}
                  stepIndex={4}
                  onSelect={goToSection}
                  finalActions={
                    <>
                      <Link
                        to="/academics/courses"
                        className="rounded-lg border border-default-200 bg-white px-5 py-2 text-sm font-medium text-default-700 hover:bg-default-50"
                      >
                        Cancel
                      </Link>
                      <button
                        type="submit"
                        disabled={isSubmitting}
                        className="rounded-lg bg-primary px-5 py-2 text-sm font-medium text-white shadow-xs hover:bg-primary/90 disabled:opacity-50"
                      >
                        {isSubmitting ? 'Saving Course...' : isEditing ? 'Update Course' : 'Create Course'}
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

export default CourseCreate;
