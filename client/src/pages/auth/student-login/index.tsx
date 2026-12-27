import { useEffect, useState, type FormEvent } from 'react';
import {
  BookOpen,
  CalendarDays,
  Eye,
  EyeOff,
  GraduationCap,
  Mail,
  Wallet,
  ChartColumnIncreasing,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import PageMeta from '@/components/PageMeta';
import { applyInstitutionBranding } from '@/store/organizationStore';
import { getStudentInstitutionBranding, studentLogin } from '@/store/studentStore';
import studentLoginBackground from '@/assets/images/student-login-background.png';
import { superAdminLoginSchema } from '@/schemas/authSchemas';

const getInstituteSlug = (): string => {
  const querySlug = new URLSearchParams(window.location.search).get('slug');
  if (querySlug) return querySlug.trim().toLowerCase();
  const hostname = window.location.hostname.toLowerCase();
  if (hostname.endsWith('.localhost')) return hostname.slice(0, -'.localhost'.length);
  const parts = hostname.split('.');
  return parts.length > 2 ? parts[0]! : 'demo-classroom-institute';
};

const StudentLogin = () => {
  const navigate = useNavigate();
  const [instituteBranding, setInstituteBranding] = useState<{ name: string; logo_url: string; branding_name: string; favicon_url: string }>({ name: '', logo_url: '', branding_name: '', favicon_url: '' });
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    const loadBranding = async () => {
      try {
        const slug = getInstituteSlug();
        document.querySelector<HTMLLinkElement>('link[rel="icon"]')?.remove();
        const brandingData = await getStudentInstitutionBranding(slug);
        if (!active || !brandingData) return;
        const branding = {
          ...brandingData,
          logo_url: brandingData.logo_url || '',
          favicon_url: brandingData.favicon_url || '',
        };
        setInstituteBranding(branding);
        applyInstitutionBranding({ ...branding, institute_name: branding.name }, true);
      } catch {
        // Keep the student login available if branding cannot be loaded.
      } finally {
        // Initialization completed
      }
    };
    void loadBranding();
    return () => { active = false; };
  }, []);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setFieldErrors({});
    const validation = superAdminLoginSchema.safeParse({ email, password });
    if (!validation.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of validation.error.issues) {
        const field = issue.path[0];
        if (typeof field === 'string' && !nextErrors[field]) {
          nextErrors[field] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      return;
    }

    setLoading(true);
    try {
      const loginData = await studentLogin({
        email: validation.data.email,
        password: validation.data.password,
        slug: getInstituteSlug(),
      });
      localStorage.setItem('studentToken', loginData.token);
      localStorage.setItem('studentUser', JSON.stringify(loginData.student, (key, value) =>
        key === 'logo_url' || key === 'favicon_url' ? undefined : value));
      applyInstitutionBranding(loginData.student, true);
      navigate('/student/dashboard', { replace: true });
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'Unable to sign in');
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <PageMeta title="Student Login" />
      <main
        className="relative flex min-h-screen w-full flex-col overflow-hidden bg-[#f8fafc] lg:h-[100dvh] lg:min-h-0 lg:flex-row"
      >
        <img
          src={studentLoginBackground}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 h-full w-full object-cover object-center"
        />
        <section className="relative z-10 mx-3 my-3 flex min-h-[calc(100vh-1.5rem)] w-[calc(100%-1.5rem)] items-center justify-center rounded-md bg-white px-6 py-10 sm:mx-4 sm:my-4 sm:min-h-[calc(100vh-2rem)] sm:w-[calc(100%-2rem)] sm:px-10 lg:my-6 lg:h-fit lg:min-h-0 lg:w-[42%] lg:shrink-0 lg:self-center lg:px-12 xl:px-14">
          <div className="w-full max-w-[420px]">
            <div className="mb-8 flex items-center gap-3 text-primary">
              {instituteBranding.logo_url ? (
                <img src={instituteBranding.logo_url} alt={instituteBranding.branding_name || instituteBranding.name} className="size-11 rounded-xl object-contain" />
              ) : (
                <span className="flex size-11 items-center justify-center rounded-xl bg-primary/10">
                  <GraduationCap className="size-6" />
                </span>
              )}
              <div>
                <p className="font-semibold">{instituteBranding.branding_name || instituteBranding.name || 'Student Portal'}</p>
                <p className="text-xs text-default-500">Admission account sign in</p>
              </div>
            </div>
            <h1 className="text-2xl font-semibold text-default-900">Welcome back</h1>
            <p className="mt-2 text-sm leading-6 text-default-500">
              Sign in with the email and temporary password sent after you submitted your admission application.
            </p>
            {error && (
              <p role="alert" className="mt-5 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {error}
              </p>
            )}
            <form className="mt-7 space-y-5" noValidate onSubmit={handleSubmit}>
              <label className="block text-sm font-medium text-default-900" htmlFor="student-email">
                Email address
                <span className="relative mt-2 block">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-default-400" />
                  <input
                    id="student-email"
                    autoComplete="email"
                    required
                    type="email"
                    aria-invalid={Boolean(fieldErrors.email)}
                    aria-describedby={fieldErrors.email ? 'student-email-error' : undefined}
                    className={`form-input w-full pl-10 ${fieldErrors.email ? 'border-red-500' : ''}`}
                    value={email}
                    onChange={event => {
                      setEmail(event.target.value);
                      setError('');
                      setFieldErrors(current => {
                        const next = { ...current };
                        delete next.email;
                        return next;
                      });
                    }}
                    placeholder="Enter your email address"
                  />
                </span>
                {fieldErrors.email && (
                  <span className="mt-1 block text-xs text-red-600" id="student-email-error">
                    {fieldErrors.email}
                  </span>
                )}
              </label>
              <label className="block text-sm font-medium text-default-900" htmlFor="student-password">
                Password
                <span className="relative mt-2 block">
                  <input
                    id="student-password"
                    autoComplete="current-password"
                    required
                    minLength={6}
                    type={showPassword ? 'text' : 'password'}
                    aria-invalid={Boolean(fieldErrors.password)}
                    aria-describedby={fieldErrors.password ? 'student-password-error' : undefined}
                    className={`form-input w-full pr-11 ${fieldErrors.password ? 'border-red-500' : ''}`}
                    value={password}
                    onChange={event => {
                      setPassword(event.target.value);
                      setError('');
                      setFieldErrors(current => {
                        const next = { ...current };
                        delete next.password;
                        return next;
                      });
                    }}
                    placeholder="Enter your 6-character password"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword(value => !value)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-default-500"
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </span>
                {fieldErrors.password && (
                  <span className="mt-1 block text-xs text-red-600" id="student-password-error">
                    {fieldErrors.password}
                  </span>
                )}
              </label>
              <label className="flex items-center gap-2 text-sm text-default-900">
                <input type="checkbox" className="form-checkbox" />
                Remember me
              </label>
              <button
                type="submit"
                disabled={loading}
                className="btn w-full bg-primary text-white disabled:opacity-60"
              >
                {loading ? 'Signing in...' : 'Sign In'}
              </button>
            </form>
            <p className="mt-7 text-center text-sm text-default-500">
              Need help accessing your account? Contact your institution.
            </p>
          </div>
        </section>
        <aside className="relative z-10 hidden min-w-0 flex-1 lg:block" aria-label="Student portal features">
          <div className="absolute right-[7%] top-[8%] flex w-[min(340px,64%)] flex-col gap-3">
            <div className="flex items-center gap-4 rounded-2xl border border-white/80 bg-white/95 px-4 py-3.5 shadow-[0_12px_28px_rgba(46,92,158,0.14)]">
              <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600"><BookOpen className="size-6" /></span>
              <span><span className="block text-[15px] font-semibold leading-5 text-[#102956]">Access Courses</span><span className="mt-1 block text-xs leading-4 text-slate-600">View enrolled courses and batches</span></span>
            </div>
            <div className="flex items-center gap-4 rounded-2xl border border-white/80 bg-white/95 px-4 py-3.5 shadow-[0_12px_28px_rgba(46,92,158,0.14)]">
              <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-500"><CalendarDays className="size-6" /></span>
              <span><span className="block text-[15px] font-semibold leading-5 text-[#102956]">View Timetable</span><span className="mt-1 block text-xs leading-4 text-slate-600">Stay updated with class schedules</span></span>
            </div>
            <div className="flex items-center gap-4 rounded-2xl border border-white/80 bg-white/95 px-4 py-3.5 shadow-[0_12px_28px_rgba(46,92,158,0.14)]">
              <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-purple-50 text-purple-500"><Wallet className="size-6" /></span>
              <span><span className="block text-[15px] font-semibold leading-5 text-[#102956]">Manage Fees</span><span className="mt-1 block text-xs leading-4 text-slate-600">Pay fees and view payment history</span></span>
            </div>
            <div className="flex items-center gap-4 rounded-2xl border border-white/80 bg-white/95 px-4 py-3.5 shadow-[0_12px_28px_rgba(46,92,158,0.14)]">
              <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-500"><ChartColumnIncreasing className="size-6" /></span>
              <span><span className="block text-[15px] font-semibold leading-5 text-[#102956]">Track Attendance</span><span className="mt-1 block text-xs leading-4 text-slate-600">Monitor attendance and academic progress</span></span>
            </div>
          </div>
        </aside>
      </main>
    </>
  );
};

export default StudentLogin;
