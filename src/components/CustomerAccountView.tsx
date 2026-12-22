import { useEffect, useMemo, useState } from 'react';
import { Award, Bell, Check, Copy, Gift, Heart, LogOut, MapPin, Package, Plus, RotateCcw, ShieldCheck, Trash2, UserRound, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { computeLoyaltyStatus, formatVND, ORDER_STATUS_LABELS } from '../utils/commerce';
import type { Order, Product, ReturnRequestStatus } from '../types';
import { ProductImage } from './ProductImage';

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
    saveAddress,
    deleteAddress,
    setDefaultAddress,
    submitReturnRequest,
    cancelOrder,
    notify,
  } = useApp();

  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [saving, setSaving] = useState(false);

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
  const [rmaReason, setRmaReason] = useState('');
  const [rmaSubmitting, setRmaSubmitting] = useState(false);

  const loyalty = useMemo(
    () => computeLoyaltyStatus(myOrders, profile?.bonusPoints || 0),
    [myOrders, profile?.bonusPoints],
  );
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
      await saveUserProfile({ displayName, phone, address });
    } catch {
      notify('Không thể lưu thông tin lúc này.', 'error');
    } finally {
      setSaving(false);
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
      });
      setRmaOrder(null);
      setRmaReason('');
    } finally {
      setRmaSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 pb-28 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E4E4E0] pb-6">
        <div className="flex items-center gap-4">
          {user.photoURL ? (
            <img
              src={user.photoURL}
              alt={user.displayName || 'Ảnh đại diện'}
              referrerPolicy="no-referrer"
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
            onClick={requestNotificationPermission}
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

      {/* Loyalty & Referral Grid */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-xl border border-[#E4E4E0] bg-white p-6 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#1D4ED8]/10 text-[#1D4ED8]">
                <Award className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-xs text-[#5C5C58]">Hạng thành viên SỢI Studio</p>
                <p className="font-display text-xl font-bold text-[#141413]">
                  {loyalty.tier} · <span className="font-mono text-[#1D4ED8] tabular-nums">{loyalty.points} điểm</span>
                </p>
              </div>
            </div>
            <div className="text-left sm:text-right">
              <p className="text-xs text-[#5C5C58]">Tổng chi tiêu tích lũy</p>
              <p className="font-mono text-base font-bold text-[#141413] tabular-nums">
                {formatVND(loyalty.totalSpent)}
              </p>
            </div>
          </div>
          <div className="mt-4">
            <div className="h-2 w-full overflow-hidden rounded-full bg-[#ECECE8]">
              <div className="h-full bg-[#1D4ED8] transition-all" style={{ width: `${loyalty.progressPct}%` }} />
            </div>
            <p className="mt-2 text-xs text-[#5C5C58] tabular-nums">
              {loyalty.nextTier
                ? `Còn ${formatVND(loyalty.remainingForNext)} để lên hạng ${loyalty.nextTier} (1 điểm = 10.000₫ chi tiêu, +20 điểm/đánh giá).`
                : 'Bạn đã đạt hạng cao nhất Kim cương. Cảm ơn đã đồng hành cùng SỢI Studio!'}
            </p>
          </div>
        </section>

        <section className="rounded-xl border border-[#E4E4E0] bg-white p-6 lg:col-span-5">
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
      </div>

      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-5">
          <form onSubmit={handleSave} className="rounded-xl border border-[#E4E4E0] bg-white p-6">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
              <h2 className="font-display text-lg font-bold text-[#141413]">Thông tin cá nhân</h2>
            </div>

            <div className="mt-4 space-y-4">
              <div>
                <label htmlFor="acc-name" className="block text-xs font-semibold text-[#141413]">Họ và tên</label>
                <input
                  id="acc-name"
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="mt-1.5 h-11 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3.5 text-sm text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="acc-phone" className="block text-xs font-semibold text-[#141413]">Số điện thoại</label>
                <input
                  id="acc-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0912345678"
                  className="mt-1.5 h-11 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3.5 text-sm text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="acc-address" className="block text-xs font-semibold text-[#141413]">Địa chỉ mặc định</label>
                <textarea
                  id="acc-address"
                  rows={2}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Số nhà, đường, quận/huyện, tỉnh/thành"
                  className="mt-1.5 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] p-3 text-sm text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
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

          {/* Saved Address Book */}
          <section className="rounded-xl border border-[#E4E4E0] bg-white p-6">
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
        </div>

        <section className="space-y-6 lg:col-span-7">
          <div>
            <div className="mb-4 flex items-center gap-2">
              <Package className="h-5 w-5 text-[#141413]" aria-hidden="true" />
              <h2 className="font-display text-lg font-bold text-[#141413]">
                Lịch sử đơn hàng ({myOrders.length})
              </h2>
            </div>

            {myOrders.length === 0 ? (
              <div className="rounded-xl border border-[#E4E4E0] bg-white p-10 text-center text-sm text-[#5C5C58]">
                Bạn chưa có đơn hàng nào. Đơn mới sẽ tự động cập nhật trực tiếp tại đây.
              </div>
            ) : (
              <div className="space-y-4">
                {myOrders.map((order) => (
                  <article key={order.id} className="rounded-xl border border-[#E4E4E0] bg-white p-5">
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

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[#5C5C58]">
                      <span>{order.trackingNote || 'Đang xử lý đơn hàng'}</span>
                      <div className="flex items-center gap-3">
                        {order.status === 'delivered' && (
                          <button
                            type="button"
                            onClick={() => {
                              setRmaOrder(order);
                              setRmaType('exchange');
                              setRmaSize('L');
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
                {myReturnRequests.map((req) => (
                  <li key={req.id} className="py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-[#141413]">
                        {req.orderCode} · {req.type === 'exchange' ? `Đổi size ${req.requestedSize || ''}` : 'Trả hàng'}
                      </span>
                      <span className="font-semibold text-[#1D4ED8]">{RMA_STATUS_LABELS[req.status]}</span>
                    </div>
                    <p className="mt-1 text-[#3F3F3C]">{req.reason}</p>
                    {req.adminNote && (
                      <p className="mt-1 text-[#5C5C58] italic">Phản hồi shop: {req.adminNote}</p>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </section>
      </div>

      {/* Wishlist & Recently Viewed */}
      <div className="mt-10 grid grid-cols-1 gap-8 border-t border-[#E4E4E0] pt-8 lg:grid-cols-2">
        <section>
          <div className="mb-4 flex items-center gap-2">
            <Heart className="h-4 w-4 text-rose-500" aria-hidden="true" />
            <h2 className="font-display text-lg font-bold text-[#141413]">
              Sản phẩm yêu thích ({wishlistProducts.length})
            </h2>
          </div>
          {wishlistProducts.length === 0 ? (
            <p className="rounded-xl border border-[#E4E4E0] bg-white p-6 text-xs text-[#5C5C58]">
              Bạn chưa lưu sản phẩm yêu thích nào. Chạm biểu tượng tim trên từng mẫu áo để lưu lại.
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {wishlistProducts.map((item) => (
                <div key={item.id} className="overflow-hidden rounded-xl border border-[#E4E4E0] bg-white">
                  <button
                    type="button"
                    onClick={() => onSelectProduct?.(item.id)}
                    className="block aspect-[4/3] w-full overflow-hidden bg-[#ECECE8]"
                  >
                    <ProductImage src={item.imageUrl} alt={item.name} className="h-full w-full" />
                  </button>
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

        <section>
          <h2 className="mb-4 font-display text-lg font-bold text-[#141413]">
            Đã xem gần đây ({recentProducts.length})
          </h2>
          {recentProducts.length === 0 ? (
            <p className="rounded-xl border border-[#E4E4E0] bg-white p-6 text-xs text-[#5C5C58]">
              Các mẫu áo bạn mở xem sẽ tự động xuất hiện tại đây để tiện so sánh.
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {recentProducts.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectProduct?.(item.id)}
                  className="overflow-hidden rounded-xl border border-[#E4E4E0] bg-white text-left hover:border-[#141413]"
                >
                  <div className="aspect-[4/3] overflow-hidden bg-[#ECECE8]">
                    <ProductImage src={item.imageUrl} alt={item.name} className="h-full w-full" />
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
      </div>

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
    </div>
  );
}
