const admitCardTokenPattern = /^[A-Za-z0-9_-]{43}$/;

export const extractAdmitCardToken = (value: string): string | null => {
  const scannedValue = value.trim();
  if (admitCardTokenPattern.test(scannedValue)) return scannedValue;

  try {
    const url = new URL(scannedValue, window.location.origin);
    return url.pathname.match(/^\/exam-admit-card\/([A-Za-z0-9_-]{43})\/?$/)?.[1] || null;
  } catch {
    return null;
  }
};
