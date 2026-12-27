import React, { useState, useEffect } from 'react';
import {
  Gift,
  Plus,
  Copy,
  Check,
  Lock,
  Unlock,
  History,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import type { GiftCardRecord } from '../utils/features';
import { formatVND } from '../utils/commerce';

interface AdminGiftCardsTabProps {
  notify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export function AdminGiftCardsTab({ notify }: AdminGiftCardsTabProps) {
  const { getAdminAuthHeaders, shopInfo } = useApp();
  const brandName = shopInfo.brandName || 'SỢI STORE';
  const [giftCards, setGiftCards] = useState<GiftCardRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [togglingLockId, setTogglingLockId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Form states
  const [amount, setAmount] = useState('200000');
  const [recipientName, setRecipientName] = useState('');
  const [recipientEmail, setRecipientEmail] = useState('');
  const [senderName, setSenderName] = useState(brandName);
  const [expiresAt, setExpiresAt] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() + 6);
    return d.toISOString().slice(0, 10);
  });
  const [message, setMessage] = useState('Chúc bạn có trải nghiệm mua sắm tuyệt vời!');

  const fetchGiftCards = async () => {
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch('/api/features/admin', { headers });
      if (resp.ok) {
        const data = await resp.json();
        setGiftCards(Array.isArray(data.giftCards) ? data.giftCards : []);
      }
    } catch {
      notify('Không thể tải danh sách thẻ quà tặng.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchGiftCards();
  }, [getAdminAuthHeaders]);

  const handleIssueGiftCard = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = Number(amount);
    if (isNaN(val) || val < 50000) {
      notify('Mệnh giá thẻ quà tặng tối thiểu là 50.000₫.', 'error');
      return;
    }
    setSaving(true);
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch('/api/features/gift-cards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          amount: val,
          recipientName: recipientName.trim() || 'Khách hàng',
          recipientEmail: recipientEmail.trim(),
          senderName: senderName.trim() || brandName,
          expiresAt: expiresAt ? `${expiresAt}T23:59:59.999Z` : undefined,
          message: message.trim(),
        }),
      });
      if (resp.ok) {
        const data = await resp.json();
        notify(`Đã xuất thẻ quà tặng mã ${data.giftCard?.code || ''} thành công!`, 'success');
        setShowModal(false);
        setRecipientName('');
        setRecipientEmail('');
        await fetchGiftCards();
      } else {
        const err = await resp.json().catch(() => ({}));
        notify(err.error || 'Không thể phát hành thẻ quà tặng.', 'error');
      }
    } catch {
      notify('Lỗi kết nối khi phát hành thẻ.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleLock = async (gc: GiftCardRecord) => {
    setTogglingLockId(gc.id);
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch(`/api/features/gift-cards/${encodeURIComponent(gc.id)}/lock`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ locked: !gc.locked }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        notify(data.error || 'Không thể cập nhật trạng thái khóa thẻ.', 'error');
        return;
      }
      setGiftCards((prev) => prev.map((c) => (c.id === gc.id ? { ...c, locked: !gc.locked } : c)));
      notify(!gc.locked ? `Đã khóa thẻ ${gc.code}.` : `Đã mở khóa thẻ ${gc.code}.`, 'success');
    } catch {
      notify('Lỗi kết nối khi khóa/mở khóa thẻ.', 'error');
    } finally {
      setTogglingLockId(null);
    }
  };

  const handleCopy = async (code: string) => {
    try {
      await navigator.clipboard?.writeText(code);
      setCopiedCode(code);
      notify(`Đã sao chép mã ${code}`, 'success');
      setTimeout(() => setCopiedCode(null), 2500);
    } catch {
      notify('Không thể sao chép tự động, vui lòng bôi đen để copy.', 'info');
    }
  };

  const totalIssued = giftCards.reduce((s, g) => s + g.initialAmount, 0);
  const totalBalance = giftCards.reduce((s, g) => s + (g.locked ? 0 : g.balance), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900 sm:text-2xl flex items-center gap-2">
            <Gift className="h-6 w-6 text-[#1D4ED8]" />
            Quản lý Thẻ quà tặng (Gift Cards)
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Phát hành thẻ quà tặng có hạn dùng, theo dõi lịch sử trừ tiền (Online &amp; POS) và khóa thẻ tức thì khi cần.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowModal(true)}
          className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 text-xs font-semibold text-white shadow-xs hover:bg-[#1E40AF]"
        >
          <Plus className="h-4 w-4" />
          Xuất thẻ quà tặng mới
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold text-slate-500">Tổng thẻ đã xuất</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums">{giftCards.length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold text-slate-500">Tổng giá trị phát hành</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-[#1D4ED8] tabular-nums">{formatVND(totalIssued)}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold text-slate-500">Số dư đang hiệu lực</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-emerald-700 tabular-nums">{formatVND(totalBalance)}</p>
        </div>
      </div>

      {/* Gift Cards Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[740px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-semibold">Mã thẻ &amp; Hạn dùng</th>
                <th className="px-4 py-3 font-semibold">Người nhận</th>
                <th className="px-4 py-3 font-semibold text-right">Mệnh giá</th>
                <th className="px-4 py-3 font-semibold text-right">Số dư còn</th>
                <th className="px-4 py-3 font-semibold text-center">Trạng thái</th>
                <th className="px-4 py-3 font-semibold text-center">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    Đang tải thẻ quà tặng...
                  </td>
                </tr>
              ) : giftCards.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    Chưa phát hành thẻ quà tặng nào.
                  </td>
                </tr>
              ) : (
                giftCards.map((gc) => {
                  const isExpired = Boolean(gc.expiresAt && new Date(gc.expiresAt).getTime() < Date.now());
                  const history = Array.isArray(gc.history) ? gc.history : [];
                  const expanded = expandedId === gc.id;
                  return (
                    <React.Fragment key={gc.id}>
                      <tr className="hover:bg-slate-50/50">
                        <td className="px-4 py-3">
                          <span className="font-mono text-xs font-bold text-[#1D4ED8]">{gc.code}</span>
                          <p className="mt-0.5 text-[10px] text-slate-500">
                            Tạo: {new Date(gc.createdAt).toLocaleDateString('vi-VN')}
                            {gc.expiresAt ? (
                              <span className={isExpired ? ' ml-1.5 font-semibold text-rose-600' : ' ml-1.5'}>
                                · HSD: {new Date(gc.expiresAt).toLocaleDateString('vi-VN')}
                              </span>
                            ) : (
                              <span className="ml-1.5">· Không thời hạn</span>
                            )}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">{gc.recipientName || 'Khách hàng'}</p>
                          <p className="text-[11px] text-slate-400">{gc.recipientEmail || '—'}</p>
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                          {formatVND(gc.initialAmount)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold tabular-nums text-emerald-700">
                          {formatVND(gc.balance)}
                        </td>
                        <td className="px-4 py-3 text-center">
                          {gc.locked ? (
                            <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700 border border-rose-200">
                              Đang khóa
                            </span>
                          ) : isExpired ? (
                            <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 border border-amber-200">
                              Hết hạn
                            </span>
                          ) : gc.balance <= 0 ? (
                            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-500">
                              Đã dùng hết
                            </span>
                          ) : (
                            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                              Còn hiệu lực
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleCopy(gc.code)}
                              className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              {copiedCode === gc.code ? (
                                <Check className="h-3 w-3 text-emerald-600" />
                              ) : (
                                <Copy className="h-3 w-3 text-slate-400" />
                              )}
                              <span>{copiedCode === gc.code ? 'Đã chép' : 'Chép'}</span>
                            </button>
                            <button
                              type="button"
                              disabled={togglingLockId === gc.id}
                              onClick={() => void handleToggleLock(gc)}
                              className={`inline-flex h-8 items-center gap-1 rounded-md border px-2 text-[11px] font-semibold disabled:opacity-50 ${
                                gc.locked
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                  : 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                              }`}
                            >
                              {gc.locked ? <Unlock className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                              <span>{gc.locked ? 'Mở khóa' : 'Khóa thẻ'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setExpandedId(expanded ? null : gc.id)}
                              className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                              title="Xem lịch sử trừ tiền"
                            >
                              <History className="h-3 w-3 text-slate-500" />
                              <span>({history.length})</span>
                              {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                            </button>
                          </div>
                        </td>
                      </tr>
                      {expanded && (
                        <tr className="bg-slate-50/70">
                          <td colSpan={6} className="px-5 py-3">
                            <p className="text-[11px] font-bold text-slate-700">
                              Lịch sử trừ tiền thẻ {gc.code}
                            </p>
                            {history.length === 0 ? (
                              <p className="mt-1 text-[11px] text-slate-500">
                                Thẻ này chưa có giao dịch trừ tiền nào.
                              </p>
                            ) : (
                              <div className="mt-2 space-y-1.5">
                                {history.map((h) => (
                                  <div
                                    key={h.id}
                                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px]"
                                  >
                                    <div>
                                      <span className="font-semibold text-slate-800">{h.note}</span>
                                      <span className="ml-2 text-slate-400">
                                        {new Date(h.createdAt).toLocaleString('vi-VN')}
                                      </span>
                                    </div>
                                    <div className="font-mono tabular-nums">
                                      <span className="font-bold text-rose-600">-{formatVND(h.amount)}</span>
                                      <span className="ml-2 text-slate-500">
                                        (Còn: <strong className="text-emerald-700">{formatVND(h.balanceAfter)}</strong>)
                                      </span>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal: Issue Gift Card */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Gift className="h-5 w-5 text-[#1D4ED8]" />
                Phát hành Thẻ quà tặng mới
              </h3>
              <button type="button" onClick={() => setShowModal(false)} className="text-slate-400 hover:text-slate-600">
                ✕
              </button>
            </div>

            <form onSubmit={handleIssueGiftCard} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Mệnh giá thẻ (₫) *</label>
                <div className="grid grid-cols-3 gap-2 mb-2">
                  {['100000', '200000', '500000'].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setAmount(amt)}
                      className={`rounded-lg border py-1.5 font-mono text-xs font-semibold ${
                        amount === amt
                          ? 'border-[#1D4ED8] bg-blue-50 text-[#1D4ED8]'
                          : 'border-slate-200 text-slate-700'
                      }`}
                    >
                      {formatVND(Number(amt))}
                    </button>
                  ))}
                </div>
                <input
                  type="number"
                  min={50000}
                  step={10000}
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-xs focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Người gửi</label>
                  <input
                    type="text"
                    value={senderName}
                    onChange={(e) => setSenderName(e.target.value)}
                    placeholder={brandName}
                    className="h-10 w-full rounded-lg border border-slate-300 px-3 text-xs focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Hạn sử dụng</label>
                  <input
                    type="date"
                    value={expiresAt}
                    onChange={(e) => setExpiresAt(e.target.value)}
                    className="h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-xs focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Tên người nhận (Khách hàng)</label>
                <input
                  type="text"
                  value={recipientName}
                  onChange={(e) => setRecipientName(e.target.value)}
                  placeholder="Ví dụ: Nguyễn Văn A"
                  className="h-10 w-full rounded-lg border border-slate-300 px-3 text-xs focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Email người nhận</label>
                <input
                  type="email"
                  value={recipientEmail}
                  onChange={(e) => setRecipientEmail(e.target.value)}
                  placeholder="khachhang@gmail.com"
                  className="h-10 w-full rounded-lg border border-slate-300 px-3 text-xs focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Lời chúc đính kèm</label>
                <textarea
                  rows={2}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 p-2.5 text-xs focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="flex-1 rounded-lg border border-slate-300 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 rounded-lg bg-[#1D4ED8] py-2.5 text-xs font-bold text-white hover:bg-[#1E40AF] disabled:opacity-50"
                >
                  {saving ? 'Đang xuất...' : 'Phát hành thẻ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
