import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { LuArrowLeft, LuCheck, LuIdCard, LuSave } from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import { SearchableSelect } from '@/components/SearchableSelect';
import AdmitCardPreviewCard from '@/components/AdmitCardPreviewCard';
import {
  ADMIT_CARD_TEMPLATES,
  assignAdmitCardTemplate,
  getAdmitCardAllocation,
  getAdmitCardTemplates,
  type AdmitCardAllocation,
  type AdmitCardTemplateRecord,
} from '@/services/admitCardAllocationService';
import {
  getSystemSettings,
  type InstituteSystemSettingsPayload,
} from '@/services/systemSettingsService';
import { getStudentExams } from '@/store/studentStore';
import type { StudentExamSchedule } from '@/interfaces/studentInterface';
import { showError, showSuccess } from '@/utils/swal';

const ExamAdmitCardAllocation = () => {
  const { examId } = useParams<{ examId: string }>();
  const [searchParams] = useSearchParams();
  const batchId = searchParams.get('batch_id') || null;
  const [exam, setExam] = useState<StudentExamSchedule | null>(null);
  const [templates, setTemplates] = useState<AdmitCardTemplateRecord[]>([]);
  const [allocation, setAllocation] = useState<AdmitCardAllocation | null>(null);
  const [instituteProfile, setInstituteProfile] =
    useState<InstituteSystemSettingsPayload['institute_profile']>(null);
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!examId) {
      setError('An exam must be selected before allocating an admit card template.');
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    setError('');
    getSystemSettings()
      .then(settings => {
        if (active) setInstituteProfile(settings.institute_profile);
      })
      .catch(reason => {
        if (active) {
          void showError(
            'Preview Details Unavailable',
            reason instanceof Error ? reason.message : 'Unable to load institute details.'
          );
        }
      });
    Promise.all([
      getStudentExams(),
      getAdmitCardTemplates(),
      getAdmitCardAllocation(examId, batchId),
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
        setSelectedTemplateId(savedAllocation?.template_id || '');
      })
      .catch(reason => {
        if (!active) return;
        const message =
          reason instanceof Error ? reason.message : 'Unable to load exam template allocation.';
        setError(message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [examId, batchId]);

  const selectedTemplate = templates.find(template => template.id === selectedTemplateId) || null;
  const assignedTemplate = allocation?.template_id
    ? templates.find(template => template.id === allocation.template_id) || null
    : null;
  const hasChanges = selectedTemplateId !== (allocation?.template_id || '');

  const handleSave = async () => {
    if (!examId || !selectedTemplate) {
      setError('Select a saved admit card template first.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const savedAllocation = await assignAdmitCardTemplate(examId, selectedTemplate.id, batchId);
      setAllocation(savedAllocation);
      setSelectedTemplateId(savedAllocation.template_id || selectedTemplate.id);
      void showSuccess('Template Allocated', 'The admit card template was assigned to this exam.');
    } catch (reason) {
      const message =
        reason instanceof Error ? reason.message : 'Unable to allocate admit card template.';
      setError(message);
      void showError('Allocation Failed', message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageMeta title="Allocate Admit Card Template | Examination" />
      <main className="space-y-5">
        <div className="flex flex-col justify-end gap-4 sm:flex-row sm:items-center">
          <Link
            to="/students/exams"
            className="btn shrink-0 border border-default-200 bg-white text-default-700"
          >
            <LuArrowLeft className="mr-2 size-4" />
            Back to Exams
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
          <>
            <section className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
              <article className="card p-5 lg:col-span-4">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="text-sm font-semibold text-default-900">Selected Exam</h2>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold capitalize ${
                      exam.status === 'draft'
                        ? 'bg-amber-50 text-amber-700'
                        : 'bg-emerald-50 text-emerald-700'
                    }`}
                  >
                    {exam.status === 'draft' ? 'Draft' : exam.exam_status || exam.status}
                  </span>
                </div>
                <h3 className="mt-3 break-words text-lg font-semibold leading-6 text-default-900">
                  {exam.title}
                </h3>
                <dl className="mt-4 grid grid-cols-2 gap-2.5 border-t border-default-100 pt-4">
                  {[
                    ['Course', exam.course_name || '—'],
                    ['Examination', exam.exam_category_name || '—'],
                    ['Academic Year', exam.academic_year || '—'],
                    ['Batch', exam.batch_name || 'All batches'],
                  ].map(([label, value]) => (
                    <div key={label} className="min-w-0 rounded-md bg-default-50 px-3 py-2">
                      <dt className="text-[10px] font-medium uppercase tracking-wide text-default-500">
                        {label}
                      </dt>
                      <dd className="mt-1 break-words text-xs font-semibold text-default-800">
                        {value}
                      </dd>
                    </div>
                  ))}
                </dl>

                <div className="mt-4 rounded-lg border border-default-200 bg-default-50 p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-default-500">
                    Current Allocation
                  </p>
                  {assignedTemplate ? (
                    <p className="mt-1.5 flex items-center gap-1.5 text-sm font-semibold text-emerald-700">
                      <LuCheck className="size-4 shrink-0" />
                      <span className="break-words">{assignedTemplate.name}</span>
                    </p>
                  ) : allocation?.template_key ? (
                    <p className="mt-1.5 text-xs leading-5 text-default-700">
                      Previous{' '}
                      {ADMIT_CARD_TEMPLATES.find(item => item.key === allocation.template_key)
                        ?.name || 'admit card'}{' '}
                      design assigned. Choose a saved template to replace it.
                    </p>
                  ) : (
                    <p className="mt-1.5 text-xs text-default-600">No template assigned yet.</p>
                  )}
                </div>
              </article>

              <section className="card p-5 lg:col-span-8">
                <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-default-900">Choose a Template</h2>
                    <p className="mt-1 text-xs text-default-500">
                      The selected template will be used for this exam's admit cards.
                    </p>
                  </div>
                  <Link
                    to="/academics/admit-card-configuration"
                    className="text-xs font-medium text-primary hover:underline"
                  >
                    Manage templates
                  </Link>
                </div>

                {templates.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-default-300 px-4 py-10 text-center">
                    <LuIdCard className="mx-auto size-9 text-default-300" />
                    <p className="mt-2 text-sm font-medium text-default-800">
                      No saved templates available
                    </p>
                    <p className="mt-1 text-xs text-default-500">
                      Create a template before allocating one to this exam.
                    </p>
                    <Link
                      to="/academics/admit-card-configuration/create"
                      className="btn mt-4 bg-primary text-white"
                    >
                      Create Admit Card Template
                    </Link>
                  </div>
                ) : (
                  <div>
                    <label className="block max-w-xl text-sm font-medium text-default-800">
                      Select a saved template
                      <SearchableSelect
                        className="form-select mt-1.5 w-full"
                        value={selectedTemplateId}
                        onChange={event => setSelectedTemplateId(event.target.value)}
                        disabled={saving}
                      >
                        <option value="">Choose an admit card template</option>
                        {templates.map(template => {
                          const theme = ADMIT_CARD_TEMPLATES.find(
                            item => item.key === template.template_key
                          );
                          return (
                            <option key={template.id} value={template.id}>
                              {template.name} — {theme?.name || 'Admit Card'} design
                            </option>
                          );
                        })}
                      </SearchableSelect>
                    </label>

                    {selectedTemplate ? (
                      <div className="mt-4 rounded-lg border border-default-200 bg-default-50 p-3 sm:p-4">
                        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="truncate text-sm font-semibold text-default-800">
                              {selectedTemplate.name}
                            </h3>
                            <p className="mt-0.5 text-xs text-default-500">
                              {ADMIT_CARD_TEMPLATES.find(
                                item => item.key === selectedTemplate.template_key
                              )?.description || 'Saved admit card design'}
                            </p>
                          </div>
                          {allocation?.template_id === selectedTemplate.id && (
                            <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold text-emerald-700">
                              Currently Assigned
                            </span>
                          )}
                        </div>
                        <AdmitCardPreviewCard
                          template={selectedTemplate}
                          instituteName={instituteProfile?.name}
                          exam={{
                            title: exam.title,
                            exam_category_name: exam.exam_category_name,
                            academic_year: exam.academic_year,
                            course_name: exam.course_name,
                            batch_name: exam.batch_name,
                          }}
                        />
                      </div>
                    ) : (
                      <div className="mt-5 rounded-lg border border-dashed border-default-300 bg-default-50 px-4 py-10 text-center">
                        <LuIdCard className="mx-auto size-9 text-default-300" />
                        <p className="mt-2 text-sm font-medium text-default-800">
                          Choose a template to preview
                        </p>
                        <p className="mt-1 text-xs text-default-500">
                          The full admit card preview will appear here.
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {templates.length > 0 && (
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
                )}
              </section>
            </section>
          </>
        ) : null}
      </main>
    </>
  );
};

export default ExamAdmitCardAllocation;
