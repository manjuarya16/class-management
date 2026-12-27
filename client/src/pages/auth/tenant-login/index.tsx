import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowRight, Building2, Eye, EyeOff, GraduationCap, LockKeyhole, Mail, ShieldCheck } from 'lucide-react';
import axios from 'axios';
import authBackground from '@/assets/images/auth-bg.jpg';
import PageMeta from '@/components/PageMeta';
import type { TenantLoginResponse } from '@/interfaces/tenantLoginResponse';
import { API } from '@/config';
import { tenantLoginSchema } from '@/schemas/authSchemas';
import { useAuthStore } from '@/store';
import { getMainDomainUrl } from '@/utils/tenantUrl';
import { applyInstitutionBranding } from '@/store/organizationStore';

type PublicInstitutionBranding = {
  slug: string;
  name: string;
  logo_url: string | null;
  branding_name: string;
  favicon_url: string | null;
};

const getInitialTenantSlug = (): string => {
  const querySlug = new URLSearchParams(window.location.search).get('slug');
  if (querySlug) return querySlug.trim().toLowerCase();

  const hostname = window.location.hostname.toLowerCase();
  if (hostname === 'localhost' || hostname === '127.0.0.1') return 'demo-classroom-institute';
  if (hostname.endsWith('.localhost')) return hostname.slice(0, -'.localhost'.length);
  const parts = hostname.split('.');
  return parts.length > 2 ? parts[0] : 'demo-classroom-institute';
};

type TenantSupportRequest =
  | { origin: string; nonce: string }
  | { error: string };

const readTenantSupportRequest = (): TenantSupportRequest | null => {
  const params = new URLSearchParams(window.location.search);
  const origin = params.get('support_origin');
  const nonce = params.get('support_nonce');
  if (!origin && !nonce) return null;
  if (!origin || !nonce || nonce.length > 128) {
    return { error: 'The tenant access request is invalid or incomplete.' };
  }

  try {
    const parsedOrigin = new URL(origin);
    if (
      parsedOrigin.origin !== origin ||
      (parsedOrigin.protocol !== 'http:' && parsedOrigin.protocol !== 'https:')
    ) {
      return { error: 'The tenant access request has an invalid origin.' };
    }
    return { origin, nonce };
  } catch {
    return { error: 'The tenant access request has an invalid origin.' };
  }
};

const TenantLogin = () => {
  const navigate = useNavigate();
  const { roleParam } = useParams<{ roleParam?: string }>();
  const roleTitle = roleParam && roleParam !== 'role' && roleParam !== 'auth'
    ? roleParam.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
    : null;
  const login = useAuthStore((state) => state.login);
  const isSessionExpired = new URLSearchParams(window.location.search).get('expired') === 'true';
  const [supportRequest] = useState(readTenantSupportRequest);
  const [supportLoginLoading, setSupportLoginLoading] = useState(Boolean(supportRequest));
  const [slug, setSlug] = useState(getInitialTenantSlug);
  const [institutionBranding, setInstitutionBranding] = useState<PublicInstitutionBranding | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const autoLoginStarted = useRef(false);
  const hostname = window.location.hostname.toLowerCase();
  const querySlug = new URLSearchParams(window.location.search).get('slug');
  const hasTenantHostname =
    hostname.endsWith('.localhost') ||
    (hostname !== 'localhost' && hostname !== '127.0.0.1' && hostname.split('.').length > 2);
  const showSlugField = !querySlug && !hasTenantHostname;
  const localDemoAutoLogin =
    import.meta.env.DEV &&
    (hostname === 'localhost' || hostname === '127.0.0.1' || hostname.endsWith('.localhost')) &&
    slug === 'sample-learning-institute';

  useEffect(() => {
    let active = true;
    const requestedSlug = slug.trim().toLowerCase();
    setInstitutionBranding(null);
    if (!requestedSlug) return () => { active = false; };

    const timeoutId = window.setTimeout(() => {
      void API.get<{ success: boolean; data?: PublicInstitutionBranding }>(
        `/public/institution/${encodeURIComponent(requestedSlug)}/branding`
      ).then(({ data }) => {
        if (!active || !data.success || !data.data || data.data.slug.toLowerCase() !== requestedSlug) return;
        setInstitutionBranding(data.data);
        applyInstitutionBranding({
          ...data.data,
          institute_name: data.data.name,
          institute_slug: data.data.slug,
        }, true);
      }).catch(() => {
        if (active) setInstitutionBranding(null);
      });
    }, 250);

    return () => {
      active = false;
      window.clearTimeout(timeoutId);
    };
  }, [slug]);

  const submitCredentials = useCallback(
    async (username: string, submittedPassword: string) => {
      setError(null);
      setFieldErrors({});

      const validation = tenantLoginSchema.validate(
        { username, password: submittedPassword, slug },
        { abortEarly: false, convert: true }
      );
      if (validation.error) {
        const nextErrors: Record<string, string> = {};
        for (const detail of validation.error.details) {
          const field = detail.path[0];
          if (typeof field === 'string' && !nextErrors[field]) nextErrors[field] = detail.message;
        }
        setFieldErrors(nextErrors);
        setError('Please correct the highlighted fields.');
        return;
      }

      setLoading(true);
      try {
        const { data } = await API.post<TenantLoginResponse>('/auth/login', validation.value);
        if (!data.success || !data.token || !data.user) {
          throw new Error(data.message || 'Login failed. Please check your credentials.');
        }

        const roleLower = String((data.user as { role_name?: string }).role_name || '').toLowerCase();
        const isTeacherOnly =
          (roleLower.includes('teacher') || roleLower.includes('faculty') || roleLower.includes('lecturer')) &&
          !roleLower.includes('admin');
        if (isTeacherOnly) {
          localStorage.setItem('teacherPortalMode', 'true');
        } else {
          localStorage.removeItem('teacherPortalMode');
        }
        login(data.user, data.token);
        navigate(isTeacherOnly ? '/teacher/dashboard' : '/', { replace: true });
      } catch (loginError: unknown) {
        const message = axios.isAxiosError<{ message?: string }>(loginError)
          ? loginError.response?.data?.message || 'Unable to sign in. Check your credentials and try again.'
          : loginError instanceof Error
            ? loginError.message
            : 'Unable to sign in. Please try again.';
        setError(message);
      } finally {
        setLoading(false);
      }
    },
    [login, navigate, slug]
  );

  useEffect(() => {
    if (!supportRequest) return;
    const clearSupportParameters = () => {
      const currentUrl = new URL(window.location.href);
      currentUrl.searchParams.delete('support_origin');
      currentUrl.searchParams.delete('support_nonce');
      window.history.replaceState(null, '', `${currentUrl.pathname}${currentUrl.search}`);
    };

    if ('error' in supportRequest) {
      clearSupportParameters();
      setError(supportRequest.error);
      setSupportLoginLoading(false);
      return;
    }

    const opener = window.opener;
    if (!opener) {
      clearSupportParameters();
      setError('The Super Admin window is unavailable. Reopen Tenant login from the dashboard.');
      setSupportLoginLoading(false);
      return;
    }

    let completed = false;
    const handleSupportSession = (event: MessageEvent<unknown>) => {
      if (event.source !== opener || event.origin !== supportRequest.origin) return;
      if (typeof event.data !== 'object' || event.data === null) return;
      const message = event.data as {
        type?: unknown;
        nonce?: unknown;
        token?: unknown;
        user?: unknown;
      };
      if (
        message.type !== 'tenant-support-session' ||
        message.nonce !== supportRequest.nonce ||
        typeof message.token !== 'string' ||
        typeof message.user !== 'object' ||
        message.user === null
      ) {
        return;
      }

      const user = message.user as TenantLoginResponse['user'];
      if (!user?.id || !user.institute_id || !user.institute_slug) return;
      completed = true;
      window.removeEventListener('message', handleSupportSession);
      window.clearTimeout(timeoutId);
      clearSupportParameters();
      try {
        login(user, message.token);
        window.opener = null;
        setSupportLoginLoading(false);
        navigate('/', { replace: true });
      } catch {
        setError('The tenant session could not be saved in this browser. Please allow site storage and try again.');
        setSupportLoginLoading(false);
      }
    };
    const timeoutId = window.setTimeout(() => {
      if (completed) return;
      window.removeEventListener('message', handleSupportSession);
      clearSupportParameters();
      setError('Tenant sign-in timed out. Return to the Super Admin dashboard and try again.');
      setSupportLoginLoading(false);
    }, 15000);

    window.addEventListener('message', handleSupportSession);
    opener.postMessage(
      { type: 'tenant-support-ready', nonce: supportRequest.nonce },
      supportRequest.origin
    );
    return () => {
      window.clearTimeout(timeoutId);
      window.removeEventListener('message', handleSupportSession);
    };
  }, [login, navigate, supportRequest]);

  useEffect(() => {
    if (!localDemoAutoLogin || supportRequest || autoLoginStarted.current) return;
    autoLoginStarted.current = true;

    const demoEmail = import.meta.env.VITE_DEMO_TENANT_EMAIL;
    const demoPassword = import.meta.env.VITE_DEMO_TENANT_PASSWORD;
    if (!demoEmail || !demoPassword) {
      setError('Local demo auto-login is not configured. Enter your institution credentials.');
      return;
    }

    setEmail(demoEmail);
    setPassword(demoPassword);
    void submitCredentials(demoEmail, demoPassword);
  }, [localDemoAutoLogin, submitCredentials, supportRequest]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await submitCredentials(email, password);
  };

  if (supportLoginLoading) {
    return (
      <>
        <PageMeta title={`${roleTitle ? `${roleTitle} - ` : ''}${institutionBranding?.branding_name || 'Institution'} Login`} />
        <main className="flex min-h-screen items-center justify-center bg-blue-50 px-4 text-slate-700">
          <p className="rounded-2xl border border-white bg-white/90 px-6 py-4 shadow-lg" role="status">
            Opening institution workspace…
          </p>
        </main>
      </>
    );
  }

  return (
    <>
      <PageMeta title={`${roleTitle ? `${roleTitle} - ` : ''}${institutionBranding?.branding_name || 'Institution'} Login`} />
      <main
        className="relative min-h-screen overflow-hidden bg-[#eff6ff] bg-cover bg-center px-4 py-6 sm:px-6 lg:py-8"
        style={{
          backgroundImage: `linear-gradient(115deg, rgba(239, 246, 255, 0.58), rgba(248, 250, 252, 0.72) 52%, rgba(219, 234, 254, 0.58)), url(${authBackground})`,
        }}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-36 -top-44 size-[34rem] rounded-full bg-sky-200/50 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-48 right-[-8rem] size-[38rem] rounded-full bg-blue-200/50 blur-3xl"
        />
        <div className="relative mx-auto grid min-h-[calc(100vh-3rem)] w-full max-w-[1440px] items-center gap-8 lg:min-h-[calc(100vh-4rem)] lg:grid-cols-[1fr_0.95fr] lg:gap-12 xl:gap-20">
          <section className="relative flex min-h-[260px] flex-col justify-between px-2 py-4 sm:px-6 lg:min-h-[680px] lg:px-10 lg:py-10">
            <div className="flex items-center gap-3">
              {institutionBranding?.logo_url ? (
                <img
                  src={institutionBranding.logo_url}
                  alt={`${institutionBranding.branding_name || institutionBranding.name} logo`}
                  className="size-12 rounded-xl bg-white object-contain p-1 shadow-sm"
                />
              ) : (
                <span className="flex size-12 items-center justify-center rounded-xl bg-blue-600 text-white shadow-md shadow-blue-900/10">
                  <GraduationCap aria-hidden="true" className="size-7" />
                </span>
              )}
              <div>
                <p className="text-sm font-bold tracking-wide text-[#102956] sm:text-base">
                  {institutionBranding?.branding_name || 'CLASS MANAGEMENT'}
                </p>
                <p className="text-xs text-slate-600">
                  {institutionBranding?.name || 'Institution workspace'}
                </p>
              </div>
            </div>
            <div className="relative z-10 my-8 max-w-xl lg:my-0 lg:pb-28">
              <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-blue-100 bg-white/70 px-3.5 py-2 text-[11px] font-bold uppercase tracking-[0.2em] text-blue-700 shadow-sm backdrop-blur sm:text-xs">
                <span aria-hidden="true" className="size-1.5 rounded-full bg-blue-600" />
                Institution workspace
              </p>
              <h1 className="text-4xl font-extrabold leading-tight tracking-[-0.04em] text-[#102956] sm:text-5xl lg:text-6xl">
                Welcome <span className="text-blue-600">Back!</span>
              </h1>
              <p className="mt-5 max-w-lg text-base leading-7 text-slate-600 sm:text-lg sm:leading-8">
                Sign in to access your institution dashboard and manage your platform.
              </p>
              <div className="mt-8 hidden items-center gap-3 rounded-2xl border border-white/80 bg-white/70 px-4 py-3 text-sm text-slate-600 shadow-sm backdrop-blur-sm lg:inline-flex xl:hidden">
                <Building2 aria-hidden="true" className="size-5 text-blue-600" />
                <span>Everything your institution needs, in one secure workspace.</span>
              </div>
              <div className="mt-8 hidden max-w-2xl grid-cols-3 gap-3 xl:grid">
                <div className="group rounded-2xl border border-white/90 bg-white/65 p-4 shadow-sm backdrop-blur transition duration-200 hover:-translate-y-1 hover:bg-white hover:shadow-lg">
                  <span className="mb-3 flex size-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600 transition group-hover:bg-blue-600 group-hover:text-white">
                    <Building2 aria-hidden="true" className="size-5" />
                  </span>
                  <p className="text-xs font-bold text-[#102956]">One campus</p>
                  <p className="mt-1 text-[11px] leading-4 text-slate-500">Your institution, connected.</p>
                </div>
                <div className="group rounded-2xl border border-white/90 bg-white/65 p-4 shadow-sm backdrop-blur transition duration-200 hover:-translate-y-1 hover:bg-white hover:shadow-lg">
                  <span className="mb-3 flex size-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 transition group-hover:bg-indigo-600 group-hover:text-white">
                    <GraduationCap aria-hidden="true" className="size-5" />
                  </span>
                  <p className="text-xs font-bold text-[#102956]">Academic tools</p>
                  <p className="mt-1 text-[11px] leading-4 text-slate-500">Everything in one place.</p>
                </div>
                <div className="group rounded-2xl border border-white/90 bg-white/65 p-4 shadow-sm backdrop-blur transition duration-200 hover:-translate-y-1 hover:bg-white hover:shadow-lg">
                  <span className="mb-3 flex size-10 items-center justify-center rounded-xl bg-sky-50 text-sky-600 transition group-hover:bg-sky-600 group-hover:text-white">
                    <ShieldCheck aria-hidden="true" className="size-5" />
                  </span>
                  <p className="text-xs font-bold text-[#102956]">Secure access</p>
                  <p className="mt-1 text-[11px] leading-4 text-slate-500">Made for your staff.</p>
                </div>
              </div>
            </div>
            <p className="hidden text-xs font-medium text-slate-500 lg:block">
              Secure access for institution administrators and staff
            </p>
          </section>

          <section className="relative z-10 mx-auto w-full max-w-[560px] overflow-hidden rounded-[28px] border border-white/90 bg-white/95 p-6 shadow-[0_28px_80px_rgba(30,64,175,0.18)] ring-1 ring-blue-950/5 backdrop-blur-sm sm:p-9 lg:p-10">
            <div
              aria-hidden="true"
              className="absolute inset-x-10 top-0 h-1 rounded-b-full bg-gradient-to-r from-sky-400 via-blue-600 to-indigo-500"
            />
            <div className="mx-auto max-w-md">
              <div className="mb-7 text-center">
                <div className="mb-4 flex items-center justify-center gap-4">
                  <span className="h-px flex-1 bg-gradient-to-r from-transparent to-blue-200" />
                  <span className="flex size-14 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-500 to-blue-700 text-white shadow-lg shadow-blue-600/20">
                    <GraduationCap aria-hidden="true" className="size-7" />
                  </span>
                  <span className="h-px flex-1 bg-gradient-to-l from-transparent to-blue-200" />
                </div>
                <h2 className="text-2xl font-bold tracking-tight text-[#102956] sm:text-3xl">
                  {roleTitle ? `${roleTitle} Login` : 'Staff / Role Login'}
                </h2>
                <p className="mt-2 text-sm text-slate-600">
                  {roleTitle
                    ? `Sign in to your ${roleTitle.toLowerCase()} workspace and assigned modules`
                    : 'Access your institution account'}
                </p>
              </div>

              {isSessionExpired && !error && (
                <div
                  className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
                  role="alert"
                >
                  <p className="font-semibold">Session Expired</p>
                  <p className="mt-0.5 text-xs text-amber-700">Your login session has timed out. Please sign in again to continue.</p>
                </div>
              )}

              {error && (
                <div
                  className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
                  role="alert"
                >
                  {error}
                </div>
              )}

              <form className="space-y-5" onSubmit={handleSubmit}>
                {showSlugField && (
                  <div>
                    <label className="mb-2 block text-sm font-semibold text-[#142d61]" htmlFor="tenant-slug">
                      Institution slug
                    </label>
                    <input
                      autoComplete="organization"
                      aria-describedby={fieldErrors.slug ? 'tenant-slug-error' : undefined}
                      aria-invalid={Boolean(fieldErrors.slug)}
                      autoFocus
                      className={`w-full rounded-xl border bg-white px-4 py-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 ${
                        fieldErrors.slug ? 'border-red-400' : 'border-slate-200'
                      }`}
                      id="tenant-slug"
                      onChange={(event) => setSlug(event.target.value)}
                      placeholder="sample-learning-institute"
                      required
                      value={slug}
                    />
                    {fieldErrors.slug && (
                      <p className="mt-1 text-xs text-red-600" id="tenant-slug-error">
                        {fieldErrors.slug}
                      </p>
                    )}
                  </div>
                )}

                <div>
                  <label className="mb-2 block text-sm font-semibold text-[#142d61]" htmlFor="tenant-email">
                    Email address
                  </label>
                  <span className="relative block">
                    <Mail aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-slate-500" />
                    <input
                      autoComplete="username"
                      aria-describedby={fieldErrors.username ? 'tenant-email-error' : undefined}
                      aria-invalid={Boolean(fieldErrors.username)}
                      autoFocus={!showSlugField}
                      className={`w-full rounded-xl border bg-white py-3.5 pl-12 pr-4 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 ${
                        fieldErrors.username ? 'border-red-400' : 'border-slate-200'
                      }`}
                      id="tenant-email"
                      onChange={(event) => setEmail(event.target.value)}
                      placeholder="Enter your email address"
                      required
                      type="email"
                      value={email}
                    />
                  </span>
                  {fieldErrors.username && (
                    <p className="mt-1 text-xs text-red-600" id="tenant-email-error">
                      {fieldErrors.username}
                    </p>
                  )}
                </div>

                <div>
                  <label className="mb-2 block text-sm font-semibold text-[#142d61]" htmlFor="tenant-password">
                    Password
                  </label>
                  <span className="relative block">
                    <LockKeyhole aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-slate-500" />
                    <input
                      autoComplete="current-password"
                      aria-describedby={fieldErrors.password ? 'tenant-password-error' : undefined}
                      aria-invalid={Boolean(fieldErrors.password)}
                      className={`w-full rounded-xl border bg-white py-3.5 pl-12 pr-12 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 ${
                        fieldErrors.password ? 'border-red-400' : 'border-slate-200'
                      }`}
                      id="tenant-password"
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder="Enter your password"
                      required
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                    />
                    <button
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute inset-y-0 right-0 flex items-center px-4 text-slate-400 hover:text-slate-600"
                      onClick={() => setShowPassword((visible) => !visible)}
                      type="button"
                    >
                      {showPassword ? (
                        <EyeOff aria-hidden="true" className="size-4" />
                      ) : (
                        <Eye aria-hidden="true" className="size-4" />
                      )}
                    </button>
                  </span>
                  {fieldErrors.password && (
                    <p className="mt-1 text-xs text-red-600" id="tenant-password-error">
                      {fieldErrors.password}
                    </p>
                  )}
                </div>

                <button
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-500 to-blue-700 px-4 py-3.5 text-sm font-semibold text-white shadow-md shadow-blue-600/20 transition hover:from-blue-600 hover:to-blue-800 focus:outline-none focus:ring-4 focus:ring-blue-500/25 disabled:cursor-not-allowed disabled:opacity-60"
                  disabled={loading}
                  type="submit"
                >
                  {loading ? 'Signing in…' : 'Sign In'}
                  {!loading && <ArrowRight aria-hidden="true" className="size-4" />}
                </button>
              </form>

              <div className="mt-6 flex items-center justify-center gap-2 border-t border-slate-100 pt-5 text-sm text-slate-500">
                <ShieldCheck aria-hidden="true" className="size-4 text-blue-600" />
                Secure access to your institution
              </div>

              <p className="mt-3 text-center text-xs text-slate-500">
                New institution?{' '}
                <a className="font-semibold text-blue-700 hover:text-blue-800" href={getMainDomainUrl('/book-demo')}>
                  Book a demo or start a free trial
                </a>
              </p>
            </div>
          </section>
        </div>
      </main>
    </>
  );
};

export default TenantLogin;
