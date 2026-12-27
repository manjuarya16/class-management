import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { LuSave } from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import { SearchableSelect } from '@/components/SearchableSelect';
import ResultReportTemplatePreview from '@/components/ResultReportTemplatePreview';
import {
  DEFAULT_RESULT_REPORT_TEXT,
  DEFAULT_RESULT_REPORT_THEME_COLORS_BY_KEY,
  RESULT_REPORT_TEMPLATES,
  createResultReportTemplate,
  getResultReportTemplate,
  resolveResultReportThemeColors,
  updateResultReportTemplate,
  type ResultReportTemplateKey,
  type ResultReportTextConfig,
  type ResultReportThemeColors,
} from '@/services/examResultReportTemplateService';
import { showError, showSuccess } from '@/utils/swal';

const labelFields: {
  key: Exclude<keyof ResultReportTextConfig, 'showRank' | 'showAttendance'>;
  label: string;
}[] = [
  { key: 'reportTitle', label: 'Report title' },
  { key: 'summaryHeading', label: 'Summary section heading' },
  { key: 'subjectTableHeading', label: 'Subject table heading' },
  { key: 'totalMarksLabel', label: 'Total marks label' },
  { key: 'percentageLabel', label: 'Percentage label' },
  { key: 'gradeLabel', label: 'Overall grade label' },
  { key: 'rankLabel', label: 'Rank label' },
  { key: 'attendanceLabel', label: 'Attendance label' },
  { key: 'resultLabel', label: 'Result label' },
];

const ResultReportTemplateEditor = () => {
  const { templateId } = useParams<{ templateId: string }>();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [templateKey, setTemplateKey] = useState<ResultReportTemplateKey>('classic');
  const [textConfig, setTextConfig] = useState<ResultReportTextConfig>({
    ...DEFAULT_RESULT_REPORT_TEXT,
  });
  const [themeColors, setThemeColors] = useState<ResultReportThemeColors>({
    ...DEFAULT_RESULT_REPORT_THEME_COLORS_BY_KEY.classic,
  });
  const [loading, setLoading] = useState(Boolean(templateId));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [nameError, setNameError] = useState('');

  useEffect(() => {
    if (!templateId) return;
    let active = true;
    getResultReportTemplate(templateId)
      .then(template => {
        if (!active) return;
        setName(template.name);
        setTemplateKey(template.template_key);
        setTextConfig({ ...DEFAULT_RESULT_REPORT_TEXT, ...template.text_config });
        setThemeColors(
          resolveResultReportThemeColors(template.template_key, template.custom_theme_colors)
        );
      })
      .catch(reason => {
        if (!active) return;
        const message = reason instanceof Error ? reason.message : 'Unable to load template.';
        setError(message);
        void showError('Load Failed', message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [templateId]);

  const handleTemplateKeyChange = (nextKey: ResultReportTemplateKey) => {
    setTemplateKey(nextKey);
    setThemeColors({ ...DEFAULT_RESULT_REPORT_THEME_COLORS_BY_KEY[nextKey] });
  };

  const handleSave = async () => {
    setError('');
    if (!name.trim()) {
      setNameError('Enter a name for this result report template.');
      return;
    }
    setNameError('');
    setSaving(true);
    try {
      const input = {
        name: name.trim(),
        template_key: templateKey,
        text_config: textConfig,
        custom_theme_colors: themeColors,
      };
      if (templateId) {
        await updateResultReportTemplate(templateId, input);
        void showSuccess('Template Updated', 'The result report template was updated.');
      } else {
        await createResultReportTemplate(input);
        void showSuccess('Template Created', 'The result report template was created.');
      }
      navigate('/academics/result-report-templates');
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Unable to save template.';
      setError(message);
      void showError('Save Failed', message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageMeta title={`${templateId ? 'Edit' : 'Create'} Result Report Template | Examination`} />
      <main className="space-y-5">
        {error && (
          <p
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {error}
          </p>
        )}

        {loading ? (
          <p className="py-12 text-center text-sm text-default-500">Loading template...</p>
        ) : (
          <div className="grid items-start gap-5 xl:grid-cols-12">
            <section className="card space-y-5 p-5 xl:col-span-7">
              <label className="block text-sm font-medium text-default-800">
                Template name
                <input
                  className="form-input mt-1.5 w-full"
                  value={name}
                  onChange={event => {
                    setName(event.target.value);
                    if (event.target.value.trim()) setNameError('');
                  }}
                  maxLength={100}
                  placeholder="e.g. Annual Exam Result"
                  disabled={saving}
                  aria-invalid={Boolean(nameError)}
                  aria-describedby={nameError ? 'result-report-template-name-error' : undefined}
                />
                {nameError && (
                  <span
                    id="result-report-template-name-error"
                    className="mt-1.5 block text-xs font-normal text-red-600"
                    role="alert"
                  >
                    {nameError}
                  </span>
                )}
              </label>

              <label className="block text-sm font-medium text-default-800">
                Design
                <SearchableSelect
                  className="form-select mt-1.5 w-full"
                  value={templateKey}
                  onChange={event => {
                    const selected = RESULT_REPORT_TEMPLATES.find(
                      item => item.key === event.target.value
                    );
                    if (selected) handleTemplateKeyChange(selected.key);
                  }}
                  disabled={saving}
                >
                  {RESULT_REPORT_TEMPLATES.map(item => (
                    <option key={item.key} value={item.key}>
                      {item.name} — {item.description}
                    </option>
                  ))}
                </SearchableSelect>
              </label>

              <section>
                <h2 className="text-sm font-semibold text-default-900">Report labels</h2>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {labelFields.map(field => (
                    <label key={field.key} className="block text-xs font-medium text-default-700">
                      {field.label}
                      <input
                        className="form-input mt-1 w-full text-sm"
                        value={textConfig[field.key]}
                        onChange={event =>
                          setTextConfig(current => ({
                            ...current,
                            [field.key]: event.target.value,
                          }))
                        }
                        maxLength={100}
                        disabled={saving}
                      />
                    </label>
                  ))}
                </div>
              </section>

              <section>
                <h2 className="text-sm font-semibold text-default-900">Display options</h2>
                <div className="mt-3 flex flex-wrap gap-4">
                  {(
                    [
                      ['showRank', 'Include rank'],
                      ['showAttendance', 'Include attendance'],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="flex items-center gap-2 text-sm text-default-700">
                      <input
                        type="checkbox"
                        className="form-checkbox"
                        checked={textConfig[key]}
                        onChange={event =>
                          setTextConfig(current => ({ ...current, [key]: event.target.checked }))
                        }
                        disabled={saving}
                      />
                      {label}
                    </label>
                  ))}
                </div>
              </section>

              <section>
                <h2 className="text-sm font-semibold text-default-900">Theme colors</h2>
                <div className="mt-3 flex flex-wrap gap-5">
                  {(
                    [
                      ['accent', 'Accent color'],
                      ['surface', 'Panel color'],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="flex items-center gap-2 text-sm text-default-700">
                      {label}
                      <input
                        type="color"
                        value={themeColors[key]}
                        onChange={event =>
                          setThemeColors(current => ({ ...current, [key]: event.target.value }))
                        }
                        aria-label={label}
                        disabled={saving}
                      />
                    </label>
                  ))}
                </div>
              </section>

              <div className="flex flex-wrap justify-end gap-2 border-t border-default-100 pt-4">
                <Link
                  to="/academics/result-report-templates"
                  className="btn border border-default-200 bg-white text-default-700"
                >
                  Cancel
                </Link>
                <button
                  type="button"
                  onClick={() => void handleSave()}
                  disabled={saving}
                  className="btn bg-primary text-white disabled:opacity-50"
                >
                  <LuSave className="mr-2 size-4" />
                  {saving ? 'Saving...' : templateId ? 'Save Changes' : 'Create Template'}
                </button>
              </div>
            </section>

            <aside className="space-y-2 xl:sticky xl:top-5 xl:col-span-5">
              <h2 className="text-sm font-semibold text-default-900">Live preview</h2>
              <ResultReportTemplatePreview
                template={{
                  template_key: templateKey,
                  text_config: textConfig,
                  custom_theme_colors: themeColors,
                }}
              />
            </aside>
          </div>
        )}
      </main>
    </>
  );
};

export default ResultReportTemplateEditor;
