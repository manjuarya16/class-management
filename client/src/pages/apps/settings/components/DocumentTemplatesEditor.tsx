import { useMemo, useState } from 'react';
import SearchableSelect from '@/components/SearchableSelect';
import { jsPDF } from 'jspdf';
import { LuDownload, LuPlus, LuRotateCcw, LuSave, LuTrash2 } from 'react-icons/lu';
import RichHtmlEditor from '@/components/RichHtmlEditor';
import type { DocumentTemplateItem } from '@/interfaces/settingsInterface';
import { useSettingsStore } from '@/store/settingsStore';
import { showError, showSuccess } from '@/utils/swal';

const DEFAULT_TEMPLATES: DocumentTemplateItem[] = [
  {
    template_key: 'student_id_card',
    name: 'Student ID Card Template',
    category: 'id_card',
    title: 'STUDENT IDENTITY CARD',
    accent_color: '#1e3a8a',
    signatory: 'Principal / Authorized Signatory',
    enabled: true,
    body_html: `<div style="max-width:420px;border:1px solid #cbd5e1;border-radius:12px;overflow:hidden;font-family:Arial,sans-serif;">
  <div style="background:{{accent_color}};color:#ffffff;padding:12px 16px;">
    <h2 style="margin:0;font-size:16px;">{{institute_name}}</h2>
    <p style="margin:2px 0 0;font-size:11px;letter-spacing:1px;">STUDENT IDENTITY CARD</p>
  </div>
  <div style="padding:16px;font-size:13px;color:#1e293b;line-height:1.6;">
    <p style="margin:0 0 6px;font-size:15px;"><strong>{{student_name}}</strong></p>
    <p style="margin:0;"><strong>Student ID:</strong> {{student_id}}</p>
    <p style="margin:0;"><strong>Course:</strong> {{course_name}}</p>
    <p style="margin:0;"><strong>Batch:</strong> {{batch_name}} | <strong>Roll No:</strong> {{roll_number}}</p>
    <p style="margin:0;"><strong>Academic Year:</strong> {{academic_year}}</p>
    <p style="margin:0;"><strong>Blood Group:</strong> {{blood_group}} | <strong>Emergency:</strong> {{guardian_phone}}</p>
    <p style="margin-top:8px;text-align:right;">{{attendance_qr}}</p>
  </div>
  <div style="background:#f1f5f9;padding:8px 16px;font-size:11px;color:#475569;display:flex;justify-content:space-between;">
    <span>Authorized Student Identity Card</span>
    <span>{{signatory}}</span>
  </div>
</div>`,
  },
  {
    template_key: 'staff_id_card',
    name: 'Staff ID Card Template',
    category: 'id_card',
    title: 'STAFF IDENTITY CARD',
    accent_color: '#0f766e',
    signatory: 'Director / HR Head',
    enabled: true,
    body_html: `<div style="max-width:420px;border:1px solid #cbd5e1;border-radius:12px;overflow:hidden;font-family:Arial,sans-serif;">
  <div style="background:{{accent_color}};color:#ffffff;padding:12px 16px;">
    <h2 style="margin:0;font-size:16px;">{{institute_name}}</h2>
    <p style="margin:2px 0 0;font-size:11px;letter-spacing:1px;">FACULTY &amp; STAFF ID CARD</p>
  </div>
  <div style="padding:16px;font-size:13px;color:#1e293b;line-height:1.6;">
    <p style="margin:0 0 6px;font-size:15px;"><strong>{{staff_name}}</strong></p>
    <p style="margin:0;"><strong>Staff ID:</strong> {{staff_id}}</p>
    <p style="margin:0;"><strong>Designation:</strong> {{designation}}</p>
    <p style="margin:0;"><strong>Department:</strong> {{department}}</p>
    <p style="margin:0;"><strong>Contact:</strong> {{phone}} | <strong>Blood Group:</strong> {{blood_group}}</p>
  </div>
  <div style="background:#f0fdfa;padding:8px 16px;font-size:11px;color:#115e59;display:flex;justify-content:space-between;">
    <span>Authorized Staff Identity Card</span>
    <span>{{signatory}}</span>
  </div>
</div>`,
  },
  {
    template_key: 'payment_receipt',
    name: 'Payment Receipt Template',
    category: 'receipt',
    title: 'FEE PAYMENT RECEIPT',
    accent_color: '#1d4ed8',
    signatory: 'Accounts Officer',
    enabled: true,
    body_html: `<div style="border:1px solid #cbd5e1;border-radius:10px;padding:20px;font-family:Arial,sans-serif;color:#0f172a;">
  <div style="border-bottom:2px solid {{accent_color}};padding-bottom:10px;margin-bottom:14px;">
    <h2 style="margin:0;color:{{accent_color}};">{{institute_name}}</h2>
    <p style="margin:4px 0 0;font-size:13px;font-weight:bold;">FEE PAYMENT RECEIPT</p>
  </div>
  <p style="font-size:13px;"><strong>Receipt No:</strong> {{receipt_no}} &nbsp;|&nbsp; <strong>Date:</strong> {{payment_date}}</p>
  <p style="font-size:13px;"><strong>Student Name:</strong> {{student_name}} ({{student_id}}) &nbsp;|&nbsp; <strong>Course:</strong> {{course_name}}</p>
  <table style="width:100%;border-collapse:collapse;margin:14px 0;font-size:13px;">
    <thead>
      <tr style="background:#f8fafc;border-bottom:1px solid #cbd5e1;">
        <th style="text-align:left;padding:8px;">Description</th>
        <th style="text-align:left;padding:8px;">Payment Mode</th>
        <th style="text-align:right;padding:8px;">Amount</th>
      </tr>
    </thead>
    <tbody>
      <tr style="border-bottom:1px solid #e2e8f0;">
        <td style="padding:8px;">Admission / Tuition Fee ({{academic_year}})</td>
        <td style="padding:8px;">{{payment_mode}}</td>
        <td style="text-align:right;padding:8px;"><strong>{{amount}}</strong></td>
      </tr>
    </tbody>
  </table>
  <p style="font-size:12px;color:#475569;margin-top:16px;">Note: Fees once paid are subject to institute refund policy.</p>
  <p style="text-align:right;margin-top:24px;font-size:13px;"><strong>{{signatory}}</strong></p>
</div>`,
  },
  {
    template_key: 'bonafide_certificate',
    name: 'Bonafide Certificate Template',
    category: 'certificate',
    title: 'BONAFIDE CERTIFICATE',
    accent_color: '#1e3a8a',
    signatory: 'Principal / Director',
    enabled: true,
    body_html: `<div style="border:4px double {{accent_color}};padding:28px;font-family:Georgia,serif;color:#1e293b;">
  <h1 style="text-align:center;margin:0;color:{{accent_color}};font-size:22px;">{{institute_name}}</h1>
  <h3 style="text-align:center;margin:10px 0 22px;text-decoration:underline;letter-spacing:1px;">BONAFIDE CERTIFICATE</h3>
  <p style="font-size:15px;line-height:1.8;">This is to certify that <strong>{{student_name}}</strong> (Student ID: <strong>{{student_id}}</strong>, Roll No: <strong>{{roll_number}}</strong>) is a bonafide student of our institution enrolled in <strong>{{course_name}}</strong> for the academic year <strong>{{academic_year}}</strong>.</p>
  <p style="font-size:15px;line-height:1.8;">To the best of our knowledge, their conduct and academic standing have been satisfactory.</p>
  <div style="margin-top:36px;display:flex;justify-content:space-between;font-size:14px;">
    <span>Date: {{date}}</span>
    <span><strong>{{signatory}}</strong></span>
  </div>
</div>`,
  },
  {
    template_key: 'completion_certificate',
    name: 'Completion Certificate Template',
    category: 'certificate',
    title: 'COURSE COMPLETION CERTIFICATE',
    accent_color: '#047857',
    signatory: 'Academic Head',
    enabled: true,
    body_html: `<div style="border:4px double {{accent_color}};padding:28px;font-family:Georgia,serif;color:#1e293b;">
  <h1 style="text-align:center;margin:0;color:{{accent_color}};font-size:22px;">{{institute_name}}</h1>
  <h3 style="text-align:center;margin:10px 0 22px;letter-spacing:1px;">CERTIFICATE OF COMPLETION</h3>
  <p style="text-align:center;font-size:15px;">This certificate is proudly awarded to</p>
  <h2 style="text-align:center;margin:8px 0;color:{{accent_color}};">{{student_name}}</h2>
  <p style="text-align:center;font-size:15px;line-height:1.8;">for successfully completing <strong>{{course_name}}</strong> (Batch: {{batch_name}}) during the academic session <strong>{{academic_year}}</strong>.</p>
  <div style="margin-top:36px;display:flex;justify-content:space-between;font-size:14px;">
    <span>Issued on: {{date}}</span>
    <span><strong>{{signatory}}</strong></span>
  </div>
</div>`,
  },
  {
    template_key: 'transfer_certificate',
    name: 'Transfer Certificate Template',
    category: 'certificate',
    title: 'TRANSFER / LEAVING CERTIFICATE',
    accent_color: '#7c2d12',
    signatory: 'Registrar / Principal',
    enabled: true,
    body_html: `<div style="border:2px solid {{accent_color}};padding:26px;font-family:Georgia,serif;color:#1e293b;">
  <h1 style="text-align:center;margin:0;color:{{accent_color}};font-size:20px;">{{institute_name}}</h1>
  <h3 style="text-align:center;margin:8px 0 18px;text-decoration:underline;">TRANSFER / LEAVING CERTIFICATE</h3>
  <p style="font-size:14px;line-height:1.8;">This is to certify that <strong>{{student_name}}</strong> (Student ID: <strong>{{student_id}}</strong>) was admitted in <strong>{{course_name}}</strong> for academic year <strong>{{academic_year}}</strong> and has cleared all library and fee dues as of <strong>{{date}}</strong>.</p>
  <p style="font-size:14px;"><strong>Reason for Leaving:</strong> Course Completion / Student Request</p>
  <div style="margin-top:36px;display:flex;justify-content:space-between;font-size:14px;">
    <span>Date: {{date}}</span>
    <span><strong>{{signatory}}</strong></span>
  </div>
</div>`,
  },
  {
    template_key: 'character_certificate',
    name: 'Character / Conduct Certificate Template',
    category: 'certificate',
    title: 'CHARACTER CERTIFICATE',
    accent_color: '#4338ca',
    signatory: 'Principal / Dean',
    enabled: true,
    body_html: `<div style="border:3px solid {{accent_color}};padding:26px;font-family:Georgia,serif;color:#1e293b;">
  <h1 style="text-align:center;margin:0;color:{{accent_color}};font-size:20px;">{{institute_name}}</h1>
  <h3 style="text-align:center;margin:8px 0 18px;">CHARACTER &amp; CONDUCT CERTIFICATE</h3>
  <p style="font-size:14px;line-height:1.8;">This is to certify that <strong>{{student_name}}</strong> ({{student_id}}), student of <strong>{{course_name}}</strong>, bears a good moral character and displayed disciplined conduct during their study tenure ({{academic_year}}).</p>
  <div style="margin-top:36px;display:flex;justify-content:space-between;font-size:14px;">
    <span>Date: {{date}}</span>
    <span><strong>{{signatory}}</strong></span>
  </div>
</div>`,
  },
];

const PLACEHOLDERS = [
  '{{institute_name}}',
  '{{student_name}}',
  '{{student_id}}',
  '{{roll_number}}',
  '{{course_name}}',
  '{{batch_name}}',
  '{{academic_year}}',
  '{{blood_group}}',
  '{{guardian_phone}}',
  '{{receipt_no}}',
  '{{amount}}',
  '{{payment_mode}}',
  '{{payment_date}}',
  '{{staff_name}}',
  '{{staff_id}}',
  '{{designation}}',
  '{{department}}',
  '{{signatory}}',
  '{{date}}',
  '{{attendance_qr}}',
];

type DocumentTemplatesEditorProps = {
  initialTemplates?: DocumentTemplateItem[];
  instituteName: string;
  academicYear: string;
  onTemplatesSaved: (templates: DocumentTemplateItem[]) => void;
};

const DocumentTemplatesEditor = ({
  initialTemplates,
  instituteName,
  academicYear,
  onTemplatesSaved,
}: DocumentTemplatesEditorProps) => {
  const saveSettingsSection = useSettingsStore((state) => state.saveSettingsSection);
  const mergedInitial = useMemo(() => {
    const saved = Array.isArray(initialTemplates) && initialTemplates.length > 0 ? initialTemplates : [];
    const savedMap = new Map(saved.map((item) => [item.template_key, item]));
    const defaultsMerged = DEFAULT_TEMPLATES.map((def) => savedMap.get(def.template_key) || def);
    const customOnly = saved.filter(
      (item) => !DEFAULT_TEMPLATES.some((def) => def.template_key === item.template_key),
    );
    return [...defaultsMerged, ...customOnly];
  }, [initialTemplates]);

  const [templates, setTemplates] = useState<DocumentTemplateItem[]>(mergedInitial);
  const [selectedKey, setSelectedKey] = useState<string>(mergedInitial[0]!.template_key);
  const [isSaving, setIsSaving] = useState(false);

  const activeTemplate = useMemo(
    () => templates.find((t) => t.template_key === selectedKey) ?? templates[0]!,
    [templates, selectedKey],
  );

  const updateActiveField = (patch: Partial<DocumentTemplateItem>) => {
    setTemplates((cur) =>
      cur.map((t) => (t.template_key === activeTemplate.template_key ? { ...t, ...patch } : t)),
    );
  };

  const handleAddNew = () => {
    const key = `custom_template_${Date.now()}`;
    const newItem: DocumentTemplateItem = {
      template_key: key,
      name: 'New Custom Template',
      category: 'certificate',
      title: 'CUSTOM DOCUMENT TEMPLATE',
      accent_color: '#1e3a8a',
      signatory: 'Authorized Signatory',
      enabled: true,
      body_html: `<div style="border:2px solid #1e3a8a;padding:24px;font-family:Arial,sans-serif;">
  <h2 style="margin:0;color:#1e3a8a;">{{institute_name}}</h2>
  <p style="margin-top:12px;">Issued to <strong>{{student_name}}</strong> ({{student_id}}) for {{course_name}}.</p>
  <p style="margin-top:24px;">Date: {{date}} | {{signatory}}</p>
</div>`,
    };
    setTemplates((cur) => [...cur, newItem]);
    setSelectedKey(key);
  };

  const handleResetDefault = () => {
    const def = DEFAULT_TEMPLATES.find((d) => d.template_key === activeTemplate.template_key);
    if (!def) return;
    setTemplates((cur) => cur.map((t) => (t.template_key === def.template_key ? def : t)));
    void showSuccess('Reset Complete', 'Restored default template layout (click Save Template to persist).');
  };

  const handleDeleteCustom = () => {
    const isBuiltIn = DEFAULT_TEMPLATES.some((d) => d.template_key === activeTemplate.template_key);
    if (isBuiltIn) return;
    const remaining = templates.filter((t) => t.template_key !== activeTemplate.template_key);
    setTemplates(remaining);
    setSelectedKey(remaining[0]!.template_key);
  };

  const handleSave = async () => {
    if (
      templates.length > 100 ||
      templates.some(template =>
        !template.template_key.trim() ||
        template.template_key.trim().length > 120 ||
        !template.name.trim() ||
        template.name.trim().length > 200 ||
        !template.title.trim() ||
        template.title.trim().length > 500 ||
        template.body_html.length === 0 ||
        template.body_html.length > 100_000 ||
        (template.signatory || '').trim().length > 150 ||
        (template.accent_color !== undefined && !/^#[0-9a-fA-F]{6}$/.test(template.accent_color))
      )
    ) {
      void showError('Invalid template', 'Templates need a name, title, and body; names, titles, and signatories must fit their field limits. Body size is limited to 100,000 characters.');
      return;
    }
    if (new Set(templates.map(template => template.template_key.trim())).size !== templates.length) {
      void showError('Duplicate template key', 'Each document template must have a unique key.');
      return;
    }
    setIsSaving(true);
    try {
      await saveSettingsSection('document_templates', { templates });
      onTemplatesSaved(templates);
      void showSuccess('Templates Saved', `"${activeTemplate.name}" and all document templates saved.`);
    } catch (err: unknown) {
      void showError('Save Failed', err instanceof Error ? err.message : 'Unable to save templates');
    } finally {
      setIsSaving(false);
    }
  };

  const renderedPreviewHtml = useMemo(() => {
    const sampleMap: Record<string, string> = {
      '{{institute_name}}': instituteName || 'Demo Classroom Institute',
      '{{student_name}}': 'Aarav Sharma',
      '{{student_id}}': 'STU-2026-1001',
      '{{roll_number}}': 'ROLL-101',
      '{{course_name}}': 'Bachelor of Education (BED-01)',
      '{{batch_name}}': 'Morning Batch A',
      '{{academic_year}}': academicYear || '2026-2027',
      '{{blood_group}}': 'O+',
      '{{guardian_phone}}': '+91 98765 43210',
      '{{receipt_no}}': 'RCPT-2026-0412',
      '{{amount}}': '₹27,500.00',
      '{{payment_mode}}': 'Razorpay Online',
      '{{payment_date}}': new Date().toLocaleDateString('en-IN'),
      '{{staff_name}}': 'Prof. Sneha Kulkarni',
      '{{staff_id}}': 'EMP-2026-014',
      '{{designation}}': 'Senior Lecturer',
      '{{department}}': 'Academics',
      '{{phone}}': '+91 98220 11223',
      '{{accent_color}}': activeTemplate.accent_color || '#1e3a8a',
      '{{signatory}}': activeTemplate.signatory || 'Principal / Director',
      '{{date}}': new Date().toLocaleDateString('en-IN'),
      '{{attendance_qr}}': '<span style="display:inline-block;border:1px dashed #64748b;padding:10px;">Attendance QR</span>',
    };
    let html = activeTemplate.body_html || '';
    for (const [token, val] of Object.entries(sampleMap)) {
      html = html.split(token).join(val);
    }
    return html;
  }, [activeTemplate, instituteName, academicYear]);

  const downloadPdfSample = () => {
    const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(14);
    pdf.text(`${instituteName} — ${activeTemplate.title}`, 14, 18);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(10);
    const plainText = renderedPreviewHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    pdf.text(plainText, 14, 30, { maxWidth: 180 });
    pdf.save(`${activeTemplate.template_key}_preview.pdf`);
  };

  const isBuiltIn = DEFAULT_TEMPLATES.some((d) => d.template_key === activeTemplate.template_key);

  return (
    <div className="space-y-5">
      {/* Header & Single Dropdown Selector */}
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-default-200 pb-4">
        <div className="min-w-[260px] flex-1 max-w-md">
          <label className="block text-sm font-semibold text-default-800">
            Select Template to Customize
            <SearchableSelect
              className="form-input mt-1.5 w-full"
              value={activeTemplate.template_key}
              onChange={(e) => setSelectedKey(e.target.value)}
            >
              <optgroup label="ID Card Templates">
                {templates
                  .filter((t) => t.category === 'id_card')
                  .map((t) => (
                    <option key={t.template_key} value={t.template_key}>
                      {t.name}
                    </option>
                  ))}
              </optgroup>
              <optgroup label="Payment Receipt Templates">
                {templates
                  .filter((t) => t.category === 'receipt')
                  .map((t) => (
                    <option key={t.template_key} value={t.template_key}>
                      {t.name}
                    </option>
                  ))}
              </optgroup>
              <optgroup label="Certificate Templates">
                {templates
                  .filter((t) => t.category === 'certificate')
                  .map((t) => (
                    <option key={t.template_key} value={t.template_key}>
                      {t.name}
                    </option>
                  ))}
              </optgroup>
            </SearchableSelect>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleAddNew}
            className="btn btn-sm border border-default-200 bg-white text-default-700 hover:bg-default-50"
          >
            <LuPlus className="me-1 size-4" />New Template
          </button>
          {isBuiltIn ? (
            <button
              type="button"
              onClick={handleResetDefault}
              className="btn btn-sm border border-default-200 bg-white text-default-700 hover:bg-default-50"
            >
              <LuRotateCcw className="me-1 size-3.5" />Reset Default
            </button>
          ) : (
            <button
              type="button"
              onClick={handleDeleteCustom}
              className="btn btn-sm border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
            >
              <LuTrash2 className="me-1 size-3.5" />Delete
            </button>
          )}
          <button
            type="button"
            onClick={downloadPdfSample}
            className="btn btn-sm border border-default-200 bg-white text-default-700 hover:bg-default-50"
          >
            <LuDownload className="me-1 size-3.5" />Sample PDF
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void handleSave()}
            className="btn btn-sm bg-primary text-white disabled:opacity-60"
          >
            <LuSave className="me-1.5 size-4" />{isSaving ? 'Saving...' : 'Save Template'}
          </button>
        </div>
      </div>

      {/* Metadata Fields */}
      <div className="grid gap-4 sm:grid-cols-4 text-sm">
        <label className="font-medium text-default-800 sm:col-span-2">
          Template Name
          <input
            className="form-input mt-1 w-full"
            maxLength={200}
            value={activeTemplate.name}
            onChange={(e) => updateActiveField({ name: e.target.value })}
          />
        </label>
        <label className="font-medium text-default-800">
          Category
          <select
            className="form-input mt-1 w-full"
            value={activeTemplate.category}
            onChange={(e) =>
              updateActiveField({ category: e.target.value as DocumentTemplateItem['category'] })
            }
          >
            <option value="id_card">ID Card</option>
            <option value="receipt">Payment Receipt</option>
            <option value="certificate">Certificate</option>
          </select>
        </label>
        <label className="font-medium text-default-800">
          Accent Color
          <input
            type="color"
            className="mt-1 block h-9.5 w-full rounded-md border border-default-200 p-1"
            value={activeTemplate.accent_color || '#1e3a8a'}
            onChange={(e) => updateActiveField({ accent_color: e.target.value })}
          />
        </label>
        <label className="font-medium text-default-800 sm:col-span-2">
          Header / Document Title
          <input
            className="form-input mt-1 w-full"
            maxLength={500}
            value={activeTemplate.title}
            onChange={(e) => updateActiveField({ title: e.target.value })}
          />
        </label>
        <label className="font-medium text-default-800">
          Authorized Signatory
          <input
            className="form-input mt-1 w-full"
            maxLength={150}
            value={activeTemplate.signatory || ''}
            onChange={(e) => updateActiveField({ signatory: e.target.value })}
          />
        </label>
        <label className="flex items-center gap-2 pt-6 text-sm font-medium text-default-800">
          <input
            type="checkbox"
            checked={activeTemplate.enabled}
            onChange={(e) => updateActiveField({ enabled: e.target.checked })}
          />
          Template Active
        </label>
      </div>

      {/* Rich HTML Editor (same editor used in Email Templates) */}
      <RichHtmlEditor
        key={activeTemplate.template_key}
        label="Template Body (Visual & HTML Editor)"
        value={activeTemplate.body_html}
        onChange={(html) => updateActiveField({ body_html: html })}
        placeholder="Design ID card, receipt, or certificate template HTML..."
        helperText={`Available placeholders: ${PLACEHOLDERS.join(', ')}`}
        minHeight="280px"
        templateType="email"
      />

      {/* Live Preview */}
      <section className="rounded-xl border border-default-200 overflow-hidden bg-white">
        <div className="border-b border-default-200 bg-default-50 px-4 py-2.5 flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wide text-default-600">
            Live Sample Preview ({activeTemplate.name})
          </span>
          <span className="text-[13px] text-default-500">Key: {activeTemplate.template_key}</span>
        </div>
        <iframe
          title={`${activeTemplate.name} live preview`}
          sandbox=""
          srcDoc={`<!doctype html><html><body style="font-family:Arial,sans-serif;padding:24px;background:#f8fafc;margin:0;">${renderedPreviewHtml}</body></html>`}
          className="min-h-72 h-[42vh] w-full border-0"
        />
      </section>
    </div>
  );
};

export default DocumentTemplatesEditor;
