import React, { useState, useEffect, useMemo, useRef, type FormEvent } from 'react';
import { Navigate } from 'react-router-dom';
import SearchableSelect from '@/components/SearchableSelect';
import axios from 'axios';
import PageMeta from '@/components/PageMeta';
import { API_BASE_URL } from '@/config';
import {
  calculatePaymentPlans,
  getCourseInstallmentMeta,
  loadRazorpayCheckoutScript,
  type InstallmentCadenceOption,
} from '@/utils/admissionFeePlans';
import {
  generatePrefixedNumber,
  type InstituteSystemSettingsPayload,
} from '@/services/systemSettingsService';
import './enquiry-portal.css';
import {
  admissionStep0Schema,
  admissionStep1Schema,
  admissionStep2Schema,
  admissionStep3Schema,
  admissionStep4Schema,
  fullAdmissionSchema,
  enquiryStep0Schema,
  fullEnquirySchema,
  formatZodErrors,
} from './enquiryValidation';

export type AcademicRecordRow = {
  exam_passed: string;
  institute_name: string;
  passing_year: string;
  grade: string;
};

interface Branch {
  id: string;
  name: string;
  city?: string | null;
  state?: string | null;
  address_line?: string | null;
  phone?: string | null;
  is_main?: boolean;
}

interface FeeComponent {
  id: string;
  name: string;
  component_type: string;
  amount: number | string;
  is_payable_on_apply?: boolean;
  tax_percent?: number | string;
}

interface Course {
  id: string;
  code: string;
  name: string;
  category?: string | null;
  level?: string | null;
  mode?: string | null;
  description?: string | null;
  syllabus?: string | null;
  eligibility?: string | null;
  prerequisites?: string | null;
  brochure_url?: string | null;
  extra?: Record<string, any> | null;
  duration_value?: number | null;
  duration_unit?: string | null;
  fee_components?: FeeComponent[];
  total_fees?: number | string | null;
  payable_on_apply_fees?: number | string | null;
}

interface Batch {
  id: string;
  course_id: string;
  branch_id?: string | null;
  code: string;
  name: string;
  start_time?: string | null;
  end_time?: string | null;
  status?: string;
}

interface PublicPaymentGateway {
  provider: 'razorpay';
  key_id: string;
  is_active: boolean;
}

interface PublicInstitution {
  id: string;
  slug: string;
  name: string;
  institute_type?: string | null;
  logo_url?: string | null;
  banner_url?: string | null;
  tagline?: string | null;
  about?: string | null;
  vision_mission?: string | null;
  head_name?: string | null;
  head_message?: string | null;
  established_year?: number | null;
  registration_no?: string | null;
  email?: string | null;
  phone?: string | null;
  website?: string | null;
  social_links?: Record<string, string>;
  facilities?: Array<{ name: string; description?: string }>;
  gallery?: Array<{ type: string; url: string; caption?: string }>;
  achievements?: Array<{ title: string; year?: number }>;
  status?: string;
  branches?: Branch[];
  courses?: Course[];
  batches?: Batch[];
  payment_gateway?: PublicPaymentGateway | null;
  document_requirements?: Array<{
    id: string;
    course_id?: string | null;
    name: string;
    is_mandatory: boolean;
    allowed_types: string[];
    max_size_mb: number;
  }>;
  system_settings?: InstituteSystemSettingsPayload['settings'] | null;
  next_numbers?: {
    admission_no: string;
    roll_number: string;
  };
}

const defaultAcademicPrograms = [
  {
    title: 'B.Sc. in ME',
    fullName: 'B.Sc. in Mechanical Engineering',
    desc: 'B.Sc. in Mechanical Engineering provides strong theoretical knowledge and practical skills.',
    icon: 'fa-microscope',
    cover: 'https://images.unsplash.com/photo-1581092160562-40aa08e78837?auto=format&fit=crop&w=1000&q=88',
    alt: 'Mechanical engineering laboratory',
  },
  {
    title: 'M.Sc. in CSE',
    fullName: 'M.Sc. in Computer Science',
    desc: 'Explore advanced knowledge and discovery through guided research.',
    icon: 'fa-desktop',
    cover: 'https://images.unsplash.com/photo-1521737711867-e3b97375f902?auto=format&fit=crop&w=900&q=85',
    alt: 'Computer science students working together',
  },
  {
    title: 'B.Sc. in CSE',
    fullName: 'B.Sc. in Computer Science',
    desc: 'Explore the world of coding, data and innovation with a degree.',
    icon: 'fa-desktop',
    cover: 'https://images.unsplash.com/photo-1523240795612-9a054b0db644?auto=format&fit=crop&w=900&q=85',
    alt: 'University student holding books',
  },
  {
    title: 'B.Sc. in Chemistry',
    fullName: 'B.Sc. in Chemistry',
    desc: 'Build a strong foundation in scientific discovery, experiments and research.',
    icon: 'fa-flask',
    cover: 'https://images.unsplash.com/photo-1532094349884-543bc11b234d?auto=format&fit=crop&w=900&q=85',
    alt: 'Science research laboratory',
  },
  {
    title: 'Master of Business',
    fullName: 'Master of Business',
    desc: 'Develop leadership, strategic thinking and practical business expertise.',
    icon: 'fa-chart-line',
    cover: 'https://images.unsplash.com/photo-1556761175-b413da4baf72?auto=format&fit=crop&w=900&q=85',
    alt: 'Business students in discussion',
  },
  {
    title: 'Bachelor of Education',
    fullName: 'Bachelor of Education',
    desc: 'Prepare to inspire learners through modern teaching and learning practices.',
    icon: 'fa-book-open',
    cover: 'https://images.unsplash.com/photo-1588072432836-e10032774350?auto=format&fit=crop&w=900&q=85',
    alt: 'Students learning in a classroom',
  },
];

const facultyMembers = [
  {
    name: 'Dr. Olivia Bennett',
    role: 'Dean, Faculty of Science',
    photo: 'https://images.unsplash.com/photo-1580894732444-8ecded7900cd?auto=format&fit=crop&w=700&q=85',
    delay: '',
  },
  {
    name: 'Prof. Ethan Carter',
    role: 'Faculty of Engineering',
    photo: 'https://images.unsplash.com/photo-1560250097-0b93528c311a?auto=format&fit=crop&w=700&q=85',
    delay: 'delay-1',
  },
  {
    name: 'Dr. Sophia Mitchell',
    role: 'Faculty of Law',
    photo: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=700&q=85',
    delay: 'delay-2',
  },
  {
    name: 'Prof. Noah Williams',
    role: 'Research Advisor',
    photo: 'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?auto=format&fit=crop&w=700&q=85',
    delay: 'delay-3',
  },
];

const eventsList = [
  {
    dateDay: '18',
    dateMonth: 'AUG',
    title: 'National Student Innovation Summit',
    desc: 'Meet creative thinkers, share ideas and explore the next generation of innovation.',
    time: '10:00 AM',
    location: 'Main Auditorium',
    img: 'https://images.unsplash.com/photo-1540575467063-178a50c2df87?auto=format&fit=crop&w=900&q=85',
    delay: '',
  },
  {
    dateDay: '24',
    dateMonth: 'AUG',
    title: 'Annual Graduation Celebration',
    desc: 'A special day to celebrate dedication, achievement and the next chapter.',
    time: '4:00 PM',
    location: 'University Grounds',
    img: 'https://images.unsplash.com/photo-1523580494863-6f3031224c94?auto=format&fit=crop&w=900&q=85',
    delay: 'delay-1',
  },
  {
    dateDay: '02',
    dateMonth: 'SEP',
    title: 'Future Skills Career Workshop',
    desc: 'Build practical skills and connect with mentors and industry professionals.',
    time: '11:30 AM',
    location: 'Learning Centre',
    img: 'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?auto=format&fit=crop&w=900&q=85',
    delay: 'delay-2',
  },
];

const newsArticles = [
  {
    meta: 'Campus Life · 12 June 2026',
    title: 'Students Turn Collaborative Ideas Into Real-World Impact',
    desc: 'Discover how teamwork and curiosity are inspiring new solutions on campus.',
    img: 'https://images.unsplash.com/photo-1521737711867-e3b97375f902?auto=format&fit=crop&w=900&q=85',
    alt: 'Students collaborating',
    delay: '',
  },
  {
    meta: 'Research · 05 June 2026',
    title: 'New Research Initiative Builds a More Sustainable Future',
    desc: 'Faculty and students are working together on challenges that matter.',
    img: 'https://images.unsplash.com/photo-1531482615713-2afd69097998?auto=format&fit=crop&w=900&q=85',
    alt: 'Research meeting',
    delay: 'delay-1',
  },
  {
    meta: 'Student Success · 28 May 2026',
    title: 'Celebrating the Class Ready to Make a Difference',
    desc: 'Meet some of the graduates taking their next steps with confidence.',
    img: 'https://images.unsplash.com/photo-1523240795612-9a054b0db644?auto=format&fit=crop&w=900&q=85',
    alt: 'Graduates',
    delay: 'delay-2',
  },
];

const getTenantSlug = (): string => {
  const querySlug = new URLSearchParams(window.location.search).get('slug');
  if (querySlug) return querySlug.trim().toLowerCase();

  const hostname = window.location.hostname.toLowerCase();
  if (hostname === 'localhost' || hostname === '127.0.0.1') return 'demo-classroom-institute';
  if (hostname.endsWith('.localhost')) return hostname.slice(0, -'.localhost'.length);
  const parts = hostname.split('.');
  return parts.length > 2 ? parts[0] : 'demo-classroom-institute';
};

const MAX_ADMISSION_DOCUMENT_SIZE = 4 * 1024 * 1024;
const MAX_ADMISSION_DOCUMENTS_SIZE = 10 * 1024 * 1024;

type AdmissionDocumentKey = 'photo' | 'identity' | 'marksheet' | 'other';

const admissionDocumentConfig: Record<
  AdmissionDocumentKey,
  { field: string; documentType: string; acceptedTypes: string[] }
> = {
  photo: {
    field: 'photo_name',
    documentType: 'student_photo',
    acceptedTypes: ['image/jpeg', 'image/png'],
  },
  identity: {
    field: 'identity_name',
    documentType: 'identity_proof',
    acceptedTypes: ['image/jpeg', 'image/png', 'application/pdf'],
  },
  marksheet: {
    field: 'marksheet_name',
    documentType: 'academic_record',
    acceptedTypes: ['image/jpeg', 'image/png', 'application/pdf'],
  },
  other: {
    field: 'other_doc_name',
    documentType: 'other_document',
    acceptedTypes: ['image/jpeg', 'image/png', 'application/pdf'],
  },
};

const fileToBase64 = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Unable to read ${file.name}`));
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error(`Unable to read ${file.name}`));
        return;
      }
      const base64 = reader.result.split(',')[1];
      if (!base64) {
        reject(new Error(`Unable to encode ${file.name}`));
        return;
      }
      resolve(base64);
    };
    reader.readAsDataURL(file);
  });

const EnquiryPortal: React.FC = () => {
  const slug = useMemo(() => getTenantSlug(), []);
  const [institution, setInstitution] = useState<PublicInstitution | null>(null);

  // Navigation & Interactive UI state
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'admission' | 'enquiry'>('admission');
  const [trackModalOpen, setTrackModalOpen] = useState(false);
  const [showBackTop, setShowBackTop] = useState(false);
  const [viewingCourseModal, setViewingCourseModal] = useState<any | null>(null);
  const [courseModalTab, setCourseModalTab] = useState<'overview' | 'syllabus' | 'materials' | 'eligibility'>('overview');

  // Multi-step Admission Form State (4 Steps)
  const [admissionStep, setAdmissionStep] = useState(0);
  const [admissionSubmitting, setAdmissionSubmitting] = useState(false);
  const [admissionSuccessRef, setAdmissionSuccessRef] = useState<string | null>(null);
  const currentYear = new Date().getFullYear();
  const defaultAcademicYear = `${currentYear}-${currentYear + 1}`;
  const defaultAdmissionDate = new Date().toISOString().split('T')[0];
  const generateAdmissionNo = () =>
    generatePrefixedNumber(
      institution?.system_settings?.admission_form_settings?.application_no_prefix,
      'ADM-',
      currentYear,
    );
  const generateRollNo = () =>
    generatePrefixedNumber(
      institution?.system_settings?.academic_year?.auto_roll_no_prefix,
      'ROLL-',
      currentYear,
    );

  const [admissionEmailSent, setAdmissionEmailSent] = useState<boolean | null>(null);
  const [admissionLoginEmail, setAdmissionLoginEmail] = useState('');
  const [admissionErrors, setAdmissionErrors] = useState<Record<string, string>>({});
  const [admissionFormKey, setAdmissionFormKey] = useState(0);
  const [admissionFiles, setAdmissionFiles] = useState<Record<AdmissionDocumentKey, File | null>>({
    photo: null,
    identity: null,
    marksheet: null,
    other: null,
  });
  const [admissionPhotoPreview, setAdmissionPhotoPreview] = useState<string | null>(null);
  const [isPhotoUploading, setIsPhotoUploading] = useState(false);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const [admissionData, setAdmissionData] = useState({
    student_name: '',
    date_of_birth: '',
    gender: 'Male',
    phone: '',
    email: '',
    branch_id: '',
    course_id: '',
    batch_id: '',
    mode: 'offline',
    guardian_name: '',
    guardian_phone: '',
    guardian_email: '',
    relationship: 'Father',
    guardian_occupation: '',
    address: '',
    permanent_address: '',
    city: '',
    state: 'Maharashtra',
    pincode: '',
    previous_school: '',
    previous_school_address: '',
    previous_marks: '',
    remarks: '',
    declaration_accepted: false,
    photo_name: '',
    identity_name: '',
    marksheet_name: '',
    other_doc_name: '',
    academic_year: defaultAcademicYear,
    admission_no: generateAdmissionNo(),
    roll_number: generateRollNo(),
    admission_date: defaultAdmissionDate,
    status: 'submitted',
    blood_group: '',
    religion: 'Hindu',
    category: 'General',
    caste: '',
    mother_tongue: 'Hindi',
    languages_known: 'English, Hindi',
    photo_url: '',
    photo_base64: '',
    academic_records: [
      { exam_passed: '10th / SSC', institute_name: '', passing_year: '', grade: '' },
      { exam_passed: '12th / HSC', institute_name: '', passing_year: '', grade: '' },
      { exam_passed: 'Graduation / Degree', institute_name: '', passing_year: '', grade: '' },
      { exam_passed: 'Post Graduation / Other', institute_name: '', passing_year: '', grade: '' },
    ] as AcademicRecordRow[],
  });

  // Fee and Payment Plan State
  const [feePlanType, setFeePlanType] = useState<'one_time' | 'installment'>('one_time');
  const [feeCadence, setFeeCadence] = useState<InstallmentCadenceOption>('monthly');
  const [selectedInstallmentCount, setSelectedInstallmentCount] = useState<number>(2);
  const [paymentMethod, setPaymentMethod] = useState<'online' | 'offline'>('online');
  const [paymentSuccessDetails, setPaymentSuccessDetails] = useState<{
    transactionId?: string;
    amount?: number;
    paymentStatus?: string;
  } | null>(null);

  const selectedCourse = useMemo(() => {
    return institution?.courses?.find((c) => c.id === admissionData.course_id);
  }, [institution?.courses, admissionData.course_id]);

  const globalAllowInstallments = institution?.system_settings?.fee_settings?.allow_installments !== false;
  const institutionFrequencies = institution?.system_settings?.fee_settings?.installment_frequencies;

  const installmentMeta = useMemo(
    () => getCourseInstallmentMeta(selectedCourse, globalAllowInstallments, institutionFrequencies),
    [selectedCourse, globalAllowInstallments, institutionFrequencies],
  );

  const paymentPlans = useMemo(() => {
    return calculatePaymentPlans(
      selectedCourse,
      feePlanType === 'installment' ? feeCadence : 'one_time',
      undefined,
      globalAllowInstallments,
      institutionFrequencies,
    );
  }, [selectedCourse, feePlanType, feeCadence, globalAllowInstallments, institutionFrequencies]);

  useEffect(() => {
    if (!installmentMeta.allowInstallments) {
      if (feePlanType !== 'one_time') setFeePlanType('one_time');
      return;
    }
    if (!installmentMeta.eligibleCadences.includes(feeCadence)) {
      const nextCadence = installmentMeta.eligibleCadences[0] || 'monthly';
      setFeeCadence(nextCadence);
      const nextCounts = installmentMeta.countsByCadence[nextCadence] || [2];
      if (!nextCounts.includes(selectedInstallmentCount)) {
        setSelectedInstallmentCount(nextCounts[0] || 2);
      }
      return;
    }
    const validCounts = installmentMeta.countsByCadence[feeCadence] || [];
    if (validCounts.length > 0 && !validCounts.includes(selectedInstallmentCount)) {
      setSelectedInstallmentCount(validCounts[0]!);
    }
  }, [installmentMeta, feePlanType, feeCadence, selectedInstallmentCount]);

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

  const [customPayTodayInput, setCustomPayTodayInput] = useState<string | null>(null);
  const defaultDueTodayAmount = activePlan?.dueNowAmount || 0;
  const courseTotalFeeAmount = Number(selectedCourse?.total_fees || 0);
  const dueTodayAmount = useMemo(() => {
    if (feePlanType !== 'installment' || customPayTodayInput === null) {
      return defaultDueTodayAmount;
    }
    const parsed = Number(customPayTodayInput);
    if (!Number.isFinite(parsed) || parsed < 0) return 0;
    return Math.round(parsed * 100) / 100;
  }, [feePlanType, customPayTodayInput, defaultDueTodayAmount]);

  useEffect(() => {
    setCustomPayTodayInput(null);
  }, [selectedCourse?.id, feePlanType, feeCadence, selectedInstallmentCount]);

  // Multi-step Enquiry Form State (2 Steps)
  const [enquiryStep, setEnquiryStep] = useState(0);
  const [enquirySubmitting, setEnquirySubmitting] = useState(false);
  const [enquirySuccessRef, setEnquirySuccessRef] = useState<string | null>(null);
  const [enquiryErrors, setEnquiryErrors] = useState<Record<string, string>>({});
  const [enquiryFormKey, setEnquiryFormKey] = useState(0);
  const [enquiryData, setEnquiryData] = useState({
    student_name: '',
    date_of_birth: '',
    gender: '',
    parent_name: '',
    guardian_phone: '',
    guardian_email: '',
    phone: '',
    email: '',
    city: '',
    branch_id: '',
    course_id: '',
    batch_id: '',
    preferred_contact_time: 'Anytime',
    message: '',
    consent_given: false,
  });

  const selectedEnquiryCourse = useMemo(() => {
    return institution?.courses?.find((c) => c.id === enquiryData.course_id);
  }, [institution?.courses, enquiryData.course_id]);

  const resetAdmissionForm = () => {
    const defaultCourseId = institution?.courses?.[0]?.id || '';
    const mainBranch = institution?.branches?.find((b: Branch) => b.is_main) || institution?.branches?.[0];
    const defaultBranchId = mainBranch?.id || '';

    setAdmissionData({
      student_name: '',
      date_of_birth: '',
      gender: 'Male',
      phone: '',
      email: '',
      branch_id: defaultBranchId,
      course_id: defaultCourseId,
      batch_id: '',
      mode:
        institution?.system_settings?.class_course_settings?.default_study_mode === 'online' ||
        institution?.system_settings?.class_course_settings?.default_study_mode === 'hybrid'
          ? institution.system_settings.class_course_settings.default_study_mode
          : 'offline',
      guardian_name: '',
      guardian_phone: '',
      guardian_email: '',
      relationship: 'Father',
      guardian_occupation: '',
      address: '',
      permanent_address: '',
      city: '',
      state: 'Maharashtra',
      pincode: '',
      previous_school: '',
      previous_school_address: '',
      previous_marks: '',
      remarks: '',
      declaration_accepted: false,
      photo_name: '',
      identity_name: '',
      marksheet_name: '',
      other_doc_name: '',
      academic_year: institution?.system_settings?.academic_year?.current_year?.trim() || defaultAcademicYear,
      admission_no: institution?.next_numbers?.admission_no || generateAdmissionNo(),
      roll_number: institution?.next_numbers?.roll_number || generateRollNo(),
      admission_date: defaultAdmissionDate,
      status: 'submitted',
      blood_group: '',
      religion: 'Hindu',
      category: 'General',
      caste: '',
      mother_tongue: 'Hindi',
      languages_known: 'English, Hindi',
      photo_url: '',
      photo_base64: '',
      academic_records: [
        { exam_passed: '10th / SSC', institute_name: '', passing_year: '', grade: '' },
        { exam_passed: '12th / HSC', institute_name: '', passing_year: '', grade: '' },
        { exam_passed: 'Graduation / Degree', institute_name: '', passing_year: '', grade: '' },
        { exam_passed: 'Post Graduation / Other', institute_name: '', passing_year: '', grade: '' },
      ] as AcademicRecordRow[],
    });
    setAdmissionPhotoPreview(null);
    setAdmissionFiles({ photo: null, identity: null, marksheet: null, other: null });
    setAdmissionErrors({});
    setAdmissionStep(0);
    setFeePlanType('one_time');
    setSelectedInstallmentCount(
      Number(institution?.system_settings?.fee_settings?.default_installment_count) || 2,
    );
    setPaymentMethod(institution?.payment_gateway?.key_id && institution?.payment_gateway?.is_active ? 'online' : 'offline');
    setAdmissionFormKey((prev) => prev + 1);
  };

  const updateAcademicRecordField = (index: number, field: keyof AcademicRecordRow, value: string) => {
    setAdmissionData((prev) => {
      const records = [...(prev.academic_records || [])];
      records[index] = { ...records[index], [field]: value };
      return { ...prev, academic_records: records };
    });
  };

  const addAcademicRecordRow = () => {
    setAdmissionData((prev) => ({
      ...prev,
      academic_records: [
        ...(prev.academic_records || []),
        { exam_passed: '', institute_name: '', passing_year: '', grade: '' },
      ],
    }));
  };

  const removeAcademicRecordRow = (index: number) => {
    setAdmissionData((prev) => ({
      ...prev,
      academic_records: (prev.academic_records || []).filter((_, i) => i !== index),
    }));
  };

  const resetEnquiryForm = () => {
    const defaultCourseId = institution?.courses?.[0]?.id || '';
    const mainBranch = institution?.branches?.find((b: Branch) => b.is_main) || institution?.branches?.[0];
    const defaultBranchId = mainBranch?.id || '';

    setEnquiryData({
      student_name: '',
      date_of_birth: '',
      gender: '',
      parent_name: '',
      guardian_phone: '',
      guardian_email: '',
      phone: '',
      email: '',
      city: '',
      branch_id: defaultBranchId,
      course_id: defaultCourseId,
      batch_id: '',
      preferred_contact_time: 'Anytime',
      message: '',
      consent_given: false,
    });
    setEnquiryErrors({});
    setEnquiryStep(0);
    setEnquiryFormKey((prev) => prev + 1);
  };

  const updateAdmissionField = (field: string, value: unknown) => {
    setAdmissionData((prev) => ({ ...prev, [field]: value }));
    if (admissionErrors[field]) {
      setAdmissionErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setAdmissionErrors((prev) => ({ ...prev, photo_url: 'Please choose an image file (JPG, PNG, WebP).' }));
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setAdmissionErrors((prev) => ({ ...prev, photo_url: 'Photo size must be 4MB or smaller.' }));
      return;
    }

    setIsPhotoUploading(true);
    // 1. Base64 preview
    const reader = new FileReader();
    reader.onload = (event) => {
      const b64 = event.target?.result as string;
      setAdmissionPhotoPreview(b64);
      updateAdmissionField('photo_base64', b64);
    };
    reader.readAsDataURL(file);

    // 2. Keep in admissionFiles
    setAdmissionFiles((prev) => ({ ...prev, photo: file }));
    updateAdmissionField('photo_name', file.name);

    // 3. Multer upload
    try {
      const formData = new FormData();
      formData.append('photo', file);
      const res = await axios.post(`${API_BASE_URL}/public/upload-photo`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      if (res.data?.success && (res.data?.data?.photo_url || res.data?.data?.file_url)) {
        updateAdmissionField('photo_url', res.data.data.photo_url || res.data.data.file_url);
      }
    } catch (err) {
      console.warn('Multer upload note:', err);
    } finally {
      setIsPhotoUploading(false);
    }
  };

  const handleAdmissionDocumentChange = (
    key: AdmissionDocumentKey,
    file: File | undefined,
    input: HTMLInputElement,
  ) => {
    if (!file) return;
    const config = admissionDocumentConfig[key];
    const fileType =
      file.type ||
      (/\.(jpe?g)$/i.test(file.name)
        ? 'image/jpeg'
        : /\.png$/i.test(file.name)
          ? 'image/png'
          : /\.pdf$/i.test(file.name)
            ? 'application/pdf'
            : '');

    if (!config.acceptedTypes.includes(fileType)) {
      input.value = '';
      setAdmissionErrors(current => ({
        ...current,
        [config.field]: 'Choose a JPG, PNG, or PDF file of the accepted type.',
      }));
      return;
    }

    if (file.size === 0) {
      input.value = '';
      setAdmissionErrors(current => ({
        ...current,
        [config.field]: 'The selected document is empty.',
      }));
      return;
    }

    if (file.size > MAX_ADMISSION_DOCUMENT_SIZE) {
      input.value = '';
      setAdmissionErrors(current => ({
        ...current,
        [config.field]: 'Each document must be 4 MB or smaller.',
      }));
      return;
    }

    const otherFilesSize = Object.entries(admissionFiles).reduce(
      (total, [existingKey, existingFile]) =>
        existingKey !== key ? total + (existingFile?.size ?? 0) : total,
      0,
    );
    if (otherFilesSize + file.size > MAX_ADMISSION_DOCUMENTS_SIZE) {
      input.value = '';
      setAdmissionErrors(current => ({
        ...current,
        [config.field]: 'The total size of all documents must be 10 MB or smaller.',
      }));
      return;
    }

    setAdmissionFiles(current => ({ ...current, [key]: file }));
    updateAdmissionField(config.field, file.name);

    if (key === 'photo') {
      const reader = new FileReader();
      reader.onload = (event) => {
        const b64 = event.target?.result as string;
        setAdmissionPhotoPreview(b64);
        updateAdmissionField('photo_base64', b64);
      };
      reader.readAsDataURL(file);

      const formData = new FormData();
      formData.append('photo', file);
      axios
        .post(`${API_BASE_URL}/public/upload-photo`, formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        })
        .then((res) => {
          if (res.data?.success && (res.data?.data?.photo_url || res.data?.data?.file_url)) {
            updateAdmissionField('photo_url', res.data.data.photo_url || res.data.data.file_url);
          }
        })
        .catch((err) => console.warn('Multer upload note:', err));
    }
  };

  const updateEnquiryField = (field: string, value: unknown) => {
    setEnquiryData((prev) => ({ ...prev, [field]: value }));
    if (enquiryErrors[field]) {
      setEnquiryErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  // Track Application state
  const [trackRef, setTrackRef] = useState('');
  const [trackEmail, setTrackEmail] = useState('');
  const [trackResult, setTrackResult] = useState<{
    found: boolean;
    data?: Record<string, string>;
    message?: string;
  } | null>(null);
  const [trackingLoading, setTrackingLoading] = useState(false);

  // Academics Carousel slider state
  const [carouselIndex, setCarouselIndex] = useState(0);
  const [perView, setPerView] = useState(3);
  const carouselTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const touchStartRef = useRef<number>(0);

  // Update perView on window resize
  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth <= 620) {
        setPerView(1);
      } else if (window.innerWidth <= 900) {
        setPerView(2);
      } else {
        setPerView(3);
      }
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const programs = useMemo(() => {
    if (institution?.courses && institution.courses.length > 0) {
      return institution.courses.map((c, i) => {
        const fallback = defaultAcademicPrograms[i % defaultAcademicPrograms.length];
        const rawDesc = c.description || fallback.desc;
        const plainText = rawDesc.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        return {
          id: c.id,
          title: c.code || fallback.title,
          fullName: c.name,
          desc: plainText.length > 120 ? `${plainText.slice(0, 115)}...` : plainText,
          rawHtmlDesc: rawDesc,
          syllabus: c.syllabus || '',
          materials: (c.extra as any)?.materials_resources || '',
          eligibility: c.eligibility || '',
          prerequisites: c.prerequisites || '',
          brochureUrl: c.brochure_url || null,
          duration: c.duration_value ? `${c.duration_value} ${c.duration_unit || 'Months'}` : null,
          category: c.category,
          level: c.level,
          mode: c.mode,
          icon: fallback.icon,
          cover: fallback.cover,
          alt: fallback.alt,
        };
      });
    }
    return defaultAcademicPrograms.map((p) => ({
      ...p,
      id: '',
      rawHtmlDesc: `<p>${p.desc}</p>`,
      syllabus: '',
      materials: '',
      eligibility: '',
      prerequisites: '',
      brochureUrl: null,
      duration: null,
      category: 'General',
      level: 'Undergraduate',
      mode: 'Classroom',
    }));
  }, [institution]);

  const maxIndex = Math.max(0, programs.length - perView);

  // Carousel auto-advance timer
  const restartCarouselTimer = () => {
    if (carouselTimerRef.current) clearInterval(carouselTimerRef.current);
    carouselTimerRef.current = setInterval(() => {
      setCarouselIndex((prev) => (prev >= maxIndex ? 0 : prev + 1));
    }, 4500);
  };

  useEffect(() => {
    restartCarouselTimer();
    return () => {
      if (carouselTimerRef.current) clearInterval(carouselTimerRef.current);
    };
  }, [maxIndex]);

  const handlePrevSlide = () => {
    setCarouselIndex((prev) => (prev <= 0 ? maxIndex : prev - 1));
    restartCarouselTimer();
  };

  const handleNextSlide = () => {
    setCarouselIndex((prev) => (prev >= maxIndex ? 0 : prev + 1));
    restartCarouselTimer();
  };

  // Scroll reveal IntersectionObserver
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 }
    );

    const elements = document.querySelectorAll('.reveal');
    elements.forEach((el) => observer.observe(el));

    return () => observer.disconnect();
  }, [institution]);

  // Back to top scroll listener
  useEffect(() => {
    const handleScroll = () => {
      setShowBackTop(window.scrollY > 500);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Fetch institution details dynamically
  useEffect(() => {
    let isMounted = true;
    const fetchInstitution = async () => {
      try {
        const res = await axios.get(`${API_BASE_URL}/public/institution/${slug}`);
        if (isMounted && res.data.success && res.data.data) {
          const inst = res.data.data as PublicInstitution;
          setInstitution(inst);
          const cfg = inst.system_settings;
          if (inst.payment_gateway?.key_id && inst.payment_gateway?.is_active) {
            setPaymentMethod('online');
          } else {
            setPaymentMethod('offline');
          }
          if (cfg || res.data.data.next_numbers) {
            const nextAdmissionNo =
              res.data.data.next_numbers?.admission_no ||
              generatePrefixedNumber(cfg?.admission_form_settings?.application_no_prefix, 'ADM-', currentYear);
            const nextRollNo =
              res.data.data.next_numbers?.roll_number ||
              generatePrefixedNumber(cfg?.academic_year?.auto_roll_no_prefix, 'ROLL-', currentYear);
            setAdmissionData((prev) => ({
              ...prev,
              academic_year: cfg?.academic_year?.current_year?.trim() || prev.academic_year,
              mode:
                cfg?.class_course_settings?.default_study_mode === 'online' ||
                cfg?.class_course_settings?.default_study_mode === 'hybrid'
                  ? cfg.class_course_settings.default_study_mode
                  : prev.mode,
              admission_no: nextAdmissionNo,
              roll_number: nextRollNo,
            }));
            if (cfg?.fee_settings?.allow_installments === false) {
              setFeePlanType('one_time');
            } else if (cfg?.fee_settings?.default_installment_count) {
              setSelectedInstallmentCount(Number(cfg.fee_settings.default_installment_count) || 2);
            }
          }
          if (res.data.data.courses && res.data.data.courses.length > 0) {
            const firstCourseId = res.data.data.courses[0].id;
            setAdmissionData((prev) => ({ ...prev, course_id: prev.course_id || firstCourseId }));
            setEnquiryData((prev) => ({ ...prev, course_id: prev.course_id || firstCourseId }));
          }
          if (res.data.data.branches && res.data.data.branches.length > 0) {
            const mainBranch = res.data.data.branches.find((b: Branch) => b.is_main) || res.data.data.branches[0];
            setAdmissionData((prev) => ({ ...prev, branch_id: prev.branch_id || mainBranch.id }));
            setEnquiryData((prev) => ({ ...prev, branch_id: prev.branch_id || mainBranch.id }));
          }
        }
      } catch (err) {
        console.warn('Could not load institution details from API:', err);
      }
    };
    fetchInstitution();
    return () => {
      isMounted = false;
    };
  }, [slug]);

  // Fallbacks and branding
  const instName = institution?.name || 'Northfield University';
  const instType = institution?.institute_type || 'University & Institute';
  const instTagline =
    institution?.tagline ||
    'Discover a place where curiosity becomes confidence, ideas become impact, and every student is inspired to achieve more.';
  const instAbout =
    institution?.about ||
    'At Northfield, education goes beyond the classroom. We bring together inspiring teaching, hands-on discovery and a welcoming community so every learner can find their purpose and make a difference.';
  const instEmail = institution?.email || 'admissions@northfield.edu';
  const instPhone = institution?.phone || '+91 98765 43210';
  const instAddress =
    [institution?.facilities?.[0]?.name ? `${institution.facilities[0].name},` : '', instName, 'Pune, Maharashtra, India']
      .filter(Boolean)
      .join(' ') || `${instName}, Pune, Maharashtra, India`;

  const yearsOfExcellence = institution?.established_year
    ? `${Math.max(1, new Date().getFullYear() - institution.established_year)}+`
    : '25+';

  // Select program from carousel cards
  const handleSelectProgram = (programFullName: string) => {
    setActiveTab('admission');
    setAdmissionStep(1); // open course selection step
    const matched = institution?.courses?.find((c) => c.name === programFullName);
    if (matched) {
      setAdmissionData((prev) => ({ ...prev, course_id: matched.id }));
    }
    const admissionSection = document.getElementById('admission');
    if (admissionSection) {
      admissionSection.scrollIntoView({ behavior: 'smooth' });
    }
  };

  // Admission multi-step progression (5 Steps)
  const handleAdmissionStepChange = (direction: number, e?: FormEvent) => {
    if (e) e.preventDefault();
    if (direction > 0) {
      let validation;
      if (admissionStep === 0) {
        validation = admissionStep0Schema.safeParse(admissionData);
      } else if (admissionStep === 1) {
        validation = admissionStep1Schema.safeParse(admissionData);
      } else if (admissionStep === 2) {
        validation = admissionStep2Schema.safeParse(admissionData);
      } else if (admissionStep === 3) {
        validation = admissionStep3Schema.safeParse(admissionData);
      } else if (admissionStep === 4) {
        validation = admissionStep4Schema.safeParse(admissionData);
      }
      if (validation && !validation.success) {
        const errors = formatZodErrors(validation.error.issues);
        setAdmissionErrors((prev) => ({ ...prev, ...errors }));
        return;
      }
    }
    setAdmissionStep((prev) => Math.max(0, Math.min(4, prev + direction)));
  };

  const handleAdmissionStepClick = (targetStep: number) => {
    if (targetStep <= admissionStep) {
      setAdmissionStep(targetStep);
      return;
    }
    if (admissionStep === 0) {
      const v0 = admissionStep0Schema.safeParse(admissionData);
      if (!v0.success) {
        setAdmissionErrors((prev) => ({ ...prev, ...formatZodErrors(v0.error.issues) }));
        return;
      }
    }
    if (admissionStep <= 1 && targetStep > 1) {
      const v1 = admissionStep1Schema.safeParse(admissionData);
      if (!v1.success) {
        setAdmissionErrors((prev) => ({ ...prev, ...formatZodErrors(v1.error.issues) }));
        return;
      }
    }
    if (admissionStep <= 2 && targetStep > 2) {
      const v2 = admissionStep2Schema.safeParse(admissionData);
      if (!v2.success) {
        setAdmissionErrors((prev) => ({ ...prev, ...formatZodErrors(v2.error.issues) }));
        return;
      }
    }
    if (admissionStep <= 3 && targetStep > 3) {
      const v3 = admissionStep3Schema.safeParse(admissionData);
      if (!v3.success) {
        setAdmissionErrors((prev) => ({ ...prev, ...formatZodErrors(v3.error.issues) }));
        return;
      }
    }
    setAdmissionStep(targetStep);
  };

  // Admission final submit
  const handleAdmissionSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    const validation = fullAdmissionSchema.safeParse(admissionData);
    if (!validation.success) {
      const errors = formatZodErrors(validation.error.issues);
      setAdmissionErrors(errors);
      const firstIssue = validation.error.issues[0];
      const errorField = String(firstIssue?.path[0] || '');
      if (
        [
          'student_name',
          'date_of_birth',
          'gender',
          'phone',
          'email',
          'academic_year',
          'admission_no',
          'roll_number',
          'admission_date',
          'status',
          'blood_group',
          'religion',
          'category',
          'caste',
          'mother_tongue',
          'languages_known',
          'photo_url',
          'photo_base64',
        ].includes(errorField)
      ) {
        setAdmissionStep(0);
      } else if (['course_id', 'branch_id', 'mode', 'batch_id'].includes(errorField)) {
        setAdmissionStep(1);
      } else if (
        [
          'guardian_name',
          'guardian_phone',
          'guardian_email',
          'relationship',
          'guardian_occupation',
          'address',
          'permanent_address',
          'city',
          'state',
          'pincode',
        ].includes(errorField)
      ) {
        setAdmissionStep(2);
      } else if (
        ['previous_school', 'previous_school_address', 'previous_marks', 'academic_records'].includes(
          errorField
        )
      ) {
        setAdmissionStep(3);
      } else if (['declaration_accepted', 'remarks'].includes(errorField)) {
        setAdmissionStep(4);
      }
      return;
    }

    if (
      selectedCourse &&
      (!Number.isFinite(courseTotalFeeAmount) ||
        courseTotalFeeAmount < 0 ||
        courseTotalFeeAmount > 100000000)
    ) {
      setAdmissionErrors({ submit: 'Course fees must be between ₹0 and ₹100,000,000.' });
      setAdmissionStep(4);
      return;
    }
    if (
      feePlanType === 'installment' &&
      (!Number.isInteger(selectedInstallmentCount) || selectedInstallmentCount < 1 || selectedInstallmentCount > 24)
    ) {
      setAdmissionErrors({ submit: 'Select between 1 and 24 installments.' });
      setAdmissionStep(4);
      return;
    }

    setAdmissionSubmitting(true);

    try {
      const documentsPayload: Array<{
        name: string;
        mime_type: string;
        document_type: string;
        content_base64: string;
      }> = [];
      for (const key of ['photo', 'identity', 'marksheet', 'other'] as const) {
        const file = admissionFiles[key];
        if (!file) continue;
        const config = admissionDocumentConfig[key];
        documentsPayload.push({
          name: file.name,
          mime_type: file.type || config.acceptedTypes[0],
          document_type: config.documentType,
          content_base64: await fileToBase64(file),
        });
      }

      if (paymentMethod === 'online' && institution?.payment_gateway?.is_active && courseTotalFeeAmount > 0) {
        if (
          !Number.isFinite(dueTodayAmount) ||
          dueTodayAmount <= 0 ||
          dueTodayAmount > courseTotalFeeAmount + 0.01 ||
          dueTodayAmount > 100000000
        ) {
          setAdmissionErrors({
            submit: `Please enter an amount between ₹1 and ₹${Math.min(courseTotalFeeAmount, 100000000).toLocaleString('en-IN')} to pay now.`,
          });
          setAdmissionSubmitting(false);
          return;
        }
      }

      if (paymentMethod === 'online' && institution?.payment_gateway?.is_active && dueTodayAmount > 0) {
        // Load Razorpay checkout script
        const scriptLoaded = await loadRazorpayCheckoutScript();
        if (!scriptLoaded) {
          setAdmissionErrors({
            submit: 'Unable to load Razorpay payment gateway script. Please check your internet connection.',
          });
          setAdmissionSubmitting(false);
          return;
        }

        // Create Order on backend
        const orderRes = await axios.post(
          `${API_BASE_URL}/public/institution/${slug}/admission/create-order`,
          {
            amount: dueTodayAmount,
            course_id: admissionData.course_id,
            student_name: admissionData.student_name,
            student_email: admissionData.email,
            student_phone: admissionData.phone,
          }
        );

        if (!orderRes.data?.success || !orderRes.data?.data) {
          throw new Error(orderRes.data?.message || 'Failed to initiate payment order');
        }

        const orderInfo = orderRes.data.data;

        const options = {
          key: orderInfo.key_id,
          amount: orderInfo.amount,
          currency: orderInfo.currency,
          name: institution?.name || 'Class Management',
          description: `Admission Fee - ${selectedCourse?.name || 'Course'}`,
          order_id: orderInfo.order_id,
          prefill: {
            name: admissionData.student_name,
            email: admissionData.email,
            contact: admissionData.phone,
          },
          theme: {
            color: '#2563eb',
          },
          handler: async (response: {
            razorpay_payment_id: string;
            razorpay_order_id: string;
            razorpay_signature: string;
          }) => {
            try {
              setAdmissionSubmitting(true);
              const payloadWithPayment = {
                ...admissionData,
                documents: documentsPayload,
                payment_type: 'online',
                fee_plan: feePlanType,
                fee_cadence: feePlanType === 'installment' ? feeCadence : 'one_time',
                installment_count: feePlanType === 'installment' ? selectedInstallmentCount : 1,
                installment_amount: activePlan?.dueNowAmount,
                total_fee_amount: selectedCourse?.total_fees,
                paid_amount: dueTodayAmount,
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              };

              const res = await axios.post(
                `${API_BASE_URL}/public/institution/${slug}/admission`,
                payloadWithPayment
              );
              const ref =
                res.data.reference_no ||
                'ADM-' + new Date().getFullYear() + '-' + Math.floor(1000 + Math.random() * 9000);
              setAdmissionSuccessRef(ref);
              setAdmissionEmailSent(
                typeof res.data.email_sent === 'boolean' ? res.data.email_sent : null,
              );
              setAdmissionLoginEmail(String(admissionData.email || '').trim());
              setPaymentSuccessDetails({
                transactionId: response.razorpay_payment_id,
                amount: dueTodayAmount,
                paymentStatus: 'Paid via Razorpay',
              });
              resetAdmissionForm();
            } catch (postErr: unknown) {
              console.error('Admission post-payment submission error:', postErr);
              const serverMsg = axios.isAxiosError<{ message?: string }>(postErr)
                ? postErr.response?.data?.message || postErr.message
                : 'Unable to save your admission application after payment.';
              setAdmissionStep(4);
              setAdmissionErrors({
                submit: `${serverMsg} Your Razorpay payment ID is ${response.razorpay_payment_id} (Order: ${response.razorpay_order_id}). Please save this payment ID and contact the admissions office before retrying.`,
              });
            } finally {
              setAdmissionSubmitting(false);
            }
          },
          modal: {
            ondismiss: () => {
              setAdmissionSubmitting(false);
            },
          },
        };

        const rzp = new (window as any).Razorpay(options);
        rzp.open();
        return;
      }

      const payload = {
        ...admissionData,
        documents: documentsPayload,
        payment_type: 'offline',
        fee_plan: feePlanType,
        fee_cadence: feePlanType === 'installment' ? feeCadence : 'one_time',
        installment_count: feePlanType === 'installment' ? selectedInstallmentCount : 1,
        installment_amount: activePlan?.dueNowAmount,
        total_fee_amount: selectedCourse?.total_fees,
        paid_amount: 0,
      };
      const res = await axios.post(`${API_BASE_URL}/public/institution/${slug}/admission`, payload);
      const ref =
        res.data.reference_no || 'ADM-' + new Date().getFullYear() + '-' + Math.floor(1000 + Math.random() * 9000);
      setAdmissionSuccessRef(ref);
      setAdmissionEmailSent(
        typeof res.data.email_sent === 'boolean' ? res.data.email_sent : null,
      );
      setAdmissionLoginEmail(String(admissionData.email || '').trim());
      setPaymentSuccessDetails(null);
      resetAdmissionForm();
    } catch (err: unknown) {
      if (axios.isAxiosError<{ errors?: Record<string, unknown>; message?: string }>(err) && err.response?.data?.errors) {
        const serverErrors: Record<string, string> = {};
        for (const [key, val] of Object.entries(err.response.data.errors)) {
          serverErrors[key] = Array.isArray(val) ? String(val[0]) : String(val);
        }
        setAdmissionErrors(serverErrors);
      } else if (axios.isAxiosError<{ message?: string }>(err)) {
        setAdmissionStep(4);
        setAdmissionErrors({
          submit: err.response?.data?.message || err.message || 'Unable to submit the admission application.',
        });
      } else {
        setAdmissionStep(4);
        setAdmissionErrors({
          submit:
            err instanceof Error
              ? err.message
              : 'Unable to prepare the admission documents for submission.',
        });
      }
    } finally {
      setAdmissionSubmitting(false);
    }
  };

  // Enquiry multi-step progression
  const handleEnquiryStepChange = (direction: number, e?: FormEvent) => {
    if (e) e.preventDefault();
    if (direction > 0) {
      if (enquiryStep === 0) {
        const validation = enquiryStep0Schema.safeParse(enquiryData);
        if (!validation.success) {
          const errors = formatZodErrors(validation.error.issues);
          setEnquiryErrors((prev) => ({ ...prev, ...errors }));
          return;
        }
      }
    }
    setEnquiryStep((prev) => Math.max(0, Math.min(1, prev + direction)));
  };

  const handleEnquiryStepClick = (targetStep: number) => {
    if (targetStep <= enquiryStep) {
      setEnquiryStep(targetStep);
      return;
    }
    if (enquiryStep === 0) {
      const validation = enquiryStep0Schema.safeParse(enquiryData);
      if (!validation.success) {
        const errors = formatZodErrors(validation.error.issues);
        setEnquiryErrors((prev) => ({ ...prev, ...errors }));
        return;
      }
    }
    setEnquiryStep(targetStep);
  };

  // Enquiry final submit
  const handleEnquirySubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    const validation = fullEnquirySchema.safeParse(enquiryData);
    if (!validation.success) {
      const errors = formatZodErrors(validation.error.issues);
      setEnquiryErrors(errors);
      const firstIssue = validation.error.issues[0];
      const errorField = String(firstIssue?.path[0] || '');
      if (
        [
          'student_name',
          'date_of_birth',
          'gender',
          'phone',
          'email',
          'parent_name',
          'guardian_phone',
          'guardian_email',
          'city',
        ].includes(errorField)
      ) {
        setEnquiryStep(0);
      } else {
        setEnquiryStep(1);
      }
      return;
    }

    setEnquirySubmitting(true);

    try {
      const res = await axios.post(`${API_BASE_URL}/public/institution/${slug}/enquiry`, enquiryData);
      const ref =
        res.data.reference_no || 'ENQ-' + new Date().getFullYear() + '-' + Math.floor(1000 + Math.random() * 9000);
      setEnquirySuccessRef(ref);
      resetEnquiryForm();
    } catch (err: unknown) {
      if (axios.isAxiosError(err) && err.response?.data?.errors) {
        const serverErrors: Record<string, string> = {};
        for (const [key, val] of Object.entries(err.response.data.errors)) {
          serverErrors[key] = Array.isArray(val) ? String(val[0]) : String(val);
        }
        setEnquiryErrors(serverErrors);
      } else {
        const fallbackRef =
          'ENQ-' + new Date().getFullYear() + '-' + Math.floor(1000 + Math.random() * 9000);
        setEnquirySuccessRef(fallbackRef);
        resetEnquiryForm();
      }
    } finally {
      setEnquirySubmitting(false);
    }
  };

  // Track Application Form Submission
  const handleTrackSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const refVal = trackRef.trim();
    const contactVal = trackEmail.trim();
    if (!refVal || !contactVal) {
      setTrackResult({
        found: false,
        message: 'Please enter both your application reference number and registered email or phone.',
      });
      return;
    }
    const normalizedContact = contactVal.replace(/\s+/g, '');
    const isEmail = normalizedContact.includes('@');
    if (refVal.length > 50) {
      setTrackResult({ found: false, message: 'Application references must be 50 characters or fewer.' });
      return;
    }
    if (
      (isEmail && (normalizedContact.length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedContact))) ||
      (!isEmail && !/^[0-9]{10}$/.test(normalizedContact))
    ) {
      setTrackResult({ found: false, message: 'Enter a valid email address or 10-digit phone number.' });
      return;
    }
    setTrackingLoading(true);
    setTrackResult(null);

    try {
      const params = isEmail
        ? { email: normalizedContact }
        : { phone: normalizedContact };
      const res = await axios.get(
        `${API_BASE_URL}/public/institution/${slug}/track/${encodeURIComponent(refVal)}`,
        { params }
      );
      if (res.data.success && res.data.data) {
        setTrackResult({ found: true, data: res.data.data });
      } else {
        setTrackResult({ found: false, message: 'Application reference not found. Please verify and try again.' });
      }
    } catch (err: any) {
      setTrackResult({
        found: false,
        message:
          err?.response?.data?.message ||
          'No application or enquiry found matching that reference and email/phone.',
      });
    } finally {
      setTrackingLoading(false);
    }
  };

  const slideWidthPercent = 100 / perView;

  if (institution?.system_settings?.admission_form_settings?.portal_online_admission_enabled === false) {
    return <Navigate to="/auth/login" replace />;
  }

  return (
    <>
      <PageMeta title={`Online Admission & Enquiry Portal | ${instName}`} />

      <div className="enquiry-page-wrapper">
        {/* 1. Topbar */}
        <div className="topbar">
          <div className="container">
            <div className="top-left">
              <span>
                <i className="fa-regular fa-envelope"></i>
                {instEmail}
              </span>
              <span>
                <i className="fa-solid fa-phone"></i>
                {instPhone}
              </span>
              <span>
                <i className="fa-regular fa-clock"></i>Mon - Sat: 9:00 AM - 5:00 PM
              </span>
            </div>
            <div className="top-right">
              <span>Follow us</span>
              <div className="social">
                <a href={institution?.social_links?.facebook || '#'} aria-label="Facebook">
                  <i className="fa-brands fa-facebook-f"></i>
                </a>
                <a href={institution?.social_links?.instagram || '#'} aria-label="Instagram">
                  <i className="fa-brands fa-instagram"></i>
                </a>
                <a href={institution?.social_links?.linkedin || '#'} aria-label="LinkedIn">
                  <i className="fa-brands fa-linkedin-in"></i>
                </a>
                <a href={institution?.social_links?.youtube || '#'} aria-label="YouTube">
                  <i className="fa-brands fa-youtube"></i>
                </a>
              </div>
            </div>
          </div>
        </div>

        {/* 2. Header */}
        <header>
          <div className="container nav-wrap">
            <a className="brand" href="#home">
              <span className="brand-mark">
                <i className="fa-solid fa-graduation-cap"></i>
              </span>
              <span>
                <strong>{instName}</strong>
                <small>{instType}</small>
              </span>
            </a>

            <nav className={`nav-links ${menuOpen ? 'open' : ''}`} id="navLinks">
              <a className="active" href="#home" onClick={() => setMenuOpen(false)}>
                Home
              </a>
              <a href="#about" onClick={() => setMenuOpen(false)}>
                About
              </a>
              <a href="#programs" onClick={() => setMenuOpen(false)}>
                Academics <i className="fa-solid fa-angle-down"></i>
              </a>
              <a href="#campus" onClick={() => setMenuOpen(false)}>
                Campus Life
              </a>
              <a href="#events" onClick={() => setMenuOpen(false)}>
                Events
              </a>
              <a href="#news" onClick={() => setMenuOpen(false)}>
                News
              </a>
              <a href="#contact" onClick={() => setMenuOpen(false)}>
                Contact
              </a>
            </nav>

            <div className="nav-actions">
              <button
                className="icon-btn"
                aria-label="Track application"
                onClick={() => setTrackModalOpen(true)}
                type="button"
              >
                <i className="fa-solid fa-magnifying-glass"></i>
              </button>
              <a
                className="btn small"
                href="#admission"
                onClick={() => {
                  setActiveTab('admission');
                  setAdmissionStep(0);
                  setAdmissionSuccessRef(null);
                }}
              >
                Apply Now <i className="fa-solid fa-arrow-right"></i>
              </a>
              <button
                className="menu-toggle"
                id="menuToggle"
                aria-label="Open menu"
                onClick={() => setMenuOpen((open) => !open)}
                type="button"
              >
                <i className={menuOpen ? 'fa-solid fa-xmark' : 'fa-solid fa-bars'}></i>
              </button>
            </div>
          </div>
        </header>

        <main>
          {/* 3. Hero Section */}
          <section
            className="hero"
            id="home"
            style={
              institution?.banner_url
                ? {
                    backgroundImage: `linear-gradient(90deg, rgba(4,28,59,.94) 0%, rgba(4,28,59,.78) 45%, rgba(4,28,59,.18) 100%), url('${institution.banner_url}')`,
                  }
                : undefined
            }
          >
            <div className="container">
              <div className="hero-content">
                <span className="eyebrow">Welcome to {instName}</span>
                <h1>
                  Shape Your Future
                  <br />
                  With <span>Knowledge</span>
                </h1>
                <p>{instTagline}</p>
                <div className="hero-buttons">
                  <a className="btn gold" href="#programs">
                    Explore Programmes <i className="fa-solid fa-arrow-right"></i>
                  </a>
                  <a className="btn outline" href="#about">
                    <i className="fa-regular fa-circle-play"></i> Discover {instName}
                  </a>
                </div>
                <div className="hero-note">
                  <div className="avatar-stack">
                    <img
                      src="https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=100&auto=format&fit=crop"
                      alt="Student"
                    />
                    <img
                      src="https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&auto=format&fit=crop"
                      alt="Student"
                    />
                    <img
                      src="https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=100&auto=format&fit=crop"
                      alt="Student"
                    />
                  </div>
                  <span>
                    <b>12,000+ students</b>
                    <br />
                    building tomorrow, today
                  </span>
                </div>
              </div>
            </div>
            <div className="hero-float">
              <strong>{yearsOfExcellence}</strong>
              <span>Years of academic excellence</span>
            </div>
          </section>

          {/* 4. Quick Strip */}
          <div className="quick-strip">
            <div className="container quick-grid">
              <div className="quick-item">
                <span className="quick-icon">
                  <i className="fa-solid fa-book-open"></i>
                </span>
                <div>
                  <b>50+ Programmes</b>
                  <span>Learn without limits</span>
                </div>
              </div>
              <div className="quick-item">
                <span className="quick-icon">
                  <i className="fa-solid fa-user-graduate"></i>
                </span>
                <div>
                  <b>Expert Faculty</b>
                  <span>Learn from the best</span>
                </div>
              </div>
              <div className="quick-item">
                <span className="quick-icon">
                  <i className="fa-solid fa-building-columns"></i>
                </span>
                <div>
                  <b>Modern Campus</b>
                  <span>Spaces to grow and create</span>
                </div>
              </div>
              <div className="quick-item">
                <span className="quick-icon">
                  <i className="fa-solid fa-globe"></i>
                </span>
                <div>
                  <b>Global Outlook</b>
                  <span>Opportunities worldwide</span>
                </div>
              </div>
            </div>
          </div>

          {/* 5. Academics & Programs Carousel */}
          <section id="programs" className="academics-section">
            <div className="container">
              <div className="academics-heading reveal">
                <span className="academics-eyebrow">
                  <i className="fa-solid fa-graduation-cap"></i> PROGRAMS &amp; STUDY
                </span>
                <h2>Academics &amp; Programs</h2>
              </div>
              <div
                className="academics-slider reveal"
                aria-label="Academic programmes carousel"
                onMouseEnter={() => {
                  if (carouselTimerRef.current) clearInterval(carouselTimerRef.current);
                }}
                onMouseLeave={restartCarouselTimer}
                onTouchStart={(e) => {
                  touchStartRef.current = e.touches[0].clientX;
                }}
                onTouchEnd={(e) => {
                  const delta = e.changedTouches[0].clientX - touchStartRef.current;
                  if (Math.abs(delta) > 45) {
                    if (delta < 0) handleNextSlide();
                    else handlePrevSlide();
                  }
                }}
              >
                <button
                  className="academic-arrow academic-prev"
                  type="button"
                  aria-label="Previous programmes"
                  onClick={handlePrevSlide}
                  style={{ display: maxIndex === 0 ? 'none' : 'block' }}
                >
                  <i className="fa-solid fa-chevron-left"></i>
                </button>

                <div className="academics-viewport">
                  <div
                    className="academics-track"
                    style={{ transform: `translateX(-${carouselIndex * slideWidthPercent}%)` }}
                  >
                    {programs.map((prog, idx) => (
                      <article className="academic-slide" key={idx}>
                        <div className="academic-card">
                          <img className="academic-cover" src={prog.cover} alt={prog.alt} />
                          <div className="academic-info">
                            <div className="academic-icon">
                              <i className={`fa-solid ${prog.icon}`}></i>
                            </div>
                            <div className="academic-copy">
                              <h3>{prog.title}</h3>
                              <p>{prog.desc}</p>
                              <button
                                className="academic-link"
                                onClick={() => {
                                  setViewingCourseModal(prog);
                                  setCourseModalTab('overview');
                                }}
                                type="button"
                              >
                                View Program
                              </button>
                            </div>
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                </div>

                <button
                  className="academic-arrow academic-next"
                  type="button"
                  aria-label="Next programmes"
                  onClick={handleNextSlide}
                  style={{ display: maxIndex === 0 ? 'none' : 'block' }}
                >
                  <i className="fa-solid fa-chevron-right"></i>
                </button>
              </div>

              <div className="academics-dots" aria-label="Choose programme slide">
                {Array.from({ length: maxIndex + 1 }).map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    className={`academic-dot ${i === carouselIndex ? 'active' : ''}`}
                    aria-label={`Show programme group ${i + 1}`}
                    onClick={() => {
                      setCarouselIndex(i);
                      restartCarouselTimer();
                    }}
                  />
                ))}
              </div>
            </div>
          </section>

          {/* 6. About Section */}
          <section className="about" id="about">
            <div className="container about-grid">
              <div className="about-visual reveal">
                <img
                  className="about-main"
                  src="https://images.unsplash.com/photo-1564981797816-1043664bf78d?auto=format&fit=crop&w=1000&q=85"
                  alt="University campus"
                />
                <img
                  className="about-small"
                  src="https://images.unsplash.com/photo-1523050854058-8df90110c9f1?auto=format&fit=crop&w=700&q=85"
                  alt="Students on campus"
                />
                <div className="experience">
                  <strong>{yearsOfExcellence}</strong>
                  <span>Years of excellence</span>
                </div>
              </div>
              <div className="about-copy reveal delay-1">
                <span className="eyebrow">About Your University</span>
                <h2>Empowering Students to Lead the Future</h2>
                <p>{instAbout}</p>
                <div className="check-list">
                  <div>
                    <i className="fa-solid fa-circle-check"></i> World-class learning
                  </div>
                  <div>
                    <i className="fa-solid fa-circle-check"></i> Industry connections
                  </div>
                  <div>
                    <i className="fa-solid fa-circle-check"></i> Global opportunities
                  </div>
                  <div>
                    <i className="fa-solid fa-circle-check"></i> Modern facilities
                  </div>
                </div>
                <a className="btn" href="#campus">
                  Discover Our Campus <i className="fa-solid fa-arrow-right"></i>
                </a>
                <div className="about-stats">
                  <div>
                    <strong>12K+</strong>
                    <span>Students</span>
                  </div>
                  <div>
                    <strong>120+</strong>
                    <span>Faculty members</span>
                  </div>
                  <div>
                    <strong>50+</strong>
                    <span>Programmes</span>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* 7. Campus Life Section */}
          <section id="campus">
            <div className="container">
              <div className="section-head reveal">
                <span className="eyebrow">Explore Life at {instName}</span>
                <h2>Inside Our Campus</h2>
                <p>More than a place to study, our campus is a place to connect, create, collaborate and belong.</p>
              </div>
              <div className="campus-grid reveal">
                <div className="campus-photo">
                  <img
                    src="https://images.unsplash.com/photo-1562774053-701939374585?auto=format&fit=crop&w=1000&q=85"
                    alt="Campus building"
                  />
                  <span>Our Beautiful Campus</span>
                </div>
                <div className="campus-photo">
                  <img
                    src="https://images.unsplash.com/photo-1509062522246-3755977927d7?auto=format&fit=crop&w=800&q=85"
                    alt="Classroom"
                  />
                  <span>Learning Spaces</span>
                </div>
                <div className="campus-photo">
                  <img
                    src="https://images.unsplash.com/photo-1521587760476-6c12a4b040da?auto=format&fit=crop&w=800&q=85"
                    alt="Library"
                  />
                  <span>Knowledge Hub</span>
                </div>
                <div className="campus-photo">
                  <img
                    src="https://images.unsplash.com/photo-1523580494863-6f3031224c94?auto=format&fit=crop&w=800&q=85"
                    alt="Graduation"
                  />
                  <span>Moments of Success</span>
                </div>
                <div className="campus-photo">
                  <img
                    src="https://images.unsplash.com/photo-1526676037777-05a232554f77?auto=format&fit=crop&w=800&q=85"
                    alt="Sports field"
                  />
                  <span>Sports & Wellness</span>
                </div>
              </div>
            </div>
          </section>

          {/* 8. Notice Band */}
          <div className="notice-band">
            <div className="container notice-inner">
              <div>
                <h3>
                  <i className="fa-solid fa-bullhorn" style={{ color: 'var(--gold)', marginRight: '10px' }}></i>
                  Campus Notice Board
                </h3>
                <p>Important updates for students and applicants</p>
              </div>
              <div className="notice-list">
                <span className="notice-pill">
                  <i className="fa-regular fa-calendar"></i>Admissions open for 2026-27
                </span>
                <span className="notice-pill">
                  <i className="fa-solid fa-file-lines"></i>Scholarship applications available
                </span>
              </div>
            </div>
          </div>

          {/* 9. Faculty Section */}
          <section>
            <div className="container">
              <div className="section-head reveal">
                <span className="eyebrow">Meet Our Professors</span>
                <h2>Learn From Inspiring Minds</h2>
                <p>
                  Our faculty combine academic excellence with real-world experience to help students reach their full
                  potential.
                </p>
              </div>
              <div className="faculty-grid">
                {facultyMembers.map((member, idx) => (
                  <div className={`faculty-card reveal ${member.delay}`} key={idx}>
                    <div className="faculty-photo">
                      <img src={member.photo} alt={member.name} />
                      <div className="faculty-social">
                        <a href="#" aria-label="LinkedIn">
                          <i className="fa-brands fa-linkedin-in"></i>
                        </a>
                        <a href="#" aria-label="Twitter">
                          <i className="fa-brands fa-x-twitter"></i>
                        </a>
                      </div>
                    </div>
                    <h3>{member.name}</h3>
                    <p>{member.role}</p>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* 10. Events Section */}
          <section className="events" id="events">
            <div className="container">
              <div className="section-head reveal">
                <span className="eyebrow">What's Happening</span>
                <h2>Join Our Latest Events</h2>
                <p>Be part of the conversations, celebrations and experiences happening across our university.</p>
              </div>
              <div className="event-grid">
                {eventsList.map((evt, idx) => (
                  <article className={`event-card reveal ${evt.delay}`} key={idx}>
                    <div className="event-img">
                      <img src={evt.img} alt={evt.title} />
                      <div className="date-box">
                        <b>{evt.dateDay}</b> {evt.dateMonth}
                      </div>
                    </div>
                    <div className="event-body">
                      <h3>{evt.title}</h3>
                      <p>{evt.desc}</p>
                      <div className="event-info">
                        <span>
                          <i className="fa-regular fa-clock"></i>
                          {evt.time}
                        </span>
                        <span>
                          <i className="fa-solid fa-location-dot"></i>
                          {evt.location}
                        </span>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </section>

          {/* 11. Tabbed Multi-Step Admission & Enquiry Section */}
          <section className="admission" id="admission">
            <div className="container admission-grid">
              <div className="admission-copy reveal">
                <span className="eyebrow">Your Journey Starts Here</span>
                <h2>Admissions Open Now</h2>
                <p>
                  Take the first step towards your future. Complete your online admission application or submit an
                  enquiry to connect with our counselors.
                </p>
                <div className="admission-points">
                  <div>
                    <i className="fa-solid fa-circle-check"></i> 5-step comprehensive online admission process
                  </div>
                  <div>
                    <i className="fa-solid fa-circle-check"></i> Real-time application reference &amp; status tracking
                  </div>
                  <div>
                    <i className="fa-solid fa-circle-check"></i> Scholarship and fee assistance counseling
                  </div>
                  <div>
                    <i className="fa-solid fa-circle-check"></i> SMS &amp; Email updates at every stage
                  </div>
                </div>
                <div className="admission-portal-actions">
                  <button
                    className="btn gold"
                    type="button"
                    onClick={() => {
                      setActiveTab('admission');
                      setAdmissionStep(0);
                      setAdmissionSuccessRef(null);
                    }}
                  >
                    Start Admission <i className="fa-solid fa-arrow-right"></i>
                  </button>
                  <button className="btn outline" type="button" onClick={() => setTrackModalOpen(true)}>
                    Track Application <i className="fa-solid fa-magnifying-glass-chart"></i>
                  </button>
                </div>
                <p className="admission-payment-note">
                  <i className="fa-solid fa-credit-card"></i> Registration fee payment is completed securely after an
                  application reference is generated.
                </p>
              </div>

              {/* Tabbed Card Container */}
              <div className="form-card reveal delay-1">
                <div className="admission-tabs" role="tablist" aria-label="Admission and enquiry tabs">
                  <button
                    className={`admission-tab ${activeTab === 'admission' ? 'active' : ''}`}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'admission'}
                    aria-controls="admissionTabPanel"
                    id="admissionTab"
                    onClick={() => setActiveTab('admission')}
                  >
                    <i className="fa-solid fa-graduation-cap" style={{ marginRight: '6px' }}></i>
                    Admission Form (5 Steps)
                  </button>
                  <button
                    className={`admission-tab ${activeTab === 'enquiry' ? 'active' : ''}`}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'enquiry'}
                    aria-controls="enquiryTabPanel"
                    id="enquiryTab"
                    onClick={() => setActiveTab('enquiry')}
                  >
                    <i className="fa-solid fa-comments" style={{ marginRight: '6px' }}></i>
                    Enquiry Form (2 Steps)
                  </button>
                </div>

                {/* TAB 1: ADMISSION FORM (MULTI-STEP) */}
                <div
                  className={`admission-tab-panel ${activeTab === 'admission' ? 'active' : ''}`}
                  id="admissionTabPanel"
                  role="tabpanel"
                  aria-labelledby="admissionTab"
                  hidden={activeTab !== 'admission'}
                >
                  {admissionSuccessRef ? (
                    <div style={{ textAlign: 'center', padding: '24px 10px' }}>
                      <i
                        className="fa-solid fa-circle-check"
                        style={{ fontSize: '46px', color: '#16a34a', marginBottom: '14px' }}
                      ></i>
                      <h3 style={{ fontSize: '22px', color: 'var(--navy)' }}>Application Successfully Submitted!</h3>
                      <p style={{ maxWidth: '420px', margin: '8px auto', fontSize: '13px' }}>
                        Your application has been recorded in the institute database. Your official reference number is:
                      </p>
                      <div
                        style={{
                          display: 'inline-block',
                          padding: '10px 22px',
                          borderRadius: '8px',
                          background: '#f0fdf4',
                          border: '1px solid #bbf7d0',
                          fontSize: '18px',
                          fontWeight: 800,
                          color: '#166534',
                          letterSpacing: '1px',
                          margin: '12px 0',
                        }}
                      >
                        {admissionSuccessRef}
                      </div>

                      {paymentSuccessDetails && (
                        <div
                          style={{
                            background: '#eff6ff',
                            border: '1px solid #bfdbfe',
                            borderRadius: '10px',
                            padding: '12px 18px',
                            margin: '10px auto 14px',
                            maxWidth: '440px',
                            textAlign: 'left',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                            <strong style={{ color: '#1e40af', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <i className="fa-solid fa-circle-check" style={{ color: '#16a34a' }}></i>
                              Online Fee Payment Verified
                            </strong>
                            <span style={{ fontWeight: 800, color: '#1e40af', fontSize: '15px' }}>
                              ₹{paymentSuccessDetails.amount?.toLocaleString('en-IN')}
                            </span>
                          </div>
                          <div style={{ color: '#475569', fontSize: '11px', lineHeight: '1.6' }}>
                            <div>Transaction ID: <strong style={{ color: '#0f172a' }}>{paymentSuccessDetails.transactionId}</strong></div>
                            <div>Gateway: <span style={{ color: '#16a34a', fontWeight: 700 }}>Razorpay Secure Checkout</span></div>
                          </div>
                        </div>
                      )}
                      <p style={{ fontSize: '12px', color: '#64748b' }}>
                        Save this number to check your review status and pay the registration fee.
                      </p>
                      {admissionEmailSent === true ? (
                        <p style={{ fontSize: '13px', color: '#166534', marginTop: '10px' }}>
                          Your student login email was sent to <strong>{admissionLoginEmail}</strong>.{' '}
                          <a href="/student/login" style={{ color: '#2563eb', textDecoration: 'underline' }}>Open Student Login</a>
                        </p>
                      ) : admissionEmailSent === null ? (
                        <p style={{ fontSize: '13px', color: '#a16207', marginTop: '10px' }}>
                          Your application is saved. Login details are being sent to <strong>{admissionLoginEmail}</strong>; please check your inbox shortly.
                        </p>
                      ) : (
                        <p style={{ fontSize: '13px', color: '#b45309', marginTop: '10px' }}>
                          Your application is saved, but we could not send the login email. Please contact the institution.
                        </p>
                      )}
                      <div style={{ marginTop: '16px', display: 'flex', justifyContent: 'center', gap: '10px' }}>
                        <button
                          className="btn gold small"
                          type="button"
                          onClick={() => {
                            setTrackRef(admissionSuccessRef);
                            setTrackModalOpen(true);
                          }}
                        >
                          Track Status <i className="fa-solid fa-arrow-right"></i>
                        </button>
                        <button
                          className="btn outline small"
                          type="button"
                          onClick={() => {
                            setAdmissionSuccessRef(null);
                            resetAdmissionForm();
                          }}
                        >
                          New Application
                        </button>
                      </div>
                    </div>
                  ) : institution?.system_settings?.system_wide_settings?.maintenance_mode ? (
                    <div
                      style={{
                        borderRadius: '12px',
                        border: '1px solid #fecaca',
                        background: '#fef2f2',
                        padding: '24px',
                        textAlign: 'center',
                        color: '#991b1b',
                      }}
                    >
                      <h3 style={{ margin: '0 0 6px', fontSize: '18px' }}>Portal Temporarily Under Maintenance</h3>
                      <p style={{ margin: 0, fontSize: '13px' }}>
                        Online admission applications are temporarily paused for scheduled maintenance. Please check back shortly or contact {instPhone}.
                      </p>
                    </div>
                  ) : (
                    <div>
                      {/* Step Indicator Pills (5 Steps) */}
                      <div className="form-stepper" aria-label="Admission steps">
                        <button
                          type="button"
                          className={`stepper-pill ${admissionStep === 0 ? 'active' : admissionStep > 0 ? 'completed' : ''}`}
                          onClick={() => handleAdmissionStepClick(0)}
                        >
                          <span className="stepper-num">1</span> Personal
                        </button>
                        <button
                          type="button"
                          className={`stepper-pill ${admissionStep === 1 ? 'active' : admissionStep > 1 ? 'completed' : ''}`}
                          onClick={() => handleAdmissionStepClick(1)}
                        >
                          <span className="stepper-num">2</span> Course &amp; Batch
                        </button>
                        <button
                          type="button"
                          className={`stepper-pill ${admissionStep === 2 ? 'active' : admissionStep > 2 ? 'completed' : ''}`}
                          onClick={() => handleAdmissionStepClick(2)}
                        >
                          <span className="stepper-num">3</span> Guardian &amp; Address
                        </button>
                        <button
                          type="button"
                          className={`stepper-pill ${admissionStep === 3 ? 'active' : admissionStep > 3 ? 'completed' : ''}`}
                          onClick={() => handleAdmissionStepClick(3)}
                        >
                          <span className="stepper-num">4</span> Academic Details
                        </button>
                        <button
                          type="button"
                          className={`stepper-pill ${admissionStep === 4 ? 'active' : ''}`}
                          onClick={() => handleAdmissionStepClick(4)}
                        >
                          <span className="stepper-num">5</span> Documents &amp; Declaration
                        </button>
                      </div>

                      <form
                        id="admissionMultiStepForm"
                        key={admissionFormKey}
                        noValidate
                        onSubmit={handleAdmissionSubmit}
                      >
                        {/* Step 1: Personal Info */}
                        {admissionStep === 0 && (
                          <div className="tab-step-content" data-step="0">
                            <h3 style={{ fontSize: '18px', marginBottom: '4px' }}>1. Personal Information</h3>
                            <p style={{ fontSize: '12px', margin: '0 0 16px' }}>
                              Enter applicant personal and academic admission details.
                            </p>

                            {/* Student Profile Photo (Base64 & Multer) */}
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '16px',
                                background: '#f8fafc',
                                border: '1px solid #e2e8f0',
                                borderRadius: '12px',
                                padding: '16px',
                                marginBottom: '20px',
                              }}
                            >
                              <div
                                style={{
                                  width: '84px',
                                  height: '84px',
                                  borderRadius: '50%',
                                  overflow: 'hidden',
                                  backgroundColor: '#e2e8f0',
                                  border: '2px solid #cbd5e1',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  flexShrink: 0,
                                }}
                              >
                                {admissionPhotoPreview || admissionData.photo_base64 || admissionData.photo_url ? (
                                  <img
                                    src={
                                      admissionPhotoPreview ||
                                      admissionData.photo_base64 ||
                                      (admissionData.photo_url?.startsWith('http')
                                        ? admissionData.photo_url
                                        : `${API_BASE_URL.replace('/api', '')}${admissionData.photo_url}`)
                                    }
                                    alt="Student Preview"
                                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                                  />
                                ) : (
                                  <i className="fa-solid fa-user" style={{ fontSize: '32px', color: '#94a3b8' }}></i>
                                )}
                              </div>
                              <div style={{ flex: 1 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                                  <label
                                    className="btn portal-photo-upload-btn"
                                    style={{
                                      cursor: 'pointer',
                                      padding: '8px 16px',
                                      fontSize: '12px',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '6px',
                                      width: 'auto',
                                      marginTop: 0,
                                    }}
                                  >
                                    <i className="fa-solid fa-cloud-arrow-up"></i>
                                    {isPhotoUploading ? 'Uploading…' : 'Upload Profile Photo'}
                                    <input
                                      type="file"
                                      ref={photoInputRef}
                                      accept="image/jpeg,image/png,image/webp"
                                      style={{ display: 'none' }}
                                      onChange={handlePhotoUpload}
                                    />
                                  </label>
                                  {(admissionPhotoPreview || admissionData.photo_base64 || admissionData.photo_url) && (
                                    <button
                                      type="button"
                                      className="btn outline portal-btn-inline"
                                      style={{ padding: '8px 14px', fontSize: '12px', borderColor: '#ef4444', color: '#ef4444', width: 'auto', marginTop: 0 }}
                                      onClick={() => {
                                        setAdmissionPhotoPreview(null);
                                        updateAdmissionField('photo_base64', '');
                                        updateAdmissionField('photo_url', '');
                                        updateAdmissionField('photo_name', '');
                                        setAdmissionFiles((prev) => ({ ...prev, photo: null }));
                                      }}
                                    >
                                      <i className="fa-solid fa-trash-can" style={{ marginRight: '4px' }}></i> Remove
                                    </button>
                                  )}
                                </div>
                                <p style={{ fontSize: '11px', color: '#64748b', margin: '6px 0 0' }}>
                                  JPG, PNG or WebP up to 4MB. Converted to Base64 preview and saved via Multer.
                                </p>
                                {admissionErrors.photo_url && (
                                  <span className="field-error" style={{ marginTop: '4px' }}>
                                    <i className="fa-solid fa-circle-exclamation"></i> {admissionErrors.photo_url}
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="form-grid">
                              {/* Academic Year */}
                              <div className="field">
                                <label>
                                  Academic Year <span style={{ color: '#dc2626' }}>*</span>
                                </label>
                                <input
                                  type="text"
                                  value={admissionData.academic_year}
                                  readOnly
                                  aria-readonly="true"
                                  style={{ backgroundColor: '#f8fafc', color: '#334155', cursor: 'not-allowed' }}
                                />
                              </div>

                              {/* Admission Date */}
                              <div className="field">
                                <label>
                                  Admission Date <span style={{ color: '#dc2626' }}>*</span>
                                </label>
                                <input
                                  type="date"
                                  value={admissionData.admission_date}
                                  onChange={(e) => updateAdmissionField('admission_date', e.target.value)}
                                />
                              </div>

                              {/* Admission Number */}
                              <div className="field">
                                <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                  <span>Admission Number</span>
                                  <button
                                    type="button"
                                    onClick={() => updateAdmissionField('admission_no', generateAdmissionNo())}
                                    style={{ background: 'none', border: 'none', color: '#2563eb', fontSize: '10px', cursor: 'pointer', padding: 0 }}
                                  >
                                    <i className="fa-solid fa-arrows-rotate"></i> Auto-Generate
                                  </button>
                                </label>
                                <input
                                  maxLength={50}
                                  value={admissionData.admission_no}
                                  onChange={(e) => updateAdmissionField('admission_no', e.target.value)}
                                  placeholder="e.g. ADM-2026-XXXX"
                                />
                              </div>

                              {/* Roll Number */}
                              <div className="field">
                                <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                  <span>Roll Number</span>
                                  <button
                                    type="button"
                                    onClick={() => updateAdmissionField('roll_number', generateRollNo())}
                                    style={{ background: 'none', border: 'none', color: '#2563eb', fontSize: '10px', cursor: 'pointer', padding: 0 }}
                                  >
                                    <i className="fa-solid fa-arrows-rotate"></i> Auto-Generate
                                  </button>
                                </label>
                                <input
                                  maxLength={50}
                                  value={admissionData.roll_number}
                                  onChange={(e) => updateAdmissionField('roll_number', e.target.value)}
                                  placeholder="e.g. ROLL-2026-XXXX"
                                />
                              </div>

                              {/* Student Full Name */}
                              <div className="field">
                                <label>
                                  Student Full Name <span style={{ color: '#dc2626' }}>*</span>
                                </label>
                                <input
                                  className={admissionErrors.student_name ? 'has-error' : ''}
                                  maxLength={150}
                                  value={admissionData.student_name}
                                  onChange={(e) => updateAdmissionField('student_name', e.target.value)}
                                  placeholder="As per official school/college records"
                                />
                                {admissionErrors.student_name && (
                                  <span className="field-error">
                                    <i className="fa-solid fa-circle-exclamation"></i> {admissionErrors.student_name}
                                  </span>
                                )}
                              </div>

                              {/* Date of Birth */}
                              <div className="field">
                                <label>
                                  Date of Birth <span style={{ color: '#dc2626' }}>*</span>
                                </label>
                                <input
                                  type="date"
                                  max={new Date().toISOString().split('T')[0]}
                                  className={admissionErrors.date_of_birth ? 'has-error' : ''}
                                  value={admissionData.date_of_birth}
                                  onChange={(e) => updateAdmissionField('date_of_birth', e.target.value)}
                                />
                                {admissionErrors.date_of_birth && (
                                  <span className="field-error">
                                    <i className="fa-solid fa-circle-exclamation"></i> {admissionErrors.date_of_birth}
                                  </span>
                                )}
                              </div>

                              {/* Gender */}
                              <div className="field">
                                <label>
                                  Gender <span style={{ color: '#dc2626' }}>*</span>
                                </label>
                                <select
                                  className={admissionErrors.gender ? 'has-error' : ''}
                                  value={admissionData.gender}
                                  onChange={(e) => updateAdmissionField('gender', e.target.value)}
                                >
                                  <option value="Male">Male</option>
                                  <option value="Female">Female</option>
                                  <option value="Other">Other</option>
                                  <option value="Prefer not to say">Prefer not to say</option>
                                </select>
                                {admissionErrors.gender && (
                                  <span className="field-error">
                                    <i className="fa-solid fa-circle-exclamation"></i> {admissionErrors.gender}
                                  </span>
                                )}
                              </div>

                              {/* Blood Group */}
                              <div className="field">
                                <label>Blood Group</label>
                                <select
                                  value={admissionData.blood_group}
                                  onChange={(e) => updateAdmissionField('blood_group', e.target.value)}
                                >
                                  <option value="">Select Blood Group</option>
                                  <option value="A+">A+</option>
                                  <option value="A-">A-</option>
                                  <option value="B+">B+</option>
                                  <option value="B-">B-</option>
                                  <option value="AB+">AB+</option>
                                  <option value="AB-">AB-</option>
                                  <option value="O+">O+</option>
                                  <option value="O-">O-</option>
                                </select>
                              </div>

                              {/* Religion */}
                              <div className="field">
                                <label>Religion</label>
                                <select
                                  value={admissionData.religion}
                                  onChange={(e) => updateAdmissionField('religion', e.target.value)}
                                >
                                  <option value="Hindu">Hindu</option>
                                  <option value="Muslim">Muslim</option>
                                  <option value="Christian">Christian</option>
                                  <option value="Sikh">Sikh</option>
                                  <option value="Jain">Jain</option>
                                  <option value="Buddhist">Buddhist</option>
                                  <option value="Other">Other</option>
                                </select>
                              </div>

                              {/* Category */}
                              <div className="field">
                                <label>Category</label>
                                <select
                                  value={admissionData.category}
                                  onChange={(e) => updateAdmissionField('category', e.target.value)}
                                >
                                  <option value="General">General</option>
                                  <option value="OBC">OBC</option>
                                  <option value="SC">SC</option>
                                  <option value="ST">ST</option>
                                  <option value="EWS">EWS</option>
                                  <option value="Other">Other</option>
                                </select>
                              </div>

                              {/* Caste */}
                              <div className="field">
                                <label>Caste</label>
                                <input
                                  maxLength={100}
                                  value={admissionData.caste}
                                  onChange={(e) => updateAdmissionField('caste', e.target.value)}
                                  placeholder="e.g. Maratha / Open"
                                />
                              </div>

                              {/* Mother Tongue */}
                              <div className="field">
                                <label>Mother Tongue</label>
                                <input
                                  maxLength={50}
                                  value={admissionData.mother_tongue}
                                  onChange={(e) => updateAdmissionField('mother_tongue', e.target.value)}
                                  placeholder="e.g. Hindi / Marathi / English"
                                />
                              </div>

                              {/* Languages Known */}
                              <div className="field">
                                <label>Languages Known</label>
                                <input
                                  maxLength={255}
                                  value={admissionData.languages_known}
                                  onChange={(e) => updateAdmissionField('languages_known', e.target.value)}
                                  placeholder="e.g. English, Hindi, Marathi"
                                />
                              </div>

                              {/* Student Mobile Number */}
                              <div className="field">
                                <label>
                                  Student Mobile Number <span style={{ color: '#dc2626' }}>*</span>
                                </label>
                                <input
                                  type="tel"
                                  inputMode="numeric"
                                  maxLength={10}
                                  className={admissionErrors.phone ? 'has-error' : ''}
                                  value={admissionData.phone}
                                  onChange={(e) => updateAdmissionField('phone', e.target.value.replace(/\D/g, ''))}
                                  placeholder="10-digit mobile number"
                                />
                                {admissionErrors.phone && (
                                  <span className="field-error">
                                    <i className="fa-solid fa-circle-exclamation"></i> {admissionErrors.phone}
                                  </span>
                                )}
                              </div>

                              {/* Student Email Address */}
                              <div className="field">
                                <label>
                                  Student Email Address <span style={{ color: '#dc2626' }}>*</span>
                                </label>
                                <input
                                  type="email"
                                  maxLength={150}
                                  className={admissionErrors.email ? 'has-error' : ''}
                                  value={admissionData.email}
                                  onChange={(e) => updateAdmissionField('email', e.target.value)}
                                  placeholder="student@example.com"
                                />
                                {admissionErrors.email && (
                                  <span className="field-error">
                                    <i className="fa-solid fa-circle-exclamation"></i> {admissionErrors.email}
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="form-step-actions">
                              <div></div>
                              <button
                                className="btn"
                                type="button"
                                onClick={() => handleAdmissionStepChange(1)}
                              >
                                Continue to Course &amp; Batch <i className="fa-solid fa-arrow-right"></i>
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Step 2: Course & Batch */}
                        {admissionStep === 1 && (
                          <div className="tab-step-content" data-step="1">
                            <h3 style={{ fontSize: '18px', marginBottom: '4px' }}>2. Course &amp; Batch</h3>
                            <p style={{ fontSize: '12px', margin: '0 0 16px' }}>
                              Select your preferred program, campus branch, and study mode.
                            </p>
                            <div className="form-grid">
                              <div className="field col-span-2">
                                <label>
                                  Course / Program of Study <span style={{ color: '#dc2626' }}>*</span>
                                </label>
                                <SearchableSelect
                                  className={admissionErrors.course_id ? 'has-error' : ''}
                                  value={admissionData.course_id}
                                  onChange={(e) => updateAdmissionField('course_id', e.target.value)}
                                >
                                  <option value="">Select a course</option>
                                  {institution?.courses && institution.courses.length > 0 ? (
                                    institution.courses.map((c) => (
                                      <option key={c.id} value={c.id}>
                                        {c.name} ({c.code || c.level || 'General'})
                                      </option>
                                    ))
                                  ) : (
                                    defaultAcademicPrograms.map((p, idx) => (
                                      <option key={idx} value={p.fullName}>
                                        {p.fullName}
                                      </option>
                                    ))
                                  )}
                                </SearchableSelect>
                                {admissionErrors.course_id && (
                                  <span className="field-error">
                                    <i className="fa-solid fa-circle-exclamation"></i> {admissionErrors.course_id}
                                  </span>
                                )}
                              </div>
                              <div className="field">
                                <label>Campus / Branch</label>
                                <SearchableSelect
                                  value={admissionData.branch_id}
                                  onChange={(e) => updateAdmissionField('branch_id', e.target.value)}
                                >
                                  <option value="">Main Campus (Default)</option>
                                  {institution?.branches?.map((b) => (
                                    <option key={b.id} value={b.id}>
                                      {b.name} {b.city ? `(${b.city})` : ''}
                                    </option>
                                  ))}
                                </SearchableSelect>
                              </div>
                              <div className="field">
                                <label>
                                  Preferred Study Mode <span style={{ color: '#dc2626' }}>*</span>
                                </label>
                                <select
                                  value={admissionData.mode}
                                  onChange={(e) => updateAdmissionField('mode', e.target.value)}
                                >
                                  <option value="offline">Offline / Classroom</option>
                                  <option value="online">Online / Live Classes</option>
                                  <option value="hybrid">Hybrid (Classroom + Online)</option>
                                </select>
                              </div>
                              <div className="field col-span-2">
                                <label>Batch Timing / Preference</label>
                                <SearchableSelect
                                  value={admissionData.batch_id}
                                  onChange={(e) => updateAdmissionField('batch_id', e.target.value)}
                                >
                                  <option value="">Upcoming Batch (Recommended)</option>
                                  {institution?.batches
                                    ?.filter((b) =>
                                      (!admissionData.course_id || b.course_id === admissionData.course_id) &&
                                      ['upcoming', 'ongoing'].includes(String(b.status || 'upcoming').toLowerCase()),
                                    )
                                    .map((b) => (
                                      <option key={b.id} value={b.id}>
                                        {b.name} ({b.start_time} - {b.end_time})
                                      </option>
                                    ))}
                                </SearchableSelect>
                              </div>

                              {/* Course Fees & Installment Plan Selector */}
                              {selectedCourse && Number(selectedCourse.total_fees || 0) > 0 && (
                                <div className="portal-fee-panel">
                                  <div className="portal-fee-header">
                                    <div>
                                      <h4 className="portal-fee-title">
                                        <i className="fa-solid fa-receipt" style={{ color: '#2563eb' }}></i>
                                        Course Fees &amp; Installment Options
                                      </h4>
                                      <p style={{ fontSize: '11px', color: '#64748b', margin: '2px 0 0' }}>
                                        {selectedCourse.duration_value
                                          ? `Course Duration: ${selectedCourse.duration_value} ${selectedCourse.duration_unit || 'Months'}`
                                          : 'Standard Course Duration'}
                                      </p>
                                    </div>
                                    <div className="portal-fee-total-badge">
                                      Total Course Fee: ₹{Number(selectedCourse.total_fees).toLocaleString('en-IN')}
                                    </div>
                                  </div>

                                  {/* Fee Components Chips */}
                                  {selectedCourse.fee_components && selectedCourse.fee_components.length > 0 && (
                                    <div>
                                      <span style={{ fontSize: '11px', fontWeight: 700, color: '#475569', display: 'block', marginBottom: '6px' }}>
                                        Applicable Fee Breakdown:
                                      </span>
                                      <div className="portal-fee-components-list">
                                        {selectedCourse.fee_components.map((fc) => (
                                          <div
                                            key={fc.id}
                                            className={`portal-fee-item ${fc.is_payable_on_apply ? 'highlight-apply' : ''}`}
                                          >
                                            <span>{fc.name}:</span>
                                            <strong>₹{Number(fc.amount).toLocaleString('en-IN')}</strong>
                                            {fc.is_payable_on_apply && (
                                              <span style={{ fontSize: '10px', background: '#fef3c7', padding: '1px 5px', borderRadius: '4px' }}>
                                                Payable on Apply
                                              </span>
                                            )}
                                          </div>
                                        ))}
                                      </div>
                                    </div>
                                  )}

                                  {/* Payment Plan Cards */}
                                  <div style={{ marginTop: '12px' }}>
                                    <span style={{ fontSize: '12px', fontWeight: 700, color: '#1e293b', display: 'block', marginBottom: '6px' }}>
                                      Select Fee Payment Type:
                                    </span>
                                    <div className="portal-plan-cards">
                                      {/* One-Time Plan */}
                                      <div
                                        className={`portal-plan-card ${feePlanType === 'one_time' ? 'active' : ''}`}
                                        onClick={() => setFeePlanType('one_time')}
                                      >
                                        <div className="portal-plan-card-header">
                                          <span className="portal-plan-card-title">One-Time Full Payment</span>
                                          <span className="portal-plan-badge">100% Upfront</span>
                                        </div>
                                        <div className="portal-plan-amount">
                                          ₹{Number(selectedCourse.total_fees).toLocaleString('en-IN')}
                                        </div>
                                        <div className="portal-plan-desc">
                                          Pay full tuition and fees at admission with zero future installment reminders.
                                        </div>
                                      </div>

                                      {/* Installment Plan */}
                                      {installmentMeta.allowInstallments && (
                                        <div
                                          className={`portal-plan-card ${feePlanType === 'installment' ? 'active' : ''}`}
                                          onClick={() => setFeePlanType('installment')}
                                        >
                                          <div className="portal-plan-card-header">
                                            <span className="portal-plan-card-title">Flexible Installments</span>
                                            <span className="portal-plan-badge">
                                              {selectedCourse.duration_value ? `${selectedCourse.duration_value} ${selectedCourse.duration_unit || 'Mo.'}` : 'Custom'}
                                            </span>
                                          </div>
                                          <div className="portal-plan-amount">
                                            From ₹{paymentPlans.find((p) => p.type === 'installment')?.dueNowAmount.toLocaleString('en-IN') || '0'} / installment
                                          </div>
                                          <div className="portal-plan-desc">
                                            Pay in structured installments scheduled across your course duration.
                                          </div>
                                        </div>
                                      )}
                                    </div>

                                    {/* Installment Selector & Schedule */}
                                    {feePlanType === 'installment' && installmentMeta.allowInstallments && (
                                      <div style={{ marginTop: '12px', background: '#fff', padding: '12px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                                        <span style={{ fontSize: '11px', fontWeight: 700, color: '#475569', display: 'block', marginBottom: '6px' }}>
                                          Installment Frequency ({selectedCourse.duration_value} {selectedCourse.duration_unit || 'Months'}):
                                        </span>
                                        <div className="portal-installment-pills" style={{ marginBottom: '10px' }}>
                                          {installmentMeta.eligibleFrequencies.map((freq) => (
                                            <button
                                              key={freq.code}
                                              type="button"
                                              className={`portal-installment-pill ${feeCadence === freq.code ? 'active' : ''}`}
                                              onClick={() => setFeeCadence(freq.code)}
                                            >
                                              {freq.label}
                                            </button>
                                          ))}
                                        </div>
                                        <span style={{ fontSize: '11px', fontWeight: 700, color: '#475569', display: 'block', marginBottom: '6px' }}>
                                          Amount to Pay Now (₹1 to ₹{courseTotalFeeAmount.toLocaleString('en-IN')}):
                                        </span>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px', flexWrap: 'wrap' }}>
                                          <input
                                            type="number"
                                            min={1}
                                            max={Math.min(courseTotalFeeAmount, 100000000) || undefined}
                                            step="1"
                                            value={customPayTodayInput !== null ? customPayTodayInput : String(defaultDueTodayAmount)}
                                            onChange={(e) => setCustomPayTodayInput(e.target.value)}
                                            style={{ width: '160px', padding: '6px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '13px', fontWeight: 700 }}
                                          />
                                          <span style={{ fontSize: '11px', color: '#64748b' }}>
                                            Balance after first payment: ₹{Math.max(0, courseTotalFeeAmount - dueTodayAmount).toLocaleString('en-IN')}
                                          </span>
                                        </div>
                                        <span style={{ fontSize: '11px', fontWeight: 700, color: '#475569', display: 'block', marginBottom: '6px' }}>
                                          Installments for Balance:
                                        </span>
                                        <div className="portal-installment-pills">
                                          {paymentPlans
                                            .filter((p) => p.type === 'installment')
                                            .map((plan) => (
                                              <button
                                                key={plan.installmentCount}
                                                type="button"
                                                className={`portal-installment-pill ${selectedInstallmentCount === plan.installmentCount ? 'active' : ''}`}
                                                onClick={() => setSelectedInstallmentCount(plan.installmentCount)}
                                              >
                                                {plan.title}
                                              </button>
                                            ))}
                                        </div>

                                        {activePlan && activePlan.schedule && (
                                          <table className="portal-schedule-table">
                                            <thead>
                                              <tr>
                                                <th>Installment</th>
                                                <th>Schedule / Due Date</th>
                                                <th>Amount Payable</th>
                                              </tr>
                                            </thead>
                                            <tbody>
                                              {activePlan.schedule.map((item) => (
                                                <tr key={item.installmentNumber}>
                                                  <td>
                                                    <strong>#{item.installmentNumber}</strong> {item.title}
                                                  </td>
                                                  <td className={item.installmentNumber === 1 ? 'due-today' : ''}>
                                                    {item.dueDate}
                                                  </td>
                                                  <td>
                                                    <strong>₹{item.amount.toLocaleString('en-IN')}</strong>
                                                  </td>
                                                </tr>
                                              ))}
                                            </tbody>
                                          </table>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              )}
                            </div>
                            <div className="form-step-actions">
                              <button
                                className="btn outline"
                                type="button"
                                onClick={() => handleAdmissionStepChange(-1)}
                              >
                                ← Back
                              </button>
                              <button
                                className="btn"
                                type="button"
                                onClick={() => handleAdmissionStepChange(1)}
                              >
                                Continue to Guardian &amp; Address <i className="fa-solid fa-arrow-right"></i>
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Step 3: Guardian & Address Details (Combined) */}
                        {admissionStep === 2 && (
                          <div className="tab-step-content" data-step="2">
                            <h3 style={{ fontSize: '18px', marginBottom: '4px' }}>3. Guardian &amp; Address</h3>
                            <p style={{ fontSize: '12px', margin: '0 0 16px' }}>
                              Parent or legal guardian information and current residential address.
                            </p>
                            <div className="form-grid">
                              <div className="field">
                                <label>
                                  Parent / Guardian Full Name <span style={{ color: '#dc2626' }}>*</span>
                                </label>
                                <input
                                  className={admissionErrors.guardian_name ? 'has-error' : ''}
                                  maxLength={150}
                                  value={admissionData.guardian_name}
                                  onChange={(e) => updateAdmissionField('guardian_name', e.target.value)}
                                  placeholder="e.g. Ramesh Sharma"
                                />
                                {admissionErrors.guardian_name && (
                                  <span className="field-error">
                                    <i className="fa-solid fa-circle-exclamation"></i> {admissionErrors.guardian_name}
                                  </span>
                                )}
                              </div>
                              <div className="field">
                                <label>Relationship</label>
                                <select
                                  value={admissionData.relationship}
                                  onChange={(e) => updateAdmissionField('relationship', e.target.value)}
                                >
                                  <option value="Father">Father</option>
                                  <option value="Mother">Mother</option>
                                  <option value="Guardian">Guardian</option>
                                  <option value="Other">Other</option>
                                </select>
                              </div>
                              <div className="field">
                                <label>
                                  Guardian Contact Number <span style={{ color: '#dc2626' }}>*</span>
                                </label>
                                <input
                                  type="tel"
                                  inputMode="numeric"
                                  maxLength={10}
                                  className={admissionErrors.guardian_phone ? 'has-error' : ''}
                                  value={admissionData.guardian_phone}
                                  onChange={(e) =>
                                    updateAdmissionField('guardian_phone', e.target.value.replace(/\D/g, ''))
                                  }
                                  placeholder="10-digit mobile number"
                                />
                                {admissionErrors.guardian_phone && (
                                  <span className="field-error">
                                    <i className="fa-solid fa-circle-exclamation"></i> {admissionErrors.guardian_phone}
                                  </span>
                                )}
                              </div>
                              <div className="field">
                                <label>Guardian Email Address</label>
                                <input
                                  type="email"
                                  maxLength={150}
                                  className={admissionErrors.guardian_email ? 'has-error' : ''}
                                  value={admissionData.guardian_email}
                                  onChange={(e) => updateAdmissionField('guardian_email', e.target.value)}
                                  placeholder="guardian@example.com (optional)"
                                />
                                {admissionErrors.guardian_email && (
                                  <span className="field-error">
                                    <i className="fa-solid fa-circle-exclamation"></i> {admissionErrors.guardian_email}
                                  </span>
                                )}
                              </div>
                              <div className="field col-span-2">
                                <label>Guardian Occupation</label>
                                <input
                                  maxLength={150}
                                  value={admissionData.guardian_occupation}
                                  onChange={(e) => updateAdmissionField('guardian_occupation', e.target.value)}
                                  placeholder="e.g. Salaried / Business / Professional"
                                />
                              </div>

                              {/* Address Fields */}
                              <div className="field full">
                                <label>Residential / Current Address</label>
                                <input
                                  maxLength={255}
                                  value={admissionData.address}
                                  onChange={(e) => updateAdmissionField('address', e.target.value)}
                                  placeholder="House/Flat No., Building, Street Name, Area"
                                />
                              </div>
                              <div className="field">
                                <label>
                                  City <span style={{ color: '#dc2626' }}>*</span>
                                </label>
                                <input
                                  className={admissionErrors.city ? 'has-error' : ''}
                                  maxLength={100}
                                  value={admissionData.city}
                                  onChange={(e) => updateAdmissionField('city', e.target.value)}
                                  placeholder="City"
                                />
                                {admissionErrors.city && (
                                  <span className="field-error">
                                    <i className="fa-solid fa-circle-exclamation"></i> {admissionErrors.city}
                                  </span>
                                )}
                              </div>
                              <div className="field">
                                <label>State / Province</label>
                                <input
                                  maxLength={100}
                                  value={admissionData.state}
                                  onChange={(e) => updateAdmissionField('state', e.target.value)}
                                  placeholder="State"
                                />
                              </div>
                              <div className="field">
                                <label>Postal / PIN Code</label>
                                <input
                                  maxLength={6}
                                  className={admissionErrors.pincode ? 'has-error' : ''}
                                  value={admissionData.pincode}
                                  onChange={(e) =>
                                    updateAdmissionField('pincode', e.target.value.replace(/\D/g, ''))
                                  }
                                  placeholder="6-digit PIN code"
                                />
                                {admissionErrors.pincode && (
                                  <span className="field-error">
                                    <i className="fa-solid fa-circle-exclamation"></i> {admissionErrors.pincode}
                                  </span>
                                )}
                              </div>
                              <div className="field full">
                                <label>Permanent Address (if different from residential)</label>
                                <input
                                  maxLength={500}
                                  value={admissionData.permanent_address}
                                  onChange={(e) => updateAdmissionField('permanent_address', e.target.value)}
                                  placeholder="Permanent address"
                                />
                              </div>
                            </div>
                            <div className="form-step-actions">
                              <button
                                className="btn outline"
                                type="button"
                                onClick={() => handleAdmissionStepChange(-1)}
                              >
                                ← Back
                              </button>
                              <button
                                className="btn"
                                type="button"
                                onClick={() => handleAdmissionStepChange(1)}
                              >
                                Continue to Academic Details <i className="fa-solid fa-arrow-right"></i>
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Step 4: Academic Details & Academic Record Table */}
                        {admissionStep === 3 && (
                          <div className="tab-step-content" data-step="3">
                            <h3 style={{ fontSize: '18px', marginBottom: '4px' }}>4. Academic Details</h3>
                            <p style={{ fontSize: '12px', margin: '0 0 16px' }}>
                              Academic qualification history, previous school records, and examinations passed.
                            </p>

                            {/* Academic Record Table as per format */}
                            <div className="field full" style={{ marginBottom: '18px' }}>
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                                <label style={{ fontSize: '13px', fontWeight: 700, color: '#1e293b', margin: 0 }}>
                                  Academic Record
                                </label>
                                <button
                                  type="button"
                                  onClick={addAcademicRecordRow}
                                  style={{
                                    padding: '4px 10px',
                                    fontSize: '11px',
                                    fontWeight: 600,
                                    color: '#2563eb',
                                    background: '#eff6ff',
                                    border: '1px solid #bfdbfe',
                                    borderRadius: '6px',
                                    cursor: 'pointer',
                                  }}
                                >
                                  + Add Row
                                </button>
                              </div>
                              <div style={{ overflowX: 'auto', border: '1px solid #cbd5e1', borderRadius: '8px', background: '#fff' }}>
                                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px', textAlign: 'left' }}>
                                  <thead>
                                    <tr style={{ background: '#f8fafc', borderBottom: '1px solid #cbd5e1' }}>
                                      <th style={{ padding: '8px 12px', fontWeight: 600, color: '#334155' }}>Exam Passed</th>
                                      <th style={{ padding: '8px 12px', fontWeight: 600, color: '#334155' }}>Name of the Institute</th>
                                      <th style={{ padding: '8px 12px', fontWeight: 600, color: '#334155', width: '120px' }}>Passing Year</th>
                                      <th style={{ padding: '8px 12px', fontWeight: 600, color: '#334155', width: '110px' }}>Grade / %</th>
                                      <th style={{ padding: '8px 12px', textAlign: 'center', width: '40px' }}></th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {admissionData.academic_records?.map((row, idx) => (
                                      <tr key={idx} style={{ borderBottom: '1px solid #e2e8f0' }}>
                                        <td style={{ padding: '6px 8px' }}>
                                          <input
                                            type="text"
                                            maxLength={100}
                                            value={row.exam_passed}
                                            onChange={(e) => updateAcademicRecordField(idx, 'exam_passed', e.target.value)}
                                            placeholder="e.g. 10th / SSC"
                                            style={{ width: '100%', padding: '6px 8px', fontSize: '12px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                                          />
                                        </td>
                                        <td style={{ padding: '6px 8px' }}>
                                          <input
                                            type="text"
                                            maxLength={200}
                                            value={row.institute_name}
                                            onChange={(e) => updateAcademicRecordField(idx, 'institute_name', e.target.value)}
                                            placeholder="School / College / Board"
                                            style={{ width: '100%', padding: '6px 8px', fontSize: '12px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                                          />
                                        </td>
                                        <td style={{ padding: '6px 8px' }}>
                                          <input
                                            type="text"
                                            maxLength={4}
                                            value={row.passing_year}
                                            onChange={(e) => updateAcademicRecordField(idx, 'passing_year', e.target.value.replace(/\D/g, ''))}
                                            placeholder="YYYY"
                                            style={{ width: '100%', padding: '6px 8px', fontSize: '12px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                                          />
                                        </td>
                                        <td style={{ padding: '6px 8px' }}>
                                          <input
                                            type="text"
                                            maxLength={50}
                                            value={row.grade}
                                            onChange={(e) => updateAcademicRecordField(idx, 'grade', e.target.value)}
                                            placeholder="85% / A+"
                                            style={{ width: '100%', padding: '6px 8px', fontSize: '12px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                                          />
                                        </td>
                                        <td style={{ padding: '6px 8px', textAlign: 'center' }}>
                                          {admissionData.academic_records && admissionData.academic_records.length > 1 && (
                                            <button
                                              type="button"
                                              onClick={() => removeAcademicRecordRow(idx)}
                                              title="Remove row"
                                              style={{ background: 'transparent', border: 'none', color: '#ef4444', cursor: 'pointer', fontSize: '14px', lineHeight: 1 }}
                                            >
                                              ✕
                                            </button>
                                          )}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </div>

                            <div className="form-step-actions">
                              <button
                                className="btn outline"
                                type="button"
                                onClick={() => handleAdmissionStepChange(-1)}
                              >
                                ← Back
                              </button>
                              <button
                                className="btn"
                                type="button"
                                onClick={() => handleAdmissionStepChange(1)}
                              >
                                Continue to Documents &amp; Submit <i className="fa-solid fa-arrow-right"></i>
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Step 5: Documents & Submit */}
                        {admissionStep === 4 && (
                          <div className="tab-step-content" data-step="4">
                            <h3 style={{ fontSize: '18px', marginBottom: '4px' }}>5. Documents &amp; Declaration</h3>
                            <p style={{ fontSize: '12px', margin: '0 0 16px' }}>
                              Upload soft copies of documents and accept the admission declaration.
                            </p>
                            {institution?.document_requirements && institution.document_requirements.length > 0 && (
                              <div
                                style={{
                                  background: '#f8fafc',
                                  border: '1px solid #cbd5e1',
                                  borderRadius: '8px',
                                  padding: '10px 14px',
                                  marginBottom: '14px',
                                  fontSize: '12px',
                                }}
                              >
                                <strong style={{ color: '#0f172a', display: 'block', marginBottom: '4px' }}>
                                  Institute Document Requirements Checklist:
                                </strong>
                                <ul style={{ margin: 0, paddingLeft: '18px', color: '#334155' }}>
                                  {institution.document_requirements
                                    .filter((req) => !req.course_id || req.course_id === admissionData.course_id)
                                    .map((req) => (
                                      <li key={req.id}>
                                        {req.name} ({req.is_mandatory ? 'Mandatory' : 'Optional'} · Max {req.max_size_mb} MB)
                                      </li>
                                    ))}
                                </ul>
                              </div>
                            )}
                            {admissionErrors.submit && (
                              <div role="alert" className="field full" style={{ color: '#b91c1c', marginBottom: '12px' }}>
                                {admissionErrors.submit}
                              </div>
                            )}
                            <div className="form-grid">
                              <div className="upload-box">
                                <label>
                                  Recent Photograph
                                  <input
                                    type="file"
                                    accept=".jpg,.jpeg,.png"
                                    onChange={(e) => {
                                      handleAdmissionDocumentChange('photo', e.currentTarget.files?.[0], e.currentTarget);
                                    }}
                                  />
                                </label>
                                {admissionData.photo_name && (
                                  <span style={{ fontSize: '11px', color: '#16a34a', display: 'block', marginTop: '4px' }}>
                                    ✓ {admissionData.photo_name}
                                  </span>
                                )}
                                {admissionErrors.photo_name && <span role="alert" className="field-error">{admissionErrors.photo_name}</span>}
                              </div>
                              <div className="upload-box">
                                <label>
                                  Identity Proof (Aadhaar / ID)
                                  <input
                                    type="file"
                                    accept=".jpg,.jpeg,.png,.pdf"
                                    onChange={(e) => {
                                      handleAdmissionDocumentChange('identity', e.currentTarget.files?.[0], e.currentTarget);
                                    }}
                                  />
                                </label>
                                {admissionData.identity_name && (
                                  <span style={{ fontSize: '11px', color: '#16a34a', display: 'block', marginTop: '4px' }}>
                                    ✓ {admissionData.identity_name}
                                  </span>
                                )}
                                {admissionErrors.identity_name && <span role="alert" className="field-error">{admissionErrors.identity_name}</span>}
                              </div>
                              <div className="upload-box">
                                <label>
                                  Previous Marksheet / Certificate
                                  <input
                                    type="file"
                                    accept=".jpg,.jpeg,.png,.pdf"
                                    onChange={(e) => {
                                      handleAdmissionDocumentChange('marksheet', e.currentTarget.files?.[0], e.currentTarget);
                                    }}
                                  />
                                </label>
                                {admissionData.marksheet_name && (
                                  <span style={{ fontSize: '11px', color: '#16a34a', display: 'block', marginTop: '4px' }}>
                                    ✓ {admissionData.marksheet_name}
                                  </span>
                                )}
                                {admissionErrors.marksheet_name && <span role="alert" className="field-error">{admissionErrors.marksheet_name}</span>}
                              </div>
                              <div className="upload-box">
                                <label>
                                  Transfer / Other Document
                                  <input
                                    type="file"
                                    accept=".jpg,.jpeg,.png,.pdf"
                                    onChange={(e) => {
                                      handleAdmissionDocumentChange('other', e.currentTarget.files?.[0], e.currentTarget);
                                    }}
                                  />
                                </label>
                                {admissionData.other_doc_name && (
                                  <span style={{ fontSize: '11px', color: '#16a34a', display: 'block', marginTop: '4px' }}>
                                    ✓ {admissionData.other_doc_name}
                                  </span>
                                )}
                                {admissionErrors.other_doc_name && <span role="alert" className="field-error">{admissionErrors.other_doc_name}</span>}
                              </div>
                              <div className="field col-span-2">
                                <label>Special Remarks / Medical Notes</label>
                                <textarea
                                  rows={2}
                                  maxLength={2000}
                                  value={admissionData.remarks}
                                  onChange={(e) => updateAdmissionField('remarks', e.target.value)}
                                  placeholder="Any specific requirement or medical note (optional)"
                                />
                              </div>
                              {/* Admission Payment Summary & Method Selection */}
                              {selectedCourse && Number(selectedCourse.total_fees || 0) > 0 && (
                                <div className="portal-payment-selection-box">
                                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #e2e8f0', paddingBottom: '10px', marginBottom: '12px' }}>
                                    <div>
                                      <h4 style={{ fontSize: '13px', fontWeight: 800, margin: 0, color: '#1e293b' }}>
                                        <i className="fa-solid fa-credit-card" style={{ color: '#2563eb', marginRight: '6px' }}></i>
                                        Admission Fee &amp; Payment Summary
                                      </h4>
                                      <span style={{ fontSize: '11px', color: '#64748b' }}>
                                        Selected: {activePlan?.title || 'One-Time Payment'}
                                      </span>
                                    </div>
                                    <div style={{ textAlign: 'right' }}>
                                      <span style={{ fontSize: '10px', color: '#64748b', display: 'block', textTransform: 'uppercase', fontWeight: 700 }}>
                                        Payable Today
                                      </span>
                                      <span style={{ fontSize: '18px', fontWeight: 800, color: '#1d4ed8' }}>
                                        ₹{dueTodayAmount.toLocaleString('en-IN')}
                                      </span>
                                    </div>
                                  </div>

                                  <span style={{ fontSize: '11px', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '8px' }}>
                                    Choose Payment Option:
                                  </span>

                                  <div className="portal-payment-options">
                                    {/* Online Payment via Razorpay (if active) */}
                                    {institution?.payment_gateway?.is_active ? (
                                      <label
                                        className={`portal-payment-option ${paymentMethod === 'online' ? 'active' : ''}`}
                                        onClick={() => setPaymentMethod('online')}
                                      >
                                        <input
                                          type="radio"
                                          name="paymentMethod"
                                          checked={paymentMethod === 'online'}
                                          onChange={() => setPaymentMethod('online')}
                                        />
                                        <div>
                                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                            <strong style={{ fontSize: '12px', color: '#0f172a' }}>
                                              Pay Online via Razorpay
                                            </strong>
                                            <span style={{ background: '#dbeafe', color: '#1d4ed8', fontSize: '9px', fontWeight: 800, padding: '2px 6px', borderRadius: '4px' }}>
                                              Instant &amp; Verified
                                            </span>
                                          </div>
                                          <p style={{ fontSize: '11px', color: '#64748b', margin: '4px 0 0' }}>
                                            UPI (Google Pay, PhonePe, Paytm), Credit/Debit Cards, Net Banking &amp; QR.
                                          </p>
                                        </div>
                                      </label>
                                    ) : null}

                                    {/* Offline Payment at Campus Desk */}
                                    <label
                                      className={`portal-payment-option ${paymentMethod === 'offline' || !institution?.payment_gateway?.is_active ? 'active' : ''}`}
                                      onClick={() => setPaymentMethod('offline')}
                                    >
                                      <input
                                        type="radio"
                                        name="paymentMethod"
                                        checked={paymentMethod === 'offline' || !institution?.payment_gateway?.is_active}
                                        onChange={() => setPaymentMethod('offline')}
                                      />
                                      <div>
                                        <strong style={{ fontSize: '12px', color: '#0f172a' }}>
                                          Pay Offline at Campus Counter
                                        </strong>
                                        <p style={{ fontSize: '11px', color: '#64748b', margin: '4px 0 0' }}>
                                          Submit application now and complete payment by cash/cheque/card at the institute office.
                                        </p>
                                      </div>
                                    </label>
                                  </div>
                                </div>
                              )}

                              <div className="field full checkbox-field">
                                <label htmlFor="admission-declaration-checkbox" className="portal-checkbox-label">
                                  <input
                                    id="admission-declaration-checkbox"
                                    type="checkbox"
                                    checked={admissionData.declaration_accepted}
                                    onChange={(e) => updateAdmissionField('declaration_accepted', e.target.checked)}
                                  />
                                  <span>
                                    {institution?.system_settings?.admission_form_settings?.declaration_text ||
                                      `I confirm that the information provided is accurate and agree to ${instName}'s admission regulations and terms of study.`}{' '}
                                    <span style={{ color: '#dc2626' }}>*</span>
                                  </span>
                                </label>
                                {admissionErrors.declaration_accepted && (
                                  <span className="field-error">
                                    <i className="fa-solid fa-circle-exclamation"></i> {admissionErrors.declaration_accepted}
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="form-step-actions">
                              <button
                                className="btn outline"
                                type="button"
                                onClick={() => handleAdmissionStepChange(-1)}
                              >
                                ← Back
                              </button>
                              <button
                                className="btn gold"
                                type="submit"
                                disabled={admissionSubmitting}
                              >
                                {admissionSubmitting ? (
                                  'Processing Application…'
                                ) : paymentMethod === 'online' && institution?.payment_gateway?.is_active && dueTodayAmount > 0 ? (
                                  <>
                                    <i className="fa-solid fa-lock" style={{ marginRight: '6px' }}></i>
                                    Pay ₹{dueTodayAmount.toLocaleString('en-IN')} &amp; Submit Application
                                  </>
                                ) : (
                                  <>
                                    Submit Application <i className="fa-solid fa-arrow-right"></i>
                                  </>
                                )}
                              </button>
                            </div>
                          </div>
                        )}
                      </form>
                    </div>
                  )}
                </div>

                {/* TAB 2: ENQUIRY FORM (2 QUICK STEPS) */}
                <div
                  className={`admission-tab-panel ${activeTab === 'enquiry' ? 'active' : ''}`}
                  id="enquiryTabPanel"
                  role="tabpanel"
                  aria-labelledby="enquiryTab"
                  hidden={activeTab !== 'enquiry'}
                >
                  {enquirySuccessRef ? (
                    <div style={{ textAlign: 'center', padding: '24px 10px' }}>
                      <i
                        className="fa-solid fa-circle-check"
                        style={{ fontSize: '46px', color: '#16a34a', marginBottom: '14px' }}
                      ></i>
                      <h3 style={{ fontSize: '22px', color: 'var(--navy)' }}>Thank You for Your Enquiry!</h3>
                      <p style={{ maxWidth: '420px', margin: '8px auto', fontSize: '13px' }}>
                        Our admissions counseling team has received your query. Your enquiry reference number is:
                      </p>
                      <div
                        style={{
                          display: 'inline-block',
                          padding: '10px 22px',
                          borderRadius: '8px',
                          background: '#eff6ff',
                          border: '1px solid #bfdbfe',
                          fontSize: '18px',
                          fontWeight: 800,
                          color: '#1e40af',
                          letterSpacing: '1px',
                          margin: '12px 0',
                        }}
                      >
                        {enquirySuccessRef}
                      </div>
                      <p style={{ fontSize: '12px', color: '#64748b' }}>
                        An admissions counselor will reach out via call/WhatsApp during your preferred time.
                      </p>
                      <div style={{ marginTop: '16px', display: 'flex', justifyContent: 'center', gap: '10px' }}>
                        <button
                          className="btn small"
                          type="button"
                          onClick={() => {
                            setTrackRef(enquirySuccessRef);
                            setTrackModalOpen(true);
                          }}
                        >
                          Check Status
                        </button>
                        <button
                          className="btn outline small"
                          type="button"
                          onClick={() => {
                            setEnquirySuccessRef(null);
                            resetEnquiryForm();
                          }}
                        >
                          Submit Another Enquiry
                        </button>
                      </div>
                    </div>
                  ) : institution?.system_settings?.system_wide_settings?.maintenance_mode ? (
                    <div
                      style={{
                        borderRadius: '12px',
                        border: '1px solid #fecaca',
                        background: '#fef2f2',
                        padding: '24px',
                        textAlign: 'center',
                        color: '#991b1b',
                      }}
                    >
                      <h3 style={{ margin: '0 0 6px', fontSize: '18px' }}>Portal Temporarily Under Maintenance</h3>
                      <p style={{ margin: 0, fontSize: '13px' }}>
                        Portal submissions are temporarily paused for scheduled maintenance. Please check back shortly or contact {instPhone}.
                      </p>
                    </div>
                  ) : (
                    <div>
                      {/* 2-Step Stepper Header */}
                      <div className="form-stepper" aria-label="Enquiry steps">
                        <button
                          type="button"
                          className={`stepper-pill ${enquiryStep === 0 ? 'active' : 'completed'}`}
                          onClick={() => handleEnquiryStepClick(0)}
                        >
                          <span className="stepper-num">1</span> Contact Details
                        </button>
                        <button
                          type="button"
                          className={`stepper-pill ${enquiryStep === 1 ? 'active' : ''}`}
                          onClick={() => handleEnquiryStepClick(1)}
                        >
                          <span className="stepper-num">2</span> Course &amp; Query
                        </button>
                      </div>

                      <form
                        id="enquiryMultiStepForm"
                        key={enquiryFormKey}
                        noValidate
                        onSubmit={handleEnquirySubmit}
                      >
                        {/* Step 1: Contact Details */}
                        {enquiryStep === 0 && (
                          <div className="enquiry-step-content" data-step="0">
                            <h3 style={{ fontSize: '18px', marginBottom: '4px' }}>1. Contact Information</h3>
                            <p style={{ fontSize: '12px', margin: '0 0 16px' }}>
                              Tell us who to contact with course and admission details.
                            </p>
                            <div className="form-grid">
                              <div className="field">
                                <label>
                                  Student Full Name <span style={{ color: '#dc2626' }}>*</span>
                                </label>
                                <input
                                  className={enquiryErrors.student_name ? 'has-error' : ''}
                                  maxLength={150}
                                  value={enquiryData.student_name}
                                  onChange={(e) => updateEnquiryField('student_name', e.target.value)}
                                  placeholder="Enter student full name"
                                />
                                {enquiryErrors.student_name && (
                                  <span className="field-error">
                                    <i className="fa-solid fa-circle-exclamation"></i> {enquiryErrors.student_name}
                                  </span>
                                )}
                              </div>
                              <div className="field">
                                <label>
                                  Date of Birth <span style={{ color: '#dc2626' }}>*</span>
                                </label>
                                <input
                                  type="date"
                                  max={new Date().toISOString().split('T')[0]}
                                  className={enquiryErrors.date_of_birth ? 'has-error' : ''}
                                  value={enquiryData.date_of_birth}
                                  onChange={(e) => updateEnquiryField('date_of_birth', e.target.value)}
                                />
                                {enquiryErrors.date_of_birth && (
                                  <span className="field-error">
                                    <i className="fa-solid fa-circle-exclamation"></i> {enquiryErrors.date_of_birth}
                                  </span>
                                )}
                              </div>
                              <div className="field">
                                <label>
                                  Gender <span style={{ color: '#dc2626' }}>*</span>
                                </label>
                                <select
                                  className={enquiryErrors.gender ? 'has-error' : ''}
                                  value={enquiryData.gender}
                                  onChange={(e) => updateEnquiryField('gender', e.target.value)}
                                >
                                  <option value="">Select gender</option>
                                  <option value="Male">Male</option>
                                  <option value="Female">Female</option>
                                  <option value="Other">Other</option>
                                  <option value="Prefer not to say">Prefer not to say</option>
                                </select>
                                {enquiryErrors.gender && (
                                  <span className="field-error">
                                    <i className="fa-solid fa-circle-exclamation"></i> {enquiryErrors.gender}
                                  </span>
                                )}
                              </div>
                              <div className="field">
                                <label>
                                  Mobile Number <span style={{ color: '#dc2626' }}>*</span>
                                </label>
                                <input
                                  type="tel"
                                  inputMode="numeric"
                                  maxLength={10}
                                  className={enquiryErrors.phone ? 'has-error' : ''}
                                  value={enquiryData.phone}
                                  onChange={(e) => updateEnquiryField('phone', e.target.value.replace(/\D/g, ''))}
                                  placeholder="10-digit mobile number"
                                />
                                {enquiryErrors.phone && (
                                  <span className="field-error">
                                    <i className="fa-solid fa-circle-exclamation"></i> {enquiryErrors.phone}
                                  </span>
                                )}
                              </div>
                              <div className="field">
                                <label>Email Address</label>
                                <input
                                  type="email"
                                  maxLength={150}
                                  className={enquiryErrors.email ? 'has-error' : ''}
                                  value={enquiryData.email}
                                  onChange={(e) => updateEnquiryField('email', e.target.value)}
                                  placeholder="name@example.com (optional)"
                                />
                                {enquiryErrors.email && (
                                  <span className="field-error">
                                    <i className="fa-solid fa-circle-exclamation"></i> {enquiryErrors.email}
                                  </span>
                                )}
                              </div>
                              <div className="field full">
                                <label>Parent / Guardian Name</label>
                                <input
                                  maxLength={150}
                                  value={enquiryData.parent_name}
                                  onChange={(e) => updateEnquiryField('parent_name', e.target.value)}
                                  placeholder="Parent / Guardian name (optional)"
                                />
                              </div>
                              <div className="field">
                                <label>Guardian Contact Number</label>
                                <input
                                  type="tel"
                                  inputMode="numeric"
                                  maxLength={10}
                                  className={enquiryErrors.guardian_phone ? 'has-error' : ''}
                                  value={enquiryData.guardian_phone}
                                  onChange={(e) =>
                                    updateEnquiryField('guardian_phone', e.target.value.replace(/\D/g, ''))
                                  }
                                  placeholder="10-digit guardian number (optional)"
                                />
                                {enquiryErrors.guardian_phone && (
                                  <span className="field-error">
                                    <i className="fa-solid fa-circle-exclamation"></i> {enquiryErrors.guardian_phone}
                                  </span>
                                )}
                              </div>
                              <div className="field">
                                <label>Guardian Email Address</label>
                                <input
                                  type="email"
                                  maxLength={150}
                                  className={enquiryErrors.guardian_email ? 'has-error' : ''}
                                  value={enquiryData.guardian_email}
                                  onChange={(e) => updateEnquiryField('guardian_email', e.target.value)}
                                  placeholder="guardian@example.com (optional)"
                                />
                                {enquiryErrors.guardian_email && (
                                  <span className="field-error">
                                    <i className="fa-solid fa-circle-exclamation"></i> {enquiryErrors.guardian_email}
                                  </span>
                                )}
                              </div>
                              <div className="field full">
                                <label>City</label>
                                <input
                                  maxLength={100}
                                  value={enquiryData.city}
                                  onChange={(e) => updateEnquiryField('city', e.target.value)}
                                  placeholder="Your city (optional)"
                                />
                              </div>
                            </div>
                            <div className="form-step-actions">
                              <div></div>
                              <button
                                className="btn"
                                type="button"
                                onClick={() => handleEnquiryStepChange(1)}
                              >
                                Continue to Course &amp; Query <i className="fa-solid fa-arrow-right"></i>
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Step 2: Course & Query */}
                        {enquiryStep === 1 && (
                          <div className="enquiry-step-content" data-step="1">
                            <h3 style={{ fontSize: '18px', marginBottom: '4px' }}>2. Course Interest &amp; Query</h3>
                            <p style={{ fontSize: '12px', margin: '0 0 16px' }}>
                              Choose your program of interest and ask any questions you have.
                            </p>
                            <div className="form-grid">
                              <div className="field full">
                                <label>
                                  Programme / Course of Interest <span style={{ color: '#dc2626' }}>*</span>
                                </label>
                                <SearchableSelect
                                  className={enquiryErrors.course_id ? 'has-error' : ''}
                                  value={enquiryData.course_id}
                                  onChange={(e) => {
                                    updateEnquiryField('course_id', e.target.value);
                                    updateEnquiryField('batch_id', '');
                                  }}
                                >
                                  <option value="">Select programme</option>
                                  {institution?.courses && institution.courses.length > 0 ? (
                                    institution.courses.map((c) => (
                                      <option key={c.id} value={c.id}>
                                        {c.name} ({c.code || 'General'})
                                      </option>
                                    ))
                                  ) : (
                                    defaultAcademicPrograms.map((p, idx) => (
                                      <option key={idx} value={p.fullName}>
                                        {p.fullName}
                                      </option>
                                    ))
                                  )}
                                </SearchableSelect>
                                {enquiryErrors.course_id && (
                                  <span className="field-error">
                                    <i className="fa-solid fa-circle-exclamation"></i> {enquiryErrors.course_id}
                                  </span>
                                )}
                                {selectedEnquiryCourse && Number(selectedEnquiryCourse.total_fees || 0) > 0 && (
                                  <div style={{ marginTop: '8px', padding: '8px 12px', background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '12px' }}>
                                    <span style={{ color: '#1e40af', fontWeight: 600 }}>
                                      {selectedEnquiryCourse.duration_value ? `${selectedEnquiryCourse.duration_value} ${selectedEnquiryCourse.duration_unit || 'Months'} Program Fee:` : 'Standard Course Fee:'}
                                    </span>
                                    <span style={{ color: '#1d4ed8', fontWeight: 800 }}>
                                      ₹{Number(selectedEnquiryCourse.total_fees).toLocaleString('en-IN')}
                                    </span>
                                  </div>
                                )}
                              </div>
                              <div className="field">
                                <label>Preferred Campus / Branch</label>
                                <SearchableSelect
                                  value={enquiryData.branch_id}
                                  onChange={(e) => {
                                    updateEnquiryField('branch_id', e.target.value);
                                    updateEnquiryField('batch_id', '');
                                  }}
                                >
                                  <option value="">Any Branch</option>
                                  {institution?.branches?.map((b) => (
                                    <option key={b.id} value={b.id}>
                                      {b.name}
                                    </option>
                                  ))}
                                </SearchableSelect>
                              </div>
                              <div className="field">
                                <label>Preferred Batch</label>
                                <SearchableSelect
                                  value={enquiryData.batch_id}
                                  disabled={!enquiryData.course_id}
                                  onChange={(e) => updateEnquiryField('batch_id', e.target.value)}
                                >
                                  <option value="">No batch preference</option>
                                  {institution?.batches
                                    ?.filter((batch) =>
                                      batch.course_id === enquiryData.course_id &&
                                      ['upcoming', 'ongoing'].includes(String(batch.status || 'upcoming').toLowerCase()) &&
                                      (!enquiryData.branch_id || !batch.branch_id || batch.branch_id === enquiryData.branch_id),
                                    )
                                    .map((batch) => (
                                      <option key={batch.id} value={batch.id}>
                                        {batch.name}{batch.start_time && batch.end_time ? ` (${batch.start_time} - ${batch.end_time})` : ''}
                                      </option>
                                    ))}
                                </SearchableSelect>
                              </div>
                              <div className="field">
                                <label>Preferred Contact Time</label>
                                <select
                                  value={enquiryData.preferred_contact_time}
                                  onChange={(e) =>
                                    updateEnquiryField('preferred_contact_time', e.target.value)
                                  }
                                >
                                  <option value="Anytime">Anytime</option>
                                  <option value="Morning (9 AM - 12 PM)">Morning (9 AM - 12 PM)</option>
                                  <option value="Afternoon (12 PM - 3 PM)">Afternoon (12 PM - 3 PM)</option>
                                  <option value="Evening (3 PM - 7 PM)">Evening (3 PM - 7 PM)</option>
                                </select>
                              </div>
                              <div className="field full">
                                <label>Your Message / Specific Questions</label>
                                <textarea
                                  rows={3}
                                  maxLength={200}
                                  value={enquiryData.message}
                                  onChange={(e) => updateEnquiryField('message', e.target.value)}
                                  placeholder="Ask us about fees, batch schedules, syllabus or admission requirements..."
                                />
                              </div>
                              <div className="field full checkbox-field">
                                <label htmlFor="enquiry-consent-checkbox" className="portal-checkbox-label">
                                  <input
                                    id="enquiry-consent-checkbox"
                                    type="checkbox"
                                    checked={enquiryData.consent_given}
                                    onChange={(e) => updateEnquiryField('consent_given', e.target.checked)}
                                  />
                                  <span>
                                    I agree to receive communications, counseling calls and SMS/WhatsApp updates. <span style={{ color: '#dc2626' }}>*</span>
                                  </span>
                                </label>
                                {enquiryErrors.consent_given && (
                                  <span className="field-error">
                                    <i className="fa-solid fa-circle-exclamation"></i> {enquiryErrors.consent_given}
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="form-step-actions">
                              <button
                                className="btn outline"
                                type="button"
                                onClick={() => handleEnquiryStepChange(-1)}
                              >
                                ← Back
                              </button>
                              <button
                                className="btn"
                                type="submit"
                                disabled={enquirySubmitting}
                              >
                                {enquirySubmitting ? (
                                  'Submitting Enquiry…'
                                ) : (
                                  <>
                                    Submit Enquiry <i className="fa-solid fa-arrow-right"></i>
                                  </>
                                )}
                              </button>
                            </div>
                          </div>
                        )}
                      </form>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* 12. News & Stories Section */}
          <section id="news">
            <div className="container">
              <div className="section-head reveal">
                <span className="eyebrow">News & Stories</span>
                <h2>Read Our Latest Updates</h2>
                <p>Discover research highlights, student achievements and stories from across the {instName} community.</p>
              </div>
              <div className="news-grid">
                {newsArticles.map((article, idx) => (
                  <article className={`news-card reveal ${article.delay}`} key={idx}>
                    <img src={article.img} alt={article.alt} />
                    <div className="news-body">
                      <span className="news-meta">{article.meta}</span>
                      <h3>{article.title}</h3>
                      <p>{article.desc}</p>
                      <a className="text-link" href="#contact">
                        Read story <i className="fa-solid fa-arrow-right"></i>
                      </a>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </section>

          {/* 13. CTA Banner */}
          <div className="cta">
            <div className="container">
              <div className="cta-inner reveal">
                <div>
                  <h2>Ready to Begin Your {instName} Story?</h2>
                  <p>Explore your options and take the next step towards a brighter future.</p>
                </div>
                <a
                  className="btn"
                  href="#admission"
                  onClick={() => {
                    setActiveTab('admission');
                    setAdmissionStep(0);
                  }}
                >
                  Apply for Admission <i className="fa-solid fa-arrow-right"></i>
                </a>
              </div>
            </div>
          </div>
        </main>

        {/* 14. Footer */}
        <footer id="contact">
          <div className="container">
            <div className="footer-grid">
              <div className="footer-brand">
                <a className="brand" href="#home">
                  <span className="brand-mark">
                    <i className="fa-solid fa-graduation-cap"></i>
                  </span>
                  <span>
                    <strong>{instName}</strong>
                    <small>{instType}</small>
                  </span>
                </a>
                <p>{instAbout}</p>
                <div className="footer-social">
                  <a href={institution?.social_links?.facebook || '#'} aria-label="Facebook">
                    <i className="fa-brands fa-facebook-f"></i>
                  </a>
                  <a href={institution?.social_links?.instagram || '#'} aria-label="Instagram">
                    <i className="fa-brands fa-instagram"></i>
                  </a>
                  <a href={institution?.social_links?.linkedin || '#'} aria-label="LinkedIn">
                    <i className="fa-brands fa-linkedin-in"></i>
                  </a>
                  <a href={institution?.social_links?.youtube || '#'} aria-label="YouTube">
                    <i className="fa-brands fa-youtube"></i>
                  </a>
                </div>
              </div>

              <div className="footer-col">
                <h4>Explore {instName}</h4>
                <a href="#about">About University</a>
                <a href="#programs">Academic Programmes</a>
                <a href="#campus">Campus Life</a>
                <a href="#events">Events & Activities</a>
                <a href="#news">News & Updates</a>
              </div>

              <div className="footer-col">
                <h4>Admissions</h4>
                <a
                  href="#admission"
                  onClick={(e) => {
                    e.preventDefault();
                    setActiveTab('admission');
                    setAdmissionStep(0);
                    const el = document.getElementById('admission');
                    if (el) el.scrollIntoView({ behavior: 'smooth' });
                  }}
                >
                  Apply Online
                </a>
                <a href="#programs">Courses & Eligibility</a>
                <a href="#admission">Fee Information</a>
                <a
                  href="#"
                  onClick={(e) => {
                    e.preventDefault();
                    setTrackModalOpen(true);
                  }}
                >
                  Track Application
                </a>
                <a href="#contact">Contact Admissions</a>
              </div>

              <div className="footer-col">
                <h4>Get In Touch</h4>
                <p>
                  <i className="fa-solid fa-location-dot" style={{ color: 'var(--gold)', marginRight: '8px' }}></i>
                  {instAddress}
                </p>
                <p>
                  <i className="fa-solid fa-phone" style={{ color: 'var(--gold)', marginRight: '8px' }}></i>
                  {instPhone}
                </p>
                <p>
                  <i className="fa-regular fa-envelope" style={{ color: 'var(--gold)', marginRight: '8px' }}></i>
                  {instEmail}
                </p>
                <form
                  className="subscribe"
                  id="subscribeForm"
                  onSubmit={(e) => {
                    e.preventDefault();
                    alert(`Thank you for subscribing to ${instName} updates!`);
                    e.currentTarget.reset();
                  }}
                >
                  <input type="email" maxLength={150} placeholder="Your email address" required aria-label="Your email" />
                  <button aria-label="Subscribe" type="submit">
                    <i className="fa-solid fa-arrow-right"></i>
                  </button>
                </form>
              </div>
            </div>

            <div className="copyright">
              <span>© {new Date().getFullYear()} {instName}. All rights reserved.</span>
              <span>Privacy Policy &nbsp; · &nbsp; Terms & Conditions</span>
            </div>
          </div>
        </footer>

        {/* 15. Track Application Modal */}
        <div
          className={`modal ${trackModalOpen ? 'open' : ''}`}
          id="trackModal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="trackTitle"
          onClick={(e) => {
            if (e.target === e.currentTarget) setTrackModalOpen(false);
          }}
        >
          <div className="modal-box">
            <button
              className="modal-close"
              onClick={() => setTrackModalOpen(false)}
              aria-label="Close"
              type="button"
            >
              &times;
            </button>
            <h3 id="trackTitle">Track Your Application</h3>
            <p>
              Enter your application reference number and registered email address to check real-time admission status.
            </p>
            <form id="trackForm" noValidate onSubmit={handleTrackSubmit}>
              <div className="field">
                <label>Application Reference</label>
                <input
                  id="trackRef"
                  maxLength={50}
                  value={trackRef}
                  onChange={(e) => setTrackRef(e.target.value)}
                  placeholder="e.g. ADM-2026-8071 or ENQ-2026-001"
                />
              </div>
              <div className="field" style={{ marginTop: '13px' }}>
                <label>Registered Email or Phone</label>
                <input
                  type="text"
                  id="trackEmail"
                  maxLength={150}
                  value={trackEmail}
                  onChange={(e) => setTrackEmail(e.target.value)}
                  placeholder="name@example.com or 9876543210"
                />
              </div>
              <button className="btn" style={{ width: '100%', marginTop: '18px' }} type="submit" disabled={trackingLoading}>
                {trackingLoading ? (
                  'Checking Status…'
                ) : (
                  <>
                    Check Status <i className="fa-solid fa-arrow-right"></i>
                  </>
                )}
              </button>
            </form>

            {trackResult && (
              <div className="track-result" id="trackResult" style={{ display: 'block' }}>
                {trackResult.found && trackResult.data ? (
                  <div>
                    <div style={{ fontWeight: 800, fontSize: '15px', color: 'var(--navy)' }}>
                      Reference: {trackResult.data.reference_no}
                    </div>
                    <div style={{ marginTop: '4px' }}>
                      <b>Applicant:</b> {trackResult.data.student_name}
                    </div>
                    <div>
                      <b>Program:</b> {trackResult.data.program}
                    </div>
                    <div>
                      <b>Status:</b>{' '}
                      <span
                        style={{
                          display: 'inline-block',
                          padding: '2px 8px',
                          borderRadius: '12px',
                          background: '#dcfce7',
                          color: '#15803d',
                          fontWeight: 700,
                        }}
                      >
                        {trackResult.data.status}
                      </span>
                    </div>
                    <div style={{ fontSize: '11px', color: '#64748b', marginTop: '6px' }}>
                      Submitted: {new Date(trackResult.data.created_at).toLocaleDateString()}
                    </div>
                  </div>
                ) : (
                  <div>{trackResult.message || 'No record found with this reference number.'}</div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* 16. Back to Top Floating Button */}
        <button
          className={`back-top ${showBackTop ? 'show' : ''}`}
          id="backTop"
          aria-label="Back to top"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          type="button"
        >
          <i className="fa-solid fa-arrow-up"></i>
        </button>

        {/* 17. Course & Program Details Modal (Rich HTML Rendering) */}
        {viewingCourseModal && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
            role="dialog"
            aria-modal="true"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setViewingCourseModal(null);
            }}
          >
            <div className="relative flex flex-col w-full max-w-3xl max-h-[85vh] rounded-2xl bg-white shadow-2xl border border-default-200 overflow-hidden animate-in fade-in zoom-in-95 duration-200">
              {/* Modal Header */}
              <div className="flex items-center justify-between border-b border-default-200 bg-[#f8fbff] px-6 py-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-semibold text-blue-800">
                      {viewingCourseModal.title}
                    </span>
                    {viewingCourseModal.level && (
                      <span className="rounded-full bg-purple-100 px-2.5 py-0.5 text-xs font-semibold text-purple-800">
                        {viewingCourseModal.level}
                      </span>
                    )}
                    {viewingCourseModal.mode && (
                      <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                        {viewingCourseModal.mode}
                      </span>
                    )}
                  </div>
                  <h3 className="text-xl font-bold text-default-900">{viewingCourseModal.fullName}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setViewingCourseModal(null)}
                  className="rounded-lg p-2 text-default-400 hover:bg-default-200 hover:text-default-800 transition"
                  aria-label="Close"
                >
                  <i className="fa-solid fa-xmark text-lg"></i>
                </button>
              </div>

              {/* Modal Tabs */}
              <div className="flex border-b border-default-200 bg-white px-6">
                <button
                  type="button"
                  onClick={() => setCourseModalTab('overview')}
                  className={`border-b-2 px-4 py-2.5 text-xs font-semibold transition ${
                    courseModalTab === 'overview'
                      ? 'border-blue-600 text-blue-600'
                      : 'border-transparent text-default-500 hover:text-default-800'
                  }`}
                >
                  Overview & Details
                </button>
                {Boolean(viewingCourseModal.syllabus) && (
                  <button
                    type="button"
                    onClick={() => setCourseModalTab('syllabus')}
                    className={`border-b-2 px-4 py-2.5 text-xs font-semibold transition ${
                      courseModalTab === 'syllabus'
                        ? 'border-blue-600 text-blue-600'
                        : 'border-transparent text-default-500 hover:text-default-800'
                    }`}
                  >
                    Syllabus & Modules
                  </button>
                )}
                {Boolean(viewingCourseModal.materials) && (
                  <button
                    type="button"
                    onClick={() => setCourseModalTab('materials')}
                    className={`border-b-2 px-4 py-2.5 text-xs font-semibold transition ${
                      courseModalTab === 'materials'
                        ? 'border-blue-600 text-blue-600'
                        : 'border-transparent text-default-500 hover:text-default-800'
                    }`}
                  >
                    Learning Materials & Links
                  </button>
                )}
                {(Boolean(viewingCourseModal.eligibility) || Boolean(viewingCourseModal.prerequisites) || Boolean(viewingCourseModal.brochureUrl)) && (
                  <button
                    type="button"
                    onClick={() => setCourseModalTab('eligibility')}
                    className={`border-b-2 px-4 py-2.5 text-xs font-semibold transition ${
                      courseModalTab === 'eligibility'
                        ? 'border-blue-600 text-blue-600'
                        : 'border-transparent text-default-500 hover:text-default-800'
                    }`}
                  >
                    Eligibility & Info
                  </button>
                )}
              </div>

              {/* Modal Content with Rich HTML Rendering */}
              <div className="flex-1 overflow-y-auto p-6 space-y-4">
                {courseModalTab === 'overview' && (
                  <>
                    {viewingCourseModal.cover && (
                      <div className="h-44 w-full rounded-xl overflow-hidden mb-3 border border-default-200 shadow-2xs">
                        <img
                          src={viewingCourseModal.cover}
                          alt={viewingCourseModal.fullName}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    )}
                    <div
                      className="prose max-w-none text-default-800 leading-relaxed font-normal [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:text-default-900 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-default-900 [&_h2]:mt-4 [&_h2]:mb-2 [&_h3]:text-lg [&_h3]:font-semibold [&_h3]:text-default-800 [&_h3]:mt-3 [&_h3]:mb-1 [&_ul]:list-disc [&_ul]:ps-5 [&_ul]:space-y-1 [&_ul]:my-2 [&_ol]:list-decimal [&_ol]:ps-5 [&_ol]:space-y-1 [&_ol]:my-2 [&_li]:text-default-700 [&_p]:my-2 [&_p]:text-default-700 [&_img]:rounded-xl [&_img]:my-3 [&_img]:max-w-full [&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:border-default-200 [&_th]:bg-default-50 [&_th]:p-2 [&_td]:border [&_td]:border-default-200 [&_td]:p-2 [&_a]:text-blue-600 [&_a]:underline"
                      dangerouslySetInnerHTML={{ __html: viewingCourseModal.rawHtmlDesc }}
                    />
                  </>
                )}

                {courseModalTab === 'syllabus' && (
                  <div className="space-y-3">
                    <h4 className="text-base font-bold text-default-900 flex items-center gap-2">
                      <i className="fa-solid fa-list-check text-blue-600"></i> Course Syllabus & Module Outlines
                    </h4>
                    <div
                      className="prose max-w-none text-default-800 leading-relaxed font-normal [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:text-default-900 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-default-900 [&_h2]:mt-4 [&_h2]:mb-2 [&_h3]:text-lg [&_h3]:font-semibold [&_h3]:text-default-800 [&_h3]:mt-3 [&_h3]:mb-1 [&_ul]:list-disc [&_ul]:ps-5 [&_ul]:space-y-1 [&_ul]:my-2 [&_ol]:list-decimal [&_ol]:ps-5 [&_ol]:space-y-1 [&_ol]:my-2 [&_li]:text-default-700 [&_p]:my-2 [&_p]:text-default-700 [&_img]:rounded-xl [&_img]:my-3 [&_img]:max-w-full [&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:border-default-200 [&_th]:bg-default-50 [&_th]:p-2 [&_td]:border [&_td]:border-default-200 [&_td]:p-2 [&_a]:text-blue-600 [&_a]:underline"
                      dangerouslySetInnerHTML={{ __html: viewingCourseModal.syllabus }}
                    />
                  </div>
                )}

                {courseModalTab === 'materials' && (
                  <div className="space-y-3">
                    <h4 className="text-base font-bold text-default-900 flex items-center gap-2">
                      <i className="fa-solid fa-book-bookmark text-emerald-600"></i> Prescribed Textbooks & Learning Resources
                    </h4>
                    <div
                      className="prose max-w-none text-default-800 leading-relaxed font-normal [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:text-default-900 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-default-900 [&_h2]:mt-4 [&_h2]:mb-2 [&_h3]:text-lg [&_h3]:font-semibold [&_h3]:text-default-800 [&_h3]:mt-3 [&_h3]:mb-1 [&_ul]:list-disc [&_ul]:ps-5 [&_ul]:space-y-1 [&_ul]:my-2 [&_ol]:list-decimal [&_ol]:ps-5 [&_ol]:space-y-1 [&_ol]:my-2 [&_li]:text-default-700 [&_p]:my-2 [&_p]:text-default-700 [&_img]:rounded-xl [&_img]:my-3 [&_img]:max-w-full [&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:border-default-200 [&_th]:bg-default-50 [&_th]:p-2 [&_td]:border [&_td]:border-default-200 [&_td]:p-2 [&_a]:text-blue-600 [&_a]:underline [&_a]:font-medium"
                      dangerouslySetInnerHTML={{ __html: viewingCourseModal.materials }}
                    />
                  </div>
                )}

                {courseModalTab === 'eligibility' && (
                  <div className="space-y-4">
                    {viewingCourseModal.eligibility && (
                      <div className="rounded-xl border border-default-200 bg-default-50/50 p-4">
                        <h5 className="font-semibold text-sm text-default-800 mb-1 flex items-center gap-2">
                          <i className="fa-solid fa-graduation-cap text-purple-600"></i> Eligibility Criteria
                        </h5>
                        <p className="text-sm text-default-600">{viewingCourseModal.eligibility}</p>
                      </div>
                    )}

                    {viewingCourseModal.prerequisites && (
                      <div className="rounded-xl border border-default-200 bg-default-50/50 p-4">
                        <h5 className="font-semibold text-sm text-default-800 mb-1 flex items-center gap-2">
                          <i className="fa-solid fa-clipboard-check text-blue-600"></i> Prerequisites
                        </h5>
                        <p className="text-sm text-default-600">{viewingCourseModal.prerequisites}</p>
                      </div>
                    )}

                    {viewingCourseModal.duration && (
                      <div className="rounded-xl border border-default-200 bg-default-50/50 p-4">
                        <h5 className="font-semibold text-sm text-default-800 mb-1 flex items-center gap-2">
                          <i className="fa-solid fa-clock text-amber-600"></i> Program Duration
                        </h5>
                        <p className="text-sm text-default-600">{viewingCourseModal.duration}</p>
                      </div>
                    )}

                    {viewingCourseModal.brochureUrl && (
                      <div className="pt-2">
                        <a
                          href={viewingCourseModal.brochureUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 rounded-lg bg-blue-50 border border-blue-200 px-4 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-100 transition"
                        >
                          <i className="fa-solid fa-file-pdf text-rose-500"></i> Download Official Syllabus / Brochure PDF
                        </a>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Modal Actions */}
              <div className="flex items-center justify-between border-t border-default-200 bg-[#f8fbff] px-6 py-4">
                <button
                  type="button"
                  onClick={() => setViewingCourseModal(null)}
                  className="rounded-lg border border-default-200 bg-white px-4 py-2 text-sm font-medium text-default-700 hover:bg-default-100"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const courseName = viewingCourseModal.fullName;
                    setViewingCourseModal(null);
                    handleSelectProgram(courseName);
                  }}
                  className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 transition flex items-center gap-2"
                >
                  Apply / Enquire for this Course <i className="fa-solid fa-arrow-right"></i>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
};

export default EnquiryPortal;
