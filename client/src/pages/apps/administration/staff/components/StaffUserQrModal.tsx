import { useEffect, useRef, useState } from 'react';
import { QRCodeCanvas, QRCodeSVG } from 'qrcode.react';
import { LuDownload, LuQrCode, LuX } from 'react-icons/lu';

type StaffUserQrModalProps = {
  title: string;
  subtitle?: string;
  initialToken?: string | null;
  fetchToken: () => Promise<{ token: string }>;
  onClose: () => void;
};

const StaffUserQrModal = ({
  title,
  subtitle,
  initialToken,
  fetchToken,
  onClose,
}: StaffUserQrModalProps) => {
  const [token, setToken] = useState<string | null>(initialToken || null);
  const [loading, setLoading] = useState(!initialToken);
  const [error, setError] = useState('');
  const canvasWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (initialToken) {
      setToken(initialToken);
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    setError('');
    fetchToken()
      .then((res) => {
        if (active) setToken(res.token);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load QR code.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [initialToken, fetchToken]);

  const handleDownloadPng = () => {
    const canvas = canvasWrapRef.current?.querySelector('canvas');
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    const link = document.createElement('a');
    link.href = dataUrl;
    const safeName = title.replace(/[^a-z0-9_-]/gi, '_');
    link.download = `QR_${safeName}.png`;
    link.click();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl">
        <div className="flex items-start justify-between border-b border-default-200 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
              <LuQrCode className="size-5" />
            </span>
            <div>
              <h3 className="text-sm font-semibold text-default-900">{title}</h3>
              {subtitle && <p className="text-xs text-default-500">{subtitle}</p>}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-default-500 hover:bg-default-100"
            aria-label="Close QR modal"
          >
            <LuX className="size-4" />
          </button>
        </div>

        <div className="my-5 flex flex-col items-center justify-center rounded-xl border border-default-200 bg-default-50 p-5">
          {loading ? (
            <p className="py-10 text-xs text-default-500">Generating QR code...</p>
          ) : error ? (
            <p role="alert" className="py-6 text-center text-xs text-danger">
              {error}
            </p>
          ) : token ? (
            <>
              <div className="rounded-xl bg-white p-3 shadow-xs">
                <QRCodeSVG
                  aria-label={`Attendance QR code for ${title}`}
                  value={token}
                  size={180}
                  level="M"
                />
              </div>
              <div ref={canvasWrapRef} className="hidden" aria-hidden="true">
                <QRCodeCanvas value={token} size={320} level="M" />
              </div>
              <p className="mt-3 text-xs font-medium text-default-600">
                Scan for staff/user attendance & ID verification
              </p>
            </>
          ) : (
            <p className="py-10 text-xs text-default-500">QR code unavailable.</p>
          )}
        </div>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="btn btn-sm border border-default-200 bg-white text-default-700 hover:bg-default-50"
          >
            Close
          </button>
          <button
            type="button"
            disabled={!token}
            onClick={handleDownloadPng}
            className="btn btn-sm bg-primary text-white hover:bg-primary/90 disabled:opacity-50"
          >
            <LuDownload className="me-1.5 size-3.5" />
            Download QR
          </button>
        </div>
      </section>
    </div>
  );
};

export default StaffUserQrModal;
