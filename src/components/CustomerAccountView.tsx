import { useEffect, useMemo, useRef, useState } from 'react';
import { Award, Bell, Cake, Camera, Check, Copy, Flame, Gift, Heart, ImagePlus, LogOut, MapPin, Package, Plus, RotateCcw, ShieldCheck, ShoppingBag, Ticket, Trash2, Upload, UserRound, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { computeLoyaltyStatus, formatVND, getTierBenefits, isBirthdayWindow, isSafeImageUrl, ORDER_STATUS_LABELS } from '../utils/commerce';
import { computeCheckinBonus, LOYALTY_REWARD_OPTIONS, type LoyaltyRedemption } from '../utils/features';
import { prepareImageDataUrlForUpload, uploadImageDataUrl } from '../utils/mediaUpload';
import type { Order, Product, ReturnRequestStatus, SizeOption } from '../types';
import { MobileSheet } from './MobileSheet';
import { ProductImage } from './ProductImage';
import { AccountSuiteSection } from './AccountSuiteSection';

interface CustomerAccountViewProps {
  onSelectProduct?: (productId: string) => void;
}

const RMA_STATUS_LABELS: Record<ReturnRequestStatus, string> = {
  pending: 'Chờ duyệt',
  approved: 'Đã duyệt',
  rejected: 'Từ chối',
  completed: 'Hoàn tất',
};

export function CustomerAccountView({ onSelectProduct }: CustomerAccountViewProps) {
  const {
    user,
    profile,
    myOrders,
    myReturnRequests,
    savedAddresses,
    products,
    wishlistIds,
    toggleWishlist,
    recentlyViewedIds,
    notificationsEnabled,
    requestNotificationPermission,
    signInWithGoogle,
    logout,
    saveUserProfile,
    applyReferralCode,
    claimBirthdayGift,
    applyVoucherCode,
    refreshPersonalVouchers,
    saveAddress,
    deleteAddress,
    setDefaultAddress,
    submitReturnRequest,
    cancelOrder,
    addToCart,
    notify,
  } = useApp();

  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [claimingBirthday, setClaimingBirthday] = useState(false);

  // Referral state
  const [refInput, setRefInput] = useState('');
  const [refMsg, setRefMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [copiedRef, setCopiedRef] = useState(false);

  // Address book form
  const [showAddrForm, setShowAddrForm] = useState(false);
  const [addrLabel, setAddrLabel] = useState('Nhà riêng');
  const [addrRecipient, setAddrRecipient] = useState('');
  const [addrPhone, setAddrPhone] = useState('');
  const [addrText, setAddrText] = useState('');
  const [addrDefault, setAddrDefault] = useState(false);

  // Return/Exchange RMA modal
  const [rmaOrder, setRmaOrder] = useState<Order | null>(null);
  const [rmaType, setRmaType] = useState<'exchange' | 'return'>('exchange');
  const [rmaSize, setRmaSize] = useState('L');
  const [rmaItemSummary, setRmaItemSummary] = useState('');
  const [rmaReason, setRmaReason] = useState('');
  const [rmaImageUrl, setRmaImageUrl] = useState('');
  const [rmaUploading, setRmaUploading] = useState(false);
  const [rmaSubmitting, setRmaSubmitting] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [mobilePanel, setMobilePanel] = useState<'none' | 'orders' | 'profile' | 'rewards' | 'saved'>('none');
  const rmaFileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!rmaOrder) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setRmaOrder(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [rmaOrder]);

  // Loyalty redemptions & daily check-in streak
  const [redemptions, setRedemptions] = useState<LoyaltyRedemption[]>([]);
  const [redeemedPointsSpent, setRedeemedPointsSpent] = useState(0);
  const [redeemingId, setRedeemingId] = useState('');
  const [copiedVoucherCode, setCopiedVoucherCode] = useState('');
  const [checkinState, setCheckinState] = useState<{ lastDate: string; streak: number; bonusPoints: number }>({
    lastDate: '',
    streak: 0,
    bonusPoints: 0,
  });

  const loyalty = useMemo(
    () => computeLoyaltyStatus(myOrders, (profile?.bonusPoints || 0) + checkinState.bonusPoints),
    [myOrders, profile?.bonusPoints, checkinState.bonusPoints],
  );
  const spendablePoints = Math.max(0, loyalty.points - redeemedPointsSpent);

  useEffect(() => {
    if (!user) return;
    try {
      const raw = localStorage.getItem(`soi-checkin-${user.uid}`);
      if (raw) {
        const parsed = JSON.parse(raw) as { lastDate?: string; streak?: number; bonusPoints?: number };
        setCheckinState({
          lastDate: String(parsed.lastDate || ''),
          streak: Math.max(0, Number(parsed.streak) || 0),
          bonusPoints: Math.max(0, Number(parsed.bonusPoints) || 0),
        });
      }
    } catch {
      // ignore storage errors
    }
    fetch(`/api/features/redemptions/${encodeURIComponent(user.uid)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { redemptions?: LoyaltyRedemption[]; totalSpent?: number } | null) => {
        if (!data) return;
        setRedemptions(Array.isArray(data.redemptions) ? data.redemptions : []);
        setRedeemedPointsSpent(Math.max(0, Number(data.totalSpent) || 0));
      })
      .catch(() => {});
  }, [user]);

  const todayIso = new Date().toISOString().slice(0, 10);
  const checkedInToday = checkinState.lastDate === todayIso;

  const handleDailyCheckin = () => {
    if (!user || checkedInToday) return;
    const yesterdayIso = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    const nextStreak = checkinState.lastDate === yesterdayIso ? checkinState.streak + 1 : 1;
    const earned = computeCheckinBonus(nextStreak);
    const next = {
      lastDate: todayIso,
      streak: nextStreak,
      bonusPoints: checkinState.bonusPoints + earned,
    };
    setCheckinState(next);
    try {
      localStorage.setItem(`soi-checkin-${user.uid}`, JSON.stringify(next));
    } catch {
      // ignore
    }
    notify(`Điểm danh ngày ${nextStreak} thành công! +${earned} điểm thưởng.`, 'success');
  };

  const handleRedeemReward = async (rewardId: string) => {
    if (!user || redeemingId) return;
    setRedeemingId(rewardId);
    try {
      const resp = await fetch('/api/features/redeem-points', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: user.uid,
          userEmail: user.email || '',
          rewardId,
          availablePoints: loyalty.points,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as { redemption?: LoyaltyRedemption; error?: string };
      if (!resp.ok || !data.redemption) {
        throw new Error(data.error || 'Không thể đổi điểm lúc này.');
      }
      setRedemptions((prev) => [data.redemption!, ...prev]);
      setRedeemedPointsSpent((prev) => prev + data.redemption!.pointsSpent);
      notify(`Đã đổi mã ưu đãi ${data.redemption.voucherCode}!`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Lỗi đổi điểm thưởng.', 'error');
    } finally {
      setRedeemingId('');
    }
  };

  const handleReorder = async (order: Order) => {
    let addedCount = 0;
    for (const item of order.items) {
      const prod =
        products.find((p) => p.id === item.productId) ||
        products.find((p) => p.name.trim().toLowerCase() === item.name.trim().toLowerCase());
      if (!prod) continue;
      const validSize = (['S', 'M', 'L', 'XL', 'XXL'].includes(item.size) ? item.size : 'M') as SizeOption;
      await addToCart(prod, validSize, item.color || prod.colors[0]?.name || 'Đen', Math.max(1, item.quantity), item.imageUrl);
      addedCount += item.quantity;
    }
    if (addedCount > 0) {
      notify(`Đã thêm lại ${addedCount} sản phẩm từ đơn ${order.orderCode} vào giỏ hàng.`, 'success');
    } else {
      notify('Các mẫu trong đơn cũ hiện không còn kinh doanh.', 'info');
    }
  };
  const wishlistProducts = useMemo(
    () =>
      wishlistIds
        .map((id) => products.find((p) => p.id === id))
        .filter((p): p is Product => Boolean(p)),
    [wishlistIds, products],
  );
  const recentProducts = useMemo(
    () =>
      recentlyViewedIds
        .map((id) => products.find((p) => p.id === id))
        .filter((p): p is Product => Boolean(p))
        .slice(0, 4),
    [recentlyViewedIds, products],
  );

  useEffect(() => {
    setDisplayName(profile?.displayName || user?.displayName || '');
    setPhone(profile?.phone || '');
    setAddress(profile?.address || '');
    setBirthDate(profile?.birthDate || '');
    setAddrRecipient(profile?.displayName || user?.displayName || '');
    setAddrPhone(profile?.phone || '');
  }, [profile, user]);

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 pb-28 sm:py-24">
        <div className="rounded-xl border border-[#E4E4E0] bg-white p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#F7F7F5] text-[#141413]">
            <UserRound className="h-6 w-6" />
          </div>
          <h1 className="mt-4 font-display text-2xl font-bold text-[#141413]">
            Đăng nhập Khách hàng
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#5C5C58]">
            Đồng bộ giỏ hàng giữa điện thoại và máy tính, lưu sổ địa chỉ, nhận điểm thưởng giới thiệu và theo dõi đơn hàng theo thời gian thực.
          </p>

          <button
            type="button"
            onClick={signInWithGoogle}
            className="mt-6 flex h-12 w-full items-center justify-center gap-3 rounded-lg bg-[#141413] text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="#FFFFFF" d="M21.8 12.23c0-.68-.06-1.36-.18-2.02H12v3.83h5.5a4.7 4.7 0 0 1-2.04 3.09v2.56h3.3c1.93-1.78 3.04-4.4 3.04-7.46Z" />
              <path fill="#FFFFFF" fillOpacity=".85" d="M12 22c2.76 0 5.07-.91 6.76-2.48l-3.3-2.56c-.92.62-2.09.98-3.46.98-2.66 0-4.91-1.8-5.72-4.21H2.87v2.64A10 10 0 0 0 12 22Z" />
              <path fill="#FFFFFF" fillOpacity=".7" d="M6.28 13.73a6 6 0 0 1 0-3.46V7.63H2.87a10 10 0 0 0 0 8.74l3.41-2.64Z" />
              <path fill="#FFFFFF" fillOpacity=".9" d="M12 6.06c1.5 0 2.85.52 3.91 1.53l2.93-2.93A9.97 9.97 0 0 0 12 2a10 10 0 0 0-9.13 5.63l3.41 2.64C7.09 7.86 9.34 6.06 12 6.06Z" />
            </svg>
            Tiếp tục với Google
          </button>
        </div>
      </div>
    );
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveUserProfile({ displayName, phone, address, birthDate });
    } catch {
      notify('Không thể lưu thông tin lúc này.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const tierBenefits = getTierBenefits(loyalty.tier, 0);
  const effectiveBirthDate = (birthDate || profile?.birthDate || '').trim();
  const inBirthMonth = isBirthdayWindow(effectiveBirthDate);
  const currentYear = new Date().getFullYear();
  const existingBirthdayVoucher = redemptions.find((r) => r.rewardId === `birthday-${currentYear}`);

  const handleClaimBirthday = async () => {
    if (claimingBirthday) return;
    setClaimingBirthday(true);
    try {
      if (birthDate.trim() && birthDate.trim() !== (profile?.birthDate || '').trim()) {
        await saveUserProfile({ displayName, phone, address, birthDate: birthDate.trim() });
      }
      const res = await claimBirthdayGift(birthDate.trim() || profile?.birthDate);
      if (res.ok && res.voucher) {
        await refreshPersonalVouchers();
        fetch(`/api/features/redemptions/${encodeURIComponent(user.uid)}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((d: { redemptions?: LoyaltyRedemption[] } | null) => {
            if (d?.redemptions) setRedemptions(d.redemptions);
          })
          .catch(() => {});
        applyVoucherCode(res.voucher.code);
      } else if (!res.ok) {
        notify(res.message, 'info');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Không thể nhận quà sinh nhật.', 'error');
    } finally {
      setClaimingBirthday(false);
    }
  };

  const handleApplyRef = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await applyReferralCode(refInput);
    setRefMsg({ ok: res.ok, text: res.message });
    if (res.ok) setRefInput('');
  };

  const handleSaveAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (addrRecipient.trim().length < 2 || addrPhone.trim().length < 8 || addrText.trim().length < 5) {
      notify('Vui lòng điền đầy đủ người nhận, SĐT và địa chỉ.', 'error');
      return;
    }
    try {
      await saveAddress({
        id: `addr-${Date.now().toString(36)}`,
        label: addrLabel.trim() || 'Nhà riêng',
        recipientName: addrRecipient.trim(),
        phone: addrPhone.trim(),
        address: addrText.trim(),
        isDefault: addrDefault,
      });
      setAddrText('');
      setAddrDefault(false);
      setShowAddrForm(false);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Không thể lưu địa chỉ.', 'error');
    }
  };

  const handleUploadRmaImage = async (file: File | undefined) => {
    if (!file) return;
    setRmaUploading(true);
    try {
      const dataUrl = await prepareImageDataUrlForUpload(file, { maxDim: 1200, quality: 0.85 });
      const uploaded = await uploadImageDataUrl(dataUrl);
      setRmaImageUrl(uploaded.url);
      notify('Đã đính kèm ảnh tình trạng sản phẩm.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Lỗi tải ảnh.', 'error');
    } finally {
      setRmaUploading(false);
      if (rmaFileRef.current) rmaFileRef.current.value = '';
    }
  };

  const handleSubmitRma = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rmaOrder) return;
    if (rmaReason.trim().length < 5) {
      notify('Vui lòng mô tả lý do đổi/trả (tối thiểu 5 ký tự).', 'error');
      return;
    }
    setRmaSubmitting(true);
    try {
      await submitReturnRequest({
        order: rmaOrder,
        type: rmaType,
        reason: rmaReason.trim(),
        requestedSize: rmaType === 'exchange' ? rmaSize : undefined,
        itemSummary: rmaItemSummary.trim() || undefined,
        imageUrl: rmaImageUrl.trim() || undefined,
      });
      setRmaOrder(null);
      setRmaReason('');
      setRmaImageUrl('');
      setRmaItemSummary('');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Không thể gửi yêu cầu đổi/trả.', 'error');
    } finally {
      setRmaSubmitting(false);
    }
  };

  const renderLoyaltySection = (compact = false) => (
    <section className={`rounded-xl border border-[#E4E4E0] bg-white lg:col-span-7 ${compact ? 'p-4' : 'p-6'}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1D4ED8]/10 text-[#1D4ED8] sm:h-11 sm:w-11">
            <Award className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs text-[#5C5C58]">Hạng thành viên SỢI Studio</p>
            <p className="font-display text-lg font-bold text-[#141413] sm:text-xl">
              {loyalty.tier} · <span className="font-mono text-[#1D4ED8] tabular-nums">{loyalty.points} điểm</span>
            </p>
          </div>
        </div>
        <div className="text-left sm:text-right">
          <p className="text-xs text-[#5C5C58]">Tổng chi tiêu</p>
          <p className="font-mono text-sm font-bold text-[#141413] tabular-nums sm:text-base">
            {formatVND(loyalty.totalSpent)}
          </p>
        </div>
      </div>
      <div className="mt-3 sm:mt-4">
        <div className="h-2 w-full overflow-hidden rounded-full bg-[#ECECE8]">
          <div className="h-full bg-[#1D4ED8] transition-all" style={{ width: `${loyalty.progressPct}%` }} />
        </div>
        <p className="mt-1.5 text-xs text-[#5C5C58] tabular-nums sm:mt-2">
          {loyalty.nextTier
            ? `Còn ${formatVND(loyalty.remainingForNext)} để lên hạng ${loyalty.nextTier}${compact ? '.' : ' (1 điểm = 10.000₫ chi tiêu, +20 điểm/đánh giá).'}`
            : 'Bạn đã đạt hạng cao nhất Kim cương. Cảm ơn đã đồng hành cùng SỢI Studio!'}
        </p>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {tierBenefits.perks.map((perk) => (
          <span
            key={perk}
            className="inline-flex items-center rounded-md border border-[#1D4ED8]/20 bg-[#EFF6FF] px-2.5 py-1 text-[11px] font-medium text-[#1D4ED8]"
          >
            {perk}
          </span>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3.5 py-2.5 sm:mt-4 sm:px-4 sm:py-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-pink-100 text-pink-700 sm:h-9 sm:w-9">
            <Cake className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-bold text-[#141413]">
              Quà sinh nhật hạng {loyalty.tier} · {formatVND(tierBenefits.birthdayGiftAmount)}
            </p>
            <p className="text-[11px] text-[#5C5C58]">
              {!effectiveBirthDate
                ? 'Nhập ngày sinh ở mục Thông tin cá nhân để tự mở quà.'
                : existingBirthdayVoucher
                  ? `Mã sinh nhật ${currentYear}: ${existingBirthdayVoucher.voucherCode} (-${formatVND(existingBirthdayVoucher.discountAmount)})`
                  : inBirthMonth
                    ? 'Đang trong tháng sinh nhật của bạn — nhận mã ưu đãi ngay!'
                    : `Tự động mở khóa vào tháng ${effectiveBirthDate.split('-')[1] || 'sinh nhật'} hằng năm.`}
            </p>
          </div>
        </div>
        {existingBirthdayVoucher ? (
          <button
            type="button"
            onClick={() => {
              const res = applyVoucherCode(existingBirthdayVoucher.voucherCode);
              navigator.clipboard?.writeText(existingBirthdayVoucher.voucherCode).catch(() => {});
              notify(res.ok ? `Đã chép & áp dụng ${existingBirthdayVoucher.voucherCode} vào giỏ.` : `Đã sao chép ${existingBirthdayVoucher.voucherCode}.`, 'success');
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#1D4ED8]/30 bg-white px-3 text-xs font-semibold text-[#1D4ED8] hover:bg-[#EFF6FF]"
          >
            <Copy className="h-3.5 w-3.5" />
            Dùng mã
          </button>
        ) : (
          <button
            type="button"
            disabled={!inBirthMonth || claimingBirthday}
            onClick={() => void handleClaimBirthday()}
            className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors ${
              inBirthMonth
                ? 'bg-[#1D4ED8] text-white hover:bg-[#1E40AF]'
                : 'cursor-not-allowed border border-[#E4E4E0] bg-white text-[#8C8C88]'
            }`}
          >
            <Gift className="h-3.5 w-3.5" />
            {claimingBirthday ? 'Đang tạo...' : inBirthMonth ? 'Nhận quà ngay' : 'Chưa tới tháng'}
          </button>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3.5 py-2.5 sm:px-4 sm:py-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-100 text-amber-700 sm:h-9 sm:w-9">
            <Flame className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-bold text-[#141413]">
              Điểm danh · Chuỗi {checkinState.streak} ngày
            </p>
            <p className="text-[11px] text-[#5C5C58]">
              Khả dụng: <strong className="font-mono text-[#1D4ED8]">{spendablePoints} điểm</strong>
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={checkedInToday}
          onClick={handleDailyCheckin}
          className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors ${
            checkedInToday
              ? 'border border-emerald-200 bg-emerald-50 text-emerald-700'
              : 'bg-[#141413] text-white hover:bg-[#1D4ED8]'
          }`}
        >
          {checkedInToday ? <Check className="h-3.5 w-3.5" /> : <Flame className="h-3.5 w-3.5" />}
          {checkedInToday ? 'Đã điểm danh' : 'Điểm danh'}
        </button>
      </div>
    </section>
  );

  const renderReferralSection = () => (
    <section className="rounded-xl border border-[#E4E4E0] bg-white p-5 lg:col-span-5 sm:p-6">
      <div className="flex items-center gap-2">
        <Gift className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
        <h2 className="font-display text-base font-bold text-[#141413]">Giới thiệu bạn bè</h2>
      </div>
      <p className="mt-1 text-xs text-[#5C5C58]">
        Chia sẻ mã của bạn hoặc nhập mã bạn bè để nhận ngay +20 điểm thưởng.
      </p>
      {profile?.referralCode && (
        <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 py-2">
          <span className="font-mono text-xs font-bold text-[#1D4ED8]">{profile.referralCode}</span>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(profile.referralCode || '').catch(() => {});
              setCopiedRef(true);
              window.setTimeout(() => setCopiedRef(false), 1800);
            }}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#141413] hover:text-[#1D4ED8]"
          >
            {copiedRef ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedRef ? 'Đã chép' : 'Sao chép'}
          </button>
        </div>
      )}
      {profile?.referredBy ? (
        <p className="mt-3 text-xs text-emerald-700">
          Bạn đã áp dụng mã <strong className="font-mono">{profile.referredBy}</strong> (+20 điểm).
        </p>
      ) : (
        <form onSubmit={handleApplyRef} className="mt-3 flex gap-2">
          <input
            value={refInput}
            onChange={(e) => setRefInput(e.target.value.toUpperCase())}
            placeholder="Nhập mã SOI-REF-..."
            className="h-9 flex-1 rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 font-mono text-xs uppercase text-[#141413]"
          />
          <button
            type="submit"
            className="h-9 rounded-lg bg-[#141413] px-3 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
          >
            Áp dụng
          </button>
        </form>
      )}
      {refMsg && (
        <p className={`mt-2 text-xs ${refMsg.ok ? 'text-emerald-700' : 'text-red-600'}`}>{refMsg.text}</p>
      )}
    </section>
  );

  const renderRewardsSection = () => (
    <section className="rounded-xl border border-[#E4E4E0] bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Ticket className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
          <h2 className="font-display text-base font-bold text-[#141413]">Trung tâm Đổi điểm lấy Voucher</h2>
        </div>
        <span className="font-mono text-xs font-bold text-[#1D4ED8] tabular-nums">
          Số dư khả dụng: {spendablePoints} điểm
        </span>
      </div>
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {LOYALTY_REWARD_OPTIONS.map((opt) => {
          const canAfford = spendablePoints >= opt.pointsCost;
          return (
            <div key={opt.id} className="flex flex-col justify-between rounded-xl border border-[#E4E4E0] bg-[#F7F7F5] p-4">
              <div>
                <p className="font-display text-sm font-bold text-[#141413]">{opt.title}</p>
                <p className="mt-1 text-xs text-[#5C5C58]">{opt.description}</p>
              </div>
              <div className="mt-4 flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-bold text-[#1D4ED8] tabular-nums">{opt.pointsCost} điểm</span>
                <button
                  type="button"
                  disabled={!canAfford || redeemingId === opt.id}
                  onClick={() => void handleRedeemReward(opt.id)}
                  className={`h-8 rounded-lg px-3 text-xs font-semibold transition-colors ${
                    canAfford
                      ? 'bg-[#141413] text-white hover:bg-[#1D4ED8] disabled:opacity-50'
                      : 'cursor-not-allowed border border-[#E4E4E0] bg-white text-[#8C8C88]'
                  }`}
                >
                  {redeemingId === opt.id ? 'Đang đổi...' : canAfford ? 'Đổi ngay' : 'Chưa đủ điểm'}
                </button>
              </div>
            </div>
          );
        })}
      </div>
      {redemptions.length > 0 && (
        <div className="mt-4 border-t border-[#E4E4E0] pt-4">
          <p className="text-xs font-semibold text-[#141413]">Mã đã đổi ({redemptions.length})</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {redemptions.slice(0, 6).map((rd) => (
              <button
                key={rd.id}
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(rd.voucherCode).catch(() => {});
                  setCopiedVoucherCode(rd.voucherCode);
                  window.setTimeout(() => setCopiedVoucherCode(''), 1800);
                }}
                className="inline-flex items-center gap-2 rounded-lg border border-[#1D4ED8]/30 bg-[#EFF6FF] px-3 py-1.5 text-xs hover:bg-[#DBEAFE]"
              >
                <span className="font-mono font-bold text-[#1D4ED8]">{rd.voucherCode}</span>
                <span className="text-[#5C5C58]">{rd.rewardTitle}</span>
                {copiedVoucherCode === rd.voucherCode ? (
                  <Check className="h-3.5 w-3.5 text-emerald-700" />
                ) : (
                  <Copy className="h-3.5 w-3.5 text-[#1D4ED8]" />
                )}
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );

  const renderProfileForm = (idSuffix = '') => (
    <form onSubmit={handleSave} className="rounded-xl border border-[#E4E4E0] bg-white p-5 sm:p-6">
      <div className="flex items-center gap-2">
        <ShieldCheck className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
        <h2 className="font-display text-lg font-bold text-[#141413]">Thông tin cá nhân</h2>
      </div>

      <div className="mt-4 space-y-4">
        <div>
          <label htmlFor={`acc-name${idSuffix}`} className="block text-xs font-semibold text-[#141413]">Họ và tên</label>
          <input
            id={`acc-name${idSuffix}`}
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="mt-1.5 h-11 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3.5 text-sm text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
          />
        </div>
        <div>
          <label htmlFor={`acc-phone${idSuffix}`} className="block text-xs font-semibold text-[#141413]">Số điện thoại</label>
          <input
            id={`acc-phone${idSuffix}`}
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="0912345678"
            className="mt-1.5 h-11 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3.5 text-sm text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
          />
        </div>
        <div>
          <label htmlFor={`acc-address${idSuffix}`} className="block text-xs font-semibold text-[#141413]">Địa chỉ mặc định</label>
          <textarea
            id={`acc-address${idSuffix}`}
            rows={2}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Số nhà, đường, quận/huyện, tỉnh/thành"
            className="mt-1.5 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] p-3 text-sm text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
          />
        </div>
        <div>
          <label htmlFor={`acc-dob${idSuffix}`} className="flex items-center gap-1.5 text-xs font-semibold text-[#141413]">
            <Cake className="h-3.5 w-3.5 text-pink-600" aria-hidden="true" />
            Ngày sinh (nhận mã quà sinh nhật tự động)
          </label>
          <input
            id={`acc-dob${idSuffix}`}
            type="date"
            value={birthDate}
            onChange={(e) => setBirthDate(e.target.value)}
            className="mt-1.5 h-11 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3.5 text-sm text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={saving}
          className="h-11 w-full rounded-lg bg-[#141413] text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
        >
          {saving ? 'Đang lưu...' : 'Lưu thông tin'}
        </button>
      </div>
    </form>
  );

  const renderAddressBook = () => (
    <section className="rounded-xl border border-[#E4E4E0] bg-white p-5 sm:p-6">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MapPin className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
          <h2 className="font-display text-base font-bold text-[#141413]">Sổ địa chỉ ({savedAddresses.length})</h2>
        </div>
        <button
          type="button"
          onClick={() => setShowAddrForm((v) => !v)}
          className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E4E4E0] px-2.5 text-xs font-semibold text-[#141413] hover:border-[#141413]"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Thêm
        </button>
      </div>

      {showAddrForm && (
        <form onSubmit={handleSaveAddress} className="mt-4 space-y-2.5 rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] p-3.5 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <input
              value={addrLabel}
              onChange={(e) => setAddrLabel(e.target.value)}
              placeholder="Nhãn (Nhà / Công ty)"
              className="h-9 rounded-md border border-[#E4E4E0] bg-white px-2.5"
            />
            <input
              value={addrPhone}
              onChange={(e) => setAddrPhone(e.target.value)}
              placeholder="SĐT nhận hàng"
              className="h-9 rounded-md border border-[#E4E4E0] bg-white px-2.5"
            />
          </div>
          <input
            value={addrRecipient}
            onChange={(e) => setAddrRecipient(e.target.value)}
            placeholder="Tên người nhận"
            className="h-9 w-full rounded-md border border-[#E4E4E0] bg-white px-2.5"
          />
          <input
            value={addrText}
            onChange={(e) => setAddrText(e.target.value)}
            placeholder="Địa chỉ giao hàng chi tiết"
            className="h-9 w-full rounded-md border border-[#E4E4E0] bg-white px-2.5"
          />
          <label className="inline-flex items-center gap-2 text-xs text-[#5C5C58]">
            <input
              type="checkbox"
              checked={addrDefault}
              onChange={(e) => setAddrDefault(e.target.checked)}
              className="accent-[#1D4ED8]"
            />
            Đặt làm địa chỉ mặc định
          </label>
          <div className="flex gap-2">
            <button type="submit" className="h-8 flex-1 rounded-md bg-[#1D4ED8] font-semibold text-white">Lưu địa chỉ</button>
            <button type="button" onClick={() => setShowAddrForm(false)} className="h-8 rounded-md border border-[#E4E4E0] px-3">Hủy</button>
          </div>
        </form>
      )}

      {savedAddresses.length === 0 ? (
        <p className="mt-3 text-xs text-[#5C5C58]">Chưa có địa chỉ phụ. Thêm nhiều địa chỉ để chọn nhanh khi thanh toán.</p>
      ) : (
        <ul className="mt-4 space-y-2.5 text-xs">
          {savedAddresses.map((addr) => (
            <li key={addr.id} className="rounded-lg border border-[#E4E4E0] p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-[#141413]">
                    {addr.label} {addr.isDefault && <span className="ml-1 text-[11px] font-medium text-[#1D4ED8]">· Mặc định</span>}
                  </p>
                  <p className="mt-0.5 text-[#5C5C58]">{addr.recipientName} · {addr.phone}</p>
                  <p className="mt-0.5 text-[#3F3F3C]">{addr.address}</p>
                </div>
                <button
                  type="button"
                  onClick={() => deleteAddress(addr.id)}
                  aria-label={`Xóa địa chỉ ${addr.label}`}
                  className="text-[#5C5C58] hover:text-red-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              {!addr.isDefault && (
                <button
                  type="button"
                  onClick={() => setDefaultAddress(addr.id)}
                  className="mt-2 text-[11px] font-semibold text-[#1D4ED8] hover:underline"
                >
                  Đặt mặc định
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );

  const renderOrdersAndRma = () => (
    <div className="space-y-6">
      <div>
        <div className="mb-4 flex items-center gap-2">
          <Package className="h-5 w-5 text-[#141413]" aria-hidden="true" />
          <h2 className="font-display text-lg font-bold text-[#141413]">
            Lịch sử đơn hàng ({myOrders.length})
          </h2>
        </div>

        {myOrders.length === 0 ? (
          <div className="rounded-xl border border-[#E4E4E0] bg-white p-8 text-center text-sm text-[#5C5C58]">
            Bạn chưa có đơn hàng nào. Đơn mới sẽ tự động cập nhật trực tiếp tại đây.
          </div>
        ) : (
          <div className="space-y-4">
            {myOrders.map((order) => (
              <article key={order.id} className="rounded-xl border border-[#E4E4E0] bg-white p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4E4E0] pb-3">
                  <div>
                    <span className="font-mono text-sm font-bold text-[#141413]">{order.orderCode}</span>
                    <span className="mx-2 text-[#C4C4BF]">·</span>
                    <span className="text-xs font-medium text-[#1D4ED8]">
                      {ORDER_STATUS_LABELS[order.status]}
                    </span>
                  </div>
                  <span className="font-mono text-sm font-bold text-[#141413] tabular-nums">
                    {formatVND(order.total)}
                  </span>
                </div>

                <ul className="mt-3 space-y-1.5 text-sm text-[#3F3F3C]">
                  {order.items.map((item, idx) => (
                    <li key={idx} className="flex justify-between gap-3">
                      <span className="truncate">
                        {item.name} · {item.color} · {item.size} × {item.quantity}
                      </span>
                      <span className="font-mono text-xs text-[#5C5C58] tabular-nums">
                        {formatVND(item.price * item.quantity)}
                      </span>
                    </li>
                  ))}
                </ul>

                {order.packingProofUrl && isSafeImageUrl(order.packingProofUrl) && (
                  <div className="mt-3 flex items-center gap-3 rounded-lg border border-emerald-200 bg-emerald-50/70 p-2.5 text-xs">
                    <img
                      src={order.packingProofUrl}
                      alt={`Ảnh đóng gói đơn ${order.orderCode}`}
                      className="h-14 w-14 shrink-0 rounded-md border border-emerald-200 object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-1 font-semibold text-emerald-800">
                        <Camera className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        Đã chụp ảnh đóng gói kiểm đủ mẫu/size tại kho
                      </p>
                      <p className="mt-0.5 text-[11px] text-emerald-700">
                        {order.packedBy ? `Nhân viên: ${order.packedBy}` : 'Kho SỢI Studio'}
                        {order.packingProofAt ? ` · ${new Date(order.packingProofAt).toLocaleString('vi-VN')}` : ''}
                      </p>
                    </div>
                  </div>
                )}

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[#5C5C58]">
                  <span>{order.trackingNote || 'Đang xử lý đơn hàng'}</span>
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => void handleReorder(order)}
                      className="inline-flex items-center gap-1 font-semibold text-[#141413] hover:text-[#1D4ED8]"
                    >
                      <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
                      Đặt lại đơn cũ
                    </button>
                    {order.status === 'delivered' && (
                      <button
                        type="button"
                        onClick={() => {
                          setMobilePanel('none');
                          setRmaOrder(order);
                          setRmaType('exchange');
                          setRmaSize('L');
                          setRmaItemSummary(
                            order.items[0]
                              ? `${order.items[0].name} (${order.items[0].color} · ${order.items[0].size})`
                              : 'Toàn bộ đơn hàng',
                          );
                          setRmaImageUrl('');
                          setRmaReason('');
                        }}
                        className="inline-flex items-center gap-1 font-semibold text-[#1D4ED8] hover:underline"
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        Đổi size / Trả hàng
                      </button>
                    )}
                    {order.status === 'pending' && (
                      <button
                        type="button"
                        onClick={() => cancelOrder(order.id)}
                        className="font-semibold text-red-600 hover:underline"
                      >
                        Hủy đơn
                      </button>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {myReturnRequests.length > 0 && (
        <section className="rounded-xl border border-[#E4E4E0] bg-white p-5">
          <div className="mb-3 flex items-center gap-2">
            <RotateCcw className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
            <h2 className="font-display text-base font-bold text-[#141413]">
              Yêu cầu đổi / trả của tôi ({myReturnRequests.length})
            </h2>
          </div>
          <ul className="divide-y divide-[#E4E4E0] text-xs">
            {myReturnRequests.map((req) => {
              const steps: Array<{ key: ReturnRequestStatus; label: string }> = [
                { key: 'pending', label: 'Tiếp nhận' },
                { key: 'approved', label: 'Đã duyệt' },
                { key: 'completed', label: 'Hoàn tất' },
              ];
              const activeIdx =
                req.status === 'completed' ? 2 : req.status === 'approved' ? 1 : 0;
              return (
                <li key={req.id} className="py-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-[#141413]">
                      {req.orderCode} · {req.type === 'exchange' ? `Đổi size ${req.requestedSize || ''}` : 'Trả hàng'}
                    </span>
                    <span className={`font-semibold ${req.status === 'rejected' ? 'text-rose-600' : 'text-[#1D4ED8]'}`}>
                      {RMA_STATUS_LABELS[req.status]}
                    </span>
                  </div>
                  {req.status === 'rejected' ? (
                    <div className="mt-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-[11px] font-medium text-rose-700">
                      Yêu cầu không được duyệt. Vui lòng xem phản hồi từ shop bên dưới.
                    </div>
                  ) : (
                    <div className="mt-2.5 grid grid-cols-3 gap-2">
                      {steps.map((st, idx) => {
                        const done = idx <= activeIdx;
                        return (
                          <div key={st.key} className="space-y-1">
                            <div className={`h-1.5 rounded-full ${done ? 'bg-[#1D4ED8]' : 'bg-[#E4E4E0]'}`} />
                            <p className={`text-[10px] font-semibold ${done ? 'text-[#1D4ED8]' : 'text-[#8C8C88]'}`}>
                              {idx + 1}. {st.label}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {req.itemSummary && (
                    <p className="mt-2 text-[11px] font-medium text-[#5C5C58]">Mẫu: {req.itemSummary}</p>
                  )}
                  <p className="mt-1 text-[#3F3F3C]">{req.reason}</p>
                  {req.imageUrl && isSafeImageUrl(req.imageUrl) && (
                    <img
                      src={req.imageUrl}
                      alt="Ảnh đính kèm đổi trả"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                      className="mt-2 h-14 w-14 rounded-lg border border-[#E4E4E0] object-cover"
                    />
                  )}
                  {req.adminNote && (
                    <p className="mt-1 text-[#5C5C58] italic">Phản hồi shop: {req.adminNote}</p>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );

  const renderWishlistSection = (closeSheet?: () => void) => (
    <section>
      <div className="mb-3 flex items-center gap-2 sm:mb-4">
        <Heart className="h-4 w-4 text-rose-500" aria-hidden="true" />
        <h2 className="font-display text-base font-bold text-[#141413] sm:text-lg">
          Sản phẩm yêu thích ({wishlistProducts.length})
        </h2>
      </div>
      {wishlistProducts.length === 0 ? (
        <p className="rounded-xl border border-[#E4E4E0] bg-white p-5 text-xs text-[#5C5C58] sm:p-6">
          Bạn chưa lưu sản phẩm yêu thích nào. Chạm biểu tượng tim trên từng mẫu áo để lưu lại.
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {wishlistProducts.map((item) => (
            <div key={item.id} className="overflow-hidden rounded-xl border border-[#E4E4E0] bg-white">
              <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#ECECE8]">
                <button
                  type="button"
                  aria-label={`Xem ${item.name}`}
                  onClick={() => {
                    closeSheet?.();
                    onSelectProduct?.(item.id);
                  }}
                  className="absolute inset-0 block h-full w-full"
                >
                  <ProductImage src={item.imageUrl} alt={item.name} className="h-full w-full" />
                </button>
              </div>
              <div className="p-3">
                <p className="truncate font-display text-xs font-semibold text-[#141413]">{item.name}</p>
                <div className="mt-1.5 flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-[#141413] tabular-nums">
                    {formatVND(item.price)}
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleWishlist(item.id)}
                    className="text-[11px] font-medium text-rose-600 hover:underline"
                  >
                    Bỏ lưu
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );

  const renderRecentSection = (closeSheet?: () => void) => (
    <section>
      <h2 className="mb-3 font-display text-base font-bold text-[#141413] sm:mb-4 sm:text-lg">
        Đã xem gần đây ({recentProducts.length})
      </h2>
      {recentProducts.length === 0 ? (
        <p className="rounded-xl border border-[#E4E4E0] bg-white p-5 text-xs text-[#5C5C58] sm:p-6">
          Các mẫu áo bạn mở xem sẽ tự động xuất hiện tại đây để tiện so sánh.
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {recentProducts.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                closeSheet?.();
                onSelectProduct?.(item.id);
              }}
              className="overflow-hidden rounded-xl border border-[#E4E4E0] bg-white text-left hover:border-[#141413]"
            >
              <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#ECECE8]">
                <ProductImage src={item.imageUrl} alt={item.name} className="absolute inset-0 h-full w-full" />
              </div>
              <div className="p-3">
                <p className="truncate font-display text-xs font-semibold text-[#141413]">{item.name}</p>
                <p className="mt-0.5 font-mono text-xs text-[#5C5C58] tabular-nums">{formatVND(item.price)}</p>
              </div>
            </button>
          ))}
        </div>
      )}
    </section>
  );

  return (
    <div className="mx-auto max-w-[1520px] px-4 py-8 pb-28 sm:px-6 lg:px-10 xl:px-12 2xl:px-16">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E4E4E0] pb-6">
        <div className="flex items-center gap-4">
          {user.photoURL && !avatarFailed ? (
            <img
              src={user.photoURL}
              alt={user.displayName || 'Ảnh đại diện'}
              referrerPolicy="no-referrer"
              onError={() => setAvatarFailed(true)}
              className="h-14 w-14 rounded-full border border-[#E4E4E0] object-cover"
            />
          ) : (
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#141413] text-lg font-bold text-white">
              {(user.displayName || 'K')[0]}
            </div>
          )}
          <div>
            <h1 className="font-display text-2xl font-bold text-[#141413]">
              {profile?.displayName || user.displayName || 'Khách hàng'}
            </h1>
            <p className="text-sm text-[#5C5C58]">
              {user.email} · Tài khoản Khách hàng
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              void requestNotificationPermission();
              fetch('/api/features/push-subscribe', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  endpointHint: `pwa-${user.uid.slice(0, 12)}`,
                  userId: user.uid,
                }),
              }).catch(() => {});
            }}
            className={`inline-flex h-10 items-center gap-2 rounded-lg border px-3.5 text-xs font-semibold transition-colors ${
              notificationsEnabled
                ? 'border-[#1D4ED8]/30 bg-[#1D4ED8]/5 text-[#1D4ED8]'
                : 'border-[#E4E4E0] bg-white text-[#141413] hover:border-[#141413]'
            }`}
          >
            <Bell className="h-4 w-4" aria-hidden="true" />
            {notificationsEnabled ? 'Đã bật thông báo' : 'Bật thông báo đơn'}
          </button>
          <button
            type="button"
            onClick={logout}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E4E4E0] bg-white px-4 text-xs font-semibold text-[#141413] hover:border-[#141413]"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Đăng xuất
          </button>
        </div>
      </div>

      {/* Mobile Compact Loyalty + Latest Order + 2x2 Popup Grid (md:hidden) */}
      <div className="mt-5 space-y-3 md:hidden">
        {renderLoyaltySection(true)}

        {myOrders[0] && (
          <button
            type="button"
            onClick={() => setMobilePanel('orders')}
            className="flex w-full items-center justify-between gap-3 rounded-xl border border-[#E4E4E0] bg-white px-4 py-3 text-left"
          >
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-[#5C5C58]">Đơn hàng gần nhất</p>
              <p className="truncate text-xs font-bold text-[#141413]">
                <span className="font-mono">{myOrders[0].orderCode}</span> · {ORDER_STATUS_LABELS[myOrders[0].status]}
              </p>
            </div>
            <span className="shrink-0 font-mono text-xs font-bold text-[#1D4ED8] tabular-nums">
              {formatVND(myOrders[0].total)}
            </span>
          </button>
        )}

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => setMobilePanel('orders')}
            className="flex items-start gap-2.5 rounded-xl border border-[#E4E4E0] bg-white p-3.5 text-left hover:border-[#141413]"
          >
            <Package className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]" aria-hidden="true" />
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-[#141413]">Đơn hàng ({myOrders.length})</p>
              <p className="mt-0.5 truncate text-[11px] text-[#5C5C58]">Theo dõi · Đổi trả</p>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setMobilePanel('profile')}
            className="flex items-start gap-2.5 rounded-xl border border-[#E4E4E0] bg-white p-3.5 text-left hover:border-[#141413]"
          >
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]" aria-hidden="true" />
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-[#141413]">Hồ sơ &amp; Địa chỉ</p>
              <p className="mt-0.5 truncate text-[11px] text-[#5C5C58]">{savedAddresses.length} địa chỉ đã lưu</p>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setMobilePanel('rewards')}
            className="flex items-start gap-2.5 rounded-xl border border-[#1D4ED8]/25 bg-[#EFF6FF]/60 p-3.5 text-left hover:border-[#1D4ED8]"
          >
            <Ticket className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]" aria-hidden="true" />
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-[#141413]">Đổi điểm &amp; Giới thiệu</p>
              <p className="mt-0.5 truncate text-[11px] text-[#5C5C58]">{spendablePoints}đ khả dụng</p>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setMobilePanel('saved')}
            className="flex items-start gap-2.5 rounded-xl border border-[#E4E4E0] bg-white p-3.5 text-left hover:border-[#141413]"
          >
            <Heart className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" aria-hidden="true" />
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-[#141413]">Yêu thích ({wishlistProducts.length})</p>
              <p className="mt-0.5 truncate text-[11px] text-[#5C5C58]">&amp; Đã xem ({recentProducts.length})</p>
            </div>
          </button>
        </div>
      </div>

      {/* Desktop Loyalty & Referral Grid */}
      <div className="mt-6 hidden grid-cols-1 gap-6 md:grid lg:grid-cols-12">
        {renderLoyaltySection(false)}
        {renderReferralSection()}
      </div>

      {/* Desktop Loyalty Rewards Center */}
      <div className="mt-6 hidden md:block">
        {renderRewardsSection()}
      </div>

      {/* Desktop Profile & Orders Grid */}
      <div className="mt-8 hidden grid-cols-1 gap-8 md:grid lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-5">
          {renderProfileForm('')}
          {renderAddressBook()}
        </div>

        <section className="lg:col-span-7">
          {renderOrdersAndRma()}
        </section>
      </div>

      {/* Desktop Wishlist & Recently Viewed */}
      <div className="mt-10 hidden grid-cols-1 gap-8 border-t border-[#E4E4E0] pt-8 md:grid lg:grid-cols-2">
        {renderWishlistSection()}
        {renderRecentSection()}
      </div>

      {/* Mobile Bottom-Sheet Popups */}
      <MobileSheet
        open={mobilePanel === 'orders'}
        onClose={() => setMobilePanel('none')}
        title={`Đơn hàng của tôi (${myOrders.length})`}
        subtitle="Theo dõi vận đơn, đặt lại & đổi trả"
      >
        {renderOrdersAndRma()}
      </MobileSheet>

      <MobileSheet
        open={mobilePanel === 'profile'}
        onClose={() => setMobilePanel('none')}
        title="Hồ sơ & Sổ địa chỉ"
        subtitle="Quản lý thông tin liên hệ & địa chỉ giao nhanh"
      >
        <div className="space-y-4">
          {renderProfileForm('-mob')}
          {renderAddressBook()}
        </div>
      </MobileSheet>

      <MobileSheet
        open={mobilePanel === 'rewards'}
        onClose={() => setMobilePanel('none')}
        title="Đổi điểm & Giới thiệu bạn bè"
        subtitle={`Điểm khả dụng: ${spendablePoints} điểm`}
      >
        <div className="space-y-4">
          {renderRewardsSection()}
          {renderReferralSection()}
        </div>
      </MobileSheet>

      <MobileSheet
        open={mobilePanel === 'saved'}
        onClose={() => setMobilePanel('none')}
        title="Yêu thích & Đã xem gần đây"
        subtitle={`${wishlistProducts.length} mẫu yêu thích · ${recentProducts.length} vừa xem`}
      >
        <div className="space-y-6">
          {renderWishlistSection(() => setMobilePanel('none'))}
          {renderRecentSection(() => setMobilePanel('none'))}
        </div>
      </MobileSheet>

      {/* Return / Exchange RMA Modal */}
      {rmaOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Gửi yêu cầu đổi size hoặc trả hàng"
          onClick={(e) => { if (e.target === e.currentTarget) setRmaOrder(null); }}
        >
          <form onSubmit={handleSubmitRma} className="w-full max-w-md rounded-2xl border border-[#E4E4E0] bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[#141413]">
                Đổi / Trả đơn {rmaOrder.orderCode}
              </h2>
              <button
                type="button"
                onClick={() => setRmaOrder(null)}
                aria-label="Đóng"
                className="rounded-lg p-1.5 text-[#5C5C58] hover:bg-[#F7F7F5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setRmaType('exchange')}
                  className={`h-10 rounded-lg border text-xs font-semibold ${rmaType === 'exchange' ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white' : 'border-[#E4E4E0] text-[#141413]'}`}
                >
                  Đổi size
                </button>
                <button
                  type="button"
                  onClick={() => setRmaType('return')}
                  className={`h-10 rounded-lg border text-xs font-semibold ${rmaType === 'return' ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white' : 'border-[#E4E4E0] text-[#141413]'}`}
                >
                  Trả hàng / Hoàn tiền
                </button>
              </div>
              <div>
                <label htmlFor="rma-item" className="block text-xs font-semibold text-[#141413]">Sản phẩm cần đổi / trả</label>
                <select
                  id="rma-item"
                  value={rmaItemSummary}
                  onChange={(e) => setRmaItemSummary(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 text-xs font-medium"
                >
                  {rmaOrder.items.map((it, idx) => {
                    const label = `${it.name} (${it.color} · ${it.size})`;
                    return (
                      <option key={idx} value={label}>
                        {label}
                      </option>
                    );
                  })}
                  <option value="Toàn bộ đơn hàng">Toàn bộ đơn hàng</option>
                </select>
              </div>
              {rmaType === 'exchange' && (
                <div>
                  <label htmlFor="rma-size" className="block text-xs font-semibold text-[#141413]">Size mong muốn đổi sang</label>
                  <select
                    id="rma-size"
                    value={rmaSize}
                    onChange={(e) => setRmaSize(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 text-xs font-semibold"
                  >
                    {['S', 'M', 'L', 'XL', 'XXL'].map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label htmlFor="rma-reason" className="block text-xs font-semibold text-[#141413]">Lý do chi tiết *</label>
                <textarea
                  id="rma-reason"
                  rows={3}
                  required
                  value={rmaReason}
                  onChange={(e) => setRmaReason(e.target.value)}
                  placeholder="VD: Mặc hơi rộng, muốn đổi từ L xuống M..."
                  className="mt-1 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] p-3 text-xs focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <input
                  ref={rmaFileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => void handleUploadRmaImage(e.target.files?.[0])}
                />
                <button
                  type="button"
                  disabled={rmaUploading}
                  onClick={() => rmaFileRef.current?.click()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 text-xs font-semibold text-[#141413] hover:border-[#141413]"
                >
                  {rmaImageUrl ? <ImagePlus className="h-3.5 w-3.5 text-[#1D4ED8]" /> : <Upload className="h-3.5 w-3.5" />}
                  {rmaUploading ? 'Đang tải...' : rmaImageUrl ? 'Đổi ảnh đính kèm' : 'Đính kèm ảnh (tùy chọn)'}
                </button>
                {rmaImageUrl && isSafeImageUrl(rmaImageUrl) && (
                  <img
                    src={rmaImageUrl}
                    alt="Ảnh đổi trả"
                    className="h-10 w-10 rounded-lg border border-[#E4E4E0] object-cover"
                  />
                )}
              </div>
              <button
                type="submit"
                disabled={rmaSubmitting}
                className="h-11 w-full rounded-lg bg-[#1D4ED8] text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-50"
              >
                {rmaSubmitting ? 'Đang gửi...' : 'Gửi yêu cầu'}
              </button>
            </div>
          </form>
        </div>
      )}

      <AccountSuiteSection />
    </div>
  );
}
