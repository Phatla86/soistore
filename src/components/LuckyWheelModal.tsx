import { useEffect, useState } from 'react';
import { Check, Copy, Gift, RefreshCw, X } from 'lucide-react';
import { BodyPortal } from './BodyPortal';

interface LuckyWheelModalProps {
  open: boolean;
  onClose: () => void;
  onClaimCode?: (code: string) => void;
}

const PRIZES = [
  { label: 'Giảm 10%', code: 'SOI10', note: 'Áp dụng cho đơn hàng đầu tiên' },
  { label: 'Giảm 5%', code: 'SOI5', note: 'Áp dụng toàn bộ sản phẩm' },
  { label: 'Freeship 0₫', code: 'FREESHIP', note: 'Hỗ trợ vận chuyển đơn đủ điều kiện' },
];

export function LuckyWheelModal({ open, onClose, onClaimCode }: LuckyWheelModalProps) {
  const [spinning, setSpinning] = useState(false);
  const [won, setWon] = useState<(typeof PRIZES)[number] | null>(() => {
    try {
      const saved = localStorage.getItem('soi_welcome_prize');
      return saved ? (JSON.parse(saved) as (typeof PRIZES)[number]) : null;
    } catch {
      return null;
    }
  });
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const spin = () => {
    if (spinning || won) return;
    setSpinning(true);
    setTimeout(() => {
      const pick = PRIZES[Math.floor(Math.random() * PRIZES.length)];
      setWon(pick);
      try {
        localStorage.setItem('soi_welcome_prize', JSON.stringify(pick));
      } catch {
        // ignore storage errors
      }
      setSpinning(false);
    }, 1100);
  };

  return (
    <BodyPortal>
      <div
        className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Hộp quà chào khách mới"
      onClick={onClose}
    >
      <div
        className="soi-modal-in w-full max-w-sm rounded-2xl border border-[#E3DDD2] bg-[#FAF8F4] p-6 text-center shadow-2xl dark:border-zinc-800 dark:bg-[#111113] dark:text-zinc-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-2 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp quà"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#E4E4E0] bg-white text-[#141413] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mx-auto mb-3 inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-[#1D4ED8] text-white shadow-md">
          {spinning ? <RefreshCw className="h-7 w-7 animate-spin" /> : <Gift className="h-7 w-7" />}
        </div>

        <h2 className="font-display text-xl font-bold text-[#141413] dark:text-zinc-50">
          {won ? `Chúc mừng: ${won.label}` : 'Quà chào khách mới'}
        </h2>
        <p className="mt-1 text-xs text-[#52525B] dark:text-zinc-400">
          {won ? won.note : 'Chạm mở hộp quà để nhận mã giảm giá dành riêng cho lần mua đầu tiên.'}
        </p>

        {won ? (
          <div className="mt-4 space-y-3">
            <div className="rounded-xl border border-dashed border-[#1D4ED8] bg-white px-4 py-3 font-mono text-base font-bold text-[#1D4ED8] dark:border-blue-500/60 dark:bg-zinc-900 dark:text-blue-400">
              {won.code}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(won.code);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                }}
                className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#141413] bg-white text-xs font-semibold text-[#141413] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:border-zinc-500"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Đã copy' : 'Sao chép'}
              </button>
              <button
                type="button"
                onClick={() => {
                  onClaimCode?.(won.code);
                  onClose();
                }}
                className="h-10 flex-1 rounded-xl bg-[#1D4ED8] text-xs font-semibold text-white"
              >
                Dùng ngay
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            disabled={spinning}
            onClick={spin}
            className="mt-5 h-11 w-full rounded-xl bg-[#141413] text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-60 dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
          >
            {spinning ? 'Đang mở hộp quà...' : 'Mở quà ngay'}
          </button>
        )}
      </div>
    </div>
    </BodyPortal>
  );
}
