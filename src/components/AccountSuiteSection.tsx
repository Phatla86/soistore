import { useEffect, useMemo, useState } from 'react';
import { Award, Copy, Heart, Ruler, Send, Shirt, Wallet } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { formatVND } from '../utils/commerce';
import { computeCustomerBadges, recommendSizeFromFitProfile } from '../utils/suite100';
import type { SizeOption } from '../types';

export function AccountSuiteSection() {
  const { user, myOrders, wishlistIds, notify } = useApp();
  const [heightCm, setHeightCm] = useState('170');
  const [weightKg, setWeightKg] = useState('62');
  const [shoulderCm, setShoulderCm] = useState('44');
  const [fitPref, setFitPref] = useState<'slim' | 'regular' | 'oversized'>('regular');
  const [savedSize, setSavedSize] = useState<SizeOption>('L');
  const [walletBalance, setWalletBalance] = useState(0);
  const [npsScore, setNpsScore] = useState('10');
  const [npsComment, setNpsComment] = useState('');
  const [npsOrder, setNpsOrder] = useState('');
  const [shareLink, setShareLink] = useState('');

  const badges = useMemo(() => computeCustomerBadges(myOrders, 0), [myOrders]);
  const wardrobeItems = useMemo(() => {
    const seen = new Map<string, { name: string; color: string; size: string }>();
    for (const o of myOrders) {
      if (o.status === 'cancelled') continue;
      for (const i of o.items || []) {
        const k = `${i.productId}|${i.color}|${i.size}`;
        if (!seen.has(k)) seen.set(k, { name: i.name, color: i.color, size: i.size });
      }
    }
    return Array.from(seen.values()).slice(0, 8);
  }, [myOrders]);

  useEffect(() => {
    if (!user?.uid) return;
    void fetch(`/api/suite/fit-profile/${encodeURIComponent(user.uid)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { profile?: { heightCm: number; weightKg: number; shoulderCm: number; fitPref: 'slim' | 'regular' | 'oversized'; recommendedSize: SizeOption } } | null) => {
        if (!j?.profile) return;
        setHeightCm(String(j.profile.heightCm));
        setWeightKg(String(j.profile.weightKg));
        setShoulderCm(String(j.profile.shoulderCm));
        setFitPref(j.profile.fitPref);
        setSavedSize(j.profile.recommendedSize);
      })
      .catch(() => {});

    const walletKey = user.email || user.uid;
    void fetch(`/api/suite/wallet/${encodeURIComponent(walletKey)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { wallet?: { balance: number } } | null) => {
        if (j?.wallet) setWalletBalance(j.wallet.balance);
      })
      .catch(() => {});
  }, [user]);

  if (!user) return null;

  const previewSize = recommendSizeFromFitProfile({
    heightCm: Number(heightCm) || 170,
    weightKg: Number(weightKg) || 62,
    fitPref,
  });

  return (
    <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* #39 Fit Profile + #49 Badges + #13 Store Credit */}
      <div className="space-y-4 rounded-2xl border border-[#E4E4E0] bg-white p-5 dark:border-zinc-800 dark:bg-[#111113] dark:text-zinc-100">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Ruler className="h-4 w-4 text-[#1D4ED8] dark:text-blue-400" />
            <h3 className="font-display text-sm font-bold text-[#141413] dark:text-zinc-50">
              Hồ sơ số đo (Fit Profile)
            </h3>
          </div>
          <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-[#1D4ED8] dark:bg-blue-950/50 dark:text-blue-400">
            Gợi ý: Size {savedSize || previewSize}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4 dark:text-zinc-300">
          <label>
            Cao (cm)
            <input type="number" value={heightCm} onChange={(e) => setHeightCm(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-[#E4E4E0] px-2 font-mono dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100" />
          </label>
          <label>
            Nặng (kg)
            <input type="number" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-[#E4E4E0] px-2 font-mono dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100" />
          </label>
          <label>
            Vai (cm)
            <input type="number" value={shoulderCm} onChange={(e) => setShoulderCm(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-[#E4E4E0] px-2 font-mono dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100" />
          </label>
          <label>
            Kiểu mặc
            <select value={fitPref} onChange={(e) => setFitPref(e.target.value as 'slim' | 'regular' | 'oversized')} className="mt-1 h-9 w-full rounded-lg border border-[#E4E4E0] bg-white px-2 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100">
              <option value="slim">Ôm vừa</option>
              <option value="regular">Tiêu chuẩn</option>
              <option value="oversized">Rộng thoải mái</option>
            </select>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={async () => {
              try {
                const r = await fetch('/api/suite/fit-profile', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    userId: user.uid,
                    heightCm: Number(heightCm),
                    weightKg: Number(weightKg),
                    shoulderCm: Number(shoulderCm),
                    fitPref,
                  }),
                });
                if (r.ok) {
                  const j = (await r.json()) as { profile: { recommendedSize: SizeOption } };
                  setSavedSize(j.profile.recommendedSize);
                  notify(`Đã lưu số đo! Size gợi ý cho bạn là ${j.profile.recommendedSize}.`, 'success');
                } else {
                  notify('Không thể lưu hồ sơ số đo lúc này.', 'error');
                }
              } catch {
                notify('Lỗi kết nối khi lưu hồ sơ số đo.', 'error');
              }
            }}
            className="h-9 rounded-lg bg-[#141413] px-4 text-xs font-semibold text-white hover:bg-[#1D4ED8] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
          >
            Lưu hồ sơ số đo
          </button>

          <div className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
            <Wallet className="h-3.5 w-3.5" />
            Ví Store Credit: <span className="font-mono">{formatVND(walletBalance)}</span>
          </div>
        </div>

        {badges.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-[#F0EFEA] pt-3 dark:border-zinc-800">
            <Award className="h-3.5 w-3.5 text-amber-500" />
            {badges.map((b) => (
              <span key={b.code} className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                {b.label}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* #40 My Wardrobe + #14 Shareable Wishlist + #12 NPS Survey */}
      <div className="space-y-4 rounded-2xl border border-[#E4E4E0] bg-white p-5 dark:border-zinc-800 dark:bg-[#111113] dark:text-zinc-100">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Shirt className="h-4 w-4 text-[#1D4ED8] dark:text-blue-400" />
            <h3 className="font-display text-sm font-bold text-[#141413] dark:text-zinc-50">
              Tủ đồ đã mua & Wishlist chia sẻ
            </h3>
          </div>
          <button
            type="button"
            onClick={async () => {
              if (wishlistIds.length === 0) {
                notify('Bạn chưa thêm mẫu yêu thích nào.', 'info');
                return;
              }
              try {
                const r = await fetch('/api/suite/wishlist/share', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ ownerName: user.displayName || 'Bạn bè', productIds: wishlistIds }),
                });
                if (r.ok) {
                  const j = (await r.json()) as { wishlist: { code: string } };
                  const url = `${window.location.origin}/?wishlist=${j.wishlist.code}`;
                  setShareLink(url);
                  let copied = false;
                  try {
                    if (navigator.clipboard?.writeText) {
                      await navigator.clipboard.writeText(url);
                      copied = true;
                    }
                  } catch {
                    copied = false;
                  }
                  notify(
                    copied ? 'Đã tạo & sao chép link Wishlist chia sẻ.' : 'Đã tạo link Wishlist chia sẻ.',
                    'success',
                  );
                } else {
                  notify('Chưa thể tạo link Wishlist chia sẻ.', 'error');
                }
              } catch {
                notify('Lỗi kết nối khi chia sẻ Wishlist.', 'error');
              }
            }}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E4E4E0] px-2.5 text-[11px] font-semibold text-[#141413] hover:border-[#141413] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:border-zinc-500"
          >
            <Heart className="h-3 w-3 text-rose-500" />
            Chia sẻ Wishlist ({wishlistIds.length})
          </button>
        </div>

        {shareLink && (
          <div className="flex items-center gap-2 rounded-lg bg-stone-50 px-3 py-1.5 text-[11px] dark:bg-zinc-900">
            <span className="truncate font-mono text-[#1D4ED8] dark:text-blue-400">{shareLink}</span>
            <button
              type="button"
              onClick={async () => {
                try {
                  if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
                  await navigator.clipboard.writeText(shareLink);
                  notify('Đã sao chép đường dẫn.', 'info');
                } catch {
                  notify('Trình duyệt chặn sao chép tự động, vui lòng bôi đen để copy.', 'error');
                }
              }}
              aria-label="Sao chép link wishlist"
              className="shrink-0 text-stone-600 hover:text-black dark:text-zinc-400 dark:hover:text-white"
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {wardrobeItems.length === 0 ? (
          <p className="text-xs text-[#5C5C58] dark:text-zinc-400">Chưa có áo nào trong tủ đồ. Các mẫu đã mua sẽ tự hiển thị tại đây.</p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {wardrobeItems.map((it, idx) => (
              <span key={idx} className="rounded-lg bg-stone-100 px-2.5 py-1 text-[11px] text-stone-700 dark:bg-zinc-800 dark:text-zinc-200">
                {it.name} · {it.color} ({it.size})
              </span>
            ))}
          </div>
        )}

        <div className="space-y-2 border-t border-[#F0EFEA] pt-3 dark:border-zinc-800">
          <p className="text-xs font-semibold text-[#141413] dark:text-zinc-100">Đánh giá nhanh trải nghiệm (NPS)</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <input value={npsOrder} onChange={(e) => setNpsOrder(e.target.value)} placeholder="Mã đơn (tuỳ chọn)" className="h-8 rounded-lg border border-[#E4E4E0] px-2 text-xs dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder-zinc-500" />
            <select value={npsScore} onChange={(e) => setNpsScore(e.target.value)} className="h-8 rounded-lg border border-[#E4E4E0] bg-white px-2 text-xs dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100">
              {[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n}/10 điểm</option>)}
            </select>
            <button
              type="button"
              onClick={async () => {
                try {
                  const r = await fetch('/api/suite/surveys', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      orderCode: npsOrder,
                      customerName: user.displayName || 'Khách hàng',
                      score: Number(npsScore),
                      comment: npsComment,
                    }),
                  });
                  if (r.ok) {
                    notify('Cảm ơn bạn đã gửi đánh giá trải nghiệm!', 'success');
                    setNpsComment('');
                    setNpsOrder('');
                  } else {
                    notify('Chưa thể gửi đánh giá lúc này.', 'error');
                  }
                } catch {
                  notify('Lỗi kết nối khi gửi đánh giá.', 'error');
                }
              }}
              className="inline-flex h-8 items-center justify-center gap-1 rounded-lg bg-[#1D4ED8] text-xs font-semibold text-white"
            >
              <Send className="h-3 w-3" /> Gửi
            </button>
          </div>
          <input value={npsComment} onChange={(e) => setNpsComment(e.target.value)} placeholder="Góp ý ngắn để SỢI phục vụ bạn tốt hơn..." className="h-8 w-full rounded-lg border border-[#E4E4E0] px-2.5 text-xs dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder-zinc-500" />
        </div>
      </div>
    </div>
  );
}
