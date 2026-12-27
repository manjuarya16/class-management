import { useEffect, useState } from 'react';
import { LuEye, LuEyeOff } from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import PageBreadcrumb from '@/components/PageBreadcrumb';
import type { SMTPSettings } from '@/interfaces/settingsInterface';
import { emptySMTPSettings, useSettingsStore } from '@/store/settingsStore';
import { showError, showSuccess } from '@/utils/swal';
import { usePermissions } from '@/utils/permissions';

const providers = [
  { name: 'Gmail', host: 'smtp.gmail.com', port: 587, ssl: false, note: 'Port 587 | STARTTLS' },
  { name: 'Outlook / Office 365', host: 'smtp.office365.com', port: 587, ssl: false, note: 'Port 587 | STARTTLS' },
  { name: 'SendGrid', host: 'smtp.sendgrid.net', port: 587, ssl: false, note: 'Port 587 | STARTTLS' },
  { name: 'AWS SES', host: 'email-smtp.us-east-1.amazonaws.com', port: 465, ssl: true, note: 'Port 465 | SSL' },
];

const SMTPSettingsPage = () => {
  const { can } = usePermissions();
  const {
    fetchSMTPSettings: getSMTPSettings,
    saveSMTPSettings,
    testSMTPSettings,
  } = useSettingsStore();
  const canSaveSmtp = can('settings.smtp', 'can_add') || can('settings.smtp', 'can_edit');
  const [settings, setSettings] = useState<SMTPSettings>(emptySMTPSettings());
  const [hasPassword, setHasPassword] = useState(false);
  const [recipient, setRecipient] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [passwordFocused, setPasswordFocused] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    getSMTPSettings().then(result => {
      if (active) { setSettings(result.settings); setHasPassword(result.hasPassword); }
    }).catch(reason => {
      if (active) showError('Unable to Load Settings', reason instanceof Error ? reason.message : 'Unable to load email settings.');
    });
    return () => { active = false; };
  }, []);

  const update = (field: keyof SMTPSettings, value: string | number | boolean) =>
    setSettings(current => ({ ...current, [field]: value }));

  const validateSettings = () => {
    const email = settings.from_email.trim();
    if (!settings.host.trim()) {
      showError('SMTP Host Required', 'Enter the hostname of your SMTP server.');
      return false;
    }
    if (!Number.isInteger(settings.port) || settings.port < 1 || settings.port > 65535) {
      showError('Invalid SMTP Port', 'Enter a whole-number port between 1 and 65,535.');
      return false;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      showError('Invalid From Email', 'Enter a valid email address for outgoing messages.');
      return false;
    }
    if (
      settings.host.trim().length > 255 ||
      settings.username.trim().length > 255 ||
      settings.from_name.trim().length > 255 ||
      settings.password.length > 1024
    ) {
      showError('Input Too Long', 'Host, username, and sender name are limited to 255 characters; password is limited to 1,024.');
      return false;
    }
    return true;
  };

  const handleSave = async () => {
    if (!validateSettings()) return;
    setBusy(true);
    try {
      await saveSMTPSettings(settings);
      setHasPassword(true);
      showSuccess('Saved Successfully', 'Email configuration saved successfully.');
    } catch (reason) {
      showError('Save Failed', reason instanceof Error ? reason.message : 'Unable to save email settings.');
    }
    finally { setBusy(false); }
  };

  const handleTest = async () => {
    if (!validateSettings()) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient.trim())) {
      showError('Invalid Test Recipient', 'Enter a valid email address to receive the test message.');
      return;
    }
    setBusy(true);
    try {
      await saveSMTPSettings(settings);
      setHasPassword(true);
      try {
        const result = await testSMTPSettings(settings, recipient);
        showSuccess('Test Email Sent', result);
      } catch (reason) {
        showError(
          'Email Test Failed',
          `Settings were saved, but the test email could not be sent: ${reason instanceof Error ? reason.message : 'SMTP test failed'}`
        );
      }
    } catch (reason) {
      showError('Save Failed', reason instanceof Error ? reason.message : 'Unable to save email settings.');
    }
    finally { setBusy(false); }
  };

  return (
    <>
      <PageMeta title="SMTP Configuration" />
      <main>
        <PageBreadcrumb title="Email Configuration" subtitle="Settings" />
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          <section className="lg:col-span-9">
            <div className="card">
              <div className="card-body">
                <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                  <h6 className="card-title">SMTP Server Settings</h6>
                  <label className="flex items-center gap-3 text-sm text-default-600">Enable Email Delivery<input type="checkbox" className="size-5 accent-emerald-600" checked={settings.enabled} onChange={event => update('enabled', event.target.checked)} /></label>
                </div>
                  <div className="mb-5 grid grid-cols-1 gap-5 md:grid-cols-2">
                    <label className="text-sm font-medium text-default-800">SMTP Host<input required maxLength={255} className="form-input mt-2 w-full" value={settings.host} placeholder="smtp.gmail.com" onChange={event => update('host', event.target.value)} /></label>
                    <label className="text-sm font-medium text-default-800">SMTP Port<input required className="form-input mt-2 w-full" type="number" min={1} max={65535} step={1} value={settings.port} onChange={event => { const port = Number(event.target.value); setSettings(current => ({ ...current, port, use_ssl: port === 465 })); }} /></label>
                    <label className="text-sm font-medium text-default-800">Username / Login<input maxLength={255} className="form-input mt-2 w-full" value={settings.username} onChange={event => update('username', event.target.value)} /></label>
                    <label className="text-sm font-medium text-default-800">Password<div className="relative mt-2"><input maxLength={1024} className="form-input w-full pr-10" type={showPassword ? 'text' : 'password'} value={settings.password || (hasPassword && !passwordFocused ? '********' : '')} placeholder={hasPassword ? 'Enter new password to change' : 'SMTP password or app password'} onFocus={() => setPasswordFocused(true)} onBlur={() => setPasswordFocused(false)} onChange={event => update('password', event.target.value)} /><button type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} className="absolute right-3 top-1/2 -translate-y-1/2 text-default-500" onClick={() => setShowPassword(value => !value)}>{showPassword ? <LuEyeOff /> : <LuEye />}</button></div></label>
                    <label className="text-sm font-medium text-default-800">From Name<input maxLength={255} className="form-input mt-2 w-full" value={settings.from_name} onChange={event => update('from_name', event.target.value)} /></label>
                    <label className="text-sm font-medium text-default-800">From Email Address<input required maxLength={255} className="form-input mt-2 w-full" type="email" value={settings.from_email} onChange={event => update('from_email', event.target.value)} /></label>
                  </div>
                  <label className="mb-5 flex items-start gap-3 text-sm font-medium text-default-800"><input type="checkbox" className="mt-0.5 size-4 accent-primary" checked={settings.use_ssl} onChange={event => update('use_ssl', event.target.checked)} /><span>Use SSL/TLS (secure connection)<small className="mt-1 block font-normal text-default-500">Enable for port 465. For port 587 use STARTTLS.</small></span></label>
                  {canSaveSmtp && (
                    <div className="grid grid-cols-1 items-center gap-3 border-t border-default-200 pt-4 md:grid-cols-[auto_minmax(0,1fr)_auto]">
                      <button type="button" disabled={busy} onClick={() => void handleSave()} className="btn bg-primary text-white disabled:opacity-60">{busy ? 'Saving...' : 'Save Settings'}</button>
                      <input type="email" maxLength={255} className="form-input w-full min-w-0" placeholder="Send test to: you@example.com" value={recipient} onChange={event => setRecipient(event.target.value)} />
                      <button type="button" disabled={busy || !recipient} onClick={() => void handleTest()} className="btn border border-primary text-primary disabled:opacity-60">{busy ? 'Testing...' : 'Test Connection'}</button>
                    </div>
                  )}
              </div>
            </div>
          </section>

          <aside className="lg:col-span-3">
            <div className="sticky top-20 space-y-5">
              <section className="card"><div className="card-body">
                <h6 className="mb-4 card-title">Common SMTP Providers</h6>
                <div className="space-y-3">{providers.map(provider => <button type="button" key={provider.name} onClick={() => setSettings(current => ({ ...current, host: provider.host, port: provider.port, use_ssl: provider.ssl }))} className="block w-full rounded-md bg-default-50 p-3 text-left hover:bg-default-100"><span className="font-medium text-default-800">{provider.name}</span><span className="mt-1 block text-sm text-default-500">Host: <code>{provider.host}</code></span><span className="mt-1 block text-sm text-default-500">{provider.note}</span></button>)}</div>
              </div></section>
            </div>
          </aside>
        </div>
      </main>
    </>
  );
};

export default SMTPSettingsPage;
