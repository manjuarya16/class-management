import { useEffect, useState, type FormEvent } from 'react';
import SearchableSelect from '@/components/SearchableSelect';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  LuArrowLeft,
  LuBellRing,
  LuBookOpen,
  LuCalendarDays,
  LuChevronRight,
  LuCheck,
  LuGraduationCap,
  LuInfo,
  LuMail,
  LuPhone,
  LuRotateCcw,
  LuUserRound,
  LuX,
} from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import { showError, showSuccess } from '@/utils/swal';
import deleteImage from '@/assets/images/delete.png';
import { closeEnquiry, convertEnquiryToAdmission, createEnquiryFollowUp, assignEnquiry, getEnquiryActivities, getEnquiryById, getEnquiryFollowUps, getEnquiryStaffOptions, reopenEnquiry, sendEnquiryFollowUpReminderEmail } from '@/store/enquiryStore';
import type { EnquiryActivityEntry, EnquiryFollowUpEntry, EnquiryStaffOption, ConvertedAdmission } from '@/interfaces/enquiryInterface';
import type { Enquiry } from './enquiryData';

const tabs = ['Overview', 'Follow-ups', 'Follow-up History', 'Activities'] as const;
type DetailTab = (typeof tabs)[number];

const getNameInitials = (name: string) => {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  return `${words[0][0]}${words.length > 1 ? words[words.length - 1][0] : ''}`.toUpperCase();
};
const followUpContactMethods = ['Call', 'WhatsApp', 'Visit', 'Email'] as const;
const followUpOutcomes = [
  'Interested',
  'Contacted',
  'Follow-up',
  'No Response',
  'Not Interested',
] as const;
const activityFieldLabels: Record<string, string> = {
  branch_id: 'Branch',
  course_id: 'Course',
  student_name: 'Student name',
  parent_name: 'Parent name',
  phone: 'Phone',
  email: 'Email',
  message: 'Message',
  preferred_contact_time: 'Preferred contact time',
  date_of_birth: 'Date of birth',
  gender: 'Gender',
  guardian_phone: 'Guardian phone',
  guardian_email: 'Guardian email',
};

const statusStyles: Record<string, string> = {
  New: 'bg-sky-100 text-sky-700',
  new: 'bg-sky-100 text-sky-700',
  contacted: 'bg-amber-100 text-amber-700',
  'Follow-up': 'bg-amber-100 text-amber-700',
  Interested: 'bg-green-100 text-green-700',
  Converted: 'bg-violet-100 text-violet-700',
  Draft: 'bg-default-100 text-default-600',
};

const applicationStatusStyles: Record<string, string> = {
  draft: 'bg-default-100 text-default-700 ring-default-200',
  submitted: 'bg-sky-50 text-sky-700 ring-sky-200',
  pending: 'bg-amber-50 text-amber-700 ring-amber-200',
  under_review: 'bg-amber-50 text-amber-700 ring-amber-200',
  approved: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  accepted: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  rejected: 'bg-red-50 text-red-700 ring-red-200',
  waitlisted: 'bg-violet-50 text-violet-700 ring-violet-200',
};

const formatApplicationStatus = (status: string): string =>
  status.replace(/[_-]+/g, ' ').replace(/\b\w/g, character => character.toUpperCase());

const isValidDateInput = (value: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};

const getFollowUpReminder = (value: string | undefined): { label: string; className: string } => {
  if (!value) return { label: 'No reminder scheduled', className: 'text-default-500' };
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return { label: 'Reminder date unavailable', className: 'text-default-500' };
  if (date < today) return { label: 'Overdue follow-up', className: 'font-semibold text-red-600' };
  if (date.getTime() === today.getTime()) return { label: 'Due today', className: 'font-semibold text-amber-600' };
  return { label: 'Upcoming follow-up', className: 'font-semibold text-primary' };
};

const isEnquiry = (value: unknown): value is Enquiry => {
  if (!value || typeof value !== 'object') return false;
  return (
    'id' in value &&
    typeof value.id === 'string' &&
    'studentName' in value &&
    typeof value.studentName === 'string' &&
    'parentName' in value &&
    typeof value.parentName === 'string' &&
    'dateOfBirth' in value &&
    typeof value.dateOfBirth === 'string' &&
    'gender' in value &&
    typeof value.gender === 'string' &&
    'previousSchool' in value &&
    typeof value.previousSchool === 'string' &&
    'previousClass' in value &&
    typeof value.previousClass === 'string' &&
    'relationship' in value &&
    typeof value.relationship === 'string' &&
    'mobile' in value &&
    typeof value.mobile === 'string' &&
    'email' in value &&
    typeof value.email === 'string' &&
    'address' in value &&
    typeof value.address === 'string' &&
    'interestedClass' in value &&
    typeof value.interestedClass === 'string' &&
    'academicYear' in value &&
    typeof value.academicYear === 'string' &&
    'source' in value &&
    typeof value.source === 'string' &&
    'priority' in value &&
    typeof value.priority === 'string' &&
    'remarks' in value &&
    typeof value.remarks === 'string' &&
    'enquiryDate' in value &&
    typeof value.enquiryDate === 'string' &&
    'assignedTo' in value &&
    typeof value.assignedTo === 'string' &&
    'nextFollowUp' in value &&
    typeof value.nextFollowUp === 'string' &&
    'status' in value &&
    typeof value.status === 'string'
  );
};

const InfoCard = ({ title, rows }: { title: string; rows: Array<[string, string]> }) => (
  <section className="rounded-lg border border-default-200 p-4">
    <h2 className="mb-3 font-semibold text-default-800">{title}</h2>
    <dl className="space-y-3">
      {rows.map(([label, value]) => (
        <div key={label} className="grid grid-cols-[minmax(110px,1fr)_2fr] gap-3 text-sm">
          <dt className="text-default-500">{label}</dt>
          <dd className="font-medium text-default-800">{value || 'Not provided'}</dd>
        </div>
      ))}
    </dl>
  </section>
);

const ConvertEnquiryModal = ({
  enquiry,
  onClose,
  onConverted,
}: {
  enquiry: Enquiry;
  onClose: () => void;
  onConverted: (application: ConvertedAdmission) => void;
}) => {
  const [studentEmail, setStudentEmail] = useState(enquiry.email || '');
  const [isConverting, setIsConverting] = useState(false);
  const [conversionError, setConversionError] = useState('');
  const handleConvert = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!enquiry.courseId || !studentEmail.trim()) {
      setConversionError('A selected course and student email are required to convert this enquiry.');
      return;
    }

    setConversionError('');
    setIsConverting(true);
    try {
      const application = await convertEnquiryToAdmission(enquiry.id, {
        course_id: enquiry.courseId,
        email: studentEmail.trim().toLowerCase(),
      });
      onConverted(application);
    } catch (error: unknown) {
      setConversionError(
        error instanceof Error ? error.message : 'Unable to convert enquiry to admission',
      );
    } finally {
      setIsConverting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center overflow-y-auto bg-black/50 p-3 sm:p-5"
      role="presentation"
      onMouseDown={event => {
        if (!isConverting && event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="convert-enquiry-title"
        className="card w-full max-w-[660px] overflow-hidden rounded-xl bg-white shadow-2xl"
      >
        <header className="flex items-start gap-3 border-b border-default-200 px-5 py-4">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-blue-100 text-primary">
            <LuGraduationCap className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id="convert-enquiry-title" className="font-semibold text-default-900">
              Convert Enquiry to Admission
            </h2>
            <p className="mt-1 text-sm text-default-500">
              Are you sure you want to convert this enquiry into an admission?
            </p>
          </div>
          <button
            type="button"
            aria-label="Close conversion dialog"
            disabled={isConverting}
            onClick={onClose}
            className="btn size-8 shrink-0 border border-default-200 bg-white text-default-600 disabled:opacity-50"
          >
            <LuX className="size-4" />
          </button>
        </header>

        <form onSubmit={handleConvert}>
          <div className="max-h-[72vh] space-y-4 overflow-y-auto px-5 py-4 sm:px-6">
            <div className="flex items-start gap-2 rounded-lg bg-blue-50 px-3 py-3 text-sm text-blue-800">
              <LuInfo className="mt-0.5 size-4 shrink-0" />
              <p>This action creates a new admission record and moves the enquiry into the admission workflow.</p>
            </div>

            <section className="grid gap-4 border-b border-default-200 pb-4 md:grid-cols-[minmax(0,1fr)_175px]">
              <div>
                <h3 className="mb-3 text-sm font-semibold text-default-900">Enquiry Details</h3>
                <dl className="grid grid-cols-[120px_minmax(0,1fr)] gap-x-3 gap-y-2 text-sm">
                  <dt className="text-default-500">Enquiry No.</dt>
                  <dd className="font-medium text-default-800">{enquiry.inquiryId || '-'}</dd>
                  <dt className="text-default-500">Student Name</dt>
                  <dd className="font-medium text-default-800">{enquiry.studentName}</dd>
                  <dt className="text-default-500">Mobile</dt>
                  <dd className="font-medium text-default-800">{enquiry.mobile || 'Not provided'}</dd>
                  <dt className="text-default-500">Email</dt>
                  <dd className="break-all font-medium text-default-800">{enquiry.email || 'Not provided'}</dd>
                  <dt className="text-default-500">Program Interested</dt>
                  <dd className="font-medium text-default-800">
                    {enquiry.courseName || enquiry.interestedClass || 'Not specified'}
                  </dd>
                  <dt className="text-default-500">Selected Branch</dt>
                  <dd className="font-medium text-default-800">{enquiry.branchName || 'Not selected'}</dd>
                  <dt className="text-default-500">Selected Batch</dt>
                  <dd className="font-medium text-default-800">{enquiry.batchName || 'No batch preference'}</dd>
                </dl>
                <label className="mt-4 block text-xs font-medium text-default-700">
                  Student Email for Login <span className="text-red-600">*</span>
                  <input
                    type="email"
                    required
                    maxLength={150}
                    autoComplete="email"
                    value={studentEmail}
                    onChange={event => setStudentEmail(event.target.value)}
                    className="form-input mt-1 w-full"
                    placeholder="student@example.com"
                  />
                  <span className="mt-1 block font-normal text-default-500">
                    {enquiry.batchId || enquiry.batchName
                      ? 'Login details will be sent to this address after conversion.'
                      : 'Login details will be sent to this address once a batch is assigned in Admissions.'}
                  </span>
                </label>
              </div>
              <div className="flex min-h-40 flex-col items-center justify-center rounded-xl bg-blue-50 px-4 py-5 text-center text-blue-700">
                <LuGraduationCap className="size-11" />
                <p className="mt-2 text-sm font-semibold">
                  Convert to Admission
                </p>
                <p className="mt-1 text-xs">
                  for {enquiry.courseName || enquiry.interestedClass || 'selected program'}
                </p>
                <p className="mt-2 text-xs">{enquiry.batchName || 'No batch preference'}</p>
              </div>
            </section>

            {conversionError && <p role="alert" className="text-sm text-red-600">{conversionError}</p>}

            <div className="flex items-start gap-2 rounded-lg bg-violet-50 px-3 py-3 text-sm text-violet-800">
              <LuInfo className="mt-0.5 size-4 shrink-0" />
              <p>The new application will be available from the Admissions workflow after conversion.</p>
            </div>
          </div>

          <footer className="flex flex-wrap justify-end gap-2 border-t border-default-200 px-5 py-4 sm:px-6">
            <button
              type="button"
              onClick={onClose}
              disabled={isConverting}
              className="btn border border-default-200 bg-white text-default-700 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isConverting || !enquiry.courseId}
              className="btn bg-primary text-white hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <LuCheck className="me-1.5 size-4" />
              {isConverting ? 'Converting...' : 'Convert to Admission'}
            </button>
          </footer>
        </form>
      </section>
    </div>
  );
};

const EnquiryDetails = () => {
  const { enquiryId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const stateEnquiry = isEnquiry(location.state) ? location.state : undefined;
  const localEnquiry = stateEnquiry?.id === enquiryId ? stateEnquiry : undefined;
  const [apiEnquiry, setApiEnquiry] = useState<Enquiry>();
  const [isLoading, setIsLoading] = useState(!localEnquiry);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [statusOverride, setStatusOverride] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<DetailTab>('Overview');
  const [isConvertModalOpen, setIsConvertModalOpen] = useState(false);
  const [isCloseConfirmationOpen, setIsCloseConfirmationOpen] = useState(false);
  const [lostReason, setLostReason] = useState('');
  const [staffOptions, setStaffOptions] = useState<EnquiryStaffOption[]>([]);
  const [isClosingEnquiry, setIsClosingEnquiry] = useState(false);
  const [isReopeningEnquiry, setIsReopeningEnquiry] = useState(false);
  const [closeError, setCloseError] = useState<string | null>(null);
  const [followUpHistory, setFollowUpHistory] = useState<EnquiryFollowUpEntry[]>([]);
  const [nextFollowUpOverride, setNextFollowUpOverride] = useState<string | null>(null);
  const [isLoadingFollowUps, setIsLoadingFollowUps] = useState(false);
  const [isSavingFollowUp, setIsSavingFollowUp] = useState(false);
  const [followUpFormErrors, setFollowUpFormErrors] = useState<Record<string, string>>({});
  const [followUpLoadError, setFollowUpLoadError] = useState<string | null>(null);
  const [followUpSaveError, setFollowUpSaveError] = useState<string | null>(null);
  const [activities, setActivities] = useState<EnquiryActivityEntry[]>([]);
  const [isLoadingActivities, setIsLoadingActivities] = useState(false);
  const [activityLoadError, setActivityLoadError] = useState<string | null>(null);
  const [isLoadingStaff, setIsLoadingStaff] = useState(false);
  const [assignmentError, setAssignmentError] = useState<string | null>(null);
  const [isSavingAssignment, setIsSavingAssignment] = useState(false);
  const [isSendingReminderEmail, setIsSendingReminderEmail] = useState(false);
  const [reminderEmailError, setReminderEmailError] = useState<string | null>(null);
  const enquiry = (apiEnquiry?.id === enquiryId ? apiEnquiry : undefined) ?? localEnquiry;
  const enquiryRecordId = enquiry?.id;
  const [assignedStaffId, setAssignedStaffId] = useState(enquiry?.assignedToId ?? '');
  const [savedAssignedStaffId, setSavedAssignedStaffId] = useState(enquiry?.assignedToId ?? '');
  const followUpFieldError = (field: string) =>
    followUpFormErrors[field] ? (
      <span
        id={`follow-up-${field}-error`}
        className="mt-1 block text-xs text-red-600"
        role="alert"
      >
        {followUpFormErrors[field]}
      </span>
    ) : null;
  const followUpFieldClass = (field: string, base = 'form-input mt-1') =>
    `${base}${followUpFormErrors[field] ? ' border-red-500 bg-red-50 focus:border-red-500' : ''}`;
  const clearFollowUpFieldError = (field: string) => {
    if (followUpFormErrors[field]) {
      setFollowUpFormErrors(current => {
        const next = { ...current };
        delete next[field];
        return next;
      });
    }
    if (followUpSaveError) setFollowUpSaveError(null);
  };

  useEffect(() => {
    let active = true;

    if (!enquiryId) {
      setIsLoading(false);
      setLoadError(null);
      return () => {
        active = false;
      };
    }

    if (!localEnquiry) {
      setIsLoading(true);
    }
    setLoadError(null);
    setIsLoadingStaff(true);
    getEnquiryStaffOptions()
      .then(options => {
        if (active) setStaffOptions(options);
      })
      .catch(() => {
        if (active) setStaffOptions([]);
      })
      .finally(() => {
        if (active) setIsLoadingStaff(false);
      });

    getEnquiryById(enquiryId)
      .then(record => {
        if (active) setApiEnquiry(record);
      })
      .catch((error: unknown) => {
        if (active && !localEnquiry) {
          setLoadError(error instanceof Error ? error.message : 'Unable to retrieve enquiry');
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [enquiryId, localEnquiry]);

  useEffect(() => {
    setAssignedStaffId(enquiry?.assignedToId ?? '');
    setSavedAssignedStaffId(enquiry?.assignedToId ?? '');
  }, [enquiry?.assignedToId]);

  useEffect(() => {
    if (!enquiryRecordId) return;

    let active = true;
    setIsLoadingFollowUps(true);
    setFollowUpHistory([]);
    setFollowUpLoadError(null);
    getEnquiryFollowUps(enquiryRecordId)
      .then(records => {
        if (active) setFollowUpHistory(records);
      })
      .catch((error: unknown) => {
        if (active) {
          setFollowUpLoadError(
            error instanceof Error ? error.message : 'Unable to retrieve follow-ups',
          );
        }
      })
      .finally(() => {
        if (active) setIsLoadingFollowUps(false);
      });

    return () => {
      active = false;
    };
  }, [enquiryRecordId]);

  useEffect(() => {
    if (!enquiryRecordId || activeTab !== 'Activities') return;

    let active = true;
    setIsLoadingActivities(true);
    setActivities([]);
    setActivityLoadError(null);
    getEnquiryActivities(enquiryRecordId)
      .then(records => {
        if (active) setActivities(records);
      })
      .catch((error: unknown) => {
        if (active) {
          setActivityLoadError(
            error instanceof Error ? error.message : 'Unable to retrieve enquiry activities',
          );
        }
      })
      .finally(() => {
        if (active) setIsLoadingActivities(false);
      });

    return () => {
      active = false;
    };
  }, [activeTab, enquiryRecordId, statusOverride]);

  if (!enquiry) {
    return (
      <>
        <PageMeta title="Enquiry Detail" />
        <main className="card p-6 text-center">
          <p className="text-sm text-default-700">
            {isLoading ? 'Loading enquiry details...' : loadError || 'Enquiry not found.'}
          </p>
          {!isLoading && (
            <Link to="/students/enquiry" className="btn btn-sm mt-4 bg-primary text-white">
              Back to Enquiries
            </Link>
          )}
        </main>
      </>
    );
  }

  const displayEnquiryId = enquiry.inquiryId || '-';
  const enquiryStatus = statusOverride ?? enquiry.status;
  const linkedAdmission = enquiry.applications?.[0];
  const assignedStaffName = savedAssignedStaffId
    ? staffOptions.find(user => user.id === savedAssignedStaffId)?.name ??
      (savedAssignedStaffId === enquiry.assignedToId ? enquiry.assignedTo : 'Assigned staff')
    : 'Unassigned';

  const handleAssignmentSave = async () => {
    if (!enquiryRecordId) {
      setAssignmentError('Unable to identify this enquiry');
      return;
    }
    setAssignmentError(null);
    setIsSavingAssignment(true);
    try {
      const updated = await assignEnquiry(enquiryRecordId, assignedStaffId || null);
      const savedId = updated.assignedToId ?? '';
      setApiEnquiry(updated);
      setAssignedStaffId(savedId);
      setSavedAssignedStaffId(savedId);
      void showSuccess(
        'Enquiry Assigned',
        assignedStaffId ? `Assigned to ${updated.assignedTo}.` : 'Enquiry assignment removed.',
      );
    } catch (error: unknown) {
      setAssignmentError(error instanceof Error ? error.message : 'Unable to assign enquiry');
    } finally {
      setIsSavingAssignment(false);
    }
  };

  const handleSendReminderEmail = async () => {
    if (!enquiryRecordId) {
      setReminderEmailError('Unable to identify this enquiry');
      return;
    }
    setReminderEmailError(null);
    setIsSendingReminderEmail(true);
    try {
      const message = await sendEnquiryFollowUpReminderEmail(enquiryRecordId);
      void showSuccess('Reminder Email Sent', message);
    } catch (error: unknown) {
      setReminderEmailError(
        error instanceof Error ? error.message : 'Unable to send reminder email',
      );
    } finally {
      setIsSendingReminderEmail(false);
    }
  };

  const handleCloseEnquiry = async () => {
    if (!enquiryRecordId) {
      setCloseError('Unable to identify this enquiry');
      return;
    }

    setCloseError(null);
    setIsClosingEnquiry(true);
    try {
      await closeEnquiry(enquiryRecordId, lostReason);
      void showSuccess('Enquiry Closed', 'Enquiry marked as lost and closed.');
      navigate('/students/enquiry');
    } catch (error: unknown) {
      setCloseError(error instanceof Error ? error.message : 'Unable to close enquiry');
    } finally {
      setIsClosingEnquiry(false);
    }
  };

  const handleReopenEnquiry = async () => {
    if (!enquiryRecordId) return;
    setIsReopeningEnquiry(true);
    try {
      const result = await reopenEnquiry(enquiryRecordId);
      setStatusOverride(result.status || 'contacted');
      void showSuccess('Enquiry Reopened', 'This enquiry has been reopened.');
    } catch (error: unknown) {
      void showError(
        'Reopen Failed',
        error instanceof Error ? error.message : 'Unable to reopen enquiry',
      );
    } finally {
      setIsReopeningEnquiry(false);
    }
  };

  const handleEnquiryConverted = (application: ConvertedAdmission) => {
    setStatusOverride('converted');
    setIsConvertModalOpen(false);
    navigate(`/students/admission/${encodeURIComponent(application.id)}`, {
      replace: true,
      state: {
        enquiryConversion: {
          emailSent: Boolean(application.emailSent),
          emailDeferred: Boolean(application.emailDeferred),
        },
      },
    });
  };

  const handleFollowUpSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    if (!enquiryRecordId) {
      setFollowUpSaveError('Unable to identify the enquiry for this follow-up');
      return;
    }

    setFollowUpSaveError(null);
    const contactMethod = followUpContactMethods.find(
      method => method === formData.get('contactMethod'),
    );
    const outcome = followUpOutcomes.find(value => value === formData.get('followUpOutcome'));
    const nextFollowUpDate = String(formData.get('nextFollowUpDate') ?? '');
    const notes = String(formData.get('discussionNotes') ?? '').trim();
    const errors: Record<string, string> = {};
    if (!contactMethod) errors.contactMethod = 'Please select a contact method';
    if (!outcome) errors.followUpOutcome = 'Please select a follow-up outcome';
    if (!nextFollowUpDate) {
      errors.nextFollowUpDate = 'Next follow-up date is required';
    } else if (!isValidDateInput(nextFollowUpDate)) {
      errors.nextFollowUpDate = 'Please enter a valid next follow-up date';
    }
    if (!notes) {
      errors.discussionNotes = 'Discussion notes are required';
    } else if (notes.length > 5000) {
      errors.discussionNotes = 'Discussion notes must be 5000 characters or fewer';
    }
    setFollowUpFormErrors(errors);
    if (!contactMethod || !outcome || Object.keys(errors).length > 0) {
      return;
    }

    setIsSavingFollowUp(true);
    try {
      const newFollowUp = await createEnquiryFollowUp(enquiryRecordId, {
        contact_method: contactMethod,
        outcome,
        next_followup_at: nextFollowUpDate,
        notes,
      });
      setFollowUpHistory(current => [newFollowUp, ...current]);
      setNextFollowUpOverride(nextFollowUpDate);
      setFollowUpFormErrors({});
      form.reset();
      void showSuccess(
        'Follow-up Saved',
        `Reminder scheduled for ${newFollowUp.nextFollowUpDate}.`,
      );
    } catch (error: unknown) {
      setFollowUpSaveError(error instanceof Error ? error.message : 'Unable to save follow-up');
    } finally {
      setIsSavingFollowUp(false);
    }
  };

  return (
    <>
      <PageMeta title={`Enquiry Detail - ${displayEnquiryId}`} />
      <main className="space-y-4">
        <section className="card p-4 sm:p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <Link
              to="/students/enquiry"
              className="btn btn-sm border border-default-200 bg-white text-default-700"
            >
              <LuArrowLeft className="me-1.5 size-4" /> Back
            </Link>
            <div className="flex flex-wrap items-center gap-2">
              {linkedAdmission ? (
                <Link
                  to={`/students/admission/${encodeURIComponent(linkedAdmission.id)}`}
                  className="btn btn-sm order-2 bg-green-600 text-white hover:bg-green-700"
                >
                  View Admission
                </Link>
              ) : enquiryStatus.toLowerCase() === 'lost' ? (
                <button
                  type="button"
                  disabled={isReopeningEnquiry}
                  onClick={() => void handleReopenEnquiry()}
                  className="btn btn-sm order-2 bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-50"
                >
                  <LuRotateCcw className="me-1.5 size-4" />
                  {isReopeningEnquiry ? 'Reopening...' : 'Reopen Enquiry'}
                </button>
              ) : enquiryStatus.toLowerCase() !== 'converted' ? (
                <button
                  type="button"
                  onClick={() => setIsConvertModalOpen(true)}
                  className="btn btn-sm order-2 bg-green-600 text-white hover:bg-green-700"
                >
                  Convert to Admission
                </button>
              ) : null}
              <p className="order-first inline-flex items-center gap-1.5 text-sm">
                <LuBellRing className="size-4 shrink-0 text-amber-500" aria-hidden="true" />
                <span className="text-default-500">Next follow-up: </span>
                {(() => {
                  const reminderDate = nextFollowUpOverride ?? enquiry.nextFollowUpInput;
                  const reminder = getFollowUpReminder(reminderDate);
                  const formattedDate = reminderDate
                    ? new Intl.DateTimeFormat('en-GB', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      }).format(new Date(`${reminderDate}T00:00:00`))
                    : '';
                  return (
                    <span className={reminder.className}>
                      {formattedDate
                        ? reminder.label === 'Upcoming follow-up'
                          ? formattedDate
                          : `${formattedDate} - ${reminder.label}`
                        : reminder.label}
                    </span>
                  );
                })()}
              </p>
              <button
                type="button"
                className="btn btn-sm order-1 border border-transparent bg-primary text-white hover:bg-primary/90 disabled:opacity-50"
                disabled={
                  isSendingReminderEmail ||
                  !(nextFollowUpOverride ?? enquiry.nextFollowUpInput) ||
                  !(enquiry.guardianEmail?.trim() || enquiry.email?.trim())
                }
                onClick={() => void handleSendReminderEmail()}
                title={
                  !(nextFollowUpOverride ?? enquiry.nextFollowUpInput)
                    ? 'Schedule a next follow-up first'
                    : !(enquiry.guardianEmail?.trim() || enquiry.email?.trim())
                      ? 'Add a student or parent/guardian email address first'
                      : 'Send a follow-up reminder by email'
                }
              >
                <LuMail className="me-1.5 size-4" />
                {isSendingReminderEmail ? 'Sending...' : 'Send Reminder'}
              </button>
              {enquiryStatus.toLowerCase() !== 'lost' && enquiryStatus.toLowerCase() !== 'converted' && (
                <button
                  type="button"
                  className="btn btn-sm order-3 bg-red-600 text-white hover:bg-red-700"
                  onClick={() => {
                    setCloseError(null);
                    setIsCloseConfirmationOpen(true);
                  }}
                >
                  Close Enquiry
                </button>
              )}
            </div>
          </div>
          {reminderEmailError && (
            <p className="mb-4 text-end text-sm text-red-600" role="alert">
              {reminderEmailError}
            </p>
          )}
          {assignmentError && (
            <p className="mb-4 text-sm text-red-600" role="alert">
              {assignmentError}
            </p>
          )}

          <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)] xl:grid-cols-[300px_minmax(0,1fr)]">
            <aside className="min-w-0 rounded-lg border border-default-200 p-4 text-center">
              <div
                role="img"
                aria-label={`${enquiry.studentName} initials`}
                className="mx-auto flex size-20 items-center justify-center rounded-full bg-primary/10 text-2xl font-semibold text-primary"
              >
                {getNameInitials(enquiry.studentName)}
              </div>
              <h1 className="mt-3 font-semibold text-default-900">{enquiry.studentName}</h1>
              <p className="text-sm text-default-500">{displayEnquiryId}</p>
              <span
                className={`mt-2 inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${statusStyles[enquiryStatus] ?? 'bg-default-100 text-default-700'}`}
              >
                {enquiryStatus}
              </span>
              <div className="mt-4 space-y-3 border-t border-default-200 pt-4 text-start text-sm">
                <a
                  href={`tel:${enquiry.mobile}`}
                  className="flex items-center gap-2 text-default-700 hover:text-primary"
                >
                  <LuPhone className="size-4 shrink-0" />
                  {enquiry.mobile || 'Phone not provided'}
                </a>
                <p className="flex items-start gap-2 text-default-700">
                  <LuCalendarDays className="size-4 shrink-0 text-default-500" />
                  <span>
                    <span className="text-default-500">Date of Birth: </span>
                    {enquiry.dateOfBirth || 'Not provided'}
                  </span>
                </p>
                <p className="flex items-start gap-2 text-default-700">
                  <LuMail className="size-4 shrink-0 text-default-500" />
                  <span className="min-w-0 break-all">
                    <span className="text-default-500">Email: </span>
                    {enquiry.email || 'Not provided'}
                  </span>
                </p>
                <p className="flex items-start gap-2 text-default-700">
                  <LuUserRound className="size-4 shrink-0 text-default-500" />
                  <span>
                    <span className="text-default-500">Gender: </span>
                    {enquiry.gender || 'Not provided'}
                  </span>
                </p>
                <p className="flex items-center gap-2 text-default-700">
                  <LuBookOpen className="size-4 shrink-0 text-default-500" />
                  Interested Class: {enquiry.interestedClass || 'Not provided'} (
                  {enquiry.academicYear || 'Year not provided'})
                </p>
                <p className="flex items-center gap-2 text-default-700">
                  <LuUserRound className="size-4 shrink-0 text-default-500" />
                  <span>
                    <span className="text-default-500">Counsellor / Staff: </span>
                    {assignedStaffName}
                  </span>
                </p>
              </div>
            </aside>

            <div className="min-w-0">
              <nav
                className="mb-4 flex flex-wrap gap-1 border-b border-default-200"
                aria-label="Enquiry detail tabs"
              >
                {tabs.map(tab => (
                  <button
                    key={tab}
                    type="button"
                    className={`border-b-2 px-3 py-2 text-sm ${
                      activeTab === tab
                        ? 'border-primary font-semibold text-primary'
                        : 'border-transparent text-default-500 hover:text-default-800'
                    }`}
                    aria-current={activeTab === tab ? 'page' : undefined}
                    onClick={() => setActiveTab(tab)}
                  >
                    {tab}
                  </button>
                ))}
              </nav>

              {activeTab === 'Overview' ? (
                <div className="space-y-4">
                  <section className="rounded-lg border border-default-200 p-4">
                    <div className="flex flex-wrap items-end gap-3">
                      <label className="block min-w-64 flex-1 text-sm font-medium text-default-700">
                        Assign Counsellor
                        <SearchableSelect
                          className="form-select mt-1 w-full border border-default-300"
                          value={assignedStaffId}
                          disabled={isLoadingStaff || isSavingAssignment}
                          onChange={event => {
                            setAssignmentError(null);
                            setAssignedStaffId(event.target.value);
                          }}
                        >
                          <option value="">Unassigned</option>
                          {staffOptions.map(user => (
                            <option key={user.id} value={user.id}>
                              {user.name}{user.designation ? ` (${user.designation})` : ''}
                            </option>
                          ))}
                        </SearchableSelect>
                      </label>
                      <button
                        type="button"
                        className="btn btn-sm bg-primary text-white"
                        disabled={
                          isLoadingStaff ||
                          isSavingAssignment ||
                          assignedStaffId === savedAssignedStaffId
                        }
                        onClick={() => void handleAssignmentSave()}
                      >
                        {isSavingAssignment ? 'Saving...' : 'Save Assignment'}
                      </button>
                      {assignedStaffId !== savedAssignedStaffId && (
                        <button
                          type="button"
                          className="btn btn-sm border border-default-200 bg-white text-default-700"
                          disabled={isSavingAssignment}
                          onClick={() => {
                            setAssignmentError(null);
                            setAssignedStaffId(savedAssignedStaffId);
                          }}
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </section>
                  <div className="space-y-4">
                    <InfoCard
                      title="Parent Information"
                      rows={[
                        ['Name', enquiry.parentName],
                        ['Guardian Phone', enquiry.guardianPhone ?? ''],
                        ['Guardian Email', enquiry.guardianEmail ?? ''],
                        ['Address', enquiry.address],
                      ]}
                    />
                  </div>
                  <InfoCard
                    title="Enquiry Summary"
                    rows={[
                      ['Course', enquiry.courseName ?? ''],
                      ['Interested Class', enquiry.interestedClass],
                      ['Branch', enquiry.branchName ?? ''],
                      ['Preferred Batch', enquiry.batchName ?? ''],
                      ['Source', (enquiry.source || 'portal').replace(/[_-]+/g, ' ')],
                      ['Assigned Counsellor', assignedStaffName],
                      ['Next Follow-up', nextFollowUpOverride || enquiry.nextFollowUp || '-'],
                      ['Preferred Contact Time', enquiry.preferredContactTime ?? ''],
                      ...(enquiry.lostReason ? [['Lost Reason', enquiry.lostReason] as [string, string]] : []),
                      [
                        'Consent Given',
                        enquiry.consentGiven === undefined
                          ? ''
                          : enquiry.consentGiven
                            ? 'Yes'
                            : 'No',
                      ],
                      ['Remarks', enquiry.remarks],
                    ]}
                  />
                  {enquiry.applications && enquiry.applications.length > 0 && (
                    <section className="rounded-lg border border-default-200 p-4">
                      <h2 className="mb-3 font-semibold text-default-800">Linked Applications</h2>
                      <div className="space-y-2">
                        {enquiry.applications.map(application => (
                          <Link
                            key={application.id}
                            to={`/students/admission/${encodeURIComponent(application.id)}`}
                            className="group block w-full min-w-0 rounded-lg border border-default-200 bg-white p-3.5 text-sm transition hover:border-primary/40 hover:bg-primary/5 focus:outline-none focus:ring-2 focus:ring-primary/30 sm:p-4"
                            aria-label={`Open admission ${application.applicationNo}`}
                          >
                            <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-medium uppercase tracking-wide text-default-500">Application number</p>
                                <p className="mt-1 break-all font-semibold leading-5 text-default-900 sm:break-normal">
                                  {application.applicationNo || 'Application number unavailable'}
                                </p>
                                <p className="mt-1 truncate text-default-600">{application.studentName}</p>
                              </div>
                              <div className="flex shrink-0 items-center justify-between gap-3 sm:justify-end">
                                <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${applicationStatusStyles[application.status.toLowerCase().replace(/[ -]/g, '_')] ?? 'bg-default-100 text-default-700 ring-default-200'}`}>
                                  {formatApplicationStatus(application.status)}
                                </span>
                                <LuChevronRight aria-hidden="true" className="size-4 text-default-400 transition group-hover:translate-x-0.5 group-hover:text-primary" />
                              </div>
                            </div>
                          </Link>
                        ))}
                      </div>
                    </section>
                  )}
                </div>
              ) : activeTab === 'Follow-ups' ? (
                <section className="rounded-lg border border-default-200 p-4">
                  <div className="max-w-3xl">
                    <form
                      noValidate
                      onSubmit={handleFollowUpSubmit}
                      onReset={() => {
                        setFollowUpFormErrors({});
                        setFollowUpSaveError(null);
                      }}
                    >
                      <h2 className="mb-4 font-semibold text-default-800">Add Follow-up</h2>
                      {followUpSaveError && (
                        <p className="mb-3 text-sm text-red-600" role="alert">
                          {followUpSaveError}
                        </p>
                      )}
                      <div className="space-y-4">
                        <fieldset
                          aria-invalid={Boolean(followUpFormErrors.contactMethod)}
                          aria-describedby={
                            followUpFormErrors.contactMethod
                              ? 'follow-up-contactMethod-error'
                              : undefined
                          }
                          onChange={() => clearFollowUpFieldError('contactMethod')}
                        >
                          <legend className="mb-2 text-sm font-medium text-default-700">
                            Contact Method
                          </legend>
                          <div className="flex flex-wrap gap-x-4 gap-y-2">
                            {followUpContactMethods.map(method => (
                              <label
                                key={method}
                                className="inline-flex items-center gap-2 text-sm text-default-700"
                              >
                                <input
                                  type="radio"
                                  name="contactMethod"
                                  value={method}
                                  className="form-radio text-primary"
                                  defaultChecked={method === followUpContactMethods[0]}
                                  required
                                  aria-required="true"
                                />
                                {method}
                              </label>
                            ))}
                          </div>
                          {followUpFieldError('contactMethod')}
                        </fieldset>

                        <label className="block text-sm font-medium text-default-700">
                          Follow-up Outcome *
                          <SearchableSelect
                            name="followUpOutcome"
                            className={followUpFieldClass('followUpOutcome')}
                            defaultValue="Interested"
                            required
                            aria-invalid={Boolean(followUpFormErrors.followUpOutcome)}
                            aria-describedby={
                              followUpFormErrors.followUpOutcome
                                ? 'follow-up-followUpOutcome-error'
                                : undefined
                            }
                            onChange={() => clearFollowUpFieldError('followUpOutcome')}
                          >
                            {followUpOutcomes.map(outcome => (
                              <option key={outcome}>{outcome}</option>
                            ))}
                          </SearchableSelect>
                          {followUpFieldError('followUpOutcome')}
                        </label>

                        <label className="block text-sm font-medium text-default-700">
                          Next Follow-up Date
                          <input
                            type="date"
                            name="nextFollowUpDate"
                            className={followUpFieldClass('nextFollowUpDate')}
                            defaultValue={nextFollowUpOverride ?? enquiry.nextFollowUpInput ?? ''}
                            required
                            aria-invalid={Boolean(followUpFormErrors.nextFollowUpDate)}
                            aria-describedby={
                              followUpFormErrors.nextFollowUpDate
                                ? 'follow-up-nextFollowUpDate-error'
                                : undefined
                            }
                            onChange={() => clearFollowUpFieldError('nextFollowUpDate')}
                          />
                          {followUpFieldError('nextFollowUpDate')}
                        </label>

                        <label className="block text-sm font-medium text-default-700">
                          Discussion Notes *
                          <textarea
                            name="discussionNotes"
                            className={followUpFieldClass(
                              'discussionNotes',
                              'form-input mt-1 min-h-24 w-full',
                            )}
                            required
                            maxLength={5000}
                            aria-invalid={Boolean(followUpFormErrors.discussionNotes)}
                            aria-describedby={
                              followUpFormErrors.discussionNotes
                                ? 'follow-up-discussionNotes-error'
                                : undefined
                            }
                            onChange={() => clearFollowUpFieldError('discussionNotes')}
                          />
                          {followUpFieldError('discussionNotes')}
                        </label>

                        <div className="flex flex-wrap gap-2">
                          <button
                            type="submit"
                            className="btn btn-sm bg-primary text-white"
                            disabled={isSavingFollowUp}
                          >
                            {isSavingFollowUp ? 'Saving...' : 'Save Follow-up'}
                          </button>
                          <button
                            type="reset"
                            className="btn btn-sm border border-default-200 bg-white text-default-700"
                            disabled={isSavingFollowUp}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    </form>
                  </div>
                </section>
              ) : activeTab === 'Follow-up History' ? (
                <section className="rounded-lg border border-default-200 p-4">
                  <h2 className="mb-4 font-semibold text-default-800">Follow-up History</h2>
                  {followUpLoadError ? (
                    <p className="text-sm text-red-600" role="alert">
                      {followUpLoadError}
                    </p>
                  ) : isLoadingFollowUps ? (
                    <p className="text-sm text-default-500">Loading follow-up history...</p>
                  ) : followUpHistory.length === 0 ? (
                    <p className="text-sm text-default-500">No follow-ups recorded yet.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-start text-sm">
                        <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                          <tr className="text-sm text-default-800">
                            <th className="px-3.5 py-3 text-start font-medium">Next Follow-up Date</th>
                            <th className="px-3.5 py-3 text-start font-medium">Contact Method</th>
                            <th className="px-3.5 py-3 text-start font-medium">Outcome</th>
                            <th className="px-3.5 py-3 text-start font-medium">Notes</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-default-100 text-sm text-default-800">
                          {followUpHistory.map(entry => (
                            <tr key={entry.id} className="text-sm text-default-800">
                              <td className="whitespace-nowrap px-3.5 py-3">{entry.nextFollowUpDate}</td>
                              <td className="whitespace-nowrap px-3.5 py-3">{entry.method}</td>
                              <td className="whitespace-nowrap px-3.5 py-3">
                                <span className="rounded bg-default-100 px-2 py-0.5 text-xs">
                                  {entry.outcome}
                                </span>
                              </td>
                              <td className="min-w-64 px-3.5 py-3">{entry.notes}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              ) : (
                <section className="rounded-lg border border-default-200 p-4">
                  <h2 className="mb-4 font-semibold text-default-800">Activities</h2>
                  {activityLoadError ? (
                    <p className="text-sm text-red-600" role="alert">
                      {activityLoadError}
                    </p>
                  ) : isLoadingActivities ? (
                    <p className="text-sm text-default-500">Loading activities...</p>
                  ) : activities.length === 0 ? (
                    <p className="text-sm text-default-500">No activities recorded yet.</p>
                  ) : (
                    <ol className="space-y-4 border-s border-default-200 ps-5">
                      {activities.map(activity => {
                        const changedFields = Array.isArray(activity.metadata.changed_fields)
                          ? activity.metadata.changed_fields.filter(
                              (field): field is string => typeof field === 'string',
                            )
                          : [];
                        const notes = activity.metadata.notes;
                        const source = activity.metadata.source;
                        const nextFollowupAt = activity.metadata.next_followup_at;
                        const applicationStatus = activity.metadata.status;
                        return (
                          <li key={activity.id} className="relative">
                            <span className="absolute -start-[25px] top-1 size-2.5 rounded-full border-2 border-white bg-primary ring-1 ring-primary" />
                            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                              <p className="text-sm font-semibold text-default-800">
                                {activity.summary}
                              </p>
                              <time className="text-xs text-default-500">
                                {activity.createdAt}
                              </time>
                            </div>
                            {activity.actorName && (
                              <p className="mt-1 text-[13px] text-default-500">
                                By {activity.actorName}
                              </p>
                            )}
                            {changedFields.length > 0 && (
                              <p className="mt-1 text-xs text-default-600">
                                Updated: {changedFields
                                  .map(field => activityFieldLabels[field] ?? field.replace(/_/g, ' '))
                                  .join(', ')}
                              </p>
                            )}
                            {typeof source === 'string' && (
                              <p className="mt-1 text-xs text-default-600">Source: {source}</p>
                            )}
                            {typeof nextFollowupAt === 'string' && (
                              <p className="mt-1 text-xs text-default-600">
                                Next follow-up: {nextFollowupAt}
                              </p>
                            )}
                            {activity.action === 'application_linked' &&
                              typeof applicationStatus === 'string' && (
                                <p className="mt-1 text-xs text-default-600">
                                  Application status: {applicationStatus}
                                </p>
                              )}
                            {typeof notes === 'string' && notes.trim() !== '' && (
                              <p className="mt-1 text-xs text-default-600">Notes: {notes}</p>
                            )}
                          </li>
                        );
                      })}
                    </ol>
                  )}
                </section>
              )}
            </div>
          </div>
        </section>
      </main>
      {isCloseConfirmationOpen && (
        <div
          className="fixed inset-0 z-80 flex items-center justify-center overflow-y-auto bg-black/50 p-3"
          role="presentation"
          onMouseDown={event => {
            if (
              !isClosingEnquiry &&
              event.target === event.currentTarget
            ) {
              setIsCloseConfirmationOpen(false);
            }
          }}
        >
          <div
            className="relative w-full max-w-sm rounded-xl border border-default-200 bg-card px-6 py-8 shadow-xl"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="close-enquiry-title"
            aria-describedby="close-enquiry-description"
          >
            <button
              type="button"
              className="absolute right-3 top-3 size-5 text-default-800"
              aria-label="Close dialog"
              disabled={isClosingEnquiry}
              onClick={() => setIsCloseConfirmationOpen(false)}
            >
              <LuX className="size-5" />
            </button>
            <div className="text-center">
              <img src={deleteImage} alt="" className="mx-auto size-12" />
              <h2
                id="close-enquiry-title"
                className="mb-1 mt-5 text-lg font-semibold text-default-800"
              >
                Are you sure?
              </h2>
              <p id="close-enquiry-description" className="text-sm font-normal text-default-500">
                Mark this enquiry as Lost and record why it did not convert.
              </p>
              <label className="mt-3 block text-left text-xs font-medium text-default-700">
                Lost Reason
                <SearchableSelect
                  className="form-input mt-1 w-full text-sm"
                  value={lostReason}
                  onChange={(e) => setLostReason(e.target.value)}
                >
                  <option value="">Select reason (optional)</option>
                  <option value="Fee too high / Budget mismatch">Fee too high / Budget mismatch</option>
                  <option value="Joined another institution">Joined another institution</option>
                  <option value="Batch timing / Schedule mismatch">Batch timing / Schedule mismatch</option>
                  <option value="Unreachable / No response">Unreachable / No response</option>
                  <option value="Dropped plan / Not interested">Dropped plan / Not interested</option>
                </SearchableSelect>
              </label>
              {closeError && (
                <p className="mt-3 text-sm text-red-600" role="alert">
                  {closeError}
                </p>
              )}
              <div className="mt-5 flex justify-center gap-2">
                <button
                  type="button"
                  className="btn bg-transparent text-danger hover:bg-danger/10"
                  disabled={isClosingEnquiry}
                  onClick={() => setIsCloseConfirmationOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn bg-danger text-white"
                  disabled={isClosingEnquiry}
                  onClick={handleCloseEnquiry}
                >
                  {isClosingEnquiry ? 'Closing...' : 'Yes, Close It!'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {isConvertModalOpen && (
        <ConvertEnquiryModal
          enquiry={{ ...enquiry, status: enquiryStatus }}
          onClose={() => setIsConvertModalOpen(false)}
          onConverted={handleEnquiryConverted}
        />
      )}
    </>
  );
};

export default EnquiryDetails;
