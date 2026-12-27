import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import SearchableSelect from '@/components/SearchableSelect';
import { ArrowLeft, BookOpen, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, CreditCard, Download, FileText, GraduationCap, ImagePlus, LoaderCircle, Pencil, Plus, Printer, Save, Search, Trash2, UserRound, Users, WalletCards } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import StudentPortalPage from '@/pages/auth/student-portal/StudentPortalPage';
import { API_BASE_URL } from '@/config/axios.config';
import {
  cancelStudentPortalPaymentOrder,
  createStudentPortalPaymentOrder,
  getStudentPortalProfile,
  removeStudentPortalDocument,
  saveStudentPayLaterPlan,
  submitStudentWithdrawalRequest,
  updateStudentPortalProfile,
  verifyStudentPortalPayment,
} from '@/store/studentStore';
import type {
  StudentLoginResult,
  StudentPortalAcademicRecord as AcademicRecord,
  StudentPortalDocumentType as DocumentType,
  StudentPortalProfileFieldErrors as ProfileFieldErrors,
  StudentPortalProfileForm as ProfileForm,
  StudentPortalProfileOverviewTab as ProfileOverviewTab,
  StudentPortalProfileResponse as ProfileResponse,
  StudentPortalProfileTab as ProfileTab,
  StudentPortalRazorpayCheckout as RazorpayCheckout,
  StudentPortalTransactionStatusFilter as TransactionStatusFilter,
} from '@/interfaces/studentInterface';
import { downloadRenderedDocumentPdf, renderDocumentHtmlTemplate } from '@/utils/documentTemplateRenderer';

const legacyDefaultAcademicRecordLabels = new Set([
  '10th / SSC',
  '12th / HSC',
  'Graduation / Degree',
  'Post Graduation / Other',
]);

const profileEditSections = [
  { id: 'personal-information', title: 'Personal Information', icon: UserRound },
  { id: 'course-batch', title: 'Course & Batch', icon: BookOpen },
  { id: 'guardian-address', title: 'Guardian & Address', icon: Users },
  { id: 'academic-details', title: 'Academic Details', icon: GraduationCap },
  { id: 'documents-declaration', title: 'Documents & Declaration', icon: FileText },
] as const;

const installmentCadenceLabels: Record<string, string> = {
  monthly: 'Monthly',
  quarterly: 'Quarterly',
  half_yearly: 'Half-Yearly',
  custom: 'Custom Schedule',
};

const formatInstallmentDate = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const getInstallmentAmounts = (
  total: number,
  count: number,
  customAmounts?: number[],
  downPaymentAmount?: number | null,
) => {
  const safeTotal = Math.round(Math.max(0, total) * 100) / 100;
  const validCustomAmounts = customAmounts?.length === count &&
    customAmounts.every(amount => Number.isFinite(amount) && amount >= 0) &&
    Math.abs(customAmounts.reduce((sum, amount) => sum + amount, 0) - safeTotal) <= 1;
  if (validCustomAmounts) return customAmounts!.map(amount => Math.round(amount * 100) / 100);

  const downPayment = Number(downPaymentAmount || 0);
  if (downPayment > 0 && downPayment < safeTotal && count > 1) {
    const remaining = Math.round((safeTotal - downPayment) * 100);
    const base = Math.floor(remaining / (count - 1));
    const remainder = remaining % (count - 1);
    return [
      Math.round(downPayment * 100) / 100,
      ...Array.from({ length: count - 1 }, (_, index) => (base + (index < remainder ? 1 : 0)) / 100),
    ];
  }

  const totalPaise = Math.round(safeTotal * 100);
  const base = Math.floor(totalPaise / count);
  const remainder = totalPaise % count;
  return Array.from({ length: count }, (_, index) => (base + (index < remainder ? 1 : 0)) / 100);
};

const getRazorpayCheckout = () => (window as Window & { Razorpay?: RazorpayCheckout }).Razorpay;

const loadRazorpayCheckout = async (): Promise<boolean> => {
  if (getRazorpayCheckout()) return true;
  return new Promise(resolve => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve(Boolean(getRazorpayCheckout()));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
};

const documentFields: Array<{ type: DocumentType; label: string }> = [
  { type: 'student_photo', label: 'Recent photograph' },
  { type: 'identity_proof', label: 'Identity proof' },
  { type: 'academic_record', label: 'Previous marksheet / certificate' },
  { type: 'other_document', label: 'Transfer / other document' },
];

const encodeFile = (file: File): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => {
    const result = String(reader.result || '');
    resolve(result.includes(',') ? result.slice(result.indexOf(',') + 1) : result);
  };
  reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
  reader.readAsDataURL(file);
});

const getFileMimeType = (file: File): string => {
  if (file.type) return file.type;
  const extension = file.name.split('.').pop()?.toLowerCase();
  if (extension === 'jpg' || extension === 'jpeg') return 'image/jpeg';
  if (extension === 'png') return 'image/png';
  if (extension === 'pdf') return 'application/pdf';
  return '';
};

const emptyForm: ProfileForm = {
  student_name: '', date_of_birth: '', gender: '', phone: '', email: '',
  course_id: '', branch_id: '', batch_id: '', mode: 'offline',
  guardian_name: '', guardian_phone: '', guardian_email: '', address: '',
  city: '', state: '', pincode: '', previous_school: '', previous_marks: '', remarks: '',
  academic_year: '', admission_date: '', roll_number: '', blood_group: '', religion: '',
  category: '', caste: '', mother_tongue: '', languages_known: '',
  guardian_relationship: '', guardian_occupation: '', father_name: '', mother_name: '',
  permanent_address: '', academic_records: [],
};

const isValidProfileDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};

const isValidProfileEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const isUuid = (value: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

const validateProfileForm = (form: ProfileForm): ProfileFieldErrors => {
  const errors: ProfileFieldErrors = {};
  const studentName = form.student_name.trim();
  const studentEmail = form.email.trim();
  const guardianEmail = form.guardian_email.trim();

  if (studentName.length < 2) errors.student_name = 'Enter a student name with at least 2 characters.';
  else if (studentName.length > 150) errors.student_name = 'Student name cannot exceed 150 characters.';
  if (!isValidProfileDate(form.date_of_birth)) errors.date_of_birth = 'Enter a valid date of birth.';
  if (!form.gender.trim()) errors.gender = 'Select a gender.';
  if (!/^\d{10}$/.test(form.phone.trim())) errors.phone = 'Enter a valid 10-digit contact number.';
  if (!studentEmail) errors.email = 'Student email address is required.';
  else if (!isValidProfileEmail(studentEmail)) errors.email = 'Enter a valid email address.';
  else if (studentEmail.length > 150) errors.email = 'Email address cannot exceed 150 characters.';
  if (!isUuid(form.course_id)) errors.course_id = 'Select a valid course / programme.';
  if (form.branch_id && !isUuid(form.branch_id)) errors.branch_id = 'The saved branch is invalid. Contact the institute to correct it.';
  if (form.batch_id && !isUuid(form.batch_id)) errors.batch_id = 'The saved batch is invalid. Contact the institute to correct it.';
  if (!['offline', 'online', 'hybrid'].includes(form.mode)) errors.mode = 'Select a valid study mode.';
  if (form.admission_date && !isValidProfileDate(form.admission_date.slice(0, 10))) {
    errors.admission_date = 'The saved admission date is invalid. Contact the institute to correct it.';
  }
  if ((form.roll_number || '').trim().length > 50) {
    errors.roll_number = 'The saved roll number exceeds 50 characters. Contact the institute to correct it.';
  }
  if (form.guardian_name.trim().length < 2) {
    errors.guardian_name = 'Enter a guardian name with at least 2 characters.';
  }
  if (!/^\d{10}$/.test(form.guardian_phone.trim())) {
    errors.guardian_phone = 'Enter a valid 10-digit guardian contact number.';
  }
  if (guardianEmail && !isValidProfileEmail(guardianEmail)) {
    errors.guardian_email = 'Enter a valid guardian email address.';
  } else if (guardianEmail.length > 150) {
    errors.guardian_email = 'Guardian email cannot exceed 150 characters.';
  }
  if (!form.city.trim()) errors.city = 'Enter a city.';

  return errors;
};

const fieldClass = 'form-input w-full';

const Field = ({
  label,
  children,
  error,
  errorId,
}: {
  label: string;
  children: ReactNode;
  error?: string;
  errorId?: string;
}) => (
  <div>
    <label className="block text-sm font-medium text-default-800">
      {label}
      <span className="mt-2 block">{children}</span>
    </label>
    {error && <p id={errorId} className="mt-1 text-xs text-danger" role="alert">{error}</p>}
  </div>
);

const ProfileOverviewField = ({ label, value }: { label: string; value?: string | null }) => (
  <div>
    <dt className="text-xs text-default-500">{label}</dt>
    <dd className="mt-1 break-words text-sm font-medium text-default-800">{value?.trim() || '—'}</dd>
  </div>
);

const formatProfileDate = (value?: string | null): string => {
  if (!value) return '—';
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
};

const normalizeAcademicRecords = (records: AcademicRecord[]) =>
  records.filter(record => {
    const hasDetails = Boolean(
      record.institute_name.trim() || record.passing_year.trim() || record.grade.trim(),
    );
    return hasDetails || !legacyDefaultAcademicRecordLabels.has(record.exam_passed.trim());
  });

const getDisplayedAcademicRecords = (records: AcademicRecord[]) =>
  normalizeAcademicRecords(records).filter(record =>
    Boolean(
      record.exam_passed.trim() ||
      record.institute_name.trim() ||
      record.passing_year.trim() ||
      record.grade.trim(),
    ),
  );

const getDocumentTypeLabel = (storageKey: string) => {
  switch (storageKey.split('/')[2]) {
    case 'student_photo':
      return 'Student profile photo';
    case 'identity_proof':
      return 'Identity proof';
    case 'academic_record':
      return 'Previous marksheet / certificate';
    case 'other_document':
      return 'Transfer / migration / other certificate';
    default:
      return 'Document';
  }
};

const transactionStatusOptions: Array<{ value: TransactionStatusFilter; label: string }> = [
  { value: 'all', label: 'All statuses' },
  { value: 'paid', label: 'Paid' },
  { value: 'pending', label: 'Pending' },
  { value: 'failed', label: 'Failed' },
  { value: 'refunded', label: 'Refunded' },
];

const successfulTransactionStatuses = ['paid', 'succeeded', 'completed', 'captured'];

const getTransactionStatusCategory = (status: string): Exclude<TransactionStatusFilter, 'all'> => {
  const normalizedStatus = status.toLowerCase();
  if (['refunded', 'partially_refunded'].includes(normalizedStatus)) return 'refunded';
  if (successfulTransactionStatuses.includes(normalizedStatus)) return 'paid';
  if (['failed', 'cancelled', 'canceled'].includes(normalizedStatus)) return 'failed';
  return 'pending';
};

const downloadStudentPaymentReceipt = (
  payment: ProfileResponse['payments'][number],
  student: ProfileResponse['student'],
) => {
  const receiptNumber = `RCP-${payment.id.slice(0, 8).toUpperCase()}`;
  const dateValue = payment.paid_at || payment.created_at;
  const parsedDate = new Date(dateValue);
  const paymentDate = Number.isNaN(parsedDate.getTime()) ? dateValue : parsedDate.toLocaleString('en-IN');
  const method = payment.method?.replace(/_/g, ' ') || 'Online';
  const paymentMode = payment.reference ? `${method} · Reference: ${payment.reference}` : method;
  const receiptHtml = renderDocumentHtmlTemplate(
    '<div style="font-family:Arial,sans-serif;"><h2>{{institute_name}} — FEE PAYMENT RECEIPT</h2><p><strong>Receipt No:</strong> {{receipt_no}}</p><p><strong>Date:</strong> {{payment_date}}</p><p><strong>Student:</strong> {{student_name}} ({{student_id}})</p><p><strong>Course / Fee:</strong> {{course_name}}</p><p><strong>Amount Paid:</strong> {{amount}}</p><p><strong>Payment Method:</strong> {{payment_mode}}</p><p><strong>Roll Number:</strong> {{roll_number}}</p><p style="margin-top:24px;text-align:right;"><strong>{{signatory}}</strong></p></div>',
    {
      institute_name: student.institute_name || 'Educational Institute',
      student_name: student.student_name || student.name,
      student_id: student.application_no,
      roll_number: student.roll_number,
      course_name: payment.fee_component || student.course_name || 'Course Fee',
      receipt_no: receiptNumber,
      amount: `${payment.currency || 'INR'} ${Number(payment.amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      payment_mode: paymentMode,
      payment_date: paymentDate,
      signatory: 'Accounts Department',
    },
  );
  downloadRenderedDocumentPdf({
    fileName: `${receiptNumber}.pdf`,
    instituteName: student.institute_name || 'Educational Institute',
    documentTitle: 'Fee Payment Receipt',
    renderedHtml: receiptHtml,
  });
};

const StudentProfile = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const activeTab: ProfileTab = location.pathname === '/student/profile/fees'
    ? 'fees'
    : location.pathname === '/student/profile/transactions'
      ? 'transactions'
      : 'profile';
  const [overviewTab, setOverviewTab] = useState<ProfileOverviewTab>('personal');
  const isEditing = location.pathname === '/student/profile/update';
  const [activeEditSection, setActiveEditSection] = useState<string>(profileEditSections[0].id);
  const [paymentOption, setPaymentOption] = useState<'full' | 'installments'>('full');
  const [installmentCount, setInstallmentCount] = useState(3);
  const [installmentCadence, setInstallmentCadence] = useState('monthly');
  const [paymentMethod, setPaymentMethod] = useState<'online' | 'offline' | 'pay_later'>('online');
  const [payLaterDate, setPayLaterDate] = useState('');
  const [showOfflineInstructions, setShowOfflineInstructions] = useState(false);
  const [paymentProcessing, setPaymentProcessing] = useState(false);
  const [transactionSearch, setTransactionSearch] = useState('');
  const [transactionStatusFilter, setTransactionStatusFilter] = useState<TransactionStatusFilter>('all');
  const [transactionMethodFilter, setTransactionMethodFilter] = useState('all');
  const [transactionPage, setTransactionPage] = useState(1);
  const [transactionPageSize, setTransactionPageSize] = useState(10);
  const [paymentNotice, setPaymentNotice] = useState('');
  const [profile, setProfile] = useState<ProfileResponse | null>(null);
  const [form, setForm] = useState<ProfileForm>(emptyForm);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<ProfileFieldErrors>({});
  const [success, setSuccess] = useState('');
  const [showWithdrawForm, setShowWithdrawForm] = useState(false);
  const [withdrawReason, setWithdrawReason] = useState('');
  const [withdrawing, setWithdrawing] = useState(false);
  const [photoPreview, setPhotoPreview] = useState('');
  const [profilePhotoLoadFailed, setProfilePhotoLoadFailed] = useState(false);
  const [files, setFiles] = useState<Record<DocumentType, File | null>>({
    student_photo: null,
    identity_proof: null,
    academic_record: null,
    other_document: null,
  });

  const payments = profile?.payments || [];
  const transactionCounts = payments.reduce((counts, payment) => {
    counts[getTransactionStatusCategory(payment.status)] += 1;
    counts.total += 1;
    return counts;
  }, { total: 0, paid: 0, pending: 0, failed: 0, refunded: 0 });
  const installmentPlanOptions = useMemo(() => {
    const config = profile?.course_installment_config;
    if (config?.allow_installments === false) return [];
    const allowedCadences = config?.allowed_cadences || (config ? [] : ['monthly']);
    const countMap = config?.installment_counts_by_cadence || (config ? {} : { monthly: [3, 6, 12] });
    return allowedCadences.flatMap(cadence =>
      (countMap[cadence] || [])
        .filter(count => Number.isInteger(count) && count >= 2 && count <= 24)
        .map(count => ({ cadence, count })),
    );
  }, [profile?.course_installment_config]);
  const availablePaymentMethods = Array.from(
    new Set(payments.map(payment => (payment.method || 'unknown').toLowerCase())),
  );
  useEffect(() => {
    if (installmentPlanOptions.length === 0) {
      setPaymentOption('full');
      return;
    }
    const savedSummary = profile?.fee_summary;
    const currentPlan = savedSummary && savedSummary.net_paid > 0.005
      ? installmentPlanOptions.find(option =>
        option.cadence === savedSummary.cadence && option.count === savedSummary.installment_count,
      )
      : undefined;
    const selectedPlan = installmentPlanOptions.find(option =>
      option.cadence === installmentCadence && option.count === installmentCount,
    );
    const nextPlan = currentPlan || selectedPlan || installmentPlanOptions[0];
    if (nextPlan) {
      setInstallmentCadence(nextPlan.cadence);
      setInstallmentCount(nextPlan.count);
    }
  }, [installmentPlanOptions, installmentCadence, installmentCount, profile?.fee_summary]);
  const normalizedTransactionSearch = transactionSearch.trim().toLowerCase();
  const filteredTransactions = payments.filter(payment => {
    const statusCategory = getTransactionStatusCategory(payment.status);
    const normalizedMethod = (payment.method || 'unknown').toLowerCase();
    const searchableText = [
      payment.reference,
      payment.id,
      payment.fee_component,
      payment.method,
      payment.status,
    ].filter(Boolean).join(' ').toLowerCase();
    return (!normalizedTransactionSearch || searchableText.includes(normalizedTransactionSearch))
      && (transactionStatusFilter === 'all' || statusCategory === transactionStatusFilter)
      && (transactionMethodFilter === 'all' || normalizedMethod === transactionMethodFilter);
  });
  const transactionPageCount = Math.max(1, Math.ceil(filteredTransactions.length / transactionPageSize));
  const currentTransactionPage = Math.min(transactionPage, transactionPageCount);
  const transactionStartIndex = (currentTransactionPage - 1) * transactionPageSize;
  const paginatedTransactions = filteredTransactions.slice(
    transactionStartIndex,
    transactionStartIndex + transactionPageSize,
  );
  const firstVisiblePage = Math.max(1, Math.min(currentTransactionPage - 2, transactionPageCount - 4));
  const visiblePageNumbers = Array.from(
    { length: Math.min(5, transactionPageCount) },
    (_, index) => firstVisiblePage + index,
  );

  useEffect(() => {
    let active = true;
    getStudentPortalProfile()
      .then(profileData => {
        if (!active) return;
        setProfile(profileData);
        setPaymentMethod(profileData.payment_gateway_available ? 'online' : 'offline');
        setForm({ ...emptyForm, ...profileData.student,
          // The API exposes the applicant's name as `name`; the editable form
          // uses `student_name`. Keep the required field populated on upload.
          student_name: profileData.student.student_name || profileData.student.name || '',
          branch_id: profileData.student.branch_id || '',
          batch_id: profileData.student.batch_id || '',
          guardian_email: profileData.student.guardian_email || '',
          academic_records: normalizeAcademicRecords(
            profileData.student.academic_records || [],
          ),
        });
      })
      .catch(reason => {
        if (!active) return;
        setError(reason instanceof Error ? reason.message : 'Unable to load your admission profile.');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const updateField = <K extends keyof ProfileForm>(field: K, value: ProfileForm[K]) => {
    setForm(current => ({ ...current, [field]: value }));
    setFieldErrors(current => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
    setError('');
    setSuccess('');
  };

  const fieldErrorProps = (field: keyof ProfileForm) => ({
    'aria-invalid': Boolean(fieldErrors[field]),
    'aria-describedby': fieldErrors[field] ? `student-profile-${field}-error` : undefined,
  });

  const navigateToEditSection = (sectionId: string) => {
    setActiveEditSection(sectionId);
    document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const updateAcademicRecord = (index: number, field: keyof AcademicRecord, value: string) => {
    updateField('academic_records', form.academic_records.map((record, rowIndex) =>
      rowIndex === index ? { ...record, [field]: value } : record,
    ));
  };

  const studentNameParts = form.student_name.trim().split(/\s+/);
  const studentFirstName = studentNameParts[0] || '';
  const studentLastName = studentNameParts.slice(1).join(' ');
  const photoDocument = profile?.documents.find(document => document.storage_key.split('/')[2] === 'student_photo');
  const photoUrl = photoDocument
    ? `${API_BASE_URL.replace(/\/api\/?$/, '')}/${photoDocument.storage_key.split('/').map(encodeURIComponent).join('/')}`
    : '';
  const displayedAcademicRecords = getDisplayedAcademicRecords(profile?.student.academic_records || []);
  useEffect(() => {
    setProfilePhotoLoadFailed(false);
  }, [photoUrl]);

  const academicYearOptions = Array.from({ length: 5 }, (_, index) => {
    const year = new Date().getFullYear() + index - 1;
    return `${year}-${year + 1}`;
  });

  const selectDocumentFile = (type: DocumentType, input: HTMLInputElement) => {
    const selected = input.files?.[0] || null;
    const otherBytes = documentFields.reduce(
      (total, field) => field.type === type ? total : total + (files[field.type]?.size || 0),
      0,
    );
    if (selected && otherBytes + selected.size > 4 * 1024 * 1024) {
      setError('The combined document upload limit is 4 MB.');
      input.value = '';
      return;
    }
    const allowedMimeTypes = type === 'student_photo'
      ? ['image/jpeg', 'image/png']
      : ['image/jpeg', 'image/png', 'application/pdf'];
    if (selected && !allowedMimeTypes.includes(getFileMimeType(selected))) {
      setError('Documents must be JPG, PNG, or PDF files.');
      input.value = '';
      return;
    }
    setFiles(current => ({ ...current, [type]: selected }));
    if (type === 'student_photo') {
      if (!selected) {
        setPhotoPreview('');
      } else {
        const reader = new FileReader();
        reader.onload = () => setPhotoPreview(String(reader.result || ''));
        reader.onerror = () => setError(`Could not preview ${selected.name}.`);
        reader.readAsDataURL(selected);
        setFieldErrors(current => {
          const next = { ...current };
          delete next.student_photo;
          return next;
        });
      }
    }
    setError('');
  };

  const saveProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const validationErrors = validateProfileForm(form);
    if (!files.student_photo && !photoDocument) {
      validationErrors.student_photo = 'Upload a student profile photo before saving.';
    }
    setFieldErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) {
      setError('');
      return;
    }
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const documents = await Promise.all(documentFields.flatMap(({ type }) => {
        const file = files[type];
        if (!file) return [];
        return [encodeFile(file).then(content_base64 => ({
          name: file.name,
          mime_type: getFileMimeType(file),
          document_type: type,
          content_base64,
        }))];
      }));
      const mutationResult = await updateStudentPortalProfile({ ...form, documents });
      const updated = mutationResult.data;
      setProfile(updated);
      setForm({ ...emptyForm, ...updated.student,
        student_name: updated.student.student_name || updated.student.name || '',
        branch_id: updated.student.branch_id || '',
        batch_id: updated.student.batch_id || '',
        guardian_email: updated.student.guardian_email || '',
        academic_records: normalizeAcademicRecords(updated.student.academic_records || []),
      });
      const savedStudent = JSON.parse(localStorage.getItem('studentUser') || '{}') as Partial<StudentLoginResult>;
      localStorage.setItem('studentUser', JSON.stringify({
        ...savedStudent,
        name: updated.student.name,
        email: updated.student.email,
        phone: updated.student.phone,
        application_no: updated.student.application_no,
        application_status: updated.student.application_status,
        course_name: updated.student.course_name,
        branch_name: updated.student.branch_name,
        batch_name: updated.student.batch_name,
      }));
      setSuccess(mutationResult.message || 'Your profile was updated.');
      setFiles({ student_photo: null, identity_proof: null, academic_record: null, other_document: null });
      setPhotoPreview('');
      navigate('/student/profile', { replace: true });
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'Unable to save your profile.');
    } finally {
      setSaving(false);
    }
  };

  const removeDocument = async (type: DocumentType) => {
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const mutationResult = await removeStudentPortalDocument(type);
      setProfile(mutationResult.data);
      setFiles(current => ({ ...current, [type]: null }));
      if (type === 'student_photo') {
        setPhotoPreview('');
        setFieldErrors(current => ({
          ...current,
          student_photo: 'Upload a student profile photo before saving.',
        }));
      }
      setSuccess(mutationResult.message || 'Document removed successfully.');
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'Unable to remove the document.');
    } finally {
      setSaving(false);
    }
  };

  const submitWithdrawalRequest = async () => {
    setWithdrawing(true);
    setError('');
    setSuccess('');
    try {
      const mutationResult = await submitStudentWithdrawalRequest(withdrawReason);
      setProfile(mutationResult.data);
      setShowWithdrawForm(false);
      setWithdrawReason('');
      setSuccess(mutationResult.message || 'Cancellation request submitted.');
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'Unable to submit cancellation request.');
    } finally {
      setWithdrawing(false);
    }
  };

  const startPayment = async (student: StudentLoginResult) => {
    if (!profile) return;
    setError('');
    setSuccess('');
    setPaymentNotice('');
    if (paymentMethod === 'pay_later') {
      if (paymentOption !== 'installments') {
        setError('Pay later is available when paying in installments.');
        return;
      }
      if (!payLaterDate || payLaterDate < formatInstallmentDate(new Date())) {
        setError('Choose a pay-by date that is today or later.');
        return;
      }
      setPaymentProcessing(true);
      try {
        const mutationResult = await saveStudentPayLaterPlan({
          payment_option: paymentOption,
          installment_count: installmentCount,
          installment_cadence: installmentCadence,
          pay_by_date: payLaterDate,
        });
        setProfile(mutationResult.data);
        setPaymentNotice(mutationResult.message || 'Pay-by date saved. No payment has been taken.');
      } catch (reason: unknown) {
        setError(reason instanceof Error ? reason.message : 'Unable to save the pay-by date.');
      } finally {
        setPaymentProcessing(false);
      }
      return;
    }
    if (paymentMethod === 'offline') {
      setShowOfflineInstructions(current => !current);
      return;
    }

    setPaymentProcessing(true);
    let orderId = '';
    let verificationStarted = false;
    try {
      if (!await loadRazorpayCheckout()) {
        throw new Error('Unable to load Razorpay checkout. Check your internet connection and try again.');
      }
      const order = await createStudentPortalPaymentOrder({
        payment_option: paymentOption,
        installment_count: installmentCount,
        installment_cadence: installmentCadence,
      });
      orderId = order.order_id;
      const Razorpay = getRazorpayCheckout();
      if (!Razorpay) throw new Error('Razorpay checkout did not initialize. Please try again.');

      const checkout = new Razorpay({
        key: order.key_id,
        amount: order.amount,
        currency: order.currency,
        name: order.institute_name || student.institute_name,
        description: order.description,
        order_id: order.order_id,
        prefill: order.prefill,
        theme: { color: '#2563eb' },
        handler: result => {
          verificationStarted = true;
          void verifyStudentPortalPayment(result).then(mutationResult => {
            const updatedProfile = mutationResult.data;
            setProfile(updatedProfile);
            const savedStudent = JSON.parse(localStorage.getItem('studentUser') || '{}') as Partial<StudentLoginResult>;
            localStorage.setItem('studentUser', JSON.stringify({
              ...savedStudent,
              application_status: updatedProfile.student.application_status,
            }));
            window.dispatchEvent(new Event('student-status-updated'));
            setSuccess(mutationResult.message || 'Payment completed successfully.');
          }).catch(reason => {
            setError(reason instanceof Error ? reason.message : 'Unable to verify the payment.');
          }).finally(() => setPaymentProcessing(false));
        },
        modal: {
          ondismiss: () => {
            if (orderId && !verificationStarted) {
              void cancelStudentPortalPaymentOrder(orderId).catch(() => undefined);
            }
            setPaymentProcessing(false);
          },
        },
      });
      checkout.open();
    } catch (reason: unknown) {
      if (orderId && !verificationStarted) {
        void cancelStudentPortalPaymentOrder(orderId).catch(() => undefined);
      }
      setError(reason instanceof Error ? reason.message : 'Unable to start the payment.');
      setPaymentProcessing(false);
    }
  };

  return (
    <StudentPortalPage
      title={isEditing ? 'Update Profile' : activeTab === 'profile' ? 'Profile Details' : activeTab === 'fees' ? 'Fees & Payments' : activeTab === 'transactions' ? 'Payment History & Receipts' : 'Profile Details'}
      description={isEditing ? 'Update the information submitted with your application.' : activeTab === 'profile' ? 'Review the information you submitted with your application.' : undefined}
    >
      {student => (
        <div className="space-y-5">
          {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
          {success && <p role="status" className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700"><CheckCircle2 className="size-4" />{success}</p>}
          {profile && profile.documents.some(doc => doc.verification.toLowerCase() === 'rejected') && (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              <div>
                <p className="font-semibold">Document verification requires your attention</p>
                <p className="text-xs text-amber-800">One or more uploaded documents were rejected during review. Please re-upload corrected files or contact admissions.</p>
              </div>
              <button type="button" onClick={() => { setActiveEditSection('documents-declaration'); navigate('/student/profile/update'); }} className="btn btn-sm bg-amber-600 text-white hover:bg-amber-700">
                Re-upload Documents
              </button>
            </div>
          )}
          {profile && profile.student.application_status.toLowerCase() === 'fee_paid' && (
            <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
              <p className="font-semibold">Fee Received — Provisional Admission</p>
              <p className="text-xs text-blue-800">Your fee payment has been received. Your admission will be confirmed once the institute completes document verification.</p>
            </div>
          )}
          {profile && profile.student.application_status.toLowerCase() === 'approved' && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
              <p className="font-semibold">Admission Approved</p>
              <p className="text-xs text-emerald-800">Your application is approved. You can now access your enrolled courses from the student portal.</p>
            </div>
          )}
          {profile && ['withdrawn', 'rejected'].includes(profile.student.application_status.toLowerCase()) && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">
              <p className="font-semibold">Admission {profile.student.application_status.toLowerCase() === 'withdrawn' ? 'Cancelled / Withdrawn' : 'Rejected'}</p>
              {profile.student.withdrawal_reason && (
                <p className="text-xs text-rose-800">Reason: {profile.student.withdrawal_reason}</p>
              )}
            </div>
          )}
          {profile && profile.student.withdrawal_requested && !['withdrawn', 'rejected'].includes(profile.student.application_status.toLowerCase()) && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              <p className="font-semibold">Cancellation &amp; Refund Request Submitted</p>
              <p className="text-xs text-amber-800">Your request ({profile.student.withdrawal_reason}) is under review by the admissions team.</p>
            </div>
          )}
          {loading ? (
            <div className="flex items-center gap-2 rounded-xl border border-default-200 bg-white p-8 text-sm text-default-500"><LoaderCircle className="size-5 animate-spin" />Loading your admission profile...</div>
          ) : profile && (
            <>
              {isEditing && activeTab === 'profile' && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => navigate('/student/profile')}
                    className="btn border border-default-200 bg-white text-default-700"
                  >
                    <ArrowLeft className="mr-2 size-4" />Back to overview
                  </button>
                </div>
              )}
              {activeTab === 'profile' && (isEditing ? <form onSubmit={saveProfile} noValidate className="grid items-start gap-4 lg:grid-cols-[230px_minmax(0,1fr)]">
                <aside className="card lg:sticky lg:top-4">
                  <div className="card-body p-2">
                    <h2 className="px-3 py-2 text-sm font-semibold text-default-800">Admission Tabs</h2>
                    <nav aria-label="Profile sections" className="space-y-1">
                      {profileEditSections.map((section, index) => {
                        const Icon = section.icon;
                        const isActive = activeEditSection === section.id;
                        return (
                          <button
                            key={section.id}
                            type="button"
                            aria-current={isActive ? 'step' : undefined}
                            onClick={() => navigateToEditSection(section.id)}
                            className={`flex w-full items-center gap-2 rounded-lg border-l-4 px-2 py-2.5 text-left text-sm transition ${isActive ? 'border-primary bg-primary/5 font-medium text-primary' : 'border-transparent text-default-600 hover:bg-default-50'}`}
                          >
                            <span className={`flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] ${isActive ? 'bg-primary/10 text-primary' : 'bg-default-100 text-default-500'}`}>{index + 1}</span>
                            <Icon className="size-4 shrink-0" />
                            <span>{section.title}</span>
                          </button>
                        );
                      })}
                    </nav>
                  </div>
                </aside>

                <div className="min-w-0 space-y-5">
                  <section id="personal-information" className="card scroll-mt-24 overflow-hidden">
                    <div className="flex items-center gap-2 bg-default-100 px-4 py-3">
                      <span className="flex size-6 items-center justify-center rounded bg-white text-primary"><UserRound className="size-4" /></span>
                      <h2 className="font-semibold text-default-800">Personal Information</h2>
                    </div>
                    <div className="space-y-5 p-4 sm:p-5">
                      <div>
                        <span className="mb-2 block text-xs font-semibold text-default-700">Student Profile Photo *</span>
                        <div className="flex flex-wrap items-center gap-4 rounded-xl border border-default-200 bg-default-50 p-4">
                          <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-dashed border-default-300 bg-white text-default-500">
                            {photoPreview || photoUrl ? <img src={photoPreview || photoUrl} alt="Student profile preview" className="size-full object-cover" /> : <ImagePlus className="size-7 text-default-400" />}
                          </div>
                          <div className="min-w-[200px] flex-1">
                            <label className="btn btn-sm cursor-pointer border border-default-300 bg-white text-default-700 hover:bg-default-100">
                              <ImagePlus className="mr-1.5 size-4" />Upload Profile Photo
                              <input className="sr-only" type="file" accept="image/jpeg,image/png" required={!photoDocument && !files.student_photo} aria-invalid={Boolean(fieldErrors.student_photo)} aria-describedby={fieldErrors.student_photo ? 'student-profile-student_photo-error' : undefined} onChange={event => selectDocumentFile('student_photo', event.currentTarget)} />
                            </label>
                            <p className="mt-1.5 text-xs text-default-500">
                              {files.student_photo ? `Selected: ${files.student_photo.name}` : photoDocument ? `Current: ${photoDocument.file_name}` : 'Required. JPG or PNG up to 4 MB combined with other documents.'}
                            </p>
                            {fieldErrors.student_photo && <p id="student-profile-student_photo-error" className="mt-1 text-xs text-danger" role="alert">{fieldErrors.student_photo}</p>}
                            {photoDocument && <button type="button" disabled={saving} onClick={() => void removeDocument('student_photo')} className="mt-1 text-xs text-danger hover:underline disabled:opacity-50">Remove current photo</button>}
                          </div>
                        </div>
                      </div>

                      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                        <Field label="Academic Year *">
                          <SearchableSelect className={fieldClass} value={form.academic_year} onChange={event => updateField('academic_year', event.target.value)}>
                            <option value="">Select academic year</option>
                            {Array.from(new Set([...academicYearOptions, form.academic_year].filter(Boolean))).map(year => <option key={year} value={year}>{year}{year === academicYearOptions[1] ? ' (Current)' : ''}</option>)}
                          </SearchableSelect>
                        </Field>
                        <Field label="Admission Date" error={fieldErrors.admission_date} errorId="student-profile-admission_date-error"><input className={`${fieldClass} cursor-not-allowed bg-default-50 text-default-500`} type="date" value={profile.student.admission_date?.slice(0, 10) || ''} disabled title="Admission date is managed by the institute." {...fieldErrorProps('admission_date')} /></Field>
                        <Field label="Admission Number"><input className={`${fieldClass} bg-default-50`} readOnly value={profile.student.application_no} /></Field>
                        <Field label="Roll Number" error={fieldErrors.roll_number} errorId="student-profile-roll_number-error"><input className={`${fieldClass} cursor-not-allowed bg-default-50 text-default-500`} maxLength={50} value={profile.student.roll_number || ''} readOnly title="Roll number is managed by the institute." {...fieldErrorProps('roll_number')} /></Field>
                        <Field label="Student First Name *" error={fieldErrors.student_name} errorId="student-profile-student_name-error"><input className={fieldClass} required maxLength={150} value={studentFirstName} onChange={event => updateField('student_name', `${event.target.value} ${studentLastName}`.trim())} {...fieldErrorProps('student_name')} /></Field>
                        <Field label="Student Last Name"><input className={fieldClass} maxLength={150} value={studentLastName} onChange={event => updateField('student_name', `${studentFirstName} ${event.target.value}`.trim())} /></Field>
                        <Field label="Gender *" error={fieldErrors.gender} errorId="student-profile-gender-error">
                          <select className={fieldClass} required value={form.gender} onChange={event => updateField('gender', event.target.value)} {...fieldErrorProps('gender')}>
                            <option value="">Select gender</option><option value="Male">Male</option><option value="Female">Female</option><option value="Other">Other</option><option value="Prefer not to say">Prefer not to say</option>
                          </select>
                        </Field>
                        <Field label="Date of Birth *" error={fieldErrors.date_of_birth} errorId="student-profile-date_of_birth-error"><input className={fieldClass} required type="date" value={form.date_of_birth?.slice(0, 10) || ''} onChange={event => updateField('date_of_birth', event.target.value)} {...fieldErrorProps('date_of_birth')} /></Field>
                        <Field label="Primary Contact Number *" error={fieldErrors.phone} errorId="student-profile-phone-error"><input className={fieldClass} required inputMode="numeric" maxLength={10} placeholder="10-digit mobile number" value={form.phone} onChange={event => updateField('phone', event.target.value.replace(/\D/g, '').slice(0, 10))} {...fieldErrorProps('phone')} /></Field>
                        <Field label="Email Address *" error={fieldErrors.email} errorId="student-profile-email-error"><input className={`${fieldClass} cursor-not-allowed bg-default-50 text-default-500`} required type="email" maxLength={150} value={form.email || ''} readOnly title="Email address is managed by the institute." {...fieldErrorProps('email')} /></Field>
                        <Field label="Blood Group">
                          <select className={fieldClass} value={form.blood_group} onChange={event => updateField('blood_group', event.target.value)}>
                            <option value="">Select blood group</option>{['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map(group => <option key={group} value={group}>{group}</option>)}
                          </select>
                        </Field>
                        <Field label="Religion">
                          <select className={fieldClass} value={form.religion} onChange={event => updateField('religion', event.target.value)}>
                            <option value="">Select religion</option>{['Hindu', 'Muslim', 'Christian', 'Sikh', 'Jain', 'Buddhist', 'Other'].map(value => <option key={value} value={value}>{value}</option>)}
                          </select>
                        </Field>
                        <Field label="Category">
                          <SearchableSelect className={fieldClass} value={form.category} onChange={event => updateField('category', event.target.value)}>
                            <option value="">Select category</option>{['General', 'OBC', 'SC', 'ST', 'EWS', 'Other'].map(value => <option key={value} value={value}>{value}</option>)}
                          </SearchableSelect>
                        </Field>
                        <Field label="Caste"><input className={fieldClass} maxLength={100} placeholder="Enter caste / sub-caste" value={form.caste} onChange={event => updateField('caste', event.target.value)} /></Field>
                        <Field label="Mother Tongue"><input className={fieldClass} maxLength={50} value={form.mother_tongue} onChange={event => updateField('mother_tongue', event.target.value)} /></Field>
                        <Field label="Languages Known"><input className={fieldClass} maxLength={255} value={form.languages_known} onChange={event => updateField('languages_known', event.target.value)} /></Field>
                      </div>
                    </div>
                  </section>

                  <section id="course-batch" className="card scroll-mt-24 overflow-hidden">
                    <div className="flex items-center gap-2 bg-default-100 px-4 py-3">
                      <span className="flex size-6 items-center justify-center rounded bg-white text-primary"><BookOpen className="size-4" /></span>
                      <h2 className="font-semibold text-default-800">Course &amp; Batch</h2>
                    </div>
                    <div className="grid gap-4 p-4 sm:grid-cols-2">
                      <Field label="Select Course / Programme *" error={fieldErrors.course_id} errorId="student-profile-course_id-error">
                        <SearchableSelect className={`${fieldClass} disabled:cursor-not-allowed disabled:bg-default-50 disabled:text-default-500`} required disabled value={form.course_id} title="Course is managed by the institute." {...fieldErrorProps('course_id')}>
                          <option value="">Select course</option>{profile.courses.map(course => <option key={course.id} value={course.id}>{course.name}</option>)}
                        </SearchableSelect>
                      </Field>
                      <Field label="Campus / Branch" error={fieldErrors.branch_id} errorId="student-profile-branch_id-error">
                        <SearchableSelect className={`${fieldClass} disabled:cursor-not-allowed disabled:bg-default-50 disabled:text-default-500`} disabled value={form.branch_id} title="Campus / branch is managed by the institute." {...fieldErrorProps('branch_id')}>
                          <option value="">Main Campus</option>{profile.branches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
                        </SearchableSelect>
                      </Field>
                      <Field label="Select Batch" error={fieldErrors.batch_id} errorId="student-profile-batch_id-error">
                        <SearchableSelect className={`${fieldClass} disabled:cursor-not-allowed disabled:bg-default-50 disabled:text-default-500`} disabled value={form.batch_id} title="Batch is managed by the institute." {...fieldErrorProps('batch_id')}>
                          <option value="">No Batch Assigned / Flexible</option>
                          {profile.batches.filter(batch => !form.course_id || batch.course_id === form.course_id).filter(batch => !batch.branch_id || !form.branch_id || batch.branch_id === form.branch_id).map(batch => <option key={batch.id} value={batch.id}>{batch.name}</option>)}
                        </SearchableSelect>
                      </Field>
                      <Field label="Study Mode" error={fieldErrors.mode} errorId="student-profile-mode-error">
                        <select className={`${fieldClass} disabled:cursor-not-allowed disabled:bg-default-50 disabled:text-default-500`} value={form.mode} disabled title="Study mode is managed by the institute." {...fieldErrorProps('mode')}>
                          <option value="offline">Offline / Classroom Learning</option><option value="online">Online Virtual Classroom</option><option value="hybrid">Hybrid (Classroom + Online)</option>
                        </select>
                      </Field>
                    </div>
                  </section>

                  <section id="guardian-address" className="card scroll-mt-24 overflow-hidden">
                    <div className="flex items-center gap-2 bg-default-100 px-4 py-3">
                      <span className="flex size-6 items-center justify-center rounded bg-white text-primary"><Users className="size-4" /></span>
                      <h2 className="font-semibold text-default-800">Guardian &amp; Address</h2>
                    </div>
                    <div className="grid gap-4 p-4 sm:grid-cols-2">
                      <Field label="Parent / Guardian Full Name *" error={fieldErrors.guardian_name} errorId="student-profile-guardian_name-error"><input className={fieldClass} required maxLength={150} value={form.guardian_name} onChange={event => updateField('guardian_name', event.target.value)} {...fieldErrorProps('guardian_name')} /></Field>
                      <Field label="Relationship">
                        <select className={fieldClass} value={form.guardian_relationship} onChange={event => updateField('guardian_relationship', event.target.value)}>
                          <option value="">Select relationship</option><option value="Father">Father</option><option value="Mother">Mother</option><option value="Guardian">Guardian</option><option value="Other">Other</option>
                        </select>
                      </Field>
                      <Field label="Guardian Contact Number *" error={fieldErrors.guardian_phone} errorId="student-profile-guardian_phone-error"><input className={fieldClass} required inputMode="numeric" maxLength={10} placeholder="10-digit mobile number" value={form.guardian_phone} onChange={event => updateField('guardian_phone', event.target.value.replace(/\D/g, '').slice(0, 10))} {...fieldErrorProps('guardian_phone')} /></Field>
                      <Field label="Guardian Email Address" error={fieldErrors.guardian_email} errorId="student-profile-guardian_email-error"><input className={fieldClass} type="email" maxLength={150} value={form.guardian_email} onChange={event => updateField('guardian_email', event.target.value)} {...fieldErrorProps('guardian_email')} /></Field>
                      <Field label="Guardian Occupation"><input className={fieldClass} maxLength={150} value={form.guardian_occupation} onChange={event => updateField('guardian_occupation', event.target.value)} /></Field>
                      <Field label="Father's Name"><input className={fieldClass} maxLength={150} value={form.father_name} onChange={event => updateField('father_name', event.target.value)} /></Field>
                      <Field label="Mother's Name"><input className={fieldClass} maxLength={150} value={form.mother_name} onChange={event => updateField('mother_name', event.target.value)} /></Field>
                      <Field label="Residential / Current Address"><textarea rows={2} className={fieldClass} maxLength={255} value={form.address} onChange={event => updateField('address', event.target.value)} /></Field>
                      <Field label="City *" error={fieldErrors.city} errorId="student-profile-city-error"><input className={fieldClass} required maxLength={100} value={form.city} onChange={event => updateField('city', event.target.value)} {...fieldErrorProps('city')} /></Field>
                      <Field label="State / Province"><input className={fieldClass} maxLength={100} value={form.state} onChange={event => updateField('state', event.target.value)} /></Field>
                      <Field label="PIN / Postal Code"><input className={fieldClass} inputMode="numeric" maxLength={10} value={form.pincode} onChange={event => updateField('pincode', event.target.value.replace(/\D/g, ''))} /></Field>
                      <Field label="Permanent Address (if different)"><input className={fieldClass} maxLength={500} value={form.permanent_address} onChange={event => updateField('permanent_address', event.target.value)} /></Field>
                    </div>
                  </section>

                  <section id="academic-details" className="card scroll-mt-24 overflow-hidden">
                    <div className="flex items-center gap-2 bg-default-100 px-4 py-3">
                      <span className="flex size-6 items-center justify-center rounded bg-white text-primary"><GraduationCap className="size-4" /></span>
                      <h2 className="font-semibold text-default-800">Academic Details</h2>
                    </div>
                    <div className="space-y-5 p-4 sm:p-5">
                      <div className="grid gap-4 sm:grid-cols-2">
                        <Field label="Previous School / College"><input className={fieldClass} maxLength={200} value={form.previous_school} onChange={event => updateField('previous_school', event.target.value)} /></Field>
                        <Field label="Previous Marks"><input className={fieldClass} maxLength={100} value={form.previous_marks} onChange={event => updateField('previous_marks', event.target.value)} /></Field>
                      </div>
                      <div className="rounded-xl border border-default-200 bg-default-50 p-4">
                        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                          <div><h3 className="text-sm font-semibold text-default-800">Academic Record</h3><p className="text-xs text-default-500">Record of previous examinations and qualifications passed</p></div>
                          <button type="button" onClick={() => updateField('academic_records', [...form.academic_records, { exam_passed: '', institute_name: '', passing_year: '', grade: '' }])} disabled={form.academic_records.length >= 20} className="btn btn-sm border border-blue-200 bg-blue-50 text-blue-600 hover:bg-blue-100 disabled:opacity-50">
                            <Plus className="mr-1 size-3.5" />Add Row
                          </button>
                        </div>
                        <div className="overflow-x-auto rounded-lg border border-default-200 bg-white">
                          <table className="w-full min-w-[640px] text-left text-xs">
                            <thead className="border-b border-default-200 bg-default-100 text-default-700"><tr><th className="px-3 py-2">Exam Passed</th><th className="px-3 py-2">Name of the Institute</th><th className="w-28 px-3 py-2">Passing Year</th><th className="w-28 px-3 py-2">Grade / %</th><th className="w-10 px-2 py-2" /></tr></thead>
                            <tbody className="divide-y divide-default-100">
                              {form.academic_records.length > 0 ? (
                                form.academic_records.map((record, index) => (
                                  <tr key={`${record.exam_passed}-${index}`}>
                                    <td className="p-2"><input className={fieldClass} maxLength={100} value={record.exam_passed} onChange={event => updateAcademicRecord(index, 'exam_passed', event.target.value)} /></td>
                                    <td className="p-2"><input className={fieldClass} maxLength={200} value={record.institute_name} onChange={event => updateAcademicRecord(index, 'institute_name', event.target.value)} placeholder="School / College / University" /></td>
                                    <td className="p-2"><input className={fieldClass} maxLength={4} inputMode="numeric" value={record.passing_year} onChange={event => updateAcademicRecord(index, 'passing_year', event.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="YYYY" /></td>
                                    <td className="p-2"><input className={fieldClass} maxLength={50} value={record.grade} onChange={event => updateAcademicRecord(index, 'grade', event.target.value)} placeholder="85.5% / A+" /></td>
                                    <td className="p-2 text-center">
                                      {form.academic_records.length > 1 && <button type="button" title="Remove row" onClick={() => updateField('academic_records', form.academic_records.filter((_, rowIndex) => rowIndex !== index))} className="p-1 text-rose-500 hover:text-rose-700"><Trash2 className="size-4" /></button>}
                                    </td>
                                  </tr>
                                ))
                              ) : (
                                <tr>
                                  <td colSpan={5} className="px-3 py-6 text-center text-sm text-default-500">
                                    No academic records added. Select Add Row to enter a qualification.
                                  </td>
                                </tr>
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  </section>

                  <section id="documents-declaration" className="card scroll-mt-24 overflow-hidden">
                    <div className="flex items-center gap-2 bg-default-100 px-4 py-3">
                      <span className="flex size-6 items-center justify-center rounded bg-white text-primary"><FileText className="size-4" /></span>
                      <h2 className="font-semibold text-default-800">Documents &amp; Declaration</h2>
                    </div>
                    <div className="space-y-4 p-4 sm:p-5">
                      <div className="grid gap-4 sm:grid-cols-2">
                        {documentFields.filter(field => field.type !== 'student_photo').map(({ type }) => {
                          const existing = profile.documents.find(document => document.storage_key.split('/')[2] === type);
                          const isRejected = existing?.verification.toLowerCase() === 'rejected';
                          return (
                            <div key={type} className={`rounded-lg border p-3 ${isRejected ? 'border-rose-300 bg-rose-50/50' : 'border-default-200 bg-default-50'} ${type === 'other_document' ? 'sm:col-span-2' : ''}`}>
                              <label className="block text-xs font-semibold text-default-800">
                                {type === 'identity_proof' ? 'Identity Proof (Aadhaar / ID Card)' : type === 'academic_record' ? 'Previous Marksheet / Certificate' : 'Transfer / Migration / Other Certificate'}
                                <input className="mt-2 block w-full text-xs" type="file" accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf" onChange={event => selectDocumentFile(type, event.currentTarget)} />
                              </label>
                              {existing && (
                                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                                  <span className="min-w-0 text-default-600">{existing.file_name} · <strong className="capitalize">{(existing.verification || 'pending').replace(/_/g, ' ')}</strong></span>
                                  <button type="button" disabled={saving} onClick={() => void removeDocument(type)} className="inline-flex items-center gap-1 text-danger hover:underline disabled:opacity-50"><Trash2 className="size-3.5" />Remove</button>
                                  {isRejected && existing.reviewer_note && <span className="w-full font-medium text-rose-700">Reason: {existing.reviewer_note}</span>}
                                </div>
                              )}
                              {files[type] && <p className="mt-1 text-xs text-emerald-700">Selected: {files[type]?.name}</p>}
                            </div>
                          );
                        })}
                      </div>
                      <Field label="Administrative Notes / Special Remarks"><textarea rows={2} className={fieldClass} maxLength={2000} placeholder="Special academic or medical considerations, notes..." value={form.remarks} onChange={event => updateField('remarks', event.target.value)} /></Field>
                      <p className="text-xs text-default-500">JPG, PNG, or PDF. The combined document upload limit is 4 MB.</p>
                      <label className="flex items-start gap-2 text-sm text-default-700">
                        <input type="checkbox" checked={profile.declaration_accepted} disabled className="mt-0.5 accent-primary" />
                        <span>I confirm that the information provided is accurate and agree to the institute admission regulations.</span>
                      </label>
                    </div>
                  </section>

                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-default-200 bg-white p-4">
                    <p className="text-xs text-default-500">{student.institute_name} · Application {profile.student.application_no}</p>
                    <div className="flex flex-wrap items-center gap-2">
                      {!['withdrawn', 'rejected'].includes(profile.student.application_status.toLowerCase()) && !profile.student.withdrawal_requested && (
                        <button type="button" onClick={() => setShowWithdrawForm(value => !value)} className="btn border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100">Request Admission Cancellation</button>
                      )}
                      <button type="button" onClick={() => navigate('/student/profile')} className="btn border border-default-200 bg-white text-default-700">Cancel</button>
                      <button type="submit" disabled={saving} className="btn bg-primary text-white disabled:cursor-not-allowed disabled:opacity-60"><Save className="mr-2 size-4" />{saving ? 'Saving...' : 'Save Profile Changes'}</button>
                    </div>
                  </div>
                  {showWithdrawForm && (
                    <div className="rounded-lg border border-rose-200 bg-rose-50/70 p-4">
                      <h4 className="text-sm font-semibold text-rose-900">Cancel / Withdraw Admission</h4>
                      <p className="mt-1 text-xs text-rose-800">If you have already paid fees, your request will be sent to the admissions office to cancel your seat and process any eligible refund.</p>
                      <textarea rows={2} value={withdrawReason} onChange={event => setWithdrawReason(event.target.value)} placeholder="Please share your reason for cancelling admission..." className="form-input mt-2 w-full bg-white text-sm" />
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button type="button" disabled={withdrawing || withdrawReason.trim().length < 5} onClick={() => void submitWithdrawalRequest()} className="btn btn-sm bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-60">{withdrawing ? 'Submitting...' : 'Submit Cancellation Request'}</button>
                        <button type="button" onClick={() => setShowWithdrawForm(false)} className="btn btn-sm border border-default-200 bg-white text-default-700">Cancel</button>
                      </div>
                    </div>
                  )}
                </div>
              </form> : <div className="space-y-4">
                <section className="card">
                  <div className="card-body flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                    <div className="flex min-w-0 items-center gap-4">
                      <span className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary/10 text-primary">
                        {photoUrl && !profilePhotoLoadFailed ? (
                          <img
                            src={photoUrl}
                            alt={`${profile.student.student_name || profile.student.name} profile`}
                            className="size-full object-cover"
                            onError={() => setProfilePhotoLoadFailed(true)}
                          />
                        ) : (
                          <UserRound className="size-7" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-lg font-semibold text-default-900">{profile.student.student_name || profile.student.name}</h2>
                          <span className="rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700">
                            {profile.student.application_no}
                          </span>
                          <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-medium capitalize text-blue-700">
                            {profile.student.application_status.replace(/_/g, ' ')}
                          </span>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-default-500">
                          <span className="inline-flex items-center gap-1.5"><BookOpen className="size-3.5" />{profile.student.course_name || 'Course not assigned'}</span>
                          <span className="inline-flex items-center gap-1.5"><GraduationCap className="size-3.5" />Academic year: {profile.student.academic_year || '—'}</span>
                          <span className="inline-flex items-center gap-1.5"><CalendarDays className="size-3.5" />Admission date: {formatProfileDate(profile.student.admission_date)}</span>
                        </div>
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-wrap gap-2">
                      <button type="button" onClick={() => navigate('/student/dashboard')} className="btn border border-default-200 bg-white text-default-700">
                        <ArrowLeft className="mr-2 size-4" />Dashboard
                      </button>
                      <button type="button" onClick={() => window.print()} className="btn border border-default-200 bg-white text-default-700">
                        <Printer className="mr-2 size-4" />Print
                      </button>
                      <button type="button" onClick={() => navigate('/student/profile/update')} className="btn bg-primary text-white">
                        <Pencil className="mr-2 size-4" />Update Profile
                      </button>
                    </div>
                  </div>
                </section>

                <section className="card">
                  <div className="card-body">
                    <div role="tablist" aria-label="Profile overview sections" className="flex flex-wrap gap-2 rounded-xl bg-default-50 p-2">
                      {([
                        ['personal', 'Personal', UserRound],
                        ['course-batch', 'Course & Batch', GraduationCap],
                        ['academic', 'Academic', BookOpen],
                        ['guardian', 'Guardian', Users],
                        ['documents', 'Documents', FileText],
                      ] as const).map(([tab, label, Icon]) => (
                        <button
                          key={tab}
                          type="button"
                          role="tab"
                          aria-selected={overviewTab === tab}
                          onClick={() => setOverviewTab(tab)}
                          className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition ${overviewTab === tab ? 'bg-white text-primary shadow-sm' : 'text-default-600 hover:bg-white/70'}`}
                        >
                          <Icon className="size-4" />{label}
                        </button>
                      ))}
                    </div>

                    <section className="mt-4 overflow-hidden rounded-xl border border-default-200">
                      <div className="flex items-center gap-2 border-b border-default-200 bg-default-50 px-4 py-3">
                        {overviewTab === 'personal' && <><UserRound className="size-4 text-primary" /><h3 className="text-sm font-semibold">Personal details</h3></>}
                        {overviewTab === 'course-batch' && <><GraduationCap className="size-4 text-primary" /><h3 className="text-sm font-semibold">Course &amp; batch details</h3></>}
                        {overviewTab === 'academic' && <><BookOpen className="size-4 text-primary" /><h3 className="text-sm font-semibold">Academic details</h3></>}
                        {overviewTab === 'guardian' && <><Users className="size-4 text-primary" /><h3 className="text-sm font-semibold">Guardian details</h3></>}
                        {overviewTab === 'documents' && <><FileText className="size-4 text-primary" /><h3 className="text-sm font-semibold">Academic details &amp; documents</h3></>}
                      </div>
                      <div className="p-4">
                        {overviewTab === 'personal' && (
                          <dl className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
                            <ProfileOverviewField label="Full name" value={profile.student.student_name || profile.student.name} />
                            <ProfileOverviewField label="Admission number" value={profile.student.application_no} />
                            <ProfileOverviewField label="Date of birth" value={formatProfileDate(profile.student.date_of_birth)} />
                            <ProfileOverviewField label="Gender" value={profile.student.gender} />
                            <ProfileOverviewField label="Roll number" value={profile.student.roll_number} />
                            <ProfileOverviewField label="Student phone" value={profile.student.phone} />
                            <ProfileOverviewField label="Student email" value={profile.student.email} />
                            <ProfileOverviewField label="Blood group" value={profile.student.blood_group} />
                            <ProfileOverviewField label="Religion" value={profile.student.religion} />
                            <ProfileOverviewField label="Category" value={profile.student.category} />
                            <ProfileOverviewField label="Caste" value={profile.student.caste} />
                            <ProfileOverviewField label="Mother tongue" value={profile.student.mother_tongue} />
                            <ProfileOverviewField label="Languages known" value={profile.student.languages_known} />
                          </dl>
                        )}
                        {overviewTab === 'course-batch' && (
                          <dl className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
                            <ProfileOverviewField label="Course / programme" value={profile.student.course_name || 'Not assigned'} />
                            <ProfileOverviewField label="Branch" value={profile.student.branch_name || 'Not assigned'} />
                            <ProfileOverviewField label="Batch" value={profile.student.batch_name || 'Not assigned yet'} />
                            <ProfileOverviewField label="Academic year" value={profile.student.academic_year} />
                            <ProfileOverviewField label="Admission date" value={formatProfileDate(profile.student.admission_date)} />
                            <ProfileOverviewField label="Study mode" value={profile.student.mode} />
                          </dl>
                        )}
                        {overviewTab === 'academic' && (
                          <div className="space-y-5">
                            <dl className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
                              <ProfileOverviewField label="Previous school / college" value={profile.student.previous_school} />
                              <ProfileOverviewField label="Previous marks" value={profile.student.previous_marks} />
                            </dl>
                            <section>
                              <h4 className="mb-2 text-xs font-medium text-default-500">Academic records</h4>
                              {displayedAcademicRecords.length > 0 ? (
                                <div className="overflow-x-auto rounded-lg border border-default-200">
                                  <table className="w-full min-w-[560px] text-left text-sm">
                                    <thead className="bg-default-50 text-xs text-default-600">
                                      <tr>
                                        <th className="px-3 py-2">Exam passed</th>
                                        <th className="px-3 py-2">Institute</th>
                                        <th className="px-3 py-2">Passing year</th>
                                        <th className="px-3 py-2">Grade / %</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-default-100">
                                      {displayedAcademicRecords.map((record, index) => (
                                        <tr key={`${record.exam_passed}-${index}`}>
                                          <td className="px-3 py-2 font-medium text-default-800">{record.exam_passed || '—'}</td>
                                          <td className="px-3 py-2 text-default-700">{record.institute_name || '—'}</td>
                                          <td className="px-3 py-2 text-default-700">{record.passing_year || '—'}</td>
                                          <td className="px-3 py-2 text-default-700">{record.grade || '—'}</td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              ) : (
                                <p className="text-sm text-default-500">No academic records added.</p>
                              )}
                            </section>
                          </div>
                        )}
                        {overviewTab === 'guardian' && (
                          <dl className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
                            <ProfileOverviewField label="Guardian name" value={profile.student.guardian_name} />
                            <ProfileOverviewField label="Relationship" value={profile.student.guardian_relationship} />
                            <ProfileOverviewField label="Guardian phone" value={profile.student.guardian_phone} />
                            <ProfileOverviewField label="Guardian email" value={profile.student.guardian_email} />
                            <ProfileOverviewField label="Father's name" value={profile.student.father_name} />
                            <ProfileOverviewField label="Mother's name" value={profile.student.mother_name} />
                            <ProfileOverviewField label="Guardian occupation" value={profile.student.guardian_occupation} />
                            <ProfileOverviewField label="Residential / current address" value={profile.student.address} />
                            <ProfileOverviewField label="City" value={profile.student.city} />
                            <ProfileOverviewField label="State / province" value={profile.student.state} />
                            <ProfileOverviewField label="PIN / postal code" value={profile.student.pincode} />
                            <ProfileOverviewField label="Permanent address" value={profile.student.permanent_address} />
                          </dl>
                        )}
                        {overviewTab === 'documents' && (
                          <div className="space-y-4">
                            <dl className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
                              <ProfileOverviewField label="Administrative notes / special remarks" value={profile.student.remarks} />
                            </dl>
                            <div>
                              <h4 className="mb-2 text-xs font-medium text-default-500">Uploaded documents</h4>
                              {profile.documents.length ? (
                                <ul className="divide-y divide-default-200">
                                  {profile.documents.map((document, index) => {
                                    const serverOrigin = API_BASE_URL.replace(/\/api\/?$/, '');
                                    const fileUrl = `${serverOrigin}/${document.storage_key.split('/').map(encodeURIComponent).join('/')}`;
                                    return (
                                      <li key={`${document.storage_key}-${index}`} className="flex flex-wrap items-start justify-between gap-3 py-2 text-sm">
                                        <div className="min-w-0">
                                          <p className="text-xs text-default-500">{getDocumentTypeLabel(document.storage_key)}</p>
                                          <a href={fileUrl} target="_blank" rel="noreferrer" className="font-medium text-primary hover:underline">{document.file_name}</a>
                                          {document.reviewer_note && <p className="mt-1 text-xs text-default-600">Review note: {document.reviewer_note}</p>}
                                        </div>
                                        <span className="text-xs capitalize text-default-500">{(document.verification || 'pending').replace(/_/g, ' ')}</span>
                                      </li>
                                    );
                                  })}
                                </ul>
                              ) : <p className="text-sm text-default-500">No documents uploaded.</p>}
                            </div>
                            <p className="text-sm text-default-600">Declaration accepted: <strong>{profile.declaration_accepted ? 'Yes' : 'No'}</strong></p>
                          </div>
                        )}
                      </div>
                    </section>
                  </div>
                </section>
              </div>)}

              {activeTab === 'fees' && <section className="card"><div className="card-body space-y-6">
                {(() => {
                  const feeAmount = (fee: ProfileResponse['fees'][number]) => Number(fee.amount || 0) * (1 + Number(fee.tax_percent || 0) / 100);
                  const fallbackTotal = profile.fees.reduce((sum, fee) => sum + feeAmount(fee), 0);
                  const fallbackGrossPaid = profile.payments
                    .filter(payment => ['paid', 'succeeded', 'completed', 'captured', 'partially_refunded', 'refunded'].includes(payment.status.toLowerCase()))
                    .reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
                  const fallbackRefunded = (profile.refunds || [])
                    .filter(r => r.status === 'processed')
                    .reduce((sum, r) => sum + Number(r.amount || 0), 0);
                  const portalSummary = profile.fee_summary;
                  const total = portalSummary ? Number(portalSummary.net_payable) : fallbackTotal;
                  const paid = portalSummary ? Number(portalSummary.net_paid) : Math.max(0, fallbackGrossPaid - fallbackRefunded);
                  const balance = portalSummary ? Number(portalSummary.balance_due) : Math.max(0, total - paid);
                  const isCourseFullyPaid = balance <= 0.005;
                  const selectedPlan = installmentPlanOptions.find(option =>
                    option.cadence === installmentCadence && option.count === installmentCount,
                  );
                  const hasPriorPayment = paid > 0.005;
                  const savedPlanMatchesSelection = Boolean(
                    portalSummary &&
                    portalSummary.cadence === installmentCadence &&
                    portalSummary.installment_count === installmentCount,
                  );
                  const canUseInstallmentPlan = Boolean(
                    selectedPlan && (!hasPriorPayment || savedPlanMatchesSelection),
                  );
                  const shouldPreviewConfiguredPlan = Boolean(selectedPlan && !hasPriorPayment);
                  const configuredAmountValues = profile.course_installment_config?.custom_amounts_by_plan?.[
                    `${installmentCadence}::${installmentCount}`
                  ];
                  const configuredAmounts = shouldPreviewConfiguredPlan
                    ? getInstallmentAmounts(
                      total,
                      installmentCount,
                      configuredAmountValues,
                      profile.course_installment_config?.down_payment_amount,
                    )
                    : [];
                  const previewStart = new Date();
                  const intervalMonths = installmentCadence === 'quarterly'
                    ? 3
                    : installmentCadence === 'half_yearly'
                      ? 6
                      : 1;
                  const configuredInstallments = shouldPreviewConfiguredPlan
                    ? configuredAmounts.map((amount, index) => {
                      const monthStart = new Date(
                        previewStart.getFullYear(),
                        previewStart.getMonth() + index * intervalMonths,
                        1,
                      );
                      monthStart.setDate(Math.min(
                        previewStart.getDate(),
                        new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0).getDate(),
                      ));
                      return {
                        id: `preview-${installmentCadence}-${installmentCount}-${index + 1}`,
                        installment_no: index + 1,
                        title: `${installmentCadenceLabels[installmentCadence] || installmentCadence} Installment ${index + 1} of ${installmentCount}`,
                        amount,
                        paid_amount: 0,
                        due_date: formatInstallmentDate(monthStart),
                        status: 'pending',
                        paid_at: null,
                      };
                    })
                    : [];
                  const displayInstallments = shouldPreviewConfiguredPlan
                    ? configuredInstallments
                    : portalSummary?.installments || [];
                  const displayCadence = shouldPreviewConfiguredPlan
                    ? installmentCadence
                    : portalSummary?.cadence || 'one_time';
                  const scheduledUnpaid = displayInstallments.filter(
                    inst => inst.status !== 'paid' && Number(inst.amount || 0) - Number(inst.paid_amount || 0) > 0.005,
                  );
                  const todayDate = formatInstallmentDate(new Date());
                  const nextInstallmentDueDate = scheduledUnpaid[0]?.due_date;
                  const minPayLaterDate = nextInstallmentDueDate && nextInstallmentDueDate > todayDate
                    ? nextInstallmentDueDate
                    : todayDate;
                  const balanceInPaise = Math.round(Math.max(0, balance) * 100);
                  const baseInstallment = Math.floor(balanceInPaise / installmentCount);
                  const extraPaise = balanceInPaise % installmentCount;
                  const installmentAmounts = scheduledUnpaid.length > 0
                    ? scheduledUnpaid.map(inst => Math.min(balance, Math.max(0, Number(inst.amount || 0) - Number(inst.paid_amount || 0))))
                    : Array.from({ length: installmentCount }, (_, index) =>
                        (baseInstallment + (index < extraPaise ? 1 : 0)) / 100,
                      );
                  const selectedAmount = isCourseFullyPaid
                    ? 0
                    : paymentOption === 'full'
                      ? balance
                      : (installmentAmounts[0] || 0);
                  const currency = (amount: number) => `₹${amount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
                  return <>
                    <div className="relative isolate overflow-hidden rounded-2xl bg-gradient-to-br from-slate-900 via-blue-900 to-primary p-5 text-white shadow-lg sm:p-7">
                      <div aria-hidden="true" className="absolute -right-12 -top-20 -z-10 size-64 rounded-full border-[32px] border-white/5" />
                      <div aria-hidden="true" className="absolute -bottom-24 right-28 -z-10 size-48 rounded-full bg-white/5 blur-2xl" />
                      <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-start gap-4">
                          <span className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10"><WalletCards className="size-6" /></span>
                          <div>
                            <span className="inline-flex rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-blue-100">Student fee account</span>
                            <h2 className="mt-3 text-xl font-bold tracking-tight sm:text-2xl">Course fees &amp; payments</h2>
                            <p className="mt-1 text-sm text-blue-100">{profile.student.course_name || 'Course'} <span className="mx-1 text-white/50">·</span> {profile.student.branch_name || 'Branch'}</p>
                          </div>
                        </div>
                        <div className="min-w-48 rounded-xl border border-white/15 bg-white/10 px-4 py-3 backdrop-blur-sm sm:text-right">
                          <p className="text-xs font-medium text-blue-100">Remaining balance</p>
                          <p className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">{currency(balance)}</p>
                          <p className="mt-1 text-xs text-blue-100">{isCourseFullyPaid ? 'Paid in full' : 'Due for this course'}</p>
                        </div>
                      </div>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
                        <div className="flex items-center justify-between"><p className="text-xs font-medium uppercase tracking-wide text-default-500">Course price</p><span className="flex size-9 items-center justify-center rounded-lg bg-slate-100 text-slate-600"><GraduationCap className="size-4" /></span></div>
                        <p className="mt-3 text-xl font-bold text-default-900">{currency(total)}</p>
                        <p className="mt-1 text-xs text-default-500">Total course fees</p>
                      </div>
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
                        <div className="flex items-center justify-between"><p className="text-xs font-medium uppercase tracking-wide text-emerald-700">Paid so far</p><span className="flex size-9 items-center justify-center rounded-lg bg-white text-emerald-600"><CheckCircle2 className="size-4" /></span></div>
                        <p className="mt-3 text-xl font-bold text-emerald-800">{currency(paid)}</p>
                        <p className="mt-1 text-xs text-emerald-700">Payments received</p>
                      </div>
                      <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
                        <div className="flex items-center justify-between"><p className="text-xs font-medium uppercase tracking-wide text-blue-700">Balance due</p><span className="flex size-9 items-center justify-center rounded-lg bg-white text-blue-600"><WalletCards className="size-4" /></span></div>
                        <p className="mt-3 text-xl font-bold text-blue-900">{currency(balance)}</p>
                        <p className="mt-1 text-xs text-blue-700">{isCourseFullyPaid ? 'Nothing more to pay' : 'Outstanding amount'}</p>
                      </div>
                    </div>
                    <div className="rounded-xl border border-default-200 bg-white px-4 py-3 shadow-sm">
                      <div className="mb-2 flex items-center justify-between gap-3 text-xs"><span className="font-medium text-default-600">Payment progress</span><span className="font-semibold text-default-800">{total > 0 ? Math.min(100, Math.round((paid / total) * 100)) : 0}%</span></div>
                      <div className="h-2 overflow-hidden rounded-full bg-default-100"><div className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all" style={{ width: `${total > 0 ? Math.min(100, Math.max(0, (paid / total) * 100)) : 0}%` }} /></div>
                    </div>
                    {portalSummary && (portalSummary.discount_total > 0 || portalSummary.waiver_total > 0 || portalSummary.late_fee_total > 0 || portalSummary.advance_credit > 0) && (
                      <div className="flex flex-wrap gap-x-5 gap-y-2 rounded-xl border border-default-200 bg-white px-4 py-3 text-xs text-default-700 shadow-sm">
                        <span>Base Course Fee: <strong>{currency(portalSummary.base_fee)}</strong></span>
                        {portalSummary.discount_total > 0 && <span className="text-emerald-700">Discounts: <strong>-{currency(portalSummary.discount_total)}</strong></span>}
                        {portalSummary.waiver_total > 0 && <span className="text-emerald-700">Waivers: <strong>-{currency(portalSummary.waiver_total)}</strong></span>}
                        {portalSummary.late_fee_total > 0 && <span className="text-rose-700">Late Fee Charges: <strong>+{currency(portalSummary.late_fee_total)}</strong></span>}
                        {portalSummary.advance_credit > 0 && <span className="text-blue-700">Advance Credit: <strong>{currency(portalSummary.advance_credit)}</strong></span>}
                      </div>
                    )}
                    {paymentOption === 'installments' && displayInstallments.length > 0 && (
                      <section className="overflow-hidden rounded-2xl border border-default-200 bg-white shadow-sm">
                        <div className="flex flex-col gap-1 border-b border-default-200 bg-gradient-to-r from-slate-50 to-blue-50/70 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                          <div><h3 className="text-sm font-semibold text-default-800">{shouldPreviewConfiguredPlan ? 'Installment plan preview' : 'Your payment schedule'}</h3><p className="mt-1 text-xs text-default-500">{shouldPreviewConfiguredPlan ? 'Review the planned amounts and dates before paying.' : 'Track each installment and its payment status.'}</p></div>
                          <span className="inline-flex w-fit items-center rounded-full border border-blue-200 bg-white px-3 py-1 text-xs font-semibold capitalize text-blue-700">{displayCadence.replace(/_/g, ' ')}</span>
                        </div>
                        <table className="w-full min-w-[600px] text-left text-sm">
                          <thead className="bg-default-50/80 text-[11px] uppercase tracking-wide text-default-500"><tr><th className="px-4 py-3 font-semibold">Installment</th><th className="px-4 py-3 font-semibold">Due date</th><th className="px-4 py-3 text-right font-semibold">Amount</th><th className="px-4 py-3 text-right font-semibold">Amount paid</th><th className="px-4 py-3 font-semibold">Status</th></tr></thead>
                          <tbody className="divide-y divide-default-200">
                            {displayInstallments.map((inst) => (
                              <tr key={inst.id} className="transition-colors hover:bg-blue-50/40">
                                <td className="px-4 py-3 font-medium text-default-800">{inst.title}</td>
                                <td className="px-4 py-3 text-xs text-default-600">{inst.due_date}</td>
                                <td className="px-4 py-3 text-right font-semibold text-default-800">{currency(inst.amount)}</td>
                                <td className="px-4 py-3 text-right font-medium text-emerald-700">{currency(inst.paid_amount)}</td>
                                <td className="px-4 py-2.5 text-xs font-medium">
                                  <span className={`rounded-full px-2 py-1 ${
                                    inst.status === 'paid' || Number(inst.paid_amount) >= Number(inst.amount) - 0.005
                                      ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                                      : inst.status === 'partial'
                                        ? 'bg-blue-50 text-blue-700 ring-1 ring-blue-200'
                                        : inst.status === 'overdue'
                                          ? 'bg-rose-50 text-rose-700 ring-1 ring-rose-200'
                                          : 'bg-amber-50 text-amber-700 ring-1 ring-amber-200'
                                  }`}>
                                    {inst.status === 'paid' || Number(inst.paid_amount) >= Number(inst.amount) - 0.005
                                      ? 'Paid'
                                      : inst.status === 'partial'
                                        ? 'Partially paid'
                                        : inst.status === 'overdue'
                                          ? 'Overdue'
                                          : 'Unpaid'}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </section>
                    )}

                    {isCourseFullyPaid ? (
                      <section className="flex items-start gap-4 rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50 to-teal-50 p-5 text-emerald-900 shadow-sm sm:p-6">
                        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-white text-emerald-600 shadow-sm"><CheckCircle2 className="size-6" /></span>
                        <div><p className="font-semibold">All fees for this course have been paid in full.</p>
                        <p className="mt-1 text-sm text-emerald-800">You’re all caught up. There are no outstanding payments for this course.</p></div>
                      </section>
                    ) : (
                      <>
                    <section className="rounded-2xl border border-default-200 bg-white p-4 shadow-sm sm:p-5">
                      <div className="mb-4"><h3 className="text-sm font-semibold text-default-800">Choose a payment plan</h3><p className="mt-1 text-xs text-default-500">Pay your balance in one payment or follow your configured installment plan.</p></div>
                      <div className="grid gap-3 lg:grid-cols-2">
                        <label className={`flex min-h-36 cursor-pointer items-start gap-3 rounded-xl border p-4 transition ${paymentOption === 'full' ? 'border-primary bg-primary/5 shadow-sm ring-1 ring-primary' : 'border-default-200 hover:border-primary/40 hover:bg-default-50'}`}><input type="radio" name="paymentOption" checked={paymentOption === 'full'} onChange={() => { setPaymentOption('full'); if (paymentMethod === 'pay_later') setPaymentMethod('online'); }} className="mt-1 accent-primary"/><span className="flex-1"><span className="block font-semibold text-default-800">Pay full amount</span><span className="mt-1 block text-sm text-default-500">Clear the outstanding course balance in one payment.</span><span className="mt-3 block text-xl font-bold text-default-900">{currency(balance)}</span></span></label>
                        <label className={`flex min-h-36 cursor-pointer items-start gap-3 rounded-xl border p-4 transition ${paymentOption === 'installments' ? 'border-primary bg-primary/5 shadow-sm ring-1 ring-primary' : 'border-default-200 hover:border-primary/40 hover:bg-default-50'} ${canUseInstallmentPlan ? '' : 'cursor-not-allowed opacity-60'}`}>
                          <input
                            type="radio"
                            name="paymentOption"
                            checked={paymentOption === 'installments'}
                            disabled={!canUseInstallmentPlan}
                            onChange={() => setPaymentOption('installments')}
                            className="mt-1 accent-primary"
                          />
                          <span className="flex-1">
                            <span className="block font-semibold text-default-800">Pay in installments</span>
                            <span className="mt-1 block text-sm text-default-500">
                              {canUseInstallmentPlan
                                ? `${currency(installmentAmounts[0] || 0)} due first · ${scheduledUnpaid.length} installments remaining`
                                : hasPriorPayment
                                  ? 'Your installment plan is locked after a payment has been made.'
                                  : 'Installment payments are not configured for this course.'}
                            </span>
                            {paymentOption === 'installments' && canUseInstallmentPlan && (
                              <span className="mt-3 block">
                                <span className="mb-1 block text-xs font-medium text-default-600">Your installment plan</span>
                                <select
                                  className="form-input w-full border-default-200 bg-white"
                                  value={`${installmentCadence}::${installmentCount}`}
                                  onChange={event => {
                                    const [cadence, count] = event.target.value.split('::');
                                    if (cadence && count) {
                                      setInstallmentCadence(cadence);
                                      setInstallmentCount(Number(count));
                                    }
                                  }}
                                >
                                  {installmentPlanOptions.map(option => (
                                    <option key={`${option.cadence}::${option.count}`} value={`${option.cadence}::${option.count}`}>
                                      {installmentCadenceLabels[option.cadence] || option.cadence} · {option.count} installments
                                    </option>
                                  ))}
                                </select>
                              </span>
                            )}
                          </span>
                        </label>
                      </div>
                    </section>

                    {paymentOption === 'installments' && balance > 0 && scheduledUnpaid.length === 0 && <section className="overflow-x-auto rounded-lg border border-default-200">
                      <table className="w-full min-w-[480px] text-left text-sm">
                        <thead className="bg-default-50 text-xs text-default-500"><tr><th className="px-4 py-3">Installment</th><th className="px-4 py-3">Schedule / due date</th><th className="px-4 py-3">Amount payable</th></tr></thead>
                        <tbody className="divide-y divide-default-200">{installmentAmounts.map((amount, index) => { const currentDate = new Date(); const targetMonth = new Date(currentDate.getFullYear(), currentDate.getMonth() + index, 1); const dueDay = Math.min(currentDate.getDate(), new Date(targetMonth.getFullYear(), targetMonth.getMonth() + 1, 0).getDate()); const dueDate = new Date(targetMonth.getFullYear(), targetMonth.getMonth(), dueDay); return <tr key={index}><td className="px-4 py-3">#{index + 1} installment {index + 1} of {installmentCount}</td><td className="px-4 py-3">{index === 0 ? 'Due today (at payment)' : `Due by ${dueDate.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}`}</td><td className="px-4 py-3 font-semibold">{currency(amount)}</td></tr>; })}</tbody>
                      </table>
                    </section>}

                    <section className="rounded-2xl border border-default-200 bg-white p-4 shadow-sm sm:p-5">
                      <div className="mb-4">
                        <h3 className="text-sm font-semibold text-default-800">Choose payment method</h3>
                        <p className="mt-1 text-xs text-default-500">Select how you would like to pay this amount.</p>
                      </div>
                      <div className="grid items-stretch gap-3 md:grid-cols-2 xl:grid-cols-3">
                        <label className={`flex min-h-32 cursor-pointer items-start gap-3 rounded-xl border bg-white p-4 transition ${paymentMethod === 'online' ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'border-default-200 hover:border-primary/50 hover:bg-default-50'} ${!profile.payment_gateway_available ? 'cursor-not-allowed opacity-60' : ''}`}>
                          <input type="radio" name="paymentMethod" checked={paymentMethod === 'online'} disabled={!profile.payment_gateway_available} onChange={() => { setPaymentMethod('online'); setShowOfflineInstructions(false); setPaymentNotice(''); }} className="mt-1 accent-primary" />
                          <span><span className="flex items-center gap-2 font-semibold text-default-800"><CreditCard className="size-4 text-primary" />Pay online via Razorpay</span><span className="mt-1 block text-sm text-default-500">UPI, cards, net banking and supported wallets.</span>{!profile.payment_gateway_available && <span className="mt-1 block text-xs text-amber-700">Online payment is not enabled by your institute.</span>}</span>
                        </label>
                        <label className={`flex min-h-32 cursor-pointer items-start gap-3 rounded-xl border bg-white p-4 transition ${paymentMethod === 'offline' ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'border-default-200 hover:border-primary/50 hover:bg-default-50'}`}>
                          <input type="radio" name="paymentMethod" checked={paymentMethod === 'offline'} onChange={() => { setPaymentMethod('offline'); setShowOfflineInstructions(false); setPaymentNotice(''); }} className="mt-1 accent-primary" />
                          <span><span className="flex items-center gap-2 font-semibold text-default-800"><CalendarDays className="size-4 text-primary" />Pay offline</span><span className="mt-1 block text-sm text-default-500">View the institute’s accepted offline methods and payment instructions.</span></span>
                        </label>
                        <label className={`flex min-h-32 cursor-pointer items-start gap-3 rounded-xl border bg-white p-4 transition ${paymentMethod === 'pay_later' ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'border-default-200 hover:border-primary/50 hover:bg-default-50'} ${paymentOption !== 'installments' || !canUseInstallmentPlan ? 'cursor-not-allowed opacity-60' : ''}`}>
                          <input type="radio" name="paymentMethod" checked={paymentMethod === 'pay_later'} disabled={paymentOption !== 'installments' || !canUseInstallmentPlan} onChange={() => { setPaymentMethod('pay_later'); setShowOfflineInstructions(false); setPaymentNotice(''); }} className="mt-1 accent-primary" />
                          <span><span className="flex items-center gap-2 font-semibold text-default-800"><CalendarDays className="size-4 text-primary" />Pay later</span><span className="mt-1 block text-sm text-default-500">Choose a date to pay your next unpaid installment. No payment is taken now.</span></span>
                        </label>
                      </div>
                      {paymentMethod === 'offline' && showOfflineInstructions && (() => {
                        const settings = profile.payment_method_settings;
                        const methods = settings.enabled_methods.filter(method => method.toLowerCase() !== 'razorpay');
                        const hasBankDetails = Boolean(
                          settings.bank_name || settings.account_name || settings.account_number || settings.ifsc_code,
                        );
                        return <div role="status" className="mt-4 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <h4 className="font-semibold">Offline payment instructions</h4>
                              <p className="mt-1">Outstanding amount: {currency(selectedAmount)}. Use your application reference {profile.student.application_no} as the payment note.</p>
                            </div>
                            <button type="button" onClick={() => setShowOfflineInstructions(false)} className="text-sm font-medium text-blue-700 hover:underline">Close</button>
                          </div>
                          <div className="mt-3 space-y-3">
                            {methods.length === 0 && <p>Offline payment methods are not configured. Please contact your institute.</p>}
                            {methods.includes('cash') && <p><strong>Cash:</strong> Pay at the institute’s accounts counter and quote your application reference.</p>}
                            {methods.includes('upi') && <p><strong>UPI:</strong> {settings.upi_id ? `Pay to ${settings.upi_id}.` : 'Contact your institute for its UPI ID.'}</p>}
                            {methods.includes('bank_transfer') && <div>
                              <p className="font-semibold">Bank transfer</p>
                              {hasBankDetails
                                ? <dl className="mt-1 grid gap-x-4 gap-y-1 sm:grid-cols-2">
                                  {settings.bank_name && <div><dt className="inline font-medium">Bank: </dt><dd className="inline">{settings.bank_name}</dd></div>}
                                  {settings.account_name && <div><dt className="inline font-medium">Account holder: </dt><dd className="inline">{settings.account_name}</dd></div>}
                                  {settings.account_number && <div><dt className="inline font-medium">Account number: </dt><dd className="inline">{settings.account_number}</dd></div>}
                                  {settings.ifsc_code && <div><dt className="inline font-medium">IFSC: </dt><dd className="inline">{settings.ifsc_code}</dd></div>}
                                </dl>
                                : <p className="mt-1">Bank transfer details are not configured. Please contact your institute.</p>}
                            </div>}
                            {methods.includes('card') && <p><strong>Card:</strong> Pay at the institute’s accounts counter.</p>}
                            {methods.includes('cheque') && <p><strong>Cheque:</strong> Submit your cheque at the accounts counter and include your application reference.</p>}
                          </div>
                          <p className="mt-3 border-t border-blue-200 pt-3">Keep your receipt or transfer confirmation. Your balance updates after the institute verifies the payment.</p>
                        </div>;
                      })()}
                      {paymentMethod === 'pay_later' && <div className="mt-4 max-w-md rounded-xl border border-primary/20 bg-primary/5 p-4">
                        <label htmlFor="student-pay-later-date" className="mb-1 block text-sm font-semibold text-default-800">When will you pay?</label>
                        <p className="mb-3 text-xs text-default-500">Choose a date on or after the installment due date.</p>
                        <input
                          id="student-pay-later-date"
                          type="date"
                          min={minPayLaterDate}
                          value={payLaterDate}
                          onChange={event => setPayLaterDate(event.target.value)}
                          required
                          className="input w-full bg-white"
                        />
                      </div>}
                    </section>

                    <section className="rounded-2xl border border-default-200 bg-default-50/60 p-4 sm:p-5"><h3 className="mb-4 text-sm font-semibold text-default-800">Payment summary</h3><div className="grid gap-4 text-sm sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-center"><div><span className="block text-xs text-default-500">Course</span><strong className="mt-1 block text-default-800">{profile.student.course_name || 'Course'}</strong></div><div><span className="block text-xs text-default-500">{paymentOption === 'full' ? 'Full amount due' : scheduledUnpaid.length > 0 ? `Next installment (${scheduledUnpaid[0]!.title})` : `Installment (${installmentCount} total)`}</span><strong className="mt-1 block text-xl font-bold text-default-900">{currency(selectedAmount)}</strong></div><button type="button" disabled={balance <= 0.005 || selectedAmount <= 0 || paymentProcessing || ['withdrawn', 'rejected'].includes(profile.student.application_status.toLowerCase()) || (paymentMethod === 'online' && !profile.payment_gateway_available) || (paymentMethod === 'pay_later' && (!payLaterDate || payLaterDate < minPayLaterDate))} onClick={() => void startPayment(student)} className="btn inline-flex w-full items-center justify-center gap-2 bg-primary text-white disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"><WalletCards className="size-4"/>{paymentProcessing ? 'Processing...' : paymentMethod === 'online' ? 'Proceed to Razorpay' : paymentMethod === 'pay_later' ? 'Save pay-by date' : showOfflineInstructions ? 'Hide offline instructions' : 'Show offline instructions'}</button></div>{paymentNotice && <p role="status" className="mt-3 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-800">{paymentNotice}</p>}</section>
                      </>
                    )}

                  </>;
                })()}
              </div></section>}

              {activeTab === 'transactions' && (
                <section className="card">
                  <div className="card-body space-y-5">
                    <div className="flex items-center gap-3 border-b border-default-200 pb-5">
                      <span className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <WalletCards className="size-5" />
                      </span>
                      <div>
                        <h2 className="card-title">Transaction history</h2>
                        <p className="text-sm text-default-500">
                          View all online and offline fee transactions for {profile.student.application_no}.
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
                      {[
                        { label: 'Total transactions', count: transactionCounts.total, color: 'text-default-900' },
                        { label: 'Paid', count: transactionCounts.paid, color: 'text-emerald-700' },
                        { label: 'Pending', count: transactionCounts.pending, color: 'text-amber-700' },
                        { label: 'Failed', count: transactionCounts.failed, color: 'text-red-700' },
                        { label: 'Refunded', count: transactionCounts.refunded, color: 'text-violet-700' },
                      ].map(stat => (
                        <div key={stat.label} className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
                          <p className="text-sm text-default-500">{stat.label}</p>
                          <p className={`mt-2 text-2xl font-semibold ${stat.color}`}>{stat.count}</p>
                        </div>
                      ))}
                    </div>

                    <div className="overflow-hidden rounded-lg border border-default-200">
                      <div className="grid gap-3 border-b border-default-200 bg-white p-4 md:grid-cols-[minmax(220px,1fr)_180px_200px]">
                        <label className="relative block">
                          <span className="sr-only">Search transactions</span>
                          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-default-400" />
                          <input
                            type="search"
                            value={transactionSearch}
                            onChange={event => {
                              setTransactionSearch(event.target.value);
                              setTransactionPage(1);
                            }}
                            placeholder="Search transaction, reference..."
                            className="form-input w-full pl-9"
                          />
                        </label>
                        <label className="block">
                          <span className="sr-only">Filter by status</span>
                          <select
                            value={transactionStatusFilter}
                            onChange={event => {
                              const selected = transactionStatusOptions.find(option => option.value === event.target.value);
                              if (selected) setTransactionStatusFilter(selected.value);
                              setTransactionPage(1);
                            }}
                            className="form-input w-full"
                          >
                            {transactionStatusOptions.map(option => (
                              <option key={option.value} value={option.value}>{option.label}</option>
                            ))}
                          </select>
                        </label>
                        <label className="block">
                          <span className="sr-only">Filter by payment method</span>
                          <select
                            value={transactionMethodFilter}
                            onChange={event => {
                              setTransactionMethodFilter(event.target.value);
                              setTransactionPage(1);
                            }}
                            className="form-input w-full"
                          >
                            <option value="all">All payment methods</option>
                            {availablePaymentMethods.map(method => (
                              <option key={method} value={method}>
                                {method === 'unknown'
                                  ? 'Unknown method'
                                  : method.replace(/_/g, ' ').replace(/\b\w/g, character => character.toUpperCase())}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[980px] text-left text-sm">
                          <thead className="bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-500">
                            <tr>
                              <th className="px-4 py-3">Date</th>
                              <th className="px-4 py-3">Transaction ID</th>
                              <th className="px-4 py-3">Fee component</th>
                              <th className="px-4 py-3">Amount</th>
                              <th className="px-4 py-3">Payment method</th>
                              <th className="px-4 py-3">Status</th>
                              <th className="px-4 py-3">Proof</th>
                              <th className="px-4 py-3 text-right">Receipt</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-default-200">
                            {paginatedTransactions.map(payment => {
                              const date = payment.paid_at || payment.created_at;
                              const parsedDate = new Date(date);
                              const statusCategory = getTransactionStatusCategory(payment.status);
                              const statusClass = statusCategory === 'paid'
                                ? 'bg-emerald-100 text-emerald-700'
                                : statusCategory === 'refunded'
                                  ? 'bg-violet-100 text-violet-700'
                                  : statusCategory === 'failed'
                                    ? 'bg-red-100 text-red-700'
                                    : 'bg-amber-100 text-amber-700';
                              return (
                                <tr key={payment.id} className="hover:bg-default-50/70">
                                  <td className="whitespace-nowrap px-4 py-3">
                                    {Number.isNaN(parsedDate.getTime()) ? date : parsedDate.toLocaleString('en-IN')}
                                  </td>
                                  <td className="px-4 py-3 font-medium">
                                    {payment.reference || payment.id.slice(0, 12).toUpperCase()}
                                  </td>
                                  <td className="px-4 py-3">{payment.fee_component || 'Course fee'}</td>
                                  <td className="whitespace-nowrap px-4 py-3 font-semibold">
                                    {payment.currency || 'INR'} {Number(payment.amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                  </td>
                                  <td className="px-4 py-3 capitalize">
                                    {(payment.method || '—').replace(/_/g, ' ')}
                                  </td>
                                  <td className="px-4 py-3">
                                    <span className={`rounded-full px-2.5 py-1 text-xs font-medium capitalize ${statusClass}`}>
                                      {payment.status.replace(/_/g, ' ')}
                                    </span>
                                  </td>
                                  <td className="px-4 py-3 text-xs text-default-600">
                                    {(payment as { proof_file_name?: string | null }).proof_file_name || '—'}
                                  </td>
                                  <td className="px-4 py-3 text-right">
                                    {statusCategory === 'paid' || statusCategory === 'refunded' ? (
                                      <button
                                        type="button"
                                        onClick={() => downloadStudentPaymentReceipt(payment, profile.student)}
                                        className="inline-flex items-center gap-1.5 rounded-md border border-default-200 bg-white px-2.5 py-1.5 text-xs font-medium text-default-700 hover:bg-default-50"
                                        aria-label={`Download receipt for transaction ${payment.reference || payment.id}`}
                                      >
                                        <Download className="size-3.5" />
                                        Download
                                      </button>
                                    ) : (
                                      <span className="text-xs text-default-400">Available after payment</span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                            {!paginatedTransactions.length && (
                              <tr>
                                <td colSpan={8} className="px-4 py-10 text-center text-sm text-default-500">
                                  {payments.length ? 'No transactions match these filters.' : 'No transactions recorded yet.'}
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>

                      <div className="flex flex-col gap-3 border-t border-default-200 bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex flex-wrap items-center gap-3 text-sm text-default-500">
                          <span>
                            Showing {filteredTransactions.length ? transactionStartIndex + 1 : 0}–{Math.min(transactionStartIndex + transactionPageSize, filteredTransactions.length)} of {filteredTransactions.length} transactions
                          </span>
                          <label className="flex items-center gap-2">
                            Rows
                            <select
                              value={transactionPageSize}
                              onChange={event => {
                                setTransactionPageSize(Number(event.target.value));
                                setTransactionPage(1);
                              }}
                              className="form-input w-20 py-1 text-sm"
                            >
                              <option value={10}>10</option>
                              <option value={25}>25</option>
                              <option value={50}>50</option>
                            </select>
                          </label>
                        </div>
                        <nav aria-label="Transaction pagination" className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setTransactionPage(Math.max(1, currentTransactionPage - 1))}
                            disabled={currentTransactionPage <= 1}
                            className="inline-flex items-center gap-1 rounded-md border border-default-200 px-2.5 py-1.5 text-sm text-default-700 hover:bg-default-50 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <ChevronLeft className="size-4" /> Previous
                          </button>
                          {visiblePageNumbers.map(page => (
                            <button
                              key={page}
                              type="button"
                              onClick={() => setTransactionPage(page)}
                              aria-current={page === currentTransactionPage ? 'page' : undefined}
                              className={`min-w-8 rounded-md border px-2.5 py-1.5 text-sm ${
                                page === currentTransactionPage
                                  ? 'border-primary bg-primary text-white'
                                  : 'border-default-200 text-default-700 hover:bg-default-50'
                              }`}
                            >
                              {page}
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() => setTransactionPage(Math.min(transactionPageCount, currentTransactionPage + 1))}
                            disabled={currentTransactionPage >= transactionPageCount}
                            className="inline-flex items-center gap-1 rounded-md border border-default-200 px-2.5 py-1.5 text-sm text-default-700 hover:bg-default-50 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            Next <ChevronRight className="size-4" />
                          </button>
                        </nav>
                      </div>
                    </div>
                    {Boolean(profile.refunds?.length) && (
                      <div className="space-y-2 border-t border-default-200 pt-5">
                        <h3 className="text-sm font-semibold text-default-800">Refunds</h3>
                        <div className="overflow-x-auto rounded-lg border border-default-200">
                          <table className="w-full min-w-[600px] text-left text-sm">
                            <thead className="bg-default-50 text-xs text-default-500">
                              <tr>
                                <th className="px-4 py-3">Date</th>
                                <th className="px-4 py-3">Refund ID</th>
                                <th className="px-4 py-3">Amount</th>
                                <th className="px-4 py-3">Mode</th>
                                <th className="px-4 py-3">Reason</th>
                                <th className="px-4 py-3">Status</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-default-200">
                              {(profile.refunds || []).map(refund => (
                                <tr key={refund.id}>
                                  <td className="whitespace-nowrap px-4 py-3">{new Date(refund.processed_at || refund.created_at).toLocaleString()}</td>
                                  <td className="px-4 py-3 font-medium">{refund.provider_refund_id || refund.manual_reference || refund.id.slice(0, 12).toUpperCase()}</td>
                                  <td className="whitespace-nowrap px-4 py-3 font-semibold text-rose-700">{refund.currency || 'INR'} {Number(refund.amount).toLocaleString('en-IN')}</td>
                                  <td className="px-4 py-3 capitalize">{refund.mode.replace(/_/g, ' ')}</td>
                                  <td className="px-4 py-3 capitalize">{refund.reason.replace(/_/g, ' ')}{refund.notes ? ` — ${refund.notes}` : ''}</td>
                                  <td className="px-4 py-3 capitalize">{refund.status}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </div>
                </section>
              )}

            </>
          )}
        </div>
      )}
    </StudentPortalPage>
  );
};

export default StudentProfile;
