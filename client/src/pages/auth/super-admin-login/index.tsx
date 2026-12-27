import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  ChartColumnIncreasing,
  Check,
  Cloud,
  CreditCard,
  Eye,
  EyeOff,
  GraduationCap,
  Headphones,
  Mail,
  Rocket,
  ShieldCheck,
  Users,
} from 'lucide-react';
import axios from 'axios';
import { superAdminLoginSchema } from '@/schemas/authSchemas';
import PageMeta from '@/components/PageMeta';
import type { SuperAdminLoginResponse } from '@/interfaces/superAdminLoginResponse';
import superAdminApi from '@/services/superAdminApi';

const platformFeatures = [
  { label: 'Institution Management', icon: Building2 },
  { label: 'User Management', icon: Users },
  { label: 'Analytics & Reports', icon: ChartColumnIncreasing },
  { label: 'Subscription & Billing', icon: CreditCard },
  { label: 'Security & Audit Logs', icon: ShieldCheck },
];

const chartBarHeights = [
  'h-5',
  'h-8',
  'h-6',
  'h-10',
  'h-8',
  'h-12',
  'h-9',
  'h-14',
  'h-11',
  'h-16',
  'h-13',
  'h-20',
];

const Index = () => {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setFieldErrors({});

    const validation = superAdminLoginSchema.safeParse({ email, password });
    if (!validation.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of validation.error.issues) {
        const field = issue.path[0];
        if (typeof field === 'string' && !nextErrors[field]) nextErrors[field] = issue.message;
      }
      setFieldErrors(nextErrors);
      setError('Please correct the highlighted fields.');
      return;
    }

    setLoading(true);

    try {
      const { data } = await superAdminApi.post<SuperAdminLoginResponse>(
        '/admin/login',
        validation.data
      );

      if (!data.success || !data.token) {
        throw new Error(data.message || 'Login failed. Please check your credentials.');
      }

      sessionStorage.setItem('super_admin_session', data.token);
      if (data.user) {
        sessionStorage.setItem('super_admin_user', JSON.stringify(data.user));
      }
      navigate('/super-admin', { replace: true });
    } catch (loginError: unknown) {
      const message = axios.isAxiosError<{ message?: string }>(loginError)
        ? loginError.response?.data?.message ||
          (!loginError.response && loginError.request
            ? 'Unable to connect to server. Please ensure the backend server is running.'
            : 'Unable to sign in. Check your credentials and try again.')
        : loginError instanceof Error
          ? loginError.message
          : 'Unable to sign in. Please try again.';
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <PageMeta title="Super Admin Login" />
      <main className="relative min-h-screen overflow-hidden bg-[#e8f3ff] px-4 py-6 sm:px-6 lg:h-screen lg:overflow-hidden lg:py-0">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-28 -top-40 size-[36rem] rounded-full bg-blue-200/60 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-56 -right-28 size-[42rem] rounded-full bg-sky-200/70 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 hidden w-[56%] bg-gradient-to-br from-white/25 via-blue-100/20 to-blue-200/40 lg:block"
        />

        <div className="relative mx-auto grid min-h-[calc(100vh-3rem)] w-full max-w-[1440px] items-center gap-8 lg:min-h-screen lg:grid-cols-[minmax(420px,0.82fr)_minmax(0,1.18fr)] lg:gap-10 xl:gap-14">
          <section className="relative z-10 rounded-[28px] border border-white/80 bg-white/95 p-6 shadow-[0_24px_70px_rgba(30,64,175,0.16)] sm:p-9 lg:p-10">
            <div className="mb-7 flex items-center gap-4">
              <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-blue-50 text-primary">
                <GraduationCap aria-hidden="true" className="size-8" />
              </span>
              <span className="h-12 w-px bg-blue-200" />
              <div>
                <p className="text-base font-bold tracking-tight text-primary sm:text-lg">
                  Institution Management SaaS
                </p>
                <p className="mt-0.5 text-sm font-medium text-slate-500">Super Admin Portal</p>
              </div>
            </div>

            <h1 className="text-3xl font-bold tracking-tight text-[#102b63] sm:text-4xl">
              Welcome <span className="text-primary">Back!</span>
            </h1>
            <p className="mt-3 max-w-md text-sm leading-6 text-slate-600">
              Sign in to manage, monitor, and grow your institution management platform.
            </p>

            {error && (
              <div
                className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
                role="alert"
              >
                {error}
              </div>
            )}

            <form className="mt-7 space-y-5" onSubmit={handleSubmit}>
              <label className="block text-sm font-semibold text-[#142d61]" htmlFor="email">
                Email address
                <span className="relative mt-2 block">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                  <input
                    autoComplete="username"
                    className={`w-full rounded-xl border bg-white py-3 pl-10 pr-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-primary focus:ring-4 focus:ring-primary/10 ${
                      fieldErrors.email ? 'border-red-400' : 'border-slate-200'
                    }`}
                    id="email"
                    name="email"
                    onChange={event => setEmail(event.target.value)}
                    placeholder="Enter your admin email address"
                    required
                    type="email"
                    value={email}
                    aria-invalid={Boolean(fieldErrors.email)}
                    aria-describedby={fieldErrors.email ? 'email-error' : undefined}
                  />
                </span>
                {fieldErrors.email && (
                  <span className="mt-1 block text-xs font-normal text-red-600" id="email-error">
                    {fieldErrors.email}
                  </span>
                )}
              </label>

              <label className="block text-sm font-semibold text-[#142d61]" htmlFor="password">
                Password
                <span className="relative mt-2 block">
                  <input
                    autoComplete="current-password"
                    className={`w-full rounded-xl border bg-white py-3 pl-3.5 pr-11 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-primary focus:ring-4 focus:ring-primary/10 ${
                      fieldErrors.password ? 'border-red-400' : 'border-slate-200'
                    }`}
                    id="password"
                    name="password"
                    onChange={event => setPassword(event.target.value)}
                    placeholder="Enter your password"
                    required
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    aria-invalid={Boolean(fieldErrors.password)}
                    aria-describedby={fieldErrors.password ? 'password-error' : undefined}
                  />
                  <button
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-0 flex items-center px-3.5 text-slate-400 transition hover:text-slate-700"
                    onClick={() => setShowPassword(visible => !visible)}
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
                  <span className="mt-1 block text-xs font-normal text-red-600" id="password-error">
                    {fieldErrors.password}
                  </span>
                )}
              </label>

              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="inline-flex items-center gap-2">
                  <ShieldCheck aria-hidden="true" className="size-4 text-primary" />
                  Secure platform access
                </span>
                <span>Authorized admins only</span>
              </div>

              <button
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-500 to-blue-700 px-4 py-3.5 text-sm font-bold text-white shadow-lg shadow-blue-600/20 transition hover:from-blue-600 hover:to-blue-800 focus:outline-none focus:ring-4 focus:ring-primary/25 disabled:cursor-not-allowed disabled:opacity-60"
                disabled={loading}
                type="submit"
              >
                <ShieldCheck aria-hidden="true" className="size-5" />
                {loading ? 'Signing in…' : 'Secure Sign In'}
                {!loading && <ArrowRight aria-hidden="true" className="size-4" />}
              </button>
            </form>

            <div className="mt-6 flex items-start gap-3 rounded-xl bg-blue-50 px-4 py-3">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-white">
                <Check aria-hidden="true" className="size-4" />
              </span>
              <span>
                <span className="block text-xs font-semibold text-[#142d61]">
                  Authorized Access Only
                </span>
                <span className="mt-0.5 block text-[11px] leading-4 text-slate-500">
                  Your administrator session is protected for this browser.
                </span>
              </span>
            </div>
          </section>

          <section className="relative z-10 hidden min-w-0 py-8 lg:block">
            <header className="text-center">
              <h2 className="text-3xl font-bold tracking-tight text-[#102b63] xl:text-4xl">
                Manage Your Educational Ecosystem
              </h2>
              <p className="mt-2 text-lg font-medium text-slate-600">
                Powering Institutions. Enabling Education.
              </p>
              <span className="mx-auto mt-4 block h-1 w-14 rounded-full bg-primary" />
            </header>

            <div className="mt-5 grid grid-cols-5 gap-2 xl:gap-4">
              {platformFeatures.map(({ label, icon: Icon }) => (
                <div className="text-center" key={label}>
                  <span className="mx-auto flex size-14 items-center justify-center rounded-full border border-white bg-white/80 text-primary shadow-md shadow-blue-900/10 xl:size-16">
                    <Icon aria-hidden="true" className="size-6 xl:size-7" />
                  </span>
                  <p className="mx-auto mt-2 max-w-24 text-xs font-semibold leading-4 text-[#15346f]">
                    {label}
                  </p>
                </div>
              ))}
            </div>

            <div className="relative mx-auto mt-6 max-w-[720px]">
              <div className="absolute -right-3 top-8 z-20 flex size-16 items-center justify-center rounded-2xl border border-white bg-white/90 text-primary shadow-xl shadow-blue-900/15 xl:-right-5 xl:size-[76px]">
                <ShieldCheck aria-hidden="true" className="size-9 xl:size-10" />
              </div>
              <div className="overflow-hidden rounded-t-[22px] border border-white bg-white/95 p-3 shadow-2xl shadow-blue-900/15 backdrop-blur sm:p-4">
                <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-3">
                  <div>
                    <p className="text-sm font-bold text-[#15346f]">Platform Overview</p>
                    <p className="text-[11px] text-slate-500">Institution management dashboard</p>
                  </div>
                  <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-medium text-slate-500">
                    Dashboard Preview
                  </span>
                </div>

                <div className="grid grid-cols-[82px_minmax(0,1fr)] gap-3 sm:grid-cols-[112px_minmax(0,1fr)]">
                  <aside className="rounded-lg bg-[#123a8c] p-2.5 text-white">
                    <div className="mb-4 flex items-center gap-1.5 text-[10px] font-semibold">
                      <GraduationCap aria-hidden="true" className="size-4" />
                      Admin
                    </div>
                    {['Overview', 'Institutions', 'Users', 'Billing', 'Reports'].map(
                      (item, index) => (
                        <div
                          className={`mb-1 rounded px-1.5 py-1.5 text-[9px] ${
                            index === 0 ? 'bg-white/20 font-semibold' : 'text-blue-100'
                          }`}
                          key={item}
                        >
                          {item}
                        </div>
                      )
                    )}
                  </aside>

                  <div className="min-w-0">
                    <div className="grid grid-cols-3 gap-2">
                      {[
                        { label: 'Institutions', value: '124', color: 'bg-blue-50 text-blue-700' },
                        { label: 'Users', value: '8,450', color: 'bg-emerald-50 text-emerald-700' },
                        {
                          label: 'Subscriptions',
                          value: '96%',
                          color: 'bg-violet-50 text-violet-700',
                        },
                      ].map(stat => (
                        <div className={`rounded-lg p-2.5 ${stat.color}`} key={stat.label}>
                          <p className="truncate text-[9px] font-medium opacity-80">{stat.label}</p>
                          <p className="mt-1 text-sm font-bold sm:text-base">{stat.value}</p>
                          <p className="mt-0.5 text-[8px] font-semibold">Platform overview</p>
                        </div>
                      ))}
                    </div>

                    <div className="mt-3 rounded-lg border border-slate-100 bg-white p-2.5">
                      <div className="flex items-center justify-between">
                        <p className="text-[10px] font-semibold text-slate-700">Platform growth</p>
                        <span className="text-[9px] text-slate-400">Last 12 months</span>
                      </div>
                      <div
                        aria-hidden="true"
                        className="mt-2 flex h-20 items-end justify-between gap-1 border-b border-l border-slate-100 px-2"
                      >
                        {chartBarHeights.map((height, index) => (
                          <span
                            className={`w-full max-w-5 rounded-t-sm bg-gradient-to-t from-blue-600 to-sky-300 ${height}`}
                            key={`${height}-${index}`}
                          />
                        ))}
                      </div>
                      <div className="mt-1 flex justify-between text-[8px] text-slate-400">
                        <span>Jan</span>
                        <span>Apr</span>
                        <span>Jul</span>
                        <span>Oct</span>
                        <span>Dec</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              <div className="h-2 rounded-b-xl bg-gradient-to-r from-slate-300 via-white to-slate-300 shadow-md" />
            </div>

            <div className="mt-5 grid grid-cols-3 divide-x divide-blue-200/80 rounded-2xl border border-white/80 bg-white/55 px-3 py-3 backdrop-blur-sm">
              {[
                { label: 'Centralized management', icon: Rocket },
                { label: 'Support for your team', icon: Headphones },
                { label: 'Secure cloud access', icon: Cloud },
              ].map(({ label, icon: Icon }) => (
                <div className="flex items-center justify-center gap-2 px-2" key={label}>
                  <Icon aria-hidden="true" className="size-5 shrink-0 text-primary" />
                  <span className="text-[10px] font-semibold leading-4 text-[#15346f]">
                    {label}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      </main>
    </>
  );
};

export default Index;
