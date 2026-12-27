import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  LuCalendarDays,

  LuEye,
  LuIdCard,
  LuPencil,
  LuPlus,
  LuTrash2,
  LuX,
} from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import AdmitCardPreviewCard from '@/components/AdmitCardPreviewCard';
import {
  ADMIT_CARD_TEMPLATES,
  deleteAdmitCardTemplate,
  getAdmitCardTemplates,
  resolveAdmitCardThemeColors,
  type AdmitCardTemplateRecord,
} from '@/services/admitCardAllocationService';
import { showConfirm, showError, showSuccess } from '@/utils/swal';

const formatDate = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Recently updated'
    : date.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' });
};

const AdmitCardTemplates = () => {
  const [templates, setTemplates] = useState<AdmitCardTemplateRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [previewTemplate, setPreviewTemplate] = useState<AdmitCardTemplateRecord | null>(null);

  useEffect(() => {
    let active = true;
    getAdmitCardTemplates()
      .then(items => {
        if (active) setTemplates(items);
      })
      .catch(reason => {
        if (active) {
          setError(
            reason instanceof Error ? reason.message : 'Unable to load admit card templates.'
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!previewTemplate) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPreviewTemplate(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [previewTemplate]);

  const handleDelete = async (template: AdmitCardTemplateRecord) => {
    const confirmed = await showConfirm(
      'Delete admit card template?',
      'This template will be permanently deleted.',
      'Delete Template'
    );
    if (!confirmed) return;

    try {
      await deleteAdmitCardTemplate(template.id);
      setTemplates(current => current.filter(item => item.id !== template.id));
      setError('');
      void showSuccess('Template Deleted', 'The template was deleted.');
    } catch (reason) {
      const message =
        reason instanceof Error ? reason.message : 'Unable to delete admit card template.';
      setError(message);
      void showError('Delete Failed', message);
    }
  };

  return (
    <>
      <PageMeta title="Admit Card Templates | Examination" />
      <main className="space-y-5">
        <div className="flex flex-col justify-end gap-4 sm:flex-row sm:items-center">
          <Link
            to="/academics/admit-card-configuration/create"
            className="btn shrink-0 bg-primary text-white"
          >
            <LuPlus className="mr-2 size-4" />
            New Template
          </Link>
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {error}
          </p>
        )}

        {loading ? (
          <p className="py-12 text-center text-sm text-default-500">
            Loading admit card templates...
          </p>
        ) : error && templates.length === 0 ? null : (
          <>
            {templates.length === 0 ? (
              <section className="rounded-xl border border-dashed border-default-300 bg-white px-5 py-12 text-center">
                <LuIdCard className="mx-auto size-10 text-default-300" />
                <h2 className="mt-3 text-base font-semibold text-default-800">
                  No admit card templates yet
                </h2>
                <p className="mt-1 text-sm text-default-500">
                  Create a template to customize its theme, text, and preview.
                </p>
                <Link
                  to="/academics/admit-card-configuration/create"
                  className="btn mt-4 bg-primary text-white"
                >
                  <LuPlus className="mr-2 size-4" />
                  Create Admit Card Template
                </Link>
              </section>
            ) : (
              <section
                aria-label="Saved admit card templates"
                className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-3"
              >
                {templates.map(template => {
                  const theme = ADMIT_CARD_TEMPLATES.find(
                    item => item.key === template.template_key
                  );
                  return (
                    <article
                      key={template.id}
                      className="overflow-hidden border border-default-200 bg-white shadow-sm"
                    >
                      <div className="p-3.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h2
                              className="truncate text-sm font-semibold text-default-900"
                              title={template.name}
                            >
                              {template.name}
                            </h2>
                            <p className="mt-1 text-xs text-default-500">
                              {theme?.name || 'Admit Card'} Template
                            </p>
                          </div>
                          <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-700">
                            Saved
                          </span>
                        </div>
                        <p className="mt-3 flex items-center gap-1.5 border-t border-default-100 pt-2.5 text-xs text-default-500">
                          <LuCalendarDays className="size-3.5" />
                          {formatDate(template.updated_at)}
                          <span className="ml-auto flex items-center gap-1.5">
                            <span
                              className="size-3 rounded-full border border-default-200"
                              style={{
                                backgroundColor: resolveAdmitCardThemeColors(
                                  template.template_key,
                                  template.custom_theme_colors
                                ).accent,
                              }}
                              aria-label="Theme accent color"
                            />
                            <span
                              className="size-3 rounded-full border border-default-200"
                              style={{
                                backgroundColor: resolveAdmitCardThemeColors(
                                  template.template_key,
                                  template.custom_theme_colors
                                ).surface,
                              }}
                              aria-label="Theme panel color"
                            />
                          </span>
                        </p>
                        <div className="mt-3 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setPreviewTemplate(template)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3.5 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50 disabled:opacity-50 whitespace-nowrap"
                          >
                            <LuEye className="size-3.5" />
                            Preview
                          </button>
                          <Link
                            to={`/academics/admit-card-configuration/${encodeURIComponent(template.id)}/edit`}
                            className="btn h-8 gap-1.5 border border-primary bg-white px-2.5 text-xs text-primary hover:bg-primary/5"
                          >
                            <LuPencil className="size-3.5" />
                            Edit
                          </Link>
                          <button
                            type="button"
                            onClick={() => void handleDelete(template)}
                            aria-label={`Delete ${template.name}`}
                            title="Delete template"
                            className="inline-flex size-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                          >
                                  <LuTrash2 className="size-4" />
                                </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </section>
            )}
          </>
        )}

        {previewTemplate && (
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4"
            onMouseDown={event => {
              if (event.target === event.currentTarget) setPreviewTemplate(null);
            }}
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="admit-card-preview-title"
              className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-xl bg-white p-4 shadow-xl sm:p-6"
            >
              <header className="mb-4 flex items-center justify-between gap-3">
                <div>
                  <h2 id="admit-card-preview-title" className="font-semibold text-default-900">
                    {previewTemplate.name}
                  </h2>
                  <p className="mt-0.5 text-sm text-default-500">Admit card preview</p>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewTemplate(null)}
                  aria-label="Close preview"
                  className="btn size-9 border border-default-200 bg-white p-0 text-default-600"
                >
                  <LuX className="size-4" />
                </button>
              </header>
              <AdmitCardPreviewCard template={previewTemplate} />
              <div className="mt-4 flex justify-end">
                <Link
                  to={`/academics/admit-card-configuration/${encodeURIComponent(previewTemplate.id)}/edit`}
                  className="btn bg-primary text-white"
                >
                  <LuPencil className="mr-2 size-4" />
                  Edit Template
                </Link>
              </div>
            </section>
          </div>
        )}
      </main>
    </>
  );
};

export default AdmitCardTemplates;
