import { useEffect, useState } from 'react';
import { Check, Copy, Gift, Search, X } from 'lucide-react';
import { formatVND } from '../utils/commerce';
import type { GiftCardRecord } from '../utils/features';

interface GiftCardModalProps {
  open: boolean;
  onClose: () => void;
}

const PRESETS = [200000, 300000, 500000, 1000000];

export function GiftCardModal({ open, onClose }: GiftCardModalProps) {
  const [tab, setTab] = useState<'buy' | 'check'>('buy');
  const [amount, setAmount] = useState(300000);
  const [recipientName, setRecipientName] = useState('');
  const [recipientEmail, setRecipientEmail] = useState('');
  const [senderName, setSenderName] = useState('');
  const [message, setMessage] = useState('');
  const [creating, setCreating] = useState(false);
  const [issued, setIssued] = useState<GiftCardRecord | null>(null);
  const [copied, setCopied] = useState(false);

  const [checkCode, setCheckCode] = useState('');
  const [checkedCard, setCheckedCard] = useState<GiftCardRecord | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setCreating(true);
    try {
      const resp = await fetch('/api/features/gift-cards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount, recipientName, recipientEmail, senderName, message }),
      });
      const data = (await resp.json().catch(() => ({}))) as { giftCard?: GiftCardRecord; error?: string };
      if (!resp.ok || !data.giftCard) throw new Error(data.error || 'Không thể phát hành thẻ quà tặng.');
      setIssued(data.giftCard);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi phát hành thẻ quà tặng.');
    } finally {
      setCreating(false);
    }
  };

  const handleCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setCheckedCard(null);
    try {
      const resp = await fetch('/api/features/gift-cards/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: checkCode.trim() }),
      });
      const data = (await resp.json().catch(() => ({}))) as { giftCard?: GiftCardRecord; error?: string };
      if (!resp.ok || !data.giftCard) throw new Error(data.error || 'Không tìm thấy thẻ.');
      setCheckedCard(data.giftCard);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi tra cứu thẻ.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Thẻ quà tặng điện tử"
      onClick={onClose}
    >
      <div
        className="soi-modal-in max-h-[88dvh] w-full max-w-md overflow-auto rounded-2xl border border-[#E3DDD2] bg-white p-5 shadow-2xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <p className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#1D4ED8]">
              <Gift className="h-3.5 w-3.5" />
              E-Gift Card
            </p>
            <h2 className="font-display text-lg font-bold text-[#141413]">Thẻ quà tặng điện tử</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng thẻ quà tặng"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#E4E4E0] text-[#141413]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-[#F3EFE7] p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              setTab('buy');
              setError('');
            }}
            className={`h-8 rounded-lg ${tab === 'buy' ? 'bg-white text-[#141413] shadow-xs' : 'text-[#52525B]'}`}
          >
            Tạo thẻ tặng
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('check');
              setError('');
            }}
            className={`h-8 rounded-lg ${tab === 'check' ? 'bg-white text-[#141413] shadow-xs' : 'text-[#52525B]'}`}
          >
            Kiểm tra số dư
          </button>
        </div>

        {tab === 'buy' ? (
          issued ? (
            <div className="space-y-3 rounded-xl border border-[#1D4ED8]/30 bg-[#FAF8F4] p-4 text-center">
              <p className="text-xs font-semibold text-emerald-700">Đã phát hành E-Gift Card!</p>
              <p className="font-mono text-lg font-bold tracking-wider text-[#141413]">{issued.code}</p>
              <p className="font-mono text-sm font-semibold text-[#1D4ED8]">{formatVND(issued.balance)}</p>
              <p className="text-xs text-[#52525B]">Gửi tới: {issued.recipientName} — “{issued.message}”</p>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(issued.code);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#141413] px-4 text-xs font-semibold text-white"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Đã sao chép mã' : 'Sao chép mã thẻ'}
              </button>
            </div>
          ) : (
            <form onSubmit={handleIssue} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                {PRESETS.map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setAmount(v)}
                    className={`h-10 rounded-lg border font-mono text-xs font-semibold ${
                      amount === v
                        ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]'
                        : 'border-[#E4E4E0] bg-white text-[#141413]'
                    }`}
                  >
                    {formatVND(v)}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={recipientName}
                onChange={(e) => setRecipientName(e.target.value)}
                placeholder="Tên người nhận"
                className="h-10 w-full rounded-lg border border-[#E4E4E0] px-3 text-xs"
              />
              <input
                type="email"
                value={recipientEmail}
                onChange={(e) => setRecipientEmail(e.target.value)}
                placeholder="Email người nhận (tùy chọn)"
                className="h-10 w-full rounded-lg border border-[#E4E4E0] px-3 text-xs"
              />
              <input
                type="text"
                value={senderName}
                onChange={(e) => setSenderName(e.target.value)}
                placeholder="Tên người tặng"
                className="h-10 w-full rounded-lg border border-[#E4E4E0] px-3 text-xs"
              />
              <textarea
                rows={2}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Lời chúc ngắn..."
                className="w-full rounded-lg border border-[#E4E4E0] p-2.5 text-xs"
              />
              {error && <p className="text-xs text-red-600">{error}</p>}
              <button
                type="submit"
                disabled={creating}
                className="h-10 w-full rounded-xl bg-[#1D4ED8] text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-50"
              >
                {creating ? 'Đang phát hành...' : `Phát hành mã quà tặng ${formatVND(amount)}`}
              </button>
            </form>
          )
        ) : (
          <form onSubmit={handleCheck} className="space-y-3">
            <div className="flex gap-2">
              <input
                type="text"
                value={checkCode}
                onChange={(e) => setCheckCode(e.target.value.toUpperCase())}
                placeholder="VD: GIFT-ABCD-2345"
                className="h-10 flex-1 rounded-lg border border-[#E4E4E0] px-3 font-mono text-xs uppercase"
              />
              <button
                type="submit"
                className="inline-flex h-10 items-center gap-1 rounded-lg bg-[#141413] px-4 text-xs font-semibold text-white"
              >
                <Search className="h-3.5 w-3.5" />
                Kiểm tra
              </button>
            </div>
            {error && <p className="text-xs text-red-600">{error}</p>}
            {checkedCard && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                <p className="font-mono font-bold">{checkedCard.code}</p>
                <p className="mt-1">Số dư còn lại: <strong>{formatVND(checkedCard.balance)}</strong></p>
                <p>Người nhận: {checkedCard.recipientName}</p>
              </div>
            )}
          </form>
        )}
      </div>
    </div>
  );
}
