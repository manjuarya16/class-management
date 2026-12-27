import { useEffect, useMemo, useRef, useState } from 'react';
import { jsPDF } from 'jspdf';
import { QRCodeCanvas, QRCodeSVG } from 'qrcode.react';
import { LuDownload, LuPrinter, LuX } from 'react-icons/lu';
import { getFullPhotoUrl } from '@/store/admissionStore';
import { getStaffAttendanceCardQrToken } from '@/services/attendanceService';
import type { StaffProfileItem } from '@/interfaces/staffInterface';
import type { InstituteSystemSettingsPayload } from '@/services/systemSettingsService';
import {
  findConfiguredTemplate,
  hexToRgbTuple,
  printDocumentHtml,
  renderDocumentHtmlTemplate,
} from '@/utils/documentTemplateRenderer';

type StaffIdCardModalProps = {
  staff: StaffProfileItem;
  instituteName?: string;
  instituteAddress?: string | null;
  institutePhone?: string | null;
  systemSettings?: InstituteSystemSettingsPayload['settings'] | null;
  onClose: () => void;
};

const getInitials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || 'ST';

export const downloadStaffIdCardPdf = (
  staff: StaffProfileItem,
  instituteName = 'Institution Name',
  institutePhone?: string | null,
  systemSettings?: InstituteSystemSettingsPayload['settings'] | null,
  attendanceQrPngDataUrl?: string,
) => {
  const docTpl = findConfiguredTemplate(systemSettings, 'staff_id_card');
  const legacyTpl = systemSettings?.id_card_templates?.staff_template;
  const headerColor = docTpl?.accent_color || legacyTpl?.header_color || '#0f766e';
  const [r, g, b] = hexToRgbTuple(headerColor, [15, 118, 110]);
  const cardSubtitle = (
    docTpl?.title ||
    (staff.staff_type === 'teaching' ? 'FACULTY IDENTITY CARD' : 'STAFF IDENTITY CARD')
  ).slice(0, 42);
  const footerNote =
    legacyTpl?.footer_note ||
    docTpl?.signatory ||
    'Authorized Faculty & Staff Identity Card · Official Institute ID';
  const showDesignation = legacyTpl?.show_designation !== false;
  const showDepartment = legacyTpl?.show_department !== false;
  const showBloodGroup = legacyTpl?.show_blood_group !== false;

  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: [85.6, 54] });
  // Card header
  pdf.setFillColor(r, g, b);
  pdf.rect(0, 0, 85.6, 14, 'F');
  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9);
  pdf.text(instituteName.slice(0, 38), 4, 6.5);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.5);
  pdf.text(cardSubtitle, 4, 11);

  // Body
  pdf.setTextColor(15, 23, 42);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10);
  pdf.text(staff.full_name.slice(0, 28), 6, 22);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.text(`Employee ID: ${staff.employee_id || '—'}`, 6, 27);
  let y = 31.5;
  if (showDesignation) {
    pdf.text(`Designation: ${(staff.designation || staff.user_role_name || 'Faculty / Staff').slice(0, 32)}`, 6, y);
    y += 4.5;
  }
  if (showDepartment) {
    pdf.text(`Department: ${(staff.department || 'General').slice(0, 32)}`, 6, y);
    y += 4.5;
  }
  const bloodText = showBloodGroup ? ` | Blood: ${staff.blood_group || '—'}` : '';
  pdf.text(`Ph: ${staff.phone || institutePhone || '—'}${bloodText}`, 6, y);

  if (attendanceQrPngDataUrl) {
    pdf.addImage(attendanceQrPngDataUrl, 'PNG', 66, 19, 18, 18);
    pdf.setFontSize(4.5);
    pdf.text('SCAN FOR ATTENDANCE', 66, 38.5);
  }

  // Footer strip
  pdf.setFillColor(240, 253, 250);
  pdf.rect(0, 48.5, 85.6, 5.5, 'F');
  pdf.setFontSize(6);
  pdf.setTextColor(17, 94, 89);
  pdf.text(footerNote.slice(0, 72), 4, 52);

  const safeId = (staff.employee_id || staff.full_name).replace(/[^a-z0-9_-]/gi, '_');
  pdf.save(`Staff_ID_Card_${safeId}.pdf`);
};

const StaffIdCardModal = ({
  staff,
  instituteName = 'Educational Institution',
  instituteAddress,
  institutePhone,
  systemSettings,
  onClose,
}: StaffIdCardModalProps) => {
  const photo = getFullPhotoUrl(staff.photo_url);
  const configuredTemplate = useMemo(
    () => findConfiguredTemplate(systemSettings, 'staff_id_card'),
    [systemSettings],
  );
  const legacyTpl = systemSettings?.id_card_templates?.staff_template;
  const headerColor = configuredTemplate?.accent_color || legacyTpl?.header_color || '#0f766e';
  const cardTitle =
    configuredTemplate?.title ||
    (staff.staff_type === 'teaching' ? 'FACULTY IDENTITY CARD' : 'STAFF IDENTITY CARD');
  const showDesignation = legacyTpl?.show_designation !== false;
  const showDepartment = legacyTpl?.show_department !== false;
  const showBloodGroup = legacyTpl?.show_blood_group !== false;
  const footerText =
    legacyTpl?.footer_note ||
    configuredTemplate?.signatory ||
    instituteAddress ||
    institutePhone ||
    'Authorized Signatory';

  const [viewMode, setViewMode] = useState<'card' | 'template'>('card');
  const [attendanceQrToken, setAttendanceQrToken] = useState<string | null>(
    staff.attendance_qr_token || null,
  );
  const [attendanceQrPngDataUrl, setAttendanceQrPngDataUrl] = useState('');
  const [attendanceQrLoading, setAttendanceQrLoading] = useState(!staff.attendance_qr_token);
  const attendanceQrCanvasRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (staff.attendance_qr_token) {
      setAttendanceQrToken(staff.attendance_qr_token);
      setAttendanceQrLoading(false);
      return;
    }

    let active = true;
    setAttendanceQrToken(null);
    setAttendanceQrPngDataUrl('');
    setAttendanceQrLoading(true);
    getStaffAttendanceCardQrToken(staff.id)
      .then(({ token }) => {
        if (active) setAttendanceQrToken(token);
      })
      .catch(() => {
        if (active) setAttendanceQrToken(null);
      })
      .finally(() => {
        if (active) setAttendanceQrLoading(false);
      });
    return () => {
      active = false;
    };
  }, [staff.id, staff.attendance_qr_token]);

  useEffect(() => {
    if (!attendanceQrToken) return;
    const canvas = attendanceQrCanvasRef.current?.querySelector('canvas');
    if (canvas) setAttendanceQrPngDataUrl(canvas.toDataURL('image/png'));
  }, [attendanceQrToken]);

  const renderedCustomHtml = useMemo(() => {
    if (!configuredTemplate?.body_html) return '';
    const trimmedBody = configuredTemplate.body_html.trim();

    let templateHtml = trimmedBody;
    if (!/\{\{\s*attendance_qr\s*\}\}/i.test(trimmedBody)) {
      const lower = trimmedBody.toLowerCase();
      const outerOpenEnd = trimmedBody.indexOf('>') + 1;
      const outerCloseIdx = lower.lastIndexOf('</div>');
      const innerCloseIdx = outerCloseIdx !== -1 ? lower.lastIndexOf('</div>', outerCloseIdx - 1) : -1;
      const footerOpenIdx = innerCloseIdx !== -1 ? lower.lastIndexOf('<div', innerCloseIdx) : -1;

      let headerEndIdx = -1;
      const headerOpenIdx = outerOpenEnd > 0 ? lower.indexOf('<div', outerOpenEnd) : -1;
      if (headerOpenIdx !== -1) {
        let depth = 0;
        let pos = headerOpenIdx;
        while (pos < lower.length) {
          const nextOpen = lower.indexOf('<div', pos);
          const nextClose = lower.indexOf('</div>', pos);
          if (nextClose === -1) break;
          if (nextOpen !== -1 && nextOpen < nextClose) {
            depth += 1;
            pos = nextOpen + 4;
          } else {
            depth -= 1;
            pos = nextClose + 6;
            if (depth === 0) {
              headerEndIdx = pos;
              break;
            }
          }
        }
      }

      const qrSideBlock =
        '<div style="display:flex;flex-direction:column;align-items:center;gap:4px;flex-shrink:0;">' +
        '{{attendance_qr}}' +
        '<span style="font-size:9px;color:#475569;font-weight:500;">Scan for attendance</span>' +
        '</div>';

      if (headerEndIdx !== -1 && footerOpenIdx > headerEndIdx) {
        const outerTag = trimmedBody
          .slice(0, outerOpenEnd)
          .replace(/(max-width|width)\s*:\s*\d+px/gi, 'max-width:440px');
        const headerHtml = trimmedBody.slice(outerOpenEnd, headerEndIdx);
        const bodyHtml = trimmedBody.slice(headerEndIdx, footerOpenIdx);
        const footerAndClose = trimmedBody.slice(footerOpenIdx);
        templateHtml =
          `${outerTag}${headerHtml}` +
          `<div style="display:flex;align-items:center;justify-content:space-between;gap:14px;padding-right:16px;">` +
          `<div style="flex:1;min-width:0;">${bodyHtml}</div>` +
          `${qrSideBlock}</div>` +
          `${footerAndClose}`;
      } else if (outerCloseIdx !== -1) {
        const insertIdx = footerOpenIdx !== -1 ? footerOpenIdx : outerCloseIdx;
        templateHtml = `${trimmedBody.slice(0, insertIdx)}<div style="padding:8px 14px;display:flex;justify-content:flex-end;">${qrSideBlock}</div>${trimmedBody.slice(insertIdx)}`;
      } else {
        templateHtml = `<div style="display:inline-flex;align-items:center;gap:14px;"><div>${trimmedBody}</div>${qrSideBlock}</div>`;
      }
    }
    return renderDocumentHtmlTemplate(templateHtml, {
      institute_name: instituteName,
      staff_name: staff.full_name,
      staff_id: staff.employee_id || '—',
      designation: showDesignation ? staff.designation || staff.user_role_name || 'Faculty / Staff' : '—',
      department: showDepartment ? staff.department || 'General' : '—',
      phone: staff.phone || institutePhone || '—',
      blood_group: showBloodGroup ? staff.blood_group || '—' : 'N/A',
      signatory: configuredTemplate.signatory || 'Director / HR Head',
      accent_color: headerColor,
      date: new Date().toLocaleDateString('en-IN'),
      attendance_qr_data_url: attendanceQrPngDataUrl,
    });
  }, [
    configuredTemplate,
    instituteName,
    staff,
    institutePhone,
    showDesignation,
    showDepartment,
    showBloodGroup,
    headerColor,
    attendanceQrPngDataUrl,
  ]);

  const handlePrint = () => {
    if (viewMode === 'template' && renderedCustomHtml) {
      printDocumentHtml(`ID Card - ${staff.full_name}`, renderedCustomHtml);
      return;
    }
    if (renderedCustomHtml) {
      printDocumentHtml(`ID Card - ${staff.full_name}`, renderedCustomHtml);
      return;
    }
    window.print();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-default-200 pb-3">
          <div>
            <h2 className="text-base font-semibold text-default-900">
              {staff.staff_type === 'teaching' ? 'Teacher Identity Card' : 'Staff Identity Card'}
            </h2>
            <p className="text-xs text-default-500">
              Dynamically generated from System Settings Staff ID Card Template
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-default-500 hover:bg-default-100"
            aria-label="Close ID card modal"
          >
            <LuX className="size-4" />
          </button>
        </div>

        {configuredTemplate?.body_html && (
          <div className="mt-3 flex gap-2 rounded-lg bg-default-100 p-1 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('card')}
              className={`flex-1 rounded-md py-1.5 font-medium transition ${
                viewMode === 'card'
                  ? 'bg-white text-primary shadow-xs'
                  : 'text-default-600 hover:text-default-900'
              }`}
            >
              Smart Photo Card
            </button>
            <button
              type="button"
              onClick={() => setViewMode('template')}
              className={`flex-1 rounded-md py-1.5 font-medium transition ${
                viewMode === 'template'
                  ? 'bg-white text-primary shadow-xs'
                  : 'text-default-600 hover:text-default-900'
              }`}
            >
              Configured Template View
            </button>
          </div>
        )}

        {viewMode === 'template' && renderedCustomHtml ? (
          <div
            className="my-5 flex justify-center overflow-x-auto rounded-xl border border-default-200 bg-default-50 p-3"
            dangerouslySetInnerHTML={{ __html: renderedCustomHtml }}
          />
        ) : (
          <div className="my-5 overflow-hidden rounded-xl border border-default-200 shadow-md print:shadow-none">
            <div className="px-4 py-3 text-white" style={{ backgroundColor: headerColor }}>
              <p className="truncate text-sm font-bold tracking-wide">{instituteName}</p>
              <p className="text-[10px] uppercase tracking-widest opacity-85">{cardTitle}</p>
            </div>

            <div className="flex items-start gap-4 bg-white p-4">
              <div className="shrink-0">
                {photo ? (
                  <img
                    src={photo}
                    alt={staff.full_name}
                    className="size-20 rounded-lg border border-default-200 object-cover"
                  />
                ) : (
                  <div
                    className="flex size-20 items-center justify-center rounded-lg border text-xl font-bold"
                    style={{
                      borderColor: headerColor,
                      color: headerColor,
                      backgroundColor: '#f8fafc',
                    }}
                  >
                    {getInitials(staff.full_name)}
                  </div>
                )}
                <span className="mt-1.5 block rounded bg-emerald-50 px-1.5 py-0.5 text-center text-[10px] font-semibold uppercase text-emerald-700">
                  {staff.employment_status.replace('_', ' ')}
                </span>
              </div>

              <div className="min-w-0 flex-1 space-y-1 text-xs">
                <p className="truncate text-base font-bold text-default-900">{staff.full_name}</p>
                <p className="font-semibold" style={{ color: headerColor }}>
                  ID: {staff.employee_id || '—'}
                </p>
                {showDesignation && (
                  <p className="text-default-700">
                    <span className="font-medium text-default-500">Designation:</span>{' '}
                    {staff.designation || staff.user_role_name || 'Faculty / Staff'}
                  </p>
                )}
                {showDepartment && (
                  <p className="text-default-700">
                    <span className="font-medium text-default-500">Department:</span>{' '}
                    {staff.department || 'General'}
                  </p>
                )}
                <div className="flex flex-wrap gap-x-3 text-default-700">
                  <span>
                    <span className="font-medium text-default-500">Phone:</span>{' '}
                    {staff.phone || institutePhone || '—'}
                  </span>
                  {showBloodGroup && (
                    <span>
                      <span className="font-medium text-default-500">Blood:</span>{' '}
                      {staff.blood_group || '—'}
                    </span>
                  )}
                </div>
              </div>
              <div className="flex shrink-0 flex-col items-center gap-1">
                {attendanceQrToken ? (
                  <QRCodeSVG
                    aria-label="Permanent staff ID attendance QR code"
                    size={76}
                    level="M"
                    value={attendanceQrToken}
                  />
                ) : (
                  <div className="flex size-[76px] items-center justify-center rounded border border-dashed border-default-300 text-center text-[9px] text-default-500">
                    {attendanceQrLoading ? 'Loading QR' : 'QR unavailable'}
                  </div>
                )}
                <span className="text-[9px] font-medium text-default-600">Scan for attendance</span>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-default-100 bg-default-50 px-4 py-2 text-[10px] text-default-500">
              <span className="capitalize">{staff.staff_type.replace('_', ' ')}</span>
              <span className="max-w-[220px] truncate">{footerText}</span>
            </div>
          </div>
        )}

        <div ref={attendanceQrCanvasRef} className="hidden" aria-hidden="true">
          {attendanceQrToken && <QRCodeCanvas value={attendanceQrToken} size={256} level="M" />}
        </div>

        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={handlePrint}
            className="btn border border-default-200 bg-white text-default-700 hover:bg-default-50"
          >
            <LuPrinter className="me-1.5 size-4" />Print
          </button>
          <button
            type="button"
            onClick={() =>
              downloadStaffIdCardPdf(
                staff,
                instituteName,
                institutePhone,
                systemSettings,
                attendanceQrPngDataUrl,
              )
            }
            className="btn bg-primary text-white hover:bg-primary/90"
          >
            <LuDownload className="me-1.5 size-4" />Download PDF Card
          </button>
        </div>
      </section>
    </div>
  );
};

export default StaffIdCardModal;
