import { useEffect, useMemo, useRef, useState } from 'react';
import { jsPDF } from 'jspdf';
import { QRCodeCanvas, QRCodeSVG } from 'qrcode.react';
import { LuDownload, LuPrinter, LuX } from 'react-icons/lu';
import { getFullPhotoUrl } from '@/store/admissionStore';
import { getStudentAttendanceCardQrToken } from '@/services/attendanceService';
import type {
  StudentFeeRecord,
  StudentIdCardModalProps,
} from '@/interfaces/studentInterface';
import type { InstituteSystemSettingsPayload } from '@/services/systemSettingsService';
import {
  findConfiguredTemplate,
  hexToRgbTuple,
  printDocumentHtml,
  renderDocumentHtmlTemplate,
} from '@/utils/documentTemplateRenderer';

const getInitials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || 'ST';

export const downloadStudentIdCardPdf = (
  student: StudentFeeRecord,
  attendanceQrPngDataUrl: string,
  instituteName = 'Institution Name',
  institutePhone?: string | null,
  systemSettings?: InstituteSystemSettingsPayload['settings'] | null,
) => {
  const docTpl = findConfiguredTemplate(systemSettings, 'student_id_card');
  const legacyTpl = systemSettings?.id_card_templates?.student_template;
  const headerColor = docTpl?.accent_color || legacyTpl?.header_color || '#1e3a8a';
  const [r, g, b] = hexToRgbTuple(headerColor, [30, 58, 138]);
  const cardSubtitle = (docTpl?.title || 'STUDENT IDENTITY CARD').slice(0, 42);
  const footerNote =
    legacyTpl?.footer_note ||
    'Authorized Student Identity Card · Valid for Current Academic Session';
  const sessionYear =
    student.academic_year || systemSettings?.academic_year?.current_year || '2026-27';
  const showBloodGroup = legacyTpl?.show_blood_group !== false;
  const showGuardianPhone = legacyTpl?.show_guardian_phone !== false;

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
  pdf.text(student.name.slice(0, 28), 6, 22);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.text(`Student ID: ${student.student_id || student.admission_no || '-'}`, 6, 27);
  pdf.text(`Course: ${(student.course_name || 'Enrolled Program').slice(0, 34)}`, 6, 31.5);
  pdf.text(`Batch: ${(student.batch_name || 'Unassigned').slice(0, 32)}`, 6, 36);
  const bloodText = showBloodGroup ? ` | Blood: ${student.blood_group || '—'}` : '';
  pdf.text(`Roll: ${student.roll_number || '—'} | Yr: ${sessionYear}${bloodText}`, 6, 40.5);
  if (showGuardianPhone) {
    pdf.text(`Emergency Ph: ${student.guardian_phone || student.phone || institutePhone || '—'}`, 6, 45);
  }
  pdf.addImage(attendanceQrPngDataUrl, 'PNG', 66, 19, 18, 18);
  pdf.setFontSize(4.5);
  pdf.text('SCAN FOR ATTENDANCE', 66, 38.5);

  // Footer strip
  pdf.setFillColor(241, 245, 249);
  pdf.rect(0, 48.5, 85.6, 5.5, 'F');
  pdf.setFontSize(6);
  pdf.setTextColor(71, 85, 105);
  pdf.text(footerNote.slice(0, 72), 4, 52);

  const safeId = (student.student_id || student.name).replace(/[^a-z0-9_-]/gi, '_');
  pdf.save(`ID_Card_${safeId}.pdf`);
};

const StudentIdCardModal = ({
  student,
  instituteName = 'Educational Institution',
  instituteAddress,
  institutePhone,
  systemSettings,
  onClose,
}: StudentIdCardModalProps) => {
  const photo = getFullPhotoUrl(student.photo_url);
  const configuredTemplate = useMemo(
    () => findConfiguredTemplate(systemSettings, 'student_id_card'),
    [systemSettings],
  );
  const legacyTpl = systemSettings?.id_card_templates?.student_template;
  const headerColor = configuredTemplate?.accent_color || legacyTpl?.header_color || '#1e3a8a';
  const cardTitle = configuredTemplate?.title || 'Official Student ID Card';
  const sessionYear =
    student.academic_year || systemSettings?.academic_year?.current_year || '2026-27';
  const showPhoto = legacyTpl?.show_photo !== false;
  const showBloodGroup = legacyTpl?.show_blood_group !== false;
  const showGuardianPhone = legacyTpl?.show_guardian_phone !== false;
  const footerText =
    legacyTpl?.footer_note ||
    instituteAddress ||
    institutePhone ||
    configuredTemplate?.signatory ||
    'Authorized Signature';

  const [viewMode, setViewMode] = useState<'card' | 'template'>(
    configuredTemplate?.body_html ? 'card' : 'card',
  );
  const [attendanceQrToken, setAttendanceQrToken] = useState<string | null>(null);
  const [attendanceQrPngDataUrl, setAttendanceQrPngDataUrl] = useState('');
  const [attendanceQrLoading, setAttendanceQrLoading] = useState(true);
  const [attendanceQrError, setAttendanceQrError] = useState('');
  const [attendanceQrRetry, setAttendanceQrRetry] = useState(0);
  const attendanceQrCanvasRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    setAttendanceQrToken(null);
    setAttendanceQrPngDataUrl('');
    setAttendanceQrError('');
    setAttendanceQrLoading(true);
    getStudentAttendanceCardQrToken(student.id)
      .then(({ token }) => {
        if (active) setAttendanceQrToken(token);
      })
      .catch((reason: unknown) => {
        if (active) {
          setAttendanceQrError(
            reason instanceof Error ? reason.message : 'Unable to load the student attendance QR code.',
          );
        }
      })
      .finally(() => {
        if (active) setAttendanceQrLoading(false);
      });
    return () => {
      active = false;
    };
  }, [student.id, attendanceQrRetry]);

  useEffect(() => {
    if (!attendanceQrToken) return;
    const canvas = attendanceQrCanvasRef.current?.querySelector('canvas');
    if (canvas) setAttendanceQrPngDataUrl(canvas.toDataURL('image/png'));
  }, [attendanceQrToken]);

  const renderedCustomHtml = useMemo(() => {
    if (!configuredTemplate?.body_html) return '';
    const templateHtml = /\{\{\s*attendance_qr\s*\}\}/i.test(configuredTemplate.body_html)
      ? configuredTemplate.body_html
      : `${configuredTemplate.body_html}<div style="margin-top:8px;text-align:right;">{{attendance_qr}}</div>`;
    return renderDocumentHtmlTemplate(templateHtml, {
      institute_name: instituteName,
      student_name: student.name,
      student_id: student.student_id || student.admission_no || '—',
      roll_number: student.roll_number || '—',
      course_name: student.course_name || 'Enrolled',
      batch_name: student.batch_name || 'Standard',
      academic_year: sessionYear,
      blood_group: showBloodGroup ? student.blood_group || '—' : 'N/A',
      guardian_phone: showGuardianPhone ? student.guardian_phone || student.phone || '—' : '—',
      signatory: configuredTemplate.signatory || 'Principal / Authorized Signatory',
      accent_color: headerColor,
      date: new Date().toLocaleDateString('en-IN'),
      attendance_qr_data_url: attendanceQrPngDataUrl,
    });
  }, [
    configuredTemplate,
    instituteName,
    student,
    sessionYear,
    showBloodGroup,
    showGuardianPhone,
    headerColor,
    attendanceQrPngDataUrl,
  ]);

  const handlePrint = () => {
    if (!attendanceQrPngDataUrl) return;
    if (viewMode === 'template' && renderedCustomHtml) {
      printDocumentHtml(`ID Card - ${student.name}`, renderedCustomHtml);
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
            <h2 className="text-base font-semibold text-default-900">Student Identity Card</h2>
            <p className="text-xs text-default-500">
              Configured from System Settings ID Card Template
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
              Smart ID Card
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
              Custom Template View
            </button>
          </div>
        )}

        {attendanceQrToken && (
          <div className="hidden" aria-hidden="true" ref={attendanceQrCanvasRef}>
            <QRCodeCanvas value={attendanceQrToken} size={256} level="M" />
          </div>
        )}

        {viewMode === 'template' && renderedCustomHtml ? (
          <div
            className="my-5 flex justify-center overflow-x-auto rounded-xl border border-default-200 bg-default-50 p-3"
            dangerouslySetInnerHTML={{ __html: renderedCustomHtml }}
          />
        ) : (
          <div className="my-5 overflow-hidden rounded-xl border border-default-200 shadow-md print:shadow-none">
            <div
              className="px-4 py-3 text-white"
              style={{ backgroundColor: headerColor }}
            >
              <p className="truncate text-sm font-bold tracking-wide">{instituteName}</p>
              <p className="text-[10px] uppercase tracking-widest opacity-85">
                {cardTitle}
              </p>
            </div>

            <div className="flex items-start gap-4 bg-white p-4">
              {showPhoto && (
                <div className="shrink-0">
                  {photo ? (
                    <img
                      src={photo}
                      alt={student.name}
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
                      {getInitials(student.name)}
                    </div>
                  )}
                  <span className="mt-1.5 block rounded bg-emerald-50 px-1.5 py-0.5 text-center text-[10px] font-semibold uppercase text-emerald-700">
                    {student.status || 'Active'}
                  </span>
                </div>
              )}

              <div className="min-w-0 flex-1 space-y-1 text-xs">
                <p className="truncate text-base font-bold text-default-900">{student.name}</p>
                <p className="font-semibold" style={{ color: headerColor }}>
                  ID: {student.student_id || student.admission_no || '—'}
                </p>
                <p className="text-default-700">
                  <span className="font-medium text-default-500">Course:</span>{' '}
                  {student.course_name || 'Enrolled'}
                </p>
                <p className="text-default-700">
                  <span className="font-medium text-default-500">Batch:</span>{' '}
                  {student.batch_name || 'Standard'}
                </p>
                <div className="flex flex-wrap gap-x-3 text-default-700">
                  <span>
                    <span className="font-medium text-default-500">Roll:</span>{' '}
                    {student.roll_number || '—'}
                  </span>
                  {showBloodGroup && (
                    <span>
                      <span className="font-medium text-default-500">Blood:</span>{' '}
                      {student.blood_group || '—'}
                    </span>
                  )}
                </div>
                {showGuardianPhone && (
                  <p className="text-default-700">
                    <span className="font-medium text-default-500">Guardian Ph:</span>{' '}
                    {student.guardian_phone || student.phone || '—'}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 flex-col items-center gap-1">
                {attendanceQrToken ? (
                  <QRCodeSVG
                    aria-label="Permanent student ID attendance QR code"
                    size={82}
                    level="M"
                    value={attendanceQrToken}
                  />
                ) : (
                  <div className="flex size-[82px] items-center justify-center rounded border border-dashed border-default-300 text-center text-[9px] text-default-500">
                    {attendanceQrLoading ? 'Loading QR' : 'QR unavailable'}
                  </div>
                )}
                <span className="text-[9px] font-medium text-default-600">Scan for attendance</span>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-default-100 bg-default-50 px-4 py-2 text-[10px] text-default-500">
              <span>Session: {sessionYear}</span>
              <span className="max-w-[200px] truncate">{footerText}</span>
            </div>
          </div>
        )}

        {attendanceQrError && (
          <div className="mt-3 flex items-center justify-between gap-3 text-sm text-danger" role="alert">
            <p>{attendanceQrError}</p>
            <button
              type="button"
              onClick={() => setAttendanceQrRetry((attempt) => attempt + 1)}
              className="shrink-0 font-semibold text-primary hover:underline"
            >
              Try again
            </button>
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={handlePrint}
            disabled={!attendanceQrPngDataUrl}
            className="btn border border-default-200 bg-white text-default-700 hover:bg-default-50 disabled:opacity-60"
          >
            <LuPrinter className="me-1.5 size-4" />Print
          </button>
          <button
            type="button"
            onClick={() => {
              if (!attendanceQrPngDataUrl) return;
              downloadStudentIdCardPdf(
                student,
                attendanceQrPngDataUrl,
                instituteName,
                institutePhone,
                systemSettings,
              );
            }}
            disabled={!attendanceQrPngDataUrl}
            className="btn bg-primary text-white hover:bg-primary/90 disabled:opacity-60"
          >
            <LuDownload className="me-1.5 size-4" />Download PDF Card
          </button>
        </div>
      </section>
    </div>
  );
};

export default StudentIdCardModal;
