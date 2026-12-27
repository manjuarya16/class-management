import { useState } from 'react';
import PageMeta from '@/components/PageMeta';
import { Link } from 'react-router-dom';
import { jsPDF } from 'jspdf';
import { LuChevronDown, LuDownload, LuPlus, LuUpload } from 'react-icons/lu';
import AdmissionDetails from './components/AdmissionDetails';
import AdmissionDelete from './components/AdmissionDelete';
import BulkStudentImportModal from '../components/BulkStudentImportModal';
import { getAdmissionApplicants } from '@/store/admissionStore';
import { usePermissions } from '@/utils/permissions';
import { showError, showSuccess } from '@/utils/swal';

const Index = () => {
  const { can } = usePermissions();
  const canAddAdmission = can('students.admission', 'can_add');
  const [showImportModal, setShowImportModal] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  const handleExportCsv = async () => {
    setIsExporting(true);
    try {
      const list = await getAdmissionApplicants();
      const header = ['Application No', 'Student Name', 'Course', 'Parent', 'Phone', 'Applied Date', 'Status'];
      const rows = list.map((a) => [
        a.applicationNo,
        a.name,
        a.classApplied,
        a.parent,
        a.parentPhone || a.studentPhone || '',
        a.appliedDate,
        a.status,
      ]);
      const csv = [header, ...rows]
        .map((cols) => cols.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))
        .join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `admissions_export_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      void showSuccess('Exported CSV', `Downloaded ${list.length} admission records.`);
    } catch (error: unknown) {
      void showError('Export Failed', error instanceof Error ? error.message : 'Unable to export admissions');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportPdf = async () => {
    setIsExporting(true);
    try {
      const list = await getAdmissionApplicants();
      const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(14);
      pdf.text('Admissions Register Export', 14, 16);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(9);
      pdf.text(`Generated: ${new Date().toLocaleDateString('en-IN')} · Total: ${list.length}`, 14, 22);

      let y = 30;
      pdf.setFont('helvetica', 'bold');
      pdf.text('App No', 14, y);
      pdf.text('Student Name', 45, y);
      pdf.text('Course', 95, y);
      pdf.text('Status', 148, y);
      pdf.text('Applied On', 178, y);
      y += 5;
      pdf.setFont('helvetica', 'normal');

      for (const a of list) {
        if (y > 280) {
          pdf.addPage();
          y = 16;
        }
        pdf.text(String(a.applicationNo || '').slice(0, 16), 14, y);
        pdf.text(String(a.name || '').slice(0, 26), 45, y);
        pdf.text(String(a.classApplied || '').slice(0, 26), 95, y);
        pdf.text(String(a.status || '').slice(0, 18), 148, y);
        pdf.text(String(a.appliedDate || '').slice(0, 12), 178, y);
        y += 6;
      }

      pdf.save(`admissions_export_${new Date().toISOString().slice(0, 10)}.pdf`);
      void showSuccess('Exported PDF', `Downloaded ${list.length} admission records.`);
    } catch (error: unknown) {
      void showError('Export Failed', error instanceof Error ? error.message : 'Unable to export PDF');
    } finally {
      setIsExporting(false);
    }
  };

  const toolbarActions = (
    <>
      <button
        type="button"
        onClick={() => setShowImportModal(true)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50 whitespace-nowrap"
      >
        <LuUpload className="size-4" />
        Import
      </button>
      <details className="hs-dropdown relative inline-flex">
        <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50 whitespace-nowrap">
          <LuDownload className="size-4" />
          {isExporting ? 'Exporting...' : 'Export'}
          <LuChevronDown className="size-4" />
        </summary>
        <div className="hs-dropdown-menu absolute end-0 z-20 mt-2 min-w-36 rounded-lg border border-default-200 bg-white p-1 shadow-lg">
          <button
            type="button"
            disabled={isExporting}
            onClick={() => void handleExportCsv()}
            className="w-full rounded px-3 py-2 text-start text-sm text-default-700 hover:bg-default-100"
          >
            Export CSV
          </button>
          <button
            type="button"
            disabled={isExporting}
            onClick={() => void handleExportPdf()}
            className="w-full rounded px-3 py-2 text-start text-sm text-default-700 hover:bg-default-100"
          >
            Export PDF
          </button>
        </div>
      </details>
      {canAddAdmission && (
        <Link
          to="/students/admission/create"
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-primary/90 whitespace-nowrap"
        >
          <LuPlus className="size-4" />
          New Admission
        </Link>
      )}
    </>
  );

  return (
    <>
      <PageMeta title="Admissions" />
      <main className="space-y-5">
        <AdmissionDetails toolbarActions={toolbarActions} />
      </main>
      <AdmissionDelete />
      {showImportModal && (
        <BulkStudentImportModal
          onClose={() => setShowImportModal(false)}
          onSuccess={() => window.location.reload()}
        />
      )}
    </>
  );
};

export default Index;
