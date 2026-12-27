import { QRCodeSVG } from 'qrcode.react';

const AdmitCardQRCode = ({ value, size = 76 }: { value: string; size?: number }) => (
  <div className="flex items-center justify-center rounded-md border border-dashed border-default-200 bg-white p-2">
    <QRCodeSVG
      value={value}
      size={size}
      level="M"
      title="Unique student admit-card QR code"
      aria-label="Unique student admit-card QR code"
    />
  </div>
);

export default AdmitCardQRCode;
