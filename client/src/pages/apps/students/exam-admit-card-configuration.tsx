import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  LuArrowLeft,


  LuSave,
} from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import {
  DEFAULT_ADMIT_CARD_AVAILABILITY_SETTINGS,
  getAdmitCardAvailability,
  saveAdmitCardAvailability,
  type AdmitCardAvailabilitySettings,
} from '@/services/admitCardAllocationService';
import { showError, showSuccess } from '@/utils/swal';

const ExamAdmitCardConfiguration = () => {
  const { examId = '' } = useParams<{ examId: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const batchId = searchParams.get('batch_id') || null;
  const examTitle = searchParams.get('title') || 'Examination';
  const [settings, setSettings] = useState<AdmitCardAvailabilitySettings>(
    DEFAULT_ADMIT_CARD_AVAILABILITY_SETTINGS
  );
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [validationError, setValidationError] = useState('');

  const loadSettings = useCallback(async () => {
    if (!examId) {
      setError('Select an examination before configuring admit card availability.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');
    try {
      const savedSettings = await getAdmitCardAvailability(examId, batchId);
      setSettings(savedSettings);
    } catch (reason) {
      const message =
        reason instanceof Error
          ? reason.message
          : 'Unable to load admit card availability settings.';
      setError(message);
      void showError('Load Failed', message);
    } finally {
      setLoading(false);
    }
  }, [batchId, examId]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const handleSave = async () => {
    setValidationError('');
    if (
      settings.enabled &&
      settings.availability_mode === 'scheduled' &&
      !settings.available_from
    ) {
      setValidationError('Select the date when admit cards become available.');
      return;
    }
    if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(settings.available_time)) {
      setValidationError('Enter a valid time when admit cards become available.');
      return;
    }
    if (
      settings.available_from &&
      settings.download_deadline &&
      settings.download_deadline < settings.available_from
    ) {
      setValidationError('The download deadline must be on or after the availability date.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const savedSettings = await saveAdmitCardAvailability(examId, batchId, {
        ...settings,
        manual_published:
          settings.enabled && settings.availability_mode === 'manual',
      });
      setSettings(savedSettings);
      void showSuccess('Configuration Saved', 'Admit card availability settings have been saved.');
    } catch (reason) {
      const message =
        reason instanceof Error
          ? reason.message
          : 'Unable to save admit card availability settings.';
      setError(message);
      void showError('Save Failed', message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageMeta title="Admit Card Configuration | Examination" />
      <main className="space-y-5">
        <div className="flex flex-wrap items-start justify-end gap-3">
        </div>

        {error && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            <span>{error}</span>
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadSettings()}
              className="btn h-8 border border-red-200 bg-white px-3 text-xs text-red-700 disabled:opacity-50"
            >
              Retry
            </button>
          </div>
        )}

        {loading ? (
          <div className="card p-5 text-sm text-default-500">
            Loading admit card settings...
          </div>
        ) : (
          <>
            <section className="card space-y-5 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-semibold text-default-900">{examTitle}</h2>
                  <p className="mt-1 text-sm text-default-500">
                    Choose whether admit cards are generated and when they become available.
                  </p>
                </div>
                <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                  Recommended
                </span>
              </div>

              <fieldset disabled={Boolean(error)} className="space-y-5">
                <fieldset className="space-y-3">
                  <legend className="mb-2 text-sm font-semibold text-default-800">
                    Enable Admit Card
                  </legend>
                  <label className="flex cursor-pointer items-center gap-2.5 text-sm text-default-700">
                    <input
                      type="radio"
                      name="admit-card-enabled"
                      className="size-4 accent-primary"
                      checked={settings.enabled}
                      onChange={() => setSettings(current => ({ ...current, enabled: true }))}
                    />
                    Yes, generate admit cards
                  </label>
                  <label className="flex cursor-pointer items-center gap-2.5 text-sm text-default-700">
                    <input
                      type="radio"
                      name="admit-card-enabled"
                      className="size-4 accent-primary"
                      checked={!settings.enabled}
                      onChange={() => setSettings(current => ({ ...current, enabled: false }))}
                    />
                    No, admit card not required
                  </label>
                </fieldset>

                {settings.enabled && (
                  <>
                    <hr className="border-default-200" />
                    <fieldset className="space-y-3">
                      <legend className="mb-2 text-sm font-semibold text-default-800">
                        Admit Card Availability
                      </legend>
                      <label className="flex cursor-pointer items-center gap-2.5 text-sm text-default-700">
                        <input
                          type="radio"
                          name="admit-card-availability-mode"
                          className="size-4 accent-primary"
                          checked={settings.availability_mode === 'scheduled'}
                          onChange={() =>
                            setSettings(current => ({
                              ...current,
                              availability_mode: 'scheduled',
                              manual_published: false,
                            }))
                          }
                        />
                        Schedule availability
                      </label>
                      <label className="flex cursor-pointer items-center gap-2.5 text-sm text-default-700">
                        <input
                          type="radio"
                          name="admit-card-availability-mode"
                          className="size-4 accent-primary"
                          checked={settings.availability_mode === 'manual'}
                          onChange={() =>
                            setSettings(current => ({
                              ...current,
                              availability_mode: 'manual',
                              manual_published: true,
                            }))
                          }
                        />
                        Publish manually
                      </label>
                    </fieldset>

                    {settings.availability_mode === 'scheduled' && (
                      <div className="grid gap-4 sm:grid-cols-2">
                        <label className="block text-sm font-medium text-default-800">
                          Available From
                          <input
                            type="date"
                            className="form-input mt-1.5 w-full"
                            value={settings.available_from || ''}
                            onChange={event =>
                              setSettings(current => ({
                                ...current,
                                available_from: event.target.value || null,
                              }))
                            }
                          />
                        </label>
                        <label className="block text-sm font-medium text-default-800">
                          Available Time
                          <input
                            type="time"
                            className="form-input mt-1.5 w-full"
                            required
                            value={settings.available_time}
                            onChange={event =>
                              setSettings(current => ({
                                ...current,
                                available_time: event.target.value,
                              }))
                            }
                          />
                        </label>
                        <label className="block text-sm font-medium text-default-800 sm:col-span-2">
                          Download Deadline (Optional)
                          <input
                            type="date"
                            className="form-input mt-1.5 w-full"
                            value={settings.download_deadline || ''}
                            onChange={event =>
                              setSettings(current => ({
                                ...current,
                                download_deadline: event.target.value || null,
                              }))
                            }
                          />
                        </label>
                      </div>
                    )}

                    <div className="space-y-3 border-t border-default-200 pt-4">
                      <h3 className="text-sm font-semibold text-default-800">
                        Additional Settings
                      </h3>
                      <label className="flex cursor-pointer items-center gap-2.5 text-sm text-default-700">
                        <input
                          type="checkbox"
                          className="size-4 rounded accent-primary"
                          checked={settings.allow_download}
                          onChange={event =>
                            setSettings(current => ({
                              ...current,
                              allow_download: event.target.checked,
                            }))
                          }
                        />
                        Allow students to download admit card
                      </label>
                      <label className="flex cursor-pointer items-center gap-2.5 text-sm text-default-700">
                        <input
                          type="checkbox"
                          className="size-4 rounded accent-primary"
                          checked={settings.notify_students}
                          onChange={event =>
                            setSettings(current => ({
                              ...current,
                              notify_students: event.target.checked,
                            }))
                          }
                        />
                        Notify students when admit card becomes available
                      </label>
                      <label className="flex cursor-pointer items-center gap-2.5 text-sm text-default-700">
                        <input
                          type="checkbox"
                          className="size-4 rounded accent-primary"
                          checked={settings.allow_redownload}
                          onChange={event =>
                            setSettings(current => ({
                              ...current,
                              allow_redownload: event.target.checked,
                            }))
                          }
                        />
                        Allow admit card re-download
                      </label>
                    </div>
                  </>
                )}
              </fieldset>
            </section>

            {validationError && (
              <p
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
              >
                {validationError}
              </p>
            )}
            <footer className="flex flex-wrap justify-end gap-3">
              <button
                type="button"
                onClick={() => navigate('/students/exams')}
                className="btn border border-default-200 bg-white text-default-700"
              >
                <LuArrowLeft className="me-1.5 size-4" />
                Back to Exams
              </button>
              <button
                type="button"
                onClick={() => void handleSave()}
                disabled={saving || Boolean(error)}
                className="btn inline-flex items-center bg-primary text-white disabled:opacity-60"
              >
                <LuSave className="me-1.5 size-4" />
                {saving ? 'Saving...' : 'Save Configuration'}
              </button>
            </footer>
          </>
        )}
      </main>
    </>
  );
};

export default ExamAdmitCardConfiguration;
