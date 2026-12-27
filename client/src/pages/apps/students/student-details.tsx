import { useCallback, useEffect, useState, type FormEvent } from 'react';
import SearchableSelect from '@/components/SearchableSelect';
import { Link, useParams } from 'react-router-dom';
import {
  LuArrowLeft,
  LuArrowRightLeft,
  LuAward,
  LuBookOpen,

  LuDownload,
  LuFileText,
  LuIdCard,
  LuPlus,
  LuPrinter,
  LuSquarePen,
  LuUserRound,
  LuX,
} from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import { getFullPhotoUrl, recordAdmissionPayment } from '@/store/admissionStore';
import { type Batch } from '@/interfaces/batchInterface';
import { useBatchStore } from '@/store';
const getBatches = (filters?: Parameters<ReturnType<typeof useBatchStore.getState>['fetchBatches']>[0]) => useBatchStore.getState().fetchBatches(filters);
import { getStudentProfile, transferStudentBatch, updateStudentEnrollment, updateStudentProfile, updateStudentStatus } from '@/store/studentStore';
import type {
  StudentEnrollmentRecord,
  StudentProfilePayload,
  StudentProfileTab as ProfileTab,
} from '@/interfaces/studentInterface';
import { showConfirm, showError, showSuccess } from '@/utils/swal';
import {
  addStudentFeeAdjustment,
  cancelFeePayment,
  saveStudentFeePlan,
  voidFeeAdjustment,
} from '@/store/feeStore';
import {
  downloadRenderedDocumentPdf,
  findConfiguredTemplate,
  printDocumentHtml,
  renderDocumentHtmlTemplate,
} from '@/utils/documentTemplateRenderer';
import StudentIdCardModal from './components/StudentIdCardModal';

const tabs = [
  'Overview',
  'Courses & Batches',
  'Documents',
  'Fees & Payments',
] as const;

const statusBadgeStyles: Record<string, string> = {
  active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  inactive: 'bg-amber-50 text-amber-700 border-amber-200',
  completed: 'bg-blue-50 text-blue-700 border-blue-200',
  discontinued: 'bg-rose-50 text-rose-700 border-rose-200',
};

const moneyLabel = (val: number) => `₹${val.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const dateLabel = (val?: string | null) => {
  if (!val) return '—';
  const parsed = new Date(val);
  return Number.isNaN(parsed.getTime()) ? val : parsed.toLocaleDateString('en-IN');
};

const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || 'ST';

const StudentDetailsPage = () => {
  const { studentId } = useParams<{ studentId: string }>();
  const [profile, setProfile] = useState<StudentProfilePayload | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [activeTab, setActiveTab] = useState<ProfileTab>('Overview');

  // Modals
  const [showIdCard, setShowIdCard] = useState(false);
  const [showCertModal, setShowCertModal] = useState(false);
  const [selectedCertKey, setSelectedCertKey] = useState('bonafide_certificate');
  const [showStatusModal, setShowStatusModal] = useState(false);
  const [statusChoice, setStatusChoice] = useState<'active' | 'inactive' | 'completed' | 'discontinued'>('active');
  const [statusReason, setStatusReason] = useState('');
  const [isSavingStatus, setIsSavingStatus] = useState(false);

  // Edit profile modal
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [editForm, setEditForm] = useState({
    name: '',
    phone: '',
    email: '',
    roll_number: '',
    academic_year: '',
    blood_group: '',
    guardian_name: '',
    guardian_phone: '',
    guardian_email: '',
    address: '',
    city: '',
    state: '',
    pincode: '',
  });
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  // Collect Fee Payment Modal (supports multi-course balance)
  const [showFeePayModal, setShowFeePayModal] = useState(false);
  const [feePayForm, setFeePayForm] = useState({
    application_id: '',
    amount: '',
    method: 'cash',
    reference: '',
    fee_component_id: '',
    payment_category: 'fee' as 'fee' | 'advance' | 'late_fee',
    notes: '',
    paid_at: new Date().toISOString().slice(0, 10),
  });
  const [isSavingFeePay, setIsSavingFeePay] = useState(false);

  // Phase 2: Fee Adjustments, Installment Plans & Payment Voiding
  const [showAdjModal, setShowAdjModal] = useState(false);
  const [isSavingAdj, setIsSavingAdj] = useState(false);
  const [adjForm, setAdjForm] = useState({
    application_id: '',
    adjustment_type: 'discount' as const,
    title: '',
    calculation_mode: 'fixed' as 'fixed' | 'percentage',
    amount: '',
    percentage_value: '',
    reason: '',
  });
  const [showPlanModal, setShowPlanModal] = useState(false);
  const [isSavingPlan, setIsSavingPlan] = useState(false);
  const [planForm, setPlanForm] = useState({
    application_id: '',
    cadence: 'monthly' as 'one_time' | 'monthly' | 'quarterly' | 'half_yearly' | 'custom',
    installment_count: '3',
    first_due_date: new Date().toISOString().slice(0, 10),
    notes: '',
  });
  const [cancelPayTargetId, setCancelPayTargetId] = useState<string | null>(null);
  const [cancelPayReason, setCancelPayReason] = useState('');
  const [isCancellingPay, setIsCancellingPay] = useState(false);

  // Subject Editing Modal
  const [subjectTarget, setSubjectTarget] = useState<StudentEnrollmentRecord | null>(null);
  const [selectedSubjectIds, setSelectedSubjectIds] = useState<string[]>([]);
  const [isSavingSubjects, setIsSavingSubjects] = useState(false);

  // Batch Allocation / Transfer Modal
  const [transferEnrollment, setTransferEnrollment] = useState<StudentEnrollmentRecord | null>(null);
  const [transferBatches, setTransferBatches] = useState<Batch[]>([]);
  const [targetBatchId, setTargetBatchId] = useState('');
  const [transferReason, setTransferReason] = useState('Student requested batch timing change');
  const [isTransferring, setIsTransferring] = useState(false);

  const loadProfile = useCallback(async () => {
    if (!studentId) return;
    setIsLoading(true);
    setErrorMessage('');
    try {
      const data = await getStudentProfile(studentId);
      setProfile(data);
      const st = data.student.status?.toLowerCase();
      if (st === 'active' || st === 'inactive' || st === 'completed' || st === 'discontinued') {
        setStatusChoice(st);
      }
      setEditForm({
        name: data.student.name || '',
        phone: data.student.phone || '',
        email: data.student.email || '',
        roll_number: data.student.roll_number || '',
        academic_year: data.student.academic_year || '',
        blood_group: data.student.blood_group || '',
        guardian_name: data.student.guardian_name || '',
        guardian_phone: data.student.guardian_phone || '',
        guardian_email: data.student.guardian_email || '',
        address: data.student.address || '',
        city: data.student.city || '',
        state: data.student.state || '',
        pincode: data.student.pincode || '',
      });
    } catch (error: unknown) {
      setErrorMessage(error instanceof Error ? error.message : 'Unable to load student profile');
    } finally {
      setIsLoading(false);
    }
  }, [studentId]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const openTransferModal = async (enrollment: StudentEnrollmentRecord) => {
    setTransferEnrollment(enrollment);
    setTargetBatchId('');
    setTransferReason(
      enrollment.batch_id
        ? 'Student requested batch timing change'
        : 'Initial batch allocation after course admission',
    );
    try {
      const allBatches = await getBatches();
      const courseMatches = allBatches.filter(
        (b) =>
          b.course_id === enrollment.course_id &&
          b.id !== enrollment.batch_id &&
          !['cancelled', 'completed'].includes((b.status || '').toLowerCase()),
      );
      setTransferBatches(courseMatches);
    } catch {
      setTransferBatches([]);
    }
  };

  const handleSaveStatus = async (e: FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setIsSavingStatus(true);
    try {
      await updateStudentStatus(profile.student.id, statusChoice, statusReason);
      setShowStatusModal(false);
      setStatusReason('');
      void showSuccess('Status Updated', `Student status changed to ${statusChoice}.`);
      await loadProfile();
    } catch (error: unknown) {
      void showError('Update Failed', error instanceof Error ? error.message : 'Unable to update status');
    } finally {
      setIsSavingStatus(false);
    }
  };

  const handleSaveEditProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setIsSavingProfile(true);
    try {
      await updateStudentProfile(profile.student.id, {
        name: editForm.name,
        phone: editForm.phone,
        email: editForm.email || null,
        roll_number: editForm.roll_number || null,
        academic_year: editForm.academic_year || null,
        blood_group: editForm.blood_group || null,
        guardian_name: editForm.guardian_name || null,
        guardian_phone: editForm.guardian_phone || null,
        guardian_email: editForm.guardian_email || null,
        address: editForm.address || null,
        city: editForm.city || null,
        state: editForm.state || null,
        pincode: editForm.pincode || null,
      });
      setShowEditProfile(false);
      void showSuccess('Profile Saved', 'Student personal & contact details updated.');
      await loadProfile();
    } catch (error: unknown) {
      void showError('Save Failed', error instanceof Error ? error.message : 'Unable to save profile');
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleSaveFeePayment = async (e: FormEvent) => {
    e.preventDefault();
    const matchedComp = feePayForm.fee_component_id
      ? profile?.fee_components.find((fc) => fc.id === feePayForm.fee_component_id)
      : null;
    const matchedCourseSummary = matchedComp?.course_id
      ? profile?.fee_summaries?.find((s) => s.course_id === matchedComp.course_id)
      : null;
    const targetApplicationId =
      feePayForm.application_id ||
      matchedCourseSummary?.application_id ||
      profile?.student.application_id;
    if (!targetApplicationId) return;
    const targetSummary =
      profile?.fee_summaries?.find((s) => s.application_id === targetApplicationId) || matchedCourseSummary;
    const targetDue = targetSummary
      ? Number(targetSummary.balance_due || 0)
      : Number(profile?.fee_summary?.balance_due ?? Math.max(0, Number(profile?.application?.answers?.total_fee_amount || 0) - Number(profile?.application?.answers?.paid_amount || 0)));
    if (targetDue <= 0.005) {
      void showError('Already Paid', 'All fees for this course have already been paid in full.');
      return;
    }
    const numericAmount = Number(feePayForm.amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      void showError('Invalid Amount', 'Please enter a valid payment amount greater than zero.');
      return;
    }
    if (numericAmount > targetDue + 0.005) {
      void showError('Amount Exceeds Balance', `Payment amount exceeds remaining balance due (${moneyLabel(targetDue)}).`);
      return;
    }
    setIsSavingFeePay(true);
    try {
      await recordAdmissionPayment(targetApplicationId, {
        amount: numericAmount,
        method: feePayForm.method,
        reference: feePayForm.reference.trim(),
        fee_component_id: feePayForm.fee_component_id || null,
        payment_category: feePayForm.payment_category,
        notes: feePayForm.notes.trim(),
        paid_at: feePayForm.paid_at || undefined,
      });
      setShowFeePayModal(false);
      setFeePayForm({
        application_id: '',
        amount: '',
        method: 'cash',
        reference: '',
        fee_component_id: '',
        payment_category: 'fee',
        notes: '',
        paid_at: new Date().toISOString().slice(0, 10),
      });
      void showSuccess('Payment Recorded', 'Student fee payment saved and receipt generated.');
      await loadProfile();
    } catch (error: unknown) {
      void showError('Payment Failed', error instanceof Error ? error.message : 'Unable to record fee payment');
    } finally {
      setIsSavingFeePay(false);
    }
  };

  const handleSaveAdjustment = async (e: FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setIsSavingAdj(true);
    try {
      await addStudentFeeAdjustment(profile.student.id, {
        application_id: adjForm.application_id || profile.student.application_id || null,
        adjustment_type: adjForm.adjustment_type,
        title: adjForm.title.trim(),
        calculation_mode: adjForm.calculation_mode,
        amount: adjForm.calculation_mode === 'fixed' && adjForm.amount ? Number(adjForm.amount) : undefined,
        percentage_value: adjForm.calculation_mode === 'percentage' && adjForm.percentage_value ? Number(adjForm.percentage_value) : undefined,
        reason: adjForm.reason.trim(),
      });
      setShowAdjModal(false);
      setAdjForm({
        application_id: '',
        adjustment_type: 'discount',
        title: '',
        calculation_mode: 'fixed',
        amount: '',
        percentage_value: '',
        reason: '',
      });
      void showSuccess('Adjustment Applied', 'Fee adjustment applied and student balance recalculated.');
      await loadProfile();
    } catch (error: unknown) {
      void showError('Adjustment Failed', error instanceof Error ? error.message : 'Unable to save adjustment');
    } finally {
      setIsSavingAdj(false);
    }
  };

  const handleVoidAdjustment = async (adjustmentId: string) => {
    const confirmed = await showConfirm('Void Discount?', 'Reverses this discount.', 'Yes, Void');
    if (!confirmed) return;
    try {
      await voidFeeAdjustment(adjustmentId);
      void showSuccess('Voided', 'Adjustment reversed and balance updated.');
      await loadProfile();
    } catch (error: unknown) {
      void showError('Action Failed', error instanceof Error ? error.message : 'Unable to void adjustment');
    }
  };

  const handleSaveFeePlan = async (e: FormEvent) => {
    e.preventDefault();
    if (!profile || !planForm.application_id) return;
    setIsSavingPlan(true);
    try {
      await saveStudentFeePlan(profile.student.id, {
        application_id: planForm.application_id,
        cadence: planForm.cadence,
        installment_count: planForm.cadence === 'one_time' ? 1 : Number(planForm.installment_count || 3),
        first_due_date: planForm.first_due_date || null,
        notes: planForm.notes.trim(),
      });
      setShowPlanModal(false);
      void showSuccess('Installment Plan Updated', 'Fee schedule and due dates updated.');
      await loadProfile();
    } catch (error: unknown) {
      void showError('Update Failed', error instanceof Error ? error.message : 'Unable to save installment plan');
    } finally {
      setIsSavingPlan(false);
    }
  };

  const handleCancelFeePayment = async (e: FormEvent) => {
    e.preventDefault();
    if (!cancelPayTargetId) return;
    setIsCancellingPay(true);
    try {
      await cancelFeePayment(cancelPayTargetId, cancelPayReason.trim());
      setCancelPayTargetId(null);
      setCancelPayReason('');
      void showSuccess('Payment Cancelled', 'Payment voided and balance recalculated.');
      await loadProfile();
    } catch (error: unknown) {
      void showError('Cancellation Failed', error instanceof Error ? error.message : 'Unable to cancel payment');
    } finally {
      setIsCancellingPay(false);
    }
  };

  const handleSaveSubjects = async () => {
    if (!profile || !subjectTarget) return;
    setIsSavingSubjects(true);
    try {
      await updateStudentEnrollment(profile.student.id, subjectTarget.id, {
        subject_ids: selectedSubjectIds,
      });
      setSubjectTarget(null);
      void showSuccess('Subjects Saved', 'Student subject enrollment updated.');
      await loadProfile();
    } catch (error: unknown) {
      void showError('Save Failed', error instanceof Error ? error.message : 'Unable to save subjects');
    } finally {
      setIsSavingSubjects(false);
    }
  };

  const handleBatchTransfer = async (e: FormEvent) => {
    e.preventDefault();
    if (!profile || !targetBatchId) return;
    setIsTransferring(true);
    try {
      const msg = await transferStudentBatch(profile.student.id, {
        target_batch_id: targetBatchId,
        enrollment_id: transferEnrollment?.id || null,
        transfer_reason: transferReason,
      });
      setTransferEnrollment(null);
      void showSuccess('Batch Transferred', msg);
      await loadProfile();
    } catch (error: unknown) {
      void showError('Transfer Failed', error instanceof Error ? error.message : 'Unable to transfer batch');
    } finally {
      setIsTransferring(false);
    }
  };

  if (isLoading) {
    return (
      <>
        <PageMeta title="Student Profile" />
        <main className="card p-10 text-center text-sm text-default-500">Loading student profile...</main>
      </>
    );
  }

  if (errorMessage || !profile) {
    return (
      <>
        <PageMeta title="Student Profile" />
        <main className="card p-8 text-center">
          <p className="text-sm text-rose-600">{errorMessage || 'Student not found.'}</p>
          <Link to="/students/all" className="btn btn-sm mt-4 bg-primary text-white">
            Back to All Students
          </Link>
        </main>
      </>
    );
  }

  const { student, institute, application, enrollments, batch_history, documents, payments, refunds, fee_components, system_settings } = profile;
  const allowMultiCourse = system_settings?.class_course_settings?.enable_multi_course_enrollment !== false;
  const activeEnrollmentCount = enrollments.filter((e) => e.status === 'active').length;
  const receiptPrefix = system_settings?.fee_settings?.receipt_prefix || 'RCPT-';
  const configuredCertificates = (system_settings?.document_templates || []).filter(
    (t) => t.category === 'certificate' && t.enabled !== false,
  );
  const fallbackCertificates = [
    {
      template_key: 'bonafide_certificate',
      name: 'Bonafide Certificate',
      category: 'certificate' as const,
      title: system_settings?.certificate_templates?.bonafide?.title || 'BONAFIDE CERTIFICATE',
      accent_color: '#1e40af',
      signatory: system_settings?.certificate_templates?.bonafide?.signatory || 'Principal',
      enabled: true,
      body_html: `<div style="border:3px solid {{accent_color}};padding:28px;font-family:Georgia,serif;color:#1e293b;"><h1 style="text-align:center;margin:0;color:{{accent_color}};">{{institute_name}}</h1><h3 style="text-align:center;margin:8px 0 18px;">${
        system_settings?.certificate_templates?.bonafide?.title || 'BONAFIDE CERTIFICATE'
      }</h3><p style="font-size:14px;line-height:1.8;">${
        (system_settings?.certificate_templates?.bonafide?.body_template ||
          'This is to certify that {{student_name}} (Roll No: {{roll_number}}) is a bonafide student of {{course_name}} for the academic year {{academic_year}}.')
          .replace(/\{([a-zA-Z0-9_]+)\}/g, '{{$1}}')
          .replace(/\{\{\{\{/g, '{{')
          .replace(/\}\}\}\}/g, '}}')
      }</p><div style="margin-top:32px;display:flex;justify-content:space-between;font-size:13px;"><span>Date: {{date}}</span><span><strong>{{signatory}}</strong></span></div></div>`,
    },
  ];
  const certificateTemplates =
    configuredCertificates.length > 0 ? configuredCertificates : fallbackCertificates;
  const activeCertificateTemplate =
    certificateTemplates.find((c) => c.template_key === selectedCertKey) || certificateTemplates[0]!;
  const renderedCertificateHtml = renderDocumentHtmlTemplate(activeCertificateTemplate.body_html, {
    institute_name: institute?.name || 'Educational Institute',
    student_name: student.name,
    student_id: student.student_id || '—',
    roll_number: student.roll_number || '—',
    course_name: student.course_name || 'Enrolled Course',
    batch_name: student.batch_name || 'Standard Batch',
    academic_year: student.academic_year || system_settings?.academic_year?.current_year || '2026-27',
    blood_group: student.blood_group || '—',
    guardian_phone: student.guardian_phone || student.phone || '—',
    signatory: activeCertificateTemplate.signatory || 'Principal / Authorized Signatory',
    accent_color: activeCertificateTemplate.accent_color || '#1e40af',
    date: new Date().toLocaleDateString('en-IN'),
  });
  const photo = getFullPhotoUrl(student.photo_url);
  const statusKey = (student.status || 'active').toLowerCase();
  const feeSummaries = profile.fee_summaries || [];
  const feeInstallments = profile.installments || [];
  const feeAdjustments = profile.adjustments || [];
  const fallbackTotalFee = fee_components.reduce((acc, fc) => acc + Number(fc.amount || 0) * (1 + Number(fc.tax_percent || 0) / 100), 0);
  const fallbackGrossPaid = payments
    .filter((p) => !p.cancelled_at && ['paid', 'captured', 'completed', 'succeeded', 'partially_refunded', 'refunded'].includes(p.status.toLowerCase()))
    .reduce((acc, p) => acc + Number(p.amount || 0), 0);
  const totalRefunded = refunds.filter((r) => r.status === 'processed').reduce((acc, r) => acc + Number(r.amount || 0), 0);
  const totalFee = profile.fee_summary ? profile.fee_summary.net_payable : fallbackTotalFee;
  const netPaid = profile.fee_summary ? profile.fee_summary.net_paid : Math.max(0, fallbackGrossPaid - totalRefunded);
  const balanceDue = profile.fee_summary ? profile.fee_summary.balance_due : Math.max(0, totalFee - netPaid);
  const academicRecords = Array.isArray(application?.answers?.academic_records)
    ? (application!.answers!.academic_records as Array<{
        exam_passed?: string;
        institute_name?: string;
        passing_year?: string;
        grade?: string;
      }>)
    : [];

  return (
    <>
      <PageMeta title={`${student.name} | Student Profile`} />
      <main className="space-y-5">
        {/* Top Navigation */}
        <div className="flex flex-wrap items-center justify-end gap-3">
          <Link to="/students/all" className="btn btn-sm border border-default-200 bg-white text-default-700 hover:bg-default-50">
            <LuArrowLeft className="me-1.5 size-4" />Back to Students
          </Link>
        </div>

        {/* Profile Summary Card */}
        <section className="card p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-4">
              {photo ? (
                <img src={photo} alt={student.name} className="size-16 rounded-xl border border-default-200 object-cover" />
              ) : (
                <div className="flex size-16 items-center justify-center rounded-xl bg-primary/10 text-xl font-bold text-primary">
                  {initials(student.name)}
                </div>
              )}
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="text-xl font-bold text-default-900">{student.name}</h1>
                  <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${statusBadgeStyles[statusKey] || 'bg-default-100 text-default-700 border-default-200'}`}>
                    {student.status || 'Active'}
                  </span>
                </div>
                <p className="mt-1 text-sm text-default-500">
                  ID: <b className="text-default-800">{student.student_id}</b> · Roll No: <b className="text-default-800">{student.roll_number || '—'}</b> · Session: <b className="text-default-800">{student.academic_year || '2026-27'}</b>
                </p>
                <p className="mt-0.5 text-xs text-default-500">
                  {student.course_name || 'Enrolled Program'} {student.branch_name ? `· ${student.branch_name}` : ''} {student.batch_name ? `· ${student.batch_name}` : ''}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowIdCard(true)}
                className="btn border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
              >
                <LuIdCard className="me-1.5 size-4" />ID Card
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedCertKey(certificateTemplates[0]?.template_key || 'bonafide_certificate');
                  setShowCertModal(true);
                }}
                className="btn border border-purple-200 bg-purple-50 text-purple-700 hover:bg-purple-100"
              >
                <LuAward className="me-1.5 size-4" />Certificates
              </button>
              <button
                type="button"
                onClick={() => setShowEditProfile(true)}
                className="btn border border-default-200 bg-white text-default-700 hover:bg-default-50"
              >
                <LuSquarePen className="me-1.5 size-4" />Edit Profile
              </button>
              <button
                type="button"
                onClick={() => setShowStatusModal(true)}
                className="btn border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
              >
                Status: <span className="ms-1 capitalize">{student.status}</span>
              </button>
              {student.application_id && (
                <Link
                  to={`/students/admission/${encodeURIComponent(student.application_id)}`}
                  className="btn bg-primary text-white hover:bg-primary/90"
                >
                  Admission Record
                </Link>
              )}
            </div>
          </div>
        </section>

        {statusKey !== 'active' && (
          <div
            className={`rounded-xl border px-4 py-3 text-xs ${
              statusKey === 'completed'
                ? 'border-blue-200 bg-blue-50 text-blue-900'
                : statusKey === 'inactive'
                  ? 'border-amber-200 bg-amber-50 text-amber-900'
                  : 'border-rose-200 bg-rose-50 text-rose-900'
            }`}
          >
            <strong className="capitalize">Student Status: {statusKey}</strong>{' '}
            {statusKey === 'completed' &&
              '— Coursework marked completed; batch seats closed and student moved to Alumni/Completed listing. Use Certificates above to issue Completion/Character documents.'}
            {statusKey === 'inactive' &&
              '— Temporarily paused; student is excluded from daily attendance, exams, batch transfers, and portal login, and active batch seats are released until reactivated.'}
            {statusKey === 'discontinued' &&
              '— Discontinued/Withdrawn; batch seats are released and student is excluded from attendance, exams, transfers, and portal login.'}
          </div>
        )}

        {/* Tabbed Sections */}
        <section className="card overflow-hidden">
          <div className="border-b border-default-200 bg-default-50 px-3 pt-2 overflow-x-auto">
            <div className="flex gap-1.5" role="tablist">
              {tabs.map((tab) => (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === tab}
                  onClick={() => setActiveTab(tab)}
                  className={`whitespace-nowrap rounded-t-lg px-4 py-2.5 text-sm font-medium transition ${
                    activeTab === tab
                      ? 'bg-white text-primary shadow-xs border-x border-t border-default-200'
                      : 'text-default-600 hover:text-default-900'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          <div className="p-5">
            {activeTab === 'Overview' && (
              <div className="grid gap-5 md:grid-cols-2">
                <section className="rounded-lg border border-default-200 p-4">
                  <h2 className="mb-3 flex items-center gap-2 font-semibold text-default-800">
                    <LuUserRound className="size-4 text-primary" /> Personal &amp; Contact Information
                  </h2>
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-sm">
                    <dt className="text-default-500">Full Name</dt><dd className="font-medium text-default-800">{student.name}</dd>
                    <dt className="text-default-500">Phone</dt><dd>{student.phone || '—'}</dd>
                    <dt className="text-default-500">Email</dt><dd className="break-all">{student.email || '—'}</dd>
                    <dt className="text-default-500">Date of Birth</dt><dd>{dateLabel(student.date_of_birth)}</dd>
                    <dt className="text-default-500">Gender</dt><dd>{student.gender || '—'}</dd>
                    <dt className="text-default-500">Blood Group</dt><dd>{student.blood_group || '—'}</dd>
                    <dt className="text-default-500">Admission Date</dt><dd>{dateLabel(student.admission_date)}</dd>
                    <dt className="text-default-500">Address</dt>
                    <dd>{[student.address, student.city, student.state, student.pincode].filter(Boolean).join(', ') || '—'}</dd>
                  </dl>
                </section>

                <section className="rounded-lg border border-default-200 p-4">
                  <h2 className="mb-3 flex items-center gap-2 font-semibold text-default-800">
                    <LuUserRound className="size-4 text-emerald-600" /> Guardian Details
                  </h2>
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-sm">
                    <dt className="text-default-500">Guardian Name</dt><dd className="font-medium text-default-800">{student.guardian_name || '—'}</dd>
                    <dt className="text-default-500">Guardian Phone</dt><dd>{student.guardian_phone || '—'}</dd>
                    <dt className="text-default-500">Guardian Email</dt><dd className="break-all">{student.guardian_email || '—'}</dd>
                    <dt className="text-default-500">Admission No</dt><dd>{student.admission_no || '—'}</dd>
                    <dt className="text-default-500">Religion / Category</dt><dd>{[student.religion, student.category].filter(Boolean).join(' / ') || '—'}</dd>
                  </dl>
                </section>

                <section className="rounded-lg border border-default-200 p-4 md:col-span-2">
                  <h2 className="mb-3 font-semibold text-default-800">Previous Educational Qualifications</h2>
                  {academicRecords.length === 0 ? (
                    <p className="text-sm text-default-500">No previous academic qualification rows recorded.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-start text-sm">
                        <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                          <tr>
                            <th className="px-3 py-2">Exam / Level</th>
                            <th className="px-3 py-2">School / University</th>
                            <th className="px-3 py-2">Passing Year</th>
                            <th className="px-3 py-2">Percentage / Grade</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-default-100 text-sm text-default-800">
                          {academicRecords.map((rec, i) => (
                            <tr key={`${rec.exam_passed}-${i}`}>
                              <td className="px-3 py-2 font-medium">{rec.exam_passed || '—'}</td>
                              <td className="px-3 py-2">{rec.institute_name || '—'}</td>
                              <td className="px-3 py-2">{rec.passing_year || '—'}</td>
                              <td className="px-3 py-2">{rec.grade || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              </div>
            )}

            {activeTab === 'Courses & Batches' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-semibold text-default-800">Course, Batch &amp; Subject Enrollments</h2>
                    <p className="text-[13px] text-default-500">
                      {allowMultiCourse
                        ? 'Supports multiple courses/batches, subject allocation, and batch transfers.'
                        : 'Single active course enrollment mode enabled in System Settings.'}
                    </p>
                  </div>
                  {statusKey === 'active' && (allowMultiCourse || activeEnrollmentCount === 0) ? (
                    <Link
                      to={`/students/admission/create?studentId=${encodeURIComponent(student.id)}`}
                      className="btn btn-sm bg-primary text-white hover:bg-primary/90"
                    >
                      <LuPlus className="me-1.5 size-4" />Enroll in New Course
                    </Link>
                  ) : (
                    <button
                      type="button"
                      disabled
                      title={
                        statusKey !== 'active'
                          ? `Reactivate student status from ${statusKey} before enrolling in a new course`
                          : 'Multi-course enrollment is disabled in System Settings'
                      }
                      className="btn btn-sm bg-primary text-white disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <LuPlus className="me-1.5 size-4" />Enroll in New Course
                    </button>
                  )}
                </div>

                <div className="space-y-3">
                  {enrollments.length === 0 ? (
                    <p className="rounded-lg border border-default-200 p-4 text-sm text-default-500">No active course enrollments recorded.</p>
                  ) : (
                    enrollments.map((enroll) => {
                      const assignedSubjects = enroll.available_subjects.filter((s) =>
                        (enroll.subject_ids || []).includes(s.id),
                      );
                      return (
                        <div key={enroll.id} className="rounded-xl border border-default-200 p-4">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <div className="flex items-center gap-2">
                                <LuBookOpen className="size-4 text-primary" />
                                <h3 className="font-semibold text-default-900">
                                  {enroll.course_name} ({enroll.course_code})
                                </h3>
                                <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold capitalize ${statusBadgeStyles[enroll.status] || 'bg-default-100 text-default-700'}`}>
                                  {enroll.status}
                                </span>
                              </div>
                              <p className="mt-1 text-xs text-default-600">
                                Branch: <b>{enroll.branch_name || 'Main / Unassigned'}</b> · Batch: <b>{enroll.batch_name || 'Unassigned'}</b> · Enrolled: {dateLabel(enroll.enrolled_at)}
                              </p>
                              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                <span className="text-[13px] font-medium text-default-500">Subjects:</span>
                                {assignedSubjects.length > 0 ? (
                                  assignedSubjects.map((sub) => (
                                    <span key={sub.id} className="rounded bg-blue-50 px-2 py-0.5 text-xs font-medium text-default-800">
                                      {sub.name} ({sub.code})
                                    </span>
                                  ))
                                ) : (
                                  <span className="text-xs text-default-400">
                                    {enroll.available_subjects.length > 0
                                      ? 'All course subjects / click Assign Subjects to customize'
                                      : 'No subjects linked to this course yet'}
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {enroll.available_subjects.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSubjectTarget(enroll);
                                    const currentIds = Array.isArray(enroll.subject_ids) && enroll.subject_ids.length > 0
                                      ? enroll.subject_ids
                                      : enroll.available_subjects.map((s) => s.id);
                                    setSelectedSubjectIds(currentIds);
                                  }}
                                  className="btn btn-sm border border-default-200 bg-white text-default-700 hover:bg-default-50"
                                >
                                  Customize Subjects
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={statusKey !== 'active'}
                                title={statusKey !== 'active' ? 'Only Active students can be allocated or transferred between batches' : undefined}
                                onClick={() => void openTransferModal(enroll)}
                                className="btn btn-sm border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                <LuArrowRightLeft className="me-1.5 size-3.5" />
                                {enroll.batch_id ? 'Transfer Batch' : 'Allocate Batch'}
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {batch_history.length > 0 && (
                  <section>
                    <h3 className="mb-2 text-sm font-semibold text-default-800">Batch Transfer &amp; Enrollment History</h3>
                    <div className="overflow-x-auto rounded-lg border border-default-200">
                      <table className="w-full text-start text-sm">
                        <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                          <tr>
                            <th className="px-3 py-2">Date</th>
                            <th className="px-3 py-2">Batch</th>
                            <th className="px-3 py-2">Status</th>
                            <th className="px-3 py-2">Transfer Notes</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-default-100 text-sm text-default-800">
                          {batch_history.map((item) => (
                            <tr key={item.id}>
                              <td className="px-3 py-2">{dateLabel(item.enrollment_date)}</td>
                              <td className="px-3 py-2 font-medium">{item.batch_name || '—'}</td>
                              <td className="px-3 py-2 capitalize">{item.status}</td>
                              <td className="px-3 py-2 text-xs text-default-600">
                                {item.transferred_to_batch_name ? `Transferred to ${item.transferred_to_batch_name} — ` : ''}
                                {item.transfer_reason || '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                )}
              </div>
            )}

            {activeTab === 'Documents' && (
              <div className="space-y-3">
                <h2 className="font-semibold text-default-800">Uploaded Documents &amp; Certificates</h2>
                {documents.length === 0 ? (
                  <p className="text-sm text-default-500">No documents uploaded for this student.</p>
                ) : (
                  <div className="overflow-x-auto rounded-lg border border-default-200">
                    <table className="w-full text-start text-sm">
                      <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                        <tr>
                          <th className="px-3 py-2">Document</th>
                          <th className="px-3 py-2">Verification Status</th>
                          <th className="px-3 py-2">Reviewer Notes</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-default-100 text-sm text-default-800">
                        {documents.map((doc) => (
                          <tr key={doc.id}>
                            <td className="px-3 py-2 flex items-center gap-2 font-medium">
                              <LuFileText className="size-4 text-default-400" /> {doc.file_name}
                            </td>
                            <td className="px-3 py-2 capitalize">{doc.verification || 'Pending'}</td>
                            <td className="px-3 py-2 text-xs text-default-600">{doc.reviewer_note || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'Fees & Payments' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="grid flex-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="rounded-lg bg-blue-50 p-4"><p className="text-xs text-default-500">Total Enrolled Course Fees</p><p className="mt-1 text-lg font-semibold">{moneyLabel(totalFee)}</p></div>
                    <div className="rounded-lg bg-emerald-50 p-4"><p className="text-xs text-default-500">Net Paid Amount</p><p className="mt-1 text-lg font-semibold text-emerald-700">{moneyLabel(netPaid)}</p></div>
                    <div className="rounded-lg bg-amber-50 p-4"><p className="text-xs text-default-500">Balance Due</p><p className="mt-1 text-lg font-semibold text-amber-800">{moneyLabel(balanceDue)}</p></div>
                    <div className="rounded-lg bg-rose-50 p-4"><p className="text-xs text-default-500">Total Refunded</p><p className="mt-1 text-lg font-semibold text-rose-700">{moneyLabel(totalRefunded)}</p></div>
                  </div>
                  {(student.application_id || feeSummaries.length > 0) && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const defaultSummary = feeSummaries.find((s) => s.balance_due > 0) || feeSummaries[0];
                          setAdjForm({
                            application_id: defaultSummary?.application_id || student.application_id || '',
                            adjustment_type: 'discount',
                            title: '',
                            calculation_mode: 'fixed',
                            amount: '',
                            percentage_value: '',
                            reason: '',
                          });
                          setShowAdjModal(true);
                        }}
                        className="btn border border-default-200 bg-white text-default-700 hover:bg-default-50"
                      >
                        Discount / Late Fee
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const defaultSummary = feeSummaries[0];
                          setPlanForm({
                            application_id: defaultSummary?.application_id || student.application_id || '',
                            cadence: (defaultSummary?.cadence as any) || 'monthly',
                            installment_count: String(defaultSummary?.installment_count || 3),
                            first_due_date: defaultSummary?.first_due_date || new Date().toISOString().slice(0, 10),
                            notes: '',
                          });
                          setShowPlanModal(true);
                        }}
                        className="btn border border-default-200 bg-white text-default-700 hover:bg-default-50"
                      >
                        Configure Schedule
                      </button>
                      <button
                        type="button"
                        disabled={
                          student.status === 'discontinued' ||
                          !(feeSummaries.length > 0 ? feeSummaries.some((s) => Number(s.balance_due) > 0.005) : balanceDue > 0.005)
                        }
                        title={
                          !(feeSummaries.length > 0 ? feeSummaries.some((s) => Number(s.balance_due) > 0.005) : balanceDue > 0.005)
                            ? 'All course fees have been paid in full'
                            : undefined
                        }
                        onClick={() => {
                          const defaultSummary = feeSummaries.find((s) => s.balance_due > 0.005) || feeSummaries[0];
                          const due = defaultSummary ? defaultSummary.balance_due : balanceDue;
                          setFeePayForm({
                            application_id: defaultSummary?.application_id || student.application_id || '',
                            amount: due > 0 ? String(Math.round(due * 100) / 100) : '',
                            method: 'cash',
                            reference: '',
                            fee_component_id: '',
                            payment_category: 'fee',
                            notes: '',
                            paid_at: new Date().toISOString().slice(0, 10),
                          });
                          setShowFeePayModal(true);
                        }}
                        className="btn bg-emerald-600 text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <LuPlus className="me-1.5 size-4" />
                        {(feeSummaries.length > 0 ? feeSummaries.some((s) => Number(s.balance_due) > 0.005) : balanceDue > 0.005)
                          ? 'Record Fee Payment'
                          : 'All Fees Paid'}
                      </button>
                    </div>
                  )}
                </div>
                {(profile.fee_summary && (profile.fee_summary.discount_total > 0 || profile.fee_summary.waiver_total > 0 || profile.fee_summary.late_fee_total > 0 || profile.fee_summary.advance_credit > 0)) && (
                  <div className="flex flex-wrap items-center gap-4 rounded-lg border border-default-200 bg-default-50 px-4 py-2.5 text-xs text-default-700">
                    <span>Base Fee: <strong>{moneyLabel(profile.fee_summary.base_fee)}</strong></span>
                    {profile.fee_summary.discount_total > 0 && <span className="text-emerald-700">Discounts: <strong>-{moneyLabel(profile.fee_summary.discount_total)}</strong></span>}
                    {profile.fee_summary.waiver_total > 0 && <span className="text-emerald-700">Waivers: <strong>-{moneyLabel(profile.fee_summary.waiver_total)}</strong></span>}
                    {profile.fee_summary.late_fee_total > 0 && <span className="text-rose-700">Late Fee Charges: <strong>+{moneyLabel(profile.fee_summary.late_fee_total)}</strong></span>}
                    {profile.fee_summary.advance_credit > 0 && <span className="text-default-800">Advance Credit: <strong>{moneyLabel(profile.fee_summary.advance_credit)}</strong></span>}
                  </div>
                )}

                {feeInstallments.length > 0 && (
                  <div>
                    <h3 className="mb-2 text-sm font-semibold text-default-800">Installment Schedule</h3>
                    <div className="overflow-x-auto rounded-lg border border-default-200">
                      <table className="w-full text-start text-sm">
                        <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                          <tr>
                            <th className="px-3 py-2">Installment</th>
                            <th className="px-3 py-2">Course</th>
                            <th className="px-3 py-2">Due Date</th>
                            <th className="px-3 py-2 text-right">Amount</th>
                            <th className="px-3 py-2 text-right">Paid</th>
                            <th className="px-3 py-2">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-default-100 text-sm text-default-800">
                          {feeInstallments.map((inst) => (
                            <tr key={inst.id}>
                              <td className="px-3 py-2 font-medium text-default-800">{inst.title}</td>
                              <td className="px-3 py-2 text-xs text-default-600">{inst.course_name || student.course_name || '—'}</td>
                              <td className="px-3 py-2 text-xs">{inst.due_date}</td>
                              <td className="px-3 py-2 text-right font-medium">{moneyLabel(inst.amount)}</td>
                              <td className="px-3 py-2 text-right text-emerald-700">{moneyLabel(inst.paid_amount)}</td>
                              <td className="px-3 py-2">
                                <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium capitalize ${
                                  inst.status === 'paid' ? 'bg-emerald-100 text-emerald-800'
                                    : inst.status === 'overdue' ? 'bg-rose-100 text-rose-800'
                                      : inst.status === 'partial' ? 'bg-amber-100 text-amber-800'
                                        : 'bg-default-100 text-default-700'
                                }`}>
                                  {inst.status}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {feeAdjustments.length > 0 && (
                  <div>
                    <h3 className="mb-2 text-sm font-semibold text-default-800">Discounts, Waivers &amp; Late Fees</h3>
                    <div className="overflow-x-auto rounded-lg border border-default-200">
                      <table className="w-full text-start text-sm">
                        <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                          <tr>
                            <th className="px-3 py-2">Type</th>
                            <th className="px-3 py-2">Title</th>
                            <th className="px-3 py-2">Reason</th>
                            <th className="px-3 py-2 text-right">Amount</th>
                            <th className="px-3 py-2">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-default-100 text-sm text-default-800">
                          {feeAdjustments.map((adj) => (
                            <tr key={adj.id}>
                              <td className="px-3 py-2 capitalize font-medium">{adj.adjustment_type.replace(/_/g, ' ')}</td>
                              <td className="px-3 py-2">{adj.title}</td>
                              <td className="px-3 py-2 text-xs text-default-500">{adj.reason || '—'}</td>
                              <td className="px-3 py-2 text-right font-semibold">
                                {adj.adjustment_type === 'late_fee' || adj.adjustment_type === 'surcharge' ? '+' : '-'}{moneyLabel(adj.amount)}
                              </td>
                              <td className="px-3 py-2 capitalize text-xs">
                                {adj.status}
                                {adj.status === 'active' && (
                                  <button
                                    type="button"
                                    onClick={() => void handleVoidAdjustment(adj.id)}
                                    className="ml-2 text-rose-600 hover:underline"
                                  >
                                    Void
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {fee_components.length > 0 && (
                  <div>
                    <h3 className="mb-2 text-sm font-semibold text-default-800">Enrolled Course Fee Structure</h3>
                    <div className="overflow-x-auto rounded-lg border border-default-200">
                      <table className="w-full text-start text-sm">
                        <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                          <tr>
                            <th className="px-3 py-2">Course</th>
                            <th className="px-3 py-2">Fee Component</th>
                            <th className="px-3 py-2">Policy</th>
                            <th className="px-3 py-2 text-right">Amount (incl. tax)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-default-100 text-sm text-default-800">
                          {fee_components.map((fc) => {
                            const withTax = Number(fc.amount || 0) * (1 + Number(fc.tax_percent || 0) / 100);
                            return (
                              <tr key={fc.id}>
                                <td className="px-3 py-2 font-medium text-default-800">{fc.course_name || student.course_name || 'Primary Course'}</td>
                                <td className="px-3 py-2">{fc.name}</td>
                                <td className="px-3 py-2">
                                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${fc.is_refundable ? 'bg-emerald-50 text-emerald-700' : 'bg-default-100 text-default-600'}`}>
                                    {fc.is_refundable ? 'Refundable' : 'Non-refundable'}
                                  </span>
                                </td>
                                <td className="px-3 py-2 text-right font-semibold">{moneyLabel(withTax)}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                <div>
                  <h3 className="mb-2 text-sm font-semibold text-default-800">Payment Transactions</h3>
                  {payments.length === 0 ? (
                    <p className="text-sm text-default-500">No payments recorded yet.</p>
                  ) : (
                    <div className="overflow-x-auto rounded-lg border border-default-200">
                      <table className="w-full text-start text-sm">
                        <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                          <tr>
                            <th className="px-3 py-2">Receipt No</th>
                            <th className="px-3 py-2">Course / App</th>
                            <th className="px-3 py-2">Date</th>
                            <th className="px-3 py-2">Amount</th>
                            <th className="px-3 py-2">Method</th>
                            <th className="px-3 py-2">Reference</th>
                            <th className="px-3 py-2">Status</th>
                            <th className="px-3 py-2 text-right">Receipt</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-default-100 text-sm text-default-800">
                          {payments.map((p, idx) => {
                            const receiptNo = p.receipt_no || `${receiptPrefix}${p.id.slice(0, 6).toUpperCase() || idx + 1}`;
                            const paidAmountLabel = moneyLabel(Number(p.amount));
                            const paymentDateLabel = dateLabel(p.paid_at || p.created_at);
                            const receiptTpl = findConfiguredTemplate(system_settings, 'payment_receipt');
                            const receiptHtml = renderDocumentHtmlTemplate(
                              receiptTpl?.body_html ||
                                `<div style="border:1px solid #cbd5e1;padding:20px;font-family:Arial,sans-serif;"><h2 style="margin:0 0 8px;">{{institute_name}} — FEE PAYMENT RECEIPT</h2><p><strong>Receipt No:</strong> {{receipt_no}} | <strong>Date:</strong> {{payment_date}}</p><p><strong>Student:</strong> {{student_name}} ({{student_id}})</p><p><strong>Course:</strong> {{course_name}}</p><p><strong>Amount Paid:</strong> {{amount}} ({{payment_mode}})</p><p style="margin-top:20px;text-align:right;"><strong>{{signatory}}</strong></p></div>`,
                              {
                                institute_name: institute?.name || 'Educational Institute',
                                student_name: student.name,
                                student_id: student.student_id,
                                roll_number: student.roll_number || '—',
                                course_name: p.course_name || student.course_name || 'Course Fee',
                                batch_name: student.batch_name || '—',
                                academic_year:
                                  student.academic_year ||
                                  system_settings?.academic_year?.current_year ||
                                  '2026-27',
                                receipt_no: receiptNo,
                                amount: paidAmountLabel,
                                payment_mode: (p.method || p.provider || 'Online').toUpperCase(),
                                payment_date: paymentDateLabel,
                                signatory:
                                  receiptTpl?.signatory ||
                                  system_settings?.receipt_template?.authorized_signatory ||
                                  'Accounts Officer',
                                accent_color: receiptTpl?.accent_color || '#0f766e',
                                date: new Date().toLocaleDateString('en-IN'),
                              },
                            );
                            return (
                              <tr key={p.id}>
                                <td className="px-3 py-2 text-xs font-medium text-default-700">{receiptNo}</td>
                                <td className="px-3 py-2 text-xs">
                                  <span className="font-medium text-default-800">{p.course_name || student.course_name || '—'}</span>
                                  {p.application_no && <span className="block text-[11px] text-default-400">{p.application_no}</span>}
                                </td>
                                <td className="px-3 py-2">{paymentDateLabel}</td>
                                <td className="px-3 py-2 font-medium">{paidAmountLabel}</td>
                                <td className="px-3 py-2 capitalize">{p.method || p.provider}</td>
                                <td className="px-3 py-2 text-xs text-default-500">{p.reference || '—'}</td>
                                <td className="px-3 py-2 capitalize">
                                  {p.cancelled_at ? (
                                    <span className="rounded bg-rose-100 px-2 py-0.5 text-[11px] font-medium text-rose-700">Cancelled</span>
                                  ) : (
                                    p.status.replace(/_/g, ' ')
                                  )}
                                </td>
                                <td className="px-3 py-2 text-right">
                                  <div className="inline-flex items-center gap-2">
                                    {!p.cancelled_at && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          downloadRenderedDocumentPdf({
                                            fileName: `${receiptNo}.pdf`,
                                            instituteName: institute?.name || 'Educational Institute',
                                            documentTitle:
                                              receiptTpl?.title ||
                                              system_settings?.receipt_template?.header_title ||
                                              'FEE PAYMENT RECEIPT',
                                            accentColor: receiptTpl?.accent_color || '#0f766e',
                                            signatory:
                                              receiptTpl?.signatory ||
                                              system_settings?.receipt_template?.authorized_signatory,
                                            footerText: system_settings?.receipt_template?.footer_note,
                                            renderedHtml: receiptHtml,
                                          })
                                        }
                                        className="btn btn-sm border border-default-200 bg-white text-default-700 hover:bg-default-50"
                                      >
                                        <LuDownload className="me-1 size-3.5" />PDF
                                      </button>
                                    )}
                                    {!p.cancelled_at && Number(p.refunded_amount || 0) <= 0 && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setCancelPayTargetId(p.id);
                                          setCancelPayReason('');
                                        }}
                                        className="btn btn-sm border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                                      >
                                        Void
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

          </div>
        </section>
      </main>

      {showIdCard && (
        <StudentIdCardModal
          student={student}
          instituteName={institute?.name}
          instituteAddress={[institute?.address, institute?.city].filter(Boolean).join(', ')}
          institutePhone={institute?.phone}
          systemSettings={system_settings}
          onClose={() => setShowIdCard(false)}
        />
      )}

      {showCertModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setShowCertModal(false);
          }}
        >
          <section className="w-full max-w-2xl rounded-2xl bg-white p-5 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-default-200 pb-3">
              <div>
                <h2 className="text-lg font-semibold text-default-900">Generate Student Certificate</h2>
                <p className="text-[13px] text-default-500">
                  Uses active certificate templates from System Settings
                </p>
              </div>
              <button type="button" onClick={() => setShowCertModal(false)}>
                <LuX className="size-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="text-sm font-medium text-default-700">
                Certificate Type
                <SearchableSelect
                  className="form-input mt-1 min-w-[240px]"
                  value={selectedCertKey}
                  onChange={(e) => setSelectedCertKey(e.target.value)}
                >
                  {certificateTemplates.map((tpl) => (
                    <option key={tpl.template_key} value={tpl.template_key}>
                      {tpl.name}
                    </option>
                  ))}
                </SearchableSelect>
              </label>
            </div>

            <div
              className="rounded-xl border border-default-200 bg-default-50 p-4 overflow-x-auto"
              dangerouslySetInnerHTML={{ __html: renderedCertificateHtml }}
            />

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => printDocumentHtml(activeCertificateTemplate.title, renderedCertificateHtml)}
                className="btn border border-default-200 bg-white text-default-700 hover:bg-default-50"
              >
                <LuPrinter className="me-1.5 size-4" />Print
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadRenderedDocumentPdf({
                    fileName: `${activeCertificateTemplate.template_key}_${student.student_id}.pdf`,
                    instituteName: institute?.name || 'Educational Institute',
                    documentTitle: activeCertificateTemplate.title,
                    accentColor: activeCertificateTemplate.accent_color,
                    signatory: activeCertificateTemplate.signatory,
                    renderedHtml: renderedCertificateHtml,
                  })
                }
                className="btn bg-primary text-white hover:bg-primary/90"
              >
                <LuDownload className="me-1.5 size-4" />Download PDF
              </button>
            </div>
          </section>
        </div>
      )}

      {showStatusModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setShowStatusModal(false); }}>
          <form onSubmit={(e) => void handleSaveStatus(e)} className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">Manage Student Status</h2>
              <button type="button" onClick={() => setShowStatusModal(false)}><LuX className="size-4" /></button>
            </div>
            <label className="block text-sm font-medium">Status
              <SearchableSelect className="form-input mt-1 w-full" value={statusChoice} onChange={(e) => setStatusChoice(e.target.value as typeof statusChoice)}>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                <option value="completed">Completed / Alumni</option>
                <option value="discontinued">Discontinued</option>
              </SearchableSelect>
            </label>
            <label className="block text-sm font-medium">Reason / Notes
              <textarea rows={3} maxLength={500} className="form-input mt-1 w-full" value={statusReason} onChange={(e) => setStatusReason(e.target.value)} placeholder="Optional status change remarks..." />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowStatusModal(false)} className="btn border border-default-200">Cancel</button>
              <button type="submit" disabled={isSavingStatus} className="btn bg-primary text-white">{isSavingStatus ? 'Saving...' : 'Save Status'}</button>
            </div>
          </form>
        </div>
      )}

      {showEditProfile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setShowEditProfile(false); }}>
          <form onSubmit={(e) => void handleSaveEditProfile(e)} className="w-full max-w-xl rounded-xl bg-white p-5 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-default-200 pb-2">
              <h2 className="text-lg font-semibold">Edit Student Profile</h2>
              <button type="button" onClick={() => setShowEditProfile(false)}><LuX className="size-4" /></button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 text-sm">
              <label className="font-medium">Full Name<input className="form-input mt-1 w-full" required minLength={2} maxLength={150} value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} /></label>
              <label className="font-medium">Phone<input className="form-input mt-1 w-full" type="tel" inputMode="numeric" pattern="[0-9]{10}" maxLength={10} required value={editForm.phone} onChange={(e) => setEditForm({ ...editForm, phone: e.target.value.replace(/\D/g, '').slice(0, 10) })} /></label>
              <label className="font-medium">Email<input type="email" maxLength={150} className="form-input mt-1 w-full" value={editForm.email} onChange={(e) => setEditForm({ ...editForm, email: e.target.value })} /></label>
              <label className="font-medium">Roll Number<input maxLength={50} className="form-input mt-1 w-full" value={editForm.roll_number} onChange={(e) => setEditForm({ ...editForm, roll_number: e.target.value })} /></label>
              <label className="font-medium">Academic Year<input maxLength={30} className="form-input mt-1 w-full" value={editForm.academic_year} onChange={(e) => setEditForm({ ...editForm, academic_year: e.target.value })} /></label>
              <label className="font-medium">Blood Group<input maxLength={20} className="form-input mt-1 w-full" value={editForm.blood_group} onChange={(e) => setEditForm({ ...editForm, blood_group: e.target.value })} /></label>
              <label className="font-medium">Guardian Name<input maxLength={150} className="form-input mt-1 w-full" value={editForm.guardian_name} onChange={(e) => setEditForm({ ...editForm, guardian_name: e.target.value })} /></label>
              <label className="font-medium">Guardian Phone<input type="tel" inputMode="numeric" pattern="[0-9]{10}" maxLength={10} className="form-input mt-1 w-full" value={editForm.guardian_phone} onChange={(e) => setEditForm({ ...editForm, guardian_phone: e.target.value.replace(/\D/g, '').slice(0, 10) })} /></label>
              <label className="font-medium sm:col-span-2">Address<input maxLength={500} className="form-input mt-1 w-full" value={editForm.address} onChange={(e) => setEditForm({ ...editForm, address: e.target.value })} /></label>
              <label className="font-medium">City<input maxLength={100} className="form-input mt-1 w-full" value={editForm.city} onChange={(e) => setEditForm({ ...editForm, city: e.target.value })} /></label>
              <label className="font-medium">State<input maxLength={100} className="form-input mt-1 w-full" value={editForm.state} onChange={(e) => setEditForm({ ...editForm, state: e.target.value })} /></label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowEditProfile(false)} className="btn border border-default-200">Cancel</button>
              <button type="submit" disabled={isSavingProfile} className="btn bg-primary text-white">{isSavingProfile ? 'Saving...' : 'Save Changes'}</button>
            </div>
          </form>
        </div>
      )}

      {showFeePayModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setShowFeePayModal(false); }}>
          <form onSubmit={(e) => void handleSaveFeePayment(e)} className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">Record Fee Payment</h2>
              <button type="button" onClick={() => setShowFeePayModal(false)}><LuX className="size-4" /></button>
            </div>
            {feeSummaries.length > 1 && (
              <label className="block text-sm font-medium">Target Course Enrollment
                <SearchableSelect
                  className="form-input mt-1 w-full"
                  value={feePayForm.application_id}
                  onChange={(e) => {
                    const nextAppId = e.target.value;
                    const s = feeSummaries.find((item) => item.application_id === nextAppId);
                    setFeePayForm({
                      ...feePayForm,
                      application_id: nextAppId,
                      fee_component_id: '',
                      amount: s && s.balance_due > 0 ? String(Math.round(s.balance_due)) : feePayForm.amount,
                    });
                  }}
                >
                  {feeSummaries.map((s) => (
                    <option key={s.application_id} value={s.application_id} disabled={Number(s.balance_due) <= 0.005}>
                      {s.course_name || 'Course'} ({Number(s.balance_due) <= 0.005 ? 'Paid in Full' : `Due: ${moneyLabel(s.balance_due)}`})
                    </option>
                  ))}
                </SearchableSelect>
              </label>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm font-medium">Payment Type
                <SearchableSelect
                  className="form-input mt-1 w-full"
                  value={feePayForm.payment_category}
                  onChange={(e) => setFeePayForm({ ...feePayForm, payment_category: e.target.value as 'fee' | 'advance' })}
                >
                  <option value="fee">Regular Fee</option>
                  <option value="advance">Advance Payment</option>
                </SearchableSelect>
              </label>
              <label className="block text-sm font-medium">Payment Date
                <input
                  type="date"
                  className="form-input mt-1 w-full"
                  value={feePayForm.paid_at}
                  onChange={(e) => setFeePayForm({ ...feePayForm, paid_at: e.target.value })}
                />
              </label>
            </div>
            {fee_components.length > 0 && (
              <label className="block text-sm font-medium">Fee Component
                <SearchableSelect
                  className="form-input mt-1 w-full"
                  value={feePayForm.fee_component_id}
                  onChange={(e) => {
                    const compId = e.target.value;
                    const comp = fee_components.find((fc) => fc.id === compId);
                    const matchedApp = comp?.course_id
                      ? feeSummaries.find((s) => s.course_id === comp.course_id)?.application_id
                      : undefined;
                    setFeePayForm({
                      ...feePayForm,
                      fee_component_id: compId,
                      application_id: matchedApp || feePayForm.application_id,
                    });
                  }}
                >
                  <option value="">General Tuition / Balance</option>
                  {fee_components.map((fc) => (
                    <option key={fc.id} value={fc.id}>
                      {fc.course_name ? `${fc.course_name} — ` : ''}{fc.name}
                    </option>
                  ))}
                </SearchableSelect>
              </label>
            )}
            <label className="block text-sm font-medium">Amount (INR) *
              <input type="number" min="1" max="100000000" step="0.01" required className="form-input mt-1 w-full" value={feePayForm.amount} onChange={(e) => setFeePayForm({ ...feePayForm, amount: e.target.value })} />
            </label>
            <label className="block text-sm font-medium">Payment Method
              <SearchableSelect className="form-input mt-1 w-full" value={feePayForm.method} onChange={(e) => setFeePayForm({ ...feePayForm, method: e.target.value })}>
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="card">Card</option>
                <option value="bank_transfer">Bank Transfer (NEFT / IMPS)</option>
                <option value="cheque">Cheque</option>
              </SearchableSelect>
            </label>
            <label className="block text-sm font-medium">Receipt / Transaction Reference
              <input maxLength={150} className="form-input mt-1 w-full" value={feePayForm.reference} onChange={(e) => setFeePayForm({ ...feePayForm, reference: e.target.value })} placeholder="Optional UTR, cheque, or counter ref" />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowFeePayModal(false)} className="btn border border-default-200">Cancel</button>
              <button
                type="submit"
                disabled={
                  isSavingFeePay ||
                  (() => {
                    const activeSum = feeSummaries.find((s) => s.application_id === feePayForm.application_id);
                    const dueVal = activeSum ? Number(activeSum.balance_due) : balanceDue;
                    return dueVal <= 0.005;
                  })()
                }
                className="btn bg-emerald-600 text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isSavingFeePay ? 'Recording...' : 'Save Payment'}
              </button>
            </div>
          </form>
        </div>
      )}

      {showAdjModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setShowAdjModal(false); }}>
          <form onSubmit={(e) => void handleSaveAdjustment(e)} className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">Apply Discount</h2>
              <button type="button" onClick={() => setShowAdjModal(false)}><LuX className="size-4" /></button>
            </div>
            {feeSummaries.length > 1 && (
              <label className="block text-sm font-medium">Target Course
                <SearchableSelect className="form-input mt-1 w-full" value={adjForm.application_id} onChange={(e) => setAdjForm({ ...adjForm, application_id: e.target.value })}>
                  {feeSummaries.map((s) => (
                    <option key={s.application_id} value={s.application_id}>{s.course_name || 'Course'}</option>
                  ))}
                </SearchableSelect>
              </label>
            )}
            <label className="block text-sm font-medium">Type
              <SearchableSelect className="form-input mt-1 w-full" value={adjForm.adjustment_type} onChange={(e) => setAdjForm({ ...adjForm, adjustment_type: e.target.value as 'discount' })}>
                <option value="discount">Discount</option>
              </SearchableSelect>
            </label>
            <label className="block text-sm font-medium">Title *
              <input required className="form-input mt-1 w-full" placeholder="e.g. Early Bird Discount / Merit Discount" value={adjForm.title} onChange={(e) => setAdjForm({ ...adjForm, title: e.target.value })} />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm font-medium">Calculation
                <SearchableSelect className="form-input mt-1 w-full" value={adjForm.calculation_mode} onChange={(e) => setAdjForm({ ...adjForm, calculation_mode: e.target.value as 'fixed' | 'percentage' })}>
                  <option value="fixed">Fixed Amount (₹)</option>
                  <option value="percentage">Percentage (% of Base Fee)</option>
                </SearchableSelect>
              </label>
              {adjForm.calculation_mode === 'percentage' ? (
                <label className="block text-sm font-medium">Percentage (%) *
                  <input type="number" min="0.1" max="100" step="0.1" required className="form-input mt-1 w-full" value={adjForm.percentage_value} onChange={(e) => setAdjForm({ ...adjForm, percentage_value: e.target.value })} />
                </label>
              ) : (
                <label className="block text-sm font-medium">Amount (INR) *
                  <input type="number" min="1" step="0.01" required className="form-input mt-1 w-full" value={adjForm.amount} onChange={(e) => setAdjForm({ ...adjForm, amount: e.target.value })} />
                </label>
              )}
            </div>
            <label className="block text-sm font-medium">Reason / Remarks
              <input className="form-input mt-1 w-full" placeholder="Optional note" value={adjForm.reason} onChange={(e) => setAdjForm({ ...adjForm, reason: e.target.value })} />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowAdjModal(false)} className="btn border border-default-200">Cancel</button>
              <button type="submit" disabled={isSavingAdj} className="btn bg-primary text-white">{isSavingAdj ? 'Applying...' : 'Apply Adjustment'}</button>
            </div>
          </form>
        </div>
      )}

      {showPlanModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setShowPlanModal(false); }}>
          <form onSubmit={(e) => void handleSaveFeePlan(e)} className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">Configure Installment Schedule</h2>
              <button type="button" onClick={() => setShowPlanModal(false)}><LuX className="size-4" /></button>
            </div>
            {feeSummaries.length > 1 && (
              <label className="block text-sm font-medium">Course Enrollment
                <SearchableSelect className="form-input mt-1 w-full" value={planForm.application_id} onChange={(e) => setPlanForm({ ...planForm, application_id: e.target.value })}>
                  {feeSummaries.map((s) => (
                    <option key={s.application_id} value={s.application_id}>{s.course_name || 'Course'}</option>
                  ))}
                </SearchableSelect>
              </label>
            )}
            <label className="block text-sm font-medium">Payment Frequency
              <SearchableSelect className="form-input mt-1 w-full" value={planForm.cadence} onChange={(e) => setPlanForm({ ...planForm, cadence: e.target.value as any })}>
                <option value="one_time">One-Time (Full Payment)</option>
                <option value="monthly">Monthly Installments</option>
                <option value="quarterly">Quarterly Installments (Every 3 Months)</option>
                <option value="half_yearly">Half-Yearly Installments (Every 6 Months)</option>
              </SearchableSelect>
            </label>
            {planForm.cadence !== 'one_time' && (
              <label className="block text-sm font-medium">Number of Installments
                <input type="number" min="2" max="24" required className="form-input mt-1 w-full" value={planForm.installment_count} onChange={(e) => setPlanForm({ ...planForm, installment_count: e.target.value })} />
              </label>
            )}
            <label className="block text-sm font-medium">First Due Date
              <input type="date" required className="form-input mt-1 w-full" value={planForm.first_due_date} onChange={(e) => setPlanForm({ ...planForm, first_due_date: e.target.value })} />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowPlanModal(false)} className="btn border border-default-200">Cancel</button>
              <button type="submit" disabled={isSavingPlan} className="btn bg-primary text-white">{isSavingPlan ? 'Saving...' : 'Save Schedule'}</button>
            </div>
          </form>
        </div>
      )}

      {cancelPayTargetId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setCancelPayTargetId(null); }}>
          <form onSubmit={(e) => void handleCancelFeePayment(e)} className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-rose-700">Void / Cancel Payment</h2>
              <button type="button" onClick={() => setCancelPayTargetId(null)}><LuX className="size-4" /></button>
            </div>
            <p className="text-xs text-default-600">
              Voiding excludes this payment from paid totals and immediately recalculates installment status &amp; balance due.
            </p>
            <label className="block text-sm font-medium">Reason for Cancellation *
              <textarea required minLength={3} rows={3} className="form-input mt-1 w-full" placeholder="e.g. Duplicate entry / Cheque bounced" value={cancelPayReason} onChange={(e) => setCancelPayReason(e.target.value)} />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCancelPayTargetId(null)} className="btn border border-default-200">Keep Payment</button>
              <button type="submit" disabled={isCancellingPay} className="btn bg-rose-600 text-white">{isCancellingPay ? 'Cancelling...' : 'Confirm Void Payment'}</button>
            </div>
          </form>
        </div>
      )}

      {subjectTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setSubjectTarget(null); }}>
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-semibold">Customize Subjects ({subjectTarget.course_name})</h2>
                <p className="text-[13px] text-default-500">All course subjects are enabled by default; add or remove subjects as needed.</p>
              </div>
              <button type="button" onClick={() => setSubjectTarget(null)}><LuX className="size-4" /></button>
            </div>
            <div className="flex items-center justify-end gap-3 text-xs">
              <button
                type="button"
                onClick={() => setSelectedSubjectIds(subjectTarget.available_subjects.map((s) => s.id))}
                className="font-medium text-primary hover:underline"
              >
                Select All
              </button>
              <button
                type="button"
                onClick={() => setSelectedSubjectIds([])}
                className="font-medium text-default-500 hover:underline"
              >
                Clear
              </button>
            </div>
            <div className="max-h-64 space-y-2 overflow-y-auto">
              {subjectTarget.available_subjects.map((sub) => {
                const checked = selectedSubjectIds.includes(sub.id);
                return (
                  <label key={sub.id} className="flex items-center justify-between rounded-lg border border-default-200 px-3 py-2 text-sm cursor-pointer">
                    <span>
                      <b>{sub.name}</b> <span className="text-[13px] text-default-500">({sub.code})</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        setSelectedSubjectIds((cur) =>
                          e.target.checked ? [...cur, sub.id] : cur.filter((id) => id !== sub.id),
                        );
                      }}
                    />
                  </label>
                );
              })}
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setSubjectTarget(null)} className="btn border border-default-200">Cancel</button>
              <button type="button" disabled={isSavingSubjects} onClick={() => void handleSaveSubjects()} className="btn bg-primary text-white">
                {isSavingSubjects ? 'Saving...' : 'Save Subjects'}
              </button>
            </div>
          </div>
        </div>
      )}

      {transferEnrollment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setTransferEnrollment(null); }}>
          <form onSubmit={(e) => void handleBatchTransfer(e)} className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">
                {transferEnrollment.batch_id ? 'Transfer Student Between Batches' : 'Allocate Batch to Student'}
              </h2>
              <button type="button" onClick={() => setTransferEnrollment(null)}><LuX className="size-4" /></button>
            </div>
            <p className="text-xs text-default-600">
              Current batch: <b>{transferEnrollment.batch_name || 'Unassigned'}</b> ({transferEnrollment.course_name})
            </p>
            {transferBatches.length === 0 ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 space-y-2">
                <p>No other open batches exist for <strong>{transferEnrollment.course_name}</strong> yet.</p>
                <Link
                  to="/academics/batches/create"
                  className="inline-flex items-center font-semibold text-default-800 hover:underline"
                >
                  + Create New Batch
                </Link>
              </div>
            ) : (
              <label className="block text-sm font-medium">Target Batch *
                <SearchableSelect required className="form-input mt-1 w-full" value={targetBatchId} onChange={(e) => setTargetBatchId(e.target.value)}>
                  <option value="">Select destination batch</option>
                  {transferBatches.map((b) => (
                    <option key={b.id} value={b.id} disabled={b.capacity > 0 && b.available_seats <= 0}>
                      {b.name} ({b.code}){b.branch_name ? ` · ${b.branch_name}` : ''} — {b.available_seats > 0 ? `${b.available_seats} seats free` : 'Full'}
                    </option>
                  ))}
                </SearchableSelect>
              </label>
            )}
            <label className="block text-sm font-medium">Reason *
              <textarea required maxLength={500} rows={3} className="form-input mt-1 w-full" value={transferReason} onChange={(e) => setTransferReason(e.target.value)} />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setTransferEnrollment(null)} className="btn border border-default-200">Cancel</button>
              <button type="submit" disabled={isTransferring || !targetBatchId} className="btn bg-amber-600 text-white">{isTransferring ? 'Saving...' : 'Confirm'}</button>
            </div>
          </form>
        </div>
      )}

    </>
  );
};

export default StudentDetailsPage;
