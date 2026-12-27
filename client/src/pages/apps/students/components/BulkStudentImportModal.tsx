import { useState, type ChangeEvent } from 'react';
import * as XLSX from 'xlsx';
import { LuDownload, LuFileSpreadsheet, LuUpload, LuX } from 'react-icons/lu';
import { bulkImportStudents } from '@/store/studentStore';
import type {
  BulkImportStudentRow,
  BulkStudentImportModalProps,
} from '@/interfaces/studentInterface';
import { showError, showSuccess } from '@/utils/swal';

const normalizeHeader = (header: string): string =>
  header.trim().toLowerCase().replace(/[\s/()-]+/g, '_');

const mapRawObjectToRow = (raw: Record<string, unknown>): BulkImportStudentRow | null => {
  const normalized: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    const header = normalizeHeader(k);
    if ((header === 'date_of_birth' || header === 'dob') && typeof v === 'number') {
      const date = XLSX.SSF.parse_date_code(v);
      normalized[header] = date
        ? `${String(date.y).padStart(4, '0')}-${String(date.m).padStart(2, '0')}-${String(date.d).padStart(2, '0')}`
        : String(v);
    } else {
      normalized[header] = String(v ?? '').trim();
    }
  }
  const student_name =
    normalized.student_name || normalized.full_name || normalized.name || '';
  const phone =
    normalized.phone || normalized.mobile || normalized.student_phone || normalized.contact || '';
  if (!student_name || !phone) return null;

  return {
    student_name,
    phone,
    email: normalized.email || normalized.student_email || '',
    date_of_birth: normalized.date_of_birth || normalized.dob || '',
    gender: normalized.gender || '',
    guardian_name: normalized.guardian_name || normalized.parent_name || normalized.father_name || '',
    guardian_phone: normalized.guardian_phone || normalized.parent_phone || '',
    guardian_email: normalized.guardian_email || normalized.parent_email || '',
    address: normalized.address || '',
    city: normalized.city || '',
    state: normalized.state || '',
    pincode: normalized.pincode || '',
    course_name_or_code: normalized.course || normalized.course_name || normalized.course_code || normalized.class || '',
    branch_name: normalized.branch || normalized.branch_name || '',
    batch_name: normalized.batch || normalized.batch_name || '',
    roll_number: normalized.roll_number || normalized.roll_no || '',
    academic_year: normalized.academic_year || '',
    paid_amount: (normalized.paid_amount || normalized.fees_paid)
      ? Number(normalized.paid_amount || normalized.fees_paid)
      : 0,
    payment_method: normalized.payment_method || 'cash',
  };
};

const BulkStudentImportModal = ({ onClose, onSuccess }: BulkStudentImportModalProps) => {
  const [parsedRows, setParsedRows] = useState<BulkImportStudentRow[]>([]);
  const [fileName, setFileName] = useState('');
  const [parseError, setParseError] = useState('');
  const [isImporting, setIsImporting] = useState(false);
  const [resultSummary, setResultSummary] = useState<{
    imported_count: number;
    skipped_count: number;
    skipped: Array<{ row: number; student_name: string; reason: string }>;
  } | null>(null);

  const downloadTemplate = () => {
    const sampleRows = [
      {
        student_name: 'Aarav Sharma',
        phone: '9876543210',
        email: 'aarav@example.com',
        date_of_birth: '2004-05-14',
        gender: 'Male',
        guardian_name: 'Rajesh Sharma',
        guardian_phone: '9876500001',
        guardian_email: 'rajesh@example.com',
        address: 'MG Road',
        city: 'Pune',
        state: 'Maharashtra',
        pincode: '411001',
        course: '',
        branch: '',
        batch: '',
        roll_number: 'ROLL-101',
        academic_year: '2026-2027',
        paid_amount: 15000,
        payment_method: 'cash',
      },
    ];
    const worksheet = XLSX.utils.json_to_sheet(sampleRows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Students');
    XLSX.writeFile(workbook, 'student_bulk_import_template.xlsx');
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setParseError('');
    setResultSummary(null);

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const sheetName = workbook.SheetNames[0];
      if (!sheetName) {
        setParseError('The selected workbook contains no sheets.');
        return;
      }
      const rawJson = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[sheetName]!);
      if (rawJson.length > 500) {
        setParseError('A maximum of 500 students can be imported at a time.');
        setParsedRows([]);
        return;
      }
      const valid = rawJson.map(mapRawObjectToRow).filter((r): r is BulkImportStudentRow => r !== null);
      if (valid.length === 0) {
        setParseError('No valid rows found. Ensure "student_name" and "phone" columns are filled.');
        setParsedRows([]);
        return;
      }
      const rowErrors: string[] = [];
      valid.forEach((row, index) => {
        const rowNumber = index + 2;
        const paidAmount = Number(row.paid_amount ?? 0);
        if (!/^[0-9]{10}$/.test(row.phone)) rowErrors.push(`Row ${rowNumber}: phone must be 10 digits.`);
        if (row.email && (row.email.length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email))) {
          rowErrors.push(`Row ${rowNumber}: enter a valid email of 150 characters or fewer.`);
        }
        if (row.date_of_birth) {
          const date = /^\d{4}-\d{2}-\d{2}$/.test(row.date_of_birth)
            ? new Date(`${row.date_of_birth}T00:00:00.000Z`)
            : null;
          if (!date || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== row.date_of_birth || row.date_of_birth > new Date().toISOString().slice(0, 10)) {
            rowErrors.push(`Row ${rowNumber}: enter a valid date of birth in YYYY-MM-DD format.`);
          }
        }
        if (row.guardian_phone && !/^[0-9]{10}$/.test(row.guardian_phone)) {
          rowErrors.push(`Row ${rowNumber}: guardian phone must be 10 digits.`);
        }
        if (row.guardian_email && (row.guardian_email.length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.guardian_email))) {
          rowErrors.push(`Row ${rowNumber}: enter a valid guardian email of 150 characters or fewer.`);
        }
        if (row.pincode && !/^[0-9]{6}$/.test(row.pincode)) rowErrors.push(`Row ${rowNumber}: PIN code must be 6 digits.`);
        if (!Number.isFinite(paidAmount) || paidAmount < 0 || paidAmount > 100000000) {
          rowErrors.push(`Row ${rowNumber}: paid amount must be between 0 and 100,000,000.`);
        }
        const limits: Array<[string | undefined, number]> = [
          [row.student_name, 150], [row.gender, 30], [row.guardian_name, 150],
          [row.address, 500], [row.city, 100], [row.state, 100], [row.pincode, 20],
          [row.course_name_or_code, 150], [row.branch_name, 150], [row.batch_name, 150],
          [row.roll_number, 50], [row.academic_year, 30], [row.payment_method, 40],
        ];
        if (limits.some(([value, max]) => (value ?? '').length > max)) {
          rowErrors.push(`Row ${rowNumber}: one or more fields exceed their maximum length.`);
        }
      });
      if (rowErrors.length > 0) {
        setParseError(rowErrors.slice(0, 5).join(' '));
        setParsedRows([]);
        return;
      }
      setParsedRows(valid);
    } catch (error: unknown) {
      setParseError(error instanceof Error ? error.message : 'Unable to parse spreadsheet');
      setParsedRows([]);
    }
  };

  const handleImport = async () => {
    if (parsedRows.length === 0) return;
    setIsImporting(true);
    try {
      const res = await bulkImportStudents(parsedRows);
      setResultSummary(res);
      void showSuccess(
        'Bulk Import Complete',
        `Imported ${res.imported_count} student(s)${res.skipped_count ? `, skipped ${res.skipped_count}` : ''}.`,
      );
      if (res.imported_count > 0) {
        onSuccess();
      }
    } catch (error: unknown) {
      void showError('Import Failed', error instanceof Error ? error.message : 'Bulk import failed');
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section className="w-full max-w-2xl rounded-xl bg-white p-5 shadow-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-default-200 pb-3">
          <div className="flex items-center gap-2">
            <LuFileSpreadsheet className="size-5 text-emerald-600" />
            <h2 className="text-lg font-semibold text-default-900">Bulk Student Import (Excel / CSV)</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-default-500 hover:bg-default-100"
            aria-label="Close bulk import modal"
          >
            <LuX className="size-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-default-200 bg-default-50 p-3.5 text-sm">
            <div>
              <p className="font-medium text-default-800">Step 1: Download Sample Template</p>
              <p className="text-xs text-default-500">
                Supports `.xlsx`, `.xls`, and `.csv`. Required columns: <b>student_name</b>, <b>phone</b>.
              </p>
            </div>
            <button
              type="button"
              onClick={downloadTemplate}
              className="btn btn-sm border border-default-300 bg-white text-default-700 hover:bg-default-100"
            >
              <LuDownload className="me-1.5 size-4" />Download Template (.xlsx)
            </button>
          </div>

          <label className="block rounded-lg border-2 border-dashed border-default-300 p-6 text-center cursor-pointer hover:border-primary/60 hover:bg-primary/5 transition">
            <LuUpload className="mx-auto size-7 text-default-400" />
            <p className="mt-2 text-sm font-medium text-default-800">
              {fileName || 'Step 2: Choose Excel (.xlsx / .xls) or CSV file'}
            </p>
            <p className="mt-0.5 text-xs text-default-500">Maximum 500 students per upload</p>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              className="sr-only"
              onChange={(e) => void handleFileChange(e)}
            />
          </label>

          {parseError && (
            <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">{parseError}</p>
          )}

          {parsedRows.length > 0 && (
            <div>
              <p className="mb-2 text-xs font-semibold text-default-700">
                Preview ({parsedRows.length} student row{parsedRows.length === 1 ? '' : 's'} ready)
              </p>
              <div className="max-h-48 overflow-auto rounded-lg border border-default-200">
                <table className="w-full text-start text-sm">
                  <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                    <tr>
                      <th className="px-2.5 py-2">Name</th>
                      <th className="px-2.5 py-2">Phone</th>
                      <th className="px-2.5 py-2">Course</th>
                      <th className="px-2.5 py-2">Roll No</th>
                      <th className="px-2.5 py-2">Paid (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-default-100 text-sm text-default-800">
                    {parsedRows.slice(0, 10).map((row, idx) => (
                      <tr key={`${row.phone}-${idx}`}>
                        <td className="px-2.5 py-1.5 font-medium">{row.student_name}</td>
                        <td className="px-2.5 py-1.5">{row.phone}</td>
                        <td className="px-2.5 py-1.5">{row.course_name_or_code || 'Default Active Course'}</td>
                        <td className="px-2.5 py-1.5">{row.roll_number || '—'}</td>
                        <td className="px-2.5 py-1.5">₹{Number(row.paid_amount || 0).toLocaleString('en-IN')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {resultSummary && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
              <p className="font-semibold">
                Imported: {resultSummary.imported_count} · Skipped: {resultSummary.skipped_count}
              </p>
              {resultSummary.skipped.length > 0 && (
                <ul className="mt-1.5 list-disc ps-4 space-y-0.5 text-amber-800">
                  {resultSummary.skipped.slice(0, 5).map((s) => (
                    <li key={`${s.row}-${s.student_name}`}>
                      Row {s.row} ({s.student_name}): {s.reason}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        <div className="mt-5 flex justify-end gap-2 border-t border-default-200 pt-3">
          <button
            type="button"
            onClick={onClose}
            className="btn border border-default-200 bg-white text-default-700"
          >
            Close
          </button>
          <button
            type="button"
            disabled={isImporting || parsedRows.length === 0}
            onClick={() => void handleImport()}
            className="btn bg-primary text-white disabled:opacity-60"
          >
            {isImporting ? 'Importing...' : `Import ${parsedRows.length || ''} Students`}
          </button>
        </div>
      </section>
    </div>
  );
};

export default BulkStudentImportModal;
