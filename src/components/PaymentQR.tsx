import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { useI18n } from '../contexts/LanguageContext';

interface PaymentQRProps {
  value: string;
  size?: number;
}

/**
 * Renders a genuine scannable ISO/IEC 18004 QR code (supports PayOS EMVCo QR strings
 * and fallback payment payloads) as a crisp data URL image.
 */
export function PaymentQR({ value, size = 196 }: PaymentQRProps) {
  const { tr } = useI18n();
  const [dataUrl, setDataUrl] = useState<string>('');
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    const payload = (value || '').trim();
    if (!payload) {
      setDataUrl('');
      setError(true);
      return;
    }

    setError(false);
    QRCode.toDataURL(payload, {
      width: Math.max(160, size * 2),
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#181715',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setError(true);
      });

    return () => {
      active = false;
    };
  }, [value, size]);

  if (error || !dataUrl) {
    return (
      <div
        style={{ width: size, height: size }}
        className="flex items-center justify-center rounded-lg border border-[#E4E4E0] bg-white p-3 text-center text-xs text-[#5C5C58]"
        role="img"
        aria-label={tr('Mã QR thanh toán VietQR', 'VietQR Payment QR Code')}
      >
        {tr('Đang tạo mã QR...', 'Generating QR code...')}
      </div>
    );
  }

  return (
    <img
      src={dataUrl}
      width={size}
      height={size}
      alt={tr('Mã QR thanh toán VietQR', 'VietQR Payment QR Code')}
      className="rounded-lg border border-[#E4E4E0] bg-white p-1.5 object-contain"
    />
  );
}
