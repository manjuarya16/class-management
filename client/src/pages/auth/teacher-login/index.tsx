import { useEffect, useState, type FormEvent } from 'react';
import axios from 'axios';
import {
  BookOpen,
  CalendarClock,
  ClipboardCheck,
  Eye,
  EyeOff,
  FileUp,
  GraduationCap,
  LockKeyhole,
  Mail,
  TrendingUp,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import PageMeta from '@/components/PageMeta';
import { API } from '@/config';
import type { TenantLoginResponse } from '@/interfaces/tenantLoginResponse';
import { tenantLoginSchema } from '@/schemas/authSchemas';
import { useAuthStore } from '@/store';
import { applyInstitutionBranding } from '@/store/organizationStore';
import studentLoginBackground from '@/assets/images/student-login-background.png';

const getInstituteSlug = (): string => {
  const querySlug = new URLSearchParams(window.location.search).get('slug');
  if (querySlug) return querySlug.trim().toLowerCase();
  const hostname = window.location.hostname.toLowerCase();
  if (hostname.endsWith('.localhost')) return hostname.slice(0, -'.localhost'.length);
  const parts = hostname.split('.');
  return parts.length > 2 ? parts[0]! : 'demo-classroom-institute';
};

const TeacherLogin = () => {
  const navigate = useNavigate();
  const login = useAuthStore(state => state.login);
  const [slug, setSlug] = useState(getInstituteSlug);
  const [instituteBranding, setInstituteBranding] = useState<{
    name: string;
    logo_url: string;
    branding_name: string;
    favicon_url: string;
  }>({ name: '', logo_url: '', branding_name: '', favicon_url: '' });
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const hostname = window.location.hostname.toLowerCase();
  const querySlug = new URLSearchParams(window.location.search).get('slug');
  const hasTenantHostname =
    hostname.endsWith('.localhost') ||
    (hostname !== 'localhost' && hostname !== '127.0.0.1' && hostname.split('.').length > 2);
  const showSlugField = !querySlug && !hasTenantHostname;

  useEffect(() => {
    let active = true;
    const requestedSlug = slug.trim().toLowerCase();
    if (!requestedSlug) return () => { active = false; };
    const timeoutId = window.setTimeout(() => {
      void API.get<{
        success: boolean;
        data?: { name: string; logo_url: string | null; branding_name: string; favicon_url: string | null };
      }>(`/public/institution/${encodeURIComponent(requestedSlug)}/branding`)
        .then(({ data }) => {
          if (!active || !data.success || !data.data) return;
          const branding = {
            ...data.data,
            logo_url: data.data.logo_url || '',
            favicon_url: data.data.favicon_url || '',
          };
          setInstituteBranding(branding);
          applyInstitutionBranding({ ...branding, institute_name: branding.name }, true);
        })
        .catch(() => undefined);
    }, 200);
    return () => {
      active = false;
      window.clearTimeout(timeoutId);
    };
  }, [slug]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setFieldErrors({});

    const validation = tenantLoginSchema.validate(
      { username: email, password, slug },
      { abortEarly: false, convert: true },
    );
    if (validation.error) {
      const nextErrors: Record<string, string> = {};
      for (const detail of validation.error.details) {
        const field = detail.path[0];
        if (typeof field === 'string' && !nextErrors[field]) nextErrors[field] = detail.message;
      }
      setFieldErrors(nextErrors);
      setError('Please enter your valid teacher email and password.');
      return;
    }

    setLoading(true);
    try {
      const { data } = await API.post<TenantLoginResponse>('/auth/login', validation.value);
      if (!data.success || !data.token || !data.user) {
        throw new Error(data.message || 'Login failed. Please verify your credentials.');
      }
      localStorage.removeItem('studentToken');
      localStorage.removeItem('studentUser');
      localStorage.setItem('teacherPortalMode', 'true');
      login(data.user, data.token);
      navigate('/teacher/dashboard', { replace: true });
    } catch (reason: unknown) {
      const message = axios.isAxiosError<{ message?: string }>(reason)
        ? reason.response?.data?.message || 'Unable to sign in. Check your credentials and try again.'
        : reason instanceof Error
          ? reason.message
          : 'Unable to sign in.';
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <PageMeta title="Teacher Portal Login" />
      <main className="relative flex min-h-screen w-full flex-col overflow-hidden bg-[#f8fafc] lg:h-[100dvh] lg:min-h-0 lg:flex-row">
        <img
          src={studentLoginBackground}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 h-full w-full object-cover object-center"
        />
        <section className="relative z-10 mx-3 my-3 flex min-h-[calc(100vh-1.5rem)] w-[calc(100%-1.5rem)] items-center justify-center rounded-md bg-white px-6 py-10 sm:mx-4 sm:my-4 sm:min-h-[calc(100vh-2rem)] sm:w-[calc(100%-2rem)] sm:px-10 lg:my-6 lg:h-fit lg:min-h-0 lg:w-[42%] lg:shrink-0 lg:self-center lg:px-12 xl:px-14">
          <div className="w-full max-w-[420px]">
            <div className="mb-8">
              <div className="mb-5 flex items-center gap-3">
                {instituteBranding.logo_url ? (
                  <img
                    src={instituteBranding.logo_url}
                    alt={instituteBranding.name}
                    className="h-11 w-11 rounded-md object-contain bg-white shadow-sm ring-1 ring-slate-200 p-1"
                  />
                ) : (
                  <span className="inline-flex h-11 w-11 items-center justify-center rounded-md bg-blue-600 text-white shadow-sm">
                    <GraduationCap className="size-6" />
                  </span>
                )}
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-blue-600">Faculty &amp; Teacher Portal</p>
                  <p className="text-base font-bold text-slate-900">
                    {instituteBranding.branding_name || instituteBranding.name || 'Class Management Portal'}
                  </p>
                </div>
              </div>
              <h1 className="text-2xl font-bold text-slate-900">Teacher Sign In</h1>
              <p className="mt-1.5 text-sm text-slate-500">
                Access your classes, weekly timetable, attendance marking, exams, assignments, and study materials.
              </p>
            </div>

            {error && (
              <div role="alert" className="mb-5 rounded-md border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {showSlugField && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Institution Code / Slug</label>
                  <input
                    type="text"
                    value={slug}
                    onChange={e => setSlug(e.target.value)}
                    placeholder="demo-classroom-institute"
                    className="w-full rounded-md border border-slate-200 px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                  />
                  {fieldErrors.slug && <p className="mt-1 text-xs text-rose-600">{fieldErrors.slug}</p>}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Teacher Email Address</label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-slate-400" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    placeholder="teacher@institute.edu"
                    className="w-full rounded-md border border-slate-200 pl-9 pr-3 py-2.5 text-sm text-slate-800 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                  />
                </div>
                {fieldErrors.username && <p className="mt-1 text-xs text-rose-600">{fieldErrors.username}</p>}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Password</label>
                <div className="relative">
                  <LockKeyhole className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-slate-400" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full rounded-md border border-slate-200 pl-9 pr-10 py-2.5 text-sm text-slate-800 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(v => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
                {fieldErrors.password && <p className="mt-1 text-xs text-rose-600">{fieldErrors.password}</p>}
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-md bg-blue-600 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-60"
              >
                {loading ? 'Signing in...' : 'Sign In to Teacher Portal'}
              </button>
            </form>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4 text-xs text-slate-500">
              <Link to="/student/login" className="font-medium text-blue-600 hover:underline">
                Student Portal Login
              </Link>
              <Link to="/auth/login" className="font-medium text-slate-600 hover:underline">
                Admin / Institute Login
              </Link>
            </div>
          </div>
        </section>

        <section className="relative z-10 hidden flex-1 flex-col justify-center px-10 py-10 text-white lg:flex">
          <div className="max-w-lg space-y-6">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3.5 py-1 text-xs font-semibold backdrop-blur-xs">
              <GraduationCap className="size-4" /> Academic Faculty Workspace
            </span>
            <h2 className="text-3xl font-bold leading-tight">
              Manage your batches, lectures, attendance, exams, and student progress in one dedicated portal.
            </h2>
            <div className="grid grid-cols-2 gap-3.5 text-xs">
              {[
                { icon: BookOpen, label: 'Assigned Courses & Batches' },
                { icon: CalendarClock, label: 'Daily & Weekly Timetable' },
                { icon: ClipboardCheck, label: 'Daily Attendance & Assignments' },
                { icon: FileUp, label: 'Study Material Uploads' },
                { icon: TrendingUp, label: 'Exam Marks & Performance' },
              ].map(item => {
                const Icon = item.icon;
                return (
                  <div key={item.label} className="flex items-center gap-2.5 rounded-lg bg-white/10 p-3 backdrop-blur-xs">
                    <Icon className="size-4 shrink-0 text-blue-200" />
                    <span className="font-medium">{item.label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>
    </>
  );
};

export default TeacherLogin;
