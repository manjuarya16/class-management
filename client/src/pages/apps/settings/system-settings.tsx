import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import SearchableSelect from '@/components/SearchableSelect';
import { Link } from 'react-router-dom';
import * as XLSX from 'xlsx';
import {
  LuBuilding2,
  LuCalendar,
  LuCreditCard,
  LuDatabaseBackup,
  LuDownload,
  LuExternalLink,
  LuFileCheck,
  LuFileSpreadsheet,
  LuGraduationCap,
  LuIdCard,
  LuPlus,
  LuSave,
  LuSettings,
  LuSlidersHorizontal,
  LuTrash2,
  LuUpload,
} from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import PageBreadcrumb from '@/components/PageBreadcrumb';
import type { CourseOption } from '@/interfaces/courseInterface';
import { useCourseStore } from '@/store';
const getCourseOptions = () => useCourseStore.getState().fetchCourseOptions();
import type {
  DocumentRequirementRecord,
  HolidayRecord,
  InstituteSystemSettingsPayload,
} from '@/interfaces/settingsInterface';
import { useSettingsStore } from '@/store/settingsStore';
import BulkStudentImportModal from '@/pages/apps/students/components/BulkStudentImportModal';
import DocumentTemplatesEditor from './components/DocumentTemplatesEditor';
import { showError, showSuccess } from '@/utils/swal';
import { usePermissions } from '@/utils/permissions';

const sectionNav = [
  { id: 'branding', label: 'Institute Profile & Branding', icon: LuBuilding2 },
  { id: 'years', label: 'Academic & Financial Year', icon: LuCalendar },
  { id: 'academics', label: 'Course & Attendance Rules', icon: LuGraduationCap },
  { id: 'fees', label: 'Fees & Payment Methods', icon: LuCreditCard },
  { id: 'holidays', label: 'Holiday Calendar', icon: LuCalendar },
  { id: 'documents', label: 'Document Requirements', icon: LuFileCheck },
  { id: 'templates', label: 'ID Cards, Receipts & Certs', icon: LuIdCard },
  { id: 'admission', label: 'Admission Form Config', icon: LuSlidersHorizontal },
  { id: 'data', label: 'Import, Export & Backup', icon: LuDatabaseBackup },
  { id: 'system', label: 'System-Wide Settings', icon: LuSettings },
] as const;

type SectionId = (typeof sectionNav)[number]['id'];

const isDateValue = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

const SystemSettingsPage = () => {
  const { can } = usePermissions();
  const {
    fetchSystemSettings: getSystemSettings,
    saveSettingsSection,
    createHoliday,
    deleteHoliday,
    createDocumentRequirement,
    deleteDocumentRequirement,
    exportInstituteData,
    importHolidaysBulk,
  } = useSettingsStore();
  const canAddSetting = can('settings', 'can_add');
  const canEditSetting = can('settings', 'can_edit');
  const canDeleteSetting = can('settings', 'can_delete');
  const canSaveSetting = canAddSetting || canEditSetting;
  const [activeSection, setActiveSection] = useState<SectionId>('branding');
  const [data, setData] = useState<InstituteSystemSettingsPayload | null>(null);
  const [courses, setCourses] = useState<CourseOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  // Holiday form state
  const [holidayForm, setHolidayForm] = useState<{
    title: string;
    holiday_date: string;
    end_date: string;
    holiday_type: HolidayRecord['holiday_type'];
    applies_to: HolidayRecord['applies_to'];
    description: string;
  }>({
    title: '',
    holiday_date: new Date().toISOString().slice(0, 10),
    end_date: '',
    holiday_type: 'academic',
    applies_to: 'all',
    description: '',
  });
  const [isSavingHoliday, setIsSavingHoliday] = useState(false);

  // Document requirement form state
  const [docForm, setDocForm] = useState({
    name: '',
    applies_to: 'admission' as 'admission' | 'staff',
    course_id: '',
    is_mandatory: true,
    allowed_types: 'pdf, jpg, jpeg, png',
    max_size_mb: 5,
    sort_order: 0,
  });
  const [isSavingDoc, setIsSavingDoc] = useState(false);

  // Data import / export state
  const [showStudentImport, setShowStudentImport] = useState(false);
  const [isExportingEntity, setIsExportingEntity] = useState('');

  const loadAll = useCallback(async () => {
    setIsLoading(true);
    try {
      const [settingsPayload, courseList] = await Promise.all([
        getSystemSettings(),
        getCourseOptions().catch(() => []),
      ]);
      setData(settingsPayload);
      setCourses(courseList);
    } catch (err: unknown) {
      void showError('Load Failed', err instanceof Error ? err.message : 'Unable to load settings');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const updateLocalSection = <K extends keyof InstituteSystemSettingsPayload['settings']>(
    section: K,
    patch: Partial<InstituteSystemSettingsPayload['settings'][K]>,
  ) => {
    setData((cur) =>
      cur
        ? {
            ...cur,
            settings: {
              ...cur.settings,
              [section]: {
                ...cur.settings[section],
                ...patch,
              },
            },
          }
        : cur,
    );
  };

  const handleSaveSection = async (section: keyof InstituteSystemSettingsPayload['settings']) => {
    if (!data) return;
    const invalid = (message: string) => {
      void showError('Invalid settings', message);
      return false;
    };
    const settings = data.settings;
    if (section === 'academic_year') {
      const { current_year, start_date, end_date } = settings.academic_year;
      if (!current_year.trim() || current_year.trim().length > 20) {
        invalid('Academic year is required and cannot exceed 20 characters.');
        return;
      }
      if (
        (start_date && !isDateValue(start_date)) ||
        (end_date && !isDateValue(end_date)) ||
        (start_date && end_date && end_date < start_date)
      ) {
        invalid('Enter valid academic dates, with the end date on or after the start date.');
        return;
      }
    }
    if (section === 'class_course_settings') {
      const capacity = settings.class_course_settings.max_batch_capacity;
      if (!Number.isInteger(capacity) || capacity < 1 || capacity > 100_000) {
        invalid('Default batch capacity must be a whole number from 1 to 100,000.');
        return;
      }
    }
    if (section === 'financial_year') {
      const taxPercent = settings.financial_year.default_tax_percent;
      if (!Number.isFinite(taxPercent) || taxPercent < 0 || taxPercent > 100 || !Number.isInteger(taxPercent * 2)) {
        invalid('Default tax must be from 0 to 100 percent in half-percent increments.');
        return;
      }
    }
    if (section === 'attendance_settings') {
      const { min_attendance_percent, late_grace_minutes, allow_past_edit_days } = settings.attendance_settings;
      if (
        !Number.isFinite(min_attendance_percent) ||
        min_attendance_percent < 0 ||
        min_attendance_percent > 100 ||
        !Number.isInteger(late_grace_minutes) ||
        late_grace_minutes < 0 ||
        late_grace_minutes > 1440 ||
        !Number.isInteger(allow_past_edit_days) ||
        allow_past_edit_days < 0 ||
        allow_past_edit_days > 3650
      ) {
        invalid('Attendance percentage must be 0–100, grace minutes 0–1,440, and past-edit days 0–3,650 (whole numbers for the latter two).');
        return;
      }
    }
    if (section === 'fee_settings') {
      const { default_installment_count, late_fee_amount, late_fee_grace_days, receipt_prefix, installment_frequencies = [] } = settings.fee_settings;
      if (
        !Number.isInteger(default_installment_count) ||
        default_installment_count < 1 ||
        default_installment_count > 24 ||
        !Number.isFinite(late_fee_amount) ||
        late_fee_amount < 0 ||
        late_fee_amount > 100_000_000 ||
        Math.abs(late_fee_amount * 100 - Math.round(late_fee_amount * 100)) >= 1e-7 ||
        !Number.isInteger(late_fee_grace_days) ||
        late_fee_grace_days < 0 ||
        late_fee_grace_days > 90 ||
        receipt_prefix.length > 30
      ) {
        invalid('Installments must be 1–24, late fee must be 0–100,000,000 with at most two decimal places, grace days 0–90, and receipt prefix at most 30 characters.');
        return;
      }
      if (
        installment_frequencies.length > 20 ||
        installment_frequencies.some(frequency =>
          !frequency.code.trim() ||
          frequency.code.length > 50 ||
          !frequency.label.trim() ||
          frequency.label.length > 100 ||
          !Number.isInteger(frequency.interval_months) ||
          frequency.interval_months < 0 ||
          frequency.interval_months > 24
        )
      ) {
        invalid('Add at most 20 frequencies; each needs a code (up to 50 characters), label (up to 100), and 0–24 whole months.');
        return;
      }
    }
    if (section === 'backup_settings') {
      const days = settings.backup_settings.retention_days;
      if (!Number.isInteger(days) || days < 1 || days > 3650) {
        invalid('Backup retention must be a whole number from 1 to 3,650 days.');
        return;
      }
    }
    if (section === 'system_wide_settings') {
      const timeout = settings.system_wide_settings.session_timeout_minutes;
      if (!Number.isInteger(timeout) || timeout < 5 || timeout > 1440) {
        invalid('Session timeout must be a whole number from 5 to 1,440 minutes.');
        return;
      }
    }
    setIsSaving(true);
    try {
      await saveSettingsSection(section, data.settings[section] as Record<string, unknown>);
      void showSuccess('Saved', 'Configuration updated successfully.');
    } catch (err: unknown) {
      void showError('Save Failed', err instanceof Error ? err.message : 'Unable to save configuration');
    } finally {
      setIsSaving(false);
    }
  };

  const handleAddHoliday = async (e: FormEvent) => {
    e.preventDefault();
    if (!holidayForm.title.trim()) {
      void showError('Holiday title required', 'Enter a holiday title before saving.');
      return;
    }
    setIsSavingHoliday(true);
    try {
      const created = await createHoliday({
        title: holidayForm.title,
        holiday_date: holidayForm.holiday_date,
        end_date: holidayForm.end_date || null,
        holiday_type: holidayForm.holiday_type,
        applies_to: holidayForm.applies_to,
        description: holidayForm.description,
      });
      setData((cur) => (cur ? { ...cur, holidays: [...cur.holidays, created] } : cur));
      setHolidayForm({
        title: '',
        holiday_date: new Date().toISOString().slice(0, 10),
        end_date: '',
        holiday_type: 'academic',
        applies_to: 'all',
        description: '',
      });
      void showSuccess('Holiday Added', 'Holiday added to institute calendar.');
    } catch (err: unknown) {
      void showError('Save Failed', err instanceof Error ? err.message : 'Unable to add holiday');
    } finally {
      setIsSavingHoliday(false);
    }
  };

  const handleDeleteHoliday = async (id: string) => {
    try {
      await deleteHoliday(id);
      setData((cur) => (cur ? { ...cur, holidays: cur.holidays.filter((h) => h.id !== id) } : cur));
      void showSuccess('Removed', 'Holiday removed from calendar.');
    } catch (err: unknown) {
      void showError('Delete Failed', err instanceof Error ? err.message : 'Unable to delete holiday');
    }
  };

  const handleAddDocReq = async (e: FormEvent) => {
    e.preventDefault();
    if (!docForm.name.trim()) {
      void showError('Document name required', 'Enter a name for this document requirement.');
      return;
    }
    setIsSavingDoc(true);
    try {
      const created = await createDocumentRequirement({
        name: docForm.name,
        applies_to: docForm.applies_to,
        course_id: docForm.applies_to === 'staff' ? null : docForm.course_id || null,
        is_mandatory: docForm.is_mandatory,
        allowed_types: docForm.allowed_types
          .split(',')
          .map((t) => t.trim().toLowerCase())
          .filter(Boolean),
        max_size_mb: Number(docForm.max_size_mb) || 5,
        sort_order: Number(docForm.sort_order) || 0,
      });
      setData((cur) =>
        cur ? { ...cur, document_requirements: [...cur.document_requirements, created] } : cur,
      );
      setDocForm({
        name: '',
        applies_to: docForm.applies_to,
        course_id: '',
        is_mandatory: true,
        allowed_types: 'pdf, jpg, jpeg, png',
        max_size_mb: 5,
        sort_order: 0,
      });
      void showSuccess('Requirement Added', 'Document requirement saved.');
    } catch (err: unknown) {
      void showError('Save Failed', err instanceof Error ? err.message : 'Unable to save requirement');
    } finally {
      setIsSavingDoc(false);
    }
  };

  const handleDeleteDocReq = async (reqItem: DocumentRequirementRecord) => {
    try {
      await deleteDocumentRequirement(reqItem.id);
      setData((cur) =>
        cur
          ? {
              ...cur,
              document_requirements: cur.document_requirements.filter((d) => d.id !== reqItem.id),
            }
          : cur,
      );
      void showSuccess('Removed', 'Document requirement deleted.');
    } catch (err: unknown) {
      void showError('Delete Failed', err instanceof Error ? err.message : 'Unable to delete');
    }
  };

  const handleExportExcel = async (
    entity: 'students' | 'admissions' | 'enquiries' | 'payments' | 'courses' | 'holidays',
  ) => {
    setIsExportingEntity(entity);
    try {
      const rows = (await exportInstituteData(entity)) as unknown as Array<Record<string, unknown>>;
      const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ message: 'No records found' }]);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, entity.toUpperCase());
      XLSX.writeFile(wb, `${entity}_export_${new Date().toISOString().slice(0, 10)}.xlsx`);
      void showSuccess('Export Complete', `Exported ${rows.length} ${entity} record(s) to Excel.`);
    } catch (err: unknown) {
      void showError('Export Failed', err instanceof Error ? err.message : 'Unable to export data');
    } finally {
      setIsExportingEntity('');
    }
  };

  const handleDownloadFullBackup = async () => {
    setIsExportingEntity('all');
    try {
      const snapshot = await exportInstituteData('all');
      const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `institute_backup_${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      void showSuccess('Backup Downloaded', 'Complete institute JSON snapshot downloaded.');
      await loadAll();
    } catch (err: unknown) {
      void showError('Backup Failed', err instanceof Error ? err.message : 'Unable to create backup');
    } finally {
      setIsExportingEntity('');
    }
  };

  const handleHolidayExcelUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const sheet = wb.Sheets[wb.SheetNames[0]!];
      if (!sheet) throw new Error('Workbook has no sheets');
      const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);
      const rows = raw
        .map((r) => ({
          title: String(r.title || r.Title || r.holiday || '').trim(),
          holiday_date: String(r.holiday_date || r.date || r.Date || '').trim().slice(0, 10),
          end_date: String(r.end_date || '').trim().slice(0, 10) || null,
          holiday_type: 'academic' as const,
          applies_to: 'all' as const,
          description: String(r.description || '').trim(),
        }))
        .filter((r) => r.title && /^\d{4}-\d{2}-\d{2}$/.test(r.holiday_date));
      if (rows.length === 0) throw new Error('Ensure "title" and "holiday_date" (YYYY-MM-DD) columns are filled.');
      const res = await importHolidaysBulk(rows);
      void showSuccess('Imported Holidays', `Imported ${res.imported_count} holiday(s).`);
      await loadAll();
    } catch (err: unknown) {
      void showError('Import Failed', err instanceof Error ? err.message : 'Unable to import holidays');
    } finally {
      e.currentTarget.value = '';
    }
  };

  if (isLoading || !data) {
    return (
      <>
        <PageMeta title="System Settings & Configuration" />
        <main>
          <PageBreadcrumb title="System Settings & Configuration" subtitle="Settings" />
          <div className="card p-10 text-center text-sm text-default-500">Loading institute configuration...</div>
        </main>
      </>
    );
  }

  const { settings, institute_profile, payment_gateway, holidays, document_requirements } = data;

  return (
    <>
      <PageMeta title="System Settings & Configuration" />
      <main className="space-y-5">
        <PageBreadcrumb title="System Settings & Configuration" subtitle="Settings" />

        <div className="grid items-start gap-5 lg:grid-cols-[270px_minmax(0,1fr)]">
          {/* Section Navigation */}
          <aside className="card p-2 lg:sticky lg:top-4">
            <nav className="grid gap-1" aria-label="System settings navigation">
              {sectionNav.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveSection(item.id)}
                    className={`flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm transition ${
                      active
                        ? 'bg-primary text-white font-medium'
                        : 'text-default-700 hover:bg-default-100'
                    }`}
                  >
                    <Icon className="size-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>

          {/* Active Configuration Panel */}
          <section className="card p-5 space-y-5">
            {activeSection === 'branding' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-default-200 pb-4">
                  <div>
                    <h2 className="text-lg font-semibold text-default-900">Institute Profile &amp; Branding</h2>
                    <p className="text-sm text-default-500">Managed centrally via your Institute Account Profile &amp; Settings pages.</p>
                  </div>
                  <Link to="/settings/profile" className="btn bg-primary text-white">
                    <LuExternalLink className="me-1.5 size-4" />Edit Profile, Logo &amp; Favicon
                  </Link>
                </div>

                {institute_profile && (
                  <div className="grid gap-4 sm:grid-cols-2 rounded-xl border border-default-200 bg-default-50 p-4 text-sm">
                    <div className="flex items-center gap-3 sm:col-span-2">
                      {institute_profile.logo_url ? (
                        <img src={institute_profile.logo_url} alt="Logo" className="size-14 rounded-lg border border-default-200 bg-white object-contain p-1" />
                      ) : (
                        <div className="flex size-14 items-center justify-center rounded-lg border border-default-200 bg-white">
                          <LuBuilding2 className="size-6 text-default-400" />
                        </div>
                      )}
                      <div>
                        <p className="font-bold text-default-900 text-base">{institute_profile.name}</p>
                        <p className="text-xs text-default-500">Slug: {institute_profile.slug} · Type: {institute_profile.institute_type}</p>
                      </div>
                    </div>
                    <p><span className="text-default-500">Email:</span> <b>{institute_profile.email || '—'}</b></p>
                    <p><span className="text-default-500">Phone:</span> <b>{institute_profile.phone || '—'}</b></p>
                    <p><span className="text-default-500">Website:</span> <b>{institute_profile.website || '—'}</b></p>
                    <p><span className="text-default-500">Registration No:</span> <b>{institute_profile.registration_no || '—'}</b></p>
                  </div>
                )}

                <div className="grid gap-3 sm:grid-cols-3">
                  <Link to="/settings/smtp" className="rounded-lg border border-default-200 p-4 hover:border-primary/50 hover:bg-primary/5 transition">
                    <p className="font-semibold text-sm text-default-900">SMTP Email Server</p>
                    <p className="mt-1 text-xs text-default-500">Configure custom sender host &amp; credentials</p>
                  </Link>
                  <Link to="/settings/email-templates" className="rounded-lg border border-default-200 p-4 hover:border-primary/50 hover:bg-primary/5 transition">
                    <p className="font-semibold text-sm text-default-900">Email Templates</p>
                    <p className="mt-1 text-xs text-default-500">Customize admission, OTP, &amp; fee notice emails</p>
                  </Link>
                  <Link to="/settings/payment-gateway" className="rounded-lg border border-default-200 p-4 hover:border-primary/50 hover:bg-primary/5 transition">
                    <p className="font-semibold text-sm text-default-900">Razorpay Gateway</p>
                    <p className="mt-1 text-xs text-default-500">
                      Status: {payment_gateway.is_active ? 'Active' : 'Inactive'} ({payment_gateway.key_id || 'Not configured'})
                    </p>
                  </Link>
                </div>
              </div>
            )}

            {activeSection === 'years' && (
              <div className="space-y-6">
                <section className="space-y-4">
                  <div className="flex items-center justify-between border-b border-default-200 pb-3">
                    <div>
                      <h2 className="text-lg font-semibold">Academic Year Configuration</h2>
                      <p className="text-xs text-default-500">Controls default academic session and date range.</p>
                    </div>
                    {canSaveSetting && (
                      <button type="button" disabled={isSaving} onClick={() => void handleSaveSection('academic_year')} className="btn btn-sm bg-primary text-white">
                        <LuSave className="me-1.5 size-4" />Save Academic Year
                      </button>
                    )}
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2 text-sm">
                    <label className="font-medium sm:col-span-2">Active Academic Year
                      <input required maxLength={20} className="form-input mt-1 w-full" value={settings.academic_year.current_year} onChange={(e) => updateLocalSection('academic_year', { current_year: e.target.value })} />
                    </label>
                    <label className="font-medium">Session Start Date
                      <input type="date" className="form-input mt-1 w-full" value={settings.academic_year.start_date} onChange={(e) => updateLocalSection('academic_year', { start_date: e.target.value })} />
                    </label>
                    <label className="font-medium">Session End Date
                      <input type="date" className="form-input mt-1 w-full" value={settings.academic_year.end_date} onChange={(e) => updateLocalSection('academic_year', { end_date: e.target.value })} />
                    </label>
                    <label className="flex items-center gap-2 sm:col-span-2 cursor-pointer">
                      <input type="checkbox" checked={settings.academic_year.allow_backdated_admissions} onChange={(e) => updateLocalSection('academic_year', { allow_backdated_admissions: e.target.checked })} />
                      <span>Allow backdated admission &amp; enrollment dates</span>
                    </label>
                  </div>
                </section>

                <section className="space-y-4 border-t border-default-200 pt-5">
                  <div className="flex items-center justify-between border-b border-default-200 pb-3">
                    <div>
                      <h2 className="text-lg font-semibold">Financial Year Configuration</h2>
                      <p className="text-xs text-default-500">Fiscal cycle, GST number, and default currency settings.</p>
                    </div>
                    {canSaveSetting && (
                      <button type="button" disabled={isSaving} onClick={() => void handleSaveSection('financial_year')} className="btn btn-sm bg-primary text-white">
                        <LuSave className="me-1.5 size-4" />Save Financial Year
                      </button>
                    )}
                  </div>
                  <div className="grid gap-4 sm:grid-cols-3 text-sm">
                    <label className="font-medium">Financial Year Label
                      <input required maxLength={50} className="form-input mt-1 w-full" value={settings.financial_year.label} onChange={(e) => updateLocalSection('financial_year', { label: e.target.value })} />
                    </label>
                    <label className="font-medium">Start Month
                      <input maxLength={20} className="form-input mt-1 w-full" value={settings.financial_year.start_month} onChange={(e) => updateLocalSection('financial_year', { start_month: e.target.value })} />
                    </label>
                    <label className="font-medium">End Month
                      <input maxLength={20} className="form-input mt-1 w-full" value={settings.financial_year.end_month} onChange={(e) => updateLocalSection('financial_year', { end_month: e.target.value })} />
                    </label>
                    <label className="font-medium">Currency
                      <SearchableSelect className="form-input mt-1 w-full" value={settings.financial_year.currency} onChange={(e) => updateLocalSection('financial_year', { currency: e.target.value })}>
                        <option value="INR">INR (₹)</option>
                        <option value="USD">USD ($)</option>
                      </SearchableSelect>
                    </label>
                    <label className="font-medium">GSTIN / Tax Registration No
                      <input maxLength={30} className="form-input mt-1 w-full" value={settings.financial_year.tax_gst_number} onChange={(e) => updateLocalSection('financial_year', { tax_gst_number: e.target.value })} />
                    </label>
                    <label className="font-medium">Default Tax %
                      <input type="number" min="0" max="100" step="0.5" className="form-input mt-1 w-full" value={settings.financial_year.default_tax_percent} onChange={(e) => updateLocalSection('financial_year', { default_tax_percent: Number(e.target.value) })} />
                    </label>
                  </div>
                </section>
              </div>
            )}

            {activeSection === 'academics' && (
              <div className="space-y-6">
                <section className="space-y-4">
                  <div className="flex items-center justify-between border-b border-default-200 pb-3">
                    <div>
                      <h2 className="text-lg font-semibold">Class, Course &amp; Batch Settings</h2>
                      <p className="text-xs text-default-500">Default capacity, study mode, multi-course enrollment, and waitlist rules.</p>
                    </div>
                    {canSaveSetting && (
                      <button type="button" disabled={isSaving} onClick={() => void handleSaveSection('class_course_settings')} className="btn btn-sm bg-primary text-white">
                        <LuSave className="me-1.5 size-4" />Save Course Rules
                      </button>
                    )}
                  </div>
                  <div className="grid gap-4 sm:grid-cols-3 text-sm">
                    <label className="font-medium">Default Duration Unit
                      <SearchableSelect className="form-input mt-1 w-full" value={settings.class_course_settings.default_duration_unit} onChange={(e) => updateLocalSection('class_course_settings', { default_duration_unit: e.target.value })}>
                        <option value="months">Months</option>
                        <option value="years">Years</option>
                        <option value="weeks">Weeks</option>
                      </SearchableSelect>
                    </label>
                    <label className="font-medium">Default Batch Capacity
                      <input type="number" min="1" max="100000" step="1" className="form-input mt-1 w-full" value={settings.class_course_settings.max_batch_capacity} onChange={(e) => updateLocalSection('class_course_settings', { max_batch_capacity: Number(e.target.value) })} />
                    </label>
                    <label className="font-medium">Default Study Mode
                      <SearchableSelect className="form-input mt-1 w-full" value={settings.class_course_settings.default_study_mode} onChange={(e) => updateLocalSection('class_course_settings', { default_study_mode: e.target.value })}>
                        <option value="offline">Offline / Classroom</option>
                        <option value="online">Online</option>
                        <option value="hybrid">Hybrid</option>
                      </SearchableSelect>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={settings.class_course_settings.allow_waitlist} onChange={(e) => updateLocalSection('class_course_settings', { allow_waitlist: e.target.checked })} /><span>Allow Waitlist When Full</span></label>
                    <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={settings.class_course_settings.enable_multi_course_enrollment} onChange={(e) => updateLocalSection('class_course_settings', { enable_multi_course_enrollment: e.target.checked })} /><span>Enable Multi-Course Enrollment</span></label>
                    <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={settings.class_course_settings.auto_promote_students} onChange={(e) => updateLocalSection('class_course_settings', { auto_promote_students: e.target.checked })} /><span>Enable Auto Student Promotion</span></label>
                  </div>
                </section>

                <section className="space-y-4 border-t border-default-200 pt-5">
                  <div className="flex items-center justify-between border-b border-default-200 pb-3">
                    <div>
                      <h2 className="text-lg font-semibold">Attendance Configuration</h2>
                      <p className="text-xs text-default-500">Control attendance granularity, minimum percentage threshold, and late grace window.</p>
                    </div>
                    {canSaveSetting && (
                      <button type="button" disabled={isSaving} onClick={() => void handleSaveSection('attendance_settings')} className="btn btn-sm bg-primary text-white">
                        <LuSave className="me-1.5 size-4" />Save Attendance Rules
                      </button>
                    )}
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2 text-sm">
                    <label className="font-medium">Marking Mode
                      <SearchableSelect className="form-input mt-1 w-full" value={settings.attendance_settings.marking_mode} onChange={(e) => updateLocalSection('attendance_settings', { marking_mode: e.target.value as 'daily' | 'session' | 'subject' })}>
                        <option value="daily">Daily Register</option>
                        <option value="session">Per Batch Session</option>
                        <option value="subject">Subject-Wise</option>
                      </SearchableSelect>
                    </label>
                    <label className="font-medium">Minimum Required Attendance (%)
                      <input type="number" min="0" max="100" className="form-input mt-1 w-full" value={settings.attendance_settings.min_attendance_percent} onChange={(e) => updateLocalSection('attendance_settings', { min_attendance_percent: Number(e.target.value) })} />
                    </label>
                    <label className="font-medium">Late Grace Period (Minutes)
                      <input type="number" min="0" max="1440" step="1" className="form-input mt-1 w-full" value={settings.attendance_settings.late_grace_minutes} onChange={(e) => updateLocalSection('attendance_settings', { late_grace_minutes: Number(e.target.value) })} />
                    </label>
                    <label className="font-medium">Past Attendance Edit Window (Days)
                      <input type="number" min="0" max="3650" step="1" className="form-input mt-1 w-full" value={settings.attendance_settings.allow_past_edit_days} onChange={(e) => updateLocalSection('attendance_settings', { allow_past_edit_days: Number(e.target.value) })} />
                    </label>
                    <label className="flex items-center gap-2 sm:col-span-2 cursor-pointer">
                      <input type="checkbox" checked={settings.attendance_settings.notify_parents_on_absent} onChange={(e) => updateLocalSection('attendance_settings', { notify_parents_on_absent: e.target.checked })} />
                      <span>Send automated absence alerts to parent/guardian</span>
                    </label>
                  </div>
                </section>
              </div>
            )}

            {activeSection === 'fees' && (
              <div className="space-y-6">
                <section className="space-y-4">
                  <div className="flex items-center justify-between border-b border-default-200 pb-3">
                    <div>
                      <h2 className="text-lg font-semibold">Fee &amp; Receipt Settings</h2>
                      <p className="text-xs text-default-500">Installment defaults, late fee penalties, and receipt number prefixes.</p>
                    </div>
                    {canSaveSetting && (
                      <button type="button" disabled={isSaving} onClick={() => void handleSaveSection('fee_settings')} className="btn btn-sm bg-primary text-white">
                        <LuSave className="me-1.5 size-4" />Save Fee Settings
                      </button>
                    )}
                  </div>
                  <div className="grid gap-4 sm:grid-cols-3 text-sm">
                    <label className="font-medium">Receipt Prefix
                      <input maxLength={30} className="form-input mt-1 w-full" value={settings.fee_settings.receipt_prefix} onChange={(e) => updateLocalSection('fee_settings', { receipt_prefix: e.target.value })} />
                    </label>
                    <label className="font-medium">Default Installment Count
                      <input type="number" min="1" max="24" step="1" className="form-input mt-1 w-full" value={settings.fee_settings.default_installment_count} onChange={(e) => updateLocalSection('fee_settings', { default_installment_count: Number(e.target.value) })} />
                    </label>
                    <label className="font-medium">Late Fee Amount (₹)
                      <input type="number" min="0" max="100000000" step="0.01" className="form-input mt-1 w-full" value={settings.fee_settings.late_fee_amount} onChange={(e) => updateLocalSection('fee_settings', { late_fee_amount: Number(e.target.value) })} />
                    </label>
                    <label className="font-medium">Late Fee Grace Period (Days)
                      <input type="number" min="0" max="90" className="form-input mt-1 w-full" value={settings.fee_settings.late_fee_grace_days} onChange={(e) => updateLocalSection('fee_settings', { late_fee_grace_days: Number(e.target.value) })} />
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={settings.fee_settings.allow_installments} onChange={(e) => updateLocalSection('fee_settings', { allow_installments: e.target.checked })} /><span>Allow Installment Plans</span></label>
                    <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={settings.fee_settings.late_fee_enabled} onChange={(e) => updateLocalSection('fee_settings', { late_fee_enabled: e.target.checked })} /><span>Enable Late Fee Penalty</span></label>
                    <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={settings.fee_settings.auto_receipt_on_payment} onChange={(e) => updateLocalSection('fee_settings', { auto_receipt_on_payment: e.target.checked })} /><span>Auto-Generate Fee Receipt</span></label>
                  </div>

                  {/* Institution-Level Dynamic Installment Frequencies */}
                  <div className="rounded-xl border border-default-200 bg-default-50/70 p-4 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-default-900">Installment Frequencies Offered by Institution</h3>
                        <p className="text-xs text-default-500">
                          Only enabled frequencies appear in Course setup, Admin Admission, and the Public Portal (filtered by each course&apos;s duration).
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const currentFreqs = settings.fee_settings.installment_frequencies || [
                            { code: 'monthly', label: 'Monthly', interval_months: 1, enabled: true },
                            { code: 'quarterly', label: 'Quarterly (Every 3 Mo)', interval_months: 3, enabled: true },
                            { code: 'half_yearly', label: 'Half-Yearly (Every 6 Mo)', interval_months: 6, enabled: true },
                            { code: 'custom', label: 'Custom Schedule', interval_months: 0, enabled: true },
                          ];
                          updateLocalSection('fee_settings', {
                            installment_frequencies: [
                              ...currentFreqs,
                              {
                                code: `freq_${currentFreqs.length + 1}_${Date.now().toString().slice(-3)}`,
                                label: 'Bi-Monthly (Every 2 Mo)',
                                interval_months: 2,
                                enabled: true,
                              },
                            ],
                          });
                        }}
                        className="btn btn-sm border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100"
                      >
                        + Add Frequency
                      </button>
                    </div>
                    <div className="space-y-2">
                      {(settings.fee_settings.installment_frequencies || [
                        { code: 'monthly', label: 'Monthly', interval_months: 1, enabled: true },
                        { code: 'quarterly', label: 'Quarterly (Every 3 Mo)', interval_months: 3, enabled: true },
                        { code: 'half_yearly', label: 'Half-Yearly (Every 6 Mo)', interval_months: 6, enabled: true },
                        { code: 'custom', label: 'Custom Schedule', interval_months: 0, enabled: true },
                      ]).map((freq, idx, list) => (
                        <div key={freq.code || idx} className="grid gap-2 sm:grid-cols-[auto_1fr_140px_auto] items-center rounded-lg border border-default-200 bg-white p-2.5">
                          <label className="inline-flex items-center gap-2 font-medium cursor-pointer">
                            <input
                              type="checkbox"
                              checked={freq.enabled !== false}
                              onChange={(e) => {
                                const next = list.map((item, i) => (i === idx ? { ...item, enabled: e.target.checked } : item));
                                updateLocalSection('fee_settings', { installment_frequencies: next });
                              }}
                            />
                            Active
                          </label>
                          <input
                            className="form-input text-xs"
                            maxLength={100}
                            value={freq.label}
                            placeholder="Frequency label (e.g. Monthly)"
                            onChange={(e) => {
                              const next = list.map((item, i) => (i === idx ? { ...item, label: e.target.value } : item));
                              updateLocalSection('fee_settings', { installment_frequencies: next });
                            }}
                          />
                          <label className="flex items-center gap-1.5 text-[11px] text-default-600">
                            Months:
                            <input
                              type="number"
                              min={0}
                              max={24}
                              step={1}
                              title="Interval in months (0 = Custom schedule)"
                              className="form-input w-16 text-xs"
                              value={freq.interval_months}
                              onChange={(e) => {
                                const next = list.map((item, i) =>
                                  i === idx ? { ...item, interval_months: Math.max(0, Math.floor(Number(e.target.value) || 0)) } : item,
                                );
                                updateLocalSection('fee_settings', { installment_frequencies: next });
                              }}
                            />
                          </label>
                          {list.length > 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                const next = list.filter((_, i) => i !== idx);
                                updateLocalSection('fee_settings', { installment_frequencies: next });
                              }}
                              className="text-xs font-medium text-rose-600 hover:underline px-2"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </section>

                <section className="space-y-4 border-t border-default-200 pt-5">
                  <div className="flex items-center justify-between border-b border-default-200 pb-3">
                    <div>
                      <h2 className="text-lg font-semibold">Payment Method Settings</h2>
                      <p className="text-xs text-default-500">Enable accepted payment methods and offline bank/UPI instructions.</p>
                    </div>
                    <div className="flex gap-2">
                      <Link to="/settings/payment-gateway" className="btn btn-sm border border-default-200 bg-white text-default-700">Razorpay Keys</Link>
                      {canSaveSetting && (
                        <button type="button" disabled={isSaving} onClick={() => void handleSaveSection('payment_method_settings')} className="btn btn-sm bg-primary text-white">
                          <LuSave className="me-1.5 size-4" />Save Payment Methods
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-3 text-sm">
                    {['razorpay', 'cash', 'upi', 'bank_transfer', 'cheque', 'card'].map((method) => {
                      const active = settings.payment_method_settings.enabled_methods.includes(method);
                      return (
                        <label key={method} className="inline-flex items-center gap-2 rounded-lg border border-default-200 px-3 py-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={active}
                            onChange={(e) => {
                              const next = e.target.checked
                                ? [...settings.payment_method_settings.enabled_methods, method]
                                : settings.payment_method_settings.enabled_methods.filter((m) => m !== method);
                              updateLocalSection('payment_method_settings', { enabled_methods: next });
                            }}
                          />
                          <span className="capitalize">{method.replace(/_/g, ' ')}</span>
                        </label>
                      );
                    })}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2 text-sm">
                    <label className="font-medium">Bank Name<input className="form-input mt-1 w-full" value={settings.payment_method_settings.bank_name} onChange={(e) => updateLocalSection('payment_method_settings', { bank_name: e.target.value })} /></label>
                    <label className="font-medium">Account Holder Name<input className="form-input mt-1 w-full" value={settings.payment_method_settings.account_name} onChange={(e) => updateLocalSection('payment_method_settings', { account_name: e.target.value })} /></label>
                    <label className="font-medium">Account Number<input className="form-input mt-1 w-full" value={settings.payment_method_settings.account_number} onChange={(e) => updateLocalSection('payment_method_settings', { account_number: e.target.value })} /></label>
                    <label className="font-medium">IFSC Code<input className="form-input mt-1 w-full" value={settings.payment_method_settings.ifsc_code} onChange={(e) => updateLocalSection('payment_method_settings', { ifsc_code: e.target.value })} /></label>
                    <label className="font-medium sm:col-span-2">Official UPI ID<input className="form-input mt-1 w-full" value={settings.payment_method_settings.upi_id} onChange={(e) => updateLocalSection('payment_method_settings', { upi_id: e.target.value })} /></label>
                  </div>
                </section>
              </div>
            )}

            {activeSection === 'holidays' && (
              <div className="space-y-5">
                <div className="border-b border-default-200 pb-3">
                  <h2 className="text-lg font-semibold">Holiday Calendar Configuration</h2>
                  <p className="text-xs text-default-500">Define public holidays, academic breaks, and exam schedules.</p>
                </div>
                <form onSubmit={(e) => void handleAddHoliday(e)} className="grid gap-3 rounded-xl border border-default-200 bg-default-50 p-4 sm:grid-cols-5 text-sm">
                  <input required maxLength={200} className="form-input sm:col-span-2" placeholder="Holiday title (e.g., Diwali Break)" value={holidayForm.title} onChange={(e) => setHolidayForm({ ...holidayForm, title: e.target.value })} />
                  <input required type="date" className="form-input" value={holidayForm.holiday_date} onChange={(e) => setHolidayForm({ ...holidayForm, holiday_date: e.target.value })} />
                  <SearchableSelect className="form-input" value={holidayForm.holiday_type} onChange={(e) => setHolidayForm({ ...holidayForm, holiday_type: e.target.value as HolidayRecord['holiday_type'] })}>
                    <option value="academic">Academic</option>
                    <option value="public">Public Holiday</option>
                    <option value="festival">Festival</option>
                    <option value="exam_break">Exam Break</option>
                    <option value="other">Other</option>
                  </SearchableSelect>
                  {canAddSetting && (
                    <button type="submit" disabled={isSavingHoliday} className="btn bg-primary text-white">
                      <LuPlus className="me-1 size-4" />{isSavingHoliday ? 'Adding...' : 'Add Holiday'}
                    </button>
                  )}
                </form>

                <div className="overflow-x-auto rounded-lg border border-default-200">
                  <table className="w-full text-start text-sm">
                    <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                      <tr>
                        <th className="px-3.5 py-2.5">Date</th>
                        <th className="px-3.5 py-2.5">Holiday Title</th>
                        <th className="px-3.5 py-2.5">Type</th>
                        <th className="px-3.5 py-2.5">Applies To</th>
                        <th className="px-3.5 py-2.5 text-end">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-default-100 text-sm text-default-800">
                      {holidays.length === 0 ? (
                        <tr><td colSpan={5} className="px-3.5 py-6 text-center text-default-500">No holidays configured yet.</td></tr>
                      ) : (
                        holidays.map((h) => (
                          <tr key={h.id}>
                            <td className="px-3.5 py-2.5">{new Date(h.holiday_date).toLocaleDateString('en-IN')}</td>
                            <td className="px-3.5 py-2.5 font-medium">{h.title}</td>
                            <td className="px-3.5 py-2.5 capitalize">{h.holiday_type.replace(/_/g, ' ')}</td>
                            <td className="px-3.5 py-2.5 capitalize">{h.applies_to}</td>
                            <td className="px-3.5 py-2.5 text-end">
                              {canDeleteSetting && (
                                <button type="button" onClick={() => void handleDeleteHoliday(h.id)} className="text-rose-600 hover:underline text-xs inline-flex items-center gap-1">
                                  <LuTrash2 className="size-3.5" />Delete
                                </button>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {activeSection === 'documents' && (
              <div className="space-y-5">
                <div className="border-b border-default-200 pb-3">
                  <h2 className="text-lg font-semibold">Document Requirements &amp; Types</h2>
                  <p className="text-[13px] text-default-500">
                    Configure document types required for Student Admissions and for Users &amp; Staff profiles.
                  </p>
                </div>
                <form onSubmit={(e) => void handleAddDocReq(e)} className="grid gap-3 rounded-xl border border-default-200 bg-default-50 p-4 sm:grid-cols-6 text-sm">
                  <input
                    required
                    maxLength={200}
                    className="form-input sm:col-span-2"
                    placeholder={
                      docForm.applies_to === 'staff'
                        ? 'Document name (e.g., Resume / CV, PAN Card)'
                        : 'Document name (e.g., Transfer Certificate)'
                    }
                    value={docForm.name}
                    onChange={(e) => setDocForm({ ...docForm, name: e.target.value })}
                  />
                  <SearchableSelect
                    className="form-input"
                    value={docForm.applies_to}
                    onChange={(e) =>
                      setDocForm({
                        ...docForm,
                        applies_to: e.target.value as 'admission' | 'staff',
                        course_id: e.target.value === 'staff' ? '' : docForm.course_id,
                      })
                    }
                  >
                    <option value="admission">Student Admission</option>
                    <option value="staff">Users &amp; Staff</option>
                  </SearchableSelect>
                  {docForm.applies_to === 'admission' ? (
                    <SearchableSelect className="form-input" value={docForm.course_id} onChange={(e) => setDocForm({ ...docForm, course_id: e.target.value })}>
                      <option value="">All Courses</option>
                      {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </SearchableSelect>
                  ) : (
                    <div className="flex items-center rounded border border-default-200 bg-white px-3 text-xs text-default-500">
                      All Staff &amp; Teachers
                    </div>
                  )}
                  <label className="inline-flex items-center gap-2 px-2"><input type="checkbox" checked={docForm.is_mandatory} onChange={(e) => setDocForm({ ...docForm, is_mandatory: e.target.checked })} /> Mandatory</label>
                  {canAddSetting && (
                    <button type="submit" disabled={isSavingDoc} className="btn bg-primary text-white">
                      <LuPlus className="me-1 size-4" />{isSavingDoc ? 'Saving...' : 'Add Rule'}
                    </button>
                  )}
                </form>

                <div className="overflow-x-auto rounded-lg border border-default-200">
                  <table className="w-full text-start text-sm">
                    <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                      <tr>
                        <th className="px-3.5 py-2.5">Document Name</th>
                        <th className="px-3.5 py-2.5">Module</th>
                        <th className="px-3.5 py-2.5">Scope</th>
                        <th className="px-3.5 py-2.5">Mandatory</th>
                        <th className="px-3.5 py-2.5">Allowed Formats</th>
                        <th className="px-3.5 py-2.5">Max Size</th>
                        <th className="px-3.5 py-2.5 text-end">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-default-100 text-sm text-default-800">
                      {document_requirements.length === 0 ? (
                        <tr><td colSpan={7} className="px-3.5 py-6 text-center text-default-500">No custom document rules defined yet.</td></tr>
                      ) : (
                        document_requirements.map((doc) => (
                          <tr key={doc.id}>
                            <td className="px-3.5 py-2.5 font-medium">{doc.name}</td>
                            <td className="px-3.5 py-2.5">
                              <span
                                className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                  doc.applies_to === 'staff'
                                    ? 'bg-default-100 text-default-800'
                                    : 'bg-default-100 text-default-800'
                                }`}
                              >
                                {doc.applies_to === 'staff' ? 'Users & Staff' : 'Student Admission'}
                              </span>
                            </td>
                            <td className="px-3.5 py-2.5">
                              {doc.applies_to === 'staff' ? 'All Users & Staff' : doc.course_name || 'All Courses'}
                            </td>
                            <td className="px-3.5 py-2.5">{doc.is_mandatory ? 'Yes' : 'Optional'}</td>
                            <td className="px-3.5 py-2.5 text-xs uppercase">{(doc.allowed_types || []).join(', ')}</td>
                            <td className="px-3.5 py-2.5">{doc.max_size_mb} MB</td>
                            <td className="px-3.5 py-2.5 text-end">
                              {canDeleteSetting && (
                                <button type="button" onClick={() => void handleDeleteDocReq(doc)} className="text-rose-600 hover:underline text-xs inline-flex items-center gap-1">
                                  <LuTrash2 className="size-3.5" />Delete
                                </button>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {activeSection === 'templates' && (
              <DocumentTemplatesEditor
                initialTemplates={settings.document_templates}
                instituteName={institute_profile?.name || 'Educational Institute'}
                academicYear={settings.academic_year.current_year}
                onTemplatesSaved={(savedTemplates) =>
                  setData((cur) =>
                    cur
                      ? {
                          ...cur,
                          settings: {
                            ...cur.settings,
                            document_templates: savedTemplates,
                          },
                        }
                      : cur,
                  )
                }
              />
            )}

            {activeSection === 'admission' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-default-200 pb-3">
                  <div>
                    <h2 className="text-lg font-semibold">Admission Form Configuration</h2>
                    <p className="text-[13px] text-default-500">Required sections, online admission toggle, application number prefix, and declaration.</p>
                  </div>
                  {canSaveSetting && (
                    <button type="button" disabled={isSaving} onClick={() => void handleSaveSection('admission_form_settings')} className="btn btn-sm bg-primary text-white">
                      <LuSave className="me-1.5 size-4" />Save Form Config
                    </button>
                  )}
                </div>
                <div className="grid gap-4 sm:grid-cols-2 text-sm">
                  <label className="font-medium">Application No Prefix<input className="form-input mt-1 w-full" value={settings.admission_form_settings.application_no_prefix} onChange={(e) => updateLocalSection('admission_form_settings', { application_no_prefix: e.target.value })} /></label>
                  <div className="flex flex-col gap-2 pt-5">
                    <label className="flex items-center gap-2"><input type="checkbox" checked={settings.admission_form_settings.portal_online_admission_enabled} onChange={(e) => updateLocalSection('admission_form_settings', { portal_online_admission_enabled: e.target.checked })} /> Enable Public Online Admission Portal</label>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={settings.admission_form_settings.require_parent_details} onChange={(e) => updateLocalSection('admission_form_settings', { require_parent_details: e.target.checked })} /> Require Guardian / Parent Details</label>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={settings.admission_form_settings.require_previous_academics} onChange={(e) => updateLocalSection('admission_form_settings', { require_previous_academics: e.target.checked })} /> Require Previous Academic Details</label>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={settings.admission_form_settings.require_documents} onChange={(e) => updateLocalSection('admission_form_settings', { require_documents: e.target.checked })} /> Require Document Upload on Apply</label>
                  </div>
                  <label className="font-medium sm:col-span-2">Admission Declaration Text
                    <textarea rows={3} className="form-input mt-1 w-full" value={settings.admission_form_settings.declaration_text} onChange={(e) => updateLocalSection('admission_form_settings', { declaration_text: e.target.value })} />
                  </label>
                </div>
              </div>
            )}

            {activeSection === 'data' && (
              <div className="space-y-6">
                <section className="space-y-3">
                  <h2 className="text-lg font-semibold border-b border-default-200 pb-2">Data Import (Excel / CSV)</h2>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border border-default-200 p-4 flex items-center justify-between gap-3">
                      <div>
                        <p className="font-semibold text-sm">Bulk Student Import</p>
                        <p className="text-[13px] text-default-500">Upload .xlsx / .csv to register students</p>
                      </div>
                      <button type="button" onClick={() => setShowStudentImport(true)} className="btn btn-sm bg-primary text-white">
                        <LuUpload className="me-1.5 size-4" />Import Students
                      </button>
                    </div>
                    <div className="rounded-xl border border-default-200 p-4 flex items-center justify-between gap-3">
                      <div>
                        <p className="font-semibold text-sm">Holiday Calendar Import</p>
                        <p className="text-[13px] text-default-500">Columns: title, holiday_date (YYYY-MM-DD)</p>
                      </div>
                      <label className="btn btn-sm border border-default-200 cursor-pointer">
                        <LuFileSpreadsheet className="me-1.5 size-4" />Upload Excel
                        <input type="file" accept=".xlsx,.xls,.csv" className="sr-only" onChange={(e) => void handleHolidayExcelUpload(e)} />
                      </label>
                    </div>
                  </div>
                </section>

                <section className="space-y-3 border-t border-default-200 pt-5">
                  <h2 className="text-lg font-semibold border-b border-default-200 pb-2">Data Export (Excel)</h2>
                  <div className="flex flex-wrap gap-2">
                    {(['students', 'admissions', 'enquiries', 'payments', 'courses', 'holidays'] as const).map((entity) => (
                      <button
                        key={entity}
                        type="button"
                        disabled={isExportingEntity === entity}
                        onClick={() => void handleExportExcel(entity)}
                        className="btn btn-sm border border-default-200 bg-white text-default-700 hover:bg-default-50 capitalize"
                      >
                        <LuDownload className="me-1.5 size-3.5" />
                        {isExportingEntity === entity ? 'Exporting...' : `Export ${entity} (.xlsx)`}
                      </button>
                    ))}
                  </div>
                </section>

                <section className="space-y-4 border-t border-default-200 pt-5">
                  <div className="flex items-center justify-between border-b border-default-200 pb-2">
                    <div>
                      <h2 className="text-lg font-semibold">Backup Configuration</h2>
                      <p className="text-[13px] text-default-500">
                        Last manual backup: {settings.backup_settings.last_backup_at ? new Date(settings.backup_settings.last_backup_at).toLocaleString('en-IN') : 'Never'}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button type="button" disabled={isExportingEntity === 'all'} onClick={() => void handleDownloadFullBackup()} className="btn btn-sm border border-indigo-200 bg-indigo-50 text-indigo-700">
                        <LuDatabaseBackup className="me-1.5 size-4" />Download Full Backup
                      </button>
                      {canSaveSetting && (
                        <button type="button" disabled={isSaving} onClick={() => void handleSaveSection('backup_settings')} className="btn btn-sm bg-primary text-white">
                          <LuSave className="me-1.5 size-4" />Save Policy
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2 text-sm">
                    <label className="font-medium">Auto-Backup Schedule
                      <SearchableSelect className="form-input mt-1 w-full" value={settings.backup_settings.auto_backup_frequency} onChange={(e) => updateLocalSection('backup_settings', { auto_backup_frequency: e.target.value as 'daily' | 'weekly' | 'monthly' | 'manual' })}>
                        <option value="daily">Daily</option>
                        <option value="weekly">Weekly</option>
                        <option value="monthly">Monthly</option>
                        <option value="manual">Manual Only</option>
                      </SearchableSelect>
                    </label>
                    <label className="font-medium">Retention Period (Days)
                      <input type="number" min="1" max="3650" className="form-input mt-1 w-full" value={settings.backup_settings.retention_days} onChange={(e) => updateLocalSection('backup_settings', { retention_days: Number(e.target.value) })} />
                    </label>
                  </div>
                </section>
              </div>
            )}

            {activeSection === 'system' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-default-200 pb-3">
                  <div>
                    <h2 className="text-lg font-semibold">System-Wide Configuration Settings</h2>
                    <p className="text-[13px] text-default-500">Locale, timezone, portal access, notifications, and session security.</p>
                  </div>
                  {canSaveSetting && (
                    <button type="button" disabled={isSaving} onClick={() => void handleSaveSection('system_wide_settings')} className="btn btn-sm bg-primary text-white">
                      <LuSave className="me-1.5 size-4" />Save System Settings
                    </button>
                  )}
                </div>
                <div className="grid gap-4 sm:grid-cols-2 text-sm">
                  <label className="font-medium">Timezone
                    <SearchableSelect className="form-input mt-1 w-full" value={settings.system_wide_settings.timezone} onChange={(e) => updateLocalSection('system_wide_settings', { timezone: e.target.value })}>
                      <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                      <option value="UTC">UTC</option>
                      <option value="Asia/Dubai">Asia/Dubai (GST)</option>
                      <option value="America/New_York">America/New_York (EST)</option>
                    </SearchableSelect>
                  </label>
                  <label className="font-medium">Date Format
                    <SearchableSelect className="form-input mt-1 w-full" value={settings.system_wide_settings.date_format} onChange={(e) => updateLocalSection('system_wide_settings', { date_format: e.target.value })}>
                      <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                      <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                      <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                    </SearchableSelect>
                  </label>
                  <label className="font-medium">Session Timeout (Minutes)
                    <input type="number" min="5" max="1440" className="form-input mt-1 w-full" value={settings.system_wide_settings.session_timeout_minutes} onChange={(e) => updateLocalSection('system_wide_settings', { session_timeout_minutes: Number(e.target.value) })} />
                  </label>
                  <div className="flex flex-col gap-2 pt-4">
                    <label className="flex items-center gap-2"><input type="checkbox" checked={settings.system_wide_settings.enable_student_portal} onChange={(e) => updateLocalSection('system_wide_settings', { enable_student_portal: e.target.checked })} /> Enable Student Portal Login</label>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={settings.system_wide_settings.enable_email_notifications} onChange={(e) => updateLocalSection('system_wide_settings', { enable_email_notifications: e.target.checked })} /> Enable Automated Email Notifications</label>
                    <label className="flex items-center gap-2 text-rose-700"><input type="checkbox" checked={settings.system_wide_settings.maintenance_mode} onChange={(e) => updateLocalSection('system_wide_settings', { maintenance_mode: e.target.checked })} /> Maintenance Mode (Public Portal Notice)</label>
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>
      </main>

      {showStudentImport && (
        <BulkStudentImportModal
          onClose={() => setShowStudentImport(false)}
          onSuccess={() => void loadAll()}
        />
      )}
    </>
  );
};

export default SystemSettingsPage;
