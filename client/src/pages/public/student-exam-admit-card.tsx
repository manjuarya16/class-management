import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Printer, ShieldCheck, X } from 'lucide-react';
import PageMeta from '@/components/PageMeta';
import AdmitCardPreviewCard from '@/components/AdmitCardPreviewCard';
import { getFullPhotoUrl } from '@/store/admissionStore';
import { authorizePublicStudentExamAdmitCardDownload, verifyPublicStudentExamAdmitCard } from '@/store/studentStore';
import type { PublicStudentExamAdmitCard } from '@/interfaces/studentInterface';

const StudentExamAdmitCard = () => {
  const { token } = useParams<{ token: string }>();
  const [card, setCard] = useState<PublicStudentExamAdmitCard | null>(null);
  const [verifiedToken, setVerifiedToken] = useState('');
  const [error, setError] = useState('');
  const [downloadError, setDownloadError] = useState('');
  const [isDownloading, setIsDownloading] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isRollNumberDialogOpen, setIsRollNumberDialogOpen] = useState(true);
  const [rollNumber, setRollNumber] = useState('');
  const [verifiedRollNumber, setVerifiedRollNumber] = useState('');

  const handleDownload = async () => {
    if (
      !token ||
      verifiedToken !== token ||
      !card?.download_allowed ||
      !verifiedRollNumber ||
      isDownloading
    ) return;
    setIsDownloading(true);
    setDownloadError('');
    try {
      await authorizePublicStudentExamAdmitCardDownload(token, verifiedRollNumber);
      setCard(current =>
        current
          ? {
              ...current,
              download_allowed: current.allow_redownload,
            }
          : current
      );
      window.print();
    } catch (reason) {
      setDownloadError(
        reason instanceof Error ? reason.message : 'Unable to download admit card.'
      );
    } finally {
      setIsDownloading(false);
    }
  };

  const handleVerifyRollNumber = async () => {
    if (!token || !rollNumber.trim() || isVerifying) return;
    setIsVerifying(true);
    setDownloadError('');
    try {
      const verifiedCard = await verifyPublicStudentExamAdmitCard(
        token,
        rollNumber.trim()
      );
      setCard(verifiedCard);
      setVerifiedToken(token);
      setVerifiedRollNumber(rollNumber.trim());
      setIsRollNumberDialogOpen(false);
    } catch (reason) {
      setDownloadError(
        reason instanceof Error ? reason.message : 'Unable to verify your roll number.'
      );
    } finally {
      setIsVerifying(false);
    }
  };

  useEffect(() => {
    setCard(null);
    setVerifiedToken('');
    setError('');
    setDownloadError('');
    setRollNumber('');
    setVerifiedRollNumber('');
    setIsRollNumberDialogOpen(Boolean(token));
    if (!token) {
      setError('This admit-card link is invalid.');
    }
  }, [token]);

  const verifiedCard = card && verifiedToken === token ? card : null;

  return (
    <>
      <PageMeta title="Exam Admit Card" />
      <main className="min-h-screen bg-default-50 px-4 py-8 sm:px-6">
        <div className="mx-auto max-w-3xl">
          <div className="mb-6 flex justify-end">
            {verifiedCard && (
              <button
                type="button"
                onClick={() => void handleDownload()}
                disabled={!verifiedCard.download_allowed || isDownloading}
                className="btn print:hidden inline-flex items-center gap-2 border border-default-200 bg-white text-default-700 disabled:opacity-50"
              >
                <Printer className="size-4" />
                {isDownloading ? 'Preparing...' : 'Download / Print'}
              </button>
            )}
          </div>

          {downloadError && !isRollNumberDialogOpen && (
            <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {downloadError}
            </p>
          )}

          {error ? (
            <section className="rounded-xl border border-danger/20 bg-white p-8 text-center">
              <h2 className="font-semibold text-default-900">Admit card unavailable</h2>
              <p role="alert" className="mt-2 text-sm text-default-600">{error}</p>
            </section>
          ) : verifiedCard ? (
            <div className="mx-auto max-w-xl">
              <AdmitCardPreviewCard
                template={verifiedCard.template}
                instituteName={verifiedCard.institute_name}
                exam={verifiedCard.exam}
                student={{
                  ...verifiedCard.student,
                  photo_url: getFullPhotoUrl(verifiedCard.student.photo_url),
                }}
                qrValue={window.location.href}
              />
              {!verifiedCard.download_allowed && (
                <p className="mt-4 text-center text-sm text-default-600">
                  Re-downloading is disabled for this admit card.
                </p>
              )}
              <p className="mt-4 text-center text-xs text-default-500">
                This admit card was verified against the institute&apos;s examination records.
              </p>
            </div>
          ) : (
            <section className="rounded-xl border border-default-200 bg-white p-8 text-center">
              <h2 className="font-semibold text-default-900">Roll number required</h2>
              <p className="mt-2 text-sm text-default-500">
                Verify your roll number before viewing this admit card.
              </p>
              {!isRollNumberDialogOpen && (
                <button
                  type="button"
                  onClick={() => {
                    setDownloadError('');
                    setIsRollNumberDialogOpen(true);
                  }}
                  className="btn mt-5 bg-primary text-white"
                >
                  Enter roll number
                </button>
              )}
            </section>
          )}
        </div>
      </main>
      {isRollNumberDialogOpen && !verifiedCard && !error && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 print:hidden"
          onClick={() => {
            if (!isVerifying) setIsRollNumberDialogOpen(false);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="roll-number-dialog-title"
            aria-describedby="roll-number-dialog-description"
            className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl"
            onClick={event => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="roll-number-dialog-title" className="text-lg font-semibold text-default-900">
                  Verify to view your admit card
                </h2>
                <p id="roll-number-dialog-description" className="mt-1 text-sm text-default-500">
                  Enter your roll number before opening this admit card.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close dialog"
                onClick={() => setIsRollNumberDialogOpen(false)}
                disabled={isVerifying}
                className="rounded-md p-1 text-default-500 hover:bg-default-100 disabled:opacity-50"
              >
                <X className="size-5" />
              </button>
            </div>
            <form
              className="mt-5 space-y-4"
              onSubmit={event => {
                event.preventDefault();
                void handleVerifyRollNumber();
              }}
            >
              <label className="block text-sm font-medium text-default-700">
                Roll number
                <input
                  type="text"
                  autoComplete="off"
                  autoFocus
                  required
                  maxLength={100}
                  value={rollNumber}
                  onChange={event => {
                    setRollNumber(event.target.value);
                    setDownloadError('');
                  }}
                  placeholder="Enter your roll number"
                  className="form-input mt-1.5 w-full"
                />
              </label>
              {downloadError && (
                <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                  {downloadError}
                </p>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsRollNumberDialogOpen(false)}
                  disabled={isVerifying}
                  className="btn border border-default-200 bg-white text-default-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isVerifying || !rollNumber.trim()}
                  className="btn inline-flex items-center gap-2 bg-primary text-white disabled:opacity-50"
                >
                  <ShieldCheck className="size-4" />
                  {isVerifying ? 'Verifying...' : 'Verify & View Admit Card'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </>
  );
};

export default StudentExamAdmitCard;
