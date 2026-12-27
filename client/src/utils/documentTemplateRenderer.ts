import { jsPDF } from 'jspdf';
import type {
  DocumentTemplateItem,
  InstituteSystemSettingsPayload,
} from '@/services/systemSettingsService';

export type TemplatePlaceholderValues = {
  institute_name?: string;
  student_name?: string;
  student_id?: string;
  roll_number?: string;
  course_name?: string;
  batch_name?: string;
  academic_year?: string;
  blood_group?: string;
  guardian_phone?: string;
  receipt_no?: string;
  amount?: string;
  total_paid?: string;
  balance_due?: string;
  next_due_date?: string;
  payment_mode?: string;
  payment_date?: string;
  staff_name?: string;
  staff_id?: string;
  designation?: string;
  department?: string;
  phone?: string;
  signatory?: string;
  date?: string;
  accent_color?: string;
  attendance_qr_data_url?: string;
};

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export const hexToRgbTuple = (hex?: string, fallback: [number, number, number] = [30, 58, 138]): [number, number, number] => {
  const cleaned = (hex || '').replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) return fallback;
  return [
    parseInt(cleaned.slice(0, 2), 16),
    parseInt(cleaned.slice(2, 4), 16),
    parseInt(cleaned.slice(4, 6), 16),
  ];
};

export const findConfiguredTemplate = (
  settings: InstituteSystemSettingsPayload['settings'] | null | undefined,
  templateKey: string,
): DocumentTemplateItem | null => {
  const list = settings?.document_templates;
  if (!Array.isArray(list)) return null;
  const found = list.find((item) => item.template_key === templateKey && item.enabled !== false);
  return found || null;
};

export const renderDocumentHtmlTemplate = (
  bodyHtml: string,
  values: TemplatePlaceholderValues,
): string => {
  const resolved: Record<string, string> = {
    institute_name: values.institute_name || 'Educational Institute',
    student_name: values.student_name || 'Student Name',
    student_id: values.student_id || '—',
    roll_number: values.roll_number || '—',
    course_name: values.course_name || 'Enrolled Course',
    batch_name: values.batch_name || 'Unassigned',
    academic_year: values.academic_year || '2026-27',
    blood_group: values.blood_group || '—',
    guardian_phone: values.guardian_phone || values.phone || '—',
    receipt_no: values.receipt_no || '—',
    amount: values.amount || '₹0',
    payment_mode: values.payment_mode || 'Online',
    payment_date: values.payment_date || new Date().toLocaleDateString('en-IN'),
    staff_name: values.staff_name || 'Staff Member',
    staff_id: values.staff_id || '—',
    designation: values.designation || 'Faculty',
    department: values.department || 'Academics',
    phone: values.phone || '—',
    signatory: values.signatory || 'Authorized Signatory',
    date: values.date || new Date().toLocaleDateString('en-IN'),
    accent_color: /^#[0-9a-fA-F]{3,8}$/.test(values.accent_color || '')
      ? (values.accent_color as string)
      : '#1e3a8a',
    attendance_qr: /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(values.attendance_qr_data_url || '')
      ? `<img src="${values.attendance_qr_data_url}" alt="Attendance QR code" width="72" height="72" style="display:block;width:72px;height:72px;object-fit:contain;" />`
      : '',
  };

  return bodyHtml.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, key: string) => {
    const val = resolved[key] ?? '';
    return key === 'accent_color' || key === 'attendance_qr' ? val : escapeHtml(val);
  });
};

export const printDocumentHtml = (title: string, renderedHtml: string): void => {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    document.body.removeChild(iframe);
    return;
  }

  doc.open();
  doc.write(`<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>${escapeHtml(title)}</title>
    <style>
      @media print {
        body { margin: 16px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      }
      body { font-family: Arial, sans-serif; color: #0f172a; margin: 20px; }
    </style>
  </head>
  <body>${renderedHtml}</body>
</html>`);
  doc.close();

  setTimeout(() => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    }, 1000);
  }, 250);
};

export const downloadRenderedDocumentPdf = ({
  fileName,
  instituteName,
  documentTitle,
  accentColor,
  signatory,
  footerText,
  renderedHtml,
}: {
  fileName: string;
  instituteName: string;
  documentTitle: string;
  accentColor?: string;
  signatory?: string;
  footerText?: string;
  renderedHtml: string;
}): void => {
  const temp = document.createElement('div');
  temp.innerHTML = renderedHtml
    .replace(/<\/(p|div|h1|h2|h3|h4|li|tr)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n');
  const lines = (temp.textContent || temp.innerText || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  const rgb = hexToRgbTuple(accentColor, [30, 58, 138]);
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  pdf.setFillColor(rgb[0], rgb[1], rgb[2]);
  pdf.rect(0, 0, 210, 28, 'F');
  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(15);
  pdf.text(instituteName.slice(0, 60), 16, 13);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(10);
  pdf.text(documentTitle.toUpperCase().slice(0, 70), 16, 21);

  pdf.setDrawColor(rgb[0], rgb[1], rgb[2]);
  pdf.setLineWidth(0.5);
  pdf.rect(12, 34, 186, 232);

  pdf.setTextColor(15, 23, 42);
  pdf.setFontSize(11);
  let y = 48;
  for (const line of lines) {
    const wrapped = pdf.splitTextToSize(line, 170) as string[];
    for (const part of wrapped) {
      if (y > 235) break;
      pdf.text(part, 20, y);
      y += 6.5;
    }
    y += 1.5;
  }

  pdf.setFontSize(10);
  pdf.setTextColor(71, 85, 105);
  pdf.text(`Date: ${new Date().toLocaleDateString('en-IN')}`, 20, 250);
  pdf.setFont('helvetica', 'bold');
  pdf.text((signatory || 'Authorized Signatory').slice(0, 45), 140, 250);
  if (footerText) {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.text(footerText.slice(0, 105), 16, 274);
  }
  pdf.save(fileName);
};
