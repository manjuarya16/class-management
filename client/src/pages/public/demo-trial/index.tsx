import {
  useCallback,
  useEffect,
  useState,
  type FormEvent,
  type InputHTMLAttributes,
  type KeyboardEvent,
} from 'react';
import SearchableSelect from '@/components/SearchableSelect';
import { Link, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { ArrowRight, Check, GraduationCap, LoaderCircle } from 'lucide-react';
import PageMeta from '@/components/PageMeta';
import { API } from '@/config';
import type { TenantLoginResponse } from '@/interfaces/tenantLoginResponse';
import { activateTrialSchema, bookDemoSchema } from '@/schemas/publicSignupSchemas';
import { useAuthStore } from '@/store';
import { getMainDomainUrl } from '@/utils/tenantUrl';

type TrialTier = {
  id: string;
  name: string;
  description: string | null;
  amount: string;
  currency: string;
  billing_interval: string;
  trial_days: number;
  features: string[];
};

type ApiResponse<T> = {
  success: boolean;
  message?: string;
  data?: T;
  token?: string;
  user?: TenantLoginResponse['user'];
  errors?: Record<string, string[]>;
};

type DemoForm = {
  contact_name: string;
  organization_name: string;
  email: string;
  phone: string;
  message: string;
};

type TrialForm = {
  institution_name: string;
  slug: string;
  institute_type: string;
  registration_no: string;
  organization_objective: string;
  email: string;
  phone: string;
  admin_name: string;
  admin_email: string;
  admin_password: string;
  pricing_tier_id: string;
};

const fieldClass =
  'mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-cyan-600 focus:ring-4 focus:ring-cyan-600/10';

const slugFromInstitutionName = (name: string) =>
  name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 100);

const getApiError = (error: unknown): { message: string; fields: Record<string, string> } => {
  if (!axios.isAxiosError<ApiResponse<unknown>>(error)) {
    return {
      message: error instanceof Error ? error.message : 'Something went wrong. Please try again.',
      fields: {},
    };
  }
  const response = error.response?.data;
  const fields: Record<string, string> = {};
  if (response?.errors) {
    for (const [field, messages] of Object.entries(response.errors)) {
      if (messages[0]) fields[field.split('.')[0]] = messages[0];
    }
  }
  return {
    message: response?.message || 'Something went wrong. Please try again.',
    fields,
  };
};

const getValidationErrors = (issues: Array<{ path: PropertyKey[]; message: string }>) => {
  const errors: Record<string, string> = {};
  for (const issue of issues) {
    const field = issue.path[0];
    if (typeof field === 'string' && !errors[field]) errors[field] = issue.message;
  }
  return errors;
};

const Field = ({
  label,
  error,
  className = fieldClass,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string }) => (
  <label className="block text-sm font-medium text-slate-700">
    {label}
    <input {...props} aria-invalid={Boolean(error)} className={className} />
    {error && <span className="mt-1 block text-xs font-normal text-rose-600">{error}</span>}
  </label>
);

const DemoTrialPage = ({ trialOnly = false }: { trialOnly?: boolean }) => {
  const navigate = useNavigate();
  const login = useAuthStore((state) => state.login);
  const [demoForm, setDemoForm] = useState<DemoForm>({
    contact_name: '',
    organization_name: '',
    email: '',
    phone: '',
    message: '',
  });
  const [trialForm, setTrialForm] = useState<TrialForm>({
    institution_name: '',
    slug: '',
    institute_type: 'school',
    registration_no: '',
    organization_objective: '',
    email: '',
    phone: '',
    admin_name: '',
    admin_email: '',
    admin_password: '',
    pricing_tier_id: '',
  });
  const [trialSlugEdited, setTrialSlugEdited] = useState(false);
  const [tiers, setTiers] = useState<TrialTier[]>([]);
  const [tiersLoading, setTiersLoading] = useState(true);
  const [tiersError, setTiersError] = useState('');
  const [activeTab, setActiveTab] = useState<'demo' | 'trial'>(trialOnly ? 'trial' : 'demo');
  const [submittingForm, setSubmittingForm] = useState<'demo' | 'trial' | null>(null);
  const [demoMessage, setDemoMessage] = useState('');
  const [demoError, setDemoError] = useState('');
  const [demoFieldErrors, setDemoFieldErrors] = useState<Record<string, string>>({});
  const [trialError, setTrialError] = useState('');
  const [trialFieldErrors, setTrialFieldErrors] = useState<Record<string, string>>({});

  const handleFormTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const nextTab =
      event.key === 'Home'
        ? 'demo'
        : event.key === 'End'
          ? 'trial'
          : activeTab === 'demo'
            ? 'trial'
            : 'demo';
    setActiveTab(nextTab);
    document.getElementById(`${nextTab}-form-tab`)?.focus();
  };

  const loadTrialTiers = useCallback(async () => {
    setTiersLoading(true);
    setTiersError('');
    try {
      const { data } = await API.get<ApiResponse<TrialTier[]>>('/public/trial-tiers');
      if (!data.success || !Array.isArray(data.data)) {
        throw new Error(data.message || 'Could not load trial plans.');
      }
      setTiers(data.data);
    } catch (loadError: unknown) {
      setTiersError(getApiError(loadError).message);
    } finally {
      setTiersLoading(false);
    }
  }, []);

  useEffect(() => {
    const mainDomainUrl = getMainDomainUrl(trialOnly ? '/start-trial' : '/book-demo');
    if (new URL(mainDomainUrl).origin !== window.location.origin) {
      window.location.replace(mainDomainUrl);
      return;
    }

    void loadTrialTiers();
  }, [loadTrialTiers, trialOnly]);

  const submitDemo = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setDemoError('');
    setDemoMessage('');
    setDemoFieldErrors({});
    const validation = bookDemoSchema.safeParse(demoForm);
    if (!validation.success) {
      setDemoFieldErrors(getValidationErrors(validation.error.issues));
      setDemoError('Please correct the highlighted fields.');
      return;
    }
    setSubmittingForm('demo');
    try {
      const { data } = await API.post<ApiResponse<{ id: string }>>('/public/demo-requests', validation.data);
      if (!data.success) throw new Error(data.message || 'Could not submit your request.');
      setDemoMessage(data.message || 'Your demo request has been received.');
      setDemoForm({ contact_name: '', organization_name: '', email: '', phone: '', message: '' });
    } catch (submitError: unknown) {
      const parsed = getApiError(submitError);
      setDemoError(parsed.message);
      setDemoFieldErrors(parsed.fields);
    } finally {
      setSubmittingForm(null);
    }
  };

  const submitTrial = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTrialError('');
    setTrialFieldErrors({});
    const validation = activateTrialSchema.safeParse(trialForm);
    if (!validation.success) {
      setTrialFieldErrors(getValidationErrors(validation.error.issues));
      setTrialError('Please correct the highlighted fields.');
      return;
    }
    setSubmittingForm('trial');
    try {
      const { data } = await API.post<ApiResponse<{
        institution_id: string;
        institution_slug: string;
        trial_days: number;
      }>>('/public/activate-trial', validation.data);
      if (!data.success || !data.token || !data.user) {
        throw new Error(data.message || 'Could not activate your trial.');
      }
      login(data.user, data.token);
      navigate('/', { replace: true });
    } catch (submitError: unknown) {
      const parsed = getApiError(submitError);
      setTrialError(parsed.message);
      setTrialFieldErrors(parsed.fields);
    } finally {
      setSubmittingForm(null);
    }
  };

  return (
    <>
      <PageMeta title={trialOnly ? 'Create a Trial Institution' : 'Book a Demo or Start a Trial'} />
      <main className="min-h-screen bg-slate-50 px-4 py-8 sm:px-6 lg:py-12">
        <div className="mx-auto max-w-6xl">
          <header className="mb-8 flex items-center justify-between">
            <Link className="flex items-center gap-3 text-slate-900" to="/auth/login">
              <span className="flex size-11 items-center justify-center rounded-xl bg-cyan-700 text-white">
                <GraduationCap aria-hidden="true" className="size-6" />
              </span>
              <span>
                <span className="block text-sm font-bold tracking-wide">CLASS MANAGEMENT</span>
                <span className="block text-xs text-slate-500">For education teams</span>
              </span>
            </Link>
            <Link className="text-sm font-semibold text-cyan-800 hover:text-cyan-950" to="/auth/login">
              Sign in
            </Link>
          </header>

          <section className="rounded-3xl bg-gradient-to-br from-cyan-800 via-blue-900 to-slate-950 p-8 text-white shadow-xl sm:p-12">
            <p className="text-xs font-bold uppercase tracking-[0.22em] text-cyan-200">Class Management</p>
            <h1 className="mt-4 max-w-3xl text-4xl font-semibold leading-tight sm:text-5xl">
              Make room for better learning.
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-7 text-cyan-100/80">
              {trialOnly
                ? 'Choose a plan, create your institution, and start its free trial.'
                : 'Book a product walkthrough or set up your institution and start a free trial.'}
            </p>
          </section>

          <div className="mt-7 w-full">
            {!trialOnly && (
              <div
                aria-label="Choose a signup form"
                className="mb-4 grid grid-cols-2 rounded-xl border border-slate-200 bg-slate-100 p-1"
                role="tablist"
              >
                <button
                  aria-controls="demo-form-panel"
                  aria-selected={activeTab === 'demo'}
                  className={`rounded-lg px-4 py-3 text-sm font-semibold transition ${
                    activeTab === 'demo'
                      ? 'bg-white text-cyan-800 shadow-sm ring-1 ring-slate-200'
                      : 'text-slate-500 hover:bg-white/70 hover:text-slate-700'
                  }`}
                  id="demo-form-tab"
                  onClick={() => setActiveTab('demo')}
                  onKeyDown={handleFormTabKeyDown}
                  role="tab"
                  tabIndex={activeTab === 'demo' ? 0 : -1}
                  type="button"
                >
                  Book a demo
                </button>
                <button
                  aria-controls="trial-form-panel"
                  aria-selected={activeTab === 'trial'}
                  className={`rounded-lg px-4 py-3 text-sm font-semibold transition ${
                    activeTab === 'trial'
                      ? 'bg-white text-cyan-800 shadow-sm ring-1 ring-slate-200'
                      : 'text-slate-500 hover:bg-white/70 hover:text-slate-700'
                  }`}
                  id="trial-form-tab"
                  onClick={() => setActiveTab('trial')}
                  onKeyDown={handleFormTabKeyDown}
                  role="tab"
                  tabIndex={activeTab === 'trial' ? 0 : -1}
                  type="button"
                >
                  Start a free trial
                </button>
              </div>
            )}

            <section
              aria-labelledby="demo-form-tab"
              className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"
              hidden={activeTab !== 'demo'}
              id="demo-form-panel"
              role="tabpanel"
              tabIndex={0}
            >
              <div className="mb-6">
                <h2 className="text-xl font-semibold text-slate-950">Book a demo</h2>
                <p className="mt-1 text-sm text-slate-500">Tell us about your institution and we&apos;ll arrange a walkthrough.</p>
              </div>
              {demoError && <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700" role="alert">{demoError}</div>}
              {demoMessage && <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800" role="status">{demoMessage}</div>}
              <form className="space-y-4" onSubmit={(event) => void submitDemo(event)}>
                <Field autoComplete="name" error={demoFieldErrors.contact_name} label="Your name" onChange={(event) => setDemoForm({ ...demoForm, contact_name: event.target.value })} required value={demoForm.contact_name} />
                <Field autoComplete="organization" error={demoFieldErrors.organization_name} label="Institution name" onChange={(event) => setDemoForm({ ...demoForm, organization_name: event.target.value })} required value={demoForm.organization_name} />
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field autoComplete="email" error={demoFieldErrors.email} label="Work email" onChange={(event) => setDemoForm({ ...demoForm, email: event.target.value })} required type="email" value={demoForm.email} />
                  <Field autoComplete="tel" error={demoFieldErrors.phone} inputMode="numeric" label="Phone (optional)" maxLength={10} onChange={(event) => setDemoForm({ ...demoForm, phone: event.target.value.replace(/\D/g, '').slice(0, 10) })} placeholder="10-digit phone number" value={demoForm.phone} />
                </div>
                <label className="block text-sm font-medium text-slate-700">
                  What would you like to manage? (optional)
                  <textarea className={`${fieldClass} min-h-24 resize-y`} maxLength={2000} onChange={(event) => setDemoForm({ ...demoForm, message: event.target.value })} value={demoForm.message} />
                  {demoFieldErrors.message && <span className="mt-1 block text-xs font-normal text-rose-600">{demoFieldErrors.message}</span>}
                </label>
                <button className="flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-700 px-4 py-3 text-sm font-semibold text-white transition hover:bg-cyan-800 disabled:cursor-not-allowed disabled:opacity-60" disabled={submittingForm !== null} type="submit">
                  {submittingForm === 'demo' ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : null}
                  {submittingForm === 'demo' ? 'Sending request…' : 'Request a demo'}
                  {submittingForm !== 'demo' && <ArrowRight aria-hidden="true" className="size-4" />}
                </button>
              </form>
            </section>

            <section
              aria-labelledby={trialOnly ? undefined : 'trial-form-tab'}
              className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"
              hidden={activeTab !== 'trial'}
              id="trial-form-panel"
              role={trialOnly ? undefined : 'tabpanel'}
              tabIndex={trialOnly ? undefined : 0}
            >
              <div className="mb-6">
                <h2 className="text-xl font-semibold text-slate-950">
                  {trialOnly ? 'Create your trial institution' : 'Start a free trial'}
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Create your institution workspace and administrator account.
                </p>
              </div>
              {trialError && <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700" role="alert">{trialError}</div>}
              <form className="space-y-4" noValidate onSubmit={(event) => void submitTrial(event)}>
                <Field
                  autoComplete="organization"
                  error={trialFieldErrors.institution_name}
                  label="Institution name"
                  onChange={(event) => {
                    const institutionName = event.target.value;
                    setTrialForm((current) => ({
                      ...current,
                      institution_name: institutionName,
                      ...(trialSlugEdited
                        ? {}
                        : { slug: slugFromInstitutionName(institutionName) }),
                    }));
                  }}
                  required
                  value={trialForm.institution_name}
                />
                <Field
                  autoComplete="off"
                  error={trialFieldErrors.slug}
                  label="Institution slug"
                  maxLength={100}
                  onChange={(event) => {
                    setTrialSlugEdited(true);
                    setTrialForm({
                      ...trialForm,
                      slug: event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''),
                    });
                  }}
                  placeholder="example-institution"
                  required
                  value={trialForm.slug}
                />
                <p className="-mt-3 text-xs text-slate-500">
                  Used in your institution URL. Use lowercase letters, numbers, and hyphens.
                </p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block text-sm font-medium text-slate-700">
                    Institution type
                    <SearchableSelect className={fieldClass} onChange={(event) => setTrialForm({ ...trialForm, institute_type: event.target.value })} value={trialForm.institute_type}>
                      {[
                        ['school', 'School'],
                        ['college', 'College'],
                        ['university', 'University'],
                        ['coaching', 'Coaching'],
                        ['tuition', 'Tuition'],
                        ['training', 'Training'],
                        ['hobby', 'Hobby'],
                        ['skill', 'Skill'],
                        ['other', 'Other'],
                      ].map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </SearchableSelect>
                  </label>
                  <Field autoComplete="tel" error={trialFieldErrors.phone} inputMode="numeric" label="Phone (optional)" maxLength={10} onChange={(event) => setTrialForm({ ...trialForm, phone: event.target.value.replace(/\D/g, '').slice(0, 10) })} placeholder="10-digit phone number" value={trialForm.phone} />
                </div>
                <Field autoComplete="off" error={trialFieldErrors.registration_no} label="Registration number" maxLength={100} onChange={(event) => setTrialForm({ ...trialForm, registration_no: event.target.value })} required value={trialForm.registration_no} />
                <Field autoComplete="email" error={trialFieldErrors.email} label="Institution email" onChange={(event) => setTrialForm({ ...trialForm, email: event.target.value })} required type="email" value={trialForm.email} />
                <label className="block text-sm font-medium text-slate-700">
                  Mission or primary objective (optional)
                  <textarea className={`${fieldClass} min-h-24 resize-y`} maxLength={3000} onChange={(event) => setTrialForm({ ...trialForm, organization_objective: event.target.value })} value={trialForm.organization_objective} />
                  {trialFieldErrors.organization_objective && <span className="mt-1 block text-xs font-normal text-rose-600">{trialFieldErrors.organization_objective}</span>}
                </label>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field autoComplete="name" error={trialFieldErrors.admin_name} label="Administrator name" onChange={(event) => setTrialForm({ ...trialForm, admin_name: event.target.value })} required value={trialForm.admin_name} />
                  <Field autoComplete="username" error={trialFieldErrors.admin_email} label="Administrator email" onChange={(event) => setTrialForm({ ...trialForm, admin_email: event.target.value })} required type="email" value={trialForm.admin_email} />
                </div>
                <Field autoComplete="new-password" error={trialFieldErrors.admin_password} label="Create password" maxLength={72} onChange={(event) => setTrialForm({ ...trialForm, admin_password: event.target.value })} required type="password" value={trialForm.admin_password} />
                <p className="-mt-2 text-xs text-slate-500">8–72 characters with uppercase and lowercase letters, a number, and a special character. No spaces.</p>

                <fieldset>
                  <legend className="text-base font-semibold text-slate-900">
                    Choose a trial plan
                  </legend>
                  <p className="mb-3 mt-1 text-sm text-slate-500">
                    Compare plans and select the one that best fits your institution.
                  </p>
                  {tiersLoading ? (
                    <p className="flex items-center gap-2 text-sm text-slate-500">
                      <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
                      Loading trial plans…
                    </p>
                  ) : tiersError ? (
                    <div className="flex flex-wrap items-center gap-3">
                      <p className="text-sm text-rose-600" role="alert">{tiersError}</p>
                      <button
                        className="text-sm font-semibold text-cyan-800 underline hover:text-cyan-950"
                        onClick={() => void loadTrialTiers()}
                        type="button"
                      >
                        Try again
                      </button>
                    </div>
                  ) : tiers.length === 0 ? (
                    <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">There are no trial plans available right now.</p>
                  ) : (
                    <div className="grid gap-4 md:grid-cols-2">
                      {tiers.map((tier) => {
                        const selected = trialForm.pricing_tier_id === tier.id;
                        const features = Array.isArray(tier.features) ? tier.features : [];
                        return (
                          <label
                            className={`flex h-full cursor-pointer flex-col rounded-2xl border p-5 transition focus-within:ring-2 focus-within:ring-cyan-600/20 ${
                              selected
                                ? 'border-cyan-700 bg-cyan-50/60 shadow-md shadow-cyan-900/5 ring-2 ring-cyan-600/15'
                                : 'border-slate-200 bg-white hover:border-cyan-300 hover:shadow-md'
                            }`}
                            key={tier.id}
                          >
                            <input
                              aria-label={`Choose the ${tier.name} plan`}
                              checked={selected}
                              className="sr-only"
                              name="pricing_tier_id"
                              onChange={() =>
                                setTrialForm({ ...trialForm, pricing_tier_id: tier.id })
                              }
                              type="radio"
                              value={tier.id}
                            />
                            <span className="flex items-start justify-between gap-3">
                              <span>
                                <span className="block text-lg font-semibold text-slate-950">
                                  {tier.name}
                                </span>
                                <span className="mt-1 inline-flex rounded-full bg-cyan-100 px-2.5 py-1 text-xs font-semibold text-cyan-800">
                                  {tier.trial_days} day{tier.trial_days === 1 ? '' : 's'} free
                                </span>
                              </span>
                              <span
                                className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${
                                  selected
                                    ? 'bg-cyan-700 text-white'
                                    : 'bg-slate-100 text-slate-500'
                                }`}
                              >
                                {selected && <Check aria-hidden="true" className="size-3.5" />}
                                {selected ? 'Selected' : 'Select plan'}
                              </span>
                            </span>

                            <span className="mt-5 block">
                              <span className="text-2xl font-bold tracking-tight text-slate-950">
                                {tier.currency} {Number(tier.amount).toLocaleString()}
                              </span>
                              <span className="ml-1 text-sm text-slate-500">
                                / {tier.billing_interval.replace('_', ' ')}
                              </span>
                            </span>
                            <span className="mt-1 text-xs text-slate-500">
                              Plan price after the free trial
                            </span>

                            {tier.description && (
                              <span className="mt-3 text-sm leading-6 text-slate-600">
                                {tier.description}
                              </span>
                            )}

                            {features.length > 0 && (
                              <span className="mt-5 border-t border-slate-200 pt-4">
                                <span className="mb-2 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                                  Included features
                                </span>
                                <span className="space-y-2">
                                  {features.map((feature, index) => (
                                    <span
                                      className="flex items-start gap-2 text-sm text-slate-700"
                                      key={`${tier.id}-${index}`}
                                    >
                                      <Check
                                        aria-hidden="true"
                                        className="mt-0.5 size-4 shrink-0 text-cyan-700"
                                      />
                                      <span>{feature}</span>
                                    </span>
                                  ))}
                                </span>
                              </span>
                            )}
                          </label>
                        );
                      })}
                    </div>
                  )}
                  {trialFieldErrors.pricing_tier_id && <span className="mt-1 block text-xs text-rose-600">{trialFieldErrors.pricing_tier_id}</span>}
                  {!tiersLoading && tiers.length > 0 && (
                    <p className="mt-3 text-xs leading-5 text-slate-500">
                      No payment is collected during signup. Billing is handled separately after
                      the trial.
                    </p>
                  )}
                </fieldset>
                <button className="flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-700 px-4 py-3 text-sm font-semibold text-white transition hover:bg-cyan-800 disabled:cursor-not-allowed disabled:opacity-60" disabled={submittingForm !== null || tiersLoading || tiers.length === 0 || Boolean(tiersError)} type="submit">
                  {submittingForm === 'trial' ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : null}
                  {submittingForm === 'trial'
                    ? 'Creating trial institution…'
                    : trialOnly
                      ? 'Create trial institution'
                      : 'Activate free trial'}
                  {submittingForm !== 'trial' && <ArrowRight aria-hidden="true" className="size-4" />}
                </button>
              </form>
            </section>
          </div>
          <footer className="py-5 text-center text-xs text-slate-400">Class Management · Get started</footer>
        </div>
      </main>
    </>
  );
};

export default DemoTrialPage;
