import { useEffect, useMemo, useState } from 'react';
import { BodyPortal } from './BodyPortal';
import { Check, Copy, Download, Loader2, Lock, Plus, Share2, Trash2, Users, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { formatVND } from '../utils/commerce';
import {
  GROUP_ORDER_STATUS_LABELS,
  buildGroupOrderCsv,
  computeGroupOrderSummary,
  sanitizeGroupCode,
  type GroupOrderRoom,
} from '../utils/operationsPro';
import type { Product, SizeOption } from '../types';

interface GroupOrderModalProps {
  open: boolean;
  onClose: () => void;
  initialProduct?: Product | null;
  initialCode?: string;
}

export function GroupOrderModal({
  open,
  onClose,
  initialProduct,
  initialCode,
}: GroupOrderModalProps) {
  const { products, shopInfo, notify } = useApp();
  const [mode, setMode] = useState<'create' | 'join'>(initialCode ? 'join' : 'create');
  const [lookupCode, setLookupCode] = useState(initialCode || '');
  const [activeRoom, setActiveRoom] = useState<GroupOrderRoom | null>(null);
  const [loading, setLoading] = useState(false);

  // Create form state
  const [selectedProductId, setSelectedProductId] = useState(initialProduct?.id || products[0]?.id || '');
  const [orgName, setOrgName] = useState('');
  const [organizerName, setOrganizerName] = useState('');
  const [organizerPhone, setOrganizerPhone] = useState('');
  const [initColor, setInitColor] = useState('');
  const [initSize, setInitSize] = useState<SizeOption>('L');
  const [initQty, setInitQty] = useState(1);
  const [roomNote, setRoomNote] = useState('');

  // Join form state
  const [joinName, setJoinName] = useState('');
  const [joinPhone, setJoinPhone] = useState('');
  const [joinColor, setJoinColor] = useState('');
  const [joinSize, setJoinSize] = useState<SizeOption>('M');
  const [joinQty, setJoinQty] = useState(1);
  const [joinNote, setJoinNote] = useState('');
  const [organizerVerifyPhone, setOrganizerVerifyPhone] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) || initialProduct || products[0] || null,
    [products, selectedProductId, initialProduct],
  );

  useEffect(() => {
    if (!open) return;
    if (initialProduct?.id) {
      setSelectedProductId(initialProduct.id);
      setInitColor(initialProduct.colors[0]?.name || 'Mặc định');
      setInitSize(initialProduct.sizes[1] || initialProduct.sizes[0] || 'M');
    } else if (!selectedProductId && products[0]) {
      setSelectedProductId(products[0].id);
      setInitColor(products[0].colors[0]?.name || 'Mặc định');
    }
  }, [open, initialProduct, products, selectedProductId]);

  useEffect(() => {
    if (!open || !initialCode) return;
    setMode('join');
    setLookupCode(initialCode);
    void fetchRoom(initialCode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialCode]);

  const fetchRoom = async (rawCode: string) => {
    const code = sanitizeGroupCode(rawCode);
    if (!code) {
      notify('Vui lòng nhập mã nhóm hợp lệ (ví dụ: GRP-AB12).', 'error');
      return;
    }
    setLoading(true);
    try {
      const resp = await fetch(`/api/features/group-orders/${encodeURIComponent(code)}`);
      const data = (await resp.json().catch(() => ({}))) as { room?: GroupOrderRoom; error?: string };
      if (!resp.ok || !data.room) throw new Error(data.error || 'Không tìm thấy phòng mua chung.');
      setActiveRoom(data.room);
      setJoinColor(data.room.colors[0] || 'Mặc định');
      setJoinSize(data.room.sizes[1] || data.room.sizes[0] || 'M');
      setMode('join');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Lỗi tải phòng mua chung.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProduct) {
      notify('Vui lòng chọn mẫu áo.', 'error');
      return;
    }
    setLoading(true);
    try {
      const resp = await fetch('/api/features/group-orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId: selectedProduct.id,
          productName: selectedProduct.name,
          productImageUrl: selectedProduct.imageUrl,
          unitPrice: selectedProduct.price,
          colors: selectedProduct.colors.map((c) => c.name),
          sizes: selectedProduct.sizes,
          organizerName,
          organizerPhone,
          organizationName: orgName || 'Nhóm mua chung',
          initialColor: initColor || selectedProduct.colors[0]?.name || 'Mặc định',
          initialSize: initSize,
          initialQuantity: initQty,
          note: roomNote,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as { room?: GroupOrderRoom; error?: string };
      if (!resp.ok || !data.room) throw new Error(data.error || 'Không tạo được phòng mua chung.');
      setActiveRoom(data.room);
      setLookupCode(data.room.code);
      setOrganizerVerifyPhone(organizerPhone);
      setJoinColor(data.room.colors[0] || 'Mặc định');
      setJoinSize(data.room.sizes[1] || data.room.sizes[0] || 'M');
      notify(`Đã tạo phòng ${data.room.code}! Gửi link để mọi người điền size.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Không thể tạo phòng.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleJoinRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRoom) return;
    setLoading(true);
    try {
      const resp = await fetch(`/api/features/group-orders/${encodeURIComponent(activeRoom.code)}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: joinName,
          phone: joinPhone,
          color: joinColor || activeRoom.colors[0] || 'Mặc định',
          size: joinSize,
          quantity: joinQty,
          note: joinNote,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as { room?: GroupOrderRoom; error?: string };
      if (!resp.ok || !data.room) throw new Error(data.error || 'Không thêm được thành viên.');
      setActiveRoom(data.room);
      setJoinName('');
      setJoinPhone('');
      setJoinQty(1);
      setJoinNote('');
      notify('Đã ghi danh size của bạn vào phòng!', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Không thể tham gia phòng.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleTogglePaid = async (itemId: string, nextPaid: boolean) => {
    if (!activeRoom) return;
    const phone = organizerVerifyPhone.trim() || organizerPhone.trim();
    if (!phone) {
      notify('Nhập SĐT trưởng nhóm để đánh dấu đã chuyển khoản.', 'info');
      return;
    }
    try {
      const resp = await fetch(`/api/features/group-orders/${encodeURIComponent(activeRoom.code)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          organizerPhone: phone,
          togglePaidItemId: itemId,
          paid: nextPaid,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as { room?: GroupOrderRoom; error?: string };
      if (!resp.ok || !data.room) throw new Error(data.error || 'Không cập nhật được trạng thái.');
      setActiveRoom(data.room);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Lỗi cập nhật.', 'error');
    }
  };

  const handleRemoveItem = async (itemId: string) => {
    if (!activeRoom) return;
    const phone = organizerVerifyPhone.trim() || organizerPhone.trim();
    if (!phone) {
      notify('Nhập SĐT trưởng nhóm (hoặc chính chủ) để gỡ dòng.', 'info');
      return;
    }
    try {
      const resp = await fetch(
        `/api/features/group-orders/${encodeURIComponent(activeRoom.code)}/items/${encodeURIComponent(itemId)}?phone=${encodeURIComponent(phone)}`,
        { method: 'DELETE' },
      );
      const data = (await resp.json().catch(() => ({}))) as { room?: GroupOrderRoom; error?: string };
      if (!resp.ok || !data.room) throw new Error(data.error || 'Không xóa được mục này.');
      setActiveRoom(data.room);
      notify('Đã gỡ thành viên khỏi danh sách.', 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Lỗi khi xóa.', 'error');
    }
  };

  const handleLockRoom = async () => {
    if (!activeRoom) return;
    const phone = organizerVerifyPhone.trim() || organizerPhone.trim();
    if (!phone) {
      notify('Nhập SĐT trưởng nhóm để chốt danh sách.', 'info');
      return;
    }
    try {
      const resp = await fetch(`/api/features/group-orders/${encodeURIComponent(activeRoom.code)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ organizerPhone: phone, status: 'locked' }),
      });
      const data = (await resp.json().catch(() => ({}))) as { room?: GroupOrderRoom; error?: string };
      if (!resp.ok || !data.room) throw new Error(data.error || 'Không chốt được phòng.');
      setActiveRoom(data.room);
      notify('Đã chốt danh sách! Shop sẽ liên hệ xác nhận đơn sỉ.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Lỗi chốt phòng.', 'error');
    }
  };

  const handleCopyShareLink = async () => {
    if (!activeRoom) return;
    const link = `${window.location.origin}/?group=${encodeURIComponent(activeRoom.code)}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopiedLink(true);
      notify('Đã sao chép link mời bạn bè chọn size!', 'success');
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      notify(`Link phòng: ${link}`, 'info');
    }
  };

  const handleExportCsv = () => {
    if (!activeRoom) return;
    const csv = buildGroupOrderCsv(activeRoom, shopInfo);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mua-chung-${activeRoom.code}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const summary = useMemo(
    () => (activeRoom ? computeGroupOrderSummary(activeRoom, shopInfo) : null),
    [activeRoom, shopInfo],
  );

  if (!open) return null;

  return (
    <BodyPortal>
      <div
        className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-black/60 px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] pt-[calc(0.75rem+env(safe-area-inset-top,0px))] sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Mua chung chia size và chia tiền"
      onClick={onClose}
    >
      <div
        className="my-auto max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#E4E4E0] bg-white p-4 shadow-2xl sm:p-6 dark:border-zinc-800 dark:bg-[#111113] dark:text-zinc-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#E4E4E0] pb-3.5 dark:border-zinc-800">
          <div>
            <p className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[#1D4ED8] dark:text-blue-400">
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              Mua chung · Chia tiền tự động
            </p>
            <h2 className="mt-0.5 font-display text-lg font-extrabold text-[#141413] dark:text-zinc-50">
              Tạo link gom size cho nhóm / lớp
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cửa sổ mua chung"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E4E4E0] text-[#52525B] hover:border-[#141413] hover:text-[#141413] dark:border-zinc-700 dark:text-zinc-400 dark:hover:border-zinc-500 dark:hover:text-zinc-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Mode switch when no room loaded */}
        {!activeRoom && (
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              onClick={() => setMode('create')}
              className={`h-9 flex-1 rounded-lg border text-xs font-bold transition-colors ${
                mode === 'create'
                  ? 'border-[#141413] bg-[#141413] text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950'
                  : 'border-[#E4E4E0] bg-[#F7F7F5] text-[#52525B] dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400'
              }`}
            >
              Tạo phòng mới
            </button>
            <button
              type="button"
              onClick={() => setMode('join')}
              className={`h-9 flex-1 rounded-lg border text-xs font-bold transition-colors ${
                mode === 'join'
                  ? 'border-[#141413] bg-[#141413] text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950'
                  : 'border-[#E4E4E0] bg-[#F7F7F5] text-[#52525B] dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400'
              }`}
            >
              Vào bằng mã nhóm
            </button>
          </div>
        )}

        {!activeRoom && mode === 'join' && (
          <div className="mt-4 space-y-3 rounded-xl border border-[#E4E4E0] bg-[#F7F7F5] p-4 dark:border-zinc-800 dark:bg-zinc-900">
            <label className="block text-xs font-semibold text-[#141413] dark:text-zinc-100">
              Nhập mã phòng mua chung
              <div className="mt-1.5 flex gap-2">
                <input
                  type="text"
                  value={lookupCode}
                  onChange={(e) => setLookupCode(e.target.value.toUpperCase())}
                  placeholder="Ví dụ: GRP-AB12"
                  className="h-10 flex-1 rounded-lg border border-[#E4E4E0] bg-white px-3 font-mono text-sm uppercase text-[#141413] dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                />
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void fetchRoom(lookupCode)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 text-xs font-bold text-white hover:bg-[#1E40AF] disabled:opacity-50"
                >
                  {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Mở phòng
                </button>
              </div>
            </label>
          </div>
        )}

        {!activeRoom && mode === 'create' && (
          <form onSubmit={handleCreateRoom} className="mt-4 space-y-3 text-xs">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block sm:col-span-2">
                <span className="font-semibold text-[#141413] dark:text-zinc-200">Chọn mẫu áo gom chung</span>
                <select
                  value={selectedProductId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSelectedProductId(id);
                    const p = products.find((x) => x.id === id);
                    if (p) {
                      setInitColor(p.colors[0]?.name || 'Mặc định');
                      setInitSize(p.sizes[1] || p.sizes[0] || 'M');
                    }
                  }}
                  className="mt-1 h-10 w-full rounded-lg border border-[#E4E4E0] bg-white px-3 text-sm font-medium text-[#141413] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                >
                  {products.filter((p) => p.active !== false).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({formatVND(p.price)})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="font-semibold text-[#141413] dark:text-zinc-200">Tên nhóm / Lớp</span>
                <input
                  type="text"
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  placeholder="VD: CLB Thiết kế / Lớp 12A1"
                  className="mt-1 h-10 w-full rounded-lg border border-[#E4E4E0] bg-white px-3 text-sm text-[#141413] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-[#141413] dark:text-zinc-200">Tên trưởng nhóm *</span>
                <input
                  required
                  type="text"
                  value={organizerName}
                  onChange={(e) => setOrganizerName(e.target.value)}
                  placeholder="VD: Hoàng Anh"
                  className="mt-1 h-10 w-full rounded-lg border border-[#E4E4E0] bg-white px-3 text-sm text-[#141413] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-[#141413] dark:text-zinc-200">SĐT trưởng nhóm *</span>
                <input
                  required
                  type="tel"
                  value={organizerPhone}
                  onChange={(e) => setOrganizerPhone(e.target.value)}
                  placeholder="0901234567"
                  className="mt-1 h-10 w-full rounded-lg border border-[#E4E4E0] bg-white px-3 font-mono text-sm text-[#141413] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                />
              </label>
              <div className="grid grid-cols-3 gap-2">
                <label className="block">
                  <span className="font-semibold text-[#141413] dark:text-zinc-200">Màu</span>
                  <select
                    value={initColor}
                    onChange={(e) => setInitColor(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-[#E4E4E0] bg-white px-2 text-xs text-[#141413] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  >
                    {(selectedProduct?.colors || [{ name: 'Đen' }]).map((c) => (
                      <option key={c.name} value={c.name}>{c.name}</option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="font-semibold text-[#141413] dark:text-zinc-200">Size</span>
                  <select
                    value={initSize}
                    onChange={(e) => setInitSize(e.target.value as SizeOption)}
                    className="mt-1 h-10 w-full rounded-lg border border-[#E4E4E0] bg-white px-2 text-xs text-[#141413] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  >
                    {(selectedProduct?.sizes || ['S', 'M', 'L', 'XL']).map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="font-semibold text-[#141413] dark:text-zinc-200">SL</span>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={initQty}
                    onChange={(e) => setInitQty(Math.max(1, Number(e.target.value) || 1))}
                    className="mt-1 h-10 w-full rounded-lg border border-[#E4E4E0] bg-white px-2 font-mono text-xs text-[#141413] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                </label>
              </div>
            </div>
            <label className="block">
              <span className="font-semibold text-[#141413] dark:text-zinc-200">Ghi chú cho nhóm (hạn chốt, STK...)</span>
              <input
                type="text"
                value={roomNote}
                onChange={(e) => setRoomNote(e.target.value)}
                placeholder="VD: Chốt thứ 6, mỗi bạn chuyển khoản trước khi shop in"
                className="mt-1 h-10 w-full rounded-lg border border-[#E4E4E0] bg-white px-3 text-sm text-[#141413] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-500"
              />
            </label>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#141413] text-sm font-bold text-white hover:bg-[#1D4ED8] disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Share2 className="h-4 w-4" />}
              Tạo phòng & lấy link mời nhóm
            </button>
          </form>
        )}

        {/* Active Room View */}
        {activeRoom && summary && (
          <div className="mt-4 space-y-4">
            <div className="rounded-xl border border-[#1D4ED8]/25 bg-blue-50/50 p-3.5 dark:border-blue-500/30 dark:bg-blue-950/20">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-[#141413] px-2 py-0.5 font-mono text-xs font-bold text-[#D9FF00]">
                      {activeRoom.code}
                    </span>
                    <span className="rounded-md border border-[#E4E4E0] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#141413] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100">
                      {GROUP_ORDER_STATUS_LABELS[activeRoom.status]}
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm font-extrabold text-[#141413] dark:text-zinc-50">{activeRoom.productName}</p>
                  <p className="text-[11px] text-[#52525B] dark:text-zinc-400">
                    {activeRoom.organizationName} · Trưởng nhóm: {activeRoom.organizerName} ({activeRoom.organizerPhone})
                  </p>
                  {activeRoom.note && <p className="mt-1 text-[11px] italic text-[#3F3F3C] dark:text-zinc-300">{activeRoom.note}</p>}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={handleCopyShareLink}
                    className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#1D4ED8] px-2.5 text-[11px] font-bold text-white hover:bg-[#1E40AF]"
                  >
                    {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedLink ? 'Đã chép' : 'Chép link'}
                  </button>
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E4E4E0] bg-white px-2.5 text-[11px] font-semibold text-[#141413] hover:border-[#141413] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:border-zinc-500"
                  >
                    <Download className="h-3.5 w-3.5" />
                    CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveRoom(null)}
                    className="inline-flex h-8 items-center rounded-lg border border-[#E4E4E0] bg-white px-2.5 text-[11px] font-semibold text-[#52525B] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
                  >
                    Đổi phòng
                  </button>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded-lg bg-white p-2 text-center dark:border dark:border-zinc-800 dark:bg-zinc-900">
                  <p className="text-[10px] text-[#52525B] dark:text-zinc-400">Tổng số áo</p>
                  <p className="font-mono text-base font-extrabold text-[#141413] dark:text-zinc-50">{summary.totalQty}</p>
                </div>
                <div className="rounded-lg bg-white p-2 text-center dark:border dark:border-zinc-800 dark:bg-zinc-900">
                  <p className="text-[10px] text-[#52525B] dark:text-zinc-400">Chiết khấu</p>
                  <p className="font-mono text-base font-extrabold text-[#1D4ED8] dark:text-blue-400">
                    {summary.discountPct > 0 ? `-${summary.discountPct}%` : '0%'}
                  </p>
                </div>
                <div className="rounded-lg bg-white p-2 text-center dark:border dark:border-zinc-800 dark:bg-zinc-900">
                  <p className="text-[10px] text-[#52525B] dark:text-zinc-400">Giá/áo sau giảm</p>
                  <p className="font-mono text-sm font-extrabold text-[#141413] dark:text-zinc-50">
                    {formatVND(summary.unitPriceAfterDiscount)}
                  </p>
                </div>
                <div className="rounded-lg bg-white p-2 text-center dark:border dark:border-zinc-800 dark:bg-zinc-900">
                  <p className="text-[10px] text-[#52525B] dark:text-zinc-400">Tổng nhóm</p>
                  <p className="font-mono text-sm font-extrabold text-[#141413] dark:text-zinc-50">
                    {formatVND(summary.finalTotal)}
                  </p>
                </div>
              </div>

              {summary.nextTierQty && summary.nextTierPct && (
                <p className="mt-2 text-[11px] font-semibold text-[#1D4ED8] dark:text-blue-400">
                  Thêm {Math.max(0, summary.nextTierQty - summary.totalQty)} áo nữa để cả nhóm được giảm{' '}
                  {summary.nextTierPct}%!
                </p>
              )}

              <div className="mt-2 flex flex-wrap items-center gap-1.5 font-mono text-[10px] font-bold">
                {(['S', 'M', 'L', 'XL', 'XXL'] as SizeOption[]).map((s) => (
                  <span key={s} className="rounded bg-white px-2 py-0.5 text-[#141413] dark:border dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200">
                    {s}: {summary.sizeBreakdown[s]}
                  </span>
                ))}
              </div>
            </div>

            {activeRoom.status === 'open' && (
              <form onSubmit={handleJoinRoom} className="rounded-xl border border-[#E4E4E0] bg-[#F7F7F5] p-3.5 text-xs dark:border-zinc-800 dark:bg-zinc-900">
                <p className="mb-2 font-bold text-[#141413] dark:text-zinc-100">Điền size của bạn vào danh sách</p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                  <input
                    required
                    type="text"
                    value={joinName}
                    onChange={(e) => setJoinName(e.target.value)}
                    placeholder="Tên bạn *"
                    className="h-9 rounded-lg border border-[#E4E4E0] bg-white px-2.5 text-[#141413] sm:col-span-2 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                  />
                  <input
                    required
                    type="tel"
                    value={joinPhone}
                    onChange={(e) => setJoinPhone(e.target.value)}
                    placeholder="SĐT *"
                    className="h-9 rounded-lg border border-[#E4E4E0] bg-white px-2.5 font-mono text-[#141413] sm:col-span-2 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                  />
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={joinQty}
                    onChange={(e) => setJoinQty(Math.max(1, Number(e.target.value) || 1))}
                    className="h-9 rounded-lg border border-[#E4E4E0] bg-white px-2 font-mono text-[#141413] dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                    aria-label="Số lượng"
                  />
                  <select
                    value={joinColor}
                    onChange={(e) => setJoinColor(e.target.value)}
                    className="h-9 rounded-lg border border-[#E4E4E0] bg-white px-2 text-[#141413] sm:col-span-2 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                  >
                    {activeRoom.colors.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                  <select
                    value={joinSize}
                    onChange={(e) => setJoinSize(e.target.value as SizeOption)}
                    className="h-9 rounded-lg border border-[#E4E4E0] bg-white px-2 text-[#141413] dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                  >
                    {activeRoom.sizes.map((s) => (
                      <option key={s} value={s}>Size {s}</option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    disabled={loading}
                    className="inline-flex h-9 items-center justify-center gap-1 rounded-lg bg-[#141413] px-3 font-bold text-white hover:bg-[#1D4ED8] disabled:opacity-50 sm:col-span-2 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Ghi danh
                  </button>
                </div>
              </form>
            )}

            <div className="overflow-x-auto rounded-xl border border-[#E4E4E0] dark:border-zinc-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F7F7F5] text-[11px] font-semibold text-[#52525B] dark:bg-zinc-900 dark:text-zinc-400">
                  <tr>
                    <th className="px-3 py-2">Thành viên</th>
                    <th className="px-2 py-2">Màu / Size</th>
                    <th className="px-2 py-2 text-center">SL</th>
                    <th className="px-2 py-2 text-right">Cần đóng</th>
                    <th className="px-2 py-2 text-center">TT</th>
                    <th className="px-2 py-2 text-right">Gỡ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E4E0] dark:divide-zinc-800">
                  {summary.participantTotals.map((p) => (
                    <tr key={p.id}>
                      <td className="px-3 py-2">
                        <p className="font-semibold text-[#141413] dark:text-zinc-100">{p.name}</p>
                        <p className="font-mono text-[10px] text-[#71717A] dark:text-zinc-400">{p.phone}</p>
                      </td>
                      <td className="px-2 py-2 text-[#3F3F3C] dark:text-zinc-300">
                        {p.color} / <strong className="font-mono">{p.size}</strong>
                      </td>
                      <td className="px-2 py-2 text-center font-mono font-bold dark:text-zinc-100">{p.quantity}</td>
                      <td className="px-2 py-2 text-right font-mono font-semibold tabular-nums dark:text-zinc-100">
                        {formatVND(p.lineTotal)}
                      </td>
                      <td className="px-2 py-2 text-center">
                        <button
                          type="button"
                          onClick={() => void handleTogglePaid(p.id, !p.paid)}
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            p.paid
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                          }`}
                        >
                          {p.paid ? 'Đã đóng' : 'Chưa'}
                        </button>
                      </td>
                      <td className="px-2 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => void handleRemoveItem(p.id)}
                          aria-label={`Gỡ ${p.name}`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded text-[#71717A] hover:bg-red-50 hover:text-red-600 dark:text-zinc-400 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {summary.participantTotals.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-3 py-6 text-center text-[#71717A] dark:text-zinc-400">
                        Chưa có thành viên nào. Hãy điền thông tin ở form phía trên!
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E4E4E0] bg-[#F7F7F5] p-3 text-xs dark:border-zinc-800 dark:bg-zinc-900">
              <input
                type="tel"
                value={organizerVerifyPhone}
                onChange={(e) => setOrganizerVerifyPhone(e.target.value)}
                placeholder="Nhập SĐT trưởng nhóm để xác nhận / chốt"
                className="h-9 flex-1 rounded-lg border border-[#E4E4E0] bg-white px-3 font-mono text-xs text-[#141413] dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
              />
              {activeRoom.status === 'open' && (
                <button
                  type="button"
                  onClick={() => void handleLockRoom()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#141413] px-3.5 font-bold text-white hover:bg-[#1D4ED8] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white"
                >
                  <Lock className="h-3.5 w-3.5" />
                  Chốt danh sách
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
    </BodyPortal>
  );
}
