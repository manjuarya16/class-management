import { useEffect, useState } from 'react';
import {
  LuEye,
  LuEyeOff,
  LuCopy,
  LuCheck,
  LuShieldCheck,
  LuExternalLink,
  LuCreditCard,
  LuCircleHelp,
  LuRefreshCw,
} from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import PageBreadcrumb from '@/components/PageBreadcrumb';
import type { PaymentGatewayConfig } from '@/interfaces/settingsInterface';
import { emptyPaymentGatewayConfig, useSettingsStore } from '@/store/settingsStore';
import { showSuccess, showError, showWarning } from '@/utils/swal';
import { usePermissions } from '@/utils/permissions';

const PaymentGatewayPage = () => {
  const { can } = usePermissions();
  const {
    fetchPaymentGatewayConfig: getPaymentGatewayConfig,
    savePaymentGatewayConfig,
    testPaymentGatewayConnection,
  } = useSettingsStore();
  const canSaveGateway = can('settings.payment_gateway', 'can_add') || can('settings.payment_gateway', 'can_edit');
  const [config, setConfig] = useState<PaymentGatewayConfig>(emptyPaymentGatewayConfig());
  const [keyId, setKeyId] = useState('');
  const [keySecret, setKeySecret] = useState('');
  const [webhookSecret, setWebhookSecret] = useState('');
  const [isActive, setIsActive] = useState(false);

  const [showKeySecret, setShowKeySecret] = useState(false);
  const [showWebhookSecret, setShowWebhookSecret] = useState(false);
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [copiedKeyId, setCopiedKeyId] = useState(false);
  const [copiedKeySecret, setCopiedKeySecret] = useState(false);
  const [copiedWebhookSecret, setCopiedWebhookSecret] = useState(false);

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);

  const webhookUrl = `${window.location.origin}/api/admissions/webhook/razorpay`;

  // Detect environment based on key_id
  const isLive = keyId.startsWith('rzp_live');
  const isTest = keyId.startsWith('rzp_test');

  const loadConfig = async () => {
    setIsLoading(true);
    try {
      const data = await getPaymentGatewayConfig();
      setConfig(data);
      setKeyId(data.key_id || '');
      setIsActive(data.is_active);
      setKeySecret(data.key_secret || '');
      setWebhookSecret(data.webhook_secret || '');
    } catch (err: unknown) {
      showError('Failed to load', err instanceof Error ? err.message : 'Unable to load configuration');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadConfig();
  }, []);

  const handleCopyWebhook = () => {
    navigator.clipboard.writeText(webhookUrl);
    setCopiedWebhook(true);
    showSuccess('Copied!', 'Webhook URL copied to clipboard');
    setTimeout(() => setCopiedWebhook(false), 2500);
  };

  const handleCopyKeyId = () => {
    if (!keyId) return;
    navigator.clipboard.writeText(keyId);
    setCopiedKeyId(true);
    showSuccess('Copied!', 'Key ID copied to clipboard');
    setTimeout(() => setCopiedKeyId(false), 2000);
  };

  const handleCopyKeySecret = () => {
    if (!keySecret) return;
    navigator.clipboard.writeText(keySecret);
    setCopiedKeySecret(true);
    showSuccess('Copied!', 'Key Secret copied to clipboard');
    setTimeout(() => setCopiedKeySecret(false), 2000);
  };

  const handleCopyWebhookSecret = () => {
    if (!webhookSecret) return;
    navigator.clipboard.writeText(webhookSecret);
    setCopiedWebhookSecret(true);
    showSuccess('Copied!', 'Webhook Secret copied to clipboard');
    setTimeout(() => setCopiedWebhookSecret(false), 2000);
  };

  const handleSave = async () => {
    if (!keyId.trim()) {
      showWarning('Key ID Required', 'Please enter your Razorpay Key ID');
      return;
    }
    if (!config.has_secret && !keySecret.trim()) {
      showWarning('Key Secret Required', 'Please enter your Razorpay Key Secret');
      return;
    }

    setIsSaving(true);
    try {
      const result = await savePaymentGatewayConfig({
        key_id: keyId.trim(),
        key_secret: keySecret.trim() || undefined,
        webhook_secret: webhookSecret.trim() || undefined,
        is_active: isActive,
      });

      showSuccess('Saved Successfully', result.message);
      await loadConfig();
    } catch (err: unknown) {
      showError('Save Failed', err instanceof Error ? err.message : 'Could not save Razorpay settings');
    } finally {
      setIsSaving(false);
    }
  };

  const handleTest = async () => {
    if (!keyId.trim()) {
      showWarning('Key ID Required', 'Please enter a Key ID to test');
      return;
    }
    if (!config.has_secret && !keySecret.trim()) {
      showWarning('Key Secret Required', 'Please enter a Key Secret to test');
      return;
    }

    setIsTesting(true);
    try {
      const result = await testPaymentGatewayConnection({
        key_id: keyId.trim() || undefined,
        key_secret: keySecret.trim() || undefined,
      });
      showSuccess('Credentials Valid', result.message);
    } catch (err: unknown) {
      showError('Connection Failed', err instanceof Error ? err.message : 'Razorpay connection test failed');
    } finally {
      setIsTesting(false);
    }
  };

  return (
    <>
      <PageMeta title="Razorpay Configuration" />
      <main className="space-y-6">
        <PageBreadcrumb title="Razorpay Configuration" subtitle="Settings" />

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          {/* Main Configuration Card */}
          <section className="lg:col-span-8">
            <div className="card border border-default-200">
              <div className="card-body p-6">
                {/* Header with Logo and Active Toggle */}
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-default-200 pb-5">
                  <div className="flex items-center gap-3">
                    <div className="flex size-11 items-center justify-center rounded-xl bg-primary text-white shadow-sm">
                      <LuCreditCard className="size-6" />
                    </div>
                    <div>
                      <h4 className="text-base font-semibold text-default-800">Razorpay Payment Gateway</h4>
                      <p className="text-xs text-default-500">
                        Configure institution credentials for online student fee payments
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="text-xs font-medium text-default-600">
                      {isActive ? 'Gateway Active' : 'Gateway Inactive'}
                    </span>
                    <label className="relative inline-flex cursor-pointer items-center">
                      <input
                        type="checkbox"
                        className="peer sr-only"
                        checked={isActive}
                        onChange={e => setIsActive(e.target.checked)}
                      />
                      <div className="peer h-6 w-11 rounded-full bg-default-200 after:absolute after:start-[2px] after:top-[2px] after:size-5 after:rounded-full after:border after:border-default-300 after:bg-white after:transition-all after:content-[''] peer-checked:bg-primary peer-checked:after:translate-x-full peer-checked:after:border-white"></div>
                    </label>
                  </div>
                </div>

                {isLoading ? (
                  <div className="flex items-center justify-center py-12">
                    <LuRefreshCw className="size-6 animate-spin text-primary" />
                    <span className="ms-2 text-sm text-default-500">Loading payment gateway settings...</span>
                  </div>
                ) : (
                  <div className="space-y-5 pt-5">
                    {/* Mode Indicator Banner */}
                    <div className="flex items-center justify-between rounded-lg border border-default-200 bg-default-50 p-3.5">
                      <div className="flex items-center gap-2.5">
                        <LuShieldCheck className="size-5 text-primary" />
                        <div>
                          <p className="text-xs font-semibold text-default-800">Integration Environment</p>
                          <p className="text-xs text-default-500">
                            {isLive
                              ? 'Live Production keys are configured for real monetary transactions.'
                              : isTest
                              ? 'Test Mode keys are configured for sandbox payments (no real money).'
                              : 'Enter your Razorpay Key ID below to detect environment mode.'}
                          </p>
                        </div>
                      </div>
                      <div>
                        {isLive && (
                          <span className="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                            ● Live Production
                          </span>
                        )}
                        {isTest && (
                          <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800">
                            ● Test Sandbox
                          </span>
                        )}
                        {!isLive && !isTest && (
                          <span className="inline-flex items-center rounded-full bg-default-200 px-2.5 py-1 text-xs font-medium text-default-700">
                            Not Configured
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Form Fields */}
                    <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                      {/* Key ID */}
                      <div className="md:col-span-2">
                        <div className="flex items-center justify-between">
                          <label className="block text-xs font-medium text-default-700">
                            Razorpay Key ID <span className="text-red-500">*</span>
                          </label>
                          {keyId && (
                            <button
                              type="button"
                              onClick={handleCopyKeyId}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:text-blue-700"
                            >
                              {copiedKeyId ? <LuCheck className="size-3 text-emerald-600" /> : <LuCopy className="size-3" />}
                              <span>{copiedKeyId ? 'Copied' : 'Copy'}</span>
                            </button>
                          )}
                        </div>
                        <input
                          type="text"
                          maxLength={255}
                          value={keyId}
                          onChange={e => setKeyId(e.target.value)}
                          placeholder="e.g. rzp_test_xxxxxxxxxxxx or rzp_live_xxxxxxxxxxxx"
                          className="mt-1.5 w-full rounded-lg border border-default-200 bg-white px-3.5 py-2 text-sm text-default-800 outline-none transition focus:border-primary focus:ring-1 focus:ring-blue-600"
                        />
                        <p className="mt-1 text-[11px] text-default-400">
                          Find this in your Razorpay Dashboard under Settings ➔ API Keys.
                        </p>
                      </div>

                      {/* Key Secret */}
                      <div className="md:col-span-2">
                        <div className="flex items-center justify-between">
                          <label className="block text-xs font-medium text-default-700">
                            Razorpay Key Secret <span className="text-red-500">*</span>
                          </label>
                          {keySecret && (
                            <button
                              type="button"
                              onClick={handleCopyKeySecret}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:text-blue-700"
                            >
                              {copiedKeySecret ? <LuCheck className="size-3 text-emerald-600" /> : <LuCopy className="size-3" />}
                              <span>{copiedKeySecret ? 'Copied' : 'Copy Secret'}</span>
                            </button>
                          )}
                        </div>
                        <div className="relative mt-1.5">
                          <input
                            type={showKeySecret ? 'text' : 'password'}
                            maxLength={1024}
                            value={keySecret}
                            onChange={e => setKeySecret(e.target.value)}
                            placeholder="Enter your Razorpay Key Secret"
                            className="w-full rounded-lg border border-default-200 bg-white px-3.5 py-2 pe-16 text-sm text-default-800 outline-none transition focus:border-primary focus:ring-1 focus:ring-blue-600"
                          />
                          <div className="absolute inset-y-0 end-0 flex items-center pe-3 gap-1.5">
                            <button
                              type="button"
                              onClick={() => setShowKeySecret(!showKeySecret)}
                              className="text-default-400 hover:text-default-600 p-1"
                              title={showKeySecret ? 'Hide Key Secret' : 'Show Key Secret'}
                            >
                              {showKeySecret ? <LuEyeOff className="size-4" /> : <LuEye className="size-4" />}
                            </button>
                          </div>
                        </div>
                        <p className="mt-1 text-[11px] text-default-400">
                          Stored with AES-256-GCM encryption. Click the eye icon to reveal or edit.
                        </p>
                      </div>

                      {/* Webhook Secret */}
                      <div className="md:col-span-2">
                        <div className="flex items-center justify-between">
                          <label className="block text-xs font-medium text-default-700">
                            Razorpay Webhook Secret <span className="text-xs text-default-400">(Optional)</span>
                          </label>
                          {webhookSecret && (
                            <button
                              type="button"
                              onClick={handleCopyWebhookSecret}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:text-blue-700"
                            >
                              {copiedWebhookSecret ? <LuCheck className="size-3 text-emerald-600" /> : <LuCopy className="size-3" />}
                              <span>{copiedWebhookSecret ? 'Copied' : 'Copy Secret'}</span>
                            </button>
                          )}
                        </div>
                        <div className="relative mt-1.5">
                          <input
                            type={showWebhookSecret ? 'text' : 'password'}
                            maxLength={1024}
                            value={webhookSecret}
                            onChange={e => setWebhookSecret(e.target.value)}
                            placeholder="Enter webhook secret configured in Razorpay"
                            className="w-full rounded-lg border border-default-200 bg-white px-3.5 py-2 pe-16 text-sm text-default-800 outline-none transition focus:border-primary focus:ring-1 focus:ring-blue-600"
                          />
                          <div className="absolute inset-y-0 end-0 flex items-center pe-3 gap-1.5">
                            <button
                              type="button"
                              onClick={() => setShowWebhookSecret(!showWebhookSecret)}
                              className="text-default-400 hover:text-default-600 p-1"
                              title={showWebhookSecret ? 'Hide Webhook Secret' : 'Show Webhook Secret'}
                            >
                              {showWebhookSecret ? <LuEyeOff className="size-4" /> : <LuEye className="size-4" />}
                            </button>
                          </div>
                        </div>
                        <p className="mt-1 text-[11px] text-default-400">
                          Click the eye icon to reveal or copy the webhook secret.
                        </p>
                      </div>
                    </div>

                    {/* Webhook Endpoint Info */}
                    <div className="rounded-lg border border-dashed border-default-300 bg-default-50/70 p-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-xs font-semibold text-default-800">Your Webhook Endpoint URL</p>
                          <p className="text-[11px] text-default-500">
                            Add this URL to Razorpay Webhooks to automatically confirm paid admissions
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={handleCopyWebhook}
                          className="inline-flex items-center gap-1.5 rounded-md border border-default-200 bg-white px-2.5 py-1 text-xs font-medium text-default-700 shadow-sm transition hover:bg-default-50"
                        >
                          {copiedWebhook ? (
                            <>
                              <LuCheck className="size-3.5 text-emerald-600" />
                              <span className="text-emerald-600">Copied</span>
                            </>
                          ) : (
                            <>
                              <LuCopy className="size-3.5" />
                              <span>Copy URL</span>
                            </>
                          )}
                        </button>
                      </div>

                      <div className="mt-2.5 rounded-md bg-white p-2 font-mono text-xs text-default-800 border border-default-200 break-all select-all">
                        {webhookUrl}
                      </div>

                      <div className="mt-2 text-[11px] text-default-500">
                        <span className="font-semibold text-default-700">Events to subscribe in Razorpay: </span>
                        <code className="rounded bg-default-100 px-1 py-0.5 text-primary">order.paid</code>,{' '}
                        <code className="rounded bg-default-100 px-1 py-0.5 text-primary">payment.captured</code>,{' '}
                        <code className="rounded bg-default-100 px-1 py-0.5 text-primary">payment.failed</code>
                      </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="flex items-center justify-between border-t border-default-200 pt-5">
                      <button
                        type="button"
                        onClick={handleTest}
                        disabled={isTesting || isSaving}
                        className="inline-flex items-center gap-2 rounded-lg border border-default-300 bg-white px-4 py-2 text-xs font-semibold text-default-700 shadow-sm transition hover:bg-default-50 disabled:opacity-50"
                      >
                        {isTesting ? (
                          <>
                            <LuRefreshCw className="size-4 animate-spin text-primary" />
                            <span>Verifying...</span>
                          </>
                        ) : (
                          <>
                            <LuShieldCheck className="size-4 text-primary" />
                            <span>Test Connection</span>
                          </>
                        )}
                      </button>

                      {canSaveGateway && (
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={loadConfig}
                            disabled={isSaving || isTesting}
                            className="rounded-lg px-4 py-2 text-xs font-medium text-default-600 hover:text-default-800"
                          >
                            Discard Changes
                          </button>
                          <button
                            type="button"
                            onClick={handleSave}
                            disabled={isSaving || isTesting}
                            className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-primary/90 disabled:opacity-50"
                          >
                            {isSaving ? (
                              <>
                                <LuRefreshCw className="size-4 animate-spin" />
                                <span>Saving...</span>
                              </>
                            ) : (
                              <span>Save Configuration</span>
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Guide & Instructions Sidebar */}
          <aside className="lg:col-span-4 space-y-5">
            <div className="card border border-default-200">
              <div className="card-body p-5">
                <div className="flex items-center gap-2 text-default-800 mb-3">
                  <LuCircleHelp className="size-4 text-primary" />
                  <h5 className="text-sm font-semibold">How to Setup Razorpay</h5>
                </div>

                <div className="space-y-3.5 text-xs text-default-600">
                  <div className="flex items-start gap-2.5">
                    <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-blue-100 font-semibold text-blue-700 text-[10px]">
                      1
                    </span>
                    <div>
                      <p className="font-semibold text-default-800">Login to Razorpay</p>
                      <p className="text-default-500 mt-0.5">
                        Sign in to your{' '}
                        <a
                          href="https://dashboard.razorpay.com"
                          target="_blank"
                          rel="noreferrer"
                          className="text-primary hover:underline inline-flex items-center gap-0.5"
                        >
                          Razorpay Dashboard <LuExternalLink className="size-3" />
                        </a>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-blue-100 font-semibold text-blue-700 text-[10px]">
                      2
                    </span>
                    <div>
                      <p className="font-semibold text-default-800">Generate API Keys</p>
                      <p className="text-default-500 mt-0.5">
                        Navigate to <strong>Settings ➔ API Keys</strong> and click <strong>Generate Key</strong>.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-blue-100 font-semibold text-blue-700 text-[10px]">
                      3
                    </span>
                    <div>
                      <p className="font-semibold text-default-800">Paste Credentials</p>
                      <p className="text-default-500 mt-0.5">
                        Copy the <strong>Key ID</strong> and <strong>Key Secret</strong> into the form on the left.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-blue-100 font-semibold text-blue-700 text-[10px]">
                      4
                    </span>
                    <div>
                      <p className="font-semibold text-default-800">Verify & Activate</p>
                      <p className="text-default-500 mt-0.5">
                        Click <strong>Test Connection</strong> to check live connectivity, then enable the toggle to activate.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="mt-5 rounded-lg bg-blue-50/70 border border-blue-100 p-3 text-xs text-blue-900">
                  <p className="font-semibold">Student Admission Flow</p>
                  <p className="mt-1 text-[11px] text-blue-800 leading-relaxed">
                    Once active, applicants can pay the course admission fee directly via UPI, Credit/Debit cards, Net Banking, or Wallets at the time of admission.
                  </p>
                </div>
              </div>
            </div>
          </aside>
        </div>
      </main>
    </>
  );
};

export default PaymentGatewayPage;
