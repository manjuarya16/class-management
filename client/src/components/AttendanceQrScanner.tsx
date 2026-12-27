import { useEffect, useId, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';

const UUID_PATTERN = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const CARD_QR_TOKEN_PATTERN = new RegExp(
  `^(?:student|staff)-card-v1\\.${UUID_PATTERN}\\.${UUID_PATTERN}\\.[0-9a-f]{64}$`,
  'i',
);

type Props = {
  title: string;
  description: string;
  memberType?: 'student' | 'staff' | 'any';
  onScan: (token: string) => Promise<string>;
};

const AttendanceQrScanner = ({ title, description, memberType = 'any', onScan }: Props) => {
  const generatedId = useId();
  const elementId = `attendance-qr-scanner-${generatedId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const scannerLifecycleRef = useRef<Promise<void>>(Promise.resolve());
  const startScannerRef = useRef<(() => Promise<void>) | null>(null);
  const onScanRef = useRef(onScan);
  const processingRef = useRef(false);
  const [cameraError, setCameraError] = useState('');
  const [scanMessage, setScanMessage] = useState('');
  const [processing, setProcessing] = useState(false);
  const [pausedAfterScan, setPausedAfterScan] = useState(false);

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    let disposed = false;
    const scanner = new Html5Qrcode(elementId, {
      formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
      verbose: false,
    });
    scannerRef.current = scanner;

    const startScanner = () => {
      const startPromise = scannerLifecycleRef.current
        .catch(() => undefined)
        .then(async () => {
          if (disposed) return;
          await scanner.start(
            { facingMode: 'environment' },
            { fps: 10, qrbox: { width: 240, height: 240 } },
            async (decodedText) => {
              const isCardToken = CARD_QR_TOKEN_PATTERN.test(decodedText);
              const isMatchingCardType = memberType === 'any'
                || decodedText.toLowerCase().startsWith(`${memberType}-card-v1.`);
              if (isCardToken && !isMatchingCardType) {
                const message = decodedText.toLowerCase().startsWith('student-card-v1.')
                  ? 'Student ID QR codes cannot be used in this scanner. Use a student attendance scanner.'
                  : 'Employee ID QR codes cannot be used in this scanner. Use an employee attendance scanner.';
                setScanMessage((current) => current || message);
                return;
              }
              const isSupportedToken = isCardToken
                ? isMatchingCardType
                : /^[0-9a-f]{64}$/i.test(decodedText);
              if (disposed || processingRef.current || !isSupportedToken) return;
              processingRef.current = true;
              setProcessing(true);
              try {
                const stopPromise = scannerLifecycleRef.current
                  .catch(() => undefined)
                  .then(async () => {
                    if (scanner.isScanning) await scanner.stop();
                  });
                scannerLifecycleRef.current = stopPromise;
                await stopPromise;
                const message = await onScanRef.current(decodedText);
                if (!disposed) {
                  setScanMessage(message);
                  setPausedAfterScan(true);
                }
              } catch (reason: unknown) {
                if (!disposed) {
                  setScanMessage(reason instanceof Error ? reason.message : 'Unable to record attendance.');
                  setPausedAfterScan(true);
                }
              } finally {
                processingRef.current = false;
                if (!disposed) setProcessing(false);
              }
            },
            () => undefined,
          );
        });
      scannerLifecycleRef.current = startPromise;
      return startPromise;
    };
    startScannerRef.current = startScanner;
    void startScanner().catch((reason: unknown) => {
      if (!disposed) {
        setCameraError(reason instanceof Error ? reason.message : 'Unable to start the camera. Check camera permissions.');
      }
    });

    return () => {
      disposed = true;
      if (scannerRef.current === scanner) scannerRef.current = null;
      startScannerRef.current = null;
      const cleanupPromise = scannerLifecycleRef.current
        .catch(() => undefined)
        .then(async () => {
          if (scanner.isScanning) await scanner.stop();
          scanner.clear();
        });
      scannerLifecycleRef.current = cleanupPromise.catch((reason: unknown) => {
        console.error('Unable to clean up attendance QR scanner.', reason);
      });
    };
  }, [elementId, memberType]);

  const resumeScanning = async () => {
    setScanMessage('');
    setPausedAfterScan(false);
    setCameraError('');
    try {
      await startScannerRef.current?.();
    } catch (reason: unknown) {
      setCameraError(reason instanceof Error ? reason.message : 'Unable to restart the camera.');
      setPausedAfterScan(true);
    }
  };

  return (
    <section className="card space-y-3 p-4">
      <div>
        <h2 className="font-semibold text-default-900">{title}</h2>
        <p className="mt-1 text-sm text-default-500">{description}</p>
      </div>
      <div className="mx-auto w-full max-w-sm overflow-hidden rounded-xl border border-default-200">
        <div id={elementId} />
      </div>
      {cameraError && <p className="text-sm text-danger" role="alert">{cameraError}</p>}
      {scanMessage && (
        <p
          className={`rounded-lg p-3 text-sm ${scanMessage.toLowerCase().includes('marked') || scanMessage.toLowerCase().includes('checked')
            ? 'bg-success/10 text-success'
            : 'bg-warning/10 text-warning'}`}
          role="status"
        >
          {scanMessage}
        </p>
      )}
      {processing && <p className="text-center text-sm text-default-500">Checking QR code…</p>}
      {pausedAfterScan && (
        <button
          className="btn border border-default-200 text-default-700"
          onClick={resumeScanning}
          type="button"
        >
          Scan next person
        </button>
      )}
    </section>
  );
};

export default AttendanceQrScanner;
