import { useCallback, useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';

type AttendanceQrToken = {
  token: string;
  expires_at?: string;
};

type Props = {
  title: string;
  description: string;
  issueToken: () => Promise<AttendanceQrToken>;
  autoRefresh?: boolean;
};

const AttendanceQrCode = ({ title, description, issueToken, autoRefresh = true }: Props) => {
  const [token, setToken] = useState<AttendanceQrToken | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now());

  const refresh = useCallback(async () => {
    setRefreshing(true);
    setError('');
    setToken(null);
    try {
      setToken(await issueToken());
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'Unable to create your attendance QR code.');
    } finally {
      setRefreshing(false);
    }
  }, [issueToken]);

  useEffect(() => {
    void refresh();
    if (!autoRefresh) return;

    const refreshTimer = window.setInterval(() => void refresh(), 45_000);
    const countdownTimer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      window.clearInterval(refreshTimer);
      window.clearInterval(countdownTimer);
    };
  }, [refresh, autoRefresh]);

  const secondsRemaining = token?.expires_at
    ? Math.max(0, Math.ceil((Date.parse(token.expires_at) - now) / 1000))
    : 0;

  return (
    <section className="card flex flex-col items-center gap-3 p-5 text-center">
      <div>
        <h2 className="font-semibold text-default-900">{title}</h2>
        <p className="mt-1 max-w-md text-sm text-default-500">{description}</p>
      </div>
      {token ? (
        <div className="rounded-xl border border-default-200 bg-white p-3">
          <QRCodeSVG
            aria-label={autoRefresh ? 'Rotating attendance QR code' : 'Permanent attendance QR code'}
            className="size-52 max-w-full"
            level="M"
            value={token.token}
          />
        </div>
      ) : (
        <div className="flex size-56 items-center justify-center rounded-xl border border-dashed border-default-300 text-sm text-default-500">
          {refreshing ? 'Creating secure QR code…' : 'QR code unavailable'}
        </div>
      )}
      {error && <p className="max-w-md text-sm text-danger" role="alert">{error}</p>}
      {token && autoRefresh && token.expires_at && (
        <p aria-live="polite" className="text-xs text-default-500">
          Code refreshes automatically. Expires in {secondsRemaining} seconds.
        </p>
      )}
      {(autoRefresh || error) && (
        <button
          className="btn border border-default-200 text-default-700 disabled:opacity-60"
          disabled={refreshing}
          onClick={() => void refresh()}
          type="button"
        >
          {refreshing ? 'Creating QR code…' : error && !autoRefresh ? 'Try again' : 'Refresh QR code'}
        </button>
      )}
    </section>
  );
};

export default AttendanceQrCode;
