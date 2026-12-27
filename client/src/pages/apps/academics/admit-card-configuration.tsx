import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { LuSave } from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import AdmitCardPreviewCard from '@/components/AdmitCardPreviewCard';
import { getSystemSettings } from '@/services/systemSettingsService';
import { getFullPhotoUrl } from '@/store/admissionStore';
import {
  ADMIT_CARD_TEMPLATES,
  DEFAULT_ADMIT_CARD_THEME_COLORS_BY_KEY,
  DEFAULT_ADMIT_CARD_TEXT,
  createAdmitCardTemplate,
  getAdmitCardTemplate,
  updateAdmitCardTemplate,
  resolveAdmitCardThemeColors,
  type AdmitCardThemeColors,
  type AdmitCardTextConfig,
  type AdmitCardTemplateKey,
} from '@/services/admitCardAllocationService';
import { showError, showSuccess } from '@/utils/swal';

const previewStudent = {
  student_code: 'STU-001',
  admission_no: 'ADM-001',
  name: 'Sample Student',
  roll_number: '001',
  photo_url: null,
  batch_name: 'Sample Batch',
};

const previewExam = {
  title: 'Sample Examination',
  courseName: 'Sample Course',
  batchName: 'Sample Batch',
  examinationName: 'Examination Type',
  academicYear: '2026 / 2027',
  schedules: [
    { id: 'subject-1', subject_name: 'Sample Subject One', subject_code: 'SUB-101' },
    { id: 'subject-2', subject_name: 'Sample Subject Two', subject_code: 'SUB-102' },
    { id: 'subject-3', subject_name: 'Sample Subject Three', subject_code: 'SUB-103' },
  ],
};

const templateStyles: Record<
  AdmitCardTemplateKey,
  {
    card: string;
    header: string;
    badge: string;
    examPanel: string;
    tableHeader: string;
    photo: string;
    compact: string;
  }
> = {
  classic: {
    card: 'border-2 border-slate-500',
    header: 'border-slate-500',
    badge: 'bg-slate-800',
    examPanel: 'bg-slate-100',
    tableHeader: 'bg-slate-100',
    photo: 'size-24',
    compact: '',
  },
  modern: {
    card: 'border-t-8 border-blue-600',
    header: 'border-blue-200',
    badge: 'bg-blue-600',
    examPanel: 'bg-blue-50',
    tableHeader: 'bg-blue-50',
    photo: 'size-24',
    compact: '',
  },
  formal: {
    card: 'border-4 border-double border-amber-700',
    header: 'border-amber-700',
    badge: 'bg-amber-800',
    examPanel: 'bg-amber-50',
    tableHeader: 'bg-amber-50',
    photo: 'size-24',
    compact: '',
  },
  photo: {
    card: 'border-2 border-indigo-500',
    header: 'border-indigo-300',
    badge: 'bg-indigo-600',
    examPanel: 'bg-indigo-50',
    tableHeader: 'bg-indigo-50',
    photo: 'size-28',
    compact: '',
  },
  compact: {
    card: 'border border-default-500',
    header: 'border-default-300',
    badge: 'bg-default-700',
    examPanel: 'bg-default-50',
    tableHeader: 'bg-default-100',
    photo: 'size-20',
    compact: '!p-3',
  },
  custom: {
    card: 'border-2',
    header: 'border-b-2',
    badge: '',
    examPanel: 'bg-default-50',
    tableHeader: 'bg-default-100',
    photo: 'size-24',
    compact: '',
  },
};

const admitCardTextFields: {
  key: Exclude<keyof AdmitCardTextConfig, 'showQrCode'>;
  label: string;
}[] = [
  { key: 'studentSectionHeading', label: 'Student section heading' },
  { key: 'candidateNameLabel', label: 'Candidate name label' },
  { key: 'rollNumberLabel', label: 'Roll number label' },
  { key: 'admissionNumberLabel', label: 'Admission number label' },
  { key: 'courseLabel', label: 'Course label' },
  { key: 'scheduleSectionHeading', label: 'Schedule heading' },
  { key: 'subjectColumnLabel', label: 'Subject column' },
  { key: 'dateColumnLabel', label: 'Date column' },
  { key: 'timeColumnLabel', label: 'Time column' },
  { key: 'venueColumnLabel', label: 'Venue column' },
  { key: 'invigilatorColumnLabel', label: 'Invigilator column' },
  { key: 'instructionsHeading', label: 'Instructions heading' },
  { key: 'instructions', label: 'Instructions' },
  { key: 'studentSignatureLabel', label: 'Student signature' },
  { key: 'authoritySignatureLabel', label: 'Authority signature' },
];

const AdmitCardConfiguration = () => {
  const { templateId } = useParams<{ templateId: string }>();
  const navigate = useNavigate();
  const [templateName, setTemplateName] = useState('');
  const [savedTemplateName, setSavedTemplateName] = useState('');
  const [selectedTemplateKey, setSelectedTemplateKey] = useState<AdmitCardTemplateKey>('classic');
  const [savedTemplateKey, setSavedTemplateKey] = useState<AdmitCardTemplateKey | null>(null);
  const [instituteProfile, setInstituteProfile] = useState<{
    name: string;
    logo_url?: string | null;
    email?: string | null;
    phone?: string | null;
    website?: string | null;
    registration_no?: string | null;
  } | null>(null);
  const [textConfig, setTextConfig] = useState<AdmitCardTextConfig>({
    ...DEFAULT_ADMIT_CARD_TEXT,
  });
  const [savedTextConfig, setSavedTextConfig] = useState<AdmitCardTextConfig>({
    ...DEFAULT_ADMIT_CARD_TEXT,
  });
  const [customThemeColors, setCustomThemeColors] = useState<AdmitCardThemeColors>(
    DEFAULT_ADMIT_CARD_THEME_COLORS_BY_KEY.classic
  );
  const [savedThemeColors, setSavedThemeColors] = useState<AdmitCardThemeColors>(
    DEFAULT_ADMIT_CARD_THEME_COLORS_BY_KEY.classic
  );
  const [isLoadingSettings, setIsLoadingSettings] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([
      getSystemSettings(),
      templateId ? getAdmitCardTemplate(templateId) : Promise.resolve(null),
    ])
      .then(([settings, savedTemplate]) => {
        if (!active) return;
        setInstituteProfile(settings.institute_profile);
        if (!savedTemplate) return;
        setTemplateName(savedTemplate.name);
        setSavedTemplateName(savedTemplate.name);
        const loadedTextConfig = {
          ...DEFAULT_ADMIT_CARD_TEXT,
          ...savedTemplate.text_config,
        };
        const loadedThemeColors = resolveAdmitCardThemeColors(
          savedTemplate.template_key,
          savedTemplate.custom_theme_colors
        );
        setSelectedTemplateKey(savedTemplate.template_key);
        setSavedTemplateKey(savedTemplate.template_key);
        setTextConfig(loadedTextConfig);
        setSavedTextConfig(loadedTextConfig);
        setCustomThemeColors(loadedThemeColors);
        setSavedThemeColors(loadedThemeColors);
      })
      .catch(reason => {
        if (!active) return;
        const message =
          reason instanceof Error ? reason.message : 'Unable to load admit card template.';
        setError(message);
        void showError('Load Failed', message);
      })
      .finally(() => {
        if (active) setIsLoadingSettings(false);
      });
    return () => {
      active = false;
    };
  }, [templateId]);

  const hasUnsavedChanges =
    templateName.trim() !== savedTemplateName ||
    savedTemplateKey !== selectedTemplateKey ||
    JSON.stringify(textConfig) !== JSON.stringify(savedTextConfig) ||
    JSON.stringify(customThemeColors) !== JSON.stringify(savedThemeColors);

  const handleSaveTemplate = async () => {
    if (!templateName.trim()) {
      setError('Enter a name for this admit card template.');
      return;
    }
    setIsSaving(true);
    setError('');
    try {
      const input = {
        name: templateName.trim(),
        template_key: selectedTemplateKey,
        text_config: textConfig,
        custom_theme_colors: customThemeColors,
      };
      const savedTemplate = templateId
        ? await updateAdmitCardTemplate(templateId, input)
        : await createAdmitCardTemplate(input);
      const loadedTextConfig = {
        ...DEFAULT_ADMIT_CARD_TEXT,
        ...savedTemplate.text_config,
      };
      const loadedThemeColors = resolveAdmitCardThemeColors(
        savedTemplate.template_key,
        savedTemplate.custom_theme_colors
      );
      setTemplateName(savedTemplate.name);
      setSavedTemplateName(savedTemplate.name);
      setSelectedTemplateKey(savedTemplate.template_key);
      setSavedTemplateKey(savedTemplate.template_key);
      setTextConfig(loadedTextConfig);
      setSavedTextConfig(loadedTextConfig);
      setCustomThemeColors(loadedThemeColors);
      setSavedThemeColors(loadedThemeColors);
      void showSuccess(
        templateId ? 'Template Updated' : 'Template Created',
        `${savedTemplate.name} ${templateId ? 'updated' : 'created'} successfully.`
      );
      navigate('/academics/admit-card-configuration');
    } catch (reason) {
      const message =
        reason instanceof Error ? reason.message : 'Unable to save the admit card template.';
      setError(message);
      void showError('Save Failed', message);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      <PageMeta title={`${templateId ? 'Edit' : 'Create'} Admit Card Template | Examination`} />
      <main className="space-y-5">
        <div className="flex items-center justify-end gap-4">
          <button
            type="button"
            className="btn inline-flex shrink-0 items-center gap-2 bg-primary text-white disabled:opacity-50"
            disabled={isLoadingSettings || isSaving || !templateName.trim() || !hasUnsavedChanges}
            onClick={() => void handleSaveTemplate()}
          >
            <LuSave className="size-4" />
            {isSaving
              ? templateId
                ? 'Saving...'
                : 'Creating...'
              : templateId
                ? hasUnsavedChanges
                  ? 'Save Changes'
                  : 'No Changes'
                : 'Create Template'}
          </button>
        </div>

        <section className="grid items-start gap-5 xl:grid-cols-2">
          <div className="space-y-5">
            {error && (
              <p
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
              >
                {error}
              </p>
            )}
            <section
              aria-labelledby="admit-card-template-name-heading"
              className="card space-y-3 p-5"
            >
              <div>
                <h3
                  id="admit-card-template-name-heading"
                  className="text-sm font-semibold text-default-900"
                >
                  Template Name
                </h3>
                <p className="mt-0.5 text-xs text-default-500">
                  Give this design a name so it is easy to find in your template list.
                </p>
              </div>
              <input
                className="form-input w-full"
                aria-label="Template name"
                placeholder="e.g. Annual Examination 2026"
                maxLength={100}
                value={templateName}
                disabled={isLoadingSettings || isSaving}
                onChange={event => {
                  setTemplateName(event.target.value);
                  setError('');
                }}
              />
            </section>
            <section aria-labelledby="admit-card-template-heading" className="card space-y-5 p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3
                    id="admit-card-template-heading"
                    className="text-sm font-semibold text-default-900"
                  >
                    Choose Theme
                  </h3>
                  <p className="mt-0.5 text-xs text-default-500">
                    Choose the design for this template.
                  </p>
                </div>
                <span className="text-xs font-medium text-default-600" aria-live="polite">
                  {isLoadingSettings
                    ? 'Loading template...'
                    : `Selected: ${ADMIT_CARD_TEMPLATES.find(item => item.key === selectedTemplateKey)?.name}`}
                </span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {ADMIT_CARD_TEMPLATES.map(template => (
                  <button
                    key={template.key}
                    type="button"
                    aria-pressed={selectedTemplateKey === template.key}
                    disabled={isLoadingSettings || isSaving}
                    onClick={() => {
                      setSelectedTemplateKey(template.key);
                      if (
                        customThemeColors.accent ===
                          DEFAULT_ADMIT_CARD_THEME_COLORS_BY_KEY[selectedTemplateKey].accent &&
                        customThemeColors.surface ===
                          DEFAULT_ADMIT_CARD_THEME_COLORS_BY_KEY[selectedTemplateKey].surface
                      ) {
                        setCustomThemeColors(DEFAULT_ADMIT_CARD_THEME_COLORS_BY_KEY[template.key]);
                      }
                      setError('');
                    }}
                    className={`rounded-lg border p-3 text-left transition ${
                      selectedTemplateKey === template.key
                        ? 'border-primary bg-primary/5 ring-1 ring-primary'
                        : 'border-default-200 bg-white hover:border-primary/50'
                    } disabled:cursor-not-allowed disabled:opacity-60`}
                  >
                    <span
                      className={`mb-3 block h-12 rounded-md border border-default-200 ${
                        templateStyles[template.key].examPanel
                      }`}
                      style={
                        selectedTemplateKey === template.key
                          ? {
                              backgroundColor: customThemeColors.surface,
                              borderColor: customThemeColors.accent,
                            }
                          : undefined
                      }
                    >
                      <span
                        className={`block h-2 rounded-t-md ${templateStyles[template.key].badge}`}
                        style={
                          selectedTemplateKey === template.key
                            ? { backgroundColor: customThemeColors.accent }
                            : undefined
                        }
                      />
                      <span className="mx-3 mt-2 block h-1 w-2/3 rounded bg-default-300" />
                      <span className="mx-3 mt-1 block h-1 w-1/2 rounded bg-default-200" />
                    </span>
                    <span className="block text-sm font-semibold text-default-900">
                      {template.name}
                    </span>
                    <span className="mt-1 block text-xs leading-4 text-default-500">
                      {template.description}
                    </span>
                  </button>
                ))}
              </div>
              <section aria-labelledby="theme-colors-heading">
                <h3
                  id="theme-colors-heading"
                  className="mb-3 text-sm font-semibold text-default-900"
                >
                  Theme Colors
                </h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="flex items-center justify-between gap-3 text-sm font-medium text-default-800">
                    Accent color
                    <input
                      className="form-input size-11 cursor-pointer p-1"
                      type="color"
                      value={customThemeColors.accent}
                      disabled={isLoadingSettings || isSaving}
                      onChange={event =>
                        setCustomThemeColors(current => ({
                          ...current,
                          accent: event.target.value,
                        }))
                      }
                    />
                  </label>
                  <label className="flex items-center justify-between gap-3 text-sm font-medium text-default-800">
                    Panel color
                    <input
                      className="form-input size-11 cursor-pointer p-1"
                      type="color"
                      value={customThemeColors.surface}
                      disabled={isLoadingSettings || isSaving}
                      onChange={event =>
                        setCustomThemeColors(current => ({
                          ...current,
                          surface: event.target.value,
                        }))
                      }
                    />
                  </label>
                </div>
              </section>
            </section>
            <section aria-labelledby="admit-card-text-heading" className="card space-y-5 p-5">
              <div className="mb-3">
                <h3 id="admit-card-text-heading" className="text-sm font-semibold text-default-900">
                  Admit Card Text
                </h3>
                <p className="mt-0.5 text-xs text-default-500">
                  Edit the labels and instructions shown on the card. Changes appear in the preview
                  immediately and are saved with this template.
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {admitCardTextFields.map(field => (
                  <label
                    key={field.key}
                    className={`block text-sm font-medium text-default-800 ${
                      field.key === 'instructions' ? 'sm:col-span-2' : ''
                    }`}
                  >
                    {field.label}
                    {field.key === 'instructions' ? (
                      <textarea
                        className="form-input mt-1.5 w-full"
                        rows={2}
                        maxLength={500}
                        value={textConfig[field.key]}
                        onChange={event =>
                          setTextConfig(current => ({
                            ...current,
                            [field.key]: event.target.value,
                          }))
                        }
                      />
                    ) : (
                      <input
                        className="form-input mt-1.5 w-full"
                        maxLength={100}
                        value={textConfig[field.key]}
                        onChange={event =>
                          setTextConfig(current => ({
                            ...current,
                            [field.key]: event.target.value,
                          }))
                        }
                      />
                    )}
                  </label>
                ))}
              </div>
              <label className="flex items-center gap-2 text-sm font-medium text-default-800">
                <input
                  type="checkbox"
                  className="form-checkbox"
                  checked={textConfig.showQrCode}
                  disabled={isLoadingSettings || isSaving}
                  onChange={event =>
                    setTextConfig(current => ({
                      ...current,
                      showQrCode: event.target.checked,
                    }))
                  }
                />
                Include QR code on the admit card
              </label>
            </section>
          </div>

          <section className="card space-y-4 p-5">
            <div>
              <h2 className="font-semibold text-default-900">Preview</h2>
              <p className="mt-1 text-sm text-default-500">
                Preview updates as you change the design and card text.
              </p>
            </div>
            <div className="space-y-3">
              <p className="text-sm font-medium text-default-600">Live sample preview</p>
              <AdmitCardPreviewCard
                template={{
                  template_key: selectedTemplateKey,
                  text_config: textConfig,
                  custom_theme_colors: customThemeColors,
                }}
                instituteName={instituteProfile?.name || 'Institute'}
                exam={{
                  title: previewExam.title,
                  exam_category_name: previewExam.examinationName,
                  academic_year: previewExam.academicYear,
                  course_name: previewExam.courseName,
                  batch_name: previewStudent.batch_name,
                  subjects: previewExam.schedules,
                }}
                student={{
                  name: previewStudent.name,
                  roll_number: previewStudent.roll_number,
                  admission_no: previewStudent.admission_no,
                  student_id: previewStudent.student_code,
                  photo_url: getFullPhotoUrl(previewStudent.photo_url),
                }}
              />
            </div>
          </section>
        </section>
      </main>
    </>
  );
};

export default AdmitCardConfiguration;
