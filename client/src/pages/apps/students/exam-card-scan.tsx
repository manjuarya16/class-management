import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { BrowserQRCodeReader, type IScannerControls } from '@zxing/browser';
import { CheckCircle2, LoaderCircle, QrCode, ScanLine, X } from 'lucide-react';
import PageMeta from '@/components/PageMeta';
import AdmitCardPreviewCard from '@/components/AdmitCardPreviewCard';
import { getFullPhotoUrl } from '@/store/admissionStore';
import { getStaffStudentExamAdmitCard } from '@/store/studentStore';
import type { PublicStudentExamAdmitCard } from '@/interfaces/studentInterface';
import { extractAdmitCardToken } from '@/utils/admitCardQr';

const StudentExamCardScan = () => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isScanning, setIsScanning] = useState(true);
  const [isLoadingCard, setIsLoadingCard] = useState(false);
  const [error, setError] = useState('');
  const [card, setCard] = useState<PublicStudentExamAdmitCard | null>(null);
  const [scannedToken, setScannedToken] = useState('');

  const loadScannedCard = useCallback(async (qrValue: string) => {
    const token = extractAdmitCardToken(qrValue);
    setCard(null);
    setScannedToken(token || '');
    if (!token) {
      setError(
        'QR validation failed. Scan the complete QR code printed on the student\'s admit card.'
      );
      setIsLoadingCard(false);
      return;
    }

    setError('');
    setIsLoadingCard(true);
    try {
      setCard(await getStaffStudentExamAdmitCard(token));
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : 'Unable to load the scanned admit card.'
      );
    } finally {
      setIsLoadingCard(false);
    }
  }, []);

  useEffect(() => {
    if (!isScanning) return;
    const video = videoRef.current;
    if (!video) {
      setError('The camera preview could not be started.');
      setIsScanning(false);
      return;
    }

    let active = true;
    let controls: IScannerControls | null = null;
    const reader = new BrowserQRCodeReader();

    reader
      .decodeFromConstraints(
        { video: { facingMode: { ideal: 'environment' } }, audio: false },
        video,
        (result, decodeError, scannerControls) => {
          controls = scannerControls;
          if (!active) return;
          if (!result) {
            if (decodeError && decodeError.getKind() !== 'NotFoundException') {
              setError(
                'The QR code could not be read clearly. Keep the full code in frame and try again.'
              );
            }
            return;
          }

          active = false;
          scannerControls.stop();
          setIsScanning(false);
          void loadScannedCard(result.getText());
        }
      )
      .then(scannerControls => {
        controls = scannerControls;
        if (!active) scannerControls.stop();
      })
      .catch(reason => {
        if (!active) return;
        setError(
          reason instanceof Error
            ? reason.message
            : 'Unable to access the camera. Allow camera access and try again.'
        );
        setIsScanning(false);
      });

    return () => {
      active = false;
      controls?.stop();
    };
  }, [isScanning, loadScannedCard]);

  const startScanning = () => {
    setCard(null);
    setScannedToken('');
    setError('');
    setIsScanning(true);
  };

  return (
    <>
      <PageMeta title="Scan Admit Card" />
      <div className="space-y-5">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/students/exams"
            className="btn border border-default-200 bg-white text-default-700"
          >
            Exam List
          </Link>
        </header>

        <section className="card p-5">
          <div className="grid items-center gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(230px,0.7fr)]">
            <div className="relative mx-auto aspect-square w-full max-w-[460px] overflow-hidden rounded-2xl bg-default-900 shadow-inner">
              {isScanning ? (
                <>
                  <video
                    ref={videoRef}
                    autoPlay
                    muted
                    playsInline
                    aria-label="Camera scanning admit-card QR code only"
                    className="absolute inset-0 size-full object-cover"
                  />
                  <div className="absolute inset-0 flex items-center justify-center bg-slate-950/10">
                    <div className="relative size-[72%] rounded-3xl border border-white/60 shadow-[0_0_0_999px_rgba(15,23,42,0.18)]">
                      <span className="absolute -left-px -top-px size-8 rounded-tl-2xl border-l-4 border-t-4 border-primary" />
                      <span className="absolute -right-px -top-px size-8 rounded-tr-2xl border-r-4 border-t-4 border-primary" />
                      <span className="absolute -bottom-px -left-px size-8 rounded-bl-2xl border-b-4 border-l-4 border-primary" />
                      <span className="absolute -bottom-px -right-px size-8 rounded-br-2xl border-b-4 border-r-4 border-primary" />
                      <span className="absolute inset-x-4 top-1/2 h-0.5 animate-pulse bg-primary/80 shadow-[0_0_12px_currentColor]" />
                    </div>
                  </div>
                  <span className="absolute bottom-[3%] left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-slate-950/75 px-3 py-1.5 text-xs font-medium text-white">Align QR code inside the frame</span>
                </>
              ) : (
                <div className="flex size-full flex-col items-center justify-center gap-3 text-white">
                  <QrCode className="size-12 text-primary" />
                  <p className="text-sm text-white/75">Camera preview will appear here</p>
                </div>
              )}
            </div>

            <div className="flex flex-col items-start justify-center">
              <h2 className="font-semibold text-default-900">QR Code Scanner</h2>
              <p className="mt-2 text-sm text-default-500">
                Allow camera access and position the student&apos;s admit-card QR code inside the frame. Other code types are ignored.
              </p>
              <button
                type="button"
                onClick={isScanning ? () => setIsScanning(false) : startScanning}
                disabled={isLoadingCard}
                className={`btn mt-4 inline-flex items-center gap-2 disabled:cursor-not-allowed disabled:opacity-50 ${
                  isScanning
                    ? 'border border-default-200 bg-white text-default-700'
                    : 'bg-primary text-white'
                }`}
              >
                {isScanning ? <X className="size-4" /> : <ScanLine className="size-4" />}
                {isScanning ? 'Stop camera' : 'Start scanning'}
              </button>
              {isLoadingCard && (
                <p role="status" className="mt-3 inline-flex items-center gap-2 text-sm text-default-500">
                  <LoaderCircle className="size-4 animate-spin" />
                  Verifying admit card...
                </p>
              )}
            </div>
          </div>
        </section>

        {error && (
          <p role="alert" className="rounded-lg border border-danger/20 bg-danger/5 px-4 py-3 text-sm text-danger">
            {error}
          </p>
        )}

        {card && scannedToken && (
          <section className="card p-5">
            <div className="mb-4 flex items-center gap-2 rounded-lg border border-success/20 bg-success/5 px-4 py-3 text-sm font-medium text-success">
              <CheckCircle2 className="size-5 shrink-0" />
              Admit card verified
            </div>
            <div className="mx-auto max-w-xl">
              <AdmitCardPreviewCard
                template={card.template}
                instituteName={card.institute_name}
                exam={card.exam}
                student={{
                  ...card.student,
                  photo_url: getFullPhotoUrl(card.student.photo_url),
                }}
                qrValue={new URL(
                  `/exam-admit-card/${scannedToken}`,
                  window.location.origin
                ).toString()}
              />
            </div>
          </section>
        )}
      </div>
    </>
  );
};

export default StudentExamCardScan;
