import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  LuMail,
  LuSearch,
} from 'react-icons/lu';
import PageBreadcrumb from '@/components/PageBreadcrumb';
import DeleteConfirmModal from '@/components/DeleteConfirmModal';
import PageMeta from '@/components/PageMeta';
import RichHtmlEditor from '@/components/RichHtmlEditor';
import { showError, showSuccess, showWarning } from '@/utils/swal';
import { usePermissions } from '@/utils/permissions';
import type { EmailTemplate } from '@/interfaces/settingsInterface';
import { useSettingsStore } from '@/store/settingsStore';

const studentAdmissionTemplateKey = 'student_admission_account';
const enquiryFollowUpTemplateKey = 'enquiry_follow_up_reminder';
const userCredentialsTemplateKey = 'user_account_credentials';
const createTemplate = (): EmailTemplate => ({
  template_key: `template_${Date.now()}`,
  name: 'New template',
  subject: '',
  body: '',
  enabled: true,
});

const hasBodyContent = (body: string) => {
  const text = body
    .replace(/<(img|video|audio|table|hr)\b[^>]*>/gi, ' content ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;|&#160;|&#xA0;/gi, ' ')
    .replace(/[\u200B\uFEFF]/g, ' ')
    .trim();
  return Boolean(text);
};

const EmailTemplatesPage = () => {
  const { can } = usePermissions();
  const {
    fetchEmailTemplates: getEmailTemplates,
    saveEmailTemplates,
    deleteEmailTemplate,
  } = useSettingsStore();
  const canAddTemplate = can('settings.email_templates', 'can_add');
  const canEditTemplate = can('settings.email_templates', 'can_edit');
  const canDeleteTemplate = can('settings.email_templates', 'can_delete');
  const [searchParams, setSearchParams] = useSearchParams();
  const editKey = searchParams.get('edit');
  const isNew = searchParams.get('new') === '1';
  const isEditing = Boolean(editKey || isNew);
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [draft, setDraft] = useState<EmailTemplate | null>(null);
  const [templateSearch, setTemplateSearch] = useState('');
  const [selectedTemplateKey, setSelectedTemplateKey] = useState<string | null>(null);
  const [templateToDelete, setTemplateToDelete] = useState<EmailTemplate | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [deletingTemplate, setDeletingTemplate] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    getEmailTemplates()
      .then(result => {
        if (active) {
          setTemplates(result);
          setSelectedTemplateKey(result[0]?.template_key ?? null);
        }
      })
      .catch(reason => { if (active) showError('Unable to Load Templates', reason instanceof Error ? reason.message : 'Unable to load email templates'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (loading) return;
    if (isNew) {
      setDraft(createTemplate());
    } else if (editKey) {
      const selected = templates.find(template => template.template_key === editKey);
      setDraft(selected ? { ...selected } : null);
    } else {
      setDraft(null);
    }
  }, [editKey, isNew, loading, templates]);

  const openNewTemplate = () => {
    setFieldErrors({});
    setSearchParams({ new: '1' });
  };

  const openTemplate = (templateKey: string) => {
    setFieldErrors({});
    setSearchParams({ edit: templateKey });
  };

  const returnToList = () => {
    setFieldErrors({});
    setSearchParams({});
  };

  const updateDraft = (field: keyof EmailTemplate, value: string | boolean) => {
    setDraft(current => current ? { ...current, [field]: value } : current);
    setFieldErrors(current => {
      if (!(field in current)) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  };

  const filteredTemplates = useMemo(() => {
    const query = templateSearch.trim().toLowerCase();
    return templates.filter(template =>
      !query ||
      [template.name, template.template_key, template.subject].some(value =>
        value.toLowerCase().includes(query)
      )
    );
  }, [templateSearch, templates]);
  const selectedTemplate =
    filteredTemplates.find(template => template.template_key === selectedTemplateKey) ??
    filteredTemplates[0] ??
    null;

  const handleSave = async () => {
    if (!draft) return;
    setFieldErrors({});

    const updatedTemplate = {
      ...draft,
      template_key: draft.template_key.trim(),
      name: draft.name.trim(),
      subject: draft.subject.trim(),
      body: draft.body.trim(),
    };
    const nextFieldErrors: Record<string, string> = {};
    if (!updatedTemplate.name) nextFieldErrors.name = 'Template name is required.';
    if (!updatedTemplate.template_key) nextFieldErrors.template_key = 'Template key is required.';
    if (!updatedTemplate.subject) nextFieldErrors.subject = 'Subject is required.';
    if (!hasBodyContent(updatedTemplate.body)) nextFieldErrors.body = 'Message body is required.';
    if (updatedTemplate.name.length > 200) nextFieldErrors.name = 'Template name cannot exceed 200 characters.';
    if (updatedTemplate.template_key.length > 120) nextFieldErrors.template_key = 'Template key cannot exceed 120 characters.';
    if (updatedTemplate.subject.length > 500) nextFieldErrors.subject = 'Subject cannot exceed 500 characters.';
    if (updatedTemplate.body.length > 100_000) nextFieldErrors.body = 'Message body cannot exceed 100,000 characters.';
    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      showWarning('Required Fields', 'Complete all required fields before saving.');
      return;
    }

    const originalIndex = editKey
      ? templates.findIndex(template => template.template_key === editKey)
      : -1;
    if (editKey && originalIndex === -1) {
      showError('Template Not Found', 'Return to the template list and try again.');
      return;
    }
    if (templates.some((template, index) =>
      template.template_key === updatedTemplate.template_key && (isNew || index !== originalIndex))) {
      showError('Duplicate Template Key', 'A template with this key already exists.');
      return;
    }

    const updatedTemplates = isNew
      ? [...templates, updatedTemplate]
      : templates.map((template, index) => index === originalIndex ? updatedTemplate : template);

    setBusy(true);
    try {
      await saveEmailTemplates(updatedTemplates);
      setTemplates(updatedTemplates);
      setDraft(updatedTemplate);
      setSearchParams({ edit: updatedTemplate.template_key });
      showSuccess('Saved Successfully', 'Email template saved successfully.');
    } catch (reason) {
      showError('Save Failed', reason instanceof Error ? reason.message : 'Unable to save email template');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteTemplate = async () => {
    if (!templateToDelete) return;
    setDeletingTemplate(true);
    try {
      await deleteEmailTemplate(templateToDelete.template_key);
      const remainingTemplates = templates.filter(
        template => template.template_key !== templateToDelete.template_key
      );
      setTemplates(remainingTemplates);
      setSelectedTemplateKey(current =>
        current === templateToDelete.template_key
          ? remainingTemplates[0]?.template_key ?? null
          : current
      );
      showSuccess('Deleted Successfully', `Template "${templateToDelete.name}" deleted.`);
      setTemplateToDelete(null);
    } catch (reason) {
      showError('Delete Failed', reason instanceof Error ? reason.message : 'Unable to delete email template');
      setTemplateToDelete(null);
    } finally {
      setDeletingTemplate(false);
    }
  };

  return (
    <>
      <PageMeta title="Email Templates" />
      <main>
        <PageBreadcrumb title="Email Templates" subtitle="Settings" />
        <div className="grid grid-cols-1 items-start gap-6">
          <section>
            <div className="card">
              <div className="card-body">
                <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h6 className="card-title">{isEditing ? (isNew ? 'New Email Template' : 'Edit Email Template') : 'Email Templates'}</h6>
                    <p className="mt-1 text-sm text-default-500">
                      {isEditing ? 'Update the reusable email subject and message body.' : 'Select a template to view or edit its email content.'}
                    </p>
                  </div>
                  {isEditing ? (
                    <button type="button" onClick={returnToList} className="btn border border-default-200" disabled={busy}>
                      Back to Templates
                    </button>
                  ) : canAddTemplate ? (
                    <button type="button" onClick={openNewTemplate} className="btn bg-primary text-white">
                      Add Template
                    </button>
                  ) : null}
                </div>

                {loading ? (
                  <p className="rounded-md bg-default-50 p-5 text-sm text-default-500">Loading email templates...</p>
                ) : isEditing ? (
                  draft ? (
                    <div className="grid grid-cols-1 gap-4 rounded-md border border-default-200 p-4 md:grid-cols-2">
                      <label className="text-sm font-medium text-default-800">
                        Template Name
                        <input required maxLength={200} aria-invalid={Boolean(fieldErrors.name)} className={`form-input mt-2 w-full ${fieldErrors.name ? 'border-red-500 focus:border-red-500 focus:ring-red-500' : ''}`} value={draft.name} onChange={event => updateDraft('name', event.target.value)} />
                        {fieldErrors.name && <span role="alert" className="mt-1 block text-xs font-normal text-red-600">{fieldErrors.name}</span>}
                      </label>
                      <label className="text-sm font-medium text-default-800">
                        Template Key
                        <input
                          required
                          maxLength={120}
                          aria-invalid={Boolean(fieldErrors.template_key)}
                          className={`form-input mt-2 w-full ${fieldErrors.template_key ? 'border-red-500 focus:border-red-500 focus:ring-red-500' : ''}`}
                          value={draft.template_key}
                          readOnly={[studentAdmissionTemplateKey, enquiryFollowUpTemplateKey].includes(draft.template_key)}
                          onChange={event => updateDraft('template_key', event.target.value.trim().replace(/\s+/g, '_'))}
                        />
                        {fieldErrors.template_key && <span role="alert" className="mt-1 block text-xs font-normal text-red-600">{fieldErrors.template_key}</span>}
                        {[studentAdmissionTemplateKey, enquiryFollowUpTemplateKey].includes(draft.template_key) && (
                          <span className="mt-1 block text-xs font-normal text-default-500">
                            {draft.template_key === studentAdmissionTemplateKey
                              ? 'This key is used by admission account emails and cannot be changed.'
                              : 'This key is used by enquiry follow-up reminder emails and cannot be changed.'}
                          </span>
                        )}
                      </label>
                      <label className="text-sm font-medium text-default-800 md:col-span-2">
                        Subject
                        <input required maxLength={500} aria-invalid={Boolean(fieldErrors.subject)} className={`form-input mt-2 w-full ${fieldErrors.subject ? 'border-red-500 focus:border-red-500 focus:ring-red-500' : ''}`} value={draft.subject} onChange={event => updateDraft('subject', event.target.value)} />
                        {fieldErrors.subject && <span role="alert" className="mt-1 block text-xs font-normal text-red-600">{fieldErrors.subject}</span>}
                      </label>
                      <div className="md:col-span-2">
                        <RichHtmlEditor
                          label="Body"
                          value={draft.body}
                          onChange={value => updateDraft('body', value)}
                          placeholder="Write the email message body..."
                          helperText={draft.template_key === studentAdmissionTemplateKey
                            ? 'Use these placeholders to personalize each email: {{studentName}}, {{institutionName}}, {{applicationNo}}, {{academicYear}}, {{courseName}}, {{branchName}}, {{batchName}}, {{studyMode}}, {{email}}, {{temporaryPassword}}, {{loginUrl}}, {{intro}}.'
                            : draft.template_key === enquiryFollowUpTemplateKey
                              ? 'Use these placeholders to personalize each reminder: {{greetingName}}, {{institutionName}}, {{followUpDate}}, {{enquiryReference}}, {{courseName}}.'
                              : draft.template_key === userCredentialsTemplateKey
                                ? 'Use these placeholders to personalize each email: {{name}}, {{institutionName}}, {{roleName}}, {{designation}}, {{email}}, {{password}}, {{loginUrl}}, {{intro}}.'
                                : 'Format your email with headings, links, lists, and other HTML content.'}
                          minHeight="280px"
                          templateType="email"
                          invalid={Boolean(fieldErrors.body)}
                        />
                        {fieldErrors.body && <p role="alert" className="mt-1 text-xs text-red-600">{fieldErrors.body}</p>}
                      </div>
                      <label className="flex items-center gap-2 text-sm text-default-800">
                        <input type="checkbox" checked={draft.enabled} onChange={event => updateDraft('enabled', event.target.checked)} />
                        Enabled
                      </label>
                    </div>
                  ) : (
                    <p className="rounded-md bg-default-50 p-5 text-sm text-default-500">Template not found. Return to the template list to choose another template.</p>
                  )
                ) : (
                  <div className="space-y-4">
                    <label className="relative block w-full">
                      <LuSearch className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-default-400" />
                      <input
                        type="search"
                        value={templateSearch}
                        onChange={event => setTemplateSearch(event.target.value)}
                        placeholder="Search templates..."
                        aria-label="Search templates"
                        className="form-input w-full ps-10"
                      />
                    </label>

                    {templates.length === 0 ? (
                      <p className="rounded-lg border border-dashed border-default-300 p-8 text-center text-sm text-default-500">
                        No email templates yet. Select Add Template to create one.
                      </p>
                    ) : (
                      <div className="grid gap-4 lg:grid-cols-[minmax(280px,360px)_minmax(0,1fr)]">
                        <div className="space-y-2">
                          {filteredTemplates.length > 0 ? filteredTemplates.map(template => {
                            const isSelected = selectedTemplate?.template_key === template.template_key;
                            return (
                              <button
                                type="button"
                                key={template.template_key}
                                onClick={() => setSelectedTemplateKey(template.template_key)}
                                aria-pressed={isSelected}
                                className={`block w-full rounded-xl border p-3 text-left transition ${
                                  isSelected
                                    ? 'border-blue-500 bg-blue-50/50'
                                    : 'border-default-200 bg-white hover:border-blue-300'
                                }`}
                              >
                                <span className="flex items-center gap-3">
                                  <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-primary">
                                    <LuMail className="size-5" />
                                  </span>
                                  <span className="min-w-0 flex-1">
                                    <span className="block truncate text-sm font-semibold text-default-900">
                                      {template.name}
                                    </span>
                                    <span className="mt-0.5 block truncate text-xs text-default-500">
                                      {template.subject || 'No subject added'}
                                    </span>
                                  </span>
                                </span>
                                <span className={`mt-2 block truncate ps-14 text-xs ${
                                  template.enabled ? 'text-emerald-700' : 'text-default-500'
                                }`}>
                                  {template.enabled ? 'Active' : 'Inactive'}
                                </span>
                              </button>
                            );
                          }) : (
                            <p className="rounded-lg border border-dashed border-default-300 p-5 text-center text-sm text-default-500">
                              No templates match your search.
                            </p>
                          )}
                        </div>

                        <section className="min-w-0 overflow-hidden rounded-xl border border-default-200 bg-white">
                          {selectedTemplate ? (
                            <>
                              <div className="border-b border-default-200 px-5 py-4">
                                <div className="flex flex-wrap items-start justify-between gap-3">
                                  <div className="min-w-0">
                                    <h3 className="truncate font-semibold text-default-900">
                                      {selectedTemplate.name}
                                    </h3>
                                    <p className="mt-1 break-words text-sm text-default-500">
                                      {selectedTemplate.subject || 'No subject added'}
                                    </p>
                                    <p className="mt-2 text-xs text-default-400">
                                      Key: {selectedTemplate.template_key}
                                    </p>
                                  </div>
                                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                                    <span className={`rounded-full px-3 py-1 text-xs font-semibold ${
                                      selectedTemplate.enabled
                                        ? 'bg-emerald-100 text-emerald-700'
                                        : 'bg-default-100 text-default-500'
                                    }`}>
                                      {selectedTemplate.enabled ? 'Active' : 'Inactive'}
                                    </span>
                                    {canEditTemplate && (
                                      <button
                                        type="button"
                                        onClick={() => openTemplate(selectedTemplate.template_key)}
                                        className="btn border border-default-200 px-3 py-1.5 text-xs"
                                      >
                                        Edit
                                      </button>
                                    )}
                                    {canDeleteTemplate && (
                                      <button
                                        type="button"
                                        onClick={() => setTemplateToDelete(selectedTemplate)}
                                        disabled={deletingTemplate}
                                        className="btn border border-red-200 px-3 py-1.5 text-xs text-red-600 hover:bg-red-50 disabled:opacity-50"
                                      >
                                        Delete
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </div>
                              <iframe
                                title={`${selectedTemplate.name} email preview`}
                                sandbox=""
                                srcDoc={`<!doctype html><html><body style="font-family:Arial,sans-serif;padding:24px;color:#1f2937">${selectedTemplate.body}</body></html>`}
                                className="h-[65vh] min-h-80 w-full border-0"
                              />
                            </>
                          ) : (
                            <div className="flex h-80 items-center justify-center p-8 text-center text-sm text-default-500">
                              Select a template to preview its email.
                            </div>
                          )}
                        </section>
                      </div>
                    )}
                  </div>
                )}

                {isEditing && draft && (isNew ? canAddTemplate : canEditTemplate) && (
                  <div className="mt-5 border-t border-default-200 pt-4">
                    <button type="button" disabled={busy || loading} onClick={() => void handleSave()} className="btn bg-primary text-white disabled:opacity-60">
                      {busy ? 'Saving...' : 'Save Template'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </section>

        </div>
      </main>
      <DeleteConfirmModal
        isOpen={Boolean(templateToDelete)}
        onClose={() => {
          if (!deletingTemplate) setTemplateToDelete(null);
        }}
        onConfirm={() => void handleDeleteTemplate()}
        title="Delete email template?"
        description={templateToDelete?.template_key === studentAdmissionTemplateKey
          ? 'Deleting this template stops admission account emails until you add a template again with the student_admission_account key. This action cannot be undone.'
          : templateToDelete?.template_key === enquiryFollowUpTemplateKey
            ? 'Deleting this template stops enquiry follow-up reminder emails until you add a template again with the enquiry_follow_up_reminder key. This action cannot be undone.'
            : `Are you sure you want to delete "${templateToDelete?.name ?? ''}"? This action cannot be undone.`}
        confirmText="Delete template"
        isLoading={deletingTemplate}
      />
    </>
  );
};

export default EmailTemplatesPage;
