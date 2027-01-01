import { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, Cake, Camera, Check, Copy, Flame, Gift, Heart, ImagePlus, LogOut, MapPin, Package, Plus, RotateCcw, ShieldCheck, ShoppingBag, Ticket, Trash2, Upload, UserRound, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useI18n } from '../contexts/LanguageContext';
import { BodyPortal } from './BodyPortal';
import {
  canCustomerCancelOrder,
  CUSTOMER_CANCEL_LOCKED_NOTE,
  formatVND,
  getTierBenefits,
  isBirthdayWindow,
  isSafeImageUrl,
  ORDER_STATUS_LABELS,
  shouldShowOrderConfirmedLockNote,
} from '../utils/commerce';
import { computeCheckinBonus, LOYALTY_REWARD_OPTIONS, type LoyaltyRedemption } from '../utils/features';
import { prepareImageDataUrlForUpload, uploadImageDataUrl } from '../utils/mediaUpload';
import type { LoyaltyTier, Order, Product, ReturnRequestStatus, SizeOption } from '../types';
import { ProductImage } from './ProductImage';
import { AccountSuiteSection } from './AccountSuiteSection';
import { computeMemberTierFromOrders } from '../utils/memberTier';
import { MemberTierCard } from '../features/loyalty/MemberTierCard';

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
  const { language, t } = useI18n();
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
  const [cancellingOrderId, setCancellingOrderId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'overview' | 'orders' | 'support' | 'profile'>('overview');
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

  // Single authoritative Member Tier source: completed (delivered) orders on Firestore
  const memberTierSummary = useMemo(() => {
    const base = computeMemberTierFromOrders(myOrders, {
      phone: profile?.phone,
      email: user?.email || profile?.email,
      userId: user?.uid,
    });
    const extraBonus = Math.max(0, Number(profile?.bonusPoints || 0)) + Math.max(0, checkinState.bonusPoints);
    return {
      ...base,
      points: base.points + extraBonus,
    };
  }, [myOrders, profile?.phone, profile?.email, profile?.bonusPoints, user?.email, user?.uid, checkinState.bonusPoints]);

  const unifiedLoyaltyTier: LoyaltyTier =
    memberTierSummary.tier === 'gold'
      ? 'Vàng'
      : memberTierSummary.tier === 'silver'
        ? 'Bạc'
        : 'Thành viên';

  const spendablePoints = Math.max(0, memberTierSummary.points - redeemedPointsSpent);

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
      const idToken = await user.getIdToken();
      const resp = await fetch('/api/features/redeem-points', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          userId: user.uid,
          userEmail: user.email || '',
          rewardId,
          availablePoints: memberTierSummary.points,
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
    setBirthDate(profile?.birthday || profile?.birthDate || '');
    setAddrRecipient(profile?.displayName || user?.displayName || '');
    setAddrPhone(profile?.phone || '');
  }, [profile, user]);

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 pb-28 sm:py-24">
        <div className="rounded-xl border border-[#E4E4E0] bg-white p-8 text-center dark:border-[#27272A] dark:bg-[#111113]">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#F7F7F5] text-[#141413] dark:bg-[#18181B] dark:text-[#FAFAFA]">
            <UserRound className="h-6 w-6" />
          </div>
          <h1 className="mt-4 font-display text-2xl font-bold text-[#141413] dark:text-[#FAFAFA]">
            {language === 'vi' ? 'Đăng nhập Khách hàng' : 'Customer Sign In'}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#5C5C58] dark:text-[#A1A1AA]">
            {language === 'vi'
              ? 'Đồng bộ giỏ hàng giữa điện thoại và máy tính, lưu sổ địa chỉ, nhận điểm thưởng giới thiệu và theo dõi đơn hàng theo thời gian thực.'
              : 'Sync your bag across devices, save addresses, earn referral rewards, and track orders in real time.'}
          </p>

          <button
            type="button"
            onClick={signInWithGoogle}
            className="mt-6 flex h-12 w-full items-center justify-center gap-3 rounded-lg bg-[#141413] text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="currentColor" d="M21.8 12.23c0-.68-.06-1.36-.18-2.02H12v3.83h5.5a4.7 4.7 0 0 1-2.04 3.09v2.56h3.3c1.93-1.78 3.04-4.4 3.04-7.46Z" />
              <path fill="currentColor" fillOpacity=".85" d="M12 22c2.76 0 5.07-.91 6.76-2.48l-3.3-2.56c-.92.62-2.09.98-3.46.98-2.66 0-4.91-1.8-5.72-4.21H2.87v2.64A10 10 0 0 0 12 22Z" />
              <path fill="currentColor" fillOpacity=".7" d="M6.28 13.73a6 6 0 0 1 0-3.46V7.63H2.87a10 10 0 0 0 0 8.74l3.41-2.64Z" />
              <path fill="currentColor" fillOpacity=".9" d="M12 6.06c1.5 0 2.85.52 3.91 1.53l2.93-2.93A9.97 9.97 0 0 0 12 2a10 10 0 0 0-9.13 5.63l3.41 2.64C7.09 7.86 9.34 6.06 12 6.06Z" />
            </svg>
            {t('common.signInWithGoogle')}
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

  const tierBenefits = getTierBenefits(unifiedLoyaltyTier, 0);
  const effectiveBirthDate = (birthDate || profile?.birthday || profile?.birthDate || '').trim();
  const inBirthMonth = isBirthdayWindow(effectiveBirthDate);
  const currentYear = new Date().getFullYear();
  const existingBirthdayVoucher = redemptions.find((r) => r.rewardId === `birthday-${currentYear}`);

  const handleClaimBirthday = async () => {
    if (claimingBirthday) return;
    setClaimingBirthday(true);
    try {
      const savedBirth = (profile?.birthday || profile?.birthDate || '').trim();
      if (birthDate.trim() && birthDate.trim() !== savedBirth) {
        await saveUserProfile({ displayName, phone, address, birthDate: birthDate.trim() });
      }
      const res = await claimBirthdayGift(birthDate.trim() || savedBirth);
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
    <section className={`space-y-4 rounded-xl border border-[#E4E4E0] bg-white dark:border-[#27272A] dark:bg-[#111113] lg:col-span-7 ${compact ? 'p-4' : 'p-5 sm:p-6'}`}>
      <MemberTierCard summary={memberTierSummary} />

      <div className="flex flex-wrap gap-1.5">
        {tierBenefits.perks.map((perk) => (
          <span
            key={perk}
            className="inline-flex items-center rounded-md border border-[#1D4ED8]/20 bg-[#EFF6FF] px-2.5 py-1 text-[11px] font-medium text-[#1D4ED8] dark:border-blue-500/35 dark:bg-blue-950/40 dark:text-blue-300"
          >
            {perk}
          </span>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3.5 py-2.5 dark:border-[#27272A] dark:bg-[#18181B] sm:px-4 sm:py-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-pink-100 text-pink-700 dark:bg-pink-950/60 dark:text-pink-300 sm:h-9 sm:w-9">
            <Cake className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-bold text-[#141413] dark:text-[#FAFAFA]">
              Quà sinh nhật hạng {memberTierSummary.label} · {formatVND(tierBenefits.birthdayGiftAmount)}
            </p>
            <p className="text-[11px] text-[#5C5C58] dark:text-[#A1A1AA]">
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
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#1D4ED8]/30 bg-white px-3 text-xs font-semibold text-[#1D4ED8] hover:bg-[#EFF6FF] dark:border-blue-500/35 dark:bg-[#111113] dark:text-blue-400 dark:hover:bg-blue-950/40"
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
                : 'cursor-not-allowed border border-[#E4E4E0] bg-white text-[#8C8C88] dark:border-[#27272A] dark:bg-[#111113] dark:text-[#71717A]'
            }`}
          >
            <Gift className="h-3.5 w-3.5" />
            {claimingBirthday ? 'Đang tạo...' : inBirthMonth ? 'Nhận quà ngay' : 'Chưa tới tháng'}
          </button>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3.5 py-2.5 dark:border-[#27272A] dark:bg-[#18181B] sm:px-4 sm:py-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 sm:h-9 sm:w-9">
            <Flame className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-bold text-[#141413] dark:text-[#FAFAFA]">
              Điểm danh · Chuỗi {checkinState.streak} ngày
            </p>
            <p className="text-[11px] text-[#5C5C58] dark:text-[#A1A1AA]">
              Khả dụng: <strong className="font-mono text-[#1D4ED8] dark:text-blue-400">{spendablePoints} điểm</strong>
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={checkedInToday}
          onClick={handleDailyCheckin}
          className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors ${
            checkedInToday
              ? 'border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-950/40 dark:text-emerald-300'
              : 'bg-[#141413] text-white hover:bg-[#1D4ED8] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200'
          }`}
        >
          {checkedInToday ? <Check className="h-3.5 w-3.5" /> : <Flame className="h-3.5 w-3.5" />}
          {checkedInToday ? 'Đã điểm danh' : 'Điểm danh'}
        </button>
      </div>
    </section>
  );

  const renderReferralSection = () => (
    <section className="rounded-xl border border-[#E4E4E0] bg-white p-5 dark:border-[#27272A] dark:bg-[#111113] lg:col-span-5 sm:p-6">
      <div className="flex items-center gap-2">
        <Gift className="h-4 w-4 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
        <h2 className="font-display text-base font-bold text-[#141413] dark:text-[#FAFAFA]">Giới thiệu bạn bè</h2>
      </div>
      <p className="mt-1 text-xs text-[#5C5C58] dark:text-[#A1A1AA]">
        Chia sẻ mã của bạn hoặc nhập mã bạn bè để nhận ngay +20 điểm thưởng.
      </p>
      {profile?.referralCode && (
        <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 py-2 dark:border-[#27272A] dark:bg-[#18181B]">
          <span className="font-mono text-xs font-bold text-[#1D4ED8] dark:text-blue-400">{profile.referralCode}</span>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(profile.referralCode || '').catch(() => {});
              setCopiedRef(true);
              window.setTimeout(() => setCopiedRef(false), 1800);
            }}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#141413] hover:text-[#1D4ED8] dark:text-[#FAFAFA] dark:hover:text-blue-400"
          >
            {copiedRef ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedRef ? 'Đã chép' : 'Sao chép'}
          </button>
        </div>
      )}
      {profile?.referredBy ? (
        <p className="mt-3 text-xs text-emerald-700 dark:text-emerald-400">
          Bạn đã áp dụng mã <strong className="font-mono">{profile.referredBy}</strong> (+20 điểm).
        </p>
      ) : (
        <form onSubmit={handleApplyRef} className="mt-3 flex gap-2">
          <input
            value={refInput}
            onChange={(e) => setRefInput(e.target.value.toUpperCase())}
            placeholder="Nhập mã SOI-REF-..."
            className="h-9 flex-1 rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 font-mono text-xs uppercase text-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:placeholder:text-[#71717A]"
          />
          <button
            type="submit"
            className="h-9 rounded-lg bg-[#141413] px-3 text-xs font-semibold text-white hover:bg-[#1D4ED8] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
          >
            Áp dụng
          </button>
        </form>
      )}
      {refMsg && (
        <p className={`mt-2 text-xs ${refMsg.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>{refMsg.text}</p>
      )}
    </section>
  );

  const renderRewardsSection = () => (
    <section className="rounded-xl border border-[#E4E4E0] bg-white p-5 dark:border-[#27272A] dark:bg-[#111113] sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Ticket className="h-4 w-4 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
          <h2 className="font-display text-base font-bold text-[#141413] dark:text-[#FAFAFA]">Trung tâm Đổi điểm lấy Voucher</h2>
        </div>
        <span className="font-mono text-xs font-bold text-[#1D4ED8] tabular-nums dark:text-blue-400">
          Số dư khả dụng: {spendablePoints} điểm
        </span>
      </div>
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {LOYALTY_REWARD_OPTIONS.map((opt) => {
          const canAfford = spendablePoints >= opt.pointsCost;
          return (
            <div key={opt.id} className="flex flex-col justify-between rounded-xl border border-[#E4E4E0] bg-[#F7F7F5] p-4 dark:border-[#27272A] dark:bg-[#18181B]">
              <div>
                <p className="font-display text-sm font-bold text-[#141413] dark:text-[#FAFAFA]">{opt.title}</p>
                <p className="mt-1 text-xs text-[#5C5C58] dark:text-[#A1A1AA]">{opt.description}</p>
              </div>
              <div className="mt-4 flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-bold text-[#1D4ED8] tabular-nums dark:text-blue-400">{opt.pointsCost} điểm</span>
                <button
                  type="button"
                  disabled={!canAfford || redeemingId === opt.id}
                  onClick={() => void handleRedeemReward(opt.id)}
                  className={`h-8 rounded-lg px-3 text-xs font-semibold transition-colors ${
                    canAfford
                      ? 'bg-[#141413] text-white hover:bg-[#1D4ED8] disabled:opacity-50 dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200'
                      : 'cursor-not-allowed border border-[#E4E4E0] bg-white text-[#8C8C88] dark:border-[#27272A] dark:bg-[#111113] dark:text-[#71717A]'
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
        <div className="mt-4 border-t border-[#E4E4E0] pt-4 dark:border-[#27272A]">
          <p className="text-xs font-semibold text-[#141413] dark:text-[#FAFAFA]">Mã đã đổi ({redemptions.length})</p>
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
                className="inline-flex items-center gap-2 rounded-lg border border-[#1D4ED8]/30 bg-[#EFF6FF] px-3 py-1.5 text-xs hover:bg-[#DBEAFE] dark:border-blue-500/35 dark:bg-blue-950/40 dark:hover:bg-blue-950/60"
              >
                <span className="font-mono font-bold text-[#1D4ED8] dark:text-blue-400">{rd.voucherCode}</span>
                <span className="text-[#5C5C58] dark:text-[#A1A1AA]">{rd.rewardTitle}</span>
                {copiedVoucherCode === rd.voucherCode ? (
                  <Check className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5 text-[#1D4ED8] dark:text-blue-400" />
                )}
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );

  const renderProfileForm = (idSuffix = '') => (
    <form onSubmit={handleSave} className="rounded-xl border border-[#E4E4E0] bg-white p-5 dark:border-[#27272A] dark:bg-[#111113] sm:p-6">
      <div className="flex items-center gap-2">
        <ShieldCheck className="h-4 w-4 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
        <h2 className="font-display text-lg font-bold text-[#141413] dark:text-[#FAFAFA]">Thông tin cá nhân</h2>
      </div>

      <div className="mt-4 space-y-4">
        <div>
          <label htmlFor={`acc-name${idSuffix}`} className="block text-xs font-semibold text-[#141413] dark:text-[#FAFAFA]">Họ và tên</label>
          <input
            id={`acc-name${idSuffix}`}
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="mt-1.5 h-11 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3.5 text-sm text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:focus:border-blue-500 dark:focus:bg-[#18181B]"
          />
        </div>
        <div>
          <label htmlFor={`acc-phone${idSuffix}`} className="block text-xs font-semibold text-[#141413] dark:text-[#FAFAFA]">Số điện thoại</label>
          <input
            id={`acc-phone${idSuffix}`}
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="0912345678"
            className="mt-1.5 h-11 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3.5 text-sm text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:focus:border-blue-500 dark:focus:bg-[#18181B]"
          />
        </div>
        <div>
          <label htmlFor={`acc-address${idSuffix}`} className="block text-xs font-semibold text-[#141413] dark:text-[#FAFAFA]">Địa chỉ mặc định</label>
          <textarea
            id={`acc-address${idSuffix}`}
            rows={2}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Số nhà, đường, quận/huyện, tỉnh/thành"
            className="mt-1.5 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] p-3 text-sm text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:focus:border-blue-500 dark:focus:bg-[#18181B]"
          />
        </div>
        <div>
          <label htmlFor={`acc-dob${idSuffix}`} className="flex items-center gap-1.5 text-xs font-semibold text-[#141413] dark:text-[#FAFAFA]">
            <Cake className="h-3.5 w-3.5 text-pink-600 dark:text-pink-400" aria-hidden="true" />
            Ngày sinh (nhận mã quà sinh nhật tự động)
          </label>
          <input
            id={`acc-dob${idSuffix}`}
            type="date"
            value={birthDate}
            onChange={(e) => setBirthDate(e.target.value)}
            className="mt-1.5 box-border h-11 w-full min-w-0 max-w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3.5 text-sm text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:focus:border-blue-500 dark:focus:bg-[#18181B]"
          />
        </div>
        <button
          type="submit"
          disabled={saving}
          className="h-11 w-full rounded-lg bg-[#141413] text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50 dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
        >
          {saving ? 'Đang lưu...' : 'Lưu thông tin'}
        </button>
      </div>
    </form>
  );

  const renderAddressBook = () => (
    <section className="rounded-xl border border-[#E4E4E0] bg-white p-5 dark:border-[#27272A] dark:bg-[#111113] sm:p-6">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MapPin className="h-4 w-4 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
          <h2 className="font-display text-base font-bold text-[#141413] dark:text-[#FAFAFA]">Sổ địa chỉ ({savedAddresses.length})</h2>
        </div>
        <button
          type="button"
          onClick={() => setShowAddrForm((v) => !v)}
          className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E4E4E0] px-2.5 text-xs font-semibold text-[#141413] hover:border-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:hover:border-zinc-500"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Thêm
        </button>
      </div>

      {showAddrForm && (
        <form onSubmit={handleSaveAddress} className="mt-4 space-y-2.5 rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] p-3.5 text-xs dark:border-[#27272A] dark:bg-[#18181B]">
          <div className="grid grid-cols-2 gap-2">
            <input
              value={addrLabel}
              onChange={(e) => setAddrLabel(e.target.value)}
              placeholder="Nhãn (Nhà / Công ty)"
              className="h-9 rounded-md border border-[#E4E4E0] bg-white px-2.5 dark:border-[#27272A] dark:bg-[#111113] dark:text-[#FAFAFA]"
            />
            <input
              value={addrPhone}
              onChange={(e) => setAddrPhone(e.target.value)}
              placeholder="SĐT nhận hàng"
              className="h-9 rounded-md border border-[#E4E4E0] bg-white px-2.5 dark:border-[#27272A] dark:bg-[#111113] dark:text-[#FAFAFA]"
            />
          </div>
          <input
            value={addrRecipient}
            onChange={(e) => setAddrRecipient(e.target.value)}
            placeholder="Tên người nhận"
            className="h-9 w-full rounded-md border border-[#E4E4E0] bg-white px-2.5 dark:border-[#27272A] dark:bg-[#111113] dark:text-[#FAFAFA]"
          />
          <input
            value={addrText}
            onChange={(e) => setAddrText(e.target.value)}
            placeholder="Địa chỉ giao hàng chi tiết"
            className="h-9 w-full rounded-md border border-[#E4E4E0] bg-white px-2.5 dark:border-[#27272A] dark:bg-[#111113] dark:text-[#FAFAFA]"
          />
          <label className="inline-flex items-center gap-2 text-xs text-[#5C5C58] dark:text-[#A1A1AA]">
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
            <button type="button" onClick={() => setShowAddrForm(false)} className="h-8 rounded-md border border-[#E4E4E0] px-3 dark:border-[#27272A] dark:text-[#E4E4E7]">Hủy</button>
          </div>
        </form>
      )}

      {savedAddresses.length === 0 ? (
        <p className="mt-3 text-xs text-[#5C5C58] dark:text-[#A1A1AA]">Chưa có địa chỉ phụ. Thêm nhiều địa chỉ để chọn nhanh khi thanh toán.</p>
      ) : (
        <ul className="mt-4 space-y-2.5 text-xs">
          {savedAddresses.map((addr) => (
            <li key={addr.id} className="rounded-lg border border-[#E4E4E0] p-3 dark:border-[#27272A] dark:bg-[#18181B]">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-[#141413] dark:text-[#FAFAFA]">
                    {addr.label} {addr.isDefault && <span className="ml-1 text-[11px] font-medium text-[#1D4ED8] dark:text-blue-400">· Mặc định</span>}
                  </p>
                  <p className="mt-0.5 text-[#5C5C58] dark:text-[#A1A1AA]">{addr.recipientName} · {addr.phone}</p>
                  <p className="mt-0.5 text-[#3F3F3C] dark:text-zinc-300">{addr.address}</p>
                </div>
                <button
                  type="button"
                  onClick={() => deleteAddress(addr.id)}
                  aria-label={`Xóa địa chỉ ${addr.label}`}
                  className="text-[#5C5C58] hover:text-red-600 dark:text-[#A1A1AA] dark:hover:text-red-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              {!addr.isDefault && (
                <button
                  type="button"
                  onClick={() => setDefaultAddress(addr.id)}
                  className="mt-2 text-[11px] font-semibold text-[#1D4ED8] hover:underline dark:text-blue-400"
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

  const openRmaModalForOrder = (order: Order) => {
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
  };

  const renderOrdersList = () => (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Package className="h-5 w-5 text-[#141413] dark:text-zinc-100" aria-hidden="true" />
          <h2 className="font-display text-lg font-bold text-[#141413] dark:text-zinc-50">
            Lịch sử đơn hàng ({myOrders.length})
          </h2>
        </div>
      </div>

      {myOrders.length === 0 ? (
        <div className="rounded-xl border border-[#E4E4E0] bg-white p-8 text-center text-sm text-[#5C5C58] dark:border-zinc-800 dark:bg-[#111113] dark:text-zinc-400">
          Bạn chưa có đơn hàng nào. Đơn mới sẽ tự động cập nhật trực tiếp tại đây.
        </div>
      ) : (
        <div className="space-y-4">
          {myOrders.map((order) => (
            <article key={order.id} className="rounded-xl border border-[#E4E4E0] bg-white p-4 sm:p-5 dark:border-zinc-800 dark:bg-[#111113]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4E4E0] pb-3 dark:border-zinc-800">
                <div>
                  <span className="font-mono text-sm font-bold text-[#141413] dark:text-zinc-50">{order.orderCode}</span>
                  <span className="mx-2 text-[#C4C4BF] dark:text-zinc-600">·</span>
                  <span className="text-xs font-medium text-[#1D4ED8] dark:text-blue-400">
                    {ORDER_STATUS_LABELS[order.status]}
                  </span>
                </div>
                <span className="font-mono text-sm font-bold text-[#141413] tabular-nums dark:text-zinc-50">
                  {formatVND(order.total)}
                </span>
              </div>

              <ul className="mt-3 space-y-1.5 text-sm text-[#3F3F3C] dark:text-zinc-300">
                {order.items.map((item, idx) => (
                  <li key={idx} className="flex justify-between gap-3">
                    <span className="truncate">
                      {item.name} · {item.color} · {item.size} × {item.quantity}
                    </span>
                    <span className="font-mono text-xs text-[#5C5C58] tabular-nums dark:text-zinc-400">
                      {formatVND(item.price * item.quantity)}
                    </span>
                  </li>
                ))}
              </ul>

              {order.packingProofUrl && isSafeImageUrl(order.packingProofUrl) && (
                <div className="mt-3 flex items-center gap-3 rounded-lg border border-emerald-200 bg-emerald-50/70 p-2.5 text-xs dark:border-emerald-900/60 dark:bg-emerald-950/35">
                  <img
                    src={order.packingProofUrl}
                    alt={`Ảnh đóng gói đơn ${order.orderCode}`}
                    className="h-14 w-14 shrink-0 rounded-md border border-emerald-200 object-cover dark:border-emerald-800"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1 font-semibold text-emerald-800 dark:text-emerald-300">
                      <Camera className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      Đã chụp ảnh đóng gói kiểm đủ mẫu/size tại kho
                    </p>
                    <p className="mt-0.5 text-[11px] text-emerald-700 dark:text-emerald-400">
                      {order.packedBy ? `Nhân viên: ${order.packedBy}` : 'Kho SỢI STORE'}
                      {order.packingProofAt ? ` · ${new Date(order.packingProofAt).toLocaleString('vi-VN')}` : ''}
                    </p>
                  </div>
                </div>
              )}

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[#5C5C58] dark:text-zinc-400">
                <span>{order.trackingNote || 'Đang xử lý đơn hàng'}</span>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void handleReorder(order)}
                    className="inline-flex items-center gap-1 font-semibold text-[#141413] hover:text-[#1D4ED8] dark:text-zinc-100 dark:hover:text-blue-400"
                  >
                    <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
                    Đặt lại đơn cũ
                  </button>
                  {order.status === 'delivered' && (
                    <button
                      type="button"
                      onClick={() => openRmaModalForOrder(order)}
                      className="inline-flex items-center gap-1 font-semibold text-[#1D4ED8] hover:underline dark:text-blue-400"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      Đổi size / Trả hàng
                    </button>
                  )}
                  {canCustomerCancelOrder(order.status) && (
                    <button
                      type="button"
                      disabled={cancellingOrderId === order.id}
                      onClick={async () => {
                        setCancellingOrderId(order.id);
                        try {
                          await cancelOrder(order.id, { orderCode: order.orderCode });
                        } finally {
                          setCancellingOrderId(null);
                        }
                      }}
                      className="font-semibold text-red-600 hover:underline disabled:opacity-50 dark:text-red-400"
                    >
                      {cancellingOrderId === order.id ? 'Đang hủy...' : 'Hủy đơn'}
                    </button>
                  )}
                </div>
              </div>
              {shouldShowOrderConfirmedLockNote(order.status) && (
                <p className="mt-2.5 rounded-lg border border-amber-200/80 bg-amber-50/80 px-3 py-1.5 text-[11px] font-medium text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/35 dark:text-amber-300">
                  {CUSTOMER_CANCEL_LOCKED_NOTE}
                </p>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );

  const deliveredOrdersForRma = useMemo(
    () => myOrders.filter((o) => o.status === 'delivered'),
    [myOrders],
  );

  const renderSupportAndRmaTab = () => (
    <div className="space-y-6">
      <section className="rounded-xl border border-[#E4E4E0] bg-white p-5 sm:p-6 dark:border-zinc-800 dark:bg-[#111113]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <RotateCcw className="h-4 w-4 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
            <h2 className="font-display text-base font-bold text-[#141413] dark:text-zinc-50">
              Gửi yêu cầu Đổi size / Trả hàng nhanh
            </h2>
          </div>
          <span className="text-xs text-[#5C5C58] dark:text-zinc-400">Hỗ trợ miễn phí trong 7 ngày còn nguyên tem mác</span>
        </div>

        {deliveredOrdersForRma.length === 0 ? (
          <p className="mt-3 rounded-lg border border-dashed border-[#E4E4E0] bg-[#F7F7F5] p-4 text-xs text-[#5C5C58] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-400">
            Chưa có đơn hàng đã giao hoàn tất đủ điều kiện đổi size / trả hàng. Khi đơn giao thành công, bạn có thể gửi yêu cầu đổi size tại đây.
          </p>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {deliveredOrdersForRma.slice(0, 6).map((ord) => (
              <div
                key={ord.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-[#E4E4E0] bg-[#F7F7F5] px-3.5 py-3 text-xs dark:border-zinc-800 dark:bg-zinc-900"
              >
                <div className="min-w-0">
                  <p className="font-mono font-bold text-[#141413] dark:text-zinc-100">{ord.orderCode}</p>
                  <p className="mt-0.5 truncate text-[11px] text-[#5C5C58] dark:text-zinc-400">
                    {ord.items.map((it) => `${it.name} (${it.size})`).join(', ')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openRmaModalForOrder(ord)}
                  className="shrink-0 rounded-lg bg-[#1D4ED8] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#1E40AF]"
                >
                  Đổi / Trả
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-xl border border-[#E4E4E0] bg-white p-5 sm:p-6 dark:border-zinc-800 dark:bg-[#111113]">
        <div className="mb-3 flex items-center gap-2">
          <RotateCcw className="h-4 w-4 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
          <h2 className="font-display text-base font-bold text-[#141413] dark:text-zinc-50">
            Yêu cầu đổi / trả của tôi ({myReturnRequests.length})
          </h2>
        </div>
        {myReturnRequests.length === 0 ? (
          <p className="text-xs text-[#5C5C58] dark:text-zinc-400">Bạn chưa gửi yêu cầu đổi size hoặc trả hàng nào.</p>
        ) : (
          <ul className="divide-y divide-[#E4E4E0] text-xs dark:divide-zinc-800">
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
                    <span className="font-mono font-semibold text-[#141413] dark:text-zinc-100">
                      {req.orderCode} · {req.type === 'exchange' ? `Đổi size ${req.requestedSize || ''}` : 'Trả hàng'}
                    </span>
                    <span className={`font-semibold ${req.status === 'rejected' ? 'text-rose-600 dark:text-rose-400' : 'text-[#1D4ED8] dark:text-blue-400'}`}>
                      {RMA_STATUS_LABELS[req.status]}
                    </span>
                  </div>
                  {req.status === 'rejected' ? (
                    <div className="mt-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-[11px] font-medium text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                      Yêu cầu không được duyệt. Vui lòng xem phản hồi từ shop bên dưới.
                    </div>
                  ) : (
                    <div className="mt-2.5 grid grid-cols-3 gap-2">
                      {steps.map((st, idx) => {
                        const done = idx <= activeIdx;
                        return (
                          <div key={st.key} className="space-y-1">
                            <div className={`h-1.5 rounded-full ${done ? 'bg-[#1D4ED8] dark:bg-blue-500' : 'bg-[#E4E4E0] dark:bg-zinc-800'}`} />
                            <p className={`text-[10px] font-semibold ${done ? 'text-[#1D4ED8] dark:text-blue-400' : 'text-[#8C8C88] dark:text-zinc-500'}`}>
                              {idx + 1}. {st.label}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {req.itemSummary && (
                    <p className="mt-2 text-[11px] font-medium text-[#5C5C58] dark:text-zinc-400">Mẫu: {req.itemSummary}</p>
                  )}
                  <p className="mt-1 text-[#3F3F3C] dark:text-zinc-300">{req.reason}</p>
                  {req.imageUrl && isSafeImageUrl(req.imageUrl) && (
                    <img
                      src={req.imageUrl}
                      alt="Ảnh đính kèm đổi trả"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                      className="mt-2 h-14 w-14 rounded-lg border border-[#E4E4E0] object-cover dark:border-zinc-700"
                    />
                  )}
                  {req.adminNote && (
                    <p className="mt-1 text-[#5C5C58] italic dark:text-zinc-400">Phản hồi shop: {req.adminNote}</p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <AccountSuiteSection />
    </div>
  );

  const renderWishlistSection = (closeSheet?: () => void) => (
    <section>
      <div className="mb-3 flex items-center gap-2 sm:mb-4">
        <Heart className="h-4 w-4 text-rose-500" aria-hidden="true" />
        <h2 className="font-display text-base font-bold text-[#141413] sm:text-lg dark:text-zinc-50">
          Sản phẩm yêu thích ({wishlistProducts.length})
        </h2>
      </div>
      {wishlistProducts.length === 0 ? (
        <p className="rounded-xl border border-[#E4E4E0] bg-white p-5 text-xs text-[#5C5C58] sm:p-6 dark:border-zinc-800 dark:bg-[#111113] dark:text-zinc-400">
          Bạn chưa lưu sản phẩm yêu thích nào. Chạm biểu tượng tim trên từng mẫu áo để lưu lại.
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {wishlistProducts.map((item) => (
            <div key={item.id} className="overflow-hidden rounded-xl border border-[#E4E4E0] bg-white dark:border-zinc-800 dark:bg-[#111113]">
              <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#ECECE8] dark:bg-zinc-900">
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
                <p className="truncate font-display text-xs font-semibold text-[#141413] dark:text-zinc-100">{item.name}</p>
                <div className="mt-1.5 flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-[#141413] tabular-nums dark:text-zinc-100">
                    {formatVND(item.price)}
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleWishlist(item.id)}
                    className="text-[11px] font-medium text-rose-600 hover:underline dark:text-rose-400"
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
      <h2 className="mb-3 font-display text-base font-bold text-[#141413] sm:mb-4 sm:text-lg dark:text-zinc-50">
        Đã xem gần đây ({recentProducts.length})
      </h2>
      {recentProducts.length === 0 ? (
        <p className="rounded-xl border border-[#E4E4E0] bg-white p-5 text-xs text-[#5C5C58] sm:p-6 dark:border-zinc-800 dark:bg-[#111113] dark:text-zinc-400">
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
              className="overflow-hidden rounded-xl border border-[#E4E4E0] bg-white text-left hover:border-[#141413] dark:border-zinc-800 dark:bg-[#111113] dark:hover:border-zinc-500"
            >
              <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#ECECE8] dark:bg-zinc-900">
                <ProductImage src={item.imageUrl} alt={item.name} className="absolute inset-0 h-full w-full" />
              </div>
              <div className="p-3">
                <p className="truncate font-display text-xs font-semibold text-[#141413] dark:text-zinc-100">{item.name}</p>
                <p className="mt-0.5 font-mono text-xs text-[#5C5C58] tabular-nums dark:text-zinc-400">{formatVND(item.price)}</p>
              </div>
            </button>
          ))}
        </div>
      )}
    </section>
  );

  return (
    <div className="mx-auto max-w-[1520px] px-4 py-8 pb-28 sm:px-6 lg:px-10 xl:px-12 2xl:px-16">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E4E4E0] pb-6 dark:border-zinc-800">
        <div className="flex items-center gap-4">
          {user.photoURL && !avatarFailed ? (
            <img
              src={user.photoURL}
              alt={user.displayName || 'Ảnh đại diện'}
              referrerPolicy="no-referrer"
              onError={() => setAvatarFailed(true)}
              className="h-14 w-14 rounded-full border border-[#E4E4E0] object-cover dark:border-zinc-700"
            />
          ) : (
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#141413] text-lg font-bold text-white dark:bg-zinc-100 dark:text-zinc-950">
              {(user.displayName || 'K')[0]}
            </div>
          )}
          <div>
            <h1 className="font-display text-2xl font-bold text-[#141413] dark:text-zinc-50">
              {profile?.displayName || user.displayName || 'Khách hàng'}
            </h1>
            <p className="text-sm text-[#5C5C58] dark:text-zinc-400">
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
                ? 'border-[#1D4ED8]/30 bg-[#1D4ED8]/5 text-[#1D4ED8] dark:border-blue-500/40 dark:bg-blue-950/35 dark:text-blue-400'
                : 'border-[#E4E4E0] bg-white text-[#141413] hover:border-[#141413] dark:border-zinc-700 dark:bg-[#18181B] dark:text-zinc-100 dark:hover:border-zinc-500'
            }`}
          >
            <Bell className="h-4 w-4" aria-hidden="true" />
            {notificationsEnabled ? 'Đã bật thông báo' : 'Bật thông báo đơn'}
          </button>
          <button
            type="button"
            onClick={logout}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E4E4E0] bg-white px-4 text-xs font-semibold text-[#141413] hover:border-[#141413] dark:border-zinc-700 dark:bg-[#18181B] dark:text-zinc-100 dark:hover:border-zinc-500"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Đăng xuất
          </button>
        </div>
      </div>

      {/* Unified 4-Tab Navigation (Mobile & Desktop) */}
      <div
        role="tablist"
        aria-label="Mục tài khoản thành viên"
        className="mt-5 grid grid-cols-2 gap-1.5 rounded-xl border border-[#E4E4E0] bg-[#F7F7F5] p-1.5 sm:grid-cols-4 dark:border-zinc-800 dark:bg-[#18181B]"
        data-testid="account-tabs"
      >
        {(
          [
            { id: 'overview', label: 'Tổng quan & Hạng', badge: null },
            { id: 'orders', label: 'Đơn hàng', badge: myOrders.length },
            { id: 'support', label: 'Đổi size / Hỗ trợ', badge: myReturnRequests.length || null },
            { id: 'profile', label: 'Hồ sơ', badge: null },
          ] as const
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`flex h-10 items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-bold transition-colors ${
                active
                  ? 'bg-[#141413] text-white shadow-xs dark:bg-[#FAFAFA] dark:text-[#09090B]'
                  : 'text-[#5C5C58] hover:bg-white hover:text-[#141413] dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              <span className="truncate">{tab.label}</span>
              {tab.badge !== null && tab.badge > 0 && (
                <span
                  className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] leading-none ${
                    active ? 'bg-white/20 text-white dark:bg-zinc-900/15 dark:text-zinc-900' : 'bg-[#E4E4E0] text-[#141413] dark:bg-zinc-800 dark:text-zinc-200'
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Tổng quan & Hạng */}
      {activeTab === 'overview' && (
        <div className="mt-6 space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {renderLoyaltySection(false)}
            {renderReferralSection()}
          </div>
          {renderRewardsSection()}
          <div className="grid grid-cols-1 gap-6 border-t border-[#E4E4E0] pt-6 lg:grid-cols-2 dark:border-zinc-800">
            {renderWishlistSection()}
            {renderRecentSection()}
          </div>
        </div>
      )}

      {/* Tab 2: Đơn hàng */}
      {activeTab === 'orders' && (
        <div className="mt-6">
          {renderOrdersList()}
        </div>
      )}

      {/* Tab 3: Đổi size / Hỗ trợ */}
      {activeTab === 'support' && (
        <div className="mt-6">
          {renderSupportAndRmaTab()}
        </div>
      )}

      {/* Tab 4: Hồ sơ */}
      {activeTab === 'profile' && (
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-6">{renderProfileForm('')}</div>
          <div className="lg:col-span-6">{renderAddressBook()}</div>
        </div>
      )}

      {/* Return / Exchange RMA Modal */}
      {rmaOrder && (
        <BodyPortal>
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Gửi yêu cầu đổi size hoặc trả hàng"
          onClick={(e) => { if (e.target === e.currentTarget) setRmaOrder(null); }}
        >
          <form onSubmit={handleSubmitRma} className="w-full max-w-md rounded-2xl border border-[#E4E4E0] bg-white p-6 shadow-xl dark:border-zinc-800 dark:bg-[#111113] dark:text-zinc-100">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[#141413] dark:text-zinc-50">
                Đổi / Trả đơn {rmaOrder.orderCode}
              </h2>
              <button
                type="button"
                onClick={() => setRmaOrder(null)}
                aria-label="Đóng"
                className="rounded-lg p-1.5 text-[#5C5C58] hover:bg-[#F7F7F5] dark:text-zinc-400 dark:hover:bg-zinc-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setRmaType('exchange')}
                  className={`h-10 rounded-lg border text-xs font-semibold ${rmaType === 'exchange' ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white' : 'border-[#E4E4E0] text-[#141413] dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800'}`}
                >
                  Đổi size
                </button>
                <button
                  type="button"
                  onClick={() => setRmaType('return')}
                  className={`h-10 rounded-lg border text-xs font-semibold ${rmaType === 'return' ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white' : 'border-[#E4E4E0] text-[#141413] dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800'}`}
                >
                  Trả hàng / Hoàn tiền
                </button>
              </div>
              <div>
                <label htmlFor="rma-item" className="block text-xs font-semibold text-[#141413] dark:text-zinc-200">Sản phẩm cần đổi / trả</label>
                <select
                  id="rma-item"
                  value={rmaItemSummary}
                  onChange={(e) => setRmaItemSummary(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 text-xs font-medium dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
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
                  <label htmlFor="rma-size" className="block text-xs font-semibold text-[#141413] dark:text-zinc-200">Size mong muốn đổi sang</label>
                  <select
                    id="rma-size"
                    value={rmaSize}
                    onChange={(e) => setRmaSize(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 text-xs font-semibold dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  >
                    {['S', 'M', 'L', 'XL', 'XXL'].map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label htmlFor="rma-reason" className="block text-xs font-semibold text-[#141413] dark:text-zinc-200">Lý do chi tiết *</label>
                <textarea
                  id="rma-reason"
                  rows={3}
                  required
                  value={rmaReason}
                  onChange={(e) => setRmaReason(e.target.value)}
                  placeholder="VD: Mặc hơi rộng, muốn đổi từ L xuống M..."
                  className="mt-1 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] p-3 text-xs focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder-zinc-500 dark:focus:bg-zinc-900"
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
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 text-xs font-semibold text-[#141413] hover:border-[#141413] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:border-zinc-500"
                >
                  {rmaImageUrl ? <ImagePlus className="h-3.5 w-3.5 text-[#1D4ED8] dark:text-blue-400" /> : <Upload className="h-3.5 w-3.5" />}
                  {rmaUploading ? 'Đang tải...' : rmaImageUrl ? 'Đổi ảnh đính kèm' : 'Đính kèm ảnh (tùy chọn)'}
                </button>
                {rmaImageUrl && isSafeImageUrl(rmaImageUrl) && (
                  <img
                    src={rmaImageUrl}
                    alt="Ảnh đổi trả"
                    className="h-10 w-10 rounded-lg border border-[#E4E4E0] object-cover dark:border-zinc-700"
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
        </BodyPortal>
      )}
    </div>
  );
}
