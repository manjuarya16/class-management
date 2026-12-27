import { useEffect, useMemo, useState, type FormEvent } from 'react';
import axios from 'axios';
import { CircleAlert, UserRound } from 'lucide-react';
import PageMeta from '@/components/PageMeta';
import SuperAdminLayout from '@/layouts/SuperAdminLayout';
import type { SuperAdminUser } from '@/interfaces/superAdminUser';
import {
  superAdminChangePasswordSchema,
  superAdminProfileSchema,
} from '@/schemas/superAdminSchemas';
import superAdminApi from '@/services/superAdminApi';
import { hasSuperAdminPermission } from '@/utils/superAdminPermissions';

interface Profile {
  email: string;
  name: string;
  phone: string | null;
}

interface ApiResponse<T> {
  success: boolean;
  message?: string;
  data?: T;
}

const errorMessage = (error: unknown) =>
  axios.isAxiosError<ApiResponse<unknown>>(error)
    ? error.response?.data?.message || 'The request could not be completed.'
    : error instanceof Error
      ? error.message
      : 'The request could not be completed.';

const SuperAdminProfile = () => {
  const canEditProfile = useMemo(() => {
    try {
      const savedUser = sessionStorage.getItem('super_admin_user');
      const user = savedUser ? (JSON.parse(savedUser) as SuperAdminUser) : null;
      return hasSuperAdminPermission(user, 'platform.profile.edit');
    } catch {
      return false;
    }
  }, []);
  const [profile, setProfile] = useState<Profile>({ email: '', name: '', phone: '' });
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(true);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    void superAdminApi
      .get<ApiResponse<Profile>>('/admin/profile')
      .then(({ data }) => {
        if (!data.success || !data.data) throw new Error(data.message || 'Unable to load your profile.');
        if (active) setProfile(data.data);
      })
      .catch((loadError: unknown) => {
        if (active) setError(errorMessage(loadError));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const saveProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setFieldErrors({});
    setNotice('');
    const validation = superAdminProfileSchema.safeParse({
      name: profile.name,
      phone: profile.phone || '',
    });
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

    setSavingProfile(true);
    try {
      const { data } = await superAdminApi.put<ApiResponse<Profile>>('/admin/profile', {
        name: validation.data.name,
        phone: validation.data.phone || '',
      });
      if (!data.success || !data.data) throw new Error(data.message || 'Unable to save your profile.');
      setProfile(data.data);
      const storedUser = sessionStorage.getItem('super_admin_user');
      if (storedUser) {
        const user = JSON.parse(storedUser) as SuperAdminUser;
        sessionStorage.setItem('super_admin_user', JSON.stringify({ ...user, name: data.data.name, phone: data.data.phone }));
      }
      setNotice('Profile updated successfully.');
    } catch (saveError: unknown) {
      setError(errorMessage(saveError));
    } finally {
      setSavingProfile(false);
    }
  };

  const changePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setFieldErrors({});
    setNotice('');
    const validation = superAdminChangePasswordSchema.safeParse({
      current_password: currentPassword,
      new_password: newPassword,
      confirm_password: confirmPassword,
    });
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

    setSavingPassword(true);
    try {
      const { data } = await superAdminApi.put<ApiResponse<unknown>>('/admin/profile/password', {
        current_password: validation.data.current_password,
        new_password: validation.data.new_password,
      });
      if (!data.success) throw new Error(data.message || 'Unable to change your password.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setNotice(data.message || 'Password changed successfully.');
    } catch (passwordError: unknown) {
      setError(errorMessage(passwordError));
    } finally {
      setSavingPassword(false);
    }
  };

  const updatePasswordField = (
    field: 'current_password' | 'new_password' | 'confirm_password',
    value: string
  ) => {
    if (field !== 'current_password' && /\s/.test(value)) {
      setFieldErrors((current) => ({ ...current, [field]: 'Password cannot contain spaces.' }));
      return;
    }

    const next = {
      current_password: field === 'current_password' ? value : currentPassword,
      new_password: field === 'new_password' ? value : newPassword,
      confirm_password: field === 'confirm_password' ? value : confirmPassword,
    };
    if (field === 'current_password') setCurrentPassword(value);
    if (field === 'new_password') setNewPassword(value);
    if (field === 'confirm_password') setConfirmPassword(value);

    const validation = superAdminChangePasswordSchema.safeParse(next);
    const fields: Array<'current_password' | 'new_password' | 'confirm_password'> =
      field === 'new_password' && next.confirm_password
        ? ['new_password', 'confirm_password']
        : [field];
    setFieldErrors((current) => {
      const updated = { ...current };
      for (const fieldName of fields) {
        const issue = validation.success
          ? undefined
          : validation.error.issues.find((item) => item.path[0] === fieldName);
        if (issue) updated[fieldName] = issue.message;
        else delete updated[fieldName];
      }
      return updated;
    });
    setError('');
  };

  const inputClass =
    'w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10';

  return (
    <>
      <PageMeta title="Profile | Super Admin" />
      <SuperAdminLayout activeSection="profile">
        <div className="mb-6">
          <p className="text-xs font-bold uppercase tracking-wider text-primary">Account settings</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">Profile</h1>
          <p className="mt-2 text-sm text-slate-500">Update your administrator details and sign-in password.</p>
        </div>

        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">
            <CircleAlert className="mt-0.5 size-4 shrink-0" />
            {error}
          </div>
        )}
        {notice && <p className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}

        <div className="grid gap-5 lg:grid-cols-2">
          <form className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" noValidate onSubmit={(event) => void saveProfile(event)}>
            <div className="mb-5 flex items-center gap-3">
              <span className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary"><UserRound className="size-5" /></span>
              <div>
                <h2 className="font-semibold text-slate-900">Personal details</h2>
                <p className="text-xs text-slate-500">Your account identity and contact information.</p>
              </div>
            </div>
            <div className="space-y-4">
              <label className="block text-sm font-medium text-slate-700">
                Name
                <input aria-invalid={Boolean(fieldErrors.name)} aria-describedby={fieldErrors.name ? 'profile-name-error' : undefined} className={`${inputClass} mt-1.5`} disabled={!canEditProfile || loading} maxLength={150} onChange={(event) => setProfile((current) => ({ ...current, name: event.target.value }))} required value={profile.name} />
                {fieldErrors.name && <span className="mt-1 block text-xs text-red-600" id="profile-name-error">{fieldErrors.name}</span>}
              </label>
              <label className="block text-sm font-medium text-slate-700">
                Email
                <input className={`${inputClass} mt-1.5 bg-slate-50`} disabled readOnly value={profile.email} />
              </label>
              <label className="block text-sm font-medium text-slate-700">
                Phone
                <input aria-invalid={Boolean(fieldErrors.phone)} aria-describedby={fieldErrors.phone ? 'profile-phone-error' : undefined} className={`${inputClass} mt-1.5`} disabled={!canEditProfile || loading} maxLength={20} onChange={(event) => setProfile((current) => ({ ...current, phone: event.target.value }))} value={profile.phone || ''} />
                {fieldErrors.phone && <span className="mt-1 block text-xs text-red-600" id="profile-phone-error">{fieldErrors.phone}</span>}
              </label>
              {canEditProfile && <div className="pt-1">
                <button className="rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-600 disabled:opacity-60" disabled={savingProfile || loading} type="submit">
                  {savingProfile ? 'Saving…' : 'Save profile'}
                </button>
              </div>}
            </div>
          </form>

          {canEditProfile && (
          <form className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" noValidate onSubmit={(event) => void changePassword(event)}>
            <div className="mb-5">
              <h2 className="font-semibold text-slate-900">Change password</h2>
              <p className="mt-1 text-xs text-slate-500">New password: 8–72 characters, uppercase and lowercase letters, a number, a special character, and no spaces.</p>
            </div>
            <div className="space-y-4">
              <label className="block text-sm font-medium text-slate-700">
                Current password
                <input aria-invalid={Boolean(fieldErrors.current_password)} aria-describedby={fieldErrors.current_password ? 'current-password-error' : undefined} autoComplete="current-password" className={`${inputClass} mt-1.5`} maxLength={72} onChange={(event) => updatePasswordField('current_password', event.target.value)} required type="password" value={currentPassword} />
                {fieldErrors.current_password && <span className="mt-1 block text-xs text-red-600" id="current-password-error">{fieldErrors.current_password}</span>}
              </label>
              <label className="block text-sm font-medium text-slate-700">
                New password
                <input aria-invalid={Boolean(fieldErrors.new_password)} aria-describedby={fieldErrors.new_password ? 'new-password-error' : undefined} autoComplete="new-password" className={`${inputClass} mt-1.5`} minLength={8} maxLength={72} onChange={(event) => updatePasswordField('new_password', event.target.value)} required type="password" value={newPassword} />
                {fieldErrors.new_password && <span className="mt-1 block text-xs text-red-600" id="new-password-error">{fieldErrors.new_password}</span>}
              </label>
              <label className="block text-sm font-medium text-slate-700">
                Confirm new password
                <input aria-invalid={Boolean(fieldErrors.confirm_password)} aria-describedby={fieldErrors.confirm_password ? 'confirm-password-error' : undefined} autoComplete="new-password" className={`${inputClass} mt-1.5`} minLength={8} maxLength={72} onChange={(event) => updatePasswordField('confirm_password', event.target.value)} required type="password" value={confirmPassword} />
                {fieldErrors.confirm_password && <span className="mt-1 block text-xs text-red-600" id="confirm-password-error">{fieldErrors.confirm_password}</span>}
              </label>
              <div className="pt-1">
                <button className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60" disabled={savingPassword} type="submit">
                  {savingPassword ? 'Updating…' : 'Update password'}
                </button>
              </div>
            </div>
          </form>
          )}
        </div>
      </SuperAdminLayout>
    </>
  );
};

export default SuperAdminProfile;
