import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { SearchableSelect } from '@/components/SearchableSelect';
import {
  LuArrowDownUp,
  LuCheck,


  LuCircleCheck,
  LuClock3,
  LuDownload,
  LuEye,
  LuFileText,
  LuLoader,
  LuPencil,
  LuRefreshCw,
  LuSearch,
  LuTrash2,
  LuUpload,
  LuX,
} from 'react-icons/lu';
import AdmissionStats from './AdmissionStats';
import Pagination, { DEFAULT_PAGE_SIZE } from '@/components/Pagination';
import { usePermissions } from '@/utils/permissions';
import { getAdmissionApplicants, getAdmissionDocuments, getAdmissionDocumentPreviewUrl, downloadAdmissionDocument, deleteAdmissionApplication, uploadAdmissionDocument, verifyAdmissionDocument, verifyAllAdmissionDocuments, getFullPhotoUrl, updateAdmissionStatus } from '@/store/admissionStore';
import type {
  AdmissionApplicant,
  AdmissionDocument,
  AdmissionStatusFilter as StatusFilter,
  AdmissionVerificationRow as VerificationRow,
  AdmissionWorkflowStatus,
} from '@/interfaces/admissionInterface';
import { getSystemSettings, type DocumentRequirementRecord } from '@/services/systemSettingsService';
import type { AdmissionStatus } from '../admissionData';

const statusStyles: Record<AdmissionStatus, string> = {
  'Application Submitted': 'bg-sky-50 text-sky-700 border-sky-300 hover:bg-sky-100',
  'Under Review': 'bg-violet-50 text-violet-700 border-violet-300 hover:bg-violet-100',
  'Documents Verification': 'bg-amber-50 text-amber-700 border-amber-300 hover:bg-amber-100',
  Approved: 'bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100',
  Rejected: 'bg-rose-50 text-rose-700 border-rose-300 hover:bg-rose-100',
  'Admission Confirmed': 'bg-purple-50 text-purple-700 border-purple-300 hover:bg-purple-100',
  Pending: 'bg-amber-50 text-amber-700 border-amber-300',
  'Under Verification': 'bg-amber-50 text-amber-700 border-amber-300',
  'Information Requested': 'bg-orange-50 text-orange-700 border-orange-300',
  'Pending Approval': 'bg-indigo-50 text-indigo-700 border-indigo-300',
  'Registration Pending': 'bg-violet-50 text-violet-700 border-violet-300',
  'Allocation Pending': 'bg-blue-50 text-blue-700 border-blue-300',
  'Admission Completed': 'bg-purple-50 text-purple-700 border-purple-300',
  Waitlisted: 'bg-sky-50 text-sky-700 border-sky-300',
  'Fee Pending': 'bg-orange-50 text-orange-700 border-orange-300',
  Interview: 'bg-indigo-50 text-indigo-700 border-indigo-300',
  Draft: 'bg-default-50 text-default-600 border-default-300',
  'Documents Pending': 'bg-amber-50 text-amber-700 border-amber-300',
  Shortlisted: 'bg-indigo-50 text-indigo-700 border-indigo-300',
  'Fee Paid': 'bg-cyan-50 text-cyan-700 border-cyan-300',
  Admitted: 'bg-purple-50 text-purple-700 border-purple-300',
  Withdrawn: 'bg-default-50 text-default-600 border-default-300',
};

const statusToWorkflowMap: Record<string, AdmissionWorkflowStatus> = {
  'Application Submitted': 'submitted',
  'Under Review': 'under_review',
  'Documents Verification': 'documents_pending',
  Approved: 'approved',
  Rejected: 'rejected',
  'Admission Confirmed': 'admitted',
  Pending: 'submitted',
  'Under Verification': 'documents_pending',
  'Information Requested': 'documents_pending',
  'Pending Approval': 'under_review',
  'Registration Pending': 'approved',
  'Allocation Pending': 'approved',
  'Admission Completed': 'admitted',
  Waitlisted: 'under_review',
  'Fee Pending': 'approved',
  Interview: 'under_review',
  Draft: 'submitted',
  'Documents Pending': 'documents_pending',
  Shortlisted: 'under_review',
  'Fee Paid': 'fee_paid',
  Admitted: 'admitted',
  Withdrawn: 'withdrawn',
};

const statusOptions: AdmissionStatus[] = [
  'Application Submitted',
  'Under Review',
  'Approved',
  'Rejected',
  'Withdrawn',
];

const paymentStatusMeta: Record<'pending' | 'partial' | 'paid' | 'refunded', { label: string; cls: string }> = {
  pending: { label: 'Pending', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  partial: { label: 'Partially Paid', cls: 'bg-sky-50 text-sky-700 border-sky-200' },
  paid: { label: 'Paid', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  refunded: { label: 'Refunded', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
};

const isManualTransitionAllowed = (
  current: AdmissionStatus,
  target: AdmissionStatus,
  _paymentStatus: 'pending' | 'partial' | 'paid' | 'refunded',
): boolean => {
  if (current === target) return true;
  if (current === 'Rejected' || current === 'Withdrawn') return false;
  if (current === 'Application Submitted') {
    return ['Under Review', 'Approved', 'Rejected', 'Withdrawn'].includes(target);
  }
  if (current === 'Under Review') {
    return ['Approved', 'Rejected', 'Withdrawn'].includes(target);
  }
  if (current === 'Approved') {
    return ['Under Review', 'Rejected', 'Withdrawn'].includes(target);
  }
  return false;
};
const pageSize = DEFAULT_PAGE_SIZE;

const expectedDocuments = [
  { key: 'student-photo', label: 'Student Photograph' },
  { key: 'birth-certificate', label: 'Birth Certificate' },
  { key: 'transfer-certificate', label: 'Transfer Certificate' },
  { key: 'address-proof', label: 'Address Proof' },
];

const normalizeDocumentTypeKey = (value: string): string =>
  value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'other_document';

const formatDocumentTypeLabel = (value: string): string =>
  value
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, char => char.toUpperCase());

const getStoredDocumentType = (document: AdmissionDocument): string | undefined => {
  if (document.documentType) return document.documentType;
  const parts = document.storageKey.replace(/^\/+/, '').split('/');
  return parts.length >= 4 ? parts[2] : undefined;
};

const getDocumentCategory = (document: AdmissionDocument): string | null => {
  const fileName = document.fileName.toLowerCase();
  const storedType = getStoredDocumentType(document);
  if (storedType === 'student_photo' || /(photo|portrait)/.test(fileName)) return 'student-photo';
  if (/(birth[-_ ]?certificate|certificate[-_ ]?of[-_ ]?birth)/.test(fileName)) return 'birth-certificate';
  if (/transfer[-_ ]?(certificate|document)/.test(fileName) || storedType === 'transfer_certificate') {
    return 'transfer-certificate';
  }
  if (/(address|residence|utility)[-_ ]?(proof|bill|document)?/.test(fileName)) return 'address-proof';
  return null;
};

const getDocumentLabel = (document: AdmissionDocument): string => {
  const storedType = getStoredDocumentType(document);
  const labels: Record<string, string> = {
    identity_proof: 'Identity Proof',
    academic_record: 'Marksheet / Academic Record',
    marksheet: 'Academic Marksheet / Certificate',
    transfer_certificate: 'Transfer / Leaving Certificate',
    student_photo: 'Student Photo',
    other_document: 'Other Document',
  };
  if (storedType && labels[storedType]) return labels[storedType];
  if (storedType) return formatDocumentTypeLabel(storedType);
  return document.fileName;
};

const makeVerificationRows = (
  documents: AdmissionDocument[],
  configuredRequirements: DocumentRequirementRecord[],
): VerificationRow[] => {
  if (configuredRequirements.length > 0) {
    const matchedKeys = new Set<string>();
    const configuredRows = configuredRequirements.flatMap<VerificationRow>(req => {
      const reqKey = normalizeDocumentTypeKey(req.name);
      const matches = documents.filter(doc => {
        const storedType = getStoredDocumentType(doc) || '';
        const storedTypeKey = storedType ? normalizeDocumentTypeKey(storedType) : '';
        const fileNameNorm = normalizeDocumentTypeKey(doc.fileName);
        return (
          (storedTypeKey && (storedTypeKey === reqKey || storedType.toLowerCase() === req.name.toLowerCase())) ||
          fileNameNorm.includes(reqKey)
        );
      });
      matches.forEach(doc => matchedKeys.add(doc.storageKey));
      return matches.length
        ? matches.map(document => ({
            key: document.storageKey,
            label: req.name,
            isMandatory: req.is_mandatory,
            document,
          }))
        : [{ key: `req-${req.id}`, label: req.name, isMandatory: req.is_mandatory, document: null }];
    });

    const uncategorized = documents.filter(doc => !matchedKeys.has(doc.storageKey));
    return [
      ...configuredRows,
      ...uncategorized.map(document => ({
        key: document.storageKey,
        label: getDocumentLabel(document),
        document,
      })),
    ];
  }

  const rows = expectedDocuments.flatMap<VerificationRow>(({ key, label }) => {
    const matches = documents.filter(document => getDocumentCategory(document) === key);
    return matches.length
      ? matches.map(document => ({ key: document.storageKey, label, document }))
      : [{ key, label, document: null }];
  });
  const expectedKeys = new Set(expectedDocuments.map(item => item.key));
  const uncategorized = documents.filter(document => !expectedKeys.has(getDocumentCategory(document) ?? ''));
  return [
    ...rows,
    ...uncategorized.map(document => ({
      key: document.storageKey,
      label: getDocumentLabel(document),
      document,
    })),
  ];
};

const documentType = (document: AdmissionDocument): string => {
  const extension = document.fileName.split('.').pop();
  if (extension && extension !== document.fileName) return extension.toUpperCase();
  if (document.mimeType.startsWith('image/')) return 'IMAGE';
  if (document.mimeType === 'application/pdf') return 'PDF';
  return document.mimeType.split('/').pop()?.toUpperCase() || 'FILE';
};

const DocumentPreview = ({
  document,
  onClose,
}: {
  document: AdmissionDocument;
  onClose: () => void;
}) => {
  const previewUrl = getAdmissionDocumentPreviewUrl(document.storageKey);
  const [isChecking, setIsChecking] = useState(true);
  const [previewError, setPreviewError] = useState('');

  useEffect(() => {
    let active = true;
    if (!previewUrl) {
      setPreviewError('A preview URL is not available for this document.');
      setIsChecking(false);
      return () => {
        active = false;
      };
    }

    fetch(previewUrl, { method: 'HEAD' })
      .then(response => {
        if (!response.ok) throw new Error('The uploaded file is not available to preview.');
      })
      .catch((error: unknown) => {
        if (active) {
          setPreviewError(
            error instanceof Error ? error.message : 'The uploaded file is not available to preview.',
          );
        }
      })
      .finally(() => {
        if (active) setIsChecking(false);
      });

    return () => {
      active = false;
    };
  }, [previewUrl]);

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/50 p-4" role="presentation">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="admission-document-preview-title"
        className="card w-full max-w-3xl overflow-hidden shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-default-200 px-5 py-4">
          <div className="min-w-0">
            <h2 id="admission-document-preview-title" className="font-semibold text-default-900">
              Document Preview
            </h2>
            <p className="truncate text-sm text-default-500">{document.fileName}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close preview" className="rounded-lg p-1.5 text-default-500 hover:bg-default-100 hover:text-default-800">
            <LuX className="size-4" />
          </button>
        </div>
        <div className="flex min-h-64 items-center justify-center bg-default-50 p-4">
          {isChecking ? (
            <p className="text-sm text-default-500">Checking document preview...</p>
          ) : previewError ? (
            <div className="max-w-lg text-center">
              <LuFileText className="mx-auto mb-2 size-8 text-default-400" />
              <p role="alert" className="text-sm font-medium text-default-700">{previewError}</p>
              <p className="mt-1 text-xs text-default-500">
                The application currently contains this document&apos;s metadata, but the file content may not have been uploaded.
              </p>
            </div>
          ) : document.mimeType.startsWith('image/') ? (
            <img src={previewUrl ?? undefined} alt={document.fileName} className="max-h-[65vh] max-w-full object-contain" />
          ) : document.mimeType === 'application/pdf' ? (
            <iframe title={document.fileName} src={previewUrl ?? undefined} className="h-[65vh] w-full rounded border border-default-200 bg-white" />
          ) : (
            <a href={previewUrl ?? undefined} target="_blank" rel="noreferrer" className="btn border border-default-200 bg-white text-default-700">
              Open {documentType(document)} in a new tab
            </a>
          )}
        </div>
        <div className="flex justify-end border-t border-default-200 px-5 py-3">
          <button type="button" onClick={onClose} className="btn border border-default-200 bg-white text-default-700">
            Close
          </button>
        </div>
      </section>
    </div>
  );
};

export const DocumentVerificationModal = ({
  applicant,
  onClose,
  inline = false,
  onDocumentsUpdated,
}: {
  applicant: AdmissionApplicant;
  onClose: () => void;
  inline?: boolean;
  onDocumentsUpdated?: () => void;
}) => {
  const [documents, setDocuments] = useState<AdmissionDocument[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isMarkingAll, setIsMarkingAll] = useState(false);
  const [updatingKey, setUpdatingKey] = useState<string | null>(null);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [previewDocument, setPreviewDocument] = useState<AdmissionDocument | null>(null);
  const [rejectingKey, setRejectingKey] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [uploadDocType, setUploadDocType] = useState('identity_proof');
  const [uploadTitle, setUploadTitle] = useState('');
  const [isUploadingDoc, setIsUploadingDoc] = useState(false);
  const [configuredRequirements, setConfiguredRequirements] = useState<DocumentRequirementRecord[]>([]);

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setErrorMessage('');
    Promise.allSettled([getAdmissionDocuments(applicant.id), getSystemSettings()])
      .then(([docsResult, settingsResult]) => {
        if (!active) return;
        if (docsResult.status === 'fulfilled') {
          setDocuments(docsResult.value);
        } else {
          const reason = docsResult.reason;
          setErrorMessage(
            reason instanceof Error ? reason.message : 'Unable to load applicant documents',
          );
        }

        if (settingsResult.status === 'fulfilled') {
          const filtered = (settingsResult.value.document_requirements || [])
            .filter(
              req =>
                (req.applies_to ?? 'admission') === 'admission' &&
                (!req.course_id || !applicant.courseId || req.course_id === applicant.courseId),
            )
            .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
          setConfiguredRequirements(filtered);
          if (filtered.length > 0) {
            setUploadDocType(normalizeDocumentTypeKey(filtered[0].name));
          }
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [applicant.id, applicant.courseId]);

  const uploadDocTypeOptions = useMemo(() => {
    if (configuredRequirements.length === 0) {
      return [
        { value: 'identity_proof', label: 'Identity Proof (Aadhaar / ID)' },
        { value: 'marksheet', label: 'Academic Marksheet / Certificate' },
        { value: 'transfer_certificate', label: 'Transfer / Leaving Certificate' },
        { value: 'student_photo', label: 'Student Photo' },
        { value: 'other_document', label: 'Other Document' },
      ];
    }
    const seen = new Set<string>();
    const options: Array<{ value: string; label: string }> = [];
    configuredRequirements.forEach(req => {
      const value = normalizeDocumentTypeKey(req.name);
      if (seen.has(value)) return;
      seen.add(value);
      options.push({
        value,
        label: req.is_mandatory ? `${req.name} *` : req.name,
      });
    });
    if (!seen.has('other_document')) {
      options.push({ value: 'other_document', label: 'Other Document' });
    }
    return options;
  }, [configuredRequirements]);

  const rows = makeVerificationRows(documents, configuredRequirements);
  const allVerified = documents.length > 0 &&
    documents.every(document => document.verification.toLowerCase() === 'verified');

  const verifyOne = async (document: AdmissionDocument) => {
    setUpdatingKey(document.storageKey);
    setErrorMessage('');
    try {
      await verifyAdmissionDocument(applicant.id, document.storageKey, 'verified');
      setDocuments(current =>
        current.map(item =>
          item.storageKey === document.storageKey ? { ...item, verification: 'verified', reviewerNote: '' } : item,
        ),
      );
      setRejectingKey(null);
      setRejectReason('');
      onDocumentsUpdated?.();
    } catch (error: unknown) {
      setErrorMessage(error instanceof Error ? error.message : 'Unable to verify document');
    } finally {
      setUpdatingKey(null);
    }
  };

  const rejectOne = async (document: AdmissionDocument) => {
    const note = rejectReason.trim();
    if (!note) {
      setErrorMessage('Please enter a reason for rejecting this document.');
      return;
    }
    setUpdatingKey(document.storageKey);
    setErrorMessage('');
    try {
      await verifyAdmissionDocument(applicant.id, document.storageKey, 'rejected', note);
      setDocuments(current =>
        current.map(item =>
          item.storageKey === document.storageKey ? { ...item, verification: 'rejected', reviewerNote: note } : item,
        ),
      );
      setRejectingKey(null);
      setRejectReason('');
      onDocumentsUpdated?.();
    } catch (error: unknown) {
      setErrorMessage(error instanceof Error ? error.message : 'Unable to reject document');
    } finally {
      setUpdatingKey(null);
    }
  };

  const downloadOne = async (document: AdmissionDocument) => {
    setDownloadingKey(document.storageKey);
    setErrorMessage('');
    try {
      await downloadAdmissionDocument(document);
    } catch (error: unknown) {
      setErrorMessage(error instanceof Error ? error.message : 'Unable to download document');
    } finally {
      setDownloadingKey(null);
    }
  };

  const verifyAll = async () => {
    setIsMarkingAll(true);
    setErrorMessage('');
    try {
      await verifyAllAdmissionDocuments(applicant.id);
      setDocuments(current => current.map(document => ({ ...document, verification: 'verified', reviewerNote: '' })));
      setRejectingKey(null);
      onDocumentsUpdated?.();
    } catch (error: unknown) {
      setErrorMessage(error instanceof Error ? error.message : 'Unable to verify all documents');
    } finally {
      setIsMarkingAll(false);
    }
  };

  const handleUploadDoc = async (file: File | undefined) => {
    if (!file) return;
    const targetTitle = (uploadTitle.trim() || file.name).trim();
    const normalizedTargetType = normalizeDocumentTypeKey(uploadDocType);
    const hasDuplicateType =
      normalizedTargetType !== 'other_document' &&
      documents.some(
        doc =>
          doc.verification.toLowerCase() !== 'rejected' &&
          normalizeDocumentTypeKey(getStoredDocumentType(doc) || '') === normalizedTargetType,
      );
    if (hasDuplicateType) {
      setErrorMessage('A document for this document type is already uploaded.');
      return;
    }

    const hasDuplicateFileName = documents.some(
      doc =>
        doc.verification.toLowerCase() !== 'rejected' &&
        doc.fileName.trim().toLowerCase() === targetTitle.toLowerCase(),
    );
    if (hasDuplicateFileName) {
      setErrorMessage('A document with this file name is already uploaded.');
      return;
    }

    setIsUploadingDoc(true);
    setErrorMessage('');
    try {
      await uploadAdmissionDocument(applicant.id, file, uploadDocType, targetTitle);
      setUploadTitle('');
      const refreshed = await getAdmissionDocuments(applicant.id);
      setDocuments(refreshed);
      onDocumentsUpdated?.();
    } catch (error: unknown) {
      setErrorMessage(error instanceof Error ? error.message : 'Unable to upload document');
    } finally {
      setIsUploadingDoc(false);
    }
  };

  return (
    <>
      <div
        className={inline ? 'w-full' : 'fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-3 sm:p-5'}
        role={inline ? undefined : 'presentation'}
      >
        <section
          role={inline ? undefined : 'dialog'}
          aria-modal={inline ? undefined : true}
          aria-labelledby="admission-document-verification-title"
          className={`${inline ? 'w-full bg-transparent shadow-none' : 'card max-h-[92vh] w-full max-w-3xl overflow-y-auto shadow-xl'}`}
        >
          <header className={`flex items-center justify-between gap-3 border-b border-default-200 ${inline ? 'px-0 py-4' : 'px-5 py-4'}`}>
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="admission-document-verification-title" className="text-lg font-semibold text-default-900">
                Document Verification
              </h2>
              <span className="rounded bg-pink-500 px-2 py-1 text-xs font-semibold text-white">
                {applicant.applicationNo}
              </span>
            </div>
            {!inline && (
              <button type="button" onClick={onClose} aria-label="Close document verification" className="btn size-9 rounded-full bg-default-100 text-default-500 hover:bg-default-200">
                <LuX className="size-4" />
              </button>
            )}
          </header>

          <div className={inline ? 'py-4' : 'px-5 py-4'}>
            <p className="mb-4 text-sm text-default-500">
              {inline
                ? 'Review each uploaded document. Preview, download, and verify the files below.'
                : 'Review each uploaded document and mark it as verified.'}
            </p>
            {errorMessage && (
              <div role="alert" className="mb-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {errorMessage}
              </div>
            )}
            <div className="mb-4 rounded-lg border border-default-200 bg-default-50/70 p-3">
              <p className="mb-2 text-xs font-semibold text-default-700">Upload New Document</p>
              <div className="flex flex-wrap items-center gap-2">
                <SearchableSelect
                  aria-label="Document type"
                  value={uploadDocType}
                  onChange={e => setUploadDocType(e.target.value)}
                  className="rounded-md border border-default-200 bg-white ps-3 pe-8.5 py-1.5 text-xs text-default-700 outline-none focus:border-primary"
                >
                  {uploadDocTypeOptions.map(option => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </SearchableSelect>
                <input
                  type="text"
                  value={uploadTitle}
                  onChange={e => setUploadTitle(e.target.value)}
                  placeholder="Document title (optional)"
                  className="flex-1 min-w-[160px] rounded-md border border-default-200 bg-white px-2.5 py-1.5 text-xs text-default-800 outline-none focus:border-primary"
                />
                <label className="btn btn-sm inline-flex cursor-pointer items-center gap-1.5 bg-primary text-white hover:bg-primary/90">
                  <LuUpload className="size-3.5" />
                  <span>{isUploadingDoc ? 'Uploading...' : 'Upload Document'}</span>
                  <input
                    type="file"
                    className="hidden"
                    disabled={isUploadingDoc}
                    accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.webp"
                    onChange={e => {
                      const selected = e.target.files?.[0];
                      e.target.value = '';
                      void handleUploadDoc(selected);
                    }}
                  />
                </label>
              </div>
            </div>
            {isLoading ? (
              <div className="rounded-lg border border-default-200 px-4 py-8 text-center text-sm text-default-500">
                Loading documents...
              </div>
            ) : (
              <div className="overflow-hidden rounded-lg border border-default-200">
                {rows.map((row: VerificationRow, index) => {
                  const document = row.document;
                  const verified = document?.verification.toLowerCase() === 'verified';
                  const rejected = document?.verification.toLowerCase() === 'rejected';
                  const isRejecting = Boolean(document && rejectingKey === document.storageKey);
                  const categoryColor = [
                    'text-pink-500 bg-pink-50',
                    'text-blue-500 bg-blue-50',
                    'text-amber-500 bg-amber-50',
                    'text-rose-500 bg-rose-50',
                  ][index % 4];

                  return (
                    <div
                      key={row.key}
                      className={`px-4 py-3 ${
                        index < rows.length - 1 ? 'border-b border-default-200' : ''
                      }`}
                    >
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className={`flex size-8 shrink-0 items-center justify-center rounded ${categoryColor}`}>
                            <LuFileText className="size-4" />
                          </span>
                          <div className="min-w-0">
                            <p className="flex items-center gap-1.5 truncate text-sm font-semibold text-default-700">
                              <span className="truncate">{row.label}</span>
                              {row.isMandatory && (
                                <span className="rounded bg-rose-50 px-1.5 py-0.5 text-xs font-semibold text-rose-600">
                                  Required
                                </span>
                              )}
                            </p>
                            <p className="text-xs text-default-500">
                              {document
                                ? `${document.fileName} · ${documentType(document)} · ${document.uploadedAt}`
                                : 'Not uploaded'}
                            </p>
                            {rejected && document?.reviewerNote && (
                              <p className="mt-1 text-xs font-medium text-rose-600">
                                Rejected: {document.reviewerNote}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
                          {document ? (
                            <>
                              <button
                                type="button"
                                onClick={() => setPreviewDocument(document)}
                                className="btn btn-sm border border-default-200 bg-white text-default-700"
                              >
                                <LuEye className="me-1.5 size-4" />Preview
                              </button>
                              <button
                                type="button"
                                disabled={downloadingKey === document.storageKey}
                                onClick={() => void downloadOne(document)}
                                className="btn btn-sm border border-default-200 bg-white text-default-700 disabled:opacity-60"
                              >
                                <LuDownload className="me-1.5 size-4" />
                                {downloadingKey === document.storageKey ? 'Downloading...' : 'Download'}
                              </button>
                              {verified ? (
                                <span className="inline-flex items-center gap-1 rounded bg-green-50 px-2 py-1 text-xs font-semibold text-green-700">
                                  <LuCircleCheck className="size-3.5" />Verified
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  disabled={updatingKey === document.storageKey || isMarkingAll}
                                  onClick={() => void verifyOne(document)}
                                  className="btn btn-sm bg-green-600 text-white hover:bg-green-700 disabled:opacity-60"
                                >
                                  {updatingKey === document.storageKey ? (
                                    <LuClock3 className="me-1.5 size-4 animate-spin" />
                                  ) : (
                                    <LuCheck className="me-1.5 size-4" />
                                  )}
                                  Verify
                                </button>
                              )}
                              {rejected ? (
                                <span className="inline-flex items-center gap-1 rounded bg-rose-50 px-2 py-1 text-xs font-semibold text-rose-700">
                                  <LuX className="size-3.5" />Rejected
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  disabled={updatingKey === document.storageKey || isMarkingAll}
                                  onClick={() => {
                                    setRejectingKey(isRejecting ? null : document.storageKey);
                                    setRejectReason(document.reviewerNote || '');
                                  }}
                                  className="btn btn-sm border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                                >
                                  <LuX className="me-1 size-3.5" />Reject
                                </button>
                              )}
                            </>
                          ) : (
                            <span className="rounded bg-rose-50 px-2 py-1 text-xs font-semibold text-rose-600">
                              Missing
                            </span>
                          )}
                        </div>
                      </div>
                      {isRejecting && document && (
                        <div className="mt-3 flex flex-col gap-2 rounded-lg border border-rose-200 bg-rose-50/70 p-3 sm:flex-row sm:items-center">
                          <input
                            type="text"
                            value={rejectReason}
                            onChange={event => setRejectReason(event.target.value)}
                            placeholder="Reason for rejecting (e.g., blurry photo, expired ID, mismatch)..."
                            className="form-input flex-1 text-xs"
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={updatingKey === document.storageKey}
                              onClick={() => void rejectOne(document)}
                              className="btn btn-sm bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-60"
                            >
                              {updatingKey === document.storageKey ? 'Saving...' : 'Confirm Reject & Notify'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRejectingKey(null);
                                setRejectReason('');
                              }}
                              className="btn btn-sm border border-default-200 bg-white text-default-700"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {!inline && (
            <footer className="flex flex-wrap justify-end gap-2 border-t border-default-200 px-5 py-4">
              <button type="button" onClick={onClose} className="btn border border-default-200 bg-default-50 text-default-700">
                Close
              </button>
              <button
                type="button"
                disabled={isLoading || isMarkingAll || documents.length === 0 || allVerified}
                onClick={() => void verifyAll()}
                className="btn bg-pink-500 text-white hover:bg-pink-600 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <LuCheck className="me-1.5 size-4" />
                {isMarkingAll ? 'Verifying...' : allVerified ? 'All Verified' : 'Mark All Verified'}
              </button>
            </footer>
          )}
        </section>
      </div>
      {previewDocument && (
        <DocumentPreview document={previewDocument} onClose={() => setPreviewDocument(null)} />
      )}
    </>
  );
};

const AdmissionDetails = ({ toolbarActions }: { toolbarActions?: ReactNode }) => {
  const [applicants, setApplicants] = useState<AdmissionApplicant[]>([]);
  const { can } = usePermissions();
  const canEditAdmission = can('students.admission', 'can_edit');
  const canDeleteAdmission = can('students.admission', 'can_delete');
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('All');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<'All' | 'pending' | 'partial' | 'paid' | 'refunded'>('All');
  const [allocationTab, setAllocationTab] = useState<'all' | 'assigned' | 'unassigned'>('all');
  const [sortNewestFirst, setSortNewestFirst] = useState(true);
  const [page, setPage] = useState(1);
  const visibleColumns = {
    applicant: true,
    status: true,
    parent: true,
    appliedDate: true,
  };
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [admissionToDelete, setAdmissionToDelete] = useState<AdmissionApplicant | null>(null);
  const [isDeletingAdmission, setIsDeletingAdmission] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteNotice, setDeleteNotice] = useState<string | null>(null);
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null);
  const [statusChangeNotice, setStatusChangeNotice] = useState<{ id: string; text: string; isError?: boolean } | null>(null);

  const handleStatusChange = async (applicantId: string, applicantName: string, newStatus: AdmissionStatus) => {
    const workflowVal = statusToWorkflowMap[newStatus] || 'submitted';
    setUpdatingStatusId(applicantId);
    setStatusChangeNotice(null);
    try {
      await updateAdmissionStatus(applicantId, workflowVal, `Status changed to ${newStatus} via admission listing`);
      setApplicants(current =>
        current.map(item =>
          item.id === applicantId
            ? { ...item, status: newStatus, rawStatus: workflowVal }
            : item,
        ),
      );
      setStatusChangeNotice({
        id: applicantId,
        text: `Status for ${applicantName} updated to "${newStatus}"`,
      });
      setTimeout(() => {
        setStatusChangeNotice(prev => (prev?.id === applicantId ? null : prev));
      }, 4000);
    } catch (error: unknown) {
      setStatusChangeNotice({
        id: applicantId,
        text: error instanceof Error ? error.message : 'Failed to update status',
        isError: true,
      });
    } finally {
      setUpdatingStatusId(null);
    }
  };

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setLoadError(null);
    getAdmissionApplicants()
      .then(records => {
        if (active) setApplicants(records);
      })
      .catch((error: unknown) => {
        if (active) {
          setLoadError(
            error instanceof Error ? error.message : 'Unable to retrieve admission applications',
          );
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [refreshKey]);

  const assignedCount = useMemo(
    () => applicants.filter(applicant => Boolean(applicant.courseId && applicant.batchId)).length,
    [applicants],
  );
  const unassignedCount = applicants.length - assignedCount;

  const filteredApplicants = useMemo(() => {
    const query = search.trim().toLowerCase();
    return applicants
      .filter(applicant => {
        const isAssigned = Boolean(applicant.courseId && applicant.batchId);
        const matchesTab =
          allocationTab === 'all' ||
          (allocationTab === 'assigned' && isAssigned) ||
          (allocationTab === 'unassigned' && !isAssigned);
        const matchesSearch =
          !query ||
          [
            applicant.id,
            applicant.applicationNo,
            applicant.name,
            applicant.gender,
            applicant.classApplied,
            applicant.parent,
            applicant.parentPhone,
            applicant.studentPhone,
            applicant.studentEmail,
          ].some(value => value.toLowerCase().includes(query));
        const matchesStatus = statusFilter === 'All' || applicant.status === statusFilter;
        const matchesPaymentStatus =
          paymentStatusFilter === 'All' || applicant.paymentStatus === paymentStatusFilter;
        return matchesTab && matchesSearch && matchesStatus && matchesPaymentStatus;
      })
      .sort((a, b) =>
        sortNewestFirst
          ? b.appliedAt.localeCompare(a.appliedAt)
          : a.appliedAt.localeCompare(b.appliedAt)
      );
  }, [allocationTab, applicants, paymentStatusFilter, search, sortNewestFirst, statusFilter]);


  const pageApplicants = filteredApplicants.slice((page - 1) * pageSize, page * pageSize);
  const selectedVisible = pageApplicants.length > 0 && pageApplicants.every(applicant => selectedIds.includes(applicant.id));

  const toggleSelectAll = () => {
    setSelectedIds(current =>
      selectedVisible
        ? current.filter(id => !pageApplicants.some(applicant => applicant.id === id))
        : [...new Set([...current, ...pageApplicants.map(applicant => applicant.id)])]
    );
  };

  const toggleApplicant = (id: string) => {
    setSelectedIds(current =>
      current.includes(id) ? current.filter(selectedId => selectedId !== id) : [...current, id]
    );
  };

  const confirmDeleteAdmission = async () => {
    if (!admissionToDelete) return;

    setDeleteError(null);
    setIsDeletingAdmission(true);
    try {
      const message = await deleteAdmissionApplication(admissionToDelete.id);
      setApplicants(current => current.filter(applicant => applicant.id !== admissionToDelete.id));
      setSelectedIds(current => current.filter(id => id !== admissionToDelete.id));
      setDeleteNotice(message);
      setAdmissionToDelete(null);
    } catch (error: unknown) {
      setDeleteError(error instanceof Error ? error.message : 'Unable to delete admission');
    } finally {
      setIsDeletingAdmission(false);
    }
  };

  const setStatus = (status: StatusFilter) => {
    setStatusFilter(status);
    setPage(1);
  };

  return (
    <>
    <AdmissionStats applicants={applicants} isLoading={isLoading} hasError={Boolean(loadError)} />
    <div className="card overflow-hidden">
      {deleteNotice && (
        <div role="status" className="border-b border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
          {deleteNotice}
        </div>
      )}
      {statusChangeNotice && (
        <div
          role="status"
          className={`flex items-center justify-between border-b px-4 py-2.5 text-sm transition-all ${
            statusChangeNotice.isError
              ? 'border-red-200 bg-red-50 text-red-700'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          <span>{statusChangeNotice.text}</span>
          <button
            type="button"
            onClick={() => setStatusChangeNotice(null)}
            className="text-xs font-semibold underline hover:opacity-80"
          >
            Dismiss
          </button>
        </div>
      )}
      <div className="border-b border-default-200 px-4 py-4 space-y-3">
        <div className="flex flex-wrap xl:flex-nowrap items-center justify-between gap-2">
          <div className="flex flex-wrap lg:flex-nowrap items-center gap-2">
            <label className="relative w-full sm:w-56 xl:w-64 shrink-0">
              <LuSearch className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-default-400" />
              <input
                type="search"
                className="w-full rounded-lg border border-default-200 py-2 ps-9 pe-3 text-sm text-default-800 placeholder-default-400 outline-none focus:border-primary"
                placeholder="Search applicant, application..."
                value={search}
                onChange={event => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
              />
            </label>

            <SearchableSelect
              aria-label="Filter by application status"
              className="rounded-lg border border-default-200 bg-white px-3 py-2 text-sm text-default-700 outline-none focus:border-primary"
              style={{ width: '10.5rem' }}
              value={statusFilter}
              onChange={event => setStatus(event.target.value as StatusFilter)}
            >
              <option value="All">All statuses</option>
              {statusOptions.map(status => (
                <option key={status} value={status}>{status}</option>
              ))}
            </SearchableSelect>

            <SearchableSelect
              aria-label="Filter by payment status"
              className="rounded-lg border border-default-200 bg-white px-3 py-2 text-sm text-default-700 outline-none focus:border-primary"
              style={{ width: '10rem' }}
              value={paymentStatusFilter}
              onChange={event => {
                setPaymentStatusFilter(event.target.value as 'All' | 'pending' | 'partial' | 'paid' | 'refunded');
                setPage(1);
              }}
            >
              <option value="All">All payments</option>
              <option value="pending">Pending</option>
              <option value="partial">Partially Paid</option>
              <option value="paid">Paid</option>
              <option value="refunded">Refunded</option>
            </SearchableSelect>
          </div>

          <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setRefreshKey(current => current + 1)}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50 disabled:opacity-50 whitespace-nowrap"
            >
              <LuRefreshCw className={`size-4 ${isLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            {toolbarActions}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-default-100">
          {(
            [
              { key: 'all', label: 'All Admissions', count: applicants.length },
              { key: 'assigned', label: 'Course & Batch Assigned', count: assignedCount },
              { key: 'unassigned', label: 'Not Assigned Course & Batch Yet', count: unassignedCount },
            ] as const
          ).map(tab => {
            const active = allocationTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setAllocationTab(tab.key);
                  setPage(1);
                }}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-sm font-medium transition ${
                  active
                    ? 'bg-primary text-white shadow-2xs'
                    : 'text-default-700 hover:bg-default-100'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`inline-flex min-w-6 items-center justify-center rounded-full px-2 py-0.5 text-xs font-semibold ${
                    active ? 'bg-white/20 text-white' : 'bg-default-100 text-default-700'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-start text-sm">
          <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
            <tr className="whitespace-nowrap text-sm font-semibold uppercase tracking-wide text-default-500">
              <th className="w-10 px-3 py-3 text-center">
                <input
                  type="checkbox"
                  className="form-checkbox"
                  aria-label="Select all applicants on this page"
                  checked={selectedVisible}
                  onChange={toggleSelectAll}
                />
              </th>
              {visibleColumns.applicant && <th className="px-3 py-3 text-start">Applicant</th>}
              {visibleColumns.status && <th className="px-3 py-3 text-start">Status</th>}
              {visibleColumns.status && <th className="px-3 py-3 text-start">Payment</th>}
              {visibleColumns.parent && <th className="px-3 py-3 text-start">Parent</th>}
              {visibleColumns.appliedDate && (
                <th className="px-3 py-3 text-start">
                  <button type="button" onClick={() => setSortNewestFirst(current => !current)} className="inline-flex items-center gap-1">
                    Applied Date <LuArrowDownUp className="size-3" />
                  </button>
                </th>
              )}
              <th className="px-3 py-3 text-end">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-default-100 text-sm text-default-800">
            {isLoading ? (
              <tr>
                <td
                  colSpan={Object.values(visibleColumns).filter(Boolean).length + 2}
                  className="px-4 py-12 text-center text-sm text-default-500"
                >
                  Loading admission applications...
                </td>
              </tr>
            ) : loadError ? (
              <tr>
                <td
                  colSpan={Object.values(visibleColumns).filter(Boolean).length + 2}
                  className="px-4 py-12 text-center text-sm text-red-600"
                  role="alert"
                >
                  {loadError}
                </td>
              </tr>
            ) : pageApplicants.map(applicant => (
              <tr key={applicant.id} className="whitespace-nowrap text-sm text-default-700 hover:bg-default-50">
                <td className="px-3 py-3 text-center">
                  <input
                    type="checkbox"
                    className="form-checkbox"
                    aria-label={`Select ${applicant.name}`}
                    checked={selectedIds.includes(applicant.id)}
                    onChange={() => toggleApplicant(applicant.id)}
                  />
                </td>
                {visibleColumns.applicant && (
                  <td className="px-3 py-3">
                    <div className="flex min-w-48 items-center gap-3">
                      {applicant.photoUrl ? (
                        <img
                          src={getFullPhotoUrl(applicant.photoUrl)!}
                          alt={applicant.name}
                          className="size-10 shrink-0 rounded-lg object-cover border border-default-200"
                        />
                      ) : (
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-xs font-semibold text-primary">
                          {applicant.name
                            .split(/\s+/)
                            .filter(Boolean)
                            .slice(0, 2)
                            .map(part => part[0]?.toUpperCase())
                            .join('')}
                        </span>
                      )}
                      <div>
                        <p className="font-semibold text-default-800">{applicant.name}</p>
                        <p className="mt-0.5 text-[13px] text-default-500">
                          {applicant.applicationNo}{' '}
                          <span className="mx-1 text-default-300">•</span> {applicant.gender || 'Gender not provided'}
                        </p>
                      </div>
                    </div>
                  </td>
                )}
                {visibleColumns.status && (
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-1.5">
                      <SearchableSelect
                        aria-label={`Change admission status for ${applicant.name}`}
                        value={applicant.status}
                        disabled={updatingStatusId === applicant.id}
                        onChange={e =>
                          handleStatusChange(applicant.id, applicant.name, e.target.value as AdmissionStatus)
                        }
                        className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-semibold shadow-xs transition-all focus:outline-none focus:ring-2 focus:ring-offset-1 ${
                          statusStyles[applicant.status] || 'bg-default-100 text-default-700 border-default-300'
                        } ${updatingStatusId === applicant.id ? 'opacity-60 cursor-wait' : ''}`}
                      >
                        {statusOptions.map(status => {
                          const allowed = isManualTransitionAllowed(
                            applicant.status,
                            status,
                            applicant.paymentStatus,
                          );
                          return (
                            <option
                              key={status}
                              value={status}
                              disabled={!allowed}
                              className="bg-white text-default-800 font-medium py-1 disabled:text-default-400"
                            >
                              {status}
                            </option>
                          );
                        })}
                      </SearchableSelect>
                      {updatingStatusId === applicant.id && (
                        <LuLoader className="size-3.5 animate-spin text-primary shrink-0" />
                      )}
                    </div>
                  </td>
                )}
                {visibleColumns.status && (
                  <td className="px-3 py-3">
                    <div className="flex flex-wrap items-center gap-1">
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                          paymentStatusMeta[applicant.paymentStatus]?.cls || paymentStatusMeta.pending.cls
                        }`}
                      >
                        {paymentStatusMeta[applicant.paymentStatus]?.label || 'Pending'}
                      </span>
                      {applicant.feeDue && applicant.status === 'Approved' && (
                        <span className="inline-flex items-center rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-700">
                          Fee Due
                        </span>
                      )}
                    </div>
                  </td>
                )}
                {visibleColumns.parent && (
                  <td className="px-3 py-3">
                    <div className="flex min-w-44 items-center gap-2.5">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-default-100 text-xs font-semibold text-default-600">
                        {applicant.parent === '-'
                          ? '-'
                          : applicant.parent
                              .split(/\s+/)
                              .filter(Boolean)
                              .slice(0, 2)
                              .map(part => part[0]?.toUpperCase())
                              .join('')}
                      </span>
                      <div>
                        <p className="font-medium text-default-800">{applicant.parent}</p>
                        <p className="mt-0.5 text-[13px] text-default-500">{applicant.parentPhone}</p>
                      </div>
                    </div>
                  </td>
                )}
                {visibleColumns.appliedDate && <td className="px-3 py-3">{applicant.appliedDate}</td>}
                <td className="px-3 py-3">
                  <div className="flex items-center justify-end gap-1.5">
                    <Link
                      to={`/students/admission/${encodeURIComponent(applicant.id)}`}
                      title="View applicant"
                      aria-label={`View ${applicant.name}`}
                      className="inline-flex size-8 items-center justify-center rounded-lg border border-blue-200 bg-blue-50 text-primary transition hover:bg-primary hover:text-white"
                    >
                                  <LuEye className="size-4" />
                                </Link>
                    {canEditAdmission && (
                      <Link
                        to={`/students/admission/${encodeURIComponent(applicant.id)}/edit`}
                        title="Edit admission"
                        aria-label={`Edit ${applicant.name}`}
                        className="inline-flex size-8 items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-amber-600 transition hover:bg-amber-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                      >
                                  <LuPencil className="size-4" />
                                </Link>
                    )}
                    {canDeleteAdmission && (
                      <button
                        type="button"
                        title="Delete admission"
                        aria-label={`Delete admission for ${applicant.name}`}
                        onClick={() => {
                          setDeleteError(null);
                          setDeleteNotice(null);
                          setAdmissionToDelete(applicant);
                        }}
                        className="inline-flex size-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                      >
                                  <LuTrash2 className="size-4" />
                                </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {!isLoading && !loadError && pageApplicants.length === 0 && (
              <tr>
                <td colSpan={Object.values(visibleColumns).filter(Boolean).length + 2} className="px-4 py-12 text-center text-sm text-default-500">
                  No applications match these filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Pagination
        currentPage={page}
        pageSize={pageSize}
        totalItems={filteredApplicants.length}
        onPageChange={setPage}
        itemLabel="applications"
      />
    </div>
    {admissionToDelete && (
      <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-4">
        <section
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="delete-admission-title"
          className="card w-full max-w-md p-5 shadow-xl"
        >
          <h2 id="delete-admission-title" className="text-lg font-semibold text-default-900">
            Delete admission?
          </h2>
          <p className="mt-2 text-sm text-default-600">
            Permanently delete {admissionToDelete.name}&apos;s admission ({admissionToDelete.applicationNo})?
            Uploaded documents, status history, and notifications will also be removed. Applications with recorded payments cannot be deleted.
          </p>
          {deleteError && (
            <p role="alert" className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
              {deleteError}
            </p>
          )}
          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              disabled={isDeletingAdmission}
              onClick={() => setAdmissionToDelete(null)}
              className="btn border border-default-200 bg-white text-default-700 disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isDeletingAdmission}
              onClick={() => void confirmDeleteAdmission()}
              className="btn bg-red-600 text-white hover:bg-red-700 disabled:opacity-60"
            >
              {isDeletingAdmission ? 'Deleting...' : 'Delete admission'}
            </button>
          </div>
        </section>
      </div>
    )}
    </>
  );
};

export default AdmissionDetails;
