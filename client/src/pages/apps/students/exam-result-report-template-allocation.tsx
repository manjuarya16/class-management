import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { LuArrowLeft, LuCheck, LuSave } from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import { SearchableSelect } from '@/components/SearchableSelect';
import ResultReportTemplatePreview from '@/components/ResultReportTemplatePreview';
import {
  RESULT_REPORT_TEMPLATES,
  assignExamResultReportTemplate,
  getExamResultReportTemplate,
  getResultReportTemplates,
  type ResultReportTemplateAllocation,
  type ResultReportTemplateRecord,
} from '@/services/examResultReportTemplateService';
import { getStudentExams } from '@/store/studentStore';
import type { StudentExamSchedule } from '@/interfaces/studentInterface';
import { showError, showSuccess } from '@/utils/swal';

const ExamResultReportTemplateAllocation = () => {
  const { examId } = useParams<{ examId: string }>();
  const [searchParams] = useSearchParams();
  const batchId = searchParams.get('batch_id') || null;
  const [exam, setExam] = useState<StudentExamSchedule | null>(null);
  const [templates, setTemplates] = useState<ResultReportTemplateRecord[]>([]);
  const [allocation, setAllocation] = useState<ResultReportTemplateAllocation>(null);
  const [selectedId, setSelectedId] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!examId) {
      setError('An exam must be selected before allocating a result report template.');
      setLoading(false);
      return;
    }
    let active = true;
    Promise.all([
      getStudentExams(),
      getResultReportTemplates(),
      getExamResultReportTemplate(examId, batchId),
    ])
      .then(([exams, savedTemplates, savedAllocation]) => {
        if (!active) return;
        const selectedExam = exams.find(item => item.id === examId);
        if (!selectedExam) {
          setError('The selected exam could not be found.');
          return;
        }
        setExam(selectedExam);
        setTemplates(savedTemplates);
        setAllocation(savedAllocation);
        setSelectedId(savedAllocation?.id || '');
      })
      .catch(reason => {
        if (!active) return;
        setError(reason instanceof Error ? reason.message : 'Unable to load exam templates.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [examId, batchId]);

  const selectedTemplate = templates.find(item => item.id === selectedId) || null;
  const hasChanges = selectedId !== (allocation?.id || '');

  const handleSave = async () => {
    if (!examId || !selectedTemplate) {
      setError('Select a saved result report template first.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await assignExamResultReportTemplate(examId, selectedTemplate.id, batchId);
      setAllocation(selectedTemplate);
      setSelectedId(selectedTemplate.id);
      void showSuccess(
        'Template Allocated',
        'The result report template was assigned to this exam.'
      );
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Unable to allocate template.';
      setError(message);
      void showError('Allocation Failed', message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageMeta title="Allocate Result Report Template | Examination" />
      <main className="space-y-5">
        <div className="flex flex-col justify-end gap-4 sm:flex-row sm:items-center">
          <Link
            to="/students/exams"
            className="btn shrink-0 border border-default-200 bg-white text-default-700"
          >
            <LuArrowLeft className="mr-2 size-4" /> Back to Exams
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
            Loading exam and templates...
          </p>
        ) : exam ? (
          <section className="grid items-start gap-5 lg:grid-cols-12">
            <article className="card p-5 lg:col-span-4">
              <h2 className="text-sm font-semibold text-default-900">Selected Exam</h2>
              <h3 className="mt-3 text-lg font-semibold text-default-900">{exam.title}</h3>
              <dl className="mt-4 grid grid-cols-2 gap-2.5 border-t border-default-100 pt-4">
                {[
                  ['Course', exam.course_name || '—'],
                  ['Examination', exam.exam_category_name || '—'],
                  ['Academic Year', exam.academic_year || '—'],
                  ['Batch', exam.batch_name || 'All batches'],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-md bg-default-50 px-3 py-2">
                    <dt className="text-[10px] font-medium uppercase tracking-wide text-default-500">
                      {label}
                    </dt>
                    <dd className="mt-1 text-xs font-semibold text-default-800">{value}</dd>
                  </div>
                ))}
              </dl>
              <div className="mt-4 rounded-lg border border-default-200 bg-default-50 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-default-500">
                  Current Allocation
                </p>
                {allocation ? (
                  <p className="mt-1.5 flex items-center gap-1.5 text-sm font-semibold text-emerald-700">
                    <LuCheck className="size-4" /> {allocation.name}
                  </p>
                ) : (
                  <p className="mt-1.5 text-xs text-default-600">
                    No template assigned. Reports use the default design.
                  </p>
                )}
              </div>
            </article>

            <section className="card p-5 lg:col-span-8">
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-default-900">Choose a Template</h2>
                  <p className="mt-1 text-xs text-default-500">
                    The selection will be used in the student report page and its PDF.
                  </p>
                </div>
                <Link
                  to="/academics/result-report-templates"
                  className="text-xs font-medium text-primary hover:underline"
                >
                  Manage templates
                </Link>
              </div>

              {templates.length === 0 ? (
                <div className="rounded-lg border border-dashed border-default-300 px-4 py-10 text-center">
                  <p className="text-sm font-medium text-default-800">
                    No saved templates available
                  </p>
                  <p className="mt-1 text-xs text-default-500">
                    Create a template before assigning it to this exam.
                  </p>
                  <Link
                    to="/academics/result-report-templates/create"
                    className="btn mt-4 bg-primary text-white"
                  >
                    Create Result Report Template
                  </Link>
                </div>
              ) : (
                <>
                  <label className="block max-w-xl text-sm font-medium text-default-800">
                    Select a saved template
                    <SearchableSelect
                      className="form-select mt-1.5 w-full"
                      value={selectedId}
                      onChange={event => setSelectedId(event.target.value)}
                      disabled={saving}
                    >
                      <option value="">Choose a result report template</option>
                      {templates.map(template => (
                        <option key={template.id} value={template.id}>
                          {template.name} —{' '}
                          {RESULT_REPORT_TEMPLATES.find(item => item.key === template.template_key)
                            ?.name || 'Result Report'}
                        </option>
                      ))}
                    </SearchableSelect>
                  </label>

                  {selectedTemplate && (
                    <div className="mt-4 rounded-lg border border-default-200 bg-default-50 p-3 sm:p-4">
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-semibold text-default-800">
                            {selectedTemplate.name}
                          </h3>
                          <p className="mt-0.5 text-xs text-default-500">
                            {
                              RESULT_REPORT_TEMPLATES.find(
                                item => item.key === selectedTemplate.template_key
                              )?.description
                            }
                          </p>
                        </div>
                        {allocation?.id === selectedTemplate.id && (
                          <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold text-emerald-700">
                            Currently Assigned
                          </span>
                        )}
                      </div>
                      <ResultReportTemplatePreview template={selectedTemplate} />
                    </div>
                  )}

                  <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-default-100 pt-4">
                    <p className="text-xs text-default-500">
                      {selectedTemplate
                        ? `Selected: ${selectedTemplate.name}`
                        : 'Select a template to continue.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleSave()}
                      disabled={saving || !selectedTemplate || !hasChanges}
                      className="btn bg-primary text-white disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <LuSave className="mr-2 size-4" />
                      {saving ? 'Allocating...' : 'Allocate Template'}
                    </button>
                  </div>
                </>
              )}
            </section>
          </section>
        ) : null}
      </main>
    </>
  );
};

export default ExamResultReportTemplateAllocation;
