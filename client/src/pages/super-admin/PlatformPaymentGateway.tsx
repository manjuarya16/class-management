import { useCallback, useEffect, useState } from 'react';
import { Copy, CreditCard, Eye, EyeOff, LoaderCircle, RefreshCw, ShieldCheck } from 'lucide-react';
import PageMeta from '@/components/PageMeta';
import SuperAdminLayout from '@/layouts/SuperAdminLayout';
import type { SuperAdminUser } from '@/interfaces/superAdminUser';
import {
  getPlatformPaymentGatewayConfig,
  savePlatformPaymentGatewayConfig,
  testPlatformPaymentGatewayConnection,
  type PlatformPaymentGatewayConfig,
} from '@/services/platformPaymentGatewayService';
import { hasSuperAdminPermission } from '@/utils/superAdminPermissions';
import { showError, showSuccess } from '@/utils/swal';

const getAdmin = (): SuperAdminUser | null => {
  try {
    const user = sessionStorage.getItem('super_admin_user');
    return user ? (JSON.parse(user) as SuperAdminUser) : null;
  } catch {
    return null;
  }
};

const emptyConfig: PlatformPaymentGatewayConfig = {
  provider: 'razorpay',
  key_id: '',
  is_active: false,
  has_secret: false,
  environment: 'test',
  source: 'unconfigured',
};

const inputClassName =
  'mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-primary focus:ring-4 focus:ring-primary/10 disabled:bg-slate-50 disabled:text-slate-500';

const PlatformPaymentGateway = () => {
  const [config, setConfig] = useState<PlatformPaymentGatewayConfig>(emptyConfig);
  const [keyId, setKeyId] = useState('');
  const [keySecret, setKeySecret] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState('');
  const [canEdit] = useState(() => hasSuperAdminPermission(getAdmin(), 'platform.payments.edit'));

  const loadConfig = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const nextConfig = await getPlatformPaymentGatewayConfig();
      setConfig(nextConfig);
      setKeyId(nextConfig.key_id);
      setKeySecret('');
    } catch (loadError: unknown) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load payment gateway settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const handleSave = async () => {
    setSaving(true);
    setError('');
    try {
      const message = await savePlatformPaymentGatewayConfig({
        key_id: keyId.trim(),
        ...(keySecret.trim() ? { key_secret: keySecret.trim() } : {}),
        is_active: config.is_active,
      });
      showSuccess(message);
      await loadConfig();
    } catch (saveError: unknown) {
      const message =
        saveError instanceof Error ? saveError.message : 'Unable to save payment gateway settings.';
      setError(message);
      showError('Save failed', message);
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setError('');
    try {
      const message = await testPlatformPaymentGatewayConnection({
        key_id: keyId.trim() || undefined,
        key_secret: keySecret.trim() || undefined,
      });
      showSuccess('Credentials valid', message);
    } catch (testError: unknown) {
      const message =
        testError instanceof Error ? testError.message : 'Razorpay connection test failed.';
      setError(message);
      showError('Connection failed', message);
    } finally {
      setTesting(false);
    }
  };

  const handleCopyKeyId = async () => {
    if (!keyId) return;
    try {
      await navigator.clipboard.writeText(keyId);
      showSuccess('Copied', 'Razorpay Key ID copied to clipboard.');
    } catch {
      showError('Copy failed', 'Unable to copy the Key ID to clipboard.');
    }
  };

  return (
    <>
      <PageMeta title="Payment Gateway | Super Admin" />
      <SuperAdminLayout activeSection="payment-gateway">
        <div className="mb-6">
          <p className="text-xs font-bold uppercase tracking-wider text-primary">Platform billing</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">Payment Gateway</h1>
          <p className="mt-2 max-w-3xl text-sm text-slate-500">
            Configure the platform-owned Razorpay account used for subscription invoices.
          </p>
        </div>

        {error && (
          <div className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800" role="alert">
            {error}
          </div>
        )}

        <div className="grid items-start gap-6 lg:grid-cols-12">
          <section className="lg:col-span-8">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-5">
                <div className="flex items-center gap-3">
                  <span className="flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <CreditCard aria-hidden="true" className="size-5" />
                  </span>
                  <div>
                    <h2 className="font-semibold text-slate-900">Razorpay Payment Gateway</h2>
                    <p className="mt-1 text-xs text-slate-500">
                      Credentials for platform subscription payments only
                    </p>
                  </div>
                </div>
                <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700">
                  <input
                    checked={config.is_active}
                    className="size-4 rounded border-slate-300 text-primary focus:ring-primary"
                    disabled={!canEdit || loading || saving}
                    onChange={(event) =>
                      setConfig((current) => ({ ...current, is_active: event.target.checked }))
                    }
                    type="checkbox"
                  />
                  Gateway active
                </label>
              </div>

              {loading ? (
                <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500">
                  <LoaderCircle aria-hidden="true" className="size-5 animate-spin" />
                  Loading payment gateway settings…
                </div>
              ) : (
                <div className="space-y-5 pt-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <div className="flex items-start gap-2.5">
                      <ShieldCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
                      <div>
                        <p className="text-sm font-semibold text-slate-800">Integration environment</p>
                        <p className="mt-1 text-xs text-slate-500">
                          {config.environment === 'live'
                            ? 'Live credentials can process real payments.'
                            : 'Test credentials are for sandbox payments.'}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                        config.source === 'unconfigured'
                          ? 'bg-slate-200 text-slate-700'
                          : config.environment === 'live'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {config.source === 'unconfigured'
                        ? 'Not configured'
                        : config.environment === 'live'
                          ? 'Live production'
                          : 'Test sandbox'}
                    </span>
                  </div>

                  {config.source === 'environment' && (
                    <p className="rounded-xl border border-blue-100 bg-blue-50 p-3 text-xs text-blue-900">
                      Credentials currently come from server environment variables. Saving here stores a
                      database configuration that takes precedence.
                    </p>
                  )}

                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-sm font-medium text-slate-700" htmlFor="platform-razorpay-key-id">
                        Razorpay Key ID
                      </label>
                      {keyId && (
                        <button
                          className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                          onClick={() => void handleCopyKeyId()}
                          type="button"
                        >
                          <Copy aria-hidden="true" className="size-3.5" />
                          Copy
                        </button>
                      )}
                    </div>
                    <input
                      autoComplete="off"
                      className={inputClassName}
                      disabled={!canEdit || saving || testing}
                      id="platform-razorpay-key-id"
                      onChange={(event) => setKeyId(event.target.value)}
                      placeholder="rzp_test_… or rzp_live_…"
                      value={keyId}
                    />
                    <p className="mt-1 text-xs text-slate-500">
                      Find this in the platform account’s Razorpay Dashboard under API Keys.
                    </p>
                  </div>

                  <div>
                    <label className="text-sm font-medium text-slate-700" htmlFor="platform-razorpay-key-secret">
                      Razorpay Key Secret
                    </label>
                    <div className="relative">
                      <input
                        autoComplete="new-password"
                        className={`${inputClassName} pe-11`}
                        disabled={!canEdit || saving || testing}
                        id="platform-razorpay-key-secret"
                        onChange={(event) => setKeySecret(event.target.value)}
                        placeholder={
                          config.has_secret
                            ? 'Saved securely; leave blank to keep current secret'
                            : 'Enter the platform Razorpay Key Secret'
                        }
                        type={showSecret ? 'text' : 'password'}
                        value={keySecret}
                      />
                      <button
                        aria-label={showSecret ? 'Hide key secret' : 'Show key secret'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 disabled:opacity-50"
                        disabled={!canEdit || saving || testing}
                        onClick={() => setShowSecret((visible) => !visible)}
                        type="button"
                      >
                        {showSecret ? (
                          <EyeOff aria-hidden="true" className="size-4" />
                        ) : (
                          <Eye aria-hidden="true" className="size-4" />
                        )}
                      </button>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      The secret is encrypted at rest and never returned to the browser.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5">
                    <button
                      className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      disabled={!canEdit || saving || testing}
                      onClick={() => void handleTest()}
                      type="button"
                    >
                      {testing ? (
                        <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
                      ) : (
                        <ShieldCheck aria-hidden="true" className="size-4 text-primary" />
                      )}
                      {testing ? 'Testing…' : 'Test connection'}
                    </button>
                    {canEdit && (
                      <button
                        className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-600 disabled:opacity-50"
                        disabled={saving || testing}
                        onClick={() => void handleSave()}
                        type="button"
                      >
                        {saving ? (
                          <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
                        ) : (
                          <RefreshCw aria-hidden="true" className="size-4" />
                        )}
                        {saving ? 'Saving…' : 'Save configuration'}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </section>

          <aside className="space-y-4 lg:col-span-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-sm font-semibold text-slate-900">Setup guide</h2>
              <ol className="mt-4 space-y-4 text-xs leading-5 text-slate-600">
                <li><span className="font-semibold text-slate-800">1. </span>Open the platform-owned Razorpay account and create API keys.</li>
                <li><span className="font-semibold text-slate-800">2. </span>Use test keys first; live keys charge real payment methods.</li>
                <li><span className="font-semibold text-slate-800">3. </span>Save the credentials, then test the connection before enabling payments.</li>
              </ol>
              <a
                className="mt-4 inline-flex text-xs font-semibold text-primary hover:underline"
                href="https://dashboard.razorpay.com"
                rel="noreferrer"
                target="_blank"
              >
                Open Razorpay Dashboard
              </a>
            </div>
            <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs leading-5 text-amber-900">
              These credentials are for platform subscription invoices only. Institution payment gateway
              settings remain separate.
            </p>
          </aside>
        </div>
      </SuperAdminLayout>
    </>
  );
};

export default PlatformPaymentGateway;
