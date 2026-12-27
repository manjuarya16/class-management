import { useState, useEffect, useRef, useMemo, type ReactNode, type ChangeEvent } from 'react';
import SearchableSelect from '@/components/SearchableSelect';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  LuArrowLeft,
  LuBookOpen,
  LuCheck,
  LuChevronLeft,
  LuChevronRight,
  LuCreditCard,
  LuDownload,
  LuEye,
  LuFileText,
  LuImagePlus,
  LuPlus,
  LuRefreshCw,
  LuSchool,
  LuTrash2,
  LuUpload,
  LuUserRound,
  LuUsersRound,
  LuWallet,
  LuX,
} from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import { showSuccess, showError, showWarning } from '@/utils/swal';
import type { Course } from '@/interfaces/courseInterface';
import { useCourseStore } from '@/store';
const getCourses = (params?: { for_admission?: boolean; active_only?: boolean }) => useCourseStore.getState().fetchCourses(params);
import type { Batch } from '@/interfaces/batchInterface';
import { useBatchStore } from '@/store';
const getBatches = (filters?: Parameters<ReturnType<typeof useBatchStore.getState>['fetchBatches']>[0]) => useBatchStore.getState().fetchBatches(filters);
import type { Branch } from '@/interfaces/branchInterface';
import { useBranchStore } from '@/store';
const getBranches = (params?: { for_dropdown?: boolean; for_transfer?: boolean }) => useBranchStore.getState().fetchBranches(params);
import { getStudentProfile } from '@/store/studentStore';
import type { PaymentGatewayConfig } from '@/interfaces/settingsInterface';
import { useSettingsStore } from '@/store';

const getPaymentGatewayConfig = () => useSettingsStore.getState().fetchPaymentGatewayConfig();
import {
  generatePrefixedNumber,
  getSystemSettings,
  type DocumentRequirementRecord,
  type InstituteSystemSettingsPayload,
} from '@/services/systemSettingsService';
import {
  calculatePaymentPlans,
  getCourseInstallmentMeta,
  loadRazorpayCheckoutScript,
  type InstallmentCadenceOption,
} from '@/utils/admissionFeePlans';
import {
  createAdmissionApplication,
  createAdminAdmissionPaymentOrder,
  downloadAdmissionDocument,
  getAdmissionApplication,
  getAdmissionDocumentPreviewUrl,
  getAdmissionDocuments,
  getAdmissionWorkflowSummary,
  getFullPhotoUrl,
  getNextAdmissionRollNumber,
  updateAdmissionApplication,
  uploadAdmissionPhoto,
} from '@/store/admissionStore';
import type {
  AcademicRecordRow,
  AdmissionDocument,
  AdmissionFormSectionDefinition as FormSectionDefinition,
  AdmissionWorkflowSummary,
} from '@/interfaces/admissionInterface';

const defaultAcademicRecords: AcademicRecordRow[] = [
  { exam_passed: '', institute_name: '', passing_year: '', grade: '' },
];

const courseMatchesBranch = (course: Course, branchId: string): boolean => {
  if (!branchId) return true;
  const courseBranchIds = new Set<string>();
  if (course.branch_id) courseBranchIds.add(course.branch_id);
  if (Array.isArray(course.branch_ids)) {
    course.branch_ids.forEach((bid) => {
      if (bid) courseBranchIds.add(bid);
    });
  }
  if (Array.isArray(course.branches)) {
    course.branches.forEach((br) => {
      if (br?.id) courseBranchIds.add(br.id);
    });
  }
  return courseBranchIds.has(branchId);
};

const normalizeDocRuleKey = (value: string): string =>
  value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'other_document';

const getStoredDocType = (doc: AdmissionDocument): string => {
  if (doc.documentType) return doc.documentType;
  const parts = doc.storageKey.replace(/^\/+/, '').split('/');
  return parts.length >= 4 ? parts[2] || '' : '';
};

const pickPreferredDoc = (docs: AdmissionDocument[]): AdmissionDocument | null => {
  if (docs.length === 0) return null;
  const active = docs.find((d) => String(d.verification || '').toLowerCase() !== 'rejected');
  return active || docs[0] || null;
};

// 5 Common Form Tabs for all institutions, coachings & classes
const formSections: FormSectionDefinition[] = [
  { id: 'personal-information', title: 'Personal Information', icon: LuUserRound },
  { id: 'course-batch', title: 'Course & Batch', icon: LuBookOpen },
  { id: 'guardian-address', title: 'Guardian & Address', icon: LuUsersRound },
  { id: 'academic-details', title: 'Academic Details', icon: LuSchool },
  { id: 'documents-declaration', title: 'Documents & Declaration', icon: LuFileText },
];

const inputClass =
  'mt-1 block w-full rounded-md border border-default-200 bg-white px-3 py-2 text-sm text-default-800 shadow-sm outline-none focus:border-primary focus:ring-0';

const FormSection = ({
  id,
  title,
  icon: Icon,
  children,
}: FormSectionDefinition & { children: ReactNode }) => (
  <section id={id} className="rounded-xl border border-default-200 bg-white shadow-sm overflow-hidden">
    <div className="flex items-center gap-2.5 border-b border-default-200 bg-default-50 px-5 py-3.5">
      <span className="flex size-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
        <Icon className="size-4" />
      </span>
      <h2 className="text-base font-semibold text-default-900">{title}</h2>
    </div>
    <div className="space-y-5 p-5">{children}</div>
  </section>
);

const Index = () => {
  const { applicationId } = useParams<{ applicationId?: string }>();
  const isEditMode = Boolean(applicationId);

  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const isReadmissionQuery = isEditMode && searchParams.get('readmission') === '1';
  const prefillStudentId = !isEditMode ? searchParams.get('studentId') : null;
  const passedEnquiry = (location.state as any)?.enquiry;
  const [existingStudentMeta, setExistingStudentMeta] = useState<{
    id: string;
    student_id: string;
    name: string;
    enrolledCourses: string[];
    enrolledCourseIds: string[];
  } | null>(null);

  const currentYear = new Date().getFullYear();
  const defaultYearString = `${currentYear}-${currentYear + 1}`;
  const todayDateString = new Date().toISOString().split('T')[0];

  const [systemSettings, setSystemSettings] = useState<InstituteSystemSettingsPayload['settings'] | null>(null);

  const generateAdmissionNo = (prefixOverride?: string) =>
    generatePrefixedNumber(
      prefixOverride ?? systemSettings?.admission_form_settings?.application_no_prefix,
      'ADM-',
      currentYear,
    );
  const generateRollNo = (prefixOverride?: string) =>
    generatePrefixedNumber(
      prefixOverride ?? systemSettings?.academic_year?.auto_roll_no_prefix,
      'ROLL-',
      currentYear,
    );

  const [activeSection, setActiveSection] = useState(formSections[0].id);
  const [courses, setCourses] = useState<Course[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);

  // 1. Personal Information State
  const [studentFirstName, setStudentFirstName] = useState(
    passedEnquiry ? passedEnquiry.studentName?.split(' ')[0] || '' : ''
  );
  const [studentLastName, setStudentLastName] = useState(
    passedEnquiry ? passedEnquiry.studentName?.split(' ').slice(1).join(' ') || '' : ''
  );
  const [academicYear, setAcademicYear] = useState(defaultYearString);
  const [admissionNo, setAdmissionNo] = useState(() => generateAdmissionNo());
  const [admissionDate, setAdmissionDate] = useState(todayDateString);
  const [rollNumber, setRollNumber] = useState('');
  const [status, setStatus] = useState('submitted');
  const [gender, setGender] = useState(passedEnquiry?.gender || '');
  const [dob, setDob] = useState(passedEnquiry?.dateOfBirth || '');
  const [phone, setPhone] = useState(passedEnquiry?.mobile || '');
  const [email, setEmail] = useState(passedEnquiry?.email || '');
  const [bloodGroup, setBloodGroup] = useState('');
  const [religion, setReligion] = useState('');
  const [category, setCategory] = useState('');
  const [caste, setCaste] = useState('');
  const [motherTongue, setMotherTongue] = useState('');
  const [languagesKnown, setLanguagesKnown] = useState('');

  // Photo state (Base64 & Multer)
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoBase64, setPhotoBase64] = useState<string | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoFileName, setPhotoFileName] = useState('');
  const [isPhotoUploading, setIsPhotoUploading] = useState(false);
  const photoFileInputRef = useRef<HTMLInputElement | null>(null);

  // 2. Course & Batch State
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [selectedBranchId, setSelectedBranchId] = useState('');
  const [selectedBatchId, setSelectedBatchId] = useState('');
  const [studyMode, setStudyMode] = useState<'offline' | 'online' | 'hybrid'>('offline');

  // 3. Parents & Guardian State
  const [guardianName, setGuardianName] = useState(passedEnquiry?.parentName || '');
  const [guardianRelationship, setGuardianRelationship] = useState('Father');
  const [guardianPhone, setGuardianPhone] = useState(passedEnquiry?.mobile || '');
  const [guardianEmail, setGuardianEmail] = useState('');
  const [guardianOccupation, setGuardianOccupation] = useState('');
  const [fatherName, setFatherName] = useState(passedEnquiry?.parentName || '');
  const [motherName, setMotherName] = useState('');

  // 4. Address State
  const [currentAddress, setCurrentAddress] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [pincode, setPincode] = useState('');
  const [permanentAddress, setPermanentAddress] = useState('');

  // Documents & Declaration State
  // const [identityProofFile, setIdentityProofFile] = useState<File | null>(null);
  const [marksheetFile, setMarksheetFile] = useState<File | null>(null);
  const [otherDocFile, setOtherDocFile] = useState<File | null>(null);
  const [documentRules, setDocumentRules] = useState<DocumentRequirementRecord[]>([]);
  const [dynamicDocFiles, setDynamicDocFiles] = useState<Record<string, File | null>>({});
  const [existingDocuments, setExistingDocuments] = useState<AdmissionDocument[]>([]);
  const [previewingDocument, setPreviewingDocument] = useState<AdmissionDocument | null>(null);
  const [downloadingDocKey, setDownloadingDocKey] = useState<string | null>(null);
  const [otherRemarks, setOtherRemarks] = useState('');
  const [declarationAccepted, setDeclarationAccepted] = useState(true);
  const [academicRecords, setAcademicRecords] = useState<AcademicRecordRow[]>(defaultAcademicRecords);

  const updateAcademicRecordField = (index: number, field: keyof AcademicRecordRow, value: string) => {
    setAcademicRecords((prev) => {
      const list = [...prev];
      list[index] = { ...list[index], [field]: value };
      return list;
    });
  };

  const addAcademicRecordRow = () => {
    setAcademicRecords((prev) =>
      prev.length >= 20
        ? prev
        : [...prev, { exam_passed: '', institute_name: '', passing_year: '', grade: '' }],
    );
  };

  const removeAcademicRecordRow = (index: number) => {
    setAcademicRecords((prev) => prev.filter((_, i) => i !== index));
  };

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoadingDetails, setIsLoadingDetails] = useState(false);
  const [editWorkflowSummary, setEditWorkflowSummary] = useState<AdmissionWorkflowSummary | null>(null);
  const [originalCourseId, setOriginalCourseId] = useState('');
  const [wasClosedOrRefunded, setWasClosedOrRefunded] = useState(false);
  const [paymentGateway, setPaymentGateway] = useState<PaymentGatewayConfig | null>(null);
  const [feePlanType, setFeePlanType] = useState<'one_time' | 'installment'>('one_time');
  const [feeCadence, setFeeCadence] = useState<string>('monthly');
  const [firstDueDate, setFirstDueDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [selectedInstallmentCount, setSelectedInstallmentCount] = useState<number>(2);
  const [paymentCollectionMode, setPaymentCollectionMode] = useState<'razorpay' | 'offline_now' | 'pay_later'>('pay_later');
  const [admissionPaymentOption, setAdmissionPaymentOption] = useState<'razorpay' | 'offline_now' | 'pay_later' | null>(null);
  const [offlinePaymentMethod, setOfflinePaymentMethod] = useState<'cash' | 'upi' | 'card' | 'bank_transfer' | 'cheque'>('cash');
  const [offlinePaymentReference, setOfflinePaymentReference] = useState('');
  const [customPayTodayInput, setCustomPayTodayInput] = useState<string | null>(null);

  const selectedCourse = useMemo(
    () => courses.find((c) => c.id === selectedCourseId),
    [courses, selectedCourseId],
  );
  const activeDocumentRules = useMemo(
    () =>
      documentRules
        .filter((rule) => !rule.course_id || rule.course_id === selectedCourseId)
        .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)),
    [documentRules, selectedCourseId],
  );
  const { matchedDocByRuleId, matchedFallbackMarksheetDoc, matchedFallbackOtherDoc, unmatchedExistingDocs } = useMemo(() => {
    const byRuleId: Record<string, AdmissionDocument | null> = {};
    const usedKeys = new Set<string>();

    if (activeDocumentRules.length > 0) {
      for (const rule of activeDocumentRules) {
        const reqKey = normalizeDocRuleKey(rule.name);
        const matches = existingDocuments.filter((doc) => {
          const storedType = getStoredDocType(doc);
          const storedTypeKey = storedType ? normalizeDocRuleKey(storedType) : '';
          const fileNameNorm = normalizeDocRuleKey(doc.fileName);
          return (
            (storedTypeKey && (storedTypeKey === reqKey || storedType.toLowerCase() === rule.name.toLowerCase())) ||
            fileNameNorm.includes(reqKey)
          );
        });
        const picked = pickPreferredDoc(matches);
        byRuleId[rule.id] = picked;
        matches.forEach((doc) => usedKeys.add(doc.storageKey));
      }
    }

    let marksheetMatch: AdmissionDocument | null = null;
    let otherMatch: AdmissionDocument | null = null;
    if (activeDocumentRules.length === 0) {
      const marksheetMatches = existingDocuments.filter((doc) => {
        const st = getStoredDocType(doc).toLowerCase();
        return st === 'academic_record' || st === 'marksheet';
      });
      marksheetMatch = pickPreferredDoc(marksheetMatches);
      marksheetMatches.forEach((doc) => usedKeys.add(doc.storageKey));

      const otherMatches = existingDocuments.filter((doc) => {
        const st = getStoredDocType(doc).toLowerCase();
        return st === 'other_document' || st === 'transfer_certificate';
      });
      otherMatch = pickPreferredDoc(otherMatches);
      otherMatches.forEach((doc) => usedKeys.add(doc.storageKey));
    }

    const unmatched = existingDocuments.filter((doc) => {
      if (usedKeys.has(doc.storageKey)) return false;
      const st = getStoredDocType(doc).toLowerCase();
      return st !== 'student_photo';
    });

    return {
      matchedDocByRuleId: byRuleId,
      matchedFallbackMarksheetDoc: marksheetMatch,
      matchedFallbackOtherDoc: otherMatch,
      unmatchedExistingDocs: unmatched,
    };
  }, [activeDocumentRules, existingDocuments]);
  const globalAllowInstallments = systemSettings?.fee_settings?.allow_installments !== false;
  const institutionFrequencies = systemSettings?.fee_settings?.installment_frequencies;
  const installmentMeta = useMemo(
    () => getCourseInstallmentMeta(selectedCourse, globalAllowInstallments, institutionFrequencies),
    [selectedCourse, globalAllowInstallments, institutionFrequencies],
  );
  const selectedCourseTotal = Number(selectedCourse?.total_fees || 0);
  const isCourseChangedInEdit =
    isEditMode &&
    selectedCourseId !== originalCourseId &&
    Boolean(selectedCourseId || originalCourseId);
  const effectiveCourseTotal =
    isEditMode && !isCourseChangedInEdit && editWorkflowSummary?.fee_summary
      ? Number(editWorkflowSummary.fee_summary.net_payable ?? selectedCourseTotal)
      : selectedCourseTotal;
  const courseForPlans = useMemo(() => {
    if (!selectedCourse) return undefined;
    if (!isEditMode || isCourseChangedInEdit || !editWorkflowSummary?.fee_summary) {
      return selectedCourse;
    }
    return {
      ...selectedCourse,
      total_fees: effectiveCourseTotal,
      payable_on_apply_fees: Math.min(
        Number(selectedCourse.payable_on_apply_fees || 0),
        effectiveCourseTotal,
      ),
    };
  }, [selectedCourse, isEditMode, isCourseChangedInEdit, editWorkflowSummary, effectiveCourseTotal]);
  const paymentPlans = useMemo(
    () =>
      calculatePaymentPlans(
        courseForPlans,
        feePlanType === 'installment' ? feeCadence : 'one_time',
        firstDueDate,
        globalAllowInstallments,
        institutionFrequencies,
      ),
    [courseForPlans, feePlanType, feeCadence, firstDueDate, globalAllowInstallments, institutionFrequencies],
  );

  useEffect(() => {
    if (isEditMode && selectedCourseId && !selectedCourse) return;
    if (!installmentMeta.allowInstallments) {
      if (feePlanType !== 'one_time') setFeePlanType('one_time');
      return;
    }
    if (!installmentMeta.eligibleCadences.includes(feeCadence as InstallmentCadenceOption)) {
      const nextCadence = installmentMeta.eligibleCadences[0] || 'monthly';
      setFeeCadence(nextCadence);
      const nextCounts = installmentMeta.countsByCadence[nextCadence] || [2];
      if (!nextCounts.includes(selectedInstallmentCount)) {
        setSelectedInstallmentCount(nextCounts[0] || 2);
      }
      return;
    }
    const validCounts = installmentMeta.countsByCadence[feeCadence as InstallmentCadenceOption] || [];
    if (validCounts.length > 0 && !validCounts.includes(selectedInstallmentCount)) {
      setSelectedInstallmentCount(validCounts[0]!);
    }
  }, [isEditMode, selectedCourseId, selectedCourse, installmentMeta, feePlanType, feeCadence, selectedInstallmentCount]);
  const activePlan = useMemo(() => {
    if (feePlanType === 'one_time') {
      return paymentPlans.find((p) => p.type === 'one_time') || paymentPlans[0];
    }
    return (
      paymentPlans.find((p) => p.type === 'installment' && p.installmentCount === selectedInstallmentCount) ||
      paymentPlans.find((p) => p.type === 'installment') ||
      paymentPlans[0]
    );
  }, [paymentPlans, feePlanType, selectedInstallmentCount]);
  const dueTodayAmount = activePlan?.dueNowAmount || 0;
  const existingNetPaid = Number(
    editWorkflowSummary?.fee_summary?.net_paid ?? editWorkflowSummary?.paid_amount ?? 0,
  );
  const existingRefunded = Number(
    editWorkflowSummary?.fee_summary?.refunded_total ?? editWorkflowSummary?.refunded_amount ?? 0,
  );
  const editRemainingBalance =
    isEditMode && !isCourseChangedInEdit && editWorkflowSummary?.fee_summary
      ? Math.max(0, Number(editWorkflowSummary.fee_summary.balance_due ?? 0))
      : Math.max(0, Math.round((effectiveCourseTotal - existingNetPaid) * 100) / 100);
  const isAlreadyFullyPaidInEdit =
    isEditMode && effectiveCourseTotal > 0 && editRemainingBalance <= 0.005;
  const showCourseFeePlans = Boolean(
    selectedCourse &&
      selectedCourseTotal > 0 &&
      (!isEditMode ||
        isReadmissionQuery ||
        wasClosedOrRefunded ||
        isCourseChangedInEdit ||
        editRemainingBalance > 0.005),
  );
  const isNormalEditWithExistingPayment =
    isEditMode &&
    !isReadmissionQuery &&
    !wasClosedOrRefunded &&
    !isCourseChangedInEdit &&
    existingNetPaid > 0.005;
  const suggestedPayTodayAmount = isEditMode
    ? isAlreadyFullyPaidInEdit
      ? 0
      : Math.min(dueTodayAmount, editRemainingBalance || dueTodayAmount)
    : dueTodayAmount;
  const defaultDueTodayAmount = isNormalEditWithExistingPayment ? 0 : suggestedPayTodayAmount;
  const maxPayableToday = isEditMode ? editRemainingBalance : effectiveCourseTotal;
  const effectiveDueTodayAmount = useMemo(() => {
    if (paymentCollectionMode === 'pay_later') return 0;
    if (customPayTodayInput === null) return defaultDueTodayAmount;
    const parsed = Number(customPayTodayInput);
    if (!Number.isFinite(parsed) || parsed < 0) return 0;
    return Math.round(parsed * 100) / 100;
  }, [paymentCollectionMode, customPayTodayInput, defaultDueTodayAmount]);
  const editRecordedPayments = useMemo(() => {
    const list = editWorkflowSummary?.fee_summary?.payments || [];
    return list.filter(
      (p) =>
        !p.cancelled_at &&
        ['paid', 'captured', 'succeeded', 'completed', 'partially_refunded', 'refunded'].includes(
          String(p.status || '').toLowerCase(),
        ),
    );
  }, [editWorkflowSummary]);
  const showPaymentSummaryCard = Boolean(
    selectedCourse &&
      selectedCourseTotal > 0 &&
      (isEditMode || (showCourseFeePlans && defaultDueTodayAmount > 0)),
  );
  const isEditPaymentLocked =
    isAlreadyFullyPaidInEdit && !isReadmissionQuery && !wasClosedOrRefunded && !isCourseChangedInEdit;

  useEffect(() => {
    setCustomPayTodayInput(null);
  }, [selectedCourseId]);

  useEffect(() => {
    if (!isEditMode || !isNormalEditWithExistingPayment) {
      setCustomPayTodayInput(null);
    }
  }, [isEditMode, isNormalEditWithExistingPayment, feePlanType, feeCadence, selectedInstallmentCount]);

  // Load course, batch, branch, Razorpay gateway, and System Settings (+ optional prefill student)
  useEffect(() => {
    Promise.all([
      getCourses({ for_admission: true }),
      getBatches({ for_admission: true }),
      getBranches(),
      getPaymentGatewayConfig().catch(() => null),
      getSystemSettings().catch(() => null),
      prefillStudentId ? getStudentProfile(prefillStudentId).catch(() => null) : Promise.resolve(null),
    ])
      .then(([rawCourses, rawBatches, brList, gwConfig, sysPayload, studentProfile]) => {
        const cList = (rawCourses || []).filter(
          (c) => String(c.status || 'active').trim().toLowerCase() === 'active',
        );
        const activeCourseIds = new Set(cList.map((c) => c.id));
        const bList = (rawBatches || []).filter(
          (b) =>
            activeCourseIds.has(b.course_id) &&
            !['cancelled', 'canceled', 'suspended', 'inactive', 'discontinued', 'completed'].includes(
              String(b.status || '').trim().toLowerCase(),
            ),
        );
        setCourses(cList);
        setBatches(bList);
        setBranches(brList);
        setPaymentGateway(gwConfig);
        const cfg = sysPayload?.settings || null;
        setSystemSettings(cfg);
        setDocumentRules(
          Array.isArray(sysPayload?.document_requirements)
            ? sysPayload.document_requirements.filter(d => !d.applies_to || d.applies_to === 'admission')
            : [],
        );
        if (!isEditMode && gwConfig?.is_active) {
          setPaymentCollectionMode('razorpay');
        }

        if (!isEditMode) {
          const configuredYear = cfg?.academic_year?.current_year?.trim();
          if (configuredYear) {
            setAcademicYear(configuredYear);
          }
          setAdmissionNo(
            sysPayload?.next_numbers?.admission_no ||
              generatePrefixedNumber(cfg?.admission_form_settings?.application_no_prefix, 'ADM-', currentYear),
          );
          if (cfg) {
            const modeVal = cfg.class_course_settings?.default_study_mode;
            if (modeVal === 'offline' || modeVal === 'online' || modeVal === 'hybrid') {
              setStudyMode(modeVal);
            }
            if (cfg.fee_settings?.allow_installments === false) {
              setFeePlanType('one_time');
            } else if (cfg.fee_settings?.default_installment_count) {
              setSelectedInstallmentCount(Number(cfg.fee_settings.default_installment_count) || 2);
            }
            const offlineEnabled = (cfg.payment_method_settings?.enabled_methods || []).filter((m) => m !== 'razorpay');
            if (offlineEnabled.length > 0 && ['cash', 'upi', 'card', 'bank_transfer', 'cheque'].includes(offlineEnabled[0]!)) {
              setOfflinePaymentMethod(offlineEnabled[0] as typeof offlinePaymentMethod);
            }
          }
        }

        let enrolledCourseIds: string[] = [];
        if (!isEditMode && studentProfile?.student) {
          const st = studentProfile.student;
          const activeEnr = (studentProfile.enrollments || []).filter((e) => e.status === 'active');
          enrolledCourseIds = activeEnr.map((e) => e.course_id);
          if (st.course_id && !enrolledCourseIds.includes(st.course_id)) {
            enrolledCourseIds.push(st.course_id);
          }
          setExistingStudentMeta({
            id: st.id,
            student_id: st.student_id,
            name: st.name,
            enrolledCourses: activeEnr.map((e) => e.course_name).filter(Boolean),
            enrolledCourseIds,
          });
          setStudentFirstName(st.first_name || st.name?.split(' ')[0] || '');
          setStudentLastName(st.last_name || st.name?.split(' ').slice(1).join(' ') || '');
          setPhone(st.phone || '');
          setEmail(st.email || '');
          if (st.gender) setGender(st.gender);
          if (st.date_of_birth) setDob(String(st.date_of_birth).slice(0, 10));
          if (!cfg?.academic_year?.current_year?.trim() && st.academic_year) setAcademicYear(st.academic_year);
          if (st.roll_number) setRollNumber(st.roll_number);
          if (st.blood_group) setBloodGroup(st.blood_group);
          if (st.religion) setReligion(st.religion);
          if (st.category) setCategory(st.category);
          if (st.caste) setCaste(st.caste);
          if (st.mother_tongue) setMotherTongue(st.mother_tongue);
          if (st.languages_known) setLanguagesKnown(st.languages_known);
          if (st.guardian_name) {
            setGuardianName(st.guardian_name);
            setFatherName(st.guardian_name);
          }
          if (st.guardian_phone) setGuardianPhone(st.guardian_phone);
          if (st.guardian_email) setGuardianEmail(st.guardian_email);
          if (st.address) setCurrentAddress(st.address);
          if (st.city) setCity(st.city);
          if (st.state) setState(st.state);
          if (st.pincode) setPincode(st.pincode);
          if (st.photo_url) {
            setPhotoUrl(st.photo_url);
            setPhotoPreview(getFullPhotoUrl(st.photo_url));
          }
          const ansRecs = (studentProfile.application?.answers as any)?.academic_records;
          if (Array.isArray(ansRecs) && ansRecs.length > 0) {
            setAcademicRecords(ansRecs);
          }
        }

        if (!isEditMode) {
          setSelectedBranchId('');
          setSelectedCourseId('');
          setSelectedBatchId('');
        }
      })
      .catch(console.error);
  }, [passedEnquiry, isEditMode, prefillStudentId]);

  // Load existing application data if in Edit Mode
  useEffect(() => {
    if (!applicationId) return;

    setIsLoadingDetails(true);
    Promise.all([
      getAdmissionApplication(applicationId),
      getAdmissionWorkflowSummary(applicationId).catch(() => null),
      getAdmissionDocuments(applicationId).catch(() => []),
    ])
      .then(([app, summary, docs]) => {
        setExistingDocuments(docs || []);
        if (!app) return;
        setEditWorkflowSummary(summary);
        setOriginalCourseId(app.courseId || '');

        const summaryRefunded = Number(
          summary?.fee_summary?.refunded_total ?? summary?.refunded_amount ?? 0,
        );
        const summaryNetPaid = Number(
          summary?.fee_summary?.net_paid ?? summary?.paid_amount ?? 0,
        );
        const rawStatusNormalized = (app.rawStatus || app.status || '')
          .toLowerCase()
          .trim()
          .replace(/[\s-]+/g, '_');
        const closedOrRefunded =
          rawStatusNormalized === 'withdrawn' ||
          rawStatusNormalized === 'rejected' ||
          (summaryRefunded > 0 && summaryNetPaid <= 0);
        setWasClosedOrRefunded(closedOrRefunded || isReadmissionQuery);

        const nameParts = (app.name || '').trim().split(' ');
        setStudentFirstName(nameParts[0] || '');
        setStudentLastName(nameParts.slice(1).join(' ') || '');
        setPhone(app.studentPhone || '');
        setEmail(app.studentEmail || '');
        setGender(app.gender || 'Male');
        if (app.dateOfBirthInput) setDob(app.dateOfBirthInput);
        if (app.academicYear) setAcademicYear(app.academicYear);
        if (app.applicationNo) setAdmissionNo(app.applicationNo);
        if (app.rollNumber) setRollNumber(app.rollNumber);
        if (app.admissionDate) setAdmissionDate(app.admissionDate);
        if (app.rawStatus || app.status) {
          if (rawStatusNormalized === 'application_submitted' || rawStatusNormalized === 'submitted' || rawStatusNormalized === 'draft') {
            setStatus('submitted');
          } else if (
            rawStatusNormalized === 'under_review' ||
            rawStatusNormalized === 'documents_verification' ||
            rawStatusNormalized === 'documents_pending' ||
            rawStatusNormalized === 'under_verification' ||
            rawStatusNormalized === 'information_requested'
          ) {
            setStatus('under_review');
          } else if (
            rawStatusNormalized === 'approved' ||
            rawStatusNormalized === 'pending_approval' ||
            rawStatusNormalized === 'shortlisted' ||
            rawStatusNormalized === 'fee_pending' ||
            rawStatusNormalized === 'fee_paid'
          ) {
            setStatus('approved');
          } else if (rawStatusNormalized === 'rejected' || rawStatusNormalized === 'withdrawn') {
            setStatus(isReadmissionQuery ? 'under_review' : rawStatusNormalized);
          } else if (
            rawStatusNormalized === 'admission_confirmed' ||
            rawStatusNormalized === 'admitted' ||
            rawStatusNormalized === 'admission_completed'
          ) {
            setStatus('admitted');
          } else {
            setStatus('submitted');
          }
        }

        const ansObj = (app.answers || {}) as Record<string, any>;
        if (summary?.fee_summary?.cadence && summary.fee_summary.cadence !== 'one_time') {
          setFeePlanType('installment');
          setFeeCadence(summary.fee_summary.cadence);
          if (summary.fee_summary.installment_count) {
            setSelectedInstallmentCount(Number(summary.fee_summary.installment_count) || 2);
          }
          if (summary.fee_summary.first_due_date) {
            setFirstDueDate(String(summary.fee_summary.first_due_date).slice(0, 10));
          }
        } else if (ansObj.fee_plan === 'installment') {
          setFeePlanType('installment');
          if (ansObj.fee_cadence && String(ansObj.fee_cadence) !== 'one_time') {
            setFeeCadence(String(ansObj.fee_cadence));
          }
          const countVal = Number(ansObj.installment_count || 2);
          if (countVal > 1) setSelectedInstallmentCount(countVal);
          if (ansObj.first_due_date) {
            setFirstDueDate(String(ansObj.first_due_date).slice(0, 10));
          }
        } else {
          setFeePlanType('one_time');
        }

        const validSummaryPayments = (summary?.fee_summary?.payments || []).filter(
          (p) =>
            !p.cancelled_at &&
            ['paid', 'captured', 'succeeded', 'completed', 'partially_refunded', 'refunded'].includes(
              String(p.status || '').toLowerCase(),
            ),
        );
        const latestPayment = validSummaryPayments.length > 0 ? validSummaryPayments[0] : null;
        const initialPayment =
          validSummaryPayments.length > 0 ? validSummaryPayments[validSummaryPayments.length - 1] : null;
        const storedCollectionMode = String(ansObj.payment_collection_mode || '')
          .trim()
          .toLowerCase();
        const hasCollectedAnyPayment = validSummaryPayments.length > 0 || summaryNetPaid > 0.005;

        let detectedCollectionMode: 'razorpay' | 'offline_now' | 'pay_later' = 'pay_later';
        if (hasCollectedAnyPayment) {
          if (storedCollectionMode === 'razorpay' || storedCollectionMode === 'online') {
            detectedCollectionMode = 'razorpay';
          } else if (storedCollectionMode === 'offline_now') {
            detectedCollectionMode = 'offline_now';
          } else if (latestPayment) {
            detectedCollectionMode = latestPayment.provider === 'razorpay' ? 'razorpay' : 'offline_now';
          } else {
            detectedCollectionMode =
              String(ansObj.payment_type || '').toLowerCase() === 'online' || Boolean(ansObj.razorpay_payment_id)
                ? 'razorpay'
                : 'offline_now';
          }
        } else if (storedCollectionMode === 'razorpay' || storedCollectionMode === 'online') {
          detectedCollectionMode = 'razorpay';
        } else if (storedCollectionMode === 'offline_now') {
          detectedCollectionMode = 'offline_now';
        } else {
          detectedCollectionMode = 'pay_later';
        }

        setAdmissionPaymentOption(detectedCollectionMode);
        setPaymentCollectionMode(detectedCollectionMode);

        const recordedMethod = String(
          latestPayment?.method || initialPayment?.method || ansObj.offline_payment_method || '',
        )
          .trim()
          .toLowerCase();
        if (['cash', 'upi', 'card', 'bank_transfer', 'cheque'].includes(recordedMethod)) {
          setOfflinePaymentMethod(recordedMethod as typeof offlinePaymentMethod);
        }
        const recordedReference = String(
          latestPayment?.provider_payment_id ||
            initialPayment?.provider_payment_id ||
            ansObj.offline_payment_reference ||
            '',
        ).trim();
        if (recordedReference) {
          setOfflinePaymentReference(recordedReference);
        }
        if (app.bloodGroup) setBloodGroup(app.bloodGroup);
        if (app.religion) setReligion(app.religion);
        if (app.category) setCategory(app.category);
        if (app.caste) setCaste(app.caste);
        if (app.motherTongue) setMotherTongue(app.motherTongue);
        if (app.languagesKnown) setLanguagesKnown(app.languagesKnown);

        // Photo URL
        const existingPhoto = app.photoUrl || (app.answers as any)?.photo_url || (app.answers as any)?.photo_base64;
        if (existingPhoto) {
          setPhotoUrl(existingPhoto);
          setPhotoPreview(getFullPhotoUrl(existingPhoto));
        }

        if (app.courseId) setSelectedCourseId(app.courseId);
        if (app.branchId) setSelectedBranchId(app.branchId);
        if (app.batchId) setSelectedBatchId(app.batchId);

        if (app.parent && app.parent !== '-') setGuardianName(app.parent);
        if (app.parentPhone && app.parentPhone !== '-') setGuardianPhone(app.parentPhone);
        if (app.guardianEmail) setGuardianEmail(app.guardianEmail);

        if (app.answers) {
          const ans = app.answers as Record<string, any>;
          if (ans.mode) setStudyMode(ans.mode);
          if (ans.address) setCurrentAddress(ans.address);
          if (ans.city) setCity(ans.city);
          if (ans.state) setState(ans.state);
          if (ans.pincode) setPincode(ans.pincode);
          if (ans.permanent_address) setPermanentAddress(ans.permanent_address);
          if (ans.remarks) setOtherRemarks(ans.remarks);
          if (ans.relationship) setGuardianRelationship(ans.relationship);
          if (ans.guardian_occupation) setGuardianOccupation(ans.guardian_occupation);
          if (ans.father_name) setFatherName(ans.father_name);
          if (ans.mother_name) setMotherName(ans.mother_name);
          if (ans.academic_records && Array.isArray(ans.academic_records) && ans.academic_records.length > 0) {
            setAcademicRecords(ans.academic_records);
          }
        }
      })
      .catch((err) => {
        console.error('Failed to load admission for edit:', err);
        showError('Load Failed', 'Unable to retrieve application details for editing.');
      })
      .finally(() => {
        setIsLoadingDetails(false);
      });
  }, [applicationId, isReadmissionQuery]);

  const filteredCourses = useMemo(() => {
    const matched = courses.filter((c) => courseMatchesBranch(c, selectedBranchId));
    if (isEditMode && selectedCourseId && !matched.some((c) => c.id === selectedCourseId)) {
      const current = courses.find((c) => c.id === selectedCourseId);
      if (current) return [current, ...matched];
    }
    return matched;
  }, [courses, selectedBranchId, isEditMode, selectedCourseId]);

  const handleCourseChange = (courseId: string, branchOverride?: string) => {
    const activeBranchId = branchOverride !== undefined ? branchOverride : selectedBranchId;
    setSelectedCourseId(courseId);
    if (!courseId) {
      setSelectedBatchId('');
      return;
    }
    const matchingBatches = batches.filter(
      (b) =>
        b.course_id === courseId &&
        (!activeBranchId || !b.branch_id || b.branch_id === activeBranchId) &&
        !['cancelled', 'canceled', 'suspended', 'inactive', 'discontinued', 'completed'].includes(
          String(b.status || '').trim().toLowerCase(),
        ),
    );
    if (matchingBatches.length > 0) {
      setSelectedBatchId(matchingBatches[0].id);
    } else {
      setSelectedBatchId('');
    }
  };

  useEffect(() => {
    if (isEditMode) return;
    if (!selectedCourseId) {
      setRollNumber('');
      return;
    }
    let active = true;
    getNextAdmissionRollNumber(selectedCourseId)
      .then((nextRoll) => {
        if (active && nextRoll) setRollNumber(nextRoll);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [isEditMode, selectedCourseId]);

  const handleBranchChange = (nextBranchId: string) => {
    setSelectedBranchId(nextBranchId);
    const nextMatching = courses.filter((c) => courseMatchesBranch(c, nextBranchId));
    if (selectedCourseId && !nextMatching.some((c) => c.id === selectedCourseId)) {
      handleCourseChange('', nextBranchId);
    }
  };

  // Photo Select (Base64 preview + Multer upload)
  const handlePhotoSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      showWarning('Invalid Format', 'Please upload a valid image file (PNG, JPG, WEBP).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showWarning('File Too Large', 'Student photograph size should be under 5MB.');
      return;
    }

    setPhotoFileName(file.name);

    // 1. Base64 preview
    const reader = new FileReader();
    reader.onload = () => {
      const b64 = reader.result as string;
      setPhotoPreview(b64);
      setPhotoBase64(b64);
    };
    reader.readAsDataURL(file);

    // 2. Multer server upload
    try {
      setIsPhotoUploading(true);
      const res = await uploadAdmissionPhoto(file);
      if (res?.photo_url) {
        setPhotoUrl(res.photo_url);
      }
    } catch (err: unknown) {
      console.warn('Multer upload note:', err);
    } finally {
      setIsPhotoUploading(false);
    }
  };

  const handleRemovePhoto = () => {
    setPhotoPreview(null);
    setPhotoBase64(null);
    setPhotoUrl(null);
    setPhotoFileName('');
    if (photoFileInputRef.current) {
      photoFileInputRef.current.value = '';
    }
  };

  const convertFile = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = reader.result as string;
        resolve(result.includes(',') ? result.split(',')[1] : result);
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });

  const handleFormSubmit = async () => {
    const fullName = `${studentFirstName} ${studentLastName}`.trim();
    if (fullName.length < 2 || fullName.length > 150) {
      showWarning('Invalid Student Name', 'Enter a student name between 2 and 150 characters.');
      goToSection(formSections[0]);
      return;
    }
    if (!gender) {
      showWarning('Required Field', 'Please select the student’s gender.');
      goToSection(formSections[0]);
      return;
    }
    if (!/^[0-9]{10}$/.test(phone)) {
      showWarning('Invalid Phone Number', 'Enter a valid 10-digit student mobile number.');
      goToSection(formSections[0]);
      return;
    }
    if (email.length > 150 || (email.trim() !== '' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))) {
      showWarning('Invalid Email Address', 'Enter a valid email address of 150 characters or fewer.');
      goToSection(formSections[0]);
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    const validDate = (value: string) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
      const parsed = new Date(`${value}T00:00:00.000Z`);
      return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
    };
    if ((dob && (!validDate(dob) || dob > today)) || !validDate(admissionDate)) {
      showWarning('Invalid Date', 'Enter a valid date of birth and admission date.');
      goToSection(formSections[0]);
      return;
    }
    if (!city.trim() || city.length > 100 || pincode.length > 6) {
      showWarning('Invalid Address', 'Enter a city of 100 characters or fewer and a valid 6-digit PIN code.');
      goToSection(formSections[2]);
      return;
    }
    if (pincode && !/^[0-9]{6}$/.test(pincode)) {
      showWarning('Invalid PIN Code', 'Enter a valid 6-digit PIN code.');
      goToSection(formSections[2]);
      return;
    }
    const lengthLimits: Array<[string, number, FormSectionDefinition]> = [
      [academicYear, 50, formSections[0]],
      [admissionNo, 50, formSections[0]],
      [rollNumber, 50, formSections[1]],
      [bloodGroup, 10, formSections[0]],
      [religion, 50, formSections[0]],
      [category, 50, formSections[0]],
      [caste, 100, formSections[0]],
      [motherTongue, 50, formSections[0]],
      [languagesKnown, 255, formSections[0]],
      [guardianName || fatherName || `${studentFirstName}'s Parent`, 150, formSections[2]],
      [guardianRelationship, 50, formSections[2]],
      [guardianOccupation, 150, formSections[2]],
      [fatherName, 150, formSections[2]],
      [motherName, 150, formSections[2]],
      [currentAddress, 255, formSections[2]],
      [state, 100, formSections[2]],
      [permanentAddress, 500, formSections[2]],
      [otherRemarks, 2000, formSections[4]],
      [feeCadence, 50, formSections[4]],
      [offlinePaymentReference, 150, formSections[4]],
    ];
    const invalidLength = lengthLimits.find(([value, max]) => value.length > max);
    if (invalidLength) {
      showWarning('Input Too Long', `A field exceeds its maximum length of ${invalidLength[1]} characters.`);
      goToSection(invalidLength[2]);
      return;
    }
    if (guardianPhone && !/^[0-9]{10}$/.test(guardianPhone)) {
      showWarning('Invalid Phone Number', 'Enter a valid 10-digit guardian contact number.');
      goToSection(formSections[2]);
      return;
    }
    if (guardianEmail.length > 150 || (guardianEmail.trim() !== '' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guardianEmail.trim()))) {
      showWarning('Invalid Email Address', 'Enter a valid guardian email address of 150 characters or fewer.');
      goToSection(formSections[2]);
      return;
    }
    if (academicRecords.length > 20 || academicRecords.some((record) =>
      record.exam_passed.length > 100 ||
      record.institute_name.length > 200 ||
      record.passing_year.length > 4 ||
      record.grade.length > 50
    )) {
      showWarning('Invalid Academic Records', 'Check the length of each academic record; no more than 20 records may be submitted.');
      goToSection(formSections[3]);
      return;
    }
    if (
      selectedCourse &&
      (!Number.isFinite(Number(selectedCourse.total_fees || 0)) ||
        Number(selectedCourse.total_fees || 0) < 0 ||
        Number(selectedCourse.total_fees || 0) > 100000000)
    ) {
      showWarning('Invalid Course Fee', 'Course fees must be between 0 and 100,000,000.');
      goToSection(formSections[1]);
      return;
    }
    if (
      feePlanType === 'installment' &&
      (!Number.isInteger(selectedInstallmentCount) || selectedInstallmentCount < 1 || selectedInstallmentCount > 24)
    ) {
      showWarning('Invalid Installment Plan', 'Select between 1 and 24 installments.');
      goToSection(formSections[4]);
      return;
    }
    if (selectedBranchId && branches.length > 0 && !branches.some((branch) => branch.id === selectedBranchId)) {
      showWarning('Invalid Branch', 'Please select a valid Campus / Branch.');
      goToSection(formSections[1]);
      return;
    }
    if (selectedCourseId && !courses.some((c) => c.id === selectedCourseId)) {
      showWarning('Invalid Course', 'Please select an active Course.');
      goToSection(formSections[1]);
      return;
    }
    if (
      selectedBatchId &&
      !batches.some((b) => b.id === selectedBatchId && (!selectedCourseId || b.course_id === selectedCourseId))
    ) {
      showWarning('Invalid Batch', 'The selected batch is unavailable or inactive. Please choose an active batch or None.');
      goToSection(formSections[1]);
      return;
    }
    if (selectedCourseId && existingStudentMeta?.enrolledCourseIds.includes(selectedCourseId)) {
      showWarning(
        'Already Enrolled',
        'This student is already actively enrolled in the selected course. Choose a different course.',
      );
      goToSection(formSections[1]);
      return;
    }
    // if (!isEditMode && !identityProofFile) {
    //   showWarning(
    //     'Aadhaar Card Required',
    //     'Please upload the student Aadhaar Card / Identity Proof document before submitting.',
    //   );
    //   goToSection(formSections[4]);
    //   return;
    // }

    if (!isEditMode) {
      for (const rule of activeDocumentRules) {
        if (rule.is_mandatory && !dynamicDocFiles[rule.id]) {
          showWarning(
            'Mandatory Document Required',
            `Please upload "${rule.name}" before submitting.`,
          );
          goToSection(formSections[4]);
          return;
        }
      }
    }

    const requireDeclaration = systemSettings?.admission_form_settings?.require_declaration !== false;
    if (requireDeclaration && !declarationAccepted) {
      showWarning('Declaration Required', 'Please confirm the admission declaration checkbox before submitting.');
      goToSection(formSections[4]);
      return;
    }

    try {
      setIsSubmitting(true);

      const documentsPayload: Array<{
        name: string;
        mime_type: string;
        document_type: string;
        content_base64: string;
        replace_storage_key?: string;
      }> = [];

      if (photoBase64 && (!isEditMode || !photoUrl)) {
        documentsPayload.push({
          name: photoFileName || 'student_photo.jpg',
          mime_type: 'image/jpeg',
          document_type: 'student_photo',
          content_base64: photoBase64.includes(',') ? photoBase64.split(',')[1] : photoBase64,
        });
      }

      if (marksheetFile) {
        const b64 = await convertFile(marksheetFile);
        documentsPayload.push({
          name: marksheetFile.name,
          mime_type: marksheetFile.type || 'application/pdf',
          document_type: 'academic_record',
          content_base64: b64,
          ...(isEditMode && matchedFallbackMarksheetDoc?.storageKey
            ? { replace_storage_key: matchedFallbackMarksheetDoc.storageKey }
            : {}),
        });
      }

      if (otherDocFile) {
        const b64 = await convertFile(otherDocFile);
        documentsPayload.push({
          name: otherDocFile.name,
          mime_type: otherDocFile.type || 'application/pdf',
          document_type: 'other_document',
          content_base64: b64,
          ...(isEditMode && matchedFallbackOtherDoc?.storageKey
            ? { replace_storage_key: matchedFallbackOtherDoc.storageKey }
            : {}),
        });
      }

      for (const rule of activeDocumentRules) {
        const file = dynamicDocFiles[rule.id];
        if (!file) continue;
        const b64 = await convertFile(file);
        const docType = /aadhaar|adhar|identity/i.test(rule.name)
          ? 'identity_proof'
          : /marksheet|certificate|academic|transcript/i.test(rule.name)
            ? 'academic_record'
            : 'other_document';
        const existingRuleDoc = isEditMode ? matchedDocByRuleId[rule.id] : null;
        documentsPayload.push({
          name: `${rule.name} - ${file.name}`,
          mime_type: file.type || 'application/pdf',
          document_type: docType,
          content_base64: b64,
          ...(existingRuleDoc?.storageKey ? { replace_storage_key: existingRuleDoc.storageKey } : {}),
        });
      }

      const effectiveGuardianName = guardianName || fatherName || `${studentFirstName}'s Parent`;
      const effectiveGuardianPhone = guardianPhone || phone;

      const payload = {
        student_name: fullName,
        date_of_birth: dob || '2000-01-01',
        gender,
        phone,
        email: email || `${phone}@student.local`,
        course_id: selectedCourseId || null,
        branch_id: selectedBranchId || null,
        batch_id: selectedBatchId || null,
        mode: studyMode,
        guardian_name: effectiveGuardianName,
        guardian_phone: effectiveGuardianPhone,
        guardian_email: guardianEmail || email || '',
        address: currentAddress || 'Campus Area',
        city: city || 'City',
        state: state || 'State',
        pincode: pincode || '000000',
        academic_records: academicRecords,
        remarks: otherRemarks,
        declaration_accepted: Boolean(declarationAccepted),
        documents: documentsPayload,
        // Common required fields:
        academic_year: academicYear,
        admission_no: admissionNo,
        roll_number: rollNumber,
        admission_date: admissionDate || todayDateString,
        status: status || 'submitted',
        existing_student_id: prefillStudentId || undefined,
        blood_group: bloodGroup,
        religion: religion,
        category: category,
        caste: caste,
        mother_tongue: motherTongue,
        languages_known: languagesKnown,
        photo_url: photoUrl || undefined,
        photo_base64: photoBase64 || undefined,
        answers: {
          father_name: fatherName,
          mother_name: motherName,
          relationship: guardianRelationship,
          guardian_occupation: guardianOccupation,
          permanent_address: permanentAddress,
          mode: studyMode,
          address: currentAddress,
          city,
          state,
          pincode,
          academic_records: academicRecords,
          remarks: otherRemarks,
          photo_url: photoUrl,
        },
      };

      const requiresPositivePayment =
        showCourseFeePlans &&
        paymentCollectionMode !== 'pay_later' &&
        (!isEditMode ||
          isReadmissionQuery ||
          wasClosedOrRefunded ||
          isCourseChangedInEdit ||
          existingNetPaid <= 0.005);

      if (requiresPositivePayment && (!Number.isFinite(effectiveDueTodayAmount) || effectiveDueTodayAmount <= 0)) {
        showError('Invalid Payment Amount', 'Please enter a valid payment amount greater than ₹0.');
        setIsSubmitting(false);
        return;
      }

      if (
        showCourseFeePlans &&
        paymentCollectionMode !== 'pay_later' &&
        effectiveDueTodayAmount > 0 &&
        maxPayableToday > 0 &&
        effectiveDueTodayAmount > maxPayableToday + 0.01
      ) {
        showError(
          'Invalid Payment Amount',
          `Payment amount cannot exceed ₹${maxPayableToday.toLocaleString('en-IN')}.`,
        );
        setIsSubmitting(false);
        return;
      }

      if (isEditMode && applicationId) {
        const feePlanFields =
          selectedCourse && selectedCourseTotal > 0
            ? {
                fee_plan: feePlanType,
                fee_cadence: feePlanType === 'installment' ? feeCadence : 'one_time',
                first_due_date: firstDueDate,
                installment_count: feePlanType === 'installment' ? selectedInstallmentCount : 1,
                installment_amount: activePlan?.dueNowAmount,
                total_fee_amount: selectedCourseTotal,
              }
            : {};

        if (
          showCourseFeePlans &&
          paymentCollectionMode === 'razorpay' &&
          paymentGateway?.is_active &&
          effectiveDueTodayAmount > 0
        ) {
          const scriptLoaded = await loadRazorpayCheckoutScript();
          if (!scriptLoaded) {
            showError('Gateway Error', 'Unable to load Razorpay checkout script. Check your internet connection.');
            setIsSubmitting(false);
            return;
          }

          const orderInfo = await createAdminAdmissionPaymentOrder({
            amount: effectiveDueTodayAmount,
            course_id: selectedCourseId,
            student_name: fullName,
            student_email: payload.email,
            student_phone: phone,
            application_id: applicationId,
          });

          const RazorpayCtor = (window as unknown as { Razorpay?: new (opts: Record<string, unknown>) => { open: () => void } }).Razorpay;
          if (!RazorpayCtor) {
            throw new Error('Razorpay checkout failed to initialize');
          }

          const options: Record<string, unknown> = {
            key: orderInfo.key_id,
            amount: orderInfo.amount,
            currency: orderInfo.currency,
            name: orderInfo.institution_name || 'Class Management',
            description: `Re-admission Fee - ${selectedCourse?.name || 'Course'}`,
            order_id: orderInfo.order_id,
            prefill: {
              name: fullName,
              email: payload.email,
              contact: phone,
            },
            theme: { color: '#2563eb' },
            handler: async (response: {
              razorpay_payment_id: string;
              razorpay_order_id: string;
              razorpay_signature: string;
            }) => {
              try {
                setIsSubmitting(true);
                await updateAdmissionApplication(applicationId, {
                  ...(payload as any),
                  ...feePlanFields,
                  payment_type: 'online',
                  payment_collection_mode: 'razorpay',
                  paid_amount: effectiveDueTodayAmount,
                  razorpay_order_id: response.razorpay_order_id,
                  razorpay_payment_id: response.razorpay_payment_id,
                  razorpay_signature: response.razorpay_signature,
                });
                await showSuccess(
                  'Admission & Payment Confirmed',
                  `Payment of ₹${effectiveDueTodayAmount.toLocaleString('en-IN')} verified via Razorpay (Txn: ${response.razorpay_payment_id}). Ref: ${admissionNo}`
                );
                navigate(`/students/admission/${encodeURIComponent(applicationId)}`);
              } catch (postErr: unknown) {
                const msg = postErr instanceof Error ? postErr.message : 'Unable to save admission after payment.';
                showError(
                  'Admission Save Failed After Payment',
                  `${msg} Razorpay Payment ID: ${response.razorpay_payment_id} (Order: ${response.razorpay_order_id}).`
                );
              } finally {
                setIsSubmitting(false);
              }
            },
            modal: {
              ondismiss: () => {
                setIsSubmitting(false);
              },
            },
          };

          const rzp = new RazorpayCtor(options);
          rzp.open();
          return;
        }

        const isEditOfflineNow =
          showCourseFeePlans && paymentCollectionMode === 'offline_now' && effectiveDueTodayAmount > 0;
        const shouldSendUnpaidMode =
          showCourseFeePlans &&
          existingNetPaid <= 0.005 &&
          effectiveDueTodayAmount <= 0;
        await updateAdmissionApplication(applicationId, {
          ...(payload as any),
          ...feePlanFields,
          ...(isEditOfflineNow
            ? {
                payment_type: 'offline',
                payment_collection_mode: 'offline_now',
                paid_amount: effectiveDueTodayAmount,
                offline_payment_method: offlinePaymentMethod,
                offline_payment_reference: offlinePaymentReference,
              }
            : shouldSendUnpaidMode
              ? {
                  payment_type: 'offline',
                  payment_collection_mode: 'pay_later',
                  paid_amount: 0,
                }
              : {}),
        });
        await showSuccess(
          isEditOfflineNow ? 'Admission Updated & Fee Collected' : 'Admission Updated',
          isEditOfflineNow
            ? `Admission updated and ₹${effectiveDueTodayAmount.toLocaleString('en-IN')} recorded via ${offlinePaymentMethod.toUpperCase()}. Ref: ${admissionNo}`
            : `Student admission details updated successfully! Ref: ${admissionNo}`
        );
        navigate(`/students/admission/${encodeURIComponent(applicationId)}`);
        return;
      }

      if (paymentCollectionMode === 'razorpay' && paymentGateway?.is_active && effectiveDueTodayAmount > 0) {
        const scriptLoaded = await loadRazorpayCheckoutScript();
        if (!scriptLoaded) {
          showError('Gateway Error', 'Unable to load Razorpay checkout script. Check your internet connection.');
          setIsSubmitting(false);
          return;
        }

        const orderInfo = await createAdminAdmissionPaymentOrder({
          amount: effectiveDueTodayAmount,
          course_id: selectedCourseId,
          student_name: fullName,
          student_email: payload.email,
          student_phone: phone,
          existing_student_id: prefillStudentId || undefined,
        });

        const RazorpayCtor = (window as unknown as { Razorpay?: new (opts: Record<string, unknown>) => { open: () => void } }).Razorpay;
        if (!RazorpayCtor) {
          throw new Error('Razorpay checkout failed to initialize');
        }

        const options: Record<string, unknown> = {
          key: orderInfo.key_id,
          amount: orderInfo.amount,
          currency: orderInfo.currency,
          name: orderInfo.institution_name || 'Class Management',
          description: `Admission Fee - ${selectedCourse?.name || 'Course'}`,
          order_id: orderInfo.order_id,
          prefill: {
            name: fullName,
            email: payload.email,
            contact: phone,
          },
          theme: { color: '#2563eb' },
          handler: async (response: {
            razorpay_payment_id: string;
            razorpay_order_id: string;
            razorpay_signature: string;
          }) => {
            try {
              setIsSubmitting(true);
              const result = await createAdmissionApplication({
                ...(payload as any),
                payment_type: 'online',
                payment_collection_mode: 'razorpay',
                fee_plan: feePlanType,
                fee_cadence: feePlanType === 'installment' ? feeCadence : 'one_time',
                first_due_date: firstDueDate,
                installment_count: feePlanType === 'installment' ? selectedInstallmentCount : 1,
                installment_amount: activePlan?.dueNowAmount,
                total_fee_amount: Number(selectedCourse?.total_fees || 0),
                paid_amount: effectiveDueTodayAmount,
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              });
              await showSuccess(
                'Admission & Payment Confirmed',
                `Payment of ₹${effectiveDueTodayAmount.toLocaleString('en-IN')} verified via Razorpay (Txn: ${response.razorpay_payment_id}). Reference: ${result.applicationNo}`
              );
              navigate(
                prefillStudentId
                  ? `/students/${encodeURIComponent(prefillStudentId)}`
                  : `/students/admission/${encodeURIComponent(result.id)}`,
              );
            } catch (postErr: unknown) {
              const msg = postErr instanceof Error ? postErr.message : 'Unable to save admission after payment.';
              showError(
                'Admission Save Failed After Payment',
                `${msg} Razorpay Payment ID: ${response.razorpay_payment_id} (Order: ${response.razorpay_order_id}).`
              );
            } finally {
              setIsSubmitting(false);
            }
          },
          modal: {
            ondismiss: () => {
              setIsSubmitting(false);
            },
          },
        };

        const rzp = new RazorpayCtor(options);
        rzp.open();
        return;
      }

      const isOfflineNow = paymentCollectionMode === 'offline_now' && effectiveDueTodayAmount > 0;
      const result = await createAdmissionApplication({
        ...(payload as any),
        payment_type: 'offline',
        payment_collection_mode: isOfflineNow ? 'offline_now' : 'pay_later',
        fee_plan: feePlanType,
        fee_cadence: feePlanType === 'installment' ? feeCadence : 'one_time',
        first_due_date: firstDueDate,
        installment_count: feePlanType === 'installment' ? selectedInstallmentCount : 1,
        installment_amount: activePlan?.dueNowAmount,
        total_fee_amount: Number(selectedCourse?.total_fees || 0),
        paid_amount: isOfflineNow ? effectiveDueTodayAmount : 0,
        offline_payment_method: isOfflineNow ? offlinePaymentMethod : undefined,
        offline_payment_reference: isOfflineNow ? offlinePaymentReference : undefined,
      });

      await showSuccess(
        'Admission Confirmed',
        isOfflineNow
          ? `Admission created and ₹${effectiveDueTodayAmount.toLocaleString('en-IN')} (${offlinePaymentMethod.replace('_', ' ')}) recorded! Reference: ${result.applicationNo}`
          : `Student admission created successfully! Reference: ${result.applicationNo}`
      );
      navigate(
        prefillStudentId
          ? `/students/${encodeURIComponent(prefillStudentId)}`
          : `/students/admission/${encodeURIComponent(result.id)}`,
      );
    } catch (err: unknown) {
      showError('Submission Failed', err instanceof Error ? err.message : 'Error submitting admission');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDownloadExistingDoc = async (doc: AdmissionDocument) => {
    setDownloadingDocKey(doc.storageKey);
    try {
      await downloadAdmissionDocument(doc);
    } catch (err) {
      showError('Download Failed', err instanceof Error ? err.message : 'Unable to download document.');
    } finally {
      setDownloadingDocKey(null);
    }
  };

  const renderUploadedDocumentBox = (doc: AdmissionDocument) => {
    const verStatus = String(doc.verification || 'pending').toLowerCase();
    const statusBadgeClass =
      verStatus === 'verified'
        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
        : verStatus === 'rejected'
          ? 'bg-rose-50 text-rose-700 border-rose-200'
          : 'bg-sky-50 text-sky-700 border-sky-200';
    const statusLabel =
      verStatus === 'verified' ? 'Verified' : verStatus === 'rejected' ? 'Rejected' : 'Uploaded';

    return (
      <div className="mt-2.5 rounded-md border border-default-200 bg-white px-2.5 py-2 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <LuFileText className="size-4 shrink-0 text-primary" />
            <div className="min-w-0">
              <p className="truncate font-medium text-default-800" title={doc.fileName}>
                {doc.fileName}
              </p>
              <p className="text-[11px] text-default-500">
                {doc.uploadedAt ? `Uploaded ${doc.uploadedAt}` : 'Uploaded'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusBadgeClass}`}>
              {statusLabel}
            </span>
            <button
              type="button"
              onClick={() => setPreviewingDocument(doc)}
              className="inline-flex items-center gap-1 rounded border border-default-200 bg-white px-2 py-1 text-[11px] font-medium text-default-700 hover:bg-default-50"
            >
              <LuEye className="size-3" />
              Preview
            </button>
            <button
              type="button"
              disabled={downloadingDocKey === doc.storageKey}
              onClick={() => void handleDownloadExistingDoc(doc)}
              className="inline-flex items-center gap-1 rounded border border-default-200 bg-white px-2 py-1 text-[11px] font-medium text-default-700 hover:bg-default-50 disabled:opacity-50"
            >
              <LuDownload className="size-3" />
              {downloadingDocKey === doc.storageKey ? 'Downloading...' : 'Download'}
            </button>
          </div>
        </div>
        {verStatus === 'rejected' && doc.reviewerNote && (
          <p className="mt-1 text-[11px] font-medium text-rose-600">
            Rejected: {doc.reviewerNote}
          </p>
        )}
      </div>
    );
  };

  const activeSectionIndex = Math.max(
    0,
    formSections.findIndex((s) => s.id === activeSection),
  );

  const goToSection = (section: FormSectionDefinition) => {
    setActiveSection(section.id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const renderStepFooter = (stepIndex: number) => {
    const prevSection = stepIndex > 0 ? formSections[stepIndex - 1] : null;
    const nextSection = stepIndex < formSections.length - 1 ? formSections[stepIndex + 1] : null;
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-default-200 pt-4">
        <div>
          {prevSection ? (
            <button
              type="button"
              onClick={() => goToSection(prevSection)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-4 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50"
            >
              <LuChevronLeft className="size-4" />
              Previous: {prevSection.title}
            </button>
          ) : (
            <span className="text-xs text-default-500">
              Step {stepIndex + 1} of {formSections.length}
            </span>
          )}
        </div>
        {nextSection && (
          <button
            type="button"
            onClick={() => goToSection(nextSection)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-primary/90"
          >
            Next: {nextSection.title}
            <LuChevronRight className="size-4" />
          </button>
        )}
      </div>
    );
  };

  if (isLoadingDetails) {
    return (
      <div className="card p-8 text-center text-sm text-default-600">
        Loading admission details for editing...
      </div>
    );
  }

  return (
    <>
      <PageMeta title={isEditMode ? `Edit Admission - ${admissionNo}` : 'Add Student Admission'} />
      <main className="space-y-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center justify-end">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to={
                isEditMode
                  ? `/students/admission/${encodeURIComponent(applicationId!)}`
                  : prefillStudentId
                    ? `/students/${encodeURIComponent(prefillStudentId)}`
                    : '/students/admission'
              }
              className="btn border border-default-200 bg-white text-default-700"
            >
              <LuArrowLeft className="me-1.5 size-4" />
              {isEditMode ? 'Back to Details' : prefillStudentId ? 'Back to Student Profile' : 'Back to List'}
            </Link>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleFormSubmit}
              className={`btn text-white disabled:opacity-50 ${
                showCourseFeePlans &&
                paymentCollectionMode === 'razorpay' &&
                paymentGateway?.is_active &&
                effectiveDueTodayAmount > 0
                  ? 'bg-amber-500 hover:bg-amber-600'
                  : 'bg-primary hover:bg-primary/90'
              }`}
            >
              {isSubmitting ? (
                <LuCheck className="me-1.5 size-4" />
              ) : showCourseFeePlans &&
                paymentCollectionMode === 'razorpay' &&
                paymentGateway?.is_active &&
                effectiveDueTodayAmount > 0 ? (
                <LuWallet className="me-1.5 size-4" />
              ) : isEditMode ? (
                <LuCheck className="me-1.5 size-4" />
              ) : (
                <LuPlus className="me-1.5 size-4" />
              )}
              {isSubmitting
                ? isEditMode
                  ? 'Saving Changes...'
                  : 'Enrolling...'
                : showCourseFeePlans &&
                    paymentCollectionMode === 'razorpay' &&
                    paymentGateway?.is_active &&
                    effectiveDueTodayAmount > 0
                  ? `Pay ₹${effectiveDueTodayAmount.toLocaleString('en-IN')} via Razorpay & ${isEditMode ? 'Save' : 'Submit'}`
                  : showCourseFeePlans &&
                      paymentCollectionMode === 'offline_now' &&
                      effectiveDueTodayAmount > 0
                    ? `Collect ₹${effectiveDueTodayAmount.toLocaleString('en-IN')} & ${isEditMode ? 'Save' : 'Submit'}`
                    : isEditMode
                      ? 'Update Admission'
                      : 'Confirm Admission & Enroll'}
            </button>
          </div>
        </div>

        {isEditMode && (isReadmissionQuery || wasClosedOrRefunded) && (
          <div className="rounded-xl border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-950">
            <p className="font-semibold">
              Re-admission / Re-open Review Mode: {admissionNo}
            </p>
            <p className="mt-0.5 text-xs text-violet-800">
              Existing student &amp; guardian details are prefilled below. Update the Course, Branch, Batch, Study Mode, or other details as needed, then choose a Fee Plan &amp; Payment Method at the bottom to collect fees and re-enroll the student.
              {existingRefunded > 0
                ? ` (Previously refunded: ₹${existingRefunded.toLocaleString('en-IN')} • Net Paid: ₹${existingNetPaid.toLocaleString('en-IN')})`
                : ''}
            </p>
          </div>
        )}

        {existingStudentMeta && (
          <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-950">
            <p className="font-semibold">
              Additional Course Admission for Existing Student: {existingStudentMeta.name} ({existingStudentMeta.student_id})
            </p>
            <p className="mt-0.5 text-xs text-indigo-800">
              {existingStudentMeta.enrolledCourses.length > 0
                ? `Already enrolled in: ${existingStudentMeta.enrolledCourses.join(', ')}. `
                : ''}
              Select the new Course, Batch, Fee Plan, and Payment below — this admission will automatically merge into the same student profile.
            </p>
          </div>
        )}

        <div className="space-y-4">
          {/* Horizontal 5-Step Tabs */}
          <div className="rounded-xl border border-default-200 bg-white p-2 shadow-sm">
            <nav className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-5" aria-label="Student admission sections">
              {formSections.map((section, idx) => {
                const Icon = section.icon;
                const isActive = activeSection === section.id;
                const isCompleted = idx < activeSectionIndex;
                return (
                  <button
                    key={section.id}
                    type="button"
                    onClick={() => goToSection(section)}
                    aria-current={isActive ? 'step' : undefined}
                    className={`flex items-center gap-2 rounded-lg px-3 py-2.5 text-start text-sm transition ${
                      isActive
                        ? 'bg-primary text-white font-semibold shadow-xs'
                        : isCompleted
                          ? 'bg-primary/10 text-primary font-medium hover:bg-primary/15'
                          : 'text-default-600 hover:bg-default-50 hover:text-default-900'
                    }`}
                  >
                    <span
                      className={`flex size-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                        isActive
                          ? 'bg-white/20 text-white'
                          : isCompleted
                            ? 'bg-primary text-white'
                            : 'bg-default-200 text-default-700'
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <Icon className="size-4 shrink-0" />
                    <span className="truncate">{section.title}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Form Content (Active Step Only) */}
          <form className="min-w-0" onSubmit={(e) => e.preventDefault()}>
            {/* 1. PERSONAL INFORMATION */}
            {activeSection === formSections[0].id && (
            <FormSection {...formSections[0]}>
              {/* Profile Photo (Base64 & Multer Upload) */}
              <div>
                <span className="mb-2 block text-xs font-semibold text-default-700">
                  Student Profile Photo (Base64 Preview &amp; Server Multer Upload)
                </span>
                <div className="flex flex-wrap items-center gap-4 bg-default-50 p-4 rounded-xl border border-default-200">
                  <div className="relative flex size-20 items-center justify-center overflow-hidden rounded-full border-2 border-dashed border-default-300 bg-white text-default-500 shadow-sm shrink-0">
                    {photoPreview ? (
                      <img src={photoPreview} alt="Student Preview" className="size-full object-cover" />
                    ) : (
                      <LuImagePlus className="size-7 text-default-400" />
                    )}
                  </div>
                  <div className="flex-1 min-w-[200px]">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        ref={photoFileInputRef}
                        id="student-photo-file"
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        className="sr-only"
                        onChange={handlePhotoSelect}
                      />
                      <label
                        htmlFor="student-photo-file"
                        className="btn btn-sm cursor-pointer border border-default-300 bg-white text-default-700 hover:bg-default-100"
                      >
                        <LuUpload className="me-1.5 size-4" />
                        {photoPreview ? 'Change Photo' : 'Upload Profile Photo'}
                      </label>
                      {photoPreview && (
                        <button
                          type="button"
                          onClick={handleRemovePhoto}
                          className="btn btn-sm bg-rose-50 border border-rose-200 text-rose-600 hover:bg-rose-100"
                        >
                          <LuTrash2 className="me-1 size-3.5" />
                          Remove
                        </button>
                      )}
                    </div>
                    <p className="mt-1.5 text-xs text-default-500">
                      {isPhotoUploading
                        ? 'Uploading photo to server storage...'
                        : photoFileName
                        ? `Selected: ${photoFileName} (Uploaded)`
                        : 'JPG, PNG, or WEBP up to 5MB. Automatically stored as Base64 and saved via Multer.'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {/* Academic Year */}
                <label className="block min-w-0 text-xs font-medium text-default-700">
                  Academic Year *
                  <input
                    className={`${inputClass.replace('bg-white', 'bg-default-50')} cursor-not-allowed text-default-700`}
                    type="text"
                    maxLength={50}
                    value={academicYear}
                    readOnly
                    aria-readonly="true"
                    title="Configured in System Settings"
                  />
                </label>

                {/* Admission Date */}
                <label className="block min-w-0 text-xs font-medium text-default-700">
                  Admission Date *
                  <input
                    className={inputClass}
                    type="date"
                    value={admissionDate}
                    onChange={(e) => setAdmissionDate(e.target.value)}
                  />
                </label>

                {/* Admission Number */}
                <label className="block min-w-0 text-xs font-medium text-default-700">
                  <span className="flex justify-between items-center">
                    <span>Admission Number *</span>
                    <button
                      type="button"
                      onClick={() => setAdmissionNo(generateAdmissionNo())}
                      className="text-[10px] text-primary hover:underline flex items-center gap-0.5"
                    >
                      <LuRefreshCw className="size-2.5" /> Auto
                    </button>
                  </span>
                  <input
                    className={inputClass}
                    type="text"
                    maxLength={50}
                    value={admissionNo}
                    onChange={(e) => setAdmissionNo(e.target.value)}
                  />
                </label>

                {/* Admission Status - only shown in Edit Mode for Admin */}
                {isEditMode && (
                  <label className="block min-w-0 text-xs font-medium text-default-700">
                    Admission Status *
                    <SearchableSelect
                      className={inputClass}
                      value={status}
                      onChange={(e) => setStatus(e.target.value)}
                    >
                      <option value="submitted">Application Submitted</option>
                      <option value="under_review">Under Review</option>
                      <option value="approved">Approved</option>
                      <option value="rejected">Rejected</option>
                      <option value="withdrawn">Withdrawn</option>
                    </SearchableSelect>
                  </label>
                )}

                {/* Student First Name */}
                <label className="block min-w-0 text-xs font-medium text-default-700">
                  Student First Name *
                  <input
                    className={inputClass}
                    type="text"
                    required
                    maxLength={150}
                    placeholder="e.g. Rahul"
                    value={studentFirstName}
                    onChange={(e) => setStudentFirstName(e.target.value)}
                  />
                </label>

                {/* Student Last Name */}
                <label className="block min-w-0 text-xs font-medium text-default-700">
                  Student Last Name
                  <input
                    className={inputClass}
                    type="text"
                    maxLength={150}
                    placeholder="e.g. Sharma"
                    value={studentLastName}
                    onChange={(e) => setStudentLastName(e.target.value)}
                  />
                </label>

                {/* Gender */}
                <label className="block min-w-0 text-xs font-medium text-default-700">
                  Gender *
                  <SearchableSelect
                    className={inputClass}
                    value={gender}
                    onChange={(e) => setGender(e.target.value)}
                  >
                    <option value="">Select gender</option>
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </SearchableSelect>
                </label>

                {/* Date of Birth */}
                <label className="block min-w-0 text-xs font-medium text-default-700">
                  Date of Birth
                  <input
                    className={inputClass}
                    type="date"
                    max={todayDateString}
                    value={dob}
                    onChange={(e) => setDob(e.target.value)}
                  />
                </label>

                {/* Primary Contact */}
                <label className="block min-w-0 text-xs font-medium text-default-700">
                  Primary Contact Number *
                  <input
                    className={inputClass}
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    placeholder="10-digit mobile number"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))}
                  />
                </label>

                {/* Email Address */}
                <label className="block min-w-0 text-xs font-medium text-default-700">
                  Email Address *
                  <input
                    className={inputClass}
                    type="email"
                    maxLength={150}
                    placeholder="student@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </label>

                {/* Blood Group */}
                <label className="block min-w-0 text-xs font-medium text-default-700">
                  Blood Group
                  <SearchableSelect
                    className={inputClass}
                    value={bloodGroup}
                    onChange={(e) => setBloodGroup(e.target.value)}
                  >
                    <option value="">Select Blood Group</option>
                    {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((bg) => (
                      <option key={bg} value={bg}>
                        {bg}
                      </option>
                    ))}
                  </SearchableSelect>
                </label>

                {/* Religion */}
                <label className="block min-w-0 text-xs font-medium text-default-700">
                  Religion
                  <SearchableSelect
                    className={inputClass}
                    value={religion}
                    onChange={(e) => setReligion(e.target.value)}
                  >
                    {['Hindu', 'Muslim', 'Christian', 'Sikh', 'Jain', 'Buddhist', 'Other'].map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </SearchableSelect>
                </label>

                {/* Category */}
                <label className="block min-w-0 text-xs font-medium text-default-700">
                  Category
                  <SearchableSelect
                    className={inputClass}
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  >
                    {['General', 'OBC', 'SC', 'ST', 'EWS', 'Other'].map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </SearchableSelect>
                </label>

                {/* Caste */}
                <label className="block min-w-0 text-xs font-medium text-default-700">
                  Caste
                  <input
                    className={inputClass}
                    type="text"
                    maxLength={100}
                    placeholder="Enter caste / sub-caste"
                    value={caste}
                    onChange={(e) => setCaste(e.target.value)}
                  />
                </label>

                {/* Mother Tongue */}
                <label className="block min-w-0 text-xs font-medium text-default-700">
                  Mother Tongue
                  <input
                    className={inputClass}
                    type="text"
                    maxLength={50}
                    placeholder="e.g. Hindi, Marathi, English"
                    value={motherTongue}
                    onChange={(e) => setMotherTongue(e.target.value)}
                  />
                </label>

                {/* Languages Known */}
                <label className="block min-w-0 text-xs font-medium text-default-700 xl:col-span-2">
                  Languages Known
                  <input
                    className={inputClass}
                    type="text"
                    maxLength={255}
                    placeholder="e.g. English, Hindi, Marathi"
                    value={languagesKnown}
                    onChange={(e) => setLanguagesKnown(e.target.value)}
                  />
                </label>
              </div>
              {renderStepFooter(0)}
            </FormSection>
            )}

            {/* 2. COURSE & BATCH SELECTION */}
            {activeSection === formSections[1].id && (
            <FormSection {...formSections[1]}>
              <div className="grid gap-4 sm:grid-cols-2">
                {/* Campus / Branch */}
                <label className="block min-w-0 text-xs font-medium text-default-700 sm:col-span-2">
                  Campus / Branch
                  <SearchableSelect
                    className={inputClass}
                    value={selectedBranchId}
                    onChange={(e) => handleBranchChange(e.target.value)}
                  >
                    <option value="">{branches.length === 0 ? 'No branches available' : 'Select Branch'}</option>
                    {branches.map((br) => (
                      <option key={br.id} value={br.id}>
                        {br.name}
                      </option>
                    ))}
                  </SearchableSelect>
                </label>

                {/* Course Selection */}
                <label className="block min-w-0 text-xs font-medium text-default-700">
                  Select Course / Programme
                  <SearchableSelect
                    className={inputClass}
                    value={selectedCourseId}
                    onChange={(e) => handleCourseChange(e.target.value)}
                  >
                    <option value="">
                      {filteredCourses.length === 0
                        ? 'No courses assigned to this branch'
                        : existingStudentMeta &&
                            filteredCourses.length > 0 &&
                            filteredCourses.every((c) => existingStudentMeta.enrolledCourseIds.includes(c.id))
                          ? 'All available courses are already enrolled'
                          : 'Select Course'}
                    </option>
                    {filteredCourses.map((crs) => {
                      const alreadyEnrolled = Boolean(
                        existingStudentMeta?.enrolledCourseIds.includes(crs.id),
                      );
                      return (
                        <option key={crs.id} value={crs.id} disabled={alreadyEnrolled}>
                          {crs.name} ({crs.code})
                          {alreadyEnrolled
                            ? ' — [Already Enrolled]'
                            : ` — Total Fee: ₹${Number(crs.total_fees || 0).toLocaleString('en-IN')}`}
                        </option>
                      );
                    })}
                  </SearchableSelect>
                </label>

                {/* Batch Selection with Seat Indicator */}
                <label className="block min-w-0 text-xs font-medium text-default-700">
                  Select Batch
                  <SearchableSelect
                    className={inputClass}
                    value={selectedBatchId}
                    onChange={(e) => setSelectedBatchId(e.target.value)}
                  >
                    <option value="">No Batch Assigned / Flexible</option>
                    {batches
                      .filter(
                        (b) =>
                          (!selectedCourseId || b.course_id === selectedCourseId) &&
                          (!selectedBranchId || !b.branch_id || b.branch_id === selectedBranchId),
                      )
                      .map((b) => (
                        <option key={b.id} value={b.id} disabled={b.available_seats <= 0}>
                          {b.name} ({b.code}) — {b.available_seats > 0 ? `${b.available_seats} seats available` : 'Full'}
                        </option>
                      ))}
                  </SearchableSelect>
                </label>

                {/* Roll Number */}
                <label className="block min-w-0 text-xs font-medium text-default-700">
                  <span className="flex justify-between items-center">
                    <span>Roll Number *</span>
                    <button
                      type="button"
                      disabled={!selectedCourseId}
                      onClick={() => {
                        if (!selectedCourseId) return;
                        void getNextAdmissionRollNumber(selectedCourseId)
                          .then((nextRoll) => {
                            if (nextRoll) setRollNumber(nextRoll);
                          })
                          .catch(() => setRollNumber(generateRollNo()));
                      }}
                      className="text-[10px] text-primary hover:underline disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-0.5"
                    >
                      <LuRefreshCw className="size-2.5" /> Auto
                    </button>
                  </span>
                  <input
                    className={inputClass}
                    type="text"
                    maxLength={50}
                    value={rollNumber}
                    placeholder="Select a course to generate roll number"
                    onChange={(e) => setRollNumber(e.target.value)}
                  />
                </label>

                {/* Study Mode */}
                <label className="block min-w-0 text-xs font-medium text-default-700">
                  Study Mode
                  <SearchableSelect
                    className={inputClass}
                    value={studyMode}
                    onChange={(e) => setStudyMode(e.target.value as any)}
                  >
                    <option value="offline">Offline / Classroom Learning</option>
                    <option value="online">Online Virtual Classroom</option>
                    <option value="hybrid">Hybrid (Classroom + Online)</option>
                  </SearchableSelect>
                </label>

                {/* Course Fees & Installment Options */}
                {showCourseFeePlans && selectedCourse && (
                  <div className="sm:col-span-2 rounded-xl border border-default-200 bg-default-50/60 p-4 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-default-800">
                          Course Fees &amp; Installment Options
                        </h3>
                        <p className="text-xs text-default-500">
                          Course Duration: {selectedCourse.duration_value} {selectedCourse.duration_unit}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-blue-50 border border-blue-200 px-3 py-1 text-xs font-semibold text-blue-700">
                          Total Course Fee: ₹{Number(selectedCourse.total_fees || 0).toLocaleString('en-IN')}
                        </span>
                        {isEditMode &&
                          !isCourseChangedInEdit &&
                          Number(editWorkflowSummary?.fee_summary?.discount_total || 0) > 0 && (
                            <>
                              <span className="rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-semibold text-emerald-700">
                                Discount: -₹{Number(editWorkflowSummary?.fee_summary?.discount_total || 0).toLocaleString('en-IN')}
                              </span>
                              <span className="rounded-full bg-default-900 px-3 py-1 text-xs font-semibold text-white">
                                Net Payable: ₹{Number(editWorkflowSummary?.fee_summary?.net_payable || 0).toLocaleString('en-IN')}
                              </span>
                            </>
                          )}
                      </div>
                    </div>

                    {selectedCourse.fee_components && selectedCourse.fee_components.length > 0 && (
                      <div>
                        <p className="mb-2 text-xs font-medium text-default-600">Applicable Fee Breakdown:</p>
                        <div className="flex flex-wrap gap-2">
                          {selectedCourse.fee_components.map((fc, idx) => {
                            const withTax = Number(fc.amount || 0) * (1 + Number(fc.tax_percent || 0) / 100);
                            return (
                              <span
                                key={fc.id || idx}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs text-amber-900"
                              >
                                <span className="font-medium">
                                  {fc.name}: ₹{withTax.toLocaleString('en-IN')}
                                </span>
                                {fc.is_payable_on_apply && (
                                  <span className="rounded bg-amber-200/70 px-1.5 py-0.5 text-[10px] font-semibold">
                                    Payable on Apply
                                  </span>
                                )}
                                {fc.is_refundable && (
                                  <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                                    Refundable
                                  </span>
                                )}
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <div className="grid gap-3 sm:grid-cols-2">
                      <button
                        type="button"
                        onClick={() => setFeePlanType('one_time')}
                        className={`rounded-xl border p-3.5 text-left transition ${
                          feePlanType === 'one_time'
                            ? 'border-primary bg-blue-50/60 ring-1 ring-blue-600'
                            : 'border-default-200 bg-white hover:border-default-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-default-900">One-Time Full Payment</span>
                          <span className="rounded bg-blue-100 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                            100% Upfront
                          </span>
                        </div>
                        <p className="mt-1.5 text-base font-bold text-default-900">
                          ₹
                          {(isEditMode &&
                          !isCourseChangedInEdit &&
                          Number(editWorkflowSummary?.fee_summary?.discount_total || 0) > 0
                            ? Number(editWorkflowSummary?.fee_summary?.net_payable || 0)
                            : Number(selectedCourse.total_fees || 0)
                          ).toLocaleString('en-IN')}
                        </p>
                        {isEditMode &&
                          !isCourseChangedInEdit &&
                          Number(editWorkflowSummary?.fee_summary?.discount_total || 0) > 0 && (
                            <p className="mt-0.5 text-[11px] font-medium text-emerald-700">
                              Includes ₹{Number(editWorkflowSummary?.fee_summary?.discount_total || 0).toLocaleString('en-IN')} student discount
                            </p>
                          )}
                        <p className="mt-0.5 text-[11px] text-default-500">
                          Collect full tuition and fees at admission.
                        </p>
                      </button>

                      {installmentMeta.allowInstallments && (
                        <button
                          type="button"
                          onClick={() => setFeePlanType('installment')}
                          className={`rounded-xl border p-3.5 text-left transition ${
                            feePlanType === 'installment'
                              ? 'border-primary bg-blue-50/60 ring-1 ring-blue-600'
                              : 'border-default-200 bg-white hover:border-default-300'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-default-900">Flexible Installments</span>
                            <span className="rounded bg-default-100 px-2 py-0.5 text-[10px] font-medium text-default-600">
                              {selectedCourse.duration_value} {selectedCourse.duration_unit}
                            </span>
                          </div>
                          <p className="mt-1.5 text-base font-bold text-default-900">
                            From ₹
                            {(
                              paymentPlans.find((p) => p.type === 'installment' && p.installmentCount === selectedInstallmentCount)
                                ?.dueNowAmount ||
                              paymentPlans.find((p) => p.type === 'installment')?.dueNowAmount ||
                              0
                            ).toLocaleString('en-IN')}{' '}
                            / installment
                          </p>
                          <p className="mt-0.5 text-[11px] text-default-500">
                            Split across structured installments.
                          </p>
                        </button>
                      )}
                    </div>

                    {feePlanType === 'installment' && installmentMeta.allowInstallments && (
                      <div className="rounded-lg border border-default-200 bg-white p-3 space-y-3">
                        <div className="grid gap-3 sm:grid-cols-2 border-b border-default-100 pb-3">
                          <div>
                            <span className="block text-[11px] font-semibold text-default-600 mb-1.5">Installment Frequency</span>
                            <div className="flex flex-wrap gap-1.5">
                              {installmentMeta.eligibleFrequencies.map((freq) => (
                                <button
                                  key={freq.code}
                                  type="button"
                                  onClick={() => setFeeCadence(freq.code)}
                                  className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
                                    feeCadence === freq.code
                                      ? 'border-primary bg-blue-50 text-blue-700'
                                      : 'border-default-200 bg-white text-default-600'
                                  }`}
                                >
                                  {freq.label}
                                </button>
                              ))}
                            </div>
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-default-600 mb-1">
                              First Due Date
                              <input
                                type="date"
                                value={firstDueDate}
                                onChange={(e) => setFirstDueDate(e.target.value)}
                                className="mt-1 w-full rounded border border-default-200 px-2.5 py-1 text-xs text-default-800"
                              />
                            </label>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-default-700">Select Installment Count:</span>
                          <div className="flex flex-wrap gap-2">
                            {paymentPlans
                              .filter((p) => p.type === 'installment')
                              .map((plan) => (
                                <button
                                  key={plan.installmentCount}
                                  type="button"
                                  onClick={() => setSelectedInstallmentCount(plan.installmentCount)}
                                  className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
                                    selectedInstallmentCount === plan.installmentCount
                                      ? 'border-primary bg-primary text-white'
                                      : 'border-default-200 bg-default-50 text-default-700'
                                  }`}
                                >
                                  {plan.installmentCount} Installments
                                </button>
                              ))}
                          </div>
                        </div>
                        {activePlan && (
                          <div className="overflow-x-auto">
                            <table className="w-full text-start text-sm">
                              <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                                <tr>
                                  <th className="py-1.5 pr-3">Installment</th>
                                  <th className="py-1.5 pr-3">Due Schedule</th>
                                  <th className="py-1.5 text-right">Amount</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-default-100 text-sm text-default-800">
                                {activePlan.schedule.map((item) => (
                                  <tr key={item.installmentNumber}>
                                    <td className="py-1.5 pr-3 font-medium text-default-700">{item.title}</td>
                                    <td className="py-1.5 pr-3 text-default-500">{item.dueDate}</td>
                                    <td className="py-1.5 text-right font-semibold text-default-900">
                                      ₹{item.amount.toLocaleString('en-IN')}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
              {renderStepFooter(1)}
            </FormSection>
            )}

            {/* 3. GUARDIAN & ADDRESS DETAILS */}
            {activeSection === formSections[2].id && (
            <FormSection {...formSections[2]}>
              <div className="grid gap-4 sm:grid-cols-2">
                {/* Guardian Name */}
                <label className="block min-w-0 text-xs font-medium text-default-700">
                  Parent / Guardian Full Name *
                  <input
                    className={inputClass}
                    type="text"
                    required
                    maxLength={150}
                    placeholder="e.g. Ramesh Sharma"
                    value={guardianName}
                    onChange={(e) => setGuardianName(e.target.value)}
                  />
                </label>

                {/* Relationship */}
                <label className="block min-w-0 text-xs font-medium text-default-700">
                  Relationship
                  <SearchableSelect
                    className={inputClass}
                    value={guardianRelationship}
                    onChange={(e) => setGuardianRelationship(e.target.value)}
                  >
                    <option value="Father">Father</option>
                    <option value="Mother">Mother</option>
                    <option value="Guardian">Guardian</option>
                    <option value="Other">Other</option>
                  </SearchableSelect>
                </label>

                {/* Guardian Phone */}
                <label className="block min-w-0 text-xs font-medium text-default-700">
                  Guardian Contact Number *
                  <input
                    className={inputClass}
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    placeholder="10-digit mobile number"
                    value={guardianPhone}
                    onChange={(e) => setGuardianPhone(e.target.value.replace(/\D/g, ''))}
                  />
                </label>

                {/* Guardian Email */}
                <label className="block min-w-0 text-xs font-medium text-default-700">
                  Guardian Email Address
                  <input
                    className={inputClass}
                    type="email"
                    maxLength={150}
                    placeholder="guardian@example.com"
                    value={guardianEmail}
                    onChange={(e) => setGuardianEmail(e.target.value)}
                  />
                </label>

                {/* Guardian Occupation */}
                <label className="block min-w-0 text-xs font-medium text-default-700">
                  Guardian Occupation
                  <input
                    className={inputClass}
                    type="text"
                    maxLength={150}
                    placeholder="e.g. Business / Salaried / Professional"
                    value={guardianOccupation}
                    onChange={(e) => setGuardianOccupation(e.target.value)}
                  />
                </label>

                {/* Mother Name */}
                <label className="block min-w-0 text-xs font-medium text-default-700">
                  Mother&apos;s Name
                  <input
                    className={inputClass}
                    type="text"
                    maxLength={150}
                    placeholder="e.g. Sunita Sharma"
                    value={motherName}
                    onChange={(e) => setMotherName(e.target.value)}
                  />
                </label>

                {/* Address Fields */}
                <label className="block min-w-0 text-xs font-medium text-default-700 sm:col-span-2">
                  Residential / Current Address
                  <textarea
                    rows={2}
                    className={inputClass}
                    maxLength={255}
                    placeholder="House/Flat No., Building, Street Name, Area"
                    value={currentAddress}
                    onChange={(e) => setCurrentAddress(e.target.value)}
                  />
                </label>

                <label className="block min-w-0 text-xs font-medium text-default-700">
                  City *
                  <input
                    className={inputClass}
                    type="text"
                    required
                    maxLength={100}
                    placeholder="City"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                  />
                </label>

                <label className="block min-w-0 text-xs font-medium text-default-700">
                  State / Province
                  <input
                    className={inputClass}
                    type="text"
                    maxLength={100}
                    placeholder="State"
                    value={state}
                    onChange={(e) => setState(e.target.value)}
                  />
                </label>

                <label className="block min-w-0 text-xs font-medium text-default-700">
                  PIN / Postal Code
                  <input
                    className={inputClass}
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    placeholder="6-digit PIN code"
                    value={pincode}
                    onChange={(e) => setPincode(e.target.value.replace(/\D/g, ''))}
                  />
                </label>

                <label className="block min-w-0 text-xs font-medium text-default-700">
                  Permanent Address (if different)
                  <input
                    className={inputClass}
                    type="text"
                    maxLength={500}
                    placeholder="Permanent address"
                    value={permanentAddress}
                    onChange={(e) => setPermanentAddress(e.target.value)}
                  />
                </label>
              </div>
              {renderStepFooter(2)}
            </FormSection>
            )}

            {/* 4. ACADEMIC DETAILS */}
            {activeSection === formSections[3].id && (
            <FormSection {...formSections[3]}>
              <div className="space-y-4">
                {/* Academic Record Table */}
                <div className="rounded-xl border border-default-200 bg-default-50 p-4">
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <h3 className="text-sm font-semibold text-default-800">Academic Record</h3>
                      <p className="text-[13px] text-default-500">Record of previous examinations and qualifications passed</p>
                    </div>
                    <button
                      type="button"
                      onClick={addAcademicRecordRow}
                      disabled={academicRecords.length >= 20}
                      className="btn btn-sm border border-blue-200 bg-blue-50 text-primary hover:bg-blue-100"
                    >
                      <LuPlus className="me-1 size-3.5" />
                      Add Row
                    </button>
                  </div>
                  <div className="overflow-x-auto rounded-lg border border-default-200 bg-white">
                    <table className="w-full text-start text-sm">
                      <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                        <tr>
                          <th className="px-3 py-2 font-semibold">Exam Passed</th>
                          <th className="px-3 py-2 font-semibold">Name of the Institute</th>
                          <th className="px-3 py-2 font-semibold w-28">Passing Year</th>
                          <th className="px-3 py-2 font-semibold w-28">Grade / %</th>
                          <th className="px-2 py-2 text-center w-10"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-default-100 text-sm text-default-800">
                        {academicRecords.map((row, idx) => (
                          <tr key={idx} className="hover:bg-default-50/50">
                            <td className="p-2">
                              <input
                                type="text"
                                maxLength={100}
                                className={inputClass}
                                value={row.exam_passed}
                                onChange={(e) => updateAcademicRecordField(idx, 'exam_passed', e.target.value)}
                                placeholder=""
                              />
                            </td>
                            <td className="p-2">
                              <input
                                type="text"
                                maxLength={200}
                                className={inputClass}
                                value={row.institute_name}
                                onChange={(e) => updateAcademicRecordField(idx, 'institute_name', e.target.value)}
                                placeholder="School / College / University"
                              />
                            </td>
                            <td className="p-2">
                              <input
                                type="text"
                                inputMode="numeric"
                                maxLength={4}
                                className={inputClass}
                                value={row.passing_year}
                                onChange={(e) =>
                                  updateAcademicRecordField(idx, 'passing_year', e.target.value.replace(/\D/g, ''))
                                }
                                placeholder="YYYY"
                              />
                            </td>
                            <td className="p-2">
                              <input
                                type="text"
                                maxLength={50}
                                className={inputClass}
                                value={row.grade}
                                onChange={(e) => updateAcademicRecordField(idx, 'grade', e.target.value)}
                                placeholder="85.5% / A+"
                              />
                            </td>
                            <td className="p-2 text-center">
                              {academicRecords.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => removeAcademicRecordRow(idx)}
                                  className="inline-flex size-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                                  title="Remove row"
                                >
                                  <LuTrash2 className="size-4" />
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
              {renderStepFooter(3)}
            </FormSection>
            )}

            {/* 5. DOCUMENTS & DECLARATION */}
            {activeSection === formSections[4].id && (
            <FormSection {...formSections[4]}>
              <div className="grid gap-4 sm:grid-cols-2">
                {/* Identity Proof (Compulsory) */}
                {/* <div className="rounded-lg border border-default-200 p-3 bg-default-50">
                  <div className="flex items-center justify-between gap-2">
                    <span className="block text-xs font-semibold text-default-800">
                      Aadhaar Card / Identity Proof{' '}
                      {!isEditMode && <span className="text-red-500">*</span>}
                    </span>
                    <span className="rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-700">
                      Compulsory
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-default-500">
                    Allowed: PDF, JPG, PNG • Max 4 MB
                  </p>
                  <input
                    type="file"
                    accept="image/*,application/pdf"
                    className="mt-2 text-xs"
                    onChange={(e) => {
                      const file = e.target.files?.[0] || null;
                      if (file && file.size > 4 * 1024 * 1024) {
                        showWarning('File Too Large', 'Aadhaar Card / Identity Proof must be 4 MB or smaller.');
                        e.target.value = '';
                        return;
                      }
                      setIdentityProofFile(file);
                    }}
                  />
                  {identityProofFile && (
                    <p className="mt-1 text-xs text-green-600">✓ {identityProofFile.name}</p>
                  )}
                </div> */}

                {/* Dynamic Document Requirements from System Settings */}
                {activeDocumentRules.length > 0 ? (
                  activeDocumentRules.map((rule) => {
                    const allowedExts = (rule.allowed_types || [])
                      .map((t) => String(t).trim().toLowerCase().replace(/^\./, ''))
                      .filter(Boolean);
                    const acceptAttr =
                      allowedExts.length > 0
                        ? allowedExts.map((ext) => `.${ext}`).join(',')
                        : 'image/*,application/pdf';
                    const maxMb = Math.min(Number(rule.max_size_mb) || 4, 4);
                    const selectedFile = dynamicDocFiles[rule.id] || null;
                    const existingDoc = isEditMode ? matchedDocByRuleId[rule.id] || null : null;

                    return (
                      <div key={rule.id} className="rounded-lg border border-default-200 p-3 bg-default-50">
                        <div className="flex items-center justify-between gap-2">
                          <span className="block text-xs font-semibold text-default-800">
                            {rule.name}{' '}
                            {rule.is_mandatory && !isEditMode && <span className="text-red-500">*</span>}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {existingDoc && (
                              <span className="rounded bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                                Uploaded
                              </span>
                            )}
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                rule.is_mandatory
                                  ? 'bg-red-50 text-red-700'
                                  : 'bg-default-200 text-default-700'
                              }`}
                            >
                              {rule.is_mandatory ? 'Mandatory' : 'Optional'}
                            </span>
                          </div>
                        </div>
                        <p className="mt-0.5 text-[11px] text-default-500">
                          Allowed: {allowedExts.length > 0 ? allowedExts.join(', ').toUpperCase() : 'PDF, JPG, PNG'} • Max {maxMb} MB
                        </p>
                        {existingDoc && renderUploadedDocumentBox(existingDoc)}
                        <div className="mt-2">
                          {existingDoc && (
                            <span className="block text-[11px] font-medium text-default-600 mb-1">
                              Replace file (optional):
                            </span>
                          )}
                          <input
                            type="file"
                            accept={acceptAttr}
                            className="text-xs"
                            onChange={(e) => {
                              const file = e.target.files?.[0] || null;
                              if (file) {
                                if (allowedExts.length > 0) {
                                  const ext = file.name.split('.').pop()?.toLowerCase() || '';
                                  const normalizedAllowed = allowedExts.flatMap((a) =>
                                    a === 'jpg' || a === 'jpeg' ? ['jpg', 'jpeg'] : [a],
                                  );
                                  if (!normalizedAllowed.includes(ext)) {
                                    showWarning(
                                      'Unsupported Format',
                                      `"${rule.name}" allows only: ${allowedExts.join(', ').toUpperCase()}.`,
                                    );
                                    e.target.value = '';
                                    return;
                                  }
                                }
                                if (file.size > maxMb * 1024 * 1024) {
                                  showWarning(
                                    'File Too Large',
                                    `"${rule.name}" must be ${maxMb} MB or smaller.`,
                                  );
                                  e.target.value = '';
                                  return;
                                }
                              }
                              setDynamicDocFiles((prev) => ({
                                ...prev,
                                [rule.id]: file,
                              }));
                            }}
                          />
                        </div>
                        {selectedFile && (
                          <p className="mt-1 text-xs text-green-600">
                            ✓ {selectedFile.name}
                            {existingDoc ? ' (will replace existing on save)' : ''}
                          </p>
                        )}
                      </div>
                    );
                  })
                ) : (
                  <>
                    {/* Previous Marksheet */}
                    <div className="rounded-lg border border-default-200 p-3 bg-default-50">
                      <div className="flex items-center justify-between gap-2">
                        <span className="block text-xs font-semibold text-default-800">
                          Previous Marksheet / Certificate
                        </span>
                        {isEditMode && matchedFallbackMarksheetDoc && (
                          <span className="rounded bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                            Uploaded
                          </span>
                        )}
                      </div>
                      {isEditMode && matchedFallbackMarksheetDoc && renderUploadedDocumentBox(matchedFallbackMarksheetDoc)}
                      <div className="mt-2">
                        {isEditMode && matchedFallbackMarksheetDoc && (
                          <span className="block text-[11px] font-medium text-default-600 mb-1">
                            Replace file (optional):
                          </span>
                        )}
                        <input
                          type="file"
                          accept="image/*,application/pdf"
                          className="text-xs"
                          onChange={(e) => setMarksheetFile(e.target.files?.[0] || null)}
                        />
                      </div>
                      {marksheetFile && (
                        <p className="mt-1 text-xs text-green-600">
                          ✓ {marksheetFile.name}
                          {isEditMode && matchedFallbackMarksheetDoc ? ' (will replace existing on save)' : ''}
                        </p>
                      )}
                    </div>

                    {/* Other Document */}
                    <div className="rounded-lg border border-default-200 p-3 bg-default-50 sm:col-span-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="block text-xs font-semibold text-default-800">
                          Transfer / Migration / Other Certificate
                        </span>
                        {isEditMode && matchedFallbackOtherDoc && (
                          <span className="rounded bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                            Uploaded
                          </span>
                        )}
                      </div>
                      {isEditMode && matchedFallbackOtherDoc && renderUploadedDocumentBox(matchedFallbackOtherDoc)}
                      <div className="mt-2">
                        {isEditMode && matchedFallbackOtherDoc && (
                          <span className="block text-[11px] font-medium text-default-600 mb-1">
                            Replace file (optional):
                          </span>
                        )}
                        <input
                          type="file"
                          accept="image/*,application/pdf"
                          className="text-xs"
                          onChange={(e) => setOtherDocFile(e.target.files?.[0] || null)}
                        />
                      </div>
                      {otherDocFile && (
                        <p className="mt-1 text-xs text-green-600">
                          ✓ {otherDocFile.name}
                          {isEditMode && matchedFallbackOtherDoc ? ' (will replace existing on save)' : ''}
                        </p>
                      )}
                    </div>
                  </>
                )}

                {isEditMode && unmatchedExistingDocs.length > 0 && (
                  <div className="sm:col-span-2 rounded-lg border border-default-200 bg-default-50 p-3">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-xs font-semibold text-default-800">
                        Other Uploaded Documents ({unmatchedExistingDocs.length})
                      </span>
                    </div>
                    <div className="space-y-2">
                      {unmatchedExistingDocs.map((doc) => (
                        <div key={doc.storageKey}>{renderUploadedDocumentBox(doc)}</div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Remarks */}
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-default-700">
                    Administrative Notes / Special Remarks
                    <textarea
                      rows={2}
                      className={inputClass}
                      placeholder="Special academic or medical considerations, notes..."
                      value={otherRemarks}
                      onChange={(e) => setOtherRemarks(e.target.value)}
                    />
                  </label>
                </div>

                {/* Admission Fee & Payment Summary */}
                {isEditMode && (
                  <div className="sm:col-span-2 rounded-xl border border-default-200 bg-white p-4 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-default-700">Payment Status:</span>
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-semibold ${
                            existingNetPaid <= 0 && wasClosedOrRefunded
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : effectiveCourseTotal > 0 && editRemainingBalance <= 0.005
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : existingNetPaid > 0
                                  ? 'bg-sky-50 text-sky-700 border-sky-200'
                                  : 'bg-amber-50 text-amber-700 border-amber-200'
                          }`}
                        >
                          {existingNetPaid <= 0 && wasClosedOrRefunded
                            ? 'Refunded'
                            : effectiveCourseTotal > 0 && editRemainingBalance <= 0.005
                              ? 'Paid'
                              : existingNetPaid > 0
                                ? 'Partially Paid'
                                : 'Pending'}
                        </span>
                        {admissionPaymentOption && (
                          <span className="inline-flex items-center rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 font-medium text-default-800">
                            Selected at Admission:{' '}
                            {admissionPaymentOption === 'razorpay'
                              ? 'Pay Online via Razorpay'
                              : admissionPaymentOption === 'offline_now'
                                ? `Collect at Desk Now (${offlinePaymentMethod.replace('_', ' ').toUpperCase()})`
                                : 'Pay Later (Due)'}
                          </span>
                        )}
                      </div>
                      <span className="font-medium text-default-700">
                        Plan: {activePlan?.title || (feePlanType === 'installment' ? 'Flexible Installments' : 'One-Time Full Payment')}
                      </span>
                    </div>

                    <div className={`grid gap-2.5 sm:grid-cols-3 ${existingRefunded > 0 ? 'lg:grid-cols-4' : ''}`}>
                      <div className="rounded-lg border border-default-200 bg-default-50 px-3 py-2">
                        <span className="block text-[11px] text-default-500">Total Course Fee</span>
                        <span className="mt-0.5 block text-sm font-semibold text-default-900">
                          ₹{effectiveCourseTotal.toLocaleString('en-IN')}
                        </span>
                        {!isCourseChangedInEdit && Number(editWorkflowSummary?.fee_summary?.discount_total || 0) > 0 && (
                          <span className="block text-[10px] text-emerald-700">
                            Includes ₹{Number(editWorkflowSummary?.fee_summary?.discount_total || 0).toLocaleString('en-IN')} discount
                          </span>
                        )}
                      </div>
                      <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2">
                        <span className="block text-[11px] text-emerald-700">Amount Paid</span>
                        <span className="mt-0.5 block text-sm font-semibold text-emerald-800">
                          ₹{existingNetPaid.toLocaleString('en-IN')}
                        </span>
                      </div>
                      <div className="rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2">
                        <span className="block text-[11px] text-amber-800">Remaining Balance</span>
                        <span className="mt-0.5 block text-sm font-semibold text-amber-900">
                          ₹{editRemainingBalance.toLocaleString('en-IN')}
                        </span>
                      </div>
                      {existingRefunded > 0 && (
                        <div className="rounded-lg border border-rose-200 bg-rose-50/60 px-3 py-2">
                          <span className="block text-[11px] text-rose-700">Refunded</span>
                          <span className="mt-0.5 block text-sm font-semibold text-rose-800">
                            ₹{existingRefunded.toLocaleString('en-IN')}
                          </span>
                        </div>
                      )}
                    </div>

                    {editRecordedPayments.length > 0 && (
                      <div className="rounded-lg border border-default-200 bg-default-50/50 overflow-hidden">
                        <div className="border-b border-default-200 bg-default-100/70 px-3 py-1.5 text-[11px] font-semibold text-default-700">
                          Recorded Payment Details ({editRecordedPayments.length})
                        </div>
                        <div className="divide-y divide-default-100">
                          {editRecordedPayments.map((pmt) => (
                            <div key={pmt.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[11px]">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold text-default-800">
                                  ₹{Number(pmt.amount || 0).toLocaleString('en-IN')}
                                </span>
                                <span className="rounded bg-white border border-default-200 px-1.5 py-0.5 font-medium text-default-700 uppercase">
                                  {pmt.provider === 'razorpay'
                                    ? `Razorpay (${pmt.method || 'online'})`
                                    : `Desk (${(pmt.method || 'cash').replace('_', ' ')})`}
                                </span>
                                {pmt.receipt_no && (
                                  <span className="text-default-500">Receipt: {pmt.receipt_no}</span>
                                )}
                                {pmt.provider_payment_id && (
                                  <span className="text-default-500">Ref: {pmt.provider_payment_id}</span>
                                )}
                              </div>
                              <div className="flex items-center gap-2 text-default-500">
                                <span>{pmt.paid_at || String(pmt.created_at || '').slice(0, 10)}</span>
                                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold capitalize text-emerald-700">
                                  {String(pmt.status || 'paid').replace(/_/g, ' ')}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {isEditMode && isAlreadyFullyPaidInEdit && (
                  <div className="sm:col-span-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900">
                    <p className="font-semibold">Fees Already Paid in Full</p>
                    <p className="mt-0.5 text-emerald-700">
                      Net paid amount (₹{existingNetPaid.toLocaleString('en-IN')}) covers the total fee for this course (₹{effectiveCourseTotal.toLocaleString('en-IN')}). Remaining balance is ₹0.
                    </p>
                  </div>
                )}

                {showPaymentSummaryCard && (
                  <div className="sm:col-span-2 rounded-xl border border-default-200 bg-default-50/70 p-4 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <LuCreditCard className="size-4 text-primary" />
                        <div>
                          <h3 className="text-sm font-semibold text-default-800">
                            Admission Fee &amp; Payment Summary
                          </h3>
                          <p className="text-[13px] text-default-500">
                            Selected: {activePlan?.title || 'One-Time Full Payment'}
                            {isEditMode
                              ? ` • Paid: ₹${existingNetPaid.toLocaleString('en-IN')} • Remaining Balance: ₹${editRemainingBalance.toLocaleString('en-IN')}`
                              : ''}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <label className="text-[10px] font-semibold uppercase tracking-wide text-default-500">
                          Amount Paying Today (₹)
                        </label>
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <input
                            type="number"
                            min={isEditMode ? 0 : 1}
                            max={Math.min(maxPayableToday, 100000000) || undefined}
                            step="1"
                            disabled={paymentCollectionMode === 'pay_later' || isEditPaymentLocked}
                            value={
                              paymentCollectionMode === 'pay_later' || isEditPaymentLocked
                                ? 0
                                : customPayTodayInput !== null
                                  ? customPayTodayInput
                                  : String(defaultDueTodayAmount)
                            }
                            onChange={(e) => setCustomPayTodayInput(e.target.value)}
                            className="w-32 rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-right text-base font-semibold text-default-800 outline-none focus:border-primary disabled:bg-default-100 disabled:text-default-400"
                          />
                          {isEditMode &&
                            !isEditPaymentLocked &&
                            paymentCollectionMode !== 'pay_later' &&
                            editRemainingBalance > 0.005 && (
                              <>
                                {feePlanType === 'installment' &&
                                  suggestedPayTodayAmount > 0 &&
                                  Math.abs(suggestedPayTodayAmount - editRemainingBalance) > 0.01 &&
                                  Math.abs(effectiveDueTodayAmount - suggestedPayTodayAmount) > 0.01 && (
                                    <button
                                      type="button"
                                      onClick={() => setCustomPayTodayInput(String(suggestedPayTodayAmount))}
                                      className="rounded border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-medium text-default-800 hover:bg-blue-100"
                                    >
                                      Installment (₹{suggestedPayTodayAmount.toLocaleString('en-IN')})
                                    </button>
                                  )}
                                {Math.abs(effectiveDueTodayAmount - editRemainingBalance) > 0.01 && (
                                  <button
                                    type="button"
                                    onClick={() => setCustomPayTodayInput(String(editRemainingBalance))}
                                    className="rounded border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-100"
                                  >
                                    Pay Remaining (₹{editRemainingBalance.toLocaleString('en-IN')})
                                  </button>
                                )}
                              </>
                            )}
                          {customPayTodayInput !== null &&
                            paymentCollectionMode !== 'pay_later' &&
                            !isEditPaymentLocked && (
                              <button
                                type="button"
                                onClick={() => setCustomPayTodayInput(null)}
                                className="text-[11px] font-medium text-primary hover:underline"
                              >
                                Reset
                              </button>
                            )}
                        </div>
                        <span className="text-[10px] text-default-500">
                          {isEditPaymentLocked
                            ? `Paid: ₹${existingNetPaid.toLocaleString('en-IN')} · Remaining: ₹0`
                            : isNormalEditWithExistingPayment
                              ? `Paying Now: ₹${effectiveDueTodayAmount.toLocaleString('en-IN')} · Remaining Max: ₹${maxPayableToday.toLocaleString('en-IN')}`
                              : `Default: ₹${defaultDueTodayAmount.toLocaleString('en-IN')} · Max: ₹${maxPayableToday.toLocaleString('en-IN')}`}
                        </span>
                      </div>
                    </div>

                    <div className="grid gap-3 md:grid-cols-3">
                      <label
                        className={`flex items-start gap-2.5 rounded-xl border p-3.5 transition ${
                          paymentCollectionMode === 'razorpay'
                            ? 'border-primary bg-blue-50/70 ring-1 ring-blue-600'
                            : 'border-default-200 bg-white'
                        } ${
                          !paymentGateway?.is_active || isEditPaymentLocked
                            ? 'cursor-not-allowed opacity-70'
                            : 'cursor-pointer'
                        }`}
                      >
                        <input
                          type="radio"
                          name="adminPaymentCollectionMode"
                          checked={paymentCollectionMode === 'razorpay'}
                          disabled={!paymentGateway?.is_active || isEditPaymentLocked}
                          onChange={() => {
                            if (
                              isEditMode &&
                              !isEditPaymentLocked &&
                              paymentCollectionMode === 'pay_later' &&
                              suggestedPayTodayAmount > 0
                            ) {
                              setCustomPayTodayInput(String(suggestedPayTodayAmount));
                            }
                            setPaymentCollectionMode('razorpay');
                          }}
                          className="mt-1 accent-blue-600"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-semibold text-default-900">
                              Pay Online via Razorpay
                            </span>
                            {paymentGateway?.is_active && (
                              <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-semibold text-default-800">
                                Instant
                              </span>
                            )}
                            {isEditMode && admissionPaymentOption === 'razorpay' && (
                              <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                                Selected at Admission
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-[11px] text-default-500">
                            {paymentGateway?.is_active
                              ? 'UPI, Cards, Net Banking & QR.'
                              : 'Enable Razorpay in Settings > Payment Gateway.'}
                          </p>
                        </div>
                      </label>

                      <label
                        className={`flex items-start gap-2.5 rounded-xl border p-3.5 transition ${
                          paymentCollectionMode === 'offline_now'
                            ? 'border-primary bg-blue-50/70 ring-1 ring-blue-600'
                            : 'border-default-200 bg-white'
                        } ${isEditPaymentLocked ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'}`}
                      >
                        <input
                          type="radio"
                          name="adminPaymentCollectionMode"
                          checked={paymentCollectionMode === 'offline_now'}
                          disabled={isEditPaymentLocked}
                          onChange={() => {
                            if (
                              isEditMode &&
                              !isEditPaymentLocked &&
                              paymentCollectionMode === 'pay_later' &&
                              suggestedPayTodayAmount > 0
                            ) {
                              setCustomPayTodayInput(String(suggestedPayTodayAmount));
                            }
                            setPaymentCollectionMode('offline_now');
                          }}
                          className="mt-1 accent-blue-600"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-semibold text-default-900">
                              Collect at Desk Now
                            </span>
                            {isEditMode && admissionPaymentOption === 'offline_now' && (
                              <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                                Selected at Admission
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-[11px] text-default-500">
                            Record Cash, UPI, Card, Cheque, or Bank Transfer immediately.
                          </p>
                        </div>
                      </label>

                      <label
                        className={`flex items-start gap-2.5 rounded-xl border p-3.5 transition ${
                          paymentCollectionMode === 'pay_later'
                            ? 'border-primary bg-blue-50/70 ring-1 ring-blue-600'
                            : 'border-default-200 bg-white'
                        } ${isEditPaymentLocked ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'}`}
                      >
                        <input
                          type="radio"
                          name="adminPaymentCollectionMode"
                          checked={paymentCollectionMode === 'pay_later'}
                          disabled={isEditPaymentLocked}
                          onChange={() => {
                            setPaymentCollectionMode('pay_later');
                            setCustomPayTodayInput(null);
                          }}
                          className="mt-1 accent-blue-600"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-semibold text-default-900">
                              Pay Later (Due)
                            </span>
                            {isEditMode && admissionPaymentOption === 'pay_later' && (
                              <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                                Selected at Admission
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-[11px] text-default-500">
                            Create admission now and collect fee later via portal or counter.
                          </p>
                        </div>
                      </label>
                    </div>

                    {paymentCollectionMode === 'offline_now' && !isEditPaymentLocked && (
                      <div className="space-y-3 rounded-lg border border-default-200 bg-white p-3">
                        {isEditMode && effectiveDueTodayAmount <= 0 && (
                          <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5">
                            Amount Paying Today is ₹0 — saving now updates admission details without recording a new payment. Enter an amount or click <b>Pay Remaining</b> above to collect fees now.
                          </p>
                        )}
                        <div className="grid gap-3 sm:grid-cols-2">
                          <label className="block text-xs font-medium text-default-700">
                            Payment Method
                            <SearchableSelect
                              className={inputClass}
                              value={offlinePaymentMethod}
                              onChange={(e) => setOfflinePaymentMethod(e.target.value as typeof offlinePaymentMethod)}
                            >
                              {[
                                { value: 'cash', label: 'Cash' },
                                { value: 'upi', label: 'UPI' },
                                { value: 'card', label: 'Card' },
                                { value: 'bank_transfer', label: 'Bank Transfer (NEFT / IMPS)' },
                                { value: 'cheque', label: 'Cheque' },
                              ]
                                .filter((opt) => {
                                  const configured = (systemSettings?.payment_method_settings?.enabled_methods || []).filter(
                                    (m) => m !== 'razorpay',
                                  );
                                  return configured.length === 0 || configured.includes(opt.value);
                                })
                                .map((opt) => (
                                  <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                  </option>
                                ))}
                            </SearchableSelect>
                          </label>
                          <label className="block text-xs font-medium text-default-700">
                            Receipt / Transaction Reference
                            <input
                              type="text"
                              className={inputClass}
                              maxLength={150}
                              placeholder="Optional receipt, UTR, or cheque number"
                              value={offlinePaymentReference}
                              onChange={(e) => setOfflinePaymentReference(e.target.value)}
                            />
                          </label>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Declaration Checkbox */}
                <div className="sm:col-span-2 mt-2">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={declarationAccepted}
                      onChange={(e) => setDeclarationAccepted(e.target.checked)}
                      className="size-4 text-primary rounded border-default-300 focus:ring-primary"
                    />
                    <span className="text-xs text-default-700">
                      {systemSettings?.admission_form_settings?.declaration_text ||
                        'I confirm that the applicant information provided is accurate and compliant with the institution regulations.'}
                    </span>
                  </label>
                </div>
              </div>

              {/* Bottom Actions */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-default-200">
                <button
                  type="button"
                  onClick={() => goToSection(formSections[3])}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-4 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50"
                >
                  <LuChevronLeft className="size-4" />
                  Previous: {formSections[3].title}
                </button>
                <div className="flex items-center gap-3">
                  <Link
                    to={isEditMode ? `/students/admission/${encodeURIComponent(applicationId!)}` : '/students/admission'}
                    className="btn border border-default-300 bg-white text-default-700 hover:bg-default-50"
                  >
                    Cancel
                  </Link>
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={handleFormSubmit}
                    className={`btn text-white disabled:opacity-50 ${
                      showCourseFeePlans &&
                      paymentCollectionMode === 'razorpay' &&
                      paymentGateway?.is_active &&
                      effectiveDueTodayAmount > 0
                        ? 'bg-amber-500 hover:bg-amber-600'
                        : 'bg-primary hover:bg-primary/90'
                    }`}
                  >
                    {showCourseFeePlans &&
                    paymentCollectionMode === 'razorpay' &&
                    paymentGateway?.is_active &&
                    effectiveDueTodayAmount > 0 ? (
                      <LuWallet className="me-1.5 size-4" />
                    ) : isEditMode ? (
                      <LuCheck className="me-1.5 size-4" />
                    ) : (
                      <LuPlus className="me-1.5 size-4" />
                    )}
                    {isSubmitting
                      ? isEditMode
                        ? 'Saving Changes...'
                        : 'Processing...'
                      : showCourseFeePlans &&
                          paymentCollectionMode === 'razorpay' &&
                          paymentGateway?.is_active &&
                          effectiveDueTodayAmount > 0
                        ? `Pay ₹${effectiveDueTodayAmount.toLocaleString('en-IN')} via Razorpay & ${isEditMode ? 'Save' : 'Submit'}`
                        : showCourseFeePlans &&
                            paymentCollectionMode === 'offline_now' &&
                            effectiveDueTodayAmount > 0
                          ? `Collect ₹${effectiveDueTodayAmount.toLocaleString('en-IN')} & ${isEditMode ? 'Save' : 'Submit'}`
                          : isEditMode
                            ? 'Update Admission'
                            : 'Confirm Admission & Enroll'}
                  </button>
                </div>
              </div>
            </FormSection>
            )}
          </form>
        </div>
      </main>
      {previewingDocument && (() => {
        const previewUrl = getAdmissionDocumentPreviewUrl(previewingDocument.storageKey);
        const isImage =
          previewingDocument.mimeType.startsWith('image/') ||
          /\.(png|jpe?g|webp|gif)$/i.test(previewingDocument.fileName);
        const isPdf =
          previewingDocument.mimeType === 'application/pdf' ||
          /\.pdf$/i.test(previewingDocument.fileName);
        return (
          <div
            className="fixed inset-0 z-[110] flex items-center justify-center bg-black/50 p-4"
            role="presentation"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setPreviewingDocument(null);
            }}
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="edit-admission-doc-preview-title"
              className="card w-full max-w-3xl overflow-hidden shadow-xl"
            >
              <div className="flex items-center justify-between border-b border-default-200 px-5 py-4">
                <div className="min-w-0">
                  <h2 id="edit-admission-doc-preview-title" className="font-semibold text-default-900">
                    Document Preview
                  </h2>
                  <p className="truncate text-sm text-default-500">{previewingDocument.fileName}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewingDocument(null)}
                  aria-label="Close preview"
                  className="btn size-9 border border-default-200 bg-white text-default-600"
                >
                  <LuX className="size-4" />
                </button>
              </div>
              <div className="flex min-h-64 items-center justify-center bg-default-50 p-4">
                {!previewUrl ? (
                  <p className="text-sm text-default-500">Preview URL is not available for this document.</p>
                ) : isImage ? (
                  <img
                    src={previewUrl}
                    alt={previewingDocument.fileName}
                    className="max-h-[65vh] max-w-full object-contain"
                  />
                ) : isPdf ? (
                  <iframe
                    title={previewingDocument.fileName}
                    src={previewUrl}
                    className="h-[65vh] w-full rounded border border-default-200 bg-white"
                  />
                ) : (
                  <a
                    href={previewUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="btn border border-default-200 bg-white text-default-700"
                  >
                    Open file in a new tab
                  </a>
                )}
              </div>
              <div className="flex justify-end gap-2 border-t border-default-200 px-5 py-3">
                <button
                  type="button"
                  onClick={() => void handleDownloadExistingDoc(previewingDocument)}
                  className="btn border border-default-200 bg-white text-default-700"
                >
                  <LuDownload className="me-1.5 size-4" />
                  Download
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewingDocument(null)}
                  className="btn bg-primary text-white"
                >
                  Close
                </button>
              </div>
            </section>
          </div>
        );
      })()}
    </>
  );
};

export default Index;
