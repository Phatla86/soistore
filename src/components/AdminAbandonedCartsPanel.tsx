import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Copy,
  Mail,
  RefreshCw,
  ShoppingCart,
  Tag,
  XCircle,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useI18n } from '../contexts/LanguageContext';
import type { ShopInfo, Voucher } from '../types';
import { formatVND, normalizePhoneForLookup } from '../utils/commerce';
import {
  buildAbandonedCartZaloMessage,
  filterAbandonedCartsByAge,
  type AbandonedAgeFilter,
  type AbandonedCartRecord,
} from '../utils/growthAutomation';

interface AdminAbandonedCartsPanelProps {
  shopInfo: ShopInfo;
  vouchers: Voucher[];
  notify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const AGE_FILTERS: Array<{ id: AbandonedAgeFilter; label: string; labelEn: string }> = [
  { id: 'all', label: 'Tất cả chưa chốt', labelEn: 'All uncompleted' },
  { id: '30m', label: 'Sau 30 phút', labelEn: 'After 30 min' },
  { id: '2h', label: 'Sau 2 giờ', labelEn: 'After 2 hours' },
  { id: '24h', label: 'Sau 24 giờ', labelEn: 'After 24 hours' },
];

function formatRelativeAge(iso: string, language: 'vi' | 'en' = 'vi'): string {
  const ms = Date.now() - Date.parse(iso);
  if (!Number.isFinite(ms) || ms < 60_000) return language === 'en' ? 'Just now' : 'Vừa xong';
  const mins = Math.floor(ms / 60_000);
  if (mins < 60) return language === 'en' ? `${mins}m ago` : `${mins} phút trước`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return language === 'en' ? `${hrs}h ago` : `${hrs} giờ trước`;
  const days = Math.floor(hrs / 24);
  return language === 'en' ? `${days}d ago` : `${days} ngày trước`;
}

export function AdminAbandonedCartsPanel({
  shopInfo,
  vouchers,
  notify,
}: AdminAbandonedCartsPanelProps) {
  const { language, tr } = useI18n();
  const { getAdminAuthHeaders } = useApp();
  const [carts, setCarts] = useState<AbandonedCartRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [ageFilter, setAgeFilter] = useState<AbandonedAgeFilter>('all');
  const [selectedVoucherCode, setSelectedVoucherCode] = useState<string>(() => {
    const active = vouchers.find((v) => v.active);
    return active?.code || 'SOI5';
  });
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const voucherChoices = useMemo(() => {
    const codes = new Map<string, string>();
    for (const v of vouchers.filter((x) => x.active)) {
      codes.set(v.code.toUpperCase(), `${v.code.toUpperCase()} — ${v.title}`);
    }
    if (!codes.has('SOI5')) {
      codes.set(
        'SOI5',
        tr('SOI5 — Mã khích lệ quay lại giỏ hàng', 'SOI5 — Cart recovery incentive code'),
      );
    }
    if (!codes.has('FREESHIP')) {
      codes.set('FREESHIP', tr('FREESHIP — Miễn phí vận chuyển', 'FREESHIP — Free shipping'));
    }
    return Array.from(codes.entries()).map(([code, label]) => ({ code, label }));
  }, [vouchers, tr]);

  const loadCarts = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch('/api/features/abandoned-carts', { headers });
      if (!resp.ok) return;
      const data = (await resp.json()) as { carts?: AbandonedCartRecord[] };
      if (Array.isArray(data.carts)) setCarts(data.carts);
    } catch {
      // ignore load error
    } finally {
      setLoading(false);
    }
  }, [getAdminAuthHeaders]);

  useEffect(() => {
    void loadCarts();
  }, [loadCarts]);

  const filteredCarts = useMemo(
    () => filterAbandonedCartsByAge(carts, ageFilter),
    [carts, ageFilter],
  );

  const totalAbandonedValue = useMemo(
    () => filteredCarts.reduce((sum, c) => sum + (Number(c.total) || 0), 0),
    [filteredCarts],
  );

  const handleSendRecoveryEmail = async (cart: AbandonedCartRecord) => {
    if (!cart.customerEmail) {
      notify(
        tr(
          'Khách này chỉ để lại SĐT — hãy bấm "Sao chép tin Zalo" để gửi qua Zalo.',
          'This customer only left a phone number — click "Copy Zalo Message" to follow up on Zalo.',
        ),
        'info',
      );
      return;
    }
    setSendingId(cart.id);
    try {
      const headers = { 'Content-Type': 'application/json', ...(await getAdminAuthHeaders()) };
      const resp = await fetch(`/api/features/abandoned-carts/${encodeURIComponent(cart.id)}/send-email`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ voucherCode: selectedVoucherCode }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        cart?: AbandonedCartRecord;
        deliveryMode?: 'live' | 'recorded';
        error?: string;
      };
      if (!resp.ok || !data.cart) {
        throw new Error(data.error || tr('Không thể gửi email nhắc giỏ hàng.', 'Could not send cart recovery email.'));
      }
      setCarts((prev) => prev.map((c) => (c.id === data.cart!.id ? data.cart! : c)));
      notify(
        data.deliveryMode === 'live'
          ? tr(
              `Đã gửi Email nhắc kèm mã ${selectedVoucherCode} tới ${cart.customerEmail}!`,
              `Sent recovery email with code ${selectedVoucherCode} to ${cart.customerEmail}!`,
            )
          : tr(
              `Đã ghi nhận lịch sử gửi Email tới ${cart.customerEmail} (gắn GMAIL_USER/GMAIL_APP_PASSWORD hoặc RESEND_API_KEY để gửi live).`,
              `Logged email reminder for ${cart.customerEmail} (configure GMAIL or RESEND_API_KEY for live sending).`,
            ),
        'success',
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : tr('Lỗi gửi email nhắc.', 'Failed to send reminder email.'), 'error');
    } finally {
      setSendingId(null);
    }
  };

  const handleCopyZaloMessage = async (cart: AbandonedCartRecord) => {
    const msg = buildAbandonedCartZaloMessage(cart, shopInfo, selectedVoucherCode);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(msg);
      }
      notify(
        tr(
          `Đã sao chép tin nhắn Zalo kèm mã ${selectedVoucherCode} cho ${cart.customerName || 'khách'}!`,
          `Copied Zalo message with code ${selectedVoucherCode} for ${cart.customerName || 'customer'}!`,
        ),
        'success',
      );
      const headers = { 'Content-Type': 'application/json', ...(await getAdminAuthHeaders()) };
      const resp = await fetch(`/api/features/abandoned-carts/${encodeURIComponent(cart.id)}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ status: 'reminded', voucherCode: selectedVoucherCode }),
      });
      const data = (await resp.json().catch(() => ({}))) as { cart?: AbandonedCartRecord };
      if (resp.ok && data.cart) {
        setCarts((prev) => prev.map((c) => (c.id === data.cart!.id ? data.cart! : c)));
      }
    } catch {
      notify(tr('Không thể sao chép tự động, vui lòng thử lại.', 'Could not copy automatically. Please try again.'), 'error');
    }
  };

  const handleUpdateStatus = async (cart: AbandonedCartRecord, status: 'recovered' | 'dismissed') => {
    setUpdatingId(cart.id);
    try {
      const headers = { 'Content-Type': 'application/json', ...(await getAdminAuthHeaders()) };
      const resp = await fetch(`/api/features/abandoned-carts/${encodeURIComponent(cart.id)}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ status }),
      });
      const data = (await resp.json().catch(() => ({}))) as { cart?: AbandonedCartRecord };
      if (resp.ok && data.cart) {
        setCarts((prev) => prev.map((c) => (c.id === data.cart!.id ? data.cart! : c)));
        notify(
          status === 'recovered'
            ? tr('Đã đánh dấu khách đã chốt đơn!', 'Marked cart as recovered!')
            : tr('Đã ẩn giỏ hàng này khỏi danh sách chờ.', 'Dismissed cart from queue.'),
          'info',
        );
      }
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-3.5 rounded-xl border border-slate-200 bg-white p-4 sm:p-5 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="w-full min-w-0 flex-1">
          <h3 className="flex items-start gap-2 font-display text-base font-bold text-slate-900 break-words dark:text-zinc-100">
            <ShoppingCart className="mt-0.5 h-4.5 w-4.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              {tr('Khách bỏ quên giỏ hàng', 'Abandoned Carts')} ({filteredCarts.length})
            </span>
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 break-words dark:text-zinc-400">
            {tr(
              'Tự động ghi nhận khi khách nhập SĐT / Email ở trang Thanh toán nhưng thoát ra chưa đặt hàng. Giá trị tiềm năng:',
              'Captured when customers enter phone/email at checkout without placing the order. Recoverable value:',
            )}{' '}
            <strong className="font-mono text-slate-900 tabular-nums dark:text-zinc-100">{formatVND(totalAbandonedValue)}</strong>
          </p>
        </div>

        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <label className="flex w-full min-w-0 flex-wrap items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs sm:w-auto sm:flex-nowrap sm:py-1.5 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100">
            <span className="inline-flex shrink-0 items-center gap-1.5 font-semibold text-slate-600 whitespace-nowrap dark:text-zinc-300">
              <Tag className="h-3.5 w-3.5 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
              {tr('Voucher khích lệ:', 'Incentive voucher:')}
            </span>
            <select
              aria-label={tr('Chọn mã voucher khích lệ cho khách bỏ quên giỏ', 'Select cart recovery voucher')}
              value={selectedVoucherCode}
              onChange={(e) => setSelectedVoucherCode(e.target.value)}
              className="min-w-0 max-w-full flex-1 bg-transparent font-mono text-base font-bold text-[#1D4ED8] focus:outline-none sm:text-xs dark:bg-zinc-950 dark:text-blue-400"
            >
              {voucherChoices.map((v) => (
                <option key={v.code} value={v.code} className="bg-white text-slate-900 dark:bg-zinc-900 dark:text-zinc-100">
                  {v.label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => void loadCarts()}
            disabled={loading}
            className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:border-slate-400 sm:h-8 sm:px-2.5 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-200 dark:hover:border-zinc-500"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {tr('Tải lại', 'Refresh')}
          </button>
        </div>
      </div>

      {/* Age Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1.5">
        {AGE_FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setAgeFilter(f.id)}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors ${
              ageFilter === f.id
                ? 'border-[#141413] bg-[#141413] text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950'
                : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-400 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-zinc-600 dark:hover:bg-zinc-800'
            }`}
          >
            <Clock className="h-3 w-3" aria-hidden="true" />
            {language === 'en' ? f.labelEn : f.label}
          </button>
        ))}
      </div>

      {/* Abandoned Carts Mobile Cards */}
      <div className="space-y-3 md:hidden">
        {filteredCarts.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50/50 px-4 py-8 text-center text-xs text-slate-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
            {tr(
              'Không có giỏ hàng bỏ quên nào khớp bộ lọc thời gian này.',
              'No abandoned carts match this time filter.',
            )}
          </div>
        ) : (
          filteredCarts.map((c) => {
            const phoneDigits = normalizePhoneForLookup(c.customerPhone || '');
            const zaloLink = /^0\d{8,10}$/.test(phoneDigits) ? `https://zalo.me/${phoneDigits}` : '';
            return (
              <div
                key={c.id}
                className="space-y-3 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-slate-900 break-words dark:text-zinc-100">
                      {c.customerName || tr('Khách ghé thăm', 'Guest shopper')}
                    </p>
                    {c.customerPhone && (
                      <p className="mt-0.5 font-mono text-xs font-semibold text-slate-700 dark:text-zinc-300">
                        {c.customerPhone}
                      </p>
                    )}
                    {c.customerEmail && (
                      <p className="mt-0.5 text-xs text-slate-500 break-all dark:text-zinc-400">{c.customerEmail}</p>
                    )}
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-mono text-sm font-extrabold text-slate-900 tabular-nums dark:text-zinc-100">
                      {formatVND(c.total)}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-zinc-400">
                      {formatRelativeAge(c.updatedAt || c.createdAt, language)}
                    </p>
                  </div>
                </div>

                <div className="space-y-1 rounded-lg bg-slate-50 p-2.5 text-xs dark:bg-zinc-950/60 dark:text-zinc-100">
                  {c.items.slice(0, 3).map((it, idx) => (
                    <p key={`${it.productId}-${idx}`} className="text-slate-700 break-words dark:text-zinc-300">
                      <span className="font-semibold text-slate-900 dark:text-zinc-100">{it.name}</span> · {it.color} / Size{' '}
                      <strong>{it.size}</strong> × {it.quantity}
                    </p>
                  ))}
                  {c.items.length > 3 && (
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                      + {c.items.length - 3} {tr('sản phẩm khác', 'more items')}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`inline-block rounded-md border px-2 py-0.5 text-[11px] font-bold ${
                      c.status === 'reminded'
                        ? 'border-blue-200 bg-blue-50 text-[#1D4ED8] dark:border-blue-500/35 dark:bg-blue-950/50 dark:text-blue-300'
                        : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/35 dark:bg-amber-950/50 dark:text-amber-300'
                    }`}
                  >
                    {c.status === 'reminded'
                      ? tr(
                          `Đã nhắc (${c.reminderCount} lần${c.lastVoucherCode ? ` · ${c.lastVoucherCode}` : ''})`,
                          `Reminded (${c.reminderCount}x${c.lastVoucherCode ? ` · ${c.lastVoucherCode}` : ''})`,
                        )
                      : tr('Chưa nhắc', 'Not reminded')}
                  </span>
                  <span className="inline-block rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-zinc-950/60 dark:border-zinc-700 dark:text-zinc-200">
                    {tr('Voucher khích lệ:', 'Voucher:')} <strong className="font-mono text-[#1D4ED8] dark:text-blue-400">{selectedVoucherCode}</strong>
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  {c.customerEmail && (
                    <button
                      type="button"
                      disabled={sendingId === c.id}
                      onClick={() => void handleSendRecoveryEmail(c)}
                      className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3 text-xs font-bold text-white hover:bg-[#1E40AF] disabled:opacity-50"
                    >
                      <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      {sendingId === c.id
                        ? tr('Đang gửi Email...', 'Sending email...')
                        : tr('Gửi email nhắc (Resend)', 'Send Reminder Email')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleCopyZaloMessage(c)}
                    className="inline-flex h-9 flex-1 items-center justify-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/35 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-900/60"
                  >
                    <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    {tr('Sao chép tin Zalo', 'Copy Zalo Message')}
                  </button>
                  {zaloLink && (
                    <a
                      href={zaloLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-9 items-center justify-center rounded-lg border border-blue-200 bg-white px-3 text-xs font-semibold text-[#1D4ED8] hover:bg-blue-50 dark:bg-zinc-900 dark:border-blue-500/35 dark:text-blue-400 dark:hover:bg-blue-950/40"
                    >
                      {tr('Mở Zalo', 'Open Zalo')}
                    </a>
                  )}
                  <button
                    type="button"
                    disabled={updatingId === c.id}
                    onClick={() => void handleUpdateStatus(c, 'recovered')}
                    aria-label={tr('Đánh dấu đã chốt đơn', 'Mark recovered')}
                    title={tr('Đánh dấu đã chốt đơn', 'Mark recovered')}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-emerald-700 hover:bg-emerald-50 dark:border-zinc-700 dark:text-emerald-400 dark:hover:bg-emerald-950/50"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={updatingId === c.id}
                    onClick={() => void handleUpdateStatus(c, 'dismissed')}
                    aria-label={tr('Ẩn khỏi danh sách', 'Dismiss')}
                    title={tr('Ẩn khỏi danh sách', 'Dismiss')}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
                  >
                    <XCircle className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Abandoned Carts Desktop Table */}
      <div className="hidden overflow-x-auto rounded-xl border border-slate-200 md:block dark:border-zinc-800">
        <table className="w-full min-w-[780px] text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:bg-zinc-800 dark:border-zinc-800 dark:text-zinc-300">
            <tr>
              <th className="px-4 py-3">{tr('Khách hàng & Liên hệ', 'Customer & Contact')}</th>
              <th className="px-4 py-3">{tr('Sản phẩm bỏ quên', 'Items in Cart')}</th>
              <th className="whitespace-nowrap px-4 py-3 text-right">{tr('Tổng tiền', 'Total')}</th>
              <th className="whitespace-nowrap px-4 py-3">{tr('Rời trang / Trạng thái', 'Left / Status')}</th>
              <th className="whitespace-nowrap px-4 py-3 text-right">{tr('Kéo lại đơn', 'Recover')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
            {filteredCarts.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-500 dark:text-zinc-400">
                  {tr(
                    'Không có giỏ hàng bỏ quên nào khớp bộ lọc thời gian này.',
                    'No abandoned carts match this time filter.',
                  )}
                </td>
              </tr>
            ) : (
              filteredCarts.map((c) => {
                const phoneDigits = normalizePhoneForLookup(c.customerPhone || '');
                const zaloLink = /^0\d{8,10}$/.test(phoneDigits) ? `https://zalo.me/${phoneDigits}` : '';
                return (
                  <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-zinc-800/50">
                    <td className="px-4 py-3">
                      <p className="font-bold text-slate-900 dark:text-zinc-100">{c.customerName || tr('Khách ghé thăm', 'Guest shopper')}</p>
                      {c.customerPhone && (
                        <p className="font-mono font-semibold text-slate-700 dark:text-zinc-300">{c.customerPhone}</p>
                      )}
                      {c.customerEmail && (
                        <p className="text-[11px] text-slate-500 dark:text-zinc-400">{c.customerEmail}</p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="space-y-0.5">
                        {c.items.slice(0, 3).map((it, idx) => (
                          <p key={`${it.productId}-${idx}`} className="text-slate-700 dark:text-zinc-300">
                            <span className="font-semibold text-slate-900 dark:text-zinc-100">{it.name}</span> · {it.color} / Size{' '}
                            <strong>{it.size}</strong> × {it.quantity}
                          </p>
                        ))}
                        {c.items.length > 3 && (
                          <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                            + {c.items.length - 3} {tr('sản phẩm khác', 'more items')}
                          </p>
                        )}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-mono font-bold text-slate-900 tabular-nums dark:text-zinc-100">
                      {formatVND(c.total)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <p className="font-medium text-slate-700 dark:text-zinc-300">
                        {formatRelativeAge(c.updatedAt || c.createdAt, language)}
                      </p>
                      <span
                        className={`mt-1 inline-block rounded border px-2 py-0.5 text-[10px] font-bold ${
                          c.status === 'reminded'
                            ? 'border-blue-200 bg-blue-50 text-[#1D4ED8] dark:border-blue-500/35 dark:bg-blue-950/50 dark:text-blue-300'
                            : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/35 dark:bg-amber-950/50 dark:text-amber-300'
                        }`}
                      >
                        {c.status === 'reminded'
                          ? tr(
                              `Đã nhắc (${c.reminderCount} lần${c.lastVoucherCode ? ` · ${c.lastVoucherCode}` : ''})`,
                              `Reminded (${c.reminderCount}x${c.lastVoucherCode ? ` · ${c.lastVoucherCode}` : ''})`,
                            )
                          : tr('Chưa nhắc', 'Not reminded')}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                        <button
                          type="button"
                          disabled={sendingId === c.id || !c.customerEmail}
                          onClick={() => void handleSendRecoveryEmail(c)}
                          title={
                            c.customerEmail
                              ? tr('Gửi email nhắc qua Resend', 'Send reminder email via Resend')
                              : tr('Khách chưa để lại Email', 'No email address on file')
                          }
                          className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#1D4ED8] px-2.5 text-[11px] font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-45"
                        >
                          <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                          {sendingId === c.id ? tr('Đang gửi...', 'Sending...') : tr('Gửi email nhắc (Resend)', 'Send Email')}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopyZaloMessage(c)}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/35 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-900/60"
                        >
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          {tr('Sao chép tin Zalo', 'Copy Zalo')}
                        </button>
                        {zaloLink && (
                          <a
                            href={zaloLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex h-8 items-center rounded-lg border border-blue-200 bg-white px-2 text-[11px] font-semibold text-[#1D4ED8] hover:bg-blue-50 dark:bg-zinc-900 dark:border-blue-500/35 dark:text-blue-400 dark:hover:bg-blue-950/40"
                          >
                            {tr('Mở Zalo', 'Zalo')}
                          </a>
                        )}
                        <button
                          type="button"
                          disabled={updatingId === c.id}
                          onClick={() => void handleUpdateStatus(c, 'recovered')}
                          title={tr('Đánh dấu đã chốt đơn', 'Mark recovered')}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-emerald-700 hover:bg-emerald-50 dark:border-zinc-700 dark:text-emerald-400 dark:hover:bg-emerald-950/50"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={updatingId === c.id}
                          onClick={() => void handleUpdateStatus(c, 'dismissed')}
                          title={tr('Ẩn khỏi danh sách', 'Dismiss')}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
