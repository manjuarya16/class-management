import { useEffect, useRef, useState } from 'react';
import SearchableSelect from '@/components/SearchableSelect';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { jsPDF } from 'jspdf';
import { QRCodeSVG } from 'qrcode.react';
import {
  LuArrowLeft,
  LuBookOpen,
  LuCalendarDays,
  LuCheck,

  LuClipboardCheck,
  LuCircleCheck,
  LuClock3,
  LuCreditCard,
  LuFileText,
  LuHistory,
  LuMail,
  LuMapPin,
  LuPrinter,
  LuQrCode,
  LuRefreshCw,
  LuUserRound,
  LuX,
} from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import { usePermissions } from '@/utils/permissions';
import { showConfirm, showError, showSuccess, showWarning } from '@/utils/swal';
import { getAdmissionPayments, getAdmissionPaymentProof, reviewAdmissionPaymentProof, getAdmissionFees, getAdmissionApplication, getAdmissionWorkflowSummary, getAdmissionRefunds, createAdmissionRefund, createAdminAdmissionPaymentOrder, cancelAdmissionApplication, resendAdmissionEmail, updateAdmissionStatus, recordAdmissionPayment, updateAdmissionEligibility, getFullPhotoUrl } from '@/store/admissionStore';
import type { AdmissionFeeComponent, AdmissionApplicationDetails, AdmissionWorkflowStatus, AdmissionWorkflowSummary, AdmissionPayment, AdmissionPaymentProof, AdmissionRefund, AdmissionRefundsSummary } from '@/interfaces/admissionInterface';
import type { PaymentGatewayConfig } from '@/interfaces/settingsInterface';
import { useSettingsStore } from '@/store';

const getPaymentGatewayConfig = () => useSettingsStore.getState().fetchPaymentGatewayConfig();
import { loadRazorpayCheckoutScript } from '@/utils/admissionFeePlans';
import { getStudentAttendanceCardQrToken } from '@/services/attendanceService';
import type {
  AdmissionProfileSection as ProfileSection,
  AdmissionReviewSelection as ReviewSelection,
  AdmissionTabLabel as TabLabel,
} from '@/interfaces/admissionInterface';
import type { AdmissionStatus } from './admissionData';
import { DocumentVerificationModal } from './components/AdmissionDetails';
import {
  getSystemSettings,
  type InstituteSystemSettingsPayload,
} from '@/services/systemSettingsService';
import {
  downloadRenderedDocumentPdf,
  findConfiguredTemplate,
  renderDocumentHtmlTemplate,
} from '@/utils/documentTemplateRenderer';

const statusClass: Record<AdmissionStatus, string> = {
  'Application Submitted': 'bg-sky-100 text-sky-700',
  'Under Review': 'bg-violet-100 text-violet-700',
  'Documents Verification': 'bg-amber-100 text-amber-700',
  Approved: 'bg-emerald-100 text-emerald-700',
  Rejected: 'bg-rose-100 text-rose-700',
  'Admission Confirmed': 'bg-purple-100 text-purple-700',
  Pending: 'bg-amber-100 text-amber-700',
  'Under Verification': 'bg-amber-100 text-amber-700',
  'Information Requested': 'bg-orange-100 text-orange-700',
  'Pending Approval': 'bg-indigo-100 text-indigo-700',
  'Registration Pending': 'bg-violet-100 text-violet-700',
  'Allocation Pending': 'bg-blue-100 text-blue-700',
  'Admission Completed': 'bg-purple-100 text-purple-700',
  Waitlisted: 'bg-sky-100 text-sky-700',
  'Fee Pending': 'bg-orange-100 text-orange-700',
  Interview: 'bg-indigo-100 text-indigo-700',
  Draft: 'bg-default-100 text-default-600',
  'Documents Pending': 'bg-amber-100 text-amber-700',
  Shortlisted: 'bg-indigo-100 text-indigo-700',
  'Fee Paid': 'bg-cyan-100 text-cyan-700',
  Admitted: 'bg-purple-100 text-purple-700',
  Withdrawn: 'bg-default-100 text-default-600',
};

const tabs = [
  { label: 'Application Details', icon: LuBookOpen },
  { label: 'Documents', icon: LuFileText },
  { label: 'Eligibility', icon: LuCircleCheck },
  { label: 'Fees & Payments', icon: LuCreditCard },
  { label: 'Allocation', icon: LuMapPin },
  { label: 'Status / Review', icon: LuClipboardCheck },
  { label: 'Activity History', icon: LuHistory },
] as const;

const statusLabels: Record<string, string> = {
  draft: 'Application Submitted',
  submitted: 'Application Submitted',
  under_review: 'Under Review',
  documents_pending: 'Under Review',
  under_verification: 'Under Review',
  information_requested: 'Under Review',
  pending_approval: 'Under Review',
  fee_pending: 'Approved',
  registration_pending: 'Approved',
  allocation_pending: 'Approved',
  admission_completed: 'Approved',
  shortlisted: 'Under Review',
  approved: 'Approved',
  rejected: 'Rejected',
  fee_paid: 'Approved',
  admitted: 'Approved',
  withdrawn: 'Withdrawn',
};

const workflowStatuses: Array<{ value: AdmissionWorkflowStatus; label: string }> = [
  { value: 'submitted', label: 'Application Submitted' },
  { value: 'under_review', label: 'Under Review' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'withdrawn', label: 'Withdrawn' },
];

const paymentStatusBadgeMeta: Record<'pending' | 'partial' | 'paid' | 'refunded', { label: string; cls: string }> = {
  pending: { label: 'Pending', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  partial: { label: 'Partially Paid', cls: 'bg-sky-50 text-sky-700 border-sky-200' },
  paid: { label: 'Paid', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  refunded: { label: 'Refunded', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
};

const isWorkflowTransitionAllowed = (
  currentStatus: string,
  targetStatus: string,
  paymentStatus: 'pending' | 'partial' | 'paid' | 'refunded',
): boolean => {
  const from = currentStatus.toLowerCase();
  const to = targetStatus.toLowerCase();
  if (from === to) return true;
  if (from === 'rejected' || from === 'withdrawn') return false;
  if (from === 'submitted') return ['under_review', 'approved', 'rejected', 'withdrawn'].includes(to);
  if (from === 'under_review' || from === 'documents_pending') return ['approved', 'rejected', 'withdrawn'].includes(to);
  if (from === 'approved' || from === 'fee_paid') {
    if (to === 'admitted') return paymentStatus === 'paid';
    return ['under_review', 'rejected', 'withdrawn'].includes(to);
  }
  if (from === 'admitted') return ['approved', 'rejected', 'withdrawn'].includes(to);
  return false;
};

const dateLabel = (value: string): string => {
  if (!value) return 'Not provided';
  const parsed = new Date(`${value.slice(0, 10)}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(parsed);
};

const moneyLabel = (amount: number): string =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(amount);

const answerText = (
  application: AdmissionApplicationDetails,
  key: string,
  fallback = 'Not provided',
): string => {
  const camelKey = key.replace(/_([a-z])/g, (_, g) => g.toUpperCase());
  const value =
    (application as any)[camelKey] ??
    (application as any)[key] ??
    (application.answers as any)?.[key] ??
    (application.answers as any)?.[camelKey];
  return typeof value === 'string' && value.trim() ? value : fallback;
};

const printableValue = (value: unknown): string => {
  if (value === null || value === undefined || value === '' || value === '-') {
    return 'Not provided';
  }
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  if (Array.isArray(value)) return value.map(printableValue).join(', ');
  return JSON.stringify(value) ?? 'Not provided';
};

const printFieldLabel = (key: string): string =>
  key
    .replace(/[_-]+/g, ' ')
    .replace(/\b[a-z]/g, character => character.toUpperCase());

const downloadAdmissionReport = (application: AdmissionApplicationDetails): void => {
  const pdf = new jsPDF();
  const margin = 16;
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const contentWidth = pageWidth - margin * 2;
  const bottomMargin = 18;
  const lineHeight = 5;
  let y = 20;

  pdf.setProperties({
    title: `Admission Details - ${application.applicationNo}`,
    subject: `Student details for ${application.name}`,
  });
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(18);
  pdf.text('Admission Student Details', margin, y);
  y += 9;
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(10);
  pdf.text(`Generated: ${new Intl.DateTimeFormat('en-GB').format(new Date())}`, margin, y);
  y += 8;

  const addSection = (title: string, rows: Array<[string, unknown]>) => {
    if (y + 12 > pageHeight - bottomMargin) {
      pdf.addPage();
      y = margin;
    }

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(12);
    pdf.text(title, margin, y);
    y += 7;
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9);

    rows.forEach(([label, value]) => {
      const lines = pdf.splitTextToSize(`${label}: ${printableValue(value)}`, contentWidth) as string[];
      lines.forEach(line => {
        if (y + lineHeight > pageHeight - bottomMargin) {
          pdf.addPage();
          y = margin;
        }
        pdf.text(line, margin, y);
        y += lineHeight;
      });
      y += 1;
    });
    y += 4;
  };

  addSection('Application', [
    ['Application Number', application.applicationNo],
    ['Application ID', application.id],
    ['Status', application.status],
    ['Applied On', application.appliedDate],
    ['Course', application.courseName],
    ['Course Level', application.courseLevel],
    ['Class Applied', application.classApplied],
    ['Branch', application.branchName],
    ['Batch', application.batchName],
  ]);
  addSection('Student', [
    ['Full Name', application.name],
    ['Gender', application.gender],
    ['Date of Birth', dateLabel(application.dateOfBirthInput)],
    ['Phone', application.studentPhone],
    ['Email', application.studentEmail],
  ]);
  addSection('Parent / Guardian', [
    ['Name', application.parent],
    ['Phone', application.parentPhone],
    ['Email', application.guardianEmail],
  ]);

  const excludedAnswerKeys = new Set([
    'student_name',
    'student_phone',
    'student_email',
    'gender',
    'date_of_birth',
    'guardian_name',
    'guardian_phone',
    'guardian_email',
  ]);
  const answerRows = Object.entries(application.answers)
    .filter(([key]) => !excludedAnswerKeys.has(key))
    .map(([key, value]) => [printFieldLabel(key), value] as [string, unknown]);
  if (answerRows.length > 0) addSection('Additional Application Details', answerRows);
  if (application.adminRemarks) {
    addSection('Administrative Notes', [['Notes', application.adminRemarks]]);
  }

  const pageCount = pdf.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    pdf.setPage(page);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.text(
      `Page ${page} of ${pageCount}`,
      pageWidth - margin,
      pageHeight - 8,
      { align: 'right' },
    );
  }

  const safeApplicationNo = application.applicationNo.replace(/[^a-z0-9._-]/gi, '_');
  pdf.save(`${safeApplicationNo || application.id}_student_details.pdf`);
};

const EMPTY_PLACEHOLDERS = new Set(['', 'not provided', 'not scheduled', 'not assigned', '-']);

const isFilledDisplayValue = (value: string): boolean =>
  !EMPTY_PLACEHOLDERS.has(value.trim().toLowerCase());

const InfoList = ({ rows }: { rows: Array<[string, string]> }) => (
  <dl className="grid grid-cols-1 gap-x-6 gap-y-3.5 sm:grid-cols-2">
    {rows.map(([label, value]) => {
      const filled = isFilledDisplayValue(value);
      const isWide =
        label === 'Address' ||
        label === 'Previous School' ||
        label === 'School Address' ||
        label === 'Additional Notes' ||
        label === 'Admin Notes' ||
        label === 'Applicant Remarks';
      return (
        <div
          key={label}
          className={`min-w-0 rounded-lg border border-default-100 bg-default-50/40 px-3 py-2 ${
            isWide ? 'sm:col-span-2' : ''
          }`}
        >
          <dt className="text-[11px] font-semibold uppercase tracking-wide text-default-400">
            {label}
          </dt>
          <dd
            className={`mt-0.5 break-words text-sm ${
              filled ? 'font-medium text-default-800' : 'italic text-default-400'
            }`}
          >
            {filled ? value : '—'}
          </dd>
        </div>
      );
    })}
  </dl>
);

const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map(part => part[0]?.toUpperCase() ?? '')
    .join('') || '?';

const Index = () => {
  const { applicationId } = useParams<{ applicationId: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const conversionToastShown = useRef(false);
  const conversionNotice = (
    location.state as { enquiryConversion?: { emailSent: boolean; emailDeferred?: boolean } } | null
  )?.enquiryConversion;
  const [application, setApplication] = useState<AdmissionApplicationDetails | null>(null);
  const [attendanceQrToken, setAttendanceQrToken] = useState('');
  const [attendanceQrLoading, setAttendanceQrLoading] = useState(false);
  const [attendanceQrError, setAttendanceQrError] = useState('');
  const [attendanceQrRetry, setAttendanceQrRetry] = useState(0);
  const [activeTab, setActiveTab] = useState<TabLabel>('Application Details');
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [selectedWorkflowStatus, setSelectedWorkflowStatus] = useState<ReviewSelection>('submitted');
  const [adminNotes, setAdminNotes] = useState('');
  const [isSavingWorkflow, setIsSavingWorkflow] = useState(false);
  const [workflowMessage, setWorkflowMessage] = useState('');
  const [feeComponents, setFeeComponents] = useState<AdmissionFeeComponent[]>([]);
  const [systemSettings, setSystemSettings] = useState<InstituteSystemSettingsPayload['settings'] | null>(null);
  const [isLoadingFees, setIsLoadingFees] = useState(false);
  const [feesError, setFeesError] = useState('');
  const [feePayments, setFeePayments] = useState<AdmissionPayment[]>([]);
  const [openingProofId, setOpeningProofId] = useState('');
  const [proofPaymentTarget, setProofPaymentTarget] = useState<AdmissionPayment | null>(null);
  const [proofData, setProofData] = useState<AdmissionPaymentProof | null>(null);
  const [proofReviewNote, setProofReviewNote] = useState('');
  const [proofReviewError, setProofReviewError] = useState('');
  const [isProofReviewing, setIsProofReviewing] = useState(false);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isSavingPayment, setIsSavingPayment] = useState(false);
  const [paymentError, setPaymentError] = useState('');
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [paymentCollectionMode, setPaymentCollectionMode] = useState<'razorpay' | 'offline_now' | 'pay_later'>('offline_now');
  const [paymentGateway, setPaymentGateway] = useState<PaymentGatewayConfig | null>(null);
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentFeeComponentId, setPaymentFeeComponentId] = useState('');
  const [paymentIdempotencyKey, setPaymentIdempotencyKey] = useState('');
  const paymentAttemptRef = useRef<{ fingerprint: string; key: string } | null>(null);
  const [workflowSummary, setWorkflowSummary] = useState<AdmissionWorkflowSummary | null>(null);
  const [refunds, setRefunds] = useState<AdmissionRefund[]>([]);
  const [refundSummary, setRefundSummary] = useState<AdmissionRefundsSummary | null>(null);
  const [isCancelModalOpen, setIsCancelModalOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState<'document_verification_failed' | 'student_withdrawal' | 'admission_cancelled' | 'other'>('student_withdrawal');
  const [cancelNotes, setCancelNotes] = useState('');
  const [cancelTargetStatus, setCancelTargetStatus] = useState<'withdrawn' | 'rejected'>('withdrawn');
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancelError, setCancelError] = useState('');
  const [refundPaymentTarget, setRefundPaymentTarget] = useState<AdmissionPayment | null>(null);
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState<'document_verification_failed' | 'student_withdrawal' | 'admission_cancelled' | 'duplicate_payment' | 'other'>('student_withdrawal');
  const [refundMode, setRefundMode] = useState<'razorpay' | 'bank_transfer' | 'upi' | 'cash' | 'cheque' | 'other'>('razorpay');
  const [refundReference, setRefundReference] = useState('');
  const [refundNotes, setRefundNotes] = useState('');
  const [isSavingRefund, setIsSavingRefund] = useState(false);
  const [refundError, setRefundError] = useState('');

  useEffect(() => {
    const studentId = application?.studentId;
    setAttendanceQrToken('');
    setAttendanceQrError('');
    if (!studentId) {
      setAttendanceQrLoading(false);
      return;
    }

    let active = true;
    setAttendanceQrLoading(true);
    getStudentAttendanceCardQrToken(studentId)
      .then(({ token }) => {
        if (active) setAttendanceQrToken(token);
      })
      .catch((error: unknown) => {
        if (active) {
          setAttendanceQrError(
            error instanceof Error ? error.message : 'Unable to load the student attendance QR code.',
          );
        }
      })
      .finally(() => {
        if (active) setAttendanceQrLoading(false);
      });

    return () => {
      active = false;
    };
  }, [application?.studentId, attendanceQrRetry]);

  useEffect(() => {
    if (!conversionNotice || conversionToastShown.current) return;
    conversionToastShown.current = true;
    if (conversionNotice.emailSent) {
      void showSuccess('Admission created', 'Student login details were sent by email.');
    } else if (conversionNotice.emailDeferred) {
      void showSuccess(
        'Admission created',
        'Enquiry converted. Student login email will be sent once a batch is assigned.',
      );
    } else {
      void showWarning('Admission created', 'Login email was not sent. Check SMTP settings.');
    }
    navigate(`${location.pathname}${location.search}${location.hash}`, {
      replace: true,
      state: null,
    });
  }, [conversionNotice, location.hash, location.pathname, location.search, navigate]);

  const { can } = usePermissions();
  const canEditAdmissions = can('admissions', 'can_edit');
  const [isResendingEmail, setIsResendingEmail] = useState(false);

  useEffect(() => {
    if (!applicationId) {
      setIsLoading(false);
      setErrorMessage('An application ID is required.');
      return;
    }

    let active = true;
    setApplication(null);
    setIsLoading(true);
    setErrorMessage('');
    getAdmissionApplication(applicationId)
      .then(record => {
        if (active) {
          setApplication(record);
          const answers = record.answers;
          const decision = answers.eligibility_status;
          setSelectedWorkflowStatus(
            decision === 'eligible' || decision === 'not_eligible'
              ? decision
              : record.rawStatus === 'admitted'
                ? 'approved'
                : workflowStatuses.some(item => item.value === record.rawStatus)
                  ? record.rawStatus as AdmissionWorkflowStatus
                  : 'submitted',
          );
          setAdminNotes(record.adminRemarks);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setErrorMessage(
            error instanceof Error ? error.message : 'Unable to retrieve admission application',
          );
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [applicationId]);

  useEffect(() => {
    if (activeTab !== 'Fees & Payments' || !application) return;
    let active = true;
    setIsLoadingFees(true);
    setFeesError('');
    Promise.all([
      getAdmissionFees(application.id),
      getAdmissionPayments(application.id),
      getAdmissionRefunds(application.id),
      getSystemSettings().catch(() => null),
      getPaymentGatewayConfig().catch(() => null),
    ])
      .then(([components, payments, refundData, sysPayload, gwConfig]) => {
        if (active) {
          setFeeComponents(components);
          setFeePayments(payments);
          setRefunds(refundData.refunds);
          setRefundSummary(refundData.summary);
          setSystemSettings(sysPayload?.settings || null);
          setPaymentGateway(gwConfig);
          if (gwConfig?.is_active) {
            setPaymentCollectionMode('razorpay');
          }
        }
      })
      .catch((error: unknown) => {
        if (active) setFeesError(error instanceof Error ? error.message : 'Unable to retrieve course fees.');
      })
      .finally(() => {
        if (active) setIsLoadingFees(false);
      });
    return () => { active = false; };
  }, [activeTab, application]);

  useEffect(() => {
    if (!application) return;
    let active = true;
    getAdmissionWorkflowSummary(application.id)
      .then(summary => { if (active) setWorkflowSummary(summary); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [application]);

  if (isLoading) {
    return <div className="card p-6 text-sm text-default-600">Loading admission details...</div>;
  }

  if (errorMessage || !application) {
    return (
      <div className="card space-y-4 p-6">
        <p role="alert" className="text-sm text-red-600">
          {errorMessage || 'Admission application not found.'}
        </p>
        <Link to="/students/admission" className="btn border border-default-200 bg-white text-default-700">
          <LuArrowLeft className="me-1.5 size-4" />
          Back to Admissions
        </Link>
      </div>
    );
  }

  const [firstName, ...lastNameParts] = application.name.trim().split(/\s+/);
  const lastName = lastNameParts.join(' ') || 'Not provided';
  const academicYear = answerText(application, 'academic_year');
  const parentName = application.parent === '-' ? 'Not provided' : application.parent;
  const address = [
    answerText(application, 'address', ''),
    answerText(application, 'city', ''),
    answerText(application, 'state', ''),
    answerText(application, 'pincode', ''),
  ]
    .filter(Boolean)
    .join(', ') || 'Not provided';
  const fullPhone = application.parentPhone === '-' ? '' : application.parentPhone;
  const guardianEmail = application.guardianEmail;

  const profileRows: Record<ProfileSection, Array<[string, string]>> = {
    Personal: [
      ['First Name', firstName || 'Not provided'],
      ['Last Name', lastName],
      ['Gender', application.gender || 'Not provided'],
      ['Date of Birth', dateLabel(application.dateOfBirthInput)],
      ['Blood Group', answerText(application, 'blood_group')],
      ['Religion', answerText(application, 'religion')],
      ['Category', answerText(application, 'category')],
      ['Caste', answerText(application, 'caste')],
      ['Mother Tongue', answerText(application, 'mother_tongue')],
      ['Languages Known', answerText(application, 'languages_known')],
      ['Student Phone', application.studentPhone || 'Not provided'],
      ['Student Email', application.studentEmail || 'Not provided'],
      ['Address', address],
    ],
    Academic: [
      ['Class Applied', application.classApplied],
      ['Course', application.courseName || 'Not provided'],
      ['Branch', application.branchName || 'Not provided'],
      ['Batch', application.batchName || 'Not provided'],
      ['Academic Year', academicYear],
      ['Roll Number', answerText(application, 'roll_number')],
      ['Admission Date', dateLabel(answerText(application, 'admission_date', ''))],
      ['Applied On', application.appliedDate],
      ['Admission Type', answerText(application, 'admission_type')],
      ['Study Mode', answerText(application, 'mode')],
    ],
    Medical: [
      ['Blood Group', answerText(application, 'blood_group')],
      ['Allergies', answerText(application, 'allergies')],
      ['Medications', answerText(application, 'medications')],
      ['Medical Condition', answerText(application, 'medical_condition')],
      ['Additional Notes', answerText(application, 'additional_medical_notes')],
    ],
    Guardian: [
      ['Name', parentName],
      ['Relationship', answerText(application, 'relationship', 'Parent / Guardian')],
      ['Phone', fullPhone || 'Not provided'],
      ['Email', guardianEmail || 'Not provided'],
      ['Occupation', answerText(application, 'guardian_occupation')],
    ],
    Emergency: [
      ['Emergency Contact', answerText(application, 'emergency_contact_name', parentName)],
      ['Phone Number', answerText(application, 'emergency_contact_phone', fullPhone || 'Not provided')],
      ['Relationship', answerText(application, 'emergency_contact_relationship')],
      ['Alternative Contact', answerText(application, 'alternative_contact')],
    ],
    Transport: [
      ['Transport Required', answerText(application, 'requires_transportation')],
      ['Route', answerText(application, 'route')],
      ['Vehicle Number', answerText(application, 'vehicle_number')],
      ['Pickup Point', answerText(application, 'pickup_point')],
    ],
    Hostel: [
      ['Hostel Required', answerText(application, 'requires_hostel')],
      ['Hostel', answerText(application, 'hostel')],
      ['Room', answerText(application, 'room_no')],
    ],
    'Previous School': [
      ['Previous School', answerText(application, 'previous_school')],
      ['Previous Class', answerText(application, 'previous_class')],
      ['Previous Marks', answerText(application, 'previous_marks')],
      ['School Address', answerText(application, 'previous_school_address')],
    ],
    Interview: [
      ['Interview Status', answerText(application, 'interview_status', 'Not scheduled')],
      ['Interview Date', dateLabel(answerText(application, 'interview_date', ''))],
      ['Assigned Staff', answerText(application, 'interview_staff', 'Not assigned')],
    ],
    Notes: [['Admin Notes', application.adminRemarks || 'No notes have been added.'], ['Applicant Remarks', answerText(application, 'remarks', 'No applicant remarks have been added.')]],
  };
  const academicRecordsList = Array.isArray(application.answers?.academic_records)
    ? (application.answers.academic_records as Array<{
        exam_passed?: string;
        institute_name?: string;
        passing_year?: string;
        grade?: string;
      }>).filter(
        row =>
          Boolean(row?.exam_passed?.trim()) ||
          Boolean(row?.institute_name?.trim()) ||
          Boolean(row?.passing_year?.trim()) ||
          Boolean(row?.grade?.trim()),
      )
    : [];
  const alwaysVisibleSections = new Set<ProfileSection>(['Personal', 'Academic', 'Guardian', 'Emergency']);
  const sectionIcons: Record<ProfileSection, typeof LuUserRound> = {
    Personal: LuUserRound,
    Academic: LuBookOpen,
    Guardian: LuUserRound,
    Medical: LuClipboardCheck,
    Emergency: LuClock3,
    'Previous School': LuBookOpen,
    Transport: LuMapPin,
    Hostel: LuMapPin,
    Interview: LuCalendarDays,
    Notes: LuFileText,
  };
  const visibleProfileSections: Array<[string, ProfileSection]> = (
    [
      ['Personal Details', 'Personal'],
      ['Academic Details', 'Academic'],
      ['Guardian Details', 'Guardian'],
      ['Emergency Contact', 'Emergency'],
      ['Medical Details', 'Medical'],
      ['Previous School', 'Previous School'],
      ['Transport', 'Transport'],
      ['Hostel', 'Hostel'],
      ['Interview', 'Interview'],
      ['Notes', 'Notes'],
    ] as Array<[string, ProfileSection]>
  ).filter(([, key]) => {
    if (alwaysVisibleSections.has(key)) return true;
    if (key === 'Notes') {
      return Boolean(application.adminRemarks?.trim()) || isFilledDisplayValue(answerText(application, 'remarks', ''));
    }
    if (key === 'Medical') {
      // Only show Medical card if any field beyond Blood Group is entered
      return profileRows.Medical.some(([lbl, val]) => lbl !== 'Blood Group' && isFilledDisplayValue(val));
    }
    return profileRows[key].some(([, val]) => isFilledDisplayValue(val));
  });

  const completenessFields = [
    application.name,
    application.gender,
    application.dateOfBirthInput,
    application.studentPhone,
    application.studentEmail,
    application.parent === '-' ? '' : application.parent,
    fullPhone,
    application.guardianEmail,
    address === 'Not provided' ? '' : address,
    application.classApplied,
  ];
  const completeness = Math.round(
    (completenessFields.filter(Boolean).length / completenessFields.length) * 100,
  );
  const saveWorkflow = async (statusToSave: ReviewSelection = selectedWorkflowStatus) => {
    if (statusToSave === 'admitted' && needsFreshFeeBeforeConfirm) {
      const msg =
        'Cannot confirm admission because previously paid fees were refunded (Net Paid: INR 0.00). Record or collect a fee payment before confirming admission.';
      setWorkflowMessage(msg);
      void showError('Fee Payment Required', msg);
      return;
    }

    const reopeningForReadmission =
      isClosedStatus && statusToSave !== 'withdrawn' && statusToSave !== 'rejected';

    if (reopeningForReadmission && needsFreshFeeBeforeConfirm) {
      const confirmed = await showConfirm(
        'Re-open refunded admission?',
        'Previously paid fees for this admission were already refunded (INR 0 net paid). You will be redirected to the admission form to update course, batch, and collect fresh fees.',
        'Continue to Admission Form',
      );
      if (!confirmed) return;
    }

    setIsSavingWorkflow(true);
    setWorkflowMessage('');
    try {
      const updated = statusToSave === 'eligible' || statusToSave === 'not_eligible'
        ? await updateAdmissionEligibility(application.id, statusToSave, adminNotes)
        : await updateAdmissionStatus(application.id, statusToSave, adminNotes);
      setApplication(updated);
      setSelectedWorkflowStatus(statusToSave);
      if (reopeningForReadmission && statusToSave === 'under_review') {
        navigate(`/students/admission/${encodeURIComponent(application.id)}/edit?readmission=1`);
        return;
      }
      const summary = await getAdmissionWorkflowSummary(application.id);
      setWorkflowSummary(summary);
      setWorkflowMessage('Application status and notes saved.');
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unable to save application updates.';
      setWorkflowMessage(msg);
      void showError('Action Blocked', msg);
    } finally {
      setIsSavingWorkflow(false);
    }
  };
  const refreshFeeAndWorkflowState = async () => {
    const [updated, summary, refundData] = await Promise.all([
      getAdmissionApplication(application.id),
      getAdmissionWorkflowSummary(application.id),
      getAdmissionRefunds(application.id),
    ]);
    setApplication(updated);
    setWorkflowSummary(summary);
    setRefunds(refundData.refunds);
    setRefundSummary(refundData.summary);
  };

  const createPaymentIdempotencyKey = () =>
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `adm-pay-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

  const openCollectPaymentModal = (suggestedAmount?: number) => {
    setPaymentError('');
    if (!paymentIdempotencyKey && !paymentAttemptRef.current) {
      setPaymentIdempotencyKey(createPaymentIdempotencyKey());
    }
    const defaultAmt =
      typeof suggestedAmount === 'number' && suggestedAmount > 0
        ? Math.min(suggestedAmount, remainingCourseFees)
        : nextPayableInstallmentRemaining > 0
          ? nextPayableInstallmentRemaining
          : remainingCourseFees;
    setPaymentAmount(defaultAmt > 0 ? String(Math.round(defaultAmt * 100) / 100) : '');
    setPaymentCollectionMode(paymentGateway?.is_active ? 'razorpay' : 'offline_now');
    setIsPaymentModalOpen(true);
  };

  const savePayment = async () => {
    if (paymentCollectionMode === 'pay_later') {
      setIsPaymentModalOpen(false);
      setPaymentError('');
      void showSuccess(
        'Deferred to Pay Later',
        `Remaining balance of ${moneyLabel(remainingCourseFees)} stays pending and can be paid anytime from here, Fees Collection, or the Student Portal.`,
      );
      return;
    }

    const numericAmt = Number(paymentAmount);
    if (remainingCourseFees <= 0.005) {
      setPaymentError('All fees for this course have already been paid in full.');
      return;
    }
    if (!Number.isFinite(numericAmt) || numericAmt <= 0) {
      setPaymentError('Enter a valid payment amount greater than zero.');
      return;
    }
    if (numericAmt > remainingCourseFees + 0.005) {
      setPaymentError(`Amount exceeds remaining balance due (${moneyLabel(remainingCourseFees)}).`);
      return;
    }

    if (paymentCollectionMode === 'razorpay') {
      if (!paymentGateway?.is_active) {
        setPaymentError('Razorpay payment gateway is not active for this institution.');
        return;
      }
      setIsSavingPayment(true);
      setPaymentError('');
      try {
        const scriptLoaded = await loadRazorpayCheckoutScript();
        if (!scriptLoaded) {
          setPaymentError('Unable to load Razorpay checkout script. Check your internet connection.');
          setIsSavingPayment(false);
          return;
        }

        const orderInfo = await createAdminAdmissionPaymentOrder({
          amount: numericAmt,
          course_id: application.courseId || undefined,
          student_name: application.name,
          student_email: application.studentEmail || `${application.studentPhone}@student.local`,
          student_phone: application.studentPhone || fullPhone || '',
          application_id: application.id,
        });

        const RazorpayCtor = (
          window as unknown as { Razorpay?: new (opts: Record<string, unknown>) => { open: () => void } }
        ).Razorpay;
        if (!RazorpayCtor) {
          throw new Error('Razorpay checkout failed to initialize.');
        }

        const options: Record<string, unknown> = {
          key: orderInfo.key_id,
          amount: orderInfo.amount,
          currency: orderInfo.currency,
          name: orderInfo.institution_name || 'Class Management',
          description: `Fee Payment - ${application.courseName || application.classApplied} (${application.applicationNo})`,
          order_id: orderInfo.order_id,
          prefill: {
            name: application.name,
            email: application.studentEmail || undefined,
            contact: application.studentPhone || fullPhone || undefined,
          },
          theme: { color: '#2563eb' },
          handler: async (response: {
            razorpay_payment_id: string;
            razorpay_order_id: string;
            razorpay_signature: string;
          }) => {
            try {
              setIsSavingPayment(true);
              const rows = await recordAdmissionPayment(application.id, {
                amount: numericAmt,
                method: 'online',
                reference: response.razorpay_payment_id,
                fee_component_id: paymentFeeComponentId || null,
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              });
              setFeePayments(rows);
              setIsPaymentModalOpen(false);
              setPaymentAmount('');
              setPaymentReference('');
              setPaymentFeeComponentId('');
              await refreshFeeAndWorkflowState();
              const remainingAfter = Math.max(0, remainingCourseFees - numericAmt);
              void showSuccess(
                'Online Payment Recorded',
                remainingAfter > 0.005
                  ? `Paid ${moneyLabel(numericAmt)} via Razorpay (${response.razorpay_payment_id}). Remaining balance: ${moneyLabel(remainingAfter)}.`
                  : `Full payment of ${moneyLabel(numericAmt)} verified via Razorpay (${response.razorpay_payment_id}).`,
              );
            } catch (postErr: unknown) {
              setPaymentError(
                postErr instanceof Error
                  ? `${postErr.message} (Razorpay Payment ID: ${response.razorpay_payment_id})`
                  : `Unable to save payment after Razorpay checkout (${response.razorpay_payment_id}).`,
              );
            } finally {
              setIsSavingPayment(false);
            }
          },
          modal: {
            ondismiss: () => {
              setIsSavingPayment(false);
            },
          },
        };

        const rzp = new RazorpayCtor(options);
        rzp.open();
      } catch (error: unknown) {
        setPaymentError(error instanceof Error ? error.message : 'Unable to initiate Razorpay payment.');
        setIsSavingPayment(false);
      }
      return;
    }

    const fingerprint = `${application.id}|${numericAmt.toFixed(2)}|${paymentMethod}|${paymentFeeComponentId || ''}`;
    let keyToSend = paymentIdempotencyKey;
    if (paymentAttemptRef.current) {
      if (paymentAttemptRef.current.fingerprint === fingerprint) {
        keyToSend = paymentAttemptRef.current.key;
      } else {
        keyToSend = createPaymentIdempotencyKey();
      }
    } else if (!keyToSend) {
      keyToSend = createPaymentIdempotencyKey();
    }
    if (keyToSend !== paymentIdempotencyKey) {
      setPaymentIdempotencyKey(keyToSend);
    }
    paymentAttemptRef.current = { fingerprint, key: keyToSend };

    setIsSavingPayment(true);
    setPaymentError('');
    try {
      const rows = await recordAdmissionPayment(application.id, {
        amount: numericAmt, method: paymentMethod, reference: paymentReference,
        fee_component_id: paymentFeeComponentId || null,
        idempotency_key: keyToSend,
      });
      setFeePayments(rows);
      setIsPaymentModalOpen(false);
      setPaymentAmount(''); setPaymentReference(''); setPaymentFeeComponentId('');
      setPaymentIdempotencyKey('');
      paymentAttemptRef.current = null;
      await refreshFeeAndWorkflowState();
      const remainingAfter = Math.max(0, remainingCourseFees - numericAmt);
      void showSuccess(
        'Payment Recorded',
        remainingAfter > 0.005
          ? `Collected ${moneyLabel(numericAmt)}. Remaining balance: ${moneyLabel(remainingAfter)}.`
          : `Collected ${moneyLabel(numericAmt)}. All fees paid in full.`,
      );
    } catch (error: unknown) {
      setPaymentError(error instanceof Error ? error.message : 'Unable to record payment.');
    } finally { setIsSavingPayment(false); }
  };
  const openPaymentProof = async (payment: AdmissionPayment) => {
    setProofPaymentTarget(payment);
    setProofData(null);
    setProofReviewNote(payment.proof_review_note || '');
    setProofReviewError('');
    setOpeningProofId(payment.id);
    try {
      setProofData(await getAdmissionPaymentProof(application.id, payment.id));
    } catch (error: unknown) {
      setProofReviewError(error instanceof Error ? error.message : 'Unable to load payment proof.');
    } finally {
      setOpeningProofId('');
    }
  };
  const reviewPaymentProof = async (decision: 'approved' | 'rejected') => {
    if (!proofPaymentTarget) return;
    setIsProofReviewing(true);
    setProofReviewError('');
    try {
      const message = await reviewAdmissionPaymentProof(application.id, proofPaymentTarget.id, {
        decision,
        review_note: proofReviewNote.trim(),
      });
      setProofPaymentTarget(null);
      setProofData(null);
      setProofReviewNote('');
      void showSuccess(decision === 'approved' ? 'Payment verified' : 'Proof rejected', message);
      try {
        const [payments, updatedApplication, summary] = await Promise.all([
          getAdmissionPayments(application.id),
          getAdmissionApplication(application.id),
          getAdmissionWorkflowSummary(application.id),
        ]);
        setFeePayments(payments);
        setApplication(updatedApplication);
        setWorkflowSummary(summary);
      } catch (refreshError: unknown) {
        setFeesError(refreshError instanceof Error
          ? `Payment was reviewed, but the page could not refresh: ${refreshError.message}`
          : 'Payment was reviewed, but the page could not refresh.');
      }
    } catch (error: unknown) {
      setProofReviewError(error instanceof Error ? error.message : 'Unable to review payment proof.');
    } finally {
      setIsProofReviewing(false);
    }
  };
  const closePaymentProof = () => {
    if (isProofReviewing || openingProofId) return;
    setProofPaymentTarget(null);
    setProofData(null);
    setProofReviewNote('');
    setProofReviewError('');
  };
  const openRefundModal = (payment: AdmissionPayment) => {
    const remaining = Math.max(0, Number(payment.amount) - Number(payment.refunded_amount || 0));
    const recommended = refundSummary ? Math.min(remaining, refundSummary.recommended_refundable) : remaining;
    setRefundPaymentTarget(payment);
    setRefundAmount(String(recommended > 0 ? recommended : remaining));
    setRefundReason(
      workflowStatus === 'documents_pending' || workflowStatus === 'rejected'
        ? 'document_verification_failed'
        : 'student_withdrawal',
    );
    setRefundMode(payment.provider === 'razorpay' ? 'razorpay' : 'bank_transfer');
    setRefundReference('');
    setRefundNotes('');
    setRefundError('');
  };
  const submitRefund = async () => {
    if (!refundPaymentTarget) return;
    setIsSavingRefund(true);
    setRefundError('');
    try {
      await createAdmissionRefund(application.id, {
        payment_id: refundPaymentTarget.id,
        amount: Number(refundAmount),
        reason: refundReason,
        notes: refundNotes,
        mode: refundMode,
        manual_reference: refundReference,
        non_refundable_retained: refundSummary?.non_refundable_fee_total ?? 0,
      });
      setRefundPaymentTarget(null);
      const [payments, refundData, summary, updated] = await Promise.all([
        getAdmissionPayments(application.id),
        getAdmissionRefunds(application.id),
        getAdmissionWorkflowSummary(application.id),
        getAdmissionApplication(application.id),
      ]);
      setFeePayments(payments);
      setRefunds(refundData.refunds);
      setRefundSummary(refundData.summary);
      setWorkflowSummary(summary);
      setApplication(updated);
      void showSuccess('Refund Processed', `Refund of ${moneyLabel(Number(refundAmount))} recorded successfully.`);
    } catch (error: unknown) {
      setRefundError(error instanceof Error ? error.message : 'Unable to process refund.');
    } finally {
      setIsSavingRefund(false);
    }
  };
  const submitCancellation = async () => {
    setIsCancelling(true);
    setCancelError('');
    try {
      const updated = await cancelAdmissionApplication(application.id, {
        reason: cancelReason,
        notes: cancelNotes,
        target_status: cancelTargetStatus,
      });
      setApplication(updated);
      setSelectedWorkflowStatus(cancelTargetStatus);
      const summary = await getAdmissionWorkflowSummary(application.id);
      setWorkflowSummary(summary);
      setIsCancelModalOpen(false);
      setCancelNotes('');
      void showSuccess('Admission Cancelled', 'Admission cancelled, student deactivated, and batch seat released. You can now process any fee refund under Fees & Payments.');
    } catch (error: unknown) {
      setCancelError(error instanceof Error ? error.message : 'Unable to cancel admission.');
    } finally {
      setIsCancelling(false);
    }
  };
  const feeSubtotal = feeComponents.reduce((total, item) => total + Number(item.amount || 0), 0);
  const feeTaxTotal = feeComponents.reduce(
    (total, item) => total + Number(item.amount || 0) * Number(item.tax_percent || 0) / 100,
    0,
  );
  const paidAmount = Number(workflowSummary?.paid_amount ?? 0);
  const refundedAmountTotal = Number(workflowSummary?.refunded_amount ?? refundSummary?.total_refunded ?? 0);
  const totalCourseFees = Number(workflowSummary?.total_fees ?? feeSubtotal + feeTaxTotal);
  const remainingCourseFees = Math.max(0, totalCourseFees - paidAmount);
  const installmentSchedule = workflowSummary?.fee_summary?.installments ?? [];
  const nextPayableInstallment = installmentSchedule.find(
    inst => Math.max(0, Number(inst.amount || 0) - Number(inst.paid_amount || 0)) > 0.005,
  );
  const nextPayableInstallmentRemaining = nextPayableInstallment
    ? Math.max(
        0,
        Math.round((Number(nextPayableInstallment.amount || 0) - Number(nextPayableInstallment.paid_amount || 0)) * 100) / 100,
      )
    : 0;
  const parsedPaymentAmount = Number(paymentAmount);
  const validPaymentAmount =
    Number.isFinite(parsedPaymentAmount) && parsedPaymentAmount > 0 ? parsedPaymentAmount : 0;
  const projectedRemainingAfterPayment = Math.max(
    0,
    Math.round((remainingCourseFees - validPaymentAmount) * 100) / 100,
  );
  const needsFreshFeeBeforeConfirm = refundedAmountTotal > 0 && paidAmount <= 0 && totalCourseFees > 0;
  const derivedPaymentStatus: 'pending' | 'partial' | 'paid' | 'refunded' = (() => {
    const raw = String(workflowSummary?.fee_summary?.payment_status ?? application.paymentStatus ?? '').toLowerCase();
    if (raw === 'refunded' || (refundedAmountTotal > 0.005 && paidAmount <= 0.005)) return 'refunded';
    if (raw === 'paid' || (paidAmount > 0.005 && remainingCourseFees <= 0.005)) return 'paid';
    if (raw === 'partial' || raw === 'partially_paid' || paidAmount > 0.005) return 'partial';
    return 'pending';
  })();
  const workflowStatus = (workflowSummary?.status ?? application.rawStatus).toLowerCase().replace(/[\s-]+/g, '_');
  const isClosedStatus = workflowStatus === 'rejected' || workflowStatus === 'withdrawn';

  return (
    <>
      <PageMeta title={`Admission Details - ${application.applicationNo}`} />
      <main className="space-y-4">
        <section className="card p-4 sm:p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-4">
              {application.photoUrl || (application.answers as any)?.photo_url || (application.answers as any)?.photo_base64 ? (
                <img
                  src={
                    getFullPhotoUrl(
                      application.photoUrl ||
                        (application.answers as any)?.photo_url ||
                        (application.answers as any)?.photo_base64
                    )!
                  }
                  alt={application.name}
                  className="size-16 shrink-0 rounded-xl object-cover border-2 border-default-200 shadow-sm sm:size-20"
                />
              ) : (
                <div
                  aria-label={`${application.name} profile`}
                  className="flex size-16 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-lg font-semibold text-primary sm:size-20"
                >
                  {initials(application.name)}
                </div>
              )}
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl font-semibold text-default-900">{application.name}</h1>
                  <span className="rounded bg-pink-50 px-2 py-1 text-xs font-semibold text-pink-600">
                    {application.applicationNo}
                  </span>
                  <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusClass[application.status] || 'bg-default-100 text-default-700'}`}>
                    {application.status}
                  </span>
                  <span
                    className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${
                      paymentStatusBadgeMeta[derivedPaymentStatus].cls
                    }`}
                  >
                    Payment: {paymentStatusBadgeMeta[derivedPaymentStatus].label}
                  </span>
                  {Boolean((application.answers as any)?.fee_due) && workflowStatus === 'admitted' && (
                    <span className="rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700">
                      Fee Due
                    </span>
                  )}
                </div>
                <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2 text-xs text-default-600">
                  <span><LuBookOpen className="me-1 inline size-3.5" />Class Applied: {application.classApplied}</span>
                  <span><LuCalendarDays className="me-1 inline size-3.5" />Academic Year: {academicYear}</span>
                  <span><LuClock3 className="me-1 inline size-3.5" />Applied: {application.appliedDate}</span>
                </div>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-3 rounded-xl border border-default-200 bg-default-50 p-3">
              {attendanceQrLoading ? (
                <div className="flex size-24 items-center justify-center rounded-lg bg-white text-xs text-default-500">
                  Loading...
                </div>
              ) : attendanceQrError ? (
                <div role="alert" className="flex size-24 flex-col items-center justify-center gap-1 rounded-lg bg-white p-2 text-center text-xs text-danger">
                  <span>{attendanceQrError}</span>
                  <button
                    type="button"
                    onClick={() => setAttendanceQrRetry((attempt) => attempt + 1)}
                    className="font-semibold text-primary hover:underline"
                  >
                    Try again
                  </button>
                </div>
              ) : attendanceQrToken ? (
                <QRCodeSVG
                  aria-label={`Attendance QR code for ${application.name}`}
                  value={attendanceQrToken}
                  size={96}
                  level="M"
                  className="rounded-lg bg-white p-1"
                />
              ) : (
                <div className="flex size-24 items-center justify-center rounded-lg bg-white text-center text-xs text-default-400">
                  QR pending
                </div>
              )}
              <div className="max-w-36">
                <p className="flex items-center gap-1.5 text-sm font-semibold text-default-800">
                  <LuQrCode className="size-4 text-emerald-600" />
                  Attendance QR
                </p>
                <p className="mt-1 text-xs text-default-500">
                  {application.studentId
                    ? 'Scan this code to record attendance.'
                    : 'Available when the active student record is created.'}
                </p>
              </div>
            </div>
          </div>

          <hr className="my-4 border-default-200" />

          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-2 lg:justify-end">
              <Link to="/students/admission" className="btn border border-default-200 bg-white text-default-700">
                <LuArrowLeft className="me-1.5 size-4" />Back
              </Link>
              <Link
                to={`/students/admission/${encodeURIComponent(application.id)}/edit`}
                className="btn border border-default-200 bg-white text-default-700"
              >
                <LuUserRound className="me-1.5 size-4" />Edit
              </Link>
              <button type="button" onClick={() => downloadAdmissionReport(application)} className="btn border border-default-200 bg-white text-default-700">
                <LuPrinter className="me-1.5 size-4" />Print
              </button>
              {canEditAdmissions && Boolean(application.courseId) && Boolean(application.batchId) && (
                <button
                  type="button"
                  disabled={isResendingEmail}
                  onClick={async () => {
                    setIsResendingEmail(true);
                    try {
                      const res = await resendAdmissionEmail(application.id);
                      await showSuccess('Email Sent', res.message);
                    } catch (err: unknown) {
                      await showError('Resend Failed', err instanceof Error ? err.message : 'Unable to resend admission email');
                    } finally {
                      setIsResendingEmail(false);
                    }
                  }}
                  className="btn border border-default-200 bg-white text-default-700 hover:bg-default-50 disabled:opacity-60"
                >
                  <LuMail className="me-1.5 size-4" />{isResendingEmail ? 'Sending...' : 'Resend Email'}
                </button>
              )}

              {/* Workflow Action Buttons */}
              {isClosedStatus ? (
                <button
                  type="button"
                  disabled={isSavingWorkflow}
                  onClick={() => void saveWorkflow('under_review')}
                  className="btn bg-violet-600 text-white hover:bg-violet-700 disabled:opacity-60"
                >
                  Re-open Review
                </button>
              ) : workflowStatus === 'admitted' ? (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab('Documents')}
                    className="btn border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                  >
                    <LuFileText className="me-1.5 size-4" />Verify Docs
                  </button>
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 border border-emerald-200">
                    <LuCheck className="size-4" /> Approved
                  </span>
                  <button
                    type="button"
                    disabled={isSavingWorkflow}
                    onClick={() => {
                      setCancelError('');
                      setCancelReason('student_withdrawal');
                      setCancelTargetStatus('withdrawn');
                      setIsCancelModalOpen(true);
                    }}
                    className="btn bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-60"
                  >
                    <LuX className="me-1 size-4" />Cancel / Withdraw
                  </button>
                </div>
              ) : workflowStatus === 'approved' ? (
                <>
                  <button
                    type="button"
                    onClick={() => setActiveTab('Documents')}
                    className="btn border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                  >
                    <LuFileText className="me-1.5 size-4" />Verify Docs
                  </button>
                  <button
                    type="button"
                    disabled={isSavingWorkflow || needsFreshFeeBeforeConfirm}
                    title={needsFreshFeeBeforeConfirm ? 'Collect fee payment before confirming admission (fees were refunded)' : undefined}
                    onClick={() => void saveWorkflow('admitted')}
                    className="btn bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    <LuCheck className="me-1.5 size-4" />Confirm Admission
                  </button>
                  <button
                    type="button"
                    disabled={isSavingWorkflow}
                    onClick={() => {
                      setCancelError('');
                      setCancelReason('student_withdrawal');
                      setCancelTargetStatus('withdrawn');
                      setIsCancelModalOpen(true);
                    }}
                    className="btn bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-60"
                  >
                    <LuX className="me-1 size-4" />Cancel / Withdraw
                  </button>
                </>
              ) : workflowStatus === 'under_review' ? (
                <>
                  <button
                    type="button"
                    disabled={isSavingWorkflow}
                    onClick={() => setActiveTab('Documents')}
                    className="btn border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                  >
                    Verify Docs
                  </button>
                  <button
                    type="button"
                    disabled={isSavingWorkflow}
                    onClick={() => {
                      setCancelError('');
                      setCancelReason('document_verification_failed');
                      setCancelTargetStatus('withdrawn');
                      setIsCancelModalOpen(true);
                    }}
                    className="btn bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-60"
                  >
                    <LuX className="me-1 size-4" />Cancel / Withdraw
                  </button>
                  <button
                    type="button"
                    disabled={isSavingWorkflow || needsFreshFeeBeforeConfirm}
                    title={needsFreshFeeBeforeConfirm ? 'Collect fee payment before confirming admission (fees were refunded)' : undefined}
                    onClick={() => void saveWorkflow('admitted')}
                    className="btn bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    <LuCheck className="me-1.5 size-4" />Approve & Confirm
                  </button>
                </>
              ) : (
                <>
                  {workflowStatus === 'submitted' && (
                    <button
                      type="button"
                      disabled={isSavingWorkflow}
                      onClick={() => void saveWorkflow('under_review')}
                      className="btn bg-violet-600 text-white hover:bg-violet-700 disabled:opacity-60"
                    >
                      Start Review
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isSavingWorkflow}
                    onClick={() => setActiveTab('Documents')}
                    className="btn border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 disabled:opacity-60"
                  >
                    <LuFileText className="me-1.5 size-4" />Verify Docs
                  </button>
                  <button
                    type="button"
                    disabled={isSavingWorkflow}
                    onClick={() => {
                      setCancelError('');
                      setCancelReason('student_withdrawal');
                      setCancelTargetStatus('withdrawn');
                      setIsCancelModalOpen(true);
                    }}
                    className="btn bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-60"
                  >
                    <LuX className="me-1 size-4" />Cancel / Withdraw
                  </button>
                  <button
                    type="button"
                    disabled={isSavingWorkflow}
                    onClick={() => void saveWorkflow('approved')}
                    className="btn bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    <LuCheck className="me-1.5 size-4" />Approve
                  </button>
                </>
              )}
            </div>
          </div>
          {Boolean(application.answers?.withdrawal_requested) && !isClosedStatus && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              <div>
                <p className="font-semibold">Student requested admission cancellation & fee refund</p>
                <p className="text-xs text-amber-800">
                  Reason: {String(application.answers?.withdrawal_reason || 'No reason provided')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCancelReason('student_withdrawal');
                  setCancelNotes(String(application.answers?.withdrawal_reason || 'Requested by student via portal'));
                  setCancelTargetStatus('withdrawn');
                  setCancelError('');
                  setIsCancelModalOpen(true);
                }}
                className="btn btn-sm bg-rose-600 text-white hover:bg-rose-700"
              >
                Process Cancellation & Refund
              </button>
            </div>
          )}
          {!isClosedStatus && needsFreshFeeBeforeConfirm && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              <div>
                <p className="font-semibold">Fresh Fee Payment Required Before Confirmation</p>
                <p className="text-xs text-amber-800">
                  Previously paid fees ({moneyLabel(refundedAmountTotal)}) were refunded, leaving {moneyLabel(paidAmount)} net paid. Record or collect fees before confirming admission.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('Fees & Payments')}
                className="btn btn-sm bg-amber-600 text-white hover:bg-amber-700"
              >
                <LuCreditCard className="me-1.5 size-3.5" />Go to Fees &amp; Payments
              </button>
            </div>
          )}
          {isClosedStatus && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">
              <div>
                <p className="font-semibold">
                  Admission {workflowStatus === 'withdrawn' ? 'Cancelled / Withdrawn' : 'Rejected'}
                </p>
                {(application.cancellationReason || application.adminRemarks) && (
                  <p className="text-xs text-rose-800">
                    Reason: {application.cancellationReason || application.adminRemarks}
                  </p>
                )}
              </div>
              {paidAmount > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveTab('Fees & Payments')}
                  className="btn btn-sm bg-rose-600 text-white hover:bg-rose-700"
                >
                  <LuRefreshCw className="me-1.5 size-3.5" />Manage Refund ({moneyLabel(paidAmount)} net paid)
                </button>
              )}
            </div>
          )}
        </section>

        <section className="grid items-start gap-4 lg:grid-cols-[250px_minmax(0,1fr)]">
          <section className="card overflow-hidden">
            <div className="flex items-center gap-2 border-b border-default-200 px-4 py-3">
              <LuClipboardCheck className="size-4 text-pink-500" />
              <h2 className="text-sm font-semibold text-default-800">Overview</h2>
            </div>
            <div className="space-y-4 p-4">
              <div>
                <div className="mb-2 flex items-center justify-between text-xs text-default-500">
                  <span>Admission Completeness</span>
                  <span className="font-semibold text-default-700">{completeness}%</span>
                </div>
                <div
                  className="h-1.5 overflow-hidden rounded-full bg-default-200"
                  role="progressbar"
                  aria-label="Admission completeness"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={completeness}
                >
                  <div className="h-full rounded-full bg-pink-500" style={{ width: `${completeness}%` }} />
                </div>
              </div>
              <div>
                <h3 className="mb-2 text-sm font-semibold text-default-800">Basic Information</h3>
                <dl className="grid grid-cols-[96px_1fr] gap-x-3 gap-y-2 text-xs">
                  {[
                    ['Class Applied', application.classApplied],
                    ['Academic Year', academicYear],
                    ['Gender', application.gender || 'Not provided'],
                    ['Date of Birth', dateLabel(application.dateOfBirthInput)],
                    ['Applied On', application.appliedDate],
                    ['Assigned Staff', answerText(application, 'counselor_name', 'Not assigned')],
                  ].map(([label, value]) => (
                    <div key={label} className="contents">
                      <dt className="font-semibold text-default-500">{label}</dt>
                      <dd className="break-words text-default-700">{value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
              <div className="border-t border-default-200 pt-4">
                <h3 className="mb-2 text-sm font-semibold text-default-800">Parent / Guardian Details</h3>
                <dl className="grid grid-cols-[96px_1fr] gap-x-3 gap-y-2 text-xs">
                  <dt className="font-semibold text-default-500">Name</dt>
                  <dd className="break-words text-default-700">{parentName}</dd>
                  <dt className="font-semibold text-default-500">Phone</dt>
                  <dd className="break-words text-default-700">{fullPhone || 'Not provided'}</dd>
                  <dt className="font-semibold text-default-500">Email</dt>
                  <dd className="break-words text-default-700">{application.guardianEmail || 'Not provided'}</dd>
                </dl>
              </div>
            </div>
          </section>

          <section className="card min-w-0 overflow-hidden">
            <div className="border-b border-default-200 p-3">
              <div role="tablist" aria-label="Applicant details" className="flex flex-wrap gap-1 rounded-xl bg-default-100 p-1.5">
                {tabs.map(({ label, icon: Icon }) => (
                  <button
                    key={label}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === label}
                    aria-controls="applicant-details-panel"
                    onClick={() => setActiveTab(label)}
                    className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition ${
                      activeTab === label
                        ? 'bg-white text-primary shadow-sm'
                        : 'text-default-600 hover:bg-white/70 hover:text-default-900'
                    }`}
                  >
                    <Icon className="size-3.5" />
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div id="applicant-details-panel" role="tabpanel" className="p-4 sm:p-5">
              {activeTab === 'Application Details' ? (
                <div className="space-y-5">
                  <div className="grid gap-5 md:grid-cols-2">
                    {visibleProfileSections.map(([title, key]) => {
                      const SectionIcon = sectionIcons[key] || LuFileText;
                      const isNotesSection = key === 'Notes';
                      return (
                        <section
                          key={key}
                          className={`min-w-0 overflow-hidden rounded-xl border border-default-200 bg-white shadow-2xs ${
                            isNotesSection ? 'md:col-span-2' : ''
                          }`}
                        >
                          <div className="flex items-center gap-2 border-b border-default-200 bg-default-50/80 px-4 py-2.5">
                            <span className="flex size-6 items-center justify-center rounded-md bg-blue-50 text-primary">
                              <SectionIcon className="size-3.5" />
                            </span>
                            <h2 className="text-sm font-semibold text-default-800">{title}</h2>
                          </div>
                          <div className="p-4">
                            <InfoList rows={profileRows[key]} />
                          </div>
                        </section>
                      );
                    })}
                  </div>

                  {academicRecordsList.length > 0 && (
                    <section className="min-w-0 overflow-hidden rounded-xl border border-default-200 bg-white shadow-2xs">
                      <div className="flex items-center gap-2 border-b border-default-200 bg-default-50/80 px-4 py-2.5">
                        <span className="flex size-6 items-center justify-center rounded-md bg-blue-50 text-primary">
                          <LuBookOpen className="size-3.5" />
                        </span>
                        <h2 className="text-sm font-semibold text-default-800">Academic Qualifications History</h2>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-start text-sm">
                          <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                            <tr>
                              <th className="px-4 py-2.5 font-semibold">Exam Passed</th>
                              <th className="px-4 py-2.5 font-semibold">Institute / Board</th>
                              <th className="px-4 py-2.5 font-semibold">Passing Year</th>
                              <th className="px-4 py-2.5 font-semibold">Percentage / Grade</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-default-100 text-sm text-default-800">
                            {academicRecordsList.map((rec, idx) => (
                              <tr key={idx}>
                                <td className="px-4 py-2.5 font-medium text-default-800">{rec.exam_passed || '—'}</td>
                                <td className="px-4 py-2.5 text-default-700">{rec.institute_name || '—'}</td>
                                <td className="px-4 py-2.5 text-default-700">{rec.passing_year || '—'}</td>
                                <td className="px-4 py-2.5 font-medium text-default-800">{rec.grade || '—'}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </section>
                  )}
                </div>
              ) : activeTab === 'Eligibility' ? (
                <div className="space-y-4">
                  <h2 className="font-semibold text-default-800">Student Eligibility Review</h2>
                  <section className="rounded-lg border border-default-200 p-4">
                    <h3 className="font-semibold text-default-800">Course Eligibility Requirements</h3>
                    <p className="mt-1 text-[13px] text-default-500">{application.courseName || application.classApplied}</p>
                    <div className="mt-3 grid gap-4 sm:grid-cols-2">
                      <div>
                        <p className="text-[13px] font-medium text-default-500">Eligibility</p>
                        <p className="mt-1 whitespace-pre-wrap text-sm text-default-700">{application.courseEligibility || 'No eligibility requirements specified for this course.'}</p>
                      </div>
                      <div>
                        <p className="text-[13px] font-medium text-default-500">Prerequisites</p>
                        <p className="mt-1 whitespace-pre-wrap text-sm text-default-700">{application.coursePrerequisites || 'No prerequisites specified.'}</p>
                      </div>
                    </div>
                  </section>
                </div>
              ) : activeTab === 'Fees & Payments' ? (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div><h2 className="font-semibold text-default-800">Fees & Payments</h2><p className="mt-1 text-[13px] text-default-500">{application.courseName || application.classApplied} course fee structure</p></div>
                    {remainingCourseFees <= 0.005 && totalCourseFees > 0 ? (
                      <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700">
                        <LuCheck className="size-4" /> All Course Fees Paid
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={isClosedStatus || remainingCourseFees <= 0.005}
                        onClick={() => openCollectPaymentModal()}
                        className="btn bg-primary text-white disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Collect / Pay Remaining Fee
                      </button>
                    )}
                  </div>
                  {feesError && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{feesError}</p>}
                  {isLoadingFees ? <p className="py-4 text-sm text-default-500">Loading fees and payments...</p> : <>
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-default-200 bg-default-50 px-4 py-2.5 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-default-700">Payment Status:</span>
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-semibold ${
                            paymentStatusBadgeMeta[derivedPaymentStatus].cls
                          }`}
                        >
                          {paymentStatusBadgeMeta[derivedPaymentStatus].label}
                        </span>
                      </div>
                      <span className="text-default-600">
                        Paid {moneyLabel(paidAmount)} of {moneyLabel(totalCourseFees)}, balance {moneyLabel(remainingCourseFees)}
                      </span>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      {[
                        ['Total Fee', totalCourseFees, 'bg-blue-50'],
                        ['Net Paid Amount', paidAmount, 'bg-green-50'],
                        ['Remaining Amount', remainingCourseFees, 'bg-orange-50'],
                        ['Total Refunded', refundedAmountTotal, 'bg-rose-50'],
                      ].map(([label, amount, color]) => <div key={String(label)} className={`rounded-lg p-4 ${color}`}><p className="text-xs text-default-500">{label}</p><p className="mt-1 text-lg font-semibold text-default-900">{moneyLabel(Number(amount))}</p></div>)}
                    </div>
                    {refundSummary && (refundSummary.refundable_fee_cap > 0 || refundSummary.non_refundable_fee_total > 0) && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-default-200 bg-default-50 px-4 py-2.5 text-xs text-default-600">
                        <span>Refundable fee components: <b>{moneyLabel(refundSummary.refundable_fee_cap)}</b> · Non-refundable retained: <b>{moneyLabel(refundSummary.non_refundable_fee_total)}</b></span>
                        <span>Recommended max refund: <b>{moneyLabel(refundSummary.recommended_refundable)}</b></span>
                      </div>
                    )}
                    {installmentSchedule.length > 0 && (
                      <section className="rounded-lg border border-default-200 bg-white overflow-hidden">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-default-200 bg-default-50 px-4 py-2.5">
                          <div>
                            <h3 className="text-sm font-semibold text-default-800">
                              Installment Schedule ({workflowSummary?.fee_summary?.cadence || 'installment'})
                            </h3>
                            <p className="text-[11px] text-default-500">
                              Pay an individual installment, enter a custom amount, or defer remaining installments to Pay Later.
                            </p>
                          </div>
                          {remainingCourseFees > 0.005 && !isClosedStatus && (
                            <button
                              type="button"
                              onClick={() => openCollectPaymentModal(remainingCourseFees)}
                              className="text-xs font-semibold text-primary hover:underline"
                            >
                              Pay Full Remaining ({moneyLabel(remainingCourseFees)})
                            </button>
                          )}
                        </div>
                        <div className="overflow-x-auto">
                          <table className="w-full text-start text-sm">
                            <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                              <tr>
                                <th className="px-3 py-2">#</th>
                                <th className="px-3 py-2">Installment</th>
                                <th className="px-3 py-2">Due Date</th>
                                <th className="px-3 py-2">Amount</th>
                                <th className="px-3 py-2">Paid</th>
                                <th className="px-3 py-2">Remaining</th>
                                <th className="px-3 py-2">Status</th>
                                <th className="px-3 py-2 text-end">Action</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-default-100 text-sm text-default-800">
                              {installmentSchedule.map((inst) => {
                                const instAmount = Number(inst.amount || 0);
                                const instPaid = Number(inst.paid_amount || 0);
                                const instRemaining = Math.max(0, Math.round((instAmount - instPaid) * 100) / 100);
                                const statusBadge =
                                  inst.status === 'paid'
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : inst.status === 'overdue'
                                      ? 'bg-rose-50 text-rose-700'
                                      : inst.status === 'partial'
                                        ? 'bg-amber-50 text-amber-700'
                                        : 'bg-default-100 text-default-600';
                                return (
                                  <tr key={inst.id}>
                                    <td className="px-3 py-2 font-medium text-default-700">{inst.installment_no}</td>
                                    <td className="px-3 py-2 font-medium text-default-800">
                                      {inst.title || `Installment #${inst.installment_no}`}
                                    </td>
                                    <td className="px-3 py-2 text-default-600">{dateLabel(inst.due_date)}</td>
                                    <td className="px-3 py-2">{moneyLabel(instAmount)}</td>
                                    <td className="px-3 py-2 text-emerald-700">{moneyLabel(instPaid)}</td>
                                    <td className="px-3 py-2 font-semibold text-orange-700">{moneyLabel(instRemaining)}</td>
                                    <td className="px-3 py-2">
                                      <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${statusBadge}`}>
                                        {inst.status}
                                      </span>
                                    </td>
                                    <td className="px-3 py-2 text-end">
                                      {instRemaining > 0.005 && !isClosedStatus ? (
                                        <button
                                          type="button"
                                          onClick={() => openCollectPaymentModal(instRemaining)}
                                          className="rounded border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-default-800 hover:bg-blue-100"
                                        >
                                          Pay {moneyLabel(instRemaining)}
                                        </button>
                                      ) : (
                                        <span className="text-[11px] text-default-400">Settled</span>
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </section>
                    )}
                    <div className="grid gap-4 xl:grid-cols-2">
                      <section><h3 className="mb-2 text-sm font-semibold">Fee Structure</h3><div className="overflow-x-auto rounded-lg border border-default-200"><table className="w-full text-start text-sm"><thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600"><tr><th className="px-3 py-2">Component</th><th className="px-3 py-2">Policy</th><th className="px-3 py-2">Amount</th></tr></thead><tbody className="divide-y divide-default-100 text-sm text-default-800">{feeComponents.map(item => <tr key={item.id}><td className="px-3 py-2">{item.name}</td><td className="px-3 py-2"><span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${item.is_refundable ? 'bg-emerald-50 text-emerald-700' : 'bg-default-100 text-default-600'}`}>{item.is_refundable ? 'Refundable' : 'Non-refundable'}</span></td><td className="px-3 py-2">{moneyLabel(Number(item.amount) * (1 + Number(item.tax_percent || 0) / 100))}</td></tr>)}{feeComponents.length === 0 && <tr><td colSpan={3} className="px-3 py-4 text-default-500">No fee components configured.</td></tr>}</tbody></table></div></section>
                      <section><h3 className="mb-2 text-sm font-semibold">Payment Transactions</h3><div className="overflow-x-auto rounded-lg border border-default-200"><table className="w-full text-start text-sm"><thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600"><tr><th className="px-3 py-2">Date</th><th className="px-3 py-2">Amount</th><th className="px-3 py-2">Method</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Actions</th></tr></thead><tbody className="divide-y divide-default-100 text-sm text-default-800">{feePayments.map(payment => {
                        const remaining = Math.max(0, Number(payment.amount) - Number(payment.refunded_amount || 0));
                        const canRefund = remaining > 0.005 && ['paid', 'captured', 'completed', 'succeeded', 'partially_refunded'].includes(payment.status.toLowerCase());
                        return (
                          <tr key={payment.id}>
                            <td className="px-3 py-2">{dateLabel(payment.created_at)}</td>
                            <td className="px-3 py-2">
                              {moneyLabel(Number(payment.amount))}
                              {Number(payment.refunded_amount || 0) > 0 && (
                                <span className="block text-[11px] text-rose-600">Refunded: {moneyLabel(Number(payment.refunded_amount))}</span>
                              )}
                            </td>
                            <td className="px-3 py-2 capitalize">{payment.method || 'Online'}</td>
                            <td className="px-3 py-2 capitalize">{payment.status.replace(/_/g, ' ')}</td>
                            <td className="px-3 py-2">
                              <div className="flex items-center gap-3">
                                {payment.proof_file_name && (
                                  <button
                                    type="button"
                                    className="text-primary hover:underline"
                                    title={payment.proof_file_name}
                                    disabled={Boolean(openingProofId) || isProofReviewing}
                                    onClick={() => void openPaymentProof(payment)}
                                  >
                                    {openingProofId === payment.id ? 'Opening...' : 'Payment proof'}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="text-primary hover:underline"
                                  onClick={() => {
                                    const receiptPrefix = systemSettings?.fee_settings?.receipt_prefix || 'RCPT-';
                                    const receiptNo = payment.receipt_no || `${receiptPrefix}${payment.id.slice(0, 6).toUpperCase()}`;
                                    const receiptTpl = findConfiguredTemplate(systemSettings, 'payment_receipt');
                                    const renderedHtml = renderDocumentHtmlTemplate(
                                      receiptTpl?.body_html ||
                                        `<div style="border:1px solid #cbd5e1;padding:20px;font-family:Arial,sans-serif;"><h2>{{institute_name}} — FEE PAYMENT RECEIPT</h2><p><strong>Receipt No:</strong> {{receipt_no}} | <strong>Date:</strong> {{payment_date}}</p><p><strong>Student:</strong> {{student_name}} ({{student_id}})</p><p><strong>Course:</strong> {{course_name}}</p><p><strong>Amount Paid:</strong> {{amount}} ({{payment_mode}})</p><p><strong>Signatory:</strong> {{signatory}}</p></div>`,
                                      {
                                        institute_name: 'Educational Institute',
                                        student_name: application.name,
                                        student_id: application.applicationNo,
                                        roll_number: application.rollNumber || '—',
                                        course_name: application.courseName || application.classApplied,
                                        academic_year:
                                          application.academicYear ||
                                          systemSettings?.academic_year?.current_year ||
                                          '2026-27',
                                        receipt_no: receiptNo,
                                        amount: moneyLabel(Number(payment.amount)),
                                        payment_mode: (payment.method || 'Online').toUpperCase(),
                                        payment_date: dateLabel(payment.created_at),
                                        signatory:
                                          receiptTpl?.signatory ||
                                          systemSettings?.receipt_template?.authorized_signatory ||
                                          'Accounts Officer',
                                        accent_color: receiptTpl?.accent_color || '#0f766e',
                                        date: new Date().toLocaleDateString('en-IN'),
                                      },
                                    );
                                    downloadRenderedDocumentPdf({
                                      fileName: `${receiptNo}.pdf`,
                                      instituteName: 'Educational Institute',
                                      documentTitle:
                                        receiptTpl?.title ||
                                        systemSettings?.receipt_template?.header_title ||
                                        'FEE PAYMENT RECEIPT',
                                      accentColor: receiptTpl?.accent_color || '#0f766e',
                                      signatory:
                                        receiptTpl?.signatory ||
                                        systemSettings?.receipt_template?.authorized_signatory,
                                      footerText: systemSettings?.receipt_template?.footer_note,
                                      renderedHtml,
                                    });
                                  }}
                                >
                                  Receipt
                                </button>
                                {canRefund && (
                                  <button type="button" className="text-rose-600 hover:underline font-medium" onClick={() => openRefundModal(payment)}>Refund</button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}{feePayments.length === 0 && <tr><td colSpan={5} className="px-3 py-4 text-default-500">No payments recorded.</td></tr>}</tbody></table></div></section>
                    </div>
                    {refunds.length > 0 && (
                      <section>
                        <h3 className="mb-2 text-sm font-semibold">Refund History</h3>
                        <div className="overflow-x-auto rounded-lg border border-default-200">
                          <table className="w-full text-start text-sm">
                            <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                              <tr>
                                <th className="px-3 py-2">Date</th>
                                <th className="px-3 py-2">Amount</th>
                                <th className="px-3 py-2">Mode</th>
                                <th className="px-3 py-2">Reason</th>
                                <th className="px-3 py-2">Reference</th>
                                <th className="px-3 py-2">Status</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-default-100 text-sm text-default-800">
                              {refunds.map(refund => (
                                <tr key={refund.id}>
                                  <td className="px-3 py-2">{dateLabel(refund.processed_at || refund.created_at)}</td>
                                  <td className="px-3 py-2 font-medium text-rose-700">{moneyLabel(Number(refund.amount))}</td>
                                  <td className="px-3 py-2 capitalize">{refund.mode.replace(/_/g, ' ')}</td>
                                  <td className="px-3 py-2 capitalize">{refund.reason.replace(/_/g, ' ')}{refund.notes ? ` — ${refund.notes}` : ''}</td>
                                  <td className="px-3 py-2 text-xs text-default-600">{refund.provider_refund_id || refund.manual_reference || '—'}</td>
                                  <td className="px-3 py-2 capitalize">{refund.status}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </section>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-4 border-t border-default-200 pt-3">
                      <a
                        href={guardianEmail ? `mailto:${encodeURIComponent(guardianEmail)}?subject=${encodeURIComponent(`Fee payment reminder for ${application.applicationNo}`)}&body=${encodeURIComponent(`Dear ${parentName},\n\nThis is a reminder that ${moneyLabel(Math.max(0, feeSubtotal + feeTaxTotal - paidAmount))} remains due for ${application.name}'s admission (${application.applicationNo}).\n\nPlease contact the school office if you have already made this payment.\n\nRegards`)}` : undefined}
                        aria-disabled={!guardianEmail || paidAmount >= feeSubtotal + feeTaxTotal}
                        title={!guardianEmail ? 'Guardian email address is not available' : paidAmount >= feeSubtotal + feeTaxTotal ? 'No outstanding fee balance' : 'Open an email reminder'}
                        className={`btn border border-default-200 bg-white text-default-700 ${!guardianEmail || paidAmount >= feeSubtotal + feeTaxTotal ? 'pointer-events-none opacity-50' : 'hover:bg-default-50'}`}
                      >
                        <LuMail className="me-1.5 size-4" />Send Reminder
                      </a>
                      <div className="flex flex-wrap justify-end gap-x-6 gap-y-2 text-sm">
                        <span>Subtotal: <b>{moneyLabel(feeSubtotal)}</b></span><span>Tax: <b>{moneyLabel(feeTaxTotal)}</b></span><span>Total: <b>{moneyLabel(feeSubtotal + feeTaxTotal)}</b></span>
                      </div>
                    </div>
                  </>}
                </div>
              ) : activeTab === 'Allocation' ? (
                <div className="space-y-4">
                  <div>
                    <h2 className="font-semibold text-default-800">Academic Allocation</h2>
                    <p className="mt-1 text-sm text-default-500">Course, branch, study mode, and batch details from this admission application (read-only).</p>
                  </div>
                  <div className="rounded-lg border border-default-200 p-4">
                    <InfoList
                      rows={[
                        ['Program / Course', application.courseName || application.classApplied || 'Not assigned'],
                        ['Branch / Campus', application.branchName || 'Not assigned'],
                        [
                          'Study Mode',
                          application.answers?.mode === 'online'
                            ? 'Online'
                            : application.answers?.mode === 'hybrid'
                              ? 'Hybrid'
                              : application.answers?.mode === 'offline'
                                ? 'Offline / Classroom'
                                : answerText(application, 'mode', 'Offline / Classroom'),
                        ],
                        ['Batch / Timing', application.batchName || answerText(application, 'batch_preference', 'Not assigned')],
                        ['Academic Year', academicYear],
                        ['Roll Number', answerText(application, 'roll_number', 'Not assigned')],
                        ['Admission Date', answerText(application, 'admission_date', 'Not set')],
                        ['Admission Type', answerText(application, 'admission_type')],
                      ]}
                    />
                  </div>
                </div>
              ) : activeTab === 'Documents' ? (
                <DocumentVerificationModal
                  applicant={application}
                  inline
                  onClose={() => setActiveTab('Application Details')}
                  onDocumentsUpdated={() => {
                    void Promise.all([
                      getAdmissionApplication(application.id),
                      getAdmissionWorkflowSummary(application.id),
                    ]).then(([updated, summary]) => {
                      setApplication(updated);
                      setWorkflowSummary(summary);
                    });
                  }}
                />
              ) : activeTab === 'Status / Review' ? (
                <div className="space-y-4">
                  <div>
                    <h2 className="font-semibold text-default-800">Application Status & Admin Review</h2>
                    <p className="mt-1 text-sm text-default-500">Update the application workflow status and record review notes.</p>
                  </div>
                  <div className="grid gap-4 lg:grid-cols-[minmax(14rem,0.7fr)_minmax(20rem,1.3fr)]">
                    <label className="block text-sm font-medium text-default-700">
                      Application status
                      <SearchableSelect
                        value={selectedWorkflowStatus}
                        onChange={event => setSelectedWorkflowStatus(event.target.value as ReviewSelection)}
                        className="form-input mt-1.5 w-full"
                      >
                        {workflowStatuses.map(({ value, label }) => (
                          <option
                            key={value}
                            value={value}
                            disabled={!isWorkflowTransitionAllowed(workflowStatus, value, derivedPaymentStatus)}
                          >
                            {label}
                          </option>
                        ))}
                      </SearchableSelect>
                    </label>
                    <label className="block text-sm font-medium text-default-700">
                      Admin review notes
                      <textarea
                        value={adminNotes}
                        onChange={event => setAdminNotes(event.target.value)}
                        rows={4}
                        maxLength={5000}
                        placeholder="Add what is pending or what the applicant needs to provide..."
                        className="form-input mt-1.5 w-full"
                      />
                    </label>
                  </div>
                  <button type="button" disabled={isSavingWorkflow} onClick={() => void saveWorkflow()} className="btn bg-primary text-white disabled:opacity-60">
                    {isSavingWorkflow ? 'Saving...' : 'Save Review'}
                  </button>
                  {workflowMessage && <p role="status" className="text-sm text-default-600">{workflowMessage}</p>}
                </div>
              ) : activeTab === 'Activity History' ? (
                <div>
                  <h2 className="mb-4 font-semibold text-default-800">Admission Activity Timeline</h2>
                  {!workflowSummary ? (
                    <p className="text-sm text-default-500">Loading admission history...</p>
                  ) : workflowSummary.activity.length === 0 ? (
                    <p className="rounded-lg border border-default-200 p-4 text-sm text-default-500">No activity has been recorded yet.</p>
                  ) : (
                    <ol className="space-y-3">
                      {workflowSummary.activity.map((item, index) => (
                        <li key={`${item.date}-${item.status}-${index}`} className="flex gap-3 rounded-lg border border-default-200 p-3">
                          <span className="mt-1 size-2.5 shrink-0 rounded-full bg-primary" />
                          <div>
                            <p className="text-sm font-semibold text-default-800">{statusLabels[item.status] ?? item.status.replace(/_/g, ' ')}</p>
                            <p className="mt-0.5 text-[13px] text-default-500">{dateLabel(item.date)}{item.remarks ? ` · ${item.remarks}` : ''}</p>
                          </div>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              ) : null}
            </div>
          </section>
        </section>
      </main>
      {proofPaymentTarget && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/50 p-4"
          role="presentation"
          onMouseDown={event => {
            if (event.target === event.currentTarget) closePaymentProof();
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="student-payment-proof-title"
            className="my-auto w-full max-w-2xl rounded-2xl bg-white p-5 shadow-xl sm:p-7"
          >
            <div className="mb-5 flex items-start justify-between gap-4">
              <div>
                <h2 id="student-payment-proof-title" className="text-xl font-semibold text-default-900">
                  Review Offline Payment
                </h2>
                <p className="mt-1 text-sm text-default-500">
                  {application.applicationNo} · {application.name} · {(proofPaymentTarget.method || 'manual').replace(/_/g, ' ')} · {moneyLabel(Number(proofPaymentTarget.amount))}
                </p>
              </div>
              <button
                type="button"
                className="rounded-lg px-3 py-1 text-sm text-default-500 hover:bg-default-100"
                disabled={isProofReviewing || openingProofId === proofPaymentTarget.id}
                onClick={closePaymentProof}
              >
                Close
              </button>
            </div>

            {openingProofId === proofPaymentTarget.id && (
              <p className="py-10 text-center text-sm text-default-500">Loading payment proof...</p>
            )}
            {proofReviewError && (
              <p role="alert" className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                {proofReviewError}
              </p>
            )}
            {proofData && (
              proofData.mime_type.startsWith('image/') ? (
                <img
                  alt={`Payment proof for ${application.applicationNo}`}
                  className="max-h-[55vh] w-full rounded-xl border border-default-200 object-contain"
                  src={`data:${proofData.mime_type};base64,${proofData.content_base64}`}
                />
              ) : (
                <a
                  className="block rounded-xl border border-primary/20 bg-primary/5 p-4 text-sm font-medium text-primary underline"
                  href={`data:${proofData.mime_type};base64,${proofData.content_base64}`}
                  rel="noreferrer"
                  target="_blank"
                >
                  Open PDF proof: {proofData.file_name}
                </a>
              )
            )}
            {proofPaymentTarget.proof_review_status && (
              <p role="status" className="mt-4 rounded-lg border border-default-200 bg-default-50 px-3 py-2 text-sm text-default-700">
                Proof {proofPaymentTarget.proof_review_status}.
                {proofPaymentTarget.proof_review_note ? ` Review note: ${proofPaymentTarget.proof_review_note}` : ''}
              </p>
            )}
            <label className="mt-4 block text-sm font-medium text-default-700">
              Review note (optional)
              <textarea
                className="form-input mt-1.5 w-full"
                maxLength={1000}
                onChange={event => setProofReviewNote(event.target.value)}
                readOnly={proofPaymentTarget.status.toLowerCase() !== 'pending'}
                rows={3}
                value={proofReviewNote}
              />
            </label>
            {proofPaymentTarget.status.toLowerCase() === 'pending' && (
              <div className="mt-5 flex flex-col-reverse justify-end gap-2 sm:flex-row">
                <button
                  type="button"
                  className="btn border border-rose-200 text-rose-700 hover:bg-rose-50 disabled:opacity-60"
                  disabled={isProofReviewing || !proofData}
                  onClick={() => void reviewPaymentProof('rejected')}
                >
                  {isProofReviewing ? 'Saving review...' : 'Reject proof'}
                </button>
                <button
                  type="button"
                  className="btn bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-60"
                  disabled={isProofReviewing || !proofData}
                  onClick={() => void reviewPaymentProof('approved')}
                >
                  {isProofReviewing ? 'Saving review...' : 'Approve & verify payment'}
                </button>
              </div>
            )}
          </section>
        </div>
      )}
      {isPaymentModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setIsPaymentModalOpen(false); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="record-payment-title" className="w-full max-w-xl rounded-xl bg-white p-5 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 id="record-payment-title" className="text-lg font-semibold text-default-900">
                  Collect / Pay Remaining Fee
                </h2>
                <p className="text-[13px] text-default-500">
                  Pay full balance, next installment, or enter any custom partial amount — via Razorpay online, offline receipt, or defer with Pay Later.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsPaymentModalOpen(false)}
                className="rounded p-1 text-default-400 hover:bg-default-100 hover:text-default-700"
              >
                <LuX className="size-4" />
              </button>
            </div>

            {/* Balance Breakdown Strip */}
            <div className="mt-4 grid grid-cols-3 gap-2 rounded-lg border border-default-200 bg-default-50 p-3 text-xs">
              <div>
                <span className="block text-[11px] text-default-500">Remaining Balance</span>
                <span className="font-semibold text-orange-700">{moneyLabel(remainingCourseFees)}</span>
              </div>
              <div>
                <span className="block text-[11px] text-default-500">
                  {paymentCollectionMode === 'pay_later' ? 'Paying Now' : 'Amount Paying Now'}
                </span>
                <span className="font-semibold text-default-800">
                  {paymentCollectionMode === 'pay_later' ? moneyLabel(0) : moneyLabel(validPaymentAmount)}
                </span>
              </div>
              <div>
                <span className="block text-[11px] text-default-500">Balance Left After</span>
                <span className="font-semibold text-default-900">
                  {paymentCollectionMode === 'pay_later'
                    ? moneyLabel(remainingCourseFees)
                    : moneyLabel(projectedRemainingAfterPayment)}
                </span>
              </div>
            </div>

            {/* Collection Mode Cards (Matching Admission Form) */}
            <div className="mt-4 space-y-2">
              <span className="block text-xs font-semibold text-default-700">Payment Collection Option</span>
              <div className={`grid gap-2 ${paymentGateway?.is_active ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
                {paymentGateway?.is_active && (
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentError('');
                      setPaymentCollectionMode('razorpay');
                    }}
                    className={`rounded-lg border p-2.5 text-left transition ${
                      paymentCollectionMode === 'razorpay'
                        ? 'border-primary bg-blue-50/70 ring-1 ring-blue-600'
                        : 'border-default-200 bg-white hover:border-default-300'
                    }`}
                  >
                    <p className="text-xs font-semibold text-default-900">Razorpay Online</p>
                    <p className="mt-0.5 text-[11px] text-default-500">Pay via card, UPI, or netbanking</p>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setPaymentError('');
                    setPaymentCollectionMode('offline_now');
                  }}
                  className={`rounded-lg border p-2.5 text-left transition ${
                    paymentCollectionMode === 'offline_now'
                      ? 'border-primary bg-blue-50/70 ring-1 ring-blue-600'
                      : 'border-default-200 bg-white hover:border-default-300'
                  }`}
                >
                  <p className="text-xs font-semibold text-default-900">Offline Payment Now</p>
                  <p className="mt-0.5 text-[11px] text-default-500">Cash, UPI, Cheque, Card, Bank</p>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPaymentError('');
                    setPaymentCollectionMode('pay_later');
                  }}
                  className={`rounded-lg border p-2.5 text-left transition ${
                    paymentCollectionMode === 'pay_later'
                      ? 'border-amber-600 bg-amber-50/70 ring-1 ring-amber-600'
                      : 'border-default-200 bg-white hover:border-default-300'
                  }`}
                >
                  <p className="text-xs font-semibold text-default-900">Pay Later</p>
                  <p className="mt-0.5 text-[11px] text-default-500">Keep amount in Remaining Dues</p>
                </button>
              </div>
            </div>

            {paymentCollectionMode !== 'pay_later' ? (
              <div className="mt-4 grid gap-4">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-default-700">Amount to Pay / Custom Amount (INR)</span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {nextPayableInstallmentRemaining > 0 &&
                        Math.abs(nextPayableInstallmentRemaining - remainingCourseFees) > 0.01 && (
                          <button
                            type="button"
                            onClick={() => setPaymentAmount(String(nextPayableInstallmentRemaining))}
                            className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-default-800 hover:bg-blue-100"
                          >
                            Next Installment ({moneyLabel(nextPayableInstallmentRemaining)})
                          </button>
                        )}
                      <button
                        type="button"
                        onClick={() => setPaymentAmount(String(Math.round(remainingCourseFees * 100) / 100))}
                        className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 hover:bg-emerald-100"
                      >
                        Full Remaining ({moneyLabel(remainingCourseFees)})
                      </button>
                    </div>
                  </div>
                  <input
                    type="number"
                    min="0.01"
                    max={Math.min(remainingCourseFees, 100000000)}
                    step="0.01"
                    required
                    placeholder="Enter custom or installment amount"
                    className="form-input mt-1.5 w-full"
                    value={paymentAmount}
                    onChange={event => setPaymentAmount(event.target.value)}
                  />
                  {validPaymentAmount > 0 && validPaymentAmount < remainingCourseFees - 0.005 && (
                    <p className="mt-1 text-[11px] text-amber-700">
                      Partial payment: <b>{moneyLabel(projectedRemainingAfterPayment)}</b> will stay in Remaining Amount for later payment.
                    </p>
                  )}
                </div>

                <label className="text-xs font-semibold text-default-700">
                  Fee Component Allocation
                  <SearchableSelect
                    className="form-input mt-1.5 w-full"
                    value={paymentFeeComponentId}
                    onChange={event => setPaymentFeeComponentId(event.target.value)}
                  >
                    <option value="">Unallocated / General Course Fee</option>
                    {feeComponents.map(item => (
                      <option value={item.id} key={item.id}>{item.name}</option>
                    ))}
                  </SearchableSelect>
                </label>

                {paymentCollectionMode === 'offline_now' && (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="text-xs font-semibold text-default-700">
                      Payment Method
                      <SearchableSelect
                        className="form-input mt-1.5 w-full"
                        value={paymentMethod}
                        onChange={event => setPaymentMethod(event.target.value)}
                      >
                        {['cash', 'bank_transfer', 'cheque', 'upi', 'card', 'other'].map(method => (
                          <option key={method} value={method}>{method.replace('_', ' ').toUpperCase()}</option>
                        ))}
                      </SearchableSelect>
                    </label>
                    <label className="text-xs font-semibold text-default-700">
                      Transaction / Receipt Reference
                      <input
                        className="form-input mt-1.5 w-full"
                        maxLength={150}
                        value={paymentReference}
                        onChange={event => setPaymentReference(event.target.value)}
                        placeholder="UTR / Cheque / Receipt no."
                      />
                    </label>
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                No payment will be collected right now. The full remaining amount of <b>{moneyLabel(remainingCourseFees)}</b> will stay in pending dues so it can be collected later here, in Fees Collection, or via the Student Portal.
              </div>
            )}

            {paymentError && <p role="alert" className="mt-3 text-sm text-rose-600">{paymentError}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsPaymentModalOpen(false)}
                className="btn border border-default-200 bg-white"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  isSavingPayment ||
                  (paymentCollectionMode !== 'pay_later' && (!Number(paymentAmount) || Number(paymentAmount) <= 0))
                }
                onClick={() => void savePayment()}
                className="btn bg-primary text-white disabled:opacity-60"
              >
                {isSavingPayment
                  ? 'Processing...'
                  : paymentCollectionMode === 'razorpay'
                    ? `Pay ${moneyLabel(validPaymentAmount)} via Razorpay`
                    : paymentCollectionMode === 'pay_later'
                      ? 'Keep as Pay Later'
                      : `Save Offline Payment (${moneyLabel(validPaymentAmount)})`}
              </button>
            </div>
          </section>
        </div>
      )}
      {isCancelModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setIsCancelModalOpen(false); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="cancel-admission-title" className="w-full max-w-lg rounded-xl bg-white p-5 shadow-xl">
            <h2 id="cancel-admission-title" className="text-lg font-semibold text-default-900">Cancel / Withdraw Admission</h2>
            <p className="mt-1 text-[13px] text-default-500">
              Cancelling this admission deactivates any linked student &amp; batch enrollment and releases the batch seat. Any paid fees can be refunded from the Fees &amp; Payments tab.
            </p>
            <div className="mt-4 grid gap-4">
              <label className="text-sm font-medium">Status to apply
                <SearchableSelect className="form-input mt-1.5 w-full" value={cancelTargetStatus} onChange={event => setCancelTargetStatus(event.target.value as 'withdrawn' | 'rejected')}>
                  <option value="withdrawn">Withdrawn / Cancelled</option>
                  <option value="rejected">Rejected</option>
                </SearchableSelect>
              </label>
              <label className="text-sm font-medium">Cancellation reason
                <SearchableSelect className="form-input mt-1.5 w-full" value={cancelReason} onChange={event => setCancelReason(event.target.value as typeof cancelReason)}>
                  <option value="student_withdrawal">Student requested withdrawal</option>
                  <option value="document_verification_failed">Document verification issue / failed</option>
                  <option value="admission_cancelled">Cancelled by institution</option>
                  <option value="other">Other</option>
                </SearchableSelect>
              </label>
              <label className="text-sm font-medium">Notes / Remarks
                <textarea rows={3} maxLength={2000} className="form-input mt-1.5 w-full" value={cancelNotes} onChange={event => setCancelNotes(event.target.value)} placeholder="Provide reason or verification issue details..." />
              </label>
            </div>
            {cancelError && <p role="alert" className="mt-3 text-sm text-rose-600">{cancelError}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setIsCancelModalOpen(false)} className="btn border border-default-200 bg-white">Back</button>
              <button type="button" disabled={isCancelling || cancelNotes.trim().length < 3} onClick={() => void submitCancellation()} className="btn bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-60">
                {isCancelling ? 'Cancelling...' : 'Confirm Cancellation'}
              </button>
            </div>
          </section>
        </div>
      )}
      {refundPaymentTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setRefundPaymentTarget(null); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="issue-refund-title" className="w-full max-w-lg rounded-xl bg-white p-5 shadow-xl">
            <h2 id="issue-refund-title" className="text-lg font-semibold text-default-900">Issue Fee Refund</h2>
            <p className="mt-1 text-[13px] text-default-500">
              Original payment: <b>{moneyLabel(Number(refundPaymentTarget.amount))}</b> ({refundPaymentTarget.provider === 'razorpay' ? 'Razorpay Online' : refundPaymentTarget.method || 'Manual'}) · Remaining refundable: <b>{moneyLabel(Math.max(0, Number(refundPaymentTarget.amount) - Number(refundPaymentTarget.refunded_amount || 0)))}</b>
            </p>
            <div className="mt-4 grid gap-4">
              <label className="text-sm font-medium">Refund Amount (INR)
                <input type="number" min="0.01" max={Math.min(100000000, Math.max(0, Number(refundPaymentTarget.amount) - Number(refundPaymentTarget.refunded_amount || 0)))} step="0.01" className="form-input mt-1.5 w-full" value={refundAmount} onChange={event => setRefundAmount(event.target.value)} />
              </label>
              <label className="text-sm font-medium">Refund Mode
                <SearchableSelect className="form-input mt-1.5 w-full" value={refundMode} onChange={event => setRefundMode(event.target.value as typeof refundMode)}>
                  {refundPaymentTarget.provider === 'razorpay' && refundPaymentTarget.reference && (
                    <option value="razorpay">Razorpay Automatic Refund</option>
                  )}
                  <option value="bank_transfer">Bank Transfer (NEFT / IMPS)</option>
                  <option value="upi">UPI</option>
                  <option value="cash">Cash</option>
                  <option value="cheque">Cheque</option>
                  <option value="other">Other</option>
                </SearchableSelect>
              </label>
              <label className="text-sm font-medium">Reason
                <SearchableSelect className="form-input mt-1.5 w-full" value={refundReason} onChange={event => setRefundReason(event.target.value as typeof refundReason)}>
                  <option value="student_withdrawal">Student Withdrawal / Cancellation</option>
                  <option value="document_verification_failed">Document Verification Issue</option>
                  <option value="admission_cancelled">Admission Cancelled by Institute</option>
                  <option value="duplicate_payment">Duplicate Payment</option>
                  <option value="other">Other</option>
                </SearchableSelect>
              </label>
              {refundMode !== 'razorpay' && (
                <label className="text-sm font-medium">Manual Reference / UTR
                  <input maxLength={100} className="form-input mt-1.5 w-full" value={refundReference} onChange={event => setRefundReference(event.target.value)} placeholder="UTR / Cheque / Receipt number" />
                </label>
              )}
              <label className="text-sm font-medium">Notes
                <textarea rows={2} maxLength={2000} className="form-input mt-1.5 w-full" value={refundNotes} onChange={event => setRefundNotes(event.target.value)} placeholder="Optional refund breakdown or policy note..." />
              </label>
            </div>
            {refundError && <p role="alert" className="mt-3 text-sm text-rose-600">{refundError}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setRefundPaymentTarget(null)} className="btn border border-default-200 bg-white">Cancel</button>
              <button type="button" disabled={isSavingRefund || !Number(refundAmount) || Number(refundAmount) <= 0} onClick={() => void submitRefund()} className="btn bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-60">
                {isSavingRefund ? 'Processing...' : refundMode === 'razorpay' ? 'Process Razorpay Refund' : 'Record Refund'}
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
};

export default Index;
