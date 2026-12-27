import {
  useEffect,
  useState,
  type ChangeEvent,
  type Dispatch,
  type FormEvent,
  type ReactNode,
  type SetStateAction,
} from 'react';
import SearchableSelect from '@/components/SearchableSelect';
import { Link, useParams } from 'react-router-dom';
import axios from 'axios';
import { ArrowLeft, Building2, ChevronDown, CircleAlert, Plus, Trash2 } from 'lucide-react';
import PageMeta from '@/components/PageMeta';
import SuperAdminLayout from '@/layouts/SuperAdminLayout';
import type { AchievementFormEntry } from '@/interfaces/achievementFormEntry';
import type { FacilityFormEntry } from '@/interfaces/facilityFormEntry';
import type { GalleryFormEntry } from '@/interfaces/galleryFormEntry';
import type { InstitutionFormValues } from '@/interfaces/institutionFormValues';
import type { InstitutionDetail } from '@/interfaces/institutionDetail';
import type { InstitutionDetailResponse } from '@/interfaces/institutionDetailResponse';
import type { SettingFormEntry } from '@/interfaces/settingFormEntry';
import type { SocialLinkFormEntry } from '@/interfaces/socialLinkFormEntry';
import { createInstitutionSchema, updateInstitutionSchema } from '@/schemas/institutionSchemas';
import superAdminApi from '@/services/superAdminApi';
import { showSuccess } from '@/utils/swal';
import { getTenantLoginUrl } from '@/utils/tenantUrl';

interface FormFieldProps {
  label: string;
  name: string;
  error?: string;
  hint?: string;
  className?: string;
  children: ReactNode;
}

const FormField = ({ label, name, error, hint, className, children }: FormFieldProps) => (
  <div className={className}>
    <label className="mb-2 block text-sm font-medium text-slate-700" htmlFor={name}>
      {label}
    </label>
    {children}
    {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
  </div>
);

interface OptionalProfileSectionProps {
  title: string;
  description: string;
  error?: string;
  children: ReactNode;
}

const OptionalProfileSection = ({
  title,
  description,
  error,
  children,
}: OptionalProfileSectionProps) => (
  <details className="group rounded-xl border border-slate-200 bg-white">
    <summary className="cursor-pointer list-none px-4 py-4 marker:hidden">
      <span className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium text-slate-800">{title}</span>
        <span className="inline-flex items-center gap-2 text-xs text-slate-500">
          {error ? 'Needs attention' : 'Add details'}
          <ChevronDown aria-hidden="true" className="size-4 transition-transform group-open:rotate-180" />
        </span>
      </span>
      <span className="mt-1 block text-xs text-slate-500">{description}</span>
      {error && <span className="mt-2 block text-xs text-red-600">{error}</span>}
    </summary>
    <div className="space-y-3 border-t border-slate-100 p-4">{children}</div>
  </details>
);

const inputClassName =
  'w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10';
const textareaClassName = `${inputClassName} min-h-28 resize-y`;
const maxImageUploadBytes = 1024 * 1024;
const maxGalleryDataUrlCharacters = 12_000_000;
const acceptedImageUploadTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const readImageDataUrl = (file: File): Promise<string> => {
  if (!acceptedImageUploadTypes.has(file.type.toLowerCase())) {
    return Promise.reject(new Error('Choose a JPEG, PNG, WebP, or GIF image.'));
  }
  if (file.size > maxImageUploadBytes) {
    return Promise.reject(new Error('Each image must be 1 MB or smaller.'));
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Unable to read this image file.'));
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Unable to read this image file.'));
      }
    };
    reader.readAsDataURL(file);
  });
};
const slugFromName = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');

const updateEntry = <T extends Record<keyof T, string>,>(
  setEntries: Dispatch<SetStateAction<T[]>>,
  index: number,
  field: keyof T,
  value: string
): void => {
  setEntries((entries) =>
    entries.map((entry, entryIndex) =>
      entryIndex === index ? { ...entry, [field]: value } : entry
    )
  );
};

const initialValues: InstitutionFormValues = {
  name: '',
  slug: '',
  logo_url: '',
  banner_url: '',
  tagline: '',
  about: '',
  vision_mission: '',
  head_name: '',
  head_message: '',
  established_year: '',
  registration_no: '',
  email: '',
  phone: '',
  website: '',
  status: 'active',
  institute_type: '',
  admin_name: '',
  admin_email: '',
  admin_password: '',
};

interface InstitutionFormProps {
  mode?: 'create' | 'edit';
}

interface InstitutionSaveResponse {
  success: boolean;
  message?: string;
  data?: { id?: string; institution_slug?: string; slug?: string };
  errors?: Record<string, string[]>;
}

const InstitutionForm = ({ mode = 'create' }: InstitutionFormProps) => {
  const isEditing = mode === 'edit';
  const { id } = useParams();
  const [values, setValues] = useState<InstitutionFormValues>(initialValues);
  const [socialLinks, setSocialLinks] = useState<SocialLinkFormEntry[]>([
    { platform: '', url: '' },
  ]);
  const [facilities, setFacilities] = useState<FacilityFormEntry[]>([
    { name: '', description: '' },
  ]);
  const [gallery, setGallery] = useState<GalleryFormEntry[]>([
    { type: 'photo', url: '', caption: '' },
  ]);
  const [recognitions, setRecognitions] = useState<InstitutionDetail['recognitions']>([]);
  const [achievements, setAchievements] = useState<AchievementFormEntry[]>([
    { title: '', year: '' },
  ]);
  const [settings, setSettings] = useState<SettingFormEntry[]>([{ key: '', value: '' }]);
  const [autoGenerateSlug, setAutoGenerateSlug] = useState(!isEditing);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [createdSlug, setCreatedSlug] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingInstitution, setLoadingInstitution] = useState(isEditing);

  useEffect(() => {
    if (!isEditing) return;
    if (!id) {
      setFormError('Institution ID is missing.');
      setLoadingInstitution(false);
      return;
    }

    let active = true;
    const loadInstitution = async () => {
      try {
        const { data } = await superAdminApi.get<InstitutionDetailResponse>(
          `/admin/institutions/${id}`
        );
        if (!data.success || !data.data) {
          throw new Error(data.message || 'The server returned invalid institution details.');
        }

        const institution: InstitutionDetail = data.data;
        if (!active) return;
        setValues({
          name: institution.name,
          slug: institution.slug,
          logo_url: institution.logo_url || '',
          banner_url: institution.banner_url || '',
          tagline: institution.tagline || '',
          about: institution.about || '',
          vision_mission: institution.vision_mission || '',
          head_name: institution.head_name || '',
          head_message: institution.head_message || '',
          established_year: institution.established_year?.toString() || '',
          registration_no: institution.registration_no || '',
          email: institution.email || '',
          phone: institution.phone || '',
          website: institution.website || '',
          status: institution.status,
          institute_type: institution.institute_type,
          admin_name: '',
          admin_email: '',
          admin_password: '',
        });
        setRecognitions(institution.recognitions);
        const nextSocialLinks = Object.entries(institution.social_links || {}).map(
          ([platform, url]) => ({ platform, url })
        );
        setSocialLinks(nextSocialLinks.length ? nextSocialLinks : [{ platform: '', url: '' }]);
        setFacilities(
          institution.facilities.length
            ? institution.facilities.map(({ name, description }) => ({
                name,
                description: description || '',
              }))
            : [{ name: '', description: '' }]
        );
        setGallery(
          institution.gallery.length
            ? institution.gallery.map(({ type, url, caption }) => ({
                type: type.toLowerCase() === 'video' ? 'video' : 'photo',
                url,
                caption: caption || '',
              }))
            : [{ type: 'photo', url: '', caption: '' }]
        );
        setAchievements(
          institution.achievements.length
            ? institution.achievements.map(({ title, year }) => ({
                title,
                year: year?.toString() || '',
              }))
            : [{ title: '', year: '' }]
        );
        const nextSettings = Object.entries(institution.settings || {}).map(([key, value]) => ({
          key,
          value: typeof value === 'string' ? value : JSON.stringify(value) ?? String(value),
        }));
        setSettings(nextSettings.length ? nextSettings : [{ key: '', value: '' }]);
      } catch (loadError: unknown) {
        if (!active) return;
        setFormError(
          axios.isAxiosError<InstitutionDetailResponse>(loadError)
            ? loadError.response?.data?.message || 'Unable to load the institution.'
            : loadError instanceof Error
              ? loadError.message
              : 'Unable to load the institution.'
        );
      } finally {
        if (active) setLoadingInstitution(false);
      }
    };

    void loadInstitution();
    return () => {
      active = false;
    };
  }, [id, isEditing]);

  const updateField =
    (field: keyof InstitutionFormValues) =>
    (event: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
      const value = field === 'phone'
        ? event.target.value.replace(/\D/g, '').slice(0, 10)
        : event.target.value;
      setValues((current) => ({ ...current, [field]: value }));
      setErrors((current) => ({ ...current, [field]: '' }));
    };

  const updateLogoImage = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    try {
      const imageDataUrl = await readImageDataUrl(file);
      setValues((current) => ({ ...current, logo_url: imageDataUrl }));
      setErrors((current) => ({ ...current, logo_url: '' }));
    } catch (error: unknown) {
      setErrors((current) => ({
        ...current,
        logo_url: error instanceof Error ? error.message : 'Unable to read this image file.',
      }));
    }
  };

  const updateGalleryImage = async (index: number, event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    try {
      const imageDataUrl = await readImageDataUrl(file);
      const currentDataUrlCharacters = gallery.reduce(
        (total, entry) => total + (/^data:image\//i.test(entry.url) ? entry.url.length : 0),
        0
      );
      const previousUrl = gallery[index]?.url || '';
      const previousImageCharacters = /^data:image\//i.test(previousUrl) ? previousUrl.length : 0;
      if (
        currentDataUrlCharacters - previousImageCharacters + imageDataUrl.length >
        maxGalleryDataUrlCharacters
      ) {
        throw new Error('Gallery images exceed the total upload size limit.');
      }

      setGallery((entries) =>
        entries.map((entry, entryIndex) =>
          entryIndex === index ? { ...entry, type: 'photo', url: imageDataUrl } : entry
        )
      );
      setErrors((current) => ({ ...current, gallery: '' }));
    } catch (error: unknown) {
      setErrors((current) => ({
        ...current,
        gallery: error instanceof Error ? error.message : 'Unable to read this image file.',
      }));
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrors({});
    setFormError(null);
    setSuccess(null);
    setCreatedSlug(null);

    if (!autoGenerateSlug && !values.slug.trim()) {
      setErrors({ slug: 'Enter a tenant slug or enable automatic generation.' });
      setFormError('Please correct the highlighted fields.');
      return;
    }

    const incompleteSocialLink = socialLinks.some(
      ({ platform, url }) => Boolean(platform.trim()) !== Boolean(url.trim())
    );
    const incompleteSetting = settings.some(({ key, value }) => Boolean(value.trim()) && !key.trim());
    if (incompleteSocialLink || incompleteSetting) {
      setErrors({
        ...(incompleteSocialLink
          ? { social_links: 'Enter both a platform and URL for each social link.' }
          : {}),
        ...(incompleteSetting ? { settings: 'Enter a setting name for each value.' } : {}),
      });
      setFormError('Please complete the highlighted fields.');
      return;
    }

    const structuredData = {
      social_links: Object.fromEntries(
        socialLinks
          .filter(({ platform, url }) => platform.trim() && url.trim())
          .map(({ platform, url }) => [platform.trim(), url.trim()])
      ),
      facilities: facilities
        .filter(({ name, description }) => name.trim() || description.trim())
        .map(({ name, description }) => ({
          name: name.trim(),
          ...(description.trim() ? { description: description.trim() } : {}),
        })),
      gallery: gallery
          .filter(({ url, caption }) => url.trim() || caption.trim())
        .map(({ type, url, caption }) => ({
          type: type.trim(),
          url: url.trim(),
          ...(caption.trim() ? { caption: caption.trim() } : {}),
        })),
      achievements: achievements
        .filter(({ title, year }) => title.trim() || year.trim())
        .map(({ title, year }) => ({
          title: title.trim(),
          ...(year.trim() ? { year: Number(year) } : {}),
        })),
      settings: Object.fromEntries(
        settings
          .filter(({ key, value }) => key.trim() || value.trim())
          .map(({ key, value }) => [key.trim(), value.trim()])
      ),
    };

    const formData = {
      ...values,
      slug: autoGenerateSlug ? slugFromName(values.name) : values.slug,
      recognitions,
      ...structuredData,
      established_year: values.established_year.trim()
        ? Number(values.established_year)
        : undefined,
    };
    const validation = isEditing
      ? updateInstitutionSchema.safeParse(formData)
      : createInstitutionSchema.safeParse(formData);
    if (!validation.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of validation.error.issues) {
        const field = issue.path[0];
        if (typeof field === 'string' && !nextErrors[field]) nextErrors[field] = issue.message;
      }
      setErrors(nextErrors);
      setFormError('Please correct the highlighted fields.');
      return;
    }

    setLoading(true);
    try {
      const payload = {
        ...validation.data,
        slug: autoGenerateSlug ? undefined : validation.data.slug || undefined,
        email: validation.data.email || undefined,
        phone: validation.data.phone || undefined,
      };
      if (isEditing && !id) throw new Error('Institution ID is missing.');
      const response = isEditing
        ? await superAdminApi.put<InstitutionSaveResponse>(
            `/admin/institutions/${id}`,
            payload
          )
        : await superAdminApi.post<InstitutionSaveResponse>('/admin/institutions', payload);
      const { data } = response;

      if (!data.success) {
        throw new Error(data.message || `Institution ${isEditing ? 'update' : 'creation'} failed.`);
      }

      const newSlug =
        data.data?.institution_slug ||
        data.data?.slug ||
        (autoGenerateSlug ? slugFromName(values.name) : values.slug);
      setCreatedSlug(newSlug || null);
      const successMessage =
        data.message || `Institution ${isEditing ? 'updated' : 'created'} successfully.`;
      setSuccess(successMessage);
      showSuccess(successMessage);
      if (!isEditing) {
        setValues({ ...initialValues });
        setSocialLinks([{ platform: '', url: '' }]);
        setFacilities([{ name: '', description: '' }]);
        setGallery([{ type: 'photo', url: '', caption: '' }]);
        setRecognitions([]);
        setAchievements([{ title: '', year: '' }]);
        setSettings([{ key: '', value: '' }]);
        setAutoGenerateSlug(true);
      }
    } catch (saveError: unknown) {
      if (axios.isAxiosError<InstitutionSaveResponse>(saveError)) {
        const responseErrors = saveError.response?.data?.errors;
        if (responseErrors) {
          const nextErrors: Record<string, string> = {};
          for (const [field, messages] of Object.entries(responseErrors)) {
            if (messages[0]) nextErrors[field] = messages[0];
          }
          setErrors(nextErrors);
        }
        setFormError(
          saveError.response?.data?.message ||
            `Unable to ${isEditing ? 'update' : 'create'} the institution. Please try again.`
        );
      } else {
        setFormError(
          saveError instanceof Error
            ? saveError.message
            : `Unable to ${isEditing ? 'update' : 'create'} the institution. Please try again.`
        );
      }
    } finally {
      setLoading(false);
    }
  };

  if (loadingInstitution) {
    return (
      <>
        <PageMeta title="Edit Institution" />
        <SuperAdminLayout activeSection="institutions">
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-600">
            Loading institution details…
          </div>
        </SuperAdminLayout>
      </>
    );
  }

  if (isEditing && formError && !values.name) {
    return (
      <>
        <PageMeta title="Edit Institution" />
        <SuperAdminLayout activeSection="institutions">
          <div className="max-w-3xl">
            <Link
              className="mb-5 inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-primary"
              to="/super-admin"
            >
              <ArrowLeft aria-hidden="true" className="size-4" />
              Back to dashboard
            </Link>
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800" role="alert">
              {formError}
            </div>
          </div>
        </SuperAdminLayout>
      </>
    );
  }

  return (
    <>
      <PageMeta title={isEditing ? 'Edit Institution' : 'Create Institution'} />
      <SuperAdminLayout activeSection="institutions">
        <div className="max-w-4xl">
          <Link
            className="mb-5 inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-primary"
            to="/super-admin"
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            Back to dashboard
          </Link>

          <div className="mb-6">
            <p className="text-sm font-medium text-primary">Institution management</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">
              {isEditing ? 'Edit institution' : 'Create an institution'}
            </h1>
            <p className="mt-2 text-sm text-slate-500">
              {isEditing
                  ? 'Update institution details and profile information.'
                : 'Create a tenant workspace and its first administrator account.'}
            </p>
          </div>

          {formError && (
            <div
              className="mb-5 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
              role="alert"
            >
              <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              {formError}
            </div>
          )}

          {success && (
            <div
              className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
              role="status"
            >
              {success}
              {createdSlug && (
                <span className="ml-2 inline-flex items-center gap-2">
                  <a
                    className="font-semibold underline underline-offset-2"
                    href={getTenantLoginUrl(createdSlug)}
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    Open tenant login
                  </a>
                </span>
              )}
            </div>
          )}

          <form
            className="space-y-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8"
            noValidate
            onSubmit={handleSubmit}
          >
            <section aria-labelledby="institution-details-heading">
              <div className="mb-5 flex items-center gap-3 border-b border-slate-100 pb-4">
                <span className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <Building2 aria-hidden="true" className="size-5" />
                </span>
                <div>
                  <h2 className="font-semibold text-slate-900" id="institution-details-heading">
                    Institution details
                  </h2>
                  <p className="text-xs text-slate-500">
                    ID and timestamps are generated automatically.
                  </p>
                </div>
              </div>

              <div className="grid gap-5 sm:grid-cols-2">
                <FormField error={errors.name} label="Institute name" name="name">
                  <input
                    className={inputClassName}
                    id="name"
                    maxLength={200}
                    onChange={updateField('name')}
                    placeholder="Example Academy"
                    required
                    value={values.name}
                  />
                </FormField>
                <FormField error={errors.slug} label="Tenant slug" name="slug">
                  <div className="space-y-3">
                    <label className="flex items-center gap-2 text-sm text-slate-600">
                      <input
                        checked={autoGenerateSlug}
                        className="size-4 rounded border-slate-300 text-primary focus:ring-primary"
                        onChange={(event) => {
                          setAutoGenerateSlug(event.target.checked);
                          setErrors((current) => ({ ...current, slug: '' }));
                        }}
                        type="checkbox"
                      />
                      Generate automatically from institution name
                    </label>
                    <input
                      className={`${inputClassName} disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500`}
                      disabled={autoGenerateSlug}
                      id="slug"
                      maxLength={100}
                      onChange={updateField('slug')}
                      placeholder="example-academy"
                      value={autoGenerateSlug ? slugFromName(values.name) : values.slug}
                    />
                    <p className="text-xs text-slate-500">
                      {autoGenerateSlug
                        ? 'Preview: the slug is generated from the institution name.'
                        : 'Enter a unique slug for this institution.'}
                    </p>
                  </div>
                </FormField>
                <FormField
                  error={errors.institute_type}
                  label="Institution type"
                  name="institute_type"
                >
                  <select
                    className={inputClassName}
                    id="institute_type"
                    onChange={updateField('institute_type')}
                    required
                    value={values.institute_type}
                  >
                    <option value="">Please select institution type</option>
                    <option value="ngo">NGO</option>
                    <option value="coaching">Coaching</option>
                    <option value="tuition">Tuition</option>
                    <option value="school">School</option>
                    <option value="college">College</option>
                    <option value="university">University</option>
                    <option value="training">Training</option>
                    <option value="hobby">Hobby</option>
                    <option value="skill">Skill</option>
                    <option value="other">Other</option>
                  </select>
                </FormField>
                <FormField error={errors.email} label="Institution email" name="email">
                  <input
                    className={inputClassName}
                    id="email"
                    maxLength={150}
                    onChange={updateField('email')}
                    onBlur={(event) => {
                      const validation = createInstitutionSchema.shape.email.safeParse(event.target.value);
                      setErrors((current) => ({
                        ...current,
                        email: validation.success ? '' : validation.error.issues[0]?.message || '',
                      }));
                    }}
                    placeholder="contact@example.org"
                    required
                    type="email"
                    value={values.email}
                  />
                </FormField>
                <FormField error={errors.phone} label="Phone (optional)" name="phone">
                  <input
                    className={inputClassName}
                    id="phone"
                    inputMode="numeric"
                    maxLength={10}
                    onChange={updateField('phone')}
                    pattern="[0-9]{10}"
                    placeholder="10-digit phone number"
                    type="tel"
                    value={values.phone}
                  />
                </FormField>
                <FormField error={errors.website} label="Website (optional)" name="website">
                  <input
                    className={inputClassName}
                    id="website"
                    maxLength={255}
                    onChange={updateField('website')}
                    placeholder="https://example.org"
                    type="url"
                    value={values.website}
                  />
                </FormField>
                <FormField
                  error={errors.established_year}
                  label="Established year (optional)"
                  name="established_year"
                >
                  <input
                    className={inputClassName}
                    id="established_year"
                    max={32767}
                    min={0}
                    onChange={updateField('established_year')}
                    type="number"
                    value={values.established_year}
                  />
                </FormField>
                <FormField
                  error={errors.registration_no}
                  label="Registration number (optional)"
                  name="registration_no"
                >
                  <input
                    className={inputClassName}
                    id="registration_no"
                    maxLength={100}
                    onChange={updateField('registration_no')}
                    value={values.registration_no}
                  />
                </FormField>
              </div>
            </section>

            <section aria-labelledby="institution-profile-heading">
              <div className="mb-5 border-b border-slate-100 pb-4">
                <h2 className="font-semibold text-slate-900" id="institution-profile-heading">
                  Institution profile
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Upload the institution logo used across the workspace.
                </p>
              </div>

              <div className="grid gap-5 sm:grid-cols-2">
                <FormField
                  error={errors.logo_url}
                  hint="Choose a JPEG, PNG, WebP, or GIF image. It will be stored as Base64 (maximum 1 MB)."
                  label="Logo (optional)"
                  name="logo_url"
                >
                  <input
                    className={inputClassName}
                    id="logo_url"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    onChange={(event) => void updateLogoImage(event)}
                    type="file"
                  />
                  {values.logo_url && (
                    <div className="mt-3 flex items-start gap-3">
                      <img
                        alt={`${values.name || 'Institution'} logo preview`}
                        className="size-20 rounded-lg border border-slate-200 object-contain p-1"
                        src={values.logo_url}
                      />
                      <button
                        className="text-sm font-medium text-rose-600 hover:text-rose-700"
                        onClick={() =>
                          setValues((current) => ({ ...current, logo_url: '' }))
                        }
                        type="button"
                      >
                        Remove logo
                      </button>
                    </div>
                  )}
                </FormField>
              </div>
            </section>

            <section aria-labelledby="structured-profile-heading">
              <div className="mb-5 border-b border-slate-100 pb-4">
                <h2 className="font-semibold text-slate-900" id="structured-profile-heading">
                  Structured profile data
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Add optional profile details using the fields below.
                </p>
              </div>

              <div className="grid gap-5 sm:grid-cols-2">
                <OptionalProfileSection
                  description="Add links to your institution’s social media pages."
                  error={errors.social_links}
                  title="Social links"
                >
                  <div className="space-y-3">
                    {socialLinks.map((entry, index) => (
                      <div className="grid gap-2 sm:grid-cols-[1fr_1.5fr_auto]" key={index}>
                        <input
                          aria-label={`Social platform ${index + 1}`}
                          className={inputClassName}
                          id={index === 0 ? 'social_links' : undefined}
                          maxLength={100}
                          onChange={(event) =>
                            updateEntry(setSocialLinks, index, 'platform', event.target.value)
                          }
                          placeholder="Platform (e.g. Facebook)"
                          value={entry.platform}
                        />
                        <input
                          aria-label={`Social URL ${index + 1}`}
                          className={inputClassName}
                          maxLength={500}
                          onChange={(event) =>
                            updateEntry(setSocialLinks, index, 'url', event.target.value)
                          }
                          placeholder="https://..."
                          type="url"
                          value={entry.url}
                        />
                        <button
                          aria-label={`Remove social link ${index + 1}`}
                          className="rounded-lg border border-slate-200 p-3 text-slate-500 hover:bg-slate-50"
                          onClick={() =>
                            setSocialLinks((entries) => entries.filter((_, row) => row !== index))
                          }
                          type="button"
                        >
                          <Trash2 aria-hidden="true" className="size-4" />
                        </button>
                      </div>
                    ))}
                    <button
                      className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:text-blue-600"
                      onClick={() => setSocialLinks((entries) => [...entries, { platform: '', url: '' }])}
                      type="button"
                    >
                      <Plus aria-hidden="true" className="size-4" />
                      Add social link
                    </button>
                  </div>
                </OptionalProfileSection>
                <OptionalProfileSection
                  description="List facilities available to students."
                  error={errors.facilities}
                  title="Facilities"
                >
                  <div className="space-y-3">
                    {facilities.map((entry, index) => (
                      <div className="grid gap-2 sm:grid-cols-[1fr_1.5fr_auto]" key={index}>
                        <input
                          aria-label={`Facility name ${index + 1}`}
                          className={inputClassName}
                          id={index === 0 ? 'facilities' : undefined}
                          maxLength={100}
                          onChange={(event) =>
                            updateEntry(setFacilities, index, 'name', event.target.value)
                          }
                          placeholder="Facility name"
                          value={entry.name}
                        />
                        <input
                          aria-label={`Facility description ${index + 1}`}
                          className={inputClassName}
                          maxLength={500}
                          onChange={(event) =>
                            updateEntry(setFacilities, index, 'description', event.target.value)
                          }
                          placeholder="Description (optional)"
                          value={entry.description}
                        />
                        <button
                          aria-label={`Remove facility ${index + 1}`}
                          className="rounded-lg border border-slate-200 p-3 text-slate-500 hover:bg-slate-50"
                          onClick={() =>
                            setFacilities((entries) => entries.filter((_, row) => row !== index))
                          }
                          type="button"
                        >
                          <Trash2 aria-hidden="true" className="size-4" />
                        </button>
                      </div>
                    ))}
                    <button
                      className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:text-blue-600"
                      onClick={() =>
                        setFacilities((entries) => [...entries, { name: '', description: '' }])
                      }
                      type="button"
                    >
                      <Plus aria-hidden="true" className="size-4" />
                      Add facility
                    </button>
                  </div>
                </OptionalProfileSection>
                <OptionalProfileSection
                  description="Upload an image (saved as Base64) or add a video URL. Images must be 1 MB or smaller."
                  error={errors.gallery}
                  title="Gallery"
                >
                  <div className="space-y-3">
                    {gallery.map((entry, index) => (
                      <div className="space-y-2 rounded-xl border border-slate-200 p-3" key={index}>
                        <div className="grid gap-2 sm:grid-cols-[1fr_1.5fr_auto]">
                          <SearchableSelect
                            aria-label={`Gallery item type ${index + 1}`}
                            className={inputClassName}
                            id={index === 0 ? 'gallery' : undefined}
                            onChange={(event) => {
                              const type = event.target.value;
                              setGallery((entries) =>
                                entries.map((item, row) =>
                                  row === index ? { ...item, type, url: '' } : item
                                )
                              );
                            }}
                            value={entry.type}
                          >
                            <option value="photo">Photo</option>
                            <option value="video">Video</option>
                          </SearchableSelect>
                          <button
                            aria-label={`Remove gallery item ${index + 1}`}
                            className="rounded-lg border border-slate-200 p-3 text-slate-500 hover:bg-slate-50"
                            onClick={() =>
                              setGallery((entries) => entries.filter((_, row) => row !== index))
                            }
                            type="button"
                          >
                            <Trash2 aria-hidden="true" className="size-4" />
                          </button>
                        </div>
                        {entry.type === 'video' ? (
                          <input
                            aria-label={`Gallery video URL ${index + 1}`}
                            className={inputClassName}
                            maxLength={500}
                            onChange={(event) =>
                              updateEntry(setGallery, index, 'url', event.target.value)
                            }
                            placeholder="https://..."
                            type="url"
                            value={entry.url}
                          />
                        ) : (
                          <div className="space-y-2">
                            <input
                              aria-label={`Upload gallery image ${index + 1}`}
                              accept="image/jpeg,image/png,image/webp,image/gif"
                              className={inputClassName}
                              onChange={(event) => updateGalleryImage(index, event)}
                              type="file"
                            />
                            {entry.url && (
                              <img
                                alt={entry.caption || `Gallery image ${index + 1}`}
                                className="max-h-48 rounded-lg border border-slate-200 object-contain"
                                src={entry.url}
                              />
                            )}
                          </div>
                        )}
                        <input
                          aria-label={`Gallery item caption ${index + 1}`}
                          className={inputClassName}
                          maxLength={255}
                          onChange={(event) =>
                            updateEntry(setGallery, index, 'caption', event.target.value)
                          }
                          placeholder="Caption (optional)"
                          value={entry.caption}
                        />
                      </div>
                    ))}
                    <button
                      className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:text-blue-600"
                      onClick={() =>
                        setGallery((entries) => [
                          ...entries,
                          { type: 'photo', url: '', caption: '' },
                        ])
                      }
                      type="button"
                    >
                      <Plus aria-hidden="true" className="size-4" />
                      Add gallery item
                    </button>
                  </div>
                </OptionalProfileSection>
                <OptionalProfileSection
                  description="Add awards, milestones, or other accomplishments."
                  error={errors.achievements}
                  title="Achievements"
                >
                  <div className="space-y-3">
                    {achievements.map((entry, index) => (
                      <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]" key={index}>
                        <input
                          aria-label={`Achievement title ${index + 1}`}
                          className={inputClassName}
                          id={index === 0 ? 'achievements' : undefined}
                          maxLength={200}
                          onChange={(event) =>
                            updateEntry(setAchievements, index, 'title', event.target.value)
                          }
                          placeholder="Achievement title"
                          value={entry.title}
                        />
                        <input
                          aria-label={`Achievement year ${index + 1}`}
                          className={inputClassName}
                          max={32767}
                          min={0}
                          onChange={(event) =>
                            updateEntry(setAchievements, index, 'year', event.target.value)
                          }
                          placeholder="Year (optional)"
                          type="number"
                          value={entry.year}
                        />
                        <button
                          aria-label={`Remove achievement ${index + 1}`}
                          className="rounded-lg border border-slate-200 p-3 text-slate-500 hover:bg-slate-50"
                          onClick={() =>
                            setAchievements((entries) =>
                              entries.filter((_, row) => row !== index)
                            )
                          }
                          type="button"
                        >
                          <Trash2 aria-hidden="true" className="size-4" />
                        </button>
                      </div>
                    ))}
                    <button
                      className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:text-blue-600"
                      onClick={() =>
                        setAchievements((entries) => [...entries, { title: '', year: '' }])
                      }
                      type="button"
                    >
                      <Plus aria-hidden="true" className="size-4" />
                      Add achievement
                    </button>
                  </div>
                </OptionalProfileSection>
                <div className="sm:col-span-2">
                  <OptionalProfileSection
                    description="Add details such as working hours, refund policy, or branding."
                    error={errors.settings}
                    title="Other settings"
                  >
                  <div className="space-y-3">
                    {settings.map((entry, index) => (
                      <div className="grid gap-2 sm:grid-cols-[1fr_1.5fr_auto]" key={index}>
                        <input
                          aria-label={`Setting name ${index + 1}`}
                          className={inputClassName}
                          id={index === 0 ? 'settings' : undefined}
                          onChange={(event) =>
                            updateEntry(setSettings, index, 'key', event.target.value)
                          }
                          placeholder="Setting name (e.g. Working hours)"
                          value={entry.key}
                        />
                        <textarea
                          aria-label={`Setting value ${index + 1}`}
                          className={`${textareaClassName} min-h-20`}
                          onChange={(event) =>
                            updateEntry(setSettings, index, 'value', event.target.value)
                          }
                          placeholder="Value"
                          rows={2}
                          value={entry.value}
                        />
                        <button
                          aria-label={`Remove setting ${index + 1}`}
                          className="rounded-lg border border-slate-200 p-3 text-slate-500 hover:bg-slate-50"
                          onClick={() =>
                            setSettings((entries) => entries.filter((_, row) => row !== index))
                          }
                          type="button"
                        >
                          <Trash2 aria-hidden="true" className="size-4" />
                        </button>
                      </div>
                    ))}
                    <button
                      className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:text-blue-600"
                      onClick={() => setSettings((entries) => [...entries, { key: '', value: '' }])}
                      type="button"
                    >
                      <Plus aria-hidden="true" className="size-4" />
                      Add setting
                    </button>
                  </div>
                  </OptionalProfileSection>
                </div>
              </div>
            </section>

            {!isEditing && (
              <section aria-labelledby="admin-details-heading">
              <div className="mb-5 border-b border-slate-100 pb-4">
                <h2 className="font-semibold text-slate-900" id="admin-details-heading">
                  First administrator
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  This account will manage the new institution workspace.
                </p>
              </div>

              <div className="grid gap-5 sm:grid-cols-2">
                <FormField error={errors.admin_name} label="Administrator name" name="admin_name">
                  <input
                    autoComplete="name"
                    className={inputClassName}
                    id="admin_name"
                    maxLength={150}
                    onChange={updateField('admin_name')}
                    placeholder="Full name"
                    required
                    value={values.admin_name}
                  />
                </FormField>
                <FormField error={errors.admin_email} label="Administrator email" name="admin_email">
                  <input
                    autoComplete="email"
                    className={inputClassName}
                    id="admin_email"
                    maxLength={150}
                    onChange={updateField('admin_email')}
                    placeholder="admin@example.org"
                    required
                    type="email"
                    value={values.admin_email}
                  />
                </FormField>
                <FormField error={errors.admin_password} label="Initial password" name="admin_password">
                  <input
                    autoComplete="new-password"
                    className={inputClassName}
                    id="admin_password"
                    maxLength={72}
                    minLength={8}
                    onChange={updateField('admin_password')}
                    placeholder="At least 8 characters"
                    required
                    type="password"
                    value={values.admin_password}
                  />
                </FormField>
              </div>
              </section>
            )}

            <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:justify-end">
              <Link
                className="inline-flex items-center justify-center rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                to="/super-admin"
              >
                Cancel
              </Link>
              <button
                className="inline-flex items-center justify-center rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-600 disabled:cursor-not-allowed disabled:opacity-60"
                disabled={loading}
                type="submit"
              >
                {loading
                  ? isEditing
                    ? 'Saving changes…'
                    : 'Creating institution…'
                  : isEditing
                    ? 'Save changes'
                    : 'Create institution'}
              </button>
            </div>
          </form>
        </div>
      </SuperAdminLayout>
    </>
  );
};

export const EditInstitution = () => <InstitutionForm mode="edit" />;

export default InstitutionForm;
