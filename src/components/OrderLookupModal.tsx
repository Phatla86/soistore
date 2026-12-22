import { useState } from 'react';
import { PackageSearch, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { formatVND, ORDER_STATUS_LABELS } from '../utils/commerce';
import type { Order } from '../types';

interface OrderLookupModalProps {
  open: boolean;
  onClose: () => void;
}

export function OrderLookupModal({ open, onClose }: OrderLookupModalProps) {
  const { user, myOrders, isAdmin, adminOrders, signInWithGoogle } = useApp();
  const [orderCode, setOrderCode] = useState('');
  const [phone, setPhone] = useState('');
  const [searched, setSearched] = useState(false);
  const [matched, setMatched] = useState<Order | null>(null);

  if (!open) return null;

  const handleLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const codeNorm = orderCode.trim().toUpperCase();
    const phoneNorm = phone.replace(/\s+/g, '');
    const pool = isAdmin ? adminOrders : myOrders;
    const found = pool.find(
      (o) =>
        o.orderCode.toUpperCase() === codeNorm &&
        (!phoneNorm || o.customerPhone.replace(/\s+/g, '') === phoneNorm),
    );
    setMatched(found || null);
    setSearched(true);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="order-lookup-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-[#E4E4E0] bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#F7F7F5] text-[#141413]">
              <PackageSearch className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 id="order-lookup-title" className="font-display text-lg font-bold text-[#141413]">
                Tra cứu đơn hàng
              </h2>
              <p className="text-xs text-[#5C5C58]">Kiểm tra nhanh tiến độ vận chuyển</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng tra cứu đơn hàng"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#5C5C58] hover:bg-[#F7F7F5]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!user ? (
          <div className="mt-5 rounded-xl border border-[#E4E4E0] bg-[#F7F7F5] p-5 text-center">
            <p className="text-sm text-[#3F3F3C]">
              Để bảo vệ quyền riêng tư số điện thoại và địa chỉ giao hàng, vui lòng đăng nhập tài khoản đã đặt đơn để tra cứu.
            </p>
            <button
              type="button"
              onClick={signInWithGoogle}
              className="mt-4 h-10 w-full rounded-lg bg-[#141413] text-xs font-semibold text-white hover:bg-[#1D4ED8]"
            >
              Đăng nhập Google để tra cứu
            </button>
          </div>
        ) : (
          <form onSubmit={handleLookup} className="mt-5 space-y-3">
            <div>
              <label htmlFor="lookup-code" className="block text-xs font-semibold text-[#141413]">
                Mã đơn hàng *
              </label>
              <input
                id="lookup-code"
                required
                value={orderCode}
                onChange={(e) => {
                  setOrderCode(e.target.value);
                  setSearched(false);
                }}
                placeholder="VD: SOI-ABC123"
                className="mt-1 h-11 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 font-mono text-sm uppercase focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="lookup-phone" className="block text-xs font-semibold text-[#141413]">
                Số điện thoại đặt hàng (tùy chọn)
              </label>
              <input
                id="lookup-phone"
                type="tel"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  setSearched(false);
                }}
                placeholder="0912345678"
                className="mt-1 h-11 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 text-sm focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="h-11 w-full rounded-lg bg-[#1D4ED8] text-xs font-semibold text-white hover:bg-[#1E40AF]"
            >
              Kiểm tra đơn hàng
            </button>
          </form>
        )}

        {searched && user && (
          <div className="mt-5 rounded-xl border border-[#E4E4E0] bg-[#F7F7F5] p-4">
            {matched ? (
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-sm font-bold text-[#141413]">{matched.orderCode}</span>
                  <span className="font-semibold text-[#1D4ED8]">{ORDER_STATUS_LABELS[matched.status]}</span>
                </div>
                <p className="text-[#5C5C58]">
                  Người nhận: <strong className="text-[#141413]">{matched.customerName}</strong> · {matched.customerPhone}
                </p>
                <p className="text-[#5C5C58]">
                  Sản phẩm: {matched.items.map((i) => `${i.name} (${i.size}×${i.quantity})`).join(', ')}
                </p>
                <p className="font-mono text-sm font-semibold text-[#141413] tabular-nums">
                  Tổng thanh toán: {formatVND(matched.total)}
                </p>
                <p className="text-[#3F3F3C]">
                  Ghi chú vận đơn: {matched.trackingNote || 'Đang xử lý tại kho SỢI Studio'}
                </p>
              </div>
            ) : (
              <p className="text-center text-xs text-[#5C5C58]">
                Không tìm thấy đơn hàng khớp với mã và số điện thoại trong tài khoản của bạn.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
