import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Building2, ChevronDown, LoaderCircle, Plus, Save, Trash2, Upload } from 'lucide-react';
import PageMeta from '@/components/PageMeta';
import { SearchableSelect } from '@/components/SearchableSelect';
import PageBreadcrumb from '@/components/PageBreadcrumb';
import { API } from '@/config';
import { useAuthStore, useOrganizationStore } from '@/store';
import { showError, showSuccess, showWarning } from '@/utils/swal';
import { usePermissions } from '@/utils/permissions';

type InstitutionProfile = {
  id: string;
  name: string;
  slug: string;
  institute_type: string;
  logo_url: string | null;
  banner_url: string | null;
  tagline: string | null;
  about: string | null;
  vision_mission: string | null;
  head_name: string | null;
  head_message: string | null;
  established_year: number | null;
  registration_no: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  social_links: Record<string, string>;
  facilities: Array<{ name: string; description?: string }>;
  gallery: Array<{ type: string; url: string; caption?: string }>;
  achievements: Array<{ title: string; year?: number }>;
  settings: Record<string, unknown>;
  status: string;
  recognitions: unknown[];
};

type Entry = { key: string; value: string };

const isHttpUrl = (value: string) => {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
};

const isImageDataUrl = (value: string) =>
  value.length <= 2_000_000 &&
  /^data:image\/(?:jpeg|png|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/i.test(value);

const inputClass =
  'mt-1.5 w-full rounded-lg border border-default-200 bg-white px-3.5 py-2.5 text-sm text-default-900 outline-none transition placeholder:text-default-400 focus:border-primary focus:ring-3 focus:ring-primary/10';
const textareaClass = `${inputClass} min-h-28 resize-y`;
type ProfileTab = 'details' | 'profile' | 'structured' | 'recognitions';

const SettingsProfile = () => {
  const { can } = usePermissions();
  const canSaveProfile = can('account.profile', 'can_add') || can('account.profile', 'can_edit');
  const user = useAuthStore((state) => state.user);
  const getInstitutionProfile = useOrganizationStore((state) => state.getInstitutionProfile);
  const [activeTab, setActiveTab] = useState<ProfileTab>('details');
  const [profile, setProfile] = useState<InstitutionProfile | null>(null);
  const [socialLinks, setSocialLinks] = useState<Entry[]>([]);
  const [facilities, setFacilities] = useState<Array<{ name: string; description: string }>>([]);
  const [gallery, setGallery] = useState<Array<{ type: string; url: string; caption: string }>>([]);
  const [achievements, setAchievements] = useState<Array<{ title: string; year: string }>>([]);
  const [settings, setSettings] = useState<Entry[]>([]);
  const [brandingName, setBrandingName] = useState('');
  const [faviconUrl, setFaviconUrl] = useState('');
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingFavicon, setUploadingFavicon] = useState(false);
  const [recognitions, setRecognitions] = useState('[]');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const { data } = await API.get<{ success: boolean; data: InstitutionProfile; message?: string }>('/organization/profile');
        if (!data.success || !data.data) throw new Error(data.message || 'Unable to load institution profile.');
        if (!active) return;
        const institution = data.data;
        setProfile(institution);
        setSocialLinks(Object.entries(institution.social_links || {}).map(([key, value]) => ({ key, value })));
        setFacilities(institution.facilities?.map((item) => ({ name: item.name, description: item.description || '' })) || []);
        setGallery(institution.gallery?.map((item) => ({ type: item.type, url: item.url, caption: item.caption || '' })) || []);
        setAchievements(institution.achievements?.map((item) => ({ title: item.title, year: item.year?.toString() || '' })) || []);
        setSettings(
          Object.entries(institution.settings || {})
            .filter(([key]) => !['branding_name', 'favicon_url', 'logo_url'].includes(key))
            .map(([key, value]) => ({
              key,
              value: typeof value === 'string' ? value : JSON.stringify(value),
            }))
        );
        setBrandingName(
          typeof institution.settings?.branding_name === 'string'
            ? institution.settings.branding_name
            : institution.name
        );
        setFaviconUrl(
          typeof institution.settings?.favicon_url === 'string'
            ? institution.settings.favicon_url
            : ''
        );
        setRecognitions(JSON.stringify(institution.recognitions || [], null, 2));
      } catch (loadError: unknown) {
        if (active) showError('Unable to Load Institute Profile', loadError instanceof Error ? loadError.message : 'Unable to load institution profile.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, []);

  const updateProfile = (field: keyof InstitutionProfile, value: string) =>
    setProfile((current) => current ? { ...current, [field]: value } as InstitutionProfile : current);

  const uploadBrandingImage = async (
    file: File,
    kind: 'logo' | 'favicon'
  ) => {
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml', 'image/x-icon', 'image/vnd.microsoft.icon'].includes(file.type)) {
      showWarning('Unsupported Image', 'Upload must be a JPG, PNG, WEBP, GIF, SVG, or ICO image.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      showWarning('Image Too Large', 'Image must be 2 MB or smaller.');
      return;
    }

    if (kind === 'logo') setUploadingLogo(true);
    else setUploadingFavicon(true);

    try {
      const contentBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '');
        reader.onerror = () => reject(new Error('Unable to read the selected image.'));
        reader.readAsDataURL(file);
      });
      const { data } = await API.post<{ success: boolean; message?: string; data?: { url: string } }>(
        '/organization/profile/upload',
        {
          kind,
          name: file.name,
          mime_type: file.type,
          content_base64: contentBase64,
        }
      );
      if (!data.success || !data.data?.url) {
        throw new Error(data.message || 'Unable to upload the image.');
      }
      if (kind === 'logo') updateProfile('logo_url', data.data.url);
      else setFaviconUrl(data.data.url);
      showSuccess('Uploaded Successfully', `${kind === 'logo' ? 'Institute logo' : 'Favicon'} uploaded successfully.`);
    } catch (uploadError: unknown) {
      showError('Upload Failed', uploadError instanceof Error ? uploadError.message : 'Unable to upload the image.');
    } finally {
      if (kind === 'logo') setUploadingLogo(false);
      else setUploadingFavicon(false);
    }
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!profile) return;
    const currentYear = new Date().getFullYear();
    if (!profile.name.trim()) {
      showWarning('Institution name required', 'Enter an institution name before saving.');
      return;
    }
    const boundedValues: Array<[string | null | undefined, number]> = [
      [profile.name, 200],
      [profile.email, 150],
      [profile.phone, 20],
      [profile.website, 255],
      [profile.registration_no, 100],
      [profile.banner_url, 500],
      [profile.tagline, 255],
      [profile.head_name, 150],
      [profile.about, 5000],
      [profile.vision_mission, 3000],
      [profile.head_message, 3000],
      [brandingName, 200],
      [faviconUrl, 500],
    ];
    if (
      boundedValues.some(([value, limit]) => (value || '').length > limit) ||
      socialLinks.some((item) => item.key.length > 100 || item.value.length > 500) ||
      facilities.some((item) => item.name.length > 100 || item.description.length > 500) ||
      gallery.some((item) => item.type.length > 20 || item.url.length > 2_000_000 || item.caption.length > 255) ||
      achievements.some((item) => item.title.length > 200)
    ) {
      showWarning('Profile field too long', 'One or more profile values exceed their field limits. Shorten the marked fields and try again.');
      return;
    }
    if (profile.email?.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.email.trim())) {
      showWarning('Invalid institution email', 'Enter a valid institution email address.');
      return;
    }
    if (
      profile.established_year !== null &&
      (!Number.isInteger(profile.established_year) || profile.established_year < 0 || profile.established_year > currentYear)
    ) {
      showWarning('Invalid established year', `Enter a whole year from 0 to ${currentYear}.`);
      return;
    }
    if (
      achievements.some(({ year }) =>
        year.trim() !== '' && (!Number.isInteger(Number(year)) || Number(year) < 0 || Number(year) > currentYear)
      )
    ) {
      showWarning('Invalid achievement year', `Achievement years must be whole years from 0 to ${currentYear}.`);
      return;
    }
    const profileUrls = [
      profile.website,
      profile.banner_url,
      ...socialLinks.filter((item) => item.key.trim() && item.value.trim()).map((item) => item.value),
    ].filter((value): value is string => Boolean(value?.trim()));
    if (
      profileUrls.some((value) => !isHttpUrl(value.trim())) ||
      gallery
        .filter((item) => item.type.trim() && item.url.trim())
        .some((item) => !isHttpUrl(item.url.trim()) && !isImageDataUrl(item.url.trim()))
    ) {
      showWarning('Invalid URL', 'Websites and social links must use HTTP or HTTPS; gallery links must be web URLs or supported image data.');
      return;
    }
    let recognitionPayload: unknown[];
    try {
      recognitionPayload = JSON.parse(recognitions);
      if (!Array.isArray(recognitionPayload)) throw new Error();
    } catch {
      showWarning('Invalid Recognitions', 'Recognitions must contain a valid JSON array.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        ...profile,
        established_year: profile.established_year ?? undefined,
        social_links: Object.fromEntries(socialLinks.filter((item) => item.key.trim() && item.value.trim()).map((item) => [item.key.trim(), item.value.trim()])),
        facilities: facilities.filter((item) => item.name.trim()).map((item) => ({ name: item.name.trim(), ...(item.description.trim() ? { description: item.description.trim() } : {}) })),
        gallery: gallery.filter((item) => item.type.trim() && item.url.trim()).map((item) => ({ type: item.type.trim(), url: item.url.trim(), ...(item.caption.trim() ? { caption: item.caption.trim() } : {}) })),
        achievements: achievements.filter((item) => item.title.trim()).map((item) => ({ title: item.title.trim(), ...(item.year.trim() ? { year: Number(item.year) } : {}) })),
        settings: {
          ...Object.fromEntries(settings.filter((item) => item.key.trim() && !['branding_name', 'favicon_url', 'logo_url'].includes(item.key.trim())).map((item) => [item.key.trim(), item.value.trim()])),
          branding_name: brandingName.trim(),
          favicon_url: faviconUrl.trim(),
        },
        recognitions: recognitionPayload,
      };
      const { data } = await API.put<{ success: boolean; message?: string }>('/organization/profile', payload);
      if (!data.success) throw new Error(data.message || 'Unable to update institution profile.');
      await getInstitutionProfile();
      if (faviconUrl) {
        let favicon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
        if (!favicon) {
          favicon = document.createElement('link');
          favicon.rel = 'icon';
          document.head.appendChild(favicon);
        }
        favicon.href = faviconUrl;
      }
      document.title = brandingName.trim() || profile.name;
      showSuccess('Saved Successfully', data.message || 'Institution profile updated successfully.');
    } catch (saveError: unknown) {
      showError('Save Failed', saveError instanceof Error ? saveError.message : 'Unable to update institution profile.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <>
        <PageMeta title="Profile" />
        <main><PageBreadcrumb title="Profile" subtitle="Settings" /><section className="card max-w-5xl"><div className="card-body flex items-center gap-2 text-sm text-default-500"><LoaderCircle className="size-5 animate-spin" />Loading institution profile...</div></section></main>
      </>
    );
  }

  if (!profile) {
    return (
      <>
        <PageMeta title="Profile" />
        <main><PageBreadcrumb title="Profile" subtitle="Settings" /><section className="card max-w-5xl"><div className="card-body"><p role="alert" className="rounded-md bg-red-50 p-4 text-sm text-red-700">Institution profile is unavailable.</p></div></section></main>
      </>
    );
  }

  return (
    <>
      <PageMeta title="Profile" />
      <main>
        <PageBreadcrumb title="Profile" subtitle="Settings" />
        <form onSubmit={save} className="card max-w-5xl">
          <div className="card-body space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-default-200 pb-5">
              <div className="flex items-start gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><Building2 className="size-5" /></span>
                <div><h6 className="card-title">Institute Profile</h6><p className="mt-1 text-sm text-default-500">Update your institution information and public profile details.</p></div>
              </div>
              <Link to="/settings/system" className="btn btn-sm border border-default-200 bg-white text-default-700 hover:bg-default-50">
                System Configuration &rarr;
              </Link>
            </div>

            <div className="flex flex-wrap gap-1 border-b border-default-200" role="tablist" aria-label="Institute profile sections">
              {([
                ['details', 'Institution details'],
                ['profile', 'Branding & profile'],
                ['structured', 'Structured data'],
                ['recognitions', 'Recognitions'],
              ] as const).map(([tab, label]) => (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === tab}
                  onClick={() => setActiveTab(tab)}
                  className={`-mb-px px-4 py-3 text-sm font-medium transition ${
                    activeTab === tab
                      ? 'border-b-2 border-primary text-primary'
                      : 'border-b-2 border-transparent text-default-500 hover:text-default-800'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {activeTab === 'details' && <section role="tabpanel">
              <h6 className="mb-4 text-sm font-semibold text-default-900">Institution details</h6>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="text-sm font-medium text-default-700">Institution name<input className={inputClass} required maxLength={200} value={profile.name} onChange={(e) => updateProfile('name', e.target.value)} /></label>
                <label className="text-sm font-medium text-default-700">Tenant slug<input className={`${inputClass} bg-default-50`} value={profile.slug} readOnly /></label>
                <label className="text-sm font-medium text-default-700">Organization type<SearchableSelect className={inputClass} required value={profile.institute_type} onChange={(e) => updateProfile('institute_type', e.target.value)}><option value="">Select organization type</option>{['ngo','coaching','tuition','school','college','university','training','hobby','skill','other'].map((type) => <option key={type} value={type}>{type === 'ngo' ? 'NGO' : type[0].toUpperCase() + type.slice(1)}</option>)}</SearchableSelect></label>
                <label className="text-sm font-medium text-default-700">Status<input className={`${inputClass} bg-default-50`} value={profile.status} readOnly /></label>
                <label className="text-sm font-medium text-default-700">Institution email<input className={inputClass} type="email" maxLength={150} value={profile.email || ''} onChange={(e) => updateProfile('email', e.target.value)} /></label>
                <label className="text-sm font-medium text-default-700">Phone<input className={inputClass} maxLength={20} value={profile.phone || ''} onChange={(e) => updateProfile('phone', e.target.value)} /></label>
                <label className="text-sm font-medium text-default-700">Website<input className={inputClass} type="url" maxLength={255} value={profile.website || ''} onChange={(e) => updateProfile('website', e.target.value)} /></label>
                <label className="text-sm font-medium text-default-700">Established year<input className={inputClass} type="number" min={0} max={new Date().getFullYear()} step={1} value={profile.established_year?.toString() || ''} onChange={(e) => setProfile((current) => current ? { ...current, established_year: e.target.value ? Number(e.target.value) : null } : current)} /></label>
                <label className="text-sm font-medium text-default-700 sm:col-span-2">Registration number<input className={inputClass} maxLength={100} value={profile.registration_no || ''} onChange={(e) => updateProfile('registration_no', e.target.value)} /></label>
              </div>
            </section>}

            {activeTab === 'profile' && <section role="tabpanel">
              <h6 className="mb-4 text-sm font-semibold text-default-900">Institution profile</h6>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="text-sm font-medium text-default-700">
                  <span>Institute logo</span>
                  <div className="mt-1.5 flex items-center gap-4 rounded-lg border border-default-200 p-3">
                    <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-default-200 bg-default-50">
                      {profile.logo_url ? <img src={profile.logo_url} alt="Institute logo preview" className="h-full w-full object-contain" /> : <Building2 className="size-6 text-default-400" />}
                    </div>
                    <div className="min-w-0">
                      <label className="btn inline-flex cursor-pointer items-center gap-2 border border-default-200 text-xs">
                        <Upload className="size-3.5" />
                        {uploadingLogo ? 'Uploading...' : profile.logo_url ? 'Change logo' : 'Upload logo'}
                        <input
                          type="file"
                          className="hidden"
                          accept=".jpg,.jpeg,.png,.webp,.gif,.svg,image/jpeg,image/png,image/webp,image/gif,image/svg+xml"
                          disabled={uploadingLogo}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) void uploadBrandingImage(file, 'logo');
                            e.currentTarget.value = '';
                          }}
                        />
                      </label>
                      {profile.logo_url && <button type="button" className="ml-3 text-xs text-red-600 hover:underline" onClick={() => updateProfile('logo_url', '')}>Remove</button>}
                      <p className="mt-2 text-xs font-normal text-default-500">JPG, PNG, WEBP, GIF or SVG · 2 MB max</p>
                    </div>
                  </div>
                </div>
                <div className="text-sm font-medium text-default-700">
                  <span>Favicon</span>
                  <div className="mt-1.5 flex items-center gap-4 rounded-lg border border-default-200 p-3">
                    <div className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-default-200 bg-default-50">
                      {faviconUrl ? <img src={faviconUrl} alt="Favicon preview" className="h-full w-full object-contain" /> : <Building2 className="size-5 text-default-400" />}
                    </div>
                    <div className="min-w-0">
                      <label className="btn inline-flex cursor-pointer items-center gap-2 border border-default-200 text-xs">
                        <Upload className="size-3.5" />
                        {uploadingFavicon ? 'Uploading...' : faviconUrl ? 'Change favicon' : 'Upload favicon'}
                        <input
                          type="file"
                          className="hidden"
                          accept=".ico,.png,.jpg,.jpeg,.svg,image/x-icon,image/vnd.microsoft.icon,image/png,image/jpeg,image/svg+xml"
                          disabled={uploadingFavicon}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) void uploadBrandingImage(file, 'favicon');
                            e.currentTarget.value = '';
                          }}
                        />
                      </label>
                      {faviconUrl && <button type="button" className="ml-3 text-xs text-red-600 hover:underline" onClick={() => setFaviconUrl('')}>Remove</button>}
                      <p className="mt-2 text-xs font-normal text-default-500">ICO, PNG, JPG or SVG · 2 MB max</p>
                    </div>
                  </div>
                </div>
                <label className="text-sm font-medium text-default-700 sm:col-span-2">Branding name<input className={inputClass} maxLength={200} placeholder="Class Management" value={brandingName} onChange={(e) => setBrandingName(e.target.value)} /></label>
                <label className="text-sm font-medium text-default-700">Banner URL<input className={inputClass} type="url" maxLength={500} value={profile.banner_url || ''} onChange={(e) => updateProfile('banner_url', e.target.value)} /></label>
                <label className="text-sm font-medium text-default-700">Tagline<input className={inputClass} maxLength={255} value={profile.tagline || ''} onChange={(e) => updateProfile('tagline', e.target.value)} /></label>
                <label className="text-sm font-medium text-default-700">Institution head<input className={inputClass} maxLength={150} value={profile.head_name || ''} onChange={(e) => updateProfile('head_name', e.target.value)} /></label>
                <label className="text-sm font-medium text-default-700 sm:col-span-2">About<textarea className={textareaClass} maxLength={5000} value={profile.about || ''} onChange={(e) => updateProfile('about', e.target.value)} /></label>
                <label className="text-sm font-medium text-default-700 sm:col-span-2">Vision and mission<textarea className={textareaClass} maxLength={3000} value={profile.vision_mission || ''} onChange={(e) => updateProfile('vision_mission', e.target.value)} /></label>
                <label className="text-sm font-medium text-default-700 sm:col-span-2">Head's message<textarea className={textareaClass} maxLength={3000} value={profile.head_message || ''} onChange={(e) => updateProfile('head_message', e.target.value)} /></label>
              </div>
            </section>}

            {activeTab === 'structured' && <section role="tabpanel">
              <h6 className="mb-2 text-sm font-semibold text-default-900">Structured profile data</h6>
              <p className="mb-4 text-xs text-default-500">Add optional links and profile details using the fields below.</p>
              <div className="grid gap-4 md:grid-cols-2">
                <details className="group rounded-lg border border-default-200" open>
                  <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-medium">Social links<ChevronDown className="size-4 transition-transform group-open:rotate-180" /></summary>
                  <div className="space-y-2 border-t border-default-200 p-4">
                    {socialLinks.map((item, index) => (
                      <div key={index} className="grid grid-cols-[1fr_1.5fr_auto] gap-2">
                        <input className={inputClass} maxLength={100} placeholder="Platform" value={item.key} onChange={(e) => setSocialLinks((list) => list.map((row, i) => i === index ? { ...row, key: e.target.value } : row))} />
                        <input className={inputClass} type="url" maxLength={500} placeholder="URL" value={item.value} onChange={(e) => setSocialLinks((list) => list.map((row, i) => i === index ? { ...row, value: e.target.value } : row))} />
                        <button type="button" aria-label="Remove social link" className="inline-flex size-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-40" onClick={() => setSocialLinks((list) => list.filter((_, i) => i !== index))}>
                                  <Trash2 className="size-4" />
                                </button>
                      </div>
                    ))}
                    <button type="button" className="btn inline-flex items-center gap-1 border border-default-200 text-xs" onClick={() => setSocialLinks((list) => [...list, { key: '', value: '' }])}><Plus className="size-3" />Add social link</button>
                  </div>
                </details>
                <details className="group rounded-lg border border-default-200">
                  <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-medium">Facilities<ChevronDown className="size-4 transition-transform group-open:rotate-180" /></summary>
                  <div className="space-y-3 border-t border-default-200 p-4">
                    {facilities.map((item, index) => (
                      <div key={index} className="grid grid-cols-[1fr_auto] gap-2">
                        <div className="space-y-2"><input className={inputClass} maxLength={100} placeholder="Facility name" value={item.name} onChange={(e) => setFacilities((list) => list.map((row, i) => i === index ? { ...row, name: e.target.value } : row))} /><input className={inputClass} maxLength={500} placeholder="Description" value={item.description} onChange={(e) => setFacilities((list) => list.map((row, i) => i === index ? { ...row, description: e.target.value } : row))} /></div>
                        <button type="button" aria-label="Remove facility" className="inline-flex size-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-40" onClick={() => setFacilities((list) => list.filter((_, i) => i !== index))}>
                                  <Trash2 className="size-4" />
                                </button>
                      </div>
                    ))}
                    <button type="button" className="btn inline-flex items-center gap-1 border border-default-200 text-xs" onClick={() => setFacilities((list) => [...list, { name: '', description: '' }])}><Plus className="size-3" />Add facility</button>
                  </div>
                </details>
                <details className="group rounded-lg border border-default-200">
                  <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-medium">Gallery<ChevronDown className="size-4 transition-transform group-open:rotate-180" /></summary>
                  <div className="space-y-3 border-t border-default-200 p-4">
                    {gallery.map((item, index) => (
                      <div key={index} className="grid grid-cols-[1fr_auto] gap-2">
                        <div className="grid gap-2"><input className={inputClass} maxLength={20} placeholder="Type" value={item.type} onChange={(e) => setGallery((list) => list.map((row, i) => i === index ? { ...row, type: e.target.value } : row))} /><input className={inputClass} maxLength={2_000_000} placeholder="URL" value={item.url} onChange={(e) => setGallery((list) => list.map((row, i) => i === index ? { ...row, url: e.target.value } : row))} /><input className={inputClass} maxLength={255} placeholder="Caption" value={item.caption} onChange={(e) => setGallery((list) => list.map((row, i) => i === index ? { ...row, caption: e.target.value } : row))} /></div>
                        <button type="button" aria-label="Remove gallery item" className="inline-flex size-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-40" onClick={() => setGallery((list) => list.filter((_, i) => i !== index))}>
                                  <Trash2 className="size-4" />
                                </button>
                      </div>
                    ))}
                    <button type="button" className="btn inline-flex items-center gap-1 border border-default-200 text-xs" onClick={() => setGallery((list) => [...list, { type: '', url: '', caption: '' }])}><Plus className="size-3" />Add gallery item</button>
                  </div>
                </details>
                <details className="group rounded-lg border border-default-200">
                  <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-medium">Achievements<ChevronDown className="size-4 transition-transform group-open:rotate-180" /></summary>
                  <div className="space-y-3 border-t border-default-200 p-4">
                    {achievements.map((item, index) => (
                      <div key={index} className="grid grid-cols-[1fr_100px_auto] gap-2">
                        <input className={inputClass} maxLength={200} placeholder="Achievement" value={item.title} onChange={(e) => setAchievements((list) => list.map((row, i) => i === index ? { ...row, title: e.target.value } : row))} />
                        <input className={inputClass} type="number" min={0} max={new Date().getFullYear()} step={1} placeholder="Year" value={item.year} onChange={(e) => setAchievements((list) => list.map((row, i) => i === index ? { ...row, year: e.target.value } : row))} />
                        <button type="button" aria-label="Remove achievement" className="inline-flex size-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-40" onClick={() => setAchievements((list) => list.filter((_, i) => i !== index))}>
                                  <Trash2 className="size-4" />
                                </button>
                      </div>
                    ))}
                    <button type="button" className="btn inline-flex items-center gap-1 border border-default-200 text-xs" onClick={() => setAchievements((list) => [...list, { title: '', year: '' }])}><Plus className="size-3" />Add achievement</button>
                  </div>
                </details>
                <details className="group rounded-lg border border-default-200 md:col-span-2">
                  <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-medium">Other settings<ChevronDown className="size-4 transition-transform group-open:rotate-180" /></summary>
                  <div className="space-y-2 border-t border-default-200 p-4">
                    {settings.map((item, index) => (
                      <div key={index} className="grid grid-cols-[1fr_1.5fr_auto] gap-2">
                        <input className={inputClass} placeholder="Setting name" value={item.key} onChange={(e) => setSettings((list) => list.map((row, i) => i === index ? { ...row, key: e.target.value } : row))} />
                        <input className={inputClass} placeholder="Value" value={item.value} onChange={(e) => setSettings((list) => list.map((row, i) => i === index ? { ...row, value: e.target.value } : row))} />
                        <button type="button" aria-label="Remove setting" className="inline-flex size-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-40" onClick={() => setSettings((list) => list.filter((_, i) => i !== index))}>
                                  <Trash2 className="size-4" />
                                </button>
                      </div>
                    ))}
                    <button type="button" className="btn inline-flex items-center gap-1 border border-default-200 text-xs" onClick={() => setSettings((list) => [...list, { key: '', value: '' }])}><Plus className="size-3" />Add setting</button>
                  </div>
                </details>
              </div>
            </section>}

            {activeTab === 'recognitions' && <section role="tabpanel">
              <h6 className="text-sm font-semibold text-default-900">Recognitions and approvals</h6>
              <p className="mt-1 text-xs text-default-500">Add affiliations, accreditations, and approvals as a JSON array.</p>
              <textarea className={`${textareaClass} min-h-52 font-mono`} value={recognitions} onChange={(e) => setRecognitions(e.target.value)} />
              <p className="mt-1 font-mono text-xs text-default-400">{'[{"kind":"affiliation","body_name":"CBSE","body_type":"board","is_active":true,"sort_order":0}]'}</p>
            </section>}

            <div className="flex items-center justify-end gap-3 border-t border-default-200 pt-5">
              <span className="mr-auto text-xs text-default-500">Signed in as <strong>{user?.name || 'Institution user'}</strong></span>
              {canSaveProfile && (
                <button type="submit" disabled={saving} className="btn inline-flex items-center gap-2 bg-primary text-white disabled:opacity-60"><Save className="size-4" />{saving ? 'Saving...' : 'Save institute profile'}</button>
              )}
            </div>
          </div>
        </form>
      </main>
    </>
  );
};

export default SettingsProfile;
